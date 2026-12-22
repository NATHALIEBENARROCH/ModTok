import { useEffect, useState } from 'react';
import { supabase } from './supabase';
import { parseSize } from './sizes';
import { useSocial } from '../context/SocialContext';

// Brand accounts sell free for their first 3 months, then ModTok keeps 10% of the item
// price. The server decides the real fee (BRAND_SALE_BPS / BRAND_FREE_DAYS on the
// marketplace-checkout function); these numbers are only for what the app shows.
export const BRAND_FEE_PERCENT = 10;
export const BRAND_FREE_DAYS = 92;

/** The day the free period ends, or null when not known yet (it starts on the first save). */
export function brandFreeUntil(brandSince: string | null | undefined): Date | null {
  if (!brandSince) return null;
  const since = new Date(brandSince);
  if (Number.isNaN(since.getTime())) return null;
  return new Date(since.getTime() + BRAND_FREE_DAYS * 24 * 60 * 60 * 1000);
}

/** When the signed-in account became a brand (null before the brand SQL is run). */
export function useBrandSince(): string | null {
  const { myUserId, myProfile } = useSocial();
  const [since, setSince] = useState<string | null>(null);
  useEffect(() => {
    if (!myUserId || myProfile?.account_type !== 'brand') return;
    supabase
      .from('profiles')
      .select('brand_since')
      .eq('id', myUserId)
      .maybeSingle()
      .then(({ data }) => setSince((data as any)?.brand_since ?? null));
  }, [myUserId, myProfile?.account_type]);
  return since;
}

const SYSTEM_ORDER = ['US', 'UK', 'EU', 'FR', 'IT', 'AU', 'JP', 'W'];
const SIZE_ORDER = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL', '1X', '2X', '3X'];
/** XS, S, M, L... then numbers in each system (US 2, US 4, EU 36, EU 38), then anything else. */
export function sortSizes<T extends { size?: string | null }>(rows: T[]): T[] {
  const rank = (size?: string | null) => {
    const value = (size ?? '').trim().toUpperCase();
    const named = SIZE_ORDER.indexOf(value);
    if (named >= 0) return named;
    const { system, number: digits } = parseSize(value);
    const number = parseFloat(digits.replace(',', '.'));
    const group = system ? SYSTEM_ORDER.indexOf(system) + 1 : 0;
    return Number.isFinite(number) ? 100 + group * 1000 + number : 100000;
  };
  return rows.slice().sort((a, b) => rank(a.size) - rank(b.size) || String(a.size).localeCompare(String(b.size)));
}
