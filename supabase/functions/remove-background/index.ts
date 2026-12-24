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
// invisible person were wearing it, with FASHN edit (https://docs.fashn.ai/api-reference/edit),
// then cut out the same way. That is 2 FASHN credits instead of 1, so it uses 2 of the person's
// daily clean-ups. Because the result is an AI picture and not the real photo, the original is
// saved next to it: <id>-filled.png and <id>-filled-original.jpg. The app finds the original
// from that name (src/lib/cleanPhoto.ts), so keep the two in step.
//
// Server secrets (supabase secrets set ...):
//   FASHN_API_KEY                  required (the same key virtual try-on uses)
//   PHOTO_CLEANUP_DAILY_LIMIT      clean-ups per person per 24 hours (default 30)
//   WORN_LOOK_MODE                 FASHN quality for the worn look: balanced (default, 1 credit) or
//                                  quality (2 credits, slower)
//   PHOTO_CLEANUP_GLOBAL_LIMIT     clean-ups across all of ModTok per 24 hours (default 1000), a spending cap

const FASHN_BASE = 'https://api.fashn.ai/v1';
const MAX_IMAGE_CHARS = 8_000_000; // about 6 MB of image once decoded
const POLL_INTERVAL_MS = 1000;
const POLL_TIMEOUT_MS = 70_000;
const BUCKET = 'clothing-photos';

const WORN_PROMPT = [
  'Turn this photo into a professional ghost mannequin product photo of the main clothing item.',
  'Show the item upright, facing the camera, filled out with natural three-dimensional volume as if worn by an invisible person: rounded shoulders, chest, waist and hips, sleeves or legs hanging naturally, fabric draping with gravity.',
  'The photo may be taken at an angle from above: correct the perspective, so the item is seen perfectly straight on at chest height with true proportions, upright and hanging evenly, with both sleeves or legs hanging evenly at the sides and fully inside the frame.',
  'Smooth out creases and wrinkles from lying flat, so it looks freshly pressed. Keep creases that belong to the design, such as pleats, darts and the pressed front creases of trousers, sharp and straight. Keep it styled as in the photo: buttons stay done up or open, and rolled or folded cuffs stay rolled, just neat and even on both sides.',
  'Sleeves: full and rounded down to the cuff, held slightly away from the body at the same angle on both sides, with a clear gap between each sleeve and the body.',
  'Hems and horizontal border bands: level and continuous all the way across, with every band in its real order and width. If the back hem is longer than the front, keep it showing below.',
  'Trousers, jeans and shorts: waistband level, both legs straight, the same length and slightly apart, hems even.',
  'Keep the item itself exactly the same: same colors, print, pattern placement, fabric texture, neckline, sleeve length, hem length, buttons, zips, seams, trims, logos, the lining and the brand label inside the neck if they show, and any visible stains, holes or wear.',
  'Prints and patterns: copy the real motif from the photo, with the same shapes, colors, size, spacing, direction and amount of plain background between motifs. Do not simplify it, make it denser or replace it with a similar pattern.',
  'Work out how the item is really made. If it lies slightly turned or folded, so that a trim, band or seam is hidden on one side but its matching half shows on the other, show it on both sides, as it would look from the front when worn. Details that are clearly single, such as one chest pocket, a side bow, an asymmetric hem or a logo, stay single and on their own side.',
  'Keep the true color of the fabric, without the color cast or shadows of the room, and do not make it greyer, darker or browner. Do not add, remove or redesign any detail.',
  'If the item is shoes, a bag, jewelry or another accessory, show it upright in its natural shape instead.',
  'Remove the floor, carpet, bed, hanger, hands, person and every other object.',
  'No visible mannequin and no body. Show the whole item, centered, on a plain pure white background with soft even studio light.',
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
 * Returns the URL of the item redrawn filled out, as if worn. Balanced (the default) costs 1 credit at 2k
 * just as at 1k, and small prints need the extra detail.
 */
const makeLookWorn = (image: string) =>
  runFashn('edit', {
    image,
    prompt: WORN_PROMPT,
    resolution: '2k',
    generation_mode: Deno.env.get('WORN_LOOK_MODE') === 'quality' ? 'quality' : 'balanced',
    output_format: 'png',
  });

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
