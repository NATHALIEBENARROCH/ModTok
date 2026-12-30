import { useCallback, useEffect, useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { deviceRegion, numberLocale, t } from '../i18n';

// The currency each person picks to SEE prices in, and to note what a piece cost.
// It never changes what is charged: checkout, orders, bids and payouts stay in the listing's
// own currency (US dollars, or euros in France). Converted prices are always shown with "≈".

export const CURRENCIES = ['USD', 'CAD', 'EUR', 'GBP', 'CHF', 'AUD', 'JPY', 'ILS', 'MAD', 'SAR', 'AED', 'SEK', 'NOK', 'DKK'] as const;
export type CurrencyCode = (typeof CURRENCIES)[number];

export const CURRENCY_NAMES: Record<CurrencyCode, string> = {
  USD: t('US dollar'),
  CAD: t('Canadian dollar'),
  EUR: t('Euro'),
  GBP: t('British pound'),
  CHF: t('Swiss franc'),
  AUD: t('Australian dollar'),
  JPY: t('Japanese yen'),
  ILS: t('Israeli shekel'),
  MAD: t('Moroccan dirham'),
  SAR: t('Saudi riyal'),
  AED: t('UAE dirham'),
  SEK: t('Swedish krona'),
  NOK: t('Norwegian krone'),
  DKK: t('Danish krone'),
};

/** Short signs that can't be mistaken for one another (a bare "$" could be several dollars). */
export const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  USD: 'US$', CAD: 'CA$', EUR: '€', GBP: '£', CHF: 'CHF', AUD: 'A$', JPY: '¥',
  ILS: '₪', MAD: 'MAD', SAR: 'SAR', AED: 'AED', SEK: 'SEK', NOK: 'NOK', DKK: 'DKK',
};

