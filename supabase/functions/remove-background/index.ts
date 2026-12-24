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
// With { mode: 'worn' } ("Fill it out, as if worn") the piece is first redrawn filled out, as if an
// invisible person were wearing it, with FASHN Agent Images (https://docs.fashn.ai/api-reference/agent-images),
// then cut out the same way. That is 3 FASHN credits instead of 1, and it uses 2 of the person's
// daily clean-ups. Because the result is an AI picture and not the real photo, the original is
// saved next to it: <id>-filled.png and <id>-filled-original.jpg. The app finds the original
// from that name (src/lib/cleanPhoto.ts), so keep the two in step.
//
// Server secrets (supabase secrets set ...):
//   FASHN_API_KEY                  required (the same key virtual try-on uses)
//   PHOTO_CLEANUP_DAILY_LIMIT      clean-ups per person per 24 hours (default 30)
//   PHOTO_CLEANUP_GLOBAL_LIMIT     clean-ups across all of ModTok per 24 hours (default 1000), a spending cap

const FASHN_BASE = 'https://api.fashn.ai/v1';
const MAX_IMAGE_CHARS = 8_000_000; // about 6 MB of image once decoded
const POLL_INTERVAL_MS = 1000;
const POLL_TIMEOUT_MS = 50_000;
const WORN_TIMEOUT_MS = 90_000;
const BUCKET = 'clothing-photos';

// Tuned on real pieces (a jacket, trousers, a printed halter top, a printed dress). Short and
// colors first works best: longer versions came out lighter and redrew the prints.
const WORN_PROMPT = [
  'Ghost mannequin product photo of the exact garment in this photo, on a plain pure white background.',
  "Reproduce the garment's real colors exactly as photographed, equally dark, muted and deep, not lighter, pinker or brighter.",
  'Copy its print or weave motif for motif: same shapes, colors, size, spacing and direction, using no color that is not in the photo, and keep subtle stripes and texture visible.',
  'Keep every seam, trim, band, button, collar, gathering, cuff and label, with the label text unchanged, and any stain, hole or wear.',
  "Keep the garment's real cut: same width, length and proportions, so an oversized piece stays oversized.",
  'Change only the pose and the surroundings: garment upright, straight on, filled out with natural volume as if worn by an invisible person, sleeves or legs hanging evenly, freshly pressed, hems level, pleats and front creases kept, folded cuffs still folded.',
  'If the garment lies slightly turned so that a matching trim is hidden on one side, show it on both sides.',
  'If the item is shoes, a bag, jewelry or another accessory, show it upright in its natural shape instead.',
  'Remove the floor, hanger, hands and everything else. No person, no mannequin, no shadow, nothing floating beside the garment. Show the whole garment, centered.',
  'Make exactly one image.',
].join(' ');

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

/** Runs one FASHN job and returns the URL of its result. */
async function runFashn(modelName: string, inputs: Record<string, unknown>): Promise<string> {
  const started = await fashn('/run', {
    method: 'POST',
    body: JSON.stringify({ model_name: modelName, inputs }),
  });
  if (!started?.id) throw new Error('The clean-up did not work this time. Please try another photo.');

  const deadline = Date.now() + POLL_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
    const status = await fashn(`/status/${started.id}`);
    if (status.status === 'completed' && status.output?.[0]) return status.output[0];
    if (status.status === 'failed' || status.status === 'canceled') {
      console.error(`FASHN ${modelName} failed`, status.error);
      throw new Error('The clean-up did not work this time. Please try another photo.');
    }
  }
  throw new Error('The clean-up took too long. Please try again.');
}

/** Returns the URL of the cut-out item as a transparent PNG. */
const removeBackground = (image: string) => runFashn('background-remove', { image });

/**
 * Returns the URL of the item redrawn filled out, as if worn (2 credits at 2k). At 1k small
 * prints and labels come out wrong, and the older 'edit' model changes colors and prints.
 */
