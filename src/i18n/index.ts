// ModTok speaks the iPhone's language: French when the phone (or ModTok in
// Settings > ModTok > Language) is set to French, English otherwise.
//
// Text is written in English in the code and wrapped in t(). The English sentence is the key
// for its French translation in fr.ts, so a missing translation simply shows the English.
//   t('Add a price')                          -> "Ajoutez un prix"
//   t('Ships from {city}', { city: 'Paris' }) -> "Expédié depuis Paris"
// Run `node scripts/check-translations.js` to list text that has no French yet.
import { getLocales } from 'expo-localization';
import { FR } from './fr';

export type Language = 'en' | 'fr';

function detectLocale(): { language: Language; region: string | null } {
  try {
    const locale = getLocales()[0];
    return {
      language: locale?.languageCode?.toLowerCase() === 'fr' ? 'fr' : 'en',
      region: locale?.regionCode?.toUpperCase() ?? null,
    };
  } catch {
    return { language: 'en', region: null };
  }
}

const detected = detectLocale();

/** The app's language, fixed while the app runs (iOS restarts apps when it changes). */
export const language: Language = detected.language;
export const isFrench = language === 'fr';
/** The phone's region (for example FR, CA, US), used to pick the marketplace to show first. */
export const deviceRegion = detected.region;
/** Locale for numbers, dates and money. */
export const numberLocale = isFrench ? 'fr-FR' : 'en-US';

type Vars = Record<string, string | number | null | undefined>;

function fill(text: string, vars?: Vars): string {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (match, key) => (key in vars ? String(vars[key] ?? '') : match));
}

/** Translates English app text. Unknown text is returned as it is. */
export function t(text: string, vars?: Vars): string {
  const translated = isFrench ? FR[text] : undefined;
  return fill(translated ?? text, vars);
}

/** One form for 1, another for any other count: tn(n, '{n} piece', '{n} pieces'). */
export function tn(count: number, one: string, other: string, vars?: Vars): string {
  // French uses the singular for 0 and 1; English only for 1.
  const singular = isFrench ? Math.abs(count) < 2 : count === 1;
  return t(singular ? one : other, { n: count, ...vars });
}

/** Date in the app's language, for example "Dec 16, 2026" or "16 déc. 2026". */
export function formatDate(value: string | number | Date, options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', year: 'numeric' }): string {
  try {
    return new Date(value).toLocaleDateString(numberLocale, options);
  } catch {
    return new Date(value).toDateString();
  }
}