const EURO_COUNTRIES = ['AT', 'BE', 'BG', 'CY', 'DE', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR', 'IE', 'IT', 'LT', 'LU', 'LV', 'MC', 'MT', 'NL', 'PT', 'SI', 'SK'];
const COUNTRY_CURRENCY: Record<string, CurrencyCode> = {
  CA: 'CAD', GB: 'GBP', CH: 'CHF', LI: 'CHF', AU: 'AUD', JP: 'JPY', IL: 'ILS', MA: 'MAD',
  SA: 'SAR', AE: 'AED', SE: 'SEK', NO: 'NOK', DK: 'DKK',
};

export function toCurrencyCode(value?: string | null): CurrencyCode | null {
  const code = String(value ?? '').toUpperCase();
  return (CURRENCIES as readonly string[]).includes(code) ? (code as CurrencyCode) : null;
}

/** The phone's own currency, used until the person picks one. */
const phoneCurrency: CurrencyCode =
  COUNTRY_CURRENCY[deviceRegion ?? ''] ?? (EURO_COUNTRIES.includes(deviceRegion ?? '') ? 'EUR' : 'USD');

/** Prices saved before pieces had a currency were typed next to a "$": the phone's dollars, else US dollars. */
const UNLABELED_CURRENCY: CurrencyCode = phoneCurrency === 'CAD' || phoneCurrency === 'AUD' ? phoneCurrency : 'USD';
export const priceCurrencyOf = (item?: { price?: number | null; priceCurrency?: string | null } | null): CurrencyCode | null =>
  toCurrencyCode(item?.priceCurrency) ?? (item?.price ? UNLABELED_CURRENCY : null);

// ── Today's exchange rates ────────────────────────────────────────────────────
type Rates = { savedAt: number; perUsd: Partial<Record<CurrencyCode, number>> };
type State = { currency: CurrencyCode; rates: Rates | null };

const CURRENCY_KEY = 'modtok.displayCurrency';
const RATES_KEY = 'modtok.exchangeRates';
// Central bank rates, free, no key. Nothing about the person is sent.
const RATES_URL = `https://api.frankfurter.dev/v2/rates?base=USD&quotes=${CURRENCIES.filter((code) => code !== 'USD').join(',')}`;
const REFRESH_AFTER = 12 * 60 * 60 * 1000;
const RETRY_AFTER = 60 * 1000;
/** Older rates are not used: prices then show in their own currency. */
const TOO_OLD = 7 * 24 * 60 * 60 * 1000;

let state: State = { currency: phoneCurrency, rates: null };
const listeners = new Set<() => void>();
const update = (changes: Partial<State>) => {
  state = { ...state, ...changes };
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
const snapshot = () => state;

/** Reads the answer: a list of { quote, rate }. Anything that is not a real rate is dropped. */
export function parseRates(body: unknown): Rates['perUsd'] {
  const perUsd: Rates['perUsd'] = {};
  if (Array.isArray(body)) {
    for (const row of body) {
      const code = toCurrencyCode(row?.quote);
      if (code && (row.base ?? 'USD') === 'USD' && typeof row.rate === 'number' && row.rate > 0) perUsd[code] = row.rate;
    }
  }
  return perUsd;
}

let picked = false;
const loaded = Promise.all([
  AsyncStorage.getItem(CURRENCY_KEY).then((saved) => {
    const code = toCurrencyCode(saved);
    if (code && !picked) update({ currency: code });
  }),
  AsyncStorage.getItem(RATES_KEY).then((saved) => {
    const rates = saved ? (JSON.parse(saved) as Rates) : null;
    if (rates?.perUsd && rates.savedAt) update({ rates });
  }),
]).catch(() => undefined);

let lastTry = 0;
async function refreshRates() {
  await loaded;
  const now = Date.now();
  if (now - lastTry < RETRY_AFTER || (state.rates && now - state.rates.savedAt < REFRESH_AFTER)) return;
  lastTry = now;
  try {
    const response = await fetch(RATES_URL);
    if (!response.ok) return;
    const perUsd = parseRates(await response.json());
    if (Object.keys(perUsd).length === 0) return;
    const rates = { savedAt: now, perUsd };
    update({ rates });
    await AsyncStorage.setItem(RATES_KEY, JSON.stringify(rates));
  } catch {
    // No connection: keep the last rates, or show prices in their own currency.
  }
}

export function setDisplayCurrency(currency: CurrencyCode) {
  picked = true;
  update({ currency });
  AsyncStorage.setItem(CURRENCY_KEY, currency).catch(() => undefined);
}

export const displayCurrency = () => state.currency;

/** The same amount in another currency, or null when today's rate isn't known. */
export function convertCents(cents: number, from: string, to: string): number | null {
  const source = toCurrencyCode(from);
  const target = toCurrencyCode(to);
  if (!source || !target) return null;
  if (source === target) return cents;
  const { rates } = state;
  if (!rates || Date.now() - rates.savedAt > TOO_OLD) return null;
  const rate = (code: CurrencyCode) => (code === 'USD' ? 1 : rates.perUsd[code]);
  const fromRate = rate(source);
  const toRate = rate(target);
  return fromRate && toRate ? Math.round((cents / fromRate) * toRate) : null;
}

/** "$12.50", or "12,50 €" for euros. US dollars read "US$12.50" for people who use another currency. */
export function formatMoney(cents: number, currency: string = 'usd', whole = false): string {
  const code = String(currency || 'usd').toUpperCase();
  const digits = whole ? { minimumFractionDigits: 0, maximumFractionDigits: 0 } : {};
  try {
    const text = new Intl.NumberFormat(code === 'EUR' ? 'fr-FR' : numberLocale, { style: 'currency', currency: code, ...digits }).format(cents / 100);
    return code === 'USD' && state.currency !== 'USD' ? text.replace(/^(-?)\$/, '$1US$$') : text;
  } catch {
    return `${(cents / 100).toFixed(whole ? 0 : 2)} ${code}`;
  }
}

export function useCurrency() {
  const { currency, rates } = useSyncExternalStore(subscribe, snapshot, snapshot);
  useEffect(() => { void refreshRates(); }, []);

  /** "CA$69", or null when the price is already in the person's currency or can't be converted. */
  const about = useCallback((cents: number, from: string): string | null => {
    if (toCurrencyCode(from) === currency) return null;
    const converted = convertCents(cents, from, currency);
    return converted === null ? null : formatMoney(converted, currency, converted >= 1000);
  }, [currency, rates]);

  /** For browsing: "≈ CA$69" in the person's currency, or the exact price when nothing needs converting. */
  const show = useCallback((cents: number, from: string = 'usd'): string => {
    const converted = about(cents, from);
    return converted ? `≈ ${converted}` : formatMoney(cents, from);
  }, [about]);

  return { currency, setCurrency: setDisplayCurrency, about, show };
}
