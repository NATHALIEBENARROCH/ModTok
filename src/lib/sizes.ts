import { useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getLocales } from 'expo-localization';
import { t } from '../i18n';

/** Saved for bags, scarves and anything else that has no size. */
export const ONE_SIZE = 'One size';

/**
 * Sizes are saved as the text buyers read: "M", "EU 38", "US 8.5", "W32" (waist in inches)
 * or "One size". Letters mean about the same everywhere, so they carry no system.
 */
export type SizeSystem = 'US' | 'UK' | 'EU' | 'FR' | 'IT' | 'AU' | 'JP' | 'W';

const LETTERS = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'];

const range = (from: number, to: number, step: number): string[] => {
  const sizes: string[] = [];
  for (let size = from; size <= to; size += step) sizes.push(String(size));
  return sizes;
};

const CLOTHES: Partial<Record<SizeSystem, string[]>> = {
  US: range(0, 20, 2),
  UK: range(4, 24, 2),
  EU: range(32, 50, 2),
  FR: range(34, 52, 2),
  IT: range(36, 54, 2),
  AU: range(4, 24, 2),
  JP: range(5, 19, 2),
};
const PANTS: Partial<Record<SizeSystem, string[]>> = { ...CLOTHES, W: range(24, 40, 1) };
const SUITS: Partial<Record<SizeSystem, string[]>> = {
  US: range(34, 50, 2),
  UK: range(34, 50, 2),
  EU: range(44, 60, 2),
  FR: range(44, 60, 2),
  IT: range(44, 60, 2),
};
const SHOES: Partial<Record<SizeSystem, string[]>> = {
  US: [...range(5, 12, 0.5), '13'],
  UK: [...range(2, 11, 0.5), '12'],
  EU: range(35, 47, 1),
  IT: range(34, 46, 1),
  AU: [...range(5, 12, 0.5), '13'],
  JP: range(22, 30, 0.5),
};
// Belts, rings and hats: the numbers vary too much for buttons, so they are typed.
const TYPED_ONLY: Partial<Record<SizeSystem, string[]>> = { US: [], UK: [], EU: [], FR: [], IT: [] };

export interface CategorySizes {
  /** Sizes that need no system: letters and One size. */
  plain: string[];
  /** Number sizes for each system on offer (none for bags). */
  systems: Partial<Record<SizeSystem, string[]>>;
}

export function sizesForCategory(category?: string | null): CategorySizes {
  const value = category ?? '';
  if (/shoe|boot|sneaker|heel|sandal/i.test(value)) return { plain: [], systems: SHOES };
  if (/\bbag/i.test(value)) return { plain: [ONE_SIZE, 'S', 'M', 'L'], systems: {} };
  if (/jewel|accessor|\bhat|belt|scar/i.test(value)) return { plain: [ONE_SIZE, 'S', 'M', 'L'], systems: TYPED_ONLY };
  if (/pant|jean|\bshorts?\b/i.test(value)) return { plain: [...LETTERS, ONE_SIZE], systems: PANTS };
  if (/suit/i.test(value)) return { plain: [...LETTERS, ONE_SIZE], systems: SUITS };
  return { plain: [...LETTERS, ONE_SIZE], systems: CLOTHES };
}

export function systemLabel(system: SizeSystem): string {
  switch (system) {
    case 'US': return t('US / Canada');
    case 'UK': return t('UK');
    case 'EU': return t('Europe (EU)');
    case 'FR': return t('France (FR)');
    case 'IT': return t('Italy (IT)');
    case 'AU': return t('Australia (AU)');
    case 'JP': return t('Japan (JP)');
    case 'W': return t('Waist in inches (W)');
  }
}

export function formatSize(system: SizeSystem, number: string): string {
  return system === 'W' ? `W${number}` : `${system} ${number}`;
}

/** "EU 38" is { system: 'EU', number: '38' }; "M" or a bare "38" has no system. */
export function parseSize(size: string): { system: SizeSystem | null; number: string } {
  const match = /^(US|UK|EU|FR|IT|AU|JP)\s*(\d.*)$/i.exec(size) ?? /^(W)\s*(\d.*)$/i.exec(size);
  return match ? { system: match[1].toUpperCase() as SizeSystem, number: match[2] } : { system: null, number: size };
}

/** A typed size as it is saved: " 2x " is "2X", and "38" gets the chosen system, "EU 38". */
export function cleanSize(text: string, system?: SizeSystem | null): string {
  const value = text.trim().replace(/\s+/g, ' ').toUpperCase()
    .replace(/^(\d+(?:[.,]\d+)?) ?(US|UK|EU|FR|IT|AU|JP)$/, '$2 $1'); // "38 EU" is "EU 38"
  if (value === ONE_SIZE.toUpperCase()) return ONE_SIZE;
  const parsed = parseSize(value);
  if (parsed.system) return formatSize(parsed.system, parsed.number);
  // Plain numbers like 38, 8.5, 8,5 or 8 1/2. "2X" and "10-12 ANS" are kept as typed.
  if (system && /^\d+([.,]\d+)?( \d\/\d)?$/.test(value)) return formatSize(system, value.replace(',', '.'));
  return value;
}

/** "Size M", "Size EU 38", "One size", or null when no size was given. */
export function sizeText(size?: string | null): string | null {
  if (!size) return null;
  return size === ONE_SIZE ? t('One size') : t('Size {size}', { size });
}

const STORAGE_KEY = 'modtok.sizeSystem';

function systemForPhone(): SizeSystem {
  const region = getLocales()[0]?.regionCode;
  if (region === 'GB' || region === 'IE') return 'UK';
  if (region === 'FR' || region === 'IT' || region === 'AU' || region === 'JP') return region;
  if (region && ['DE', 'ES', 'BE', 'NL', 'CH', 'AT', 'PT', 'SE', 'DK', 'NO', 'FI', 'PL', 'GR', 'LU'].includes(region)) return 'EU';
  return 'US';
}

/**
 * The size system in use: the one of the current size, else the last one this person chose,
 * else the usual one where the phone is. Null when the category has no number sizes.
 */
export function useSizeSystem(category: string | null | undefined, currentSize: string) {
  const [system, setSystem] = useState<SizeSystem>(() => parseSize(currentSize).system ?? systemForPhone());
  const settled = useRef(Boolean(parseSize(currentSize).system));

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((saved) => { if (active && saved && !settled.current) setSystem(saved as SizeSystem); })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);

  const choose = (next: SizeSystem) => {
    settled.current = true;
    setSystem(next);
    if (next !== 'W') AsyncStorage.setItem(STORAGE_KEY, next).catch(() => undefined);
  };

  const offered = Object.keys(sizesForCategory(category).systems) as SizeSystem[];
  const shown = offered.length === 0 ? null : offered.includes(system) ? system : system === 'FR' && offered.includes('EU') ? 'EU' : offered[0];
  return [shown, choose] as const;
}
