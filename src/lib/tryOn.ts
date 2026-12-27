import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { supabase } from './supabase';
import { functionError } from '../context/MarketplaceContext';
import { t } from '../i18n';

/** 'outfit' = a collage of a whole outfit (shoes and bags included), tried on in one go. */
export type TryOnCategory = 'tops' | 'bottoms' | 'one-pieces' | 'outfit';

// ModTok wardrobe categories the try-on AI can dress someone in. Shoes, bags, jewelry and
// accessories are not supported, so the Try it on button is hidden for them.
const CATEGORY_MAP: Record<string, TryOnCategory> = {
  coats: 'tops',
  jackets: 'tops',
  cardigans: 'tops',
  sweaters: 'tops',
  tops: 'tops',
  blouses: 'tops',
  shirts: 'tops',
  't shirts': 'tops',
  activewear: 'tops',
  pants: 'bottoms',
  skirts: 'bottoms',
  shorts: 'bottoms',
  dresses: 'one-pieces',
};

export function tryOnCategory(category?: string | null): TryOnCategory | null {
  return CATEGORY_MAP[(category ?? '').trim().toLowerCase()] ?? null;
}

/** Thrown by runTryOn when the shopper cancels. `sent` = the AI had already been asked. */
export class TryOnCancelled extends Error {
  constructor(readonly sent: boolean) {
    super('Try-on cancelled');
  }
}

/** Shrinks a photo and returns it as a JPEG data URI, so it uploads quickly. */
export async function toDataUri(uri: string, maxHeight = 1280): Promise<string> {
  const context = ImageManipulator.manipulate(uri);
  context.resize({ height: maxHeight });
  const rendered = await context.renderAsync();
  const result = await rendered.saveAsync({ compress: 0.85, format: SaveFormat.JPEG, base64: true });
  if (!result.base64) throw new Error(t('Could not read that photo.'));
  return `data:image/jpeg;base64,${result.base64}`;
}

/**
 * Puts a piece of clothing on the person in the photo: the shopper, or a ModTok model.
 * The shopper's photo is sent for this one try-on only and is never saved by ModTok.
 * Returns the result as an image URI that can be shown in an <Image>.
 */
export async function runTryOn(options: {
  garmentImage: string;
  category: TryOnCategory;
  personPhotoUri: string;
  /** Wardrobe category of each piece in an outfit, so the AI knows which clothes to replace. */
  pieces?: string[];
  /** Aborted when the shopper taps Cancel. */
  signal?: AbortSignal;
}): Promise<{ image: string; remainingToday?: number }> {
  const garment_image = options.garmentImage.startsWith('https://')
    ? options.garmentImage
    : await toDataUri(options.garmentImage);
  const person_image = await toDataUri(options.personPhotoUri);
  // Cancelled before anything was sent: it costs nothing and doesn't count.
  if (options.signal?.aborted) throw new TryOnCancelled(false);

  // The models' photos are in the app, so 'self' (use the photo that was sent) covers them too.
  // 'female' and 'male' are the server's two older models, for app versions up to 1.3.1.
  const { data, error } = await supabase.functions.invoke('virtual-try-on', {
    body: { garment_image, person_image, person: 'self', category: options.category, pieces: options.pieces },
    signal: options.signal,
  });
  if (options.signal?.aborted) throw new TryOnCancelled(true);
  if (error) throw await functionError(error, t('Try-on did not work. Please try again.'));
  if (!data?.image) throw new Error(t('Try-on did not work. Please try again.'));
  return { image: data.image, remainingToday: data.remaining_today };
}
