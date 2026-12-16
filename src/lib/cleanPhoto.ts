import { supabase } from './supabase';
import { functionError } from '../context/MarketplaceContext';
import { toDataUri } from './tryOn';
import { t } from '../i18n';

/**
 * Cuts a clothing item out of its photo and puts it on a clean white background.
 * The cleaned photo is saved to ModTok's clothing-photos storage and its public URL is returned.
 */
export async function cleanUpPhoto(uri: string): Promise<{ imageUrl: string; remainingToday?: number }> {
  const image = await toDataUri(uri, 1600);
  const { data, error } = await supabase.functions.invoke('remove-background', { body: { image } });
  if (error) throw await functionError(error, t('The clean-up did not work. Please try again.'));
  if (!data?.image_url) throw new Error(t('The clean-up did not work. Please try again.'));
  return { imageUrl: data.image_url, remainingToday: data.remaining_today };
}