async function makeLookWorn(image: string): Promise<string> {
  const started = await fashn('/agent/images/run', {
    method: 'POST',
    body: JSON.stringify({
      prompt: WORN_PROMPT,
      images: [image],
      aspect_ratio: '3:4',
      resolution: '2k',
      output_format: 'png',
      max_steps: 1, // one picture, so a photo can never cost more than planned
    }),
  });
  if (!started?.id) throw new Error('The clean-up did not work this time. Please try another photo.');

  const deadline = Date.now() + WORN_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
    const run = await fashn(`/agent/status/${started.id}`);
    if (run.status === 'processing') continue;
    const done = run.predictions?.find((p: any) => p.status === 'completed' && p.results?.[0]);
    if (run.status === 'completed' && done) return done.results[0];
    console.error('FASHN agent images failed', run.status, run.error);
    throw new Error('The clean-up did not work this time. Please try another photo.');
  }
  throw new Error('The clean-up took too long. Please try again.');
}

function decodeDataUri(uri: string): { bytes: Uint8Array; contentType: string } {
  const comma = uri.indexOf(',');
  const kind = uri.slice('data:image/'.length, uri.indexOf(';'));
  const jpeg = kind === 'jpeg' || kind === 'jpg';
  return {
    bytes: Uint8Array.from(atob(uri.slice(comma + 1)), (c) => c.charCodeAt(0)),
    contentType: jpeg ? 'image/jpeg' : `image/${kind}`,
  };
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

  let usageIds: number[] = [];
  try {
    const user = await requireUser(request);
    // Each clean-up costs ModTok money, so guests (anonymous profiles) need a free account first.
    if (user.is_anonymous) return errorResponse('Create a free account to clean up photos.', 403);

    const body = await request.json().catch(() => ({}));
    const image = body?.image;
    const worn = body?.mode === 'worn';
    const cost = worn ? 2 : 1;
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
    if ((mine ?? 0) + cost > dailyLimit) {
      return errorResponse(`You've used today's ${dailyLimit} photo clean-ups. Come back tomorrow for more.`, 429);
    }
    if ((everyone ?? 0) + cost > intEnv('PHOTO_CLEANUP_GLOBAL_LIMIT', 1000)) {
      return errorResponse('Photo clean-up is very popular today. Please come back tomorrow.', 429);
    }

    const { data: usage, error: usageError } = await supabaseAdmin
      .from('photo_cleanup_usage')
      .insert(Array.from({ length: cost }, () => ({ user_id: user.id })))
      .select('id');
    if (usageError) throw usageError;
    usageIds = usage.map((row) => row.id);

    const started = Date.now();
    console.log('remove-background: photo received', { chars: image.length, worn });
    const cutoutUrl = await removeBackground(worn ? await makeLookWorn(image) : image);
    console.log('remove-background: FASHN done', { ms: Date.now() - started });
    const png = await downloadCutout(cutoutUrl);

    const name = `${user.id}/${Date.now()}`;
    if (worn) {
      // Saved first: a filled-out picture must never exist without the real photo behind it.
      const original = decodeDataUri(image);
      const { error: originalError } = await supabaseAdmin.storage
        .from(BUCKET)
        .upload(`${name}-filled-original.jpg`, original.bytes, { contentType: original.contentType, upsert: false });
      if (originalError) throw originalError;
    }
    const filePath = `${name}-${worn ? 'filled' : 'clean'}.png`;
    const { error: uploadError } = await supabaseAdmin.storage
      .from(BUCKET)
      .upload(filePath, png, { contentType: 'image/png', upsert: false });
    if (uploadError) throw uploadError;
    const { data } = supabaseAdmin.storage.from(BUCKET).getPublicUrl(filePath);

    return jsonResponse({ image_url: data.publicUrl, remaining_today: Math.max(0, dailyLimit - (mine ?? 0) - cost) });
  } catch (error) {
    console.error('remove-background error', error);
    // A clean-up that failed should not use up one of the person's daily clean-ups.
    if (usageIds.length > 0) await supabaseAdmin.from('photo_cleanup_usage').delete().in('id', usageIds);
    const message = typeof (error as any)?.message === 'string' ? (error as any).message : 'Photo clean-up did not work.';
    const status = message.includes('signed in') || message.includes('session') ? 401 : 400;
    return errorResponse(message, status);
  }
});
