import { requireUser, supabaseAdmin } from '../_shared/clients.ts';
import { errorResponse, handleCors, jsonResponse } from '../_shared/http.ts';

// "Clean up background" for clothing photos, powered by FASHN background removal
// (https://docs.fashn.ai/api-reference/background-remove).
//
// The app sends the photo of one clothing item. FASHN cuts the item out as a transparent PNG,
// which this function saves in the clothing-photos bucket and returns as a public URL. The app
// shows it on its white photo backgrounds. No image processing runs here, so the function stays
// well inside Supabase's CPU and memory limits.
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

/** Returns the URL of the cut-out item as a transparent PNG. */
async function removeBackground(image: string): Promise<string> {
  const started = await fashn('/run', {
    method: 'POST',
    body: JSON.stringify({ model_name: 'background-remove', inputs: { image } }),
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

/** Downloads FASHN's transparent cut-out (a PNG on FASHN's CDN). */
async function downloadCutout(url: string): Promise<Uint8Array> {
  if (!url.startsWith('https://')) throw new Error('The clean-up did not work this time. Please try another photo.');
  const response = await fetch(url);
  if (!response.ok) throw new Error('The clean-up did not work this time. Please try another photo.');
  return new Uint8Array(await response.arrayBuffer());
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

    const started = Date.now();
    console.log('remove-background: photo received', { chars: image.length });
    const cutoutUrl = await removeBackground(image);
    console.log('remove-background: FASHN done', { ms: Date.now() - started });
    const png = await downloadCutout(cutoutUrl);

    const filePath = `${user.id}/${Date.now()}-clean.png`;
    const { error: uploadError } = await supabaseAdmin.storage
      .from(BUCKET)
      .upload(filePath, png, { contentType: 'image/png', upsert: false });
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
