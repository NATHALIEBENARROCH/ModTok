// ModTok speaks the phone's language: French, Italian or Spanish when the phone (or ModTok in
// Settings > ModTok > Language) is set to one of them, English otherwise.
//
// Text is written in English in the code and wrapped in t(). The English sentence is the key
// for its translation in fr.ts, it.ts and es.ts, so a missing translation simply shows the English.
//   t('Add a price')                          -> "Ajoutez un prix"
//   t('Ships from {city}', { city: 'Paris' }) -> "Expédié depuis Paris"
// Run `node scripts/check-translations.js` to list text that is not translated yet.
import { getLocales } from 'expo-localization';
import { ES } from './es';
import { FR } from './fr';
import { IT } from './it';

export type Language = 'en' | 'fr' | 'it' | 'es';

/** One English word that other languages say in two ways: the button on a person, and the people you follow. */
const EN: Record<string, string> = { 'Following (button)': 'Following' };

const TRANSLATIONS: Record<Language, Record<string, string>> = { en: EN, fr: FR, it: IT, es: ES };

/** Each language's own name, shown in Settings. */
const LANGUAGE_NAMES: Record<Language, string> = { en: 'English', fr: 'Français', it: 'Italiano', es: 'Español' };

function detectLocale(): { language: Language; region: string | null } {
  try {
    const locales = getLocales();
    // The first language in the phone's list that ModTok speaks: Spanish for Catalan, then Spanish.
    const codes = locales.map((locale) => locale.languageCode?.toLowerCase());
    return {
      language: codes.find((code): code is Language => !!code && code in TRANSLATIONS) ?? 'en',
      region: locales[0]?.regionCode?.toUpperCase() ?? null,
    };
  } catch {
    return { language: 'en', region: null };
  }
}

const detected = detectLocale();

/** The app's language, fixed while the app runs (iOS restarts apps when it changes). */
export const language: Language = detected.language;
export const languageName = LANGUAGE_NAMES[language];
export const isFrench = language === 'fr';
/** The phone's region (for example FR, CA, US), used to pick the marketplace to show first. */
export const deviceRegion = detected.region;
/** Locale for numbers, dates and money. Spanish in the U.S. writes $1,234.50; in Spain, 1234,50. */
export const numberLocale = {
  en: 'en-US',
  fr: 'fr-FR',
  it: 'it-IT',
  es: deviceRegion === 'US' || deviceRegion === 'CA' ? 'es-US' : 'es-ES',
}[language];

type Vars = Record<string, string | number | null | undefined>;

function fill(text: string, vars?: Vars): string {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (match, key) => (key in vars ? String(vars[key] ?? '') : match));
}

/** Translates English app text. Unknown text is returned as it is. */
export function t(text: string, vars?: Vars): string {
  return fill(TRANSLATIONS[language][text] ?? text, vars);
}

/** One form for 1, another for any other count: tn(n, '{n} piece', '{n} pieces'). */
export function tn(count: number, one: string, other: string, vars?: Vars): string {
  // French uses the singular for 0 and 1; the others only for 1.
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
