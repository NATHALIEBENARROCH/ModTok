// "Style me": 3 outfits from your own closet for an occasion and the weather, plus pieces from
// the ModTok marketplace that would complete the look. See supabase/functions/ai-stylist.
import { supabase } from './supabase';
import { functionError } from '../context/MarketplaceContext';
import { language, t } from '../i18n';

export type StyledOutfit = { name: string; item_ids: string[]; why: string };
export type LookGap = { category: string; why: string };
export type LookListing = {
  id: string;
  title: string;
  category: string;
  brand: string | null;
  size: string | null;
  price_cents: number;
  currency: string;
  image_urls: string[];
};

export type StyleMeResult = {
  outfits: StyledOutfit[];
  gaps: LookGap[];
  listings: LookListing[];
  source: 'ai' | 'basic';
  remaining_today?: number;
};

export async function styleMe(options: { occasion: string; weather: string; note?: string }): Promise<StyleMeResult> {
  const { data, error } = await supabase.functions.invoke('ai-stylist', {
    body: { ...options, language },
  });
  if (error) throw await functionError(error, t('Style me did not work. Please try again.'));
  if (!Array.isArray(data?.outfits)) throw new Error(t('Style me did not work. Please try again.'));
  return data as StyleMeResult;
}
