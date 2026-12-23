import { supabase } from './supabase';
import { functionError } from '../context/MarketplaceContext';
import { toDataUri } from './tryOn';
import { t } from '../i18n';

const FILLED = '-filled.png';

/**
 * The real photo behind a "Fill it out, as if worn" picture, or null if the photo is not one.
 * The remove-background function saves the two side by side under matching names.
 */
export function originalOfFilledPhoto(url?: string | null): string | null {
  return url?.endsWith(FILLED) ? `${url.slice(0, -FILLED.length)}-filled-original.jpg` : null;
}

/**
 * Cuts a clothing item out of its photo and puts it on a clean white background.
 * With look 'worn', the piece also comes out filled out, as if someone were wearing it.
 * The cleaned photo is saved to ModTok's clothing-photos storage and its public URL is returned.
 */
export async function cleanUpPhoto(
  uri: string,
  look: 'clean' | 'worn' = 'clean',
): Promise<{ imageUrl: string; remainingToday?: number }> {
  const image = await toDataUri(uri, 1600);
  const { data, error } = await supabase.functions.invoke('remove-background', { body: { image, mode: look } });
  if (error) throw await functionError(error, t('The clean-up did not work. Please try again.'));
  if (!data?.image_url) throw new Error(t('The clean-up did not work. Please try again.'));
  return { imageUrl: data.image_url, remainingToday: data.remaining_today };
}
