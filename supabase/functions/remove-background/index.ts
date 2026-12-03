import { Image } from 'npm:imagescript@1.3.0';
import { requireUser, supabaseAdmin } from '../_shared/clients.ts';
import { errorResponse, handleCors, jsonResponse } from '../_shared/http.ts';

// "Clean up background" for clothing photos, powered by FASHN background removal
// (https://docs.fashn.ai/api-reference/background-remove).
//
// The app sends the photo of one clothing item. FASHN cuts the item out (transparent PNG),
// then this function trims it to the item, centres it on a clean white 3:4 card, saves it as
// a JPEG in the clothing-photos bucket and returns its public URL.
//
// Server secrets (supabase secrets set ...):
//   FASHN_API_KEY                  required (the same key virtual try-on uses)
//   PHOTO_CLEANUP_DAILY_LIMIT      clean-ups per person per 24 hours (default 30)
//   PHOTO_CLEANUP_GLOBAL_LIMIT     clean-ups across all of ModTok per 24 hours (default 1000), a spending cap

const FASHN_BASE = 'https://api.fashn.ai/v1';
const MAX_IMAGE_CHARS = 8_000_000; // about 6 MB of image once decoded
const POLL_INTERVAL_MS = 1000;
const POLL_TIMEOUT_MS = 60_000;
const BUCKET = 'clothing-photos';
const WHITE = 0xffffffff;

function intEnv(name: string, fallback: number): number {
  const value = Number(Deno.env.get(name) ?? fallback);
  return Number.isInteger(value) && value >= 0 ? value : fallback;
}

async function fashn(path: string, init?: RequestInit): Promise<any> {
  const apiKey = Deno.env.get('FASHN_API_KEY');
  if (!apiKey) throw new Error('Photo clean-up is not set up yet.');
  const response = await fetch(`${FASHN_BASE}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.error('FASHN error', response.status, body);
    if (response.status === 429) throw new Error('Photo clean-up is very busy right now. Please try again in a minute.');
    throw new Error('Photo clean-up is not available right now. Please try again later.');
  }
  return body;
}

/** Returns the cut-out item as a transparent PNG data URI. */
async function removeBackground(image: string): Promise<string> {
  const started = await fashn('/run', {
    method: 'POST',
    body: JSON.stringify({ model_name: 'background-remove', inputs: { image, return_base64: true } }),
  });
  if (!started?.id) throw new Error('The clean-up did not work this time. Please try another photo.');

  const deadline = Date.now() + POLL_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
    const status = await fashn(`/status/${started.id}`);
    if (status.status === 'completed' && status.output?.[0]) return status.output[0];
    if (status.status === 'failed' || status.status === 'canceled') {
      console.error('FASHN background-remove failed', status.error);
      throw new Error('The clean-up did not work this time. Please try another photo.');
    }
  }
  throw new Error('The clean-up took too long. Please try again.');
}

function decodeBase64(value: string): Uint8Array {
  const raw = atob(value.replace(/^data:[^,]*,/, ''));
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

/** Trims the transparent cut-out to the item and centres it on a white 3:4 card. */
async function onWhiteCard(pngDataUri: string): Promise<Uint8Array> {
  const cutout = await Image.decode(decodeBase64(pngDataUri));
  const { width, height, bitmap } = cutout;

  // Find the item's edges: any pixel that is not almost fully transparent.
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (bitmap[(y * width + x) * 4 + 3] > 16) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) throw new Error('We could not find a clothing item in that photo. Please try another one.');

  const item = cutout.crop(minX, minY, maxX - minX + 1, maxY - minY + 1);
  // Leave a white margin around the item, and keep the 3:4 shape used across the closet.
  const margin = 1.12;
  let cardWidth = Math.ceil(item.width * margin);
  let cardHeight = Math.ceil(item.height * margin);
  if (cardWidth * 4 > cardHeight * 3) cardHeight = Math.ceil((cardWidth * 4) / 3);
  else cardWidth = Math.ceil((cardHeight * 3) / 4);

  const card = new Image(cardWidth, cardHeight).fill(WHITE);
  card.composite(item, Math.round((cardWidth - item.width) / 2), Math.round((cardHeight - item.height) / 2));
  return await card.encodeJPEG(90);
}

Deno.serve(async (request) => {
  const cors = handleCors(request);
  if (cors) return cors;
  if (request.method !== 'POST') return errorResponse('Method not allowed', 405);

  let usageId: number | null = null;
  try {
    const user = await requireUser(request);
    // Each clean-up costs ModTok money, so guests (anonymous profiles) need a free account first.
    if (user.is_anonymous) return errorResponse('Create a free account to clean up photos.', 403);

    const body = await request.json().catch(() => ({}));
    const image = body?.image;
    if (typeof image !== 'string' || !/^data:image\/(jpeg|jpg|png|webp);base64,/.test(image)) {
      return errorResponse('Please choose a photo first.');
    }
    if (image.length > MAX_IMAGE_CHARS) return errorResponse('That photo is too large. Please use a smaller one.');

    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const [{ count: mine, error: mineError }, { count: everyone, error: everyoneError }] = await Promise.all([
      supabaseAdmin.from('photo_cleanup_usage').select('id', { count: 'exact', head: true }).eq('user_id', user.id).gte('created_at', since),
      supabaseAdmin.from('photo_cleanup_usage').select('id', { count: 'exact', head: true }).gte('created_at', since),
    ]);
    if (mineError) throw mineError;
    if (everyoneError) throw everyoneError;
    const dailyLimit = intEnv('PHOTO_CLEANUP_DAILY_LIMIT', 30);
    if ((mine ?? 0) >= dailyLimit) {
      return errorResponse(`You've cleaned up ${dailyLimit} photos today. Come back tomorrow for more.`, 429);
    }
    if ((everyone ?? 0) >= intEnv('PHOTO_CLEANUP_GLOBAL_LIMIT', 1000)) {
      return errorResponse('Photo clean-up is very popular today. Please come back tomorrow.', 429);
    }

    const { data: usage, error: usageError } = await supabaseAdmin
      .from('photo_cleanup_usage')
      .insert({ user_id: user.id })
      .select('id')
      .single();
    if (usageError) throw usageError;
    usageId = usage.id;

    const cutout = await removeBackground(image);
    const jpeg = await onWhiteCard(cutout);

    const filePath = `${user.id}/${Date.now()}-clean.jpg`;
    const { error: uploadError } = await supabaseAdmin.storage
      .from(BUCKET)
      .upload(filePath, jpeg, { contentType: 'image/jpeg', upsert: false });
    if (uploadError) throw uploadError;
    const { data } = supabaseAdmin.storage.from(BUCKET).getPublicUrl(filePath);

    return jsonResponse({ image_url: data.publicUrl, remaining_today: Math.max(0, dailyLimit - (mine ?? 0) - 1) });
  } catch (error) {
    console.error('remove-background error', error);
    // A clean-up that failed should not use up one of the person's daily clean-ups.
    if (usageId !== null) await supabaseAdmin.from('photo_cleanup_usage').delete().eq('id', usageId);
    const message = typeof (error as any)?.message === 'string' ? (error as any).message : 'Photo clean-up did not work.';
    const status = message.includes('signed in') || message.includes('session') ? 401 : 400;
    return errorResponse(message, status);
  }
});
