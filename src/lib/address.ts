// Addresses for shipping in Canada, the United States and France.
import { t } from '../i18n';

export type Country = 'US' | 'CA' | 'FR';

export const COUNTRY_NAMES: Record<Country, string> = { CA: t('Canada'), US: t('United States'), FR: t('France') };

/** Countries a buyer can ship to from a seller in this country (same marketplace). */
export function countriesServedFrom(country: Country): Country[] {
  return country === 'FR' ? ['FR'] : ['CA', 'US'];
}

/** Turns any stored value into a supported country (US when unknown). */
export function toCountry(value?: string | null): Country {
  const code = String(value ?? '').toUpperCase();
  return code === 'CA' || code === 'FR' ? code : 'US';
}

/** French addresses have no state or province. */
export function hasRegion(country: Country): boolean {
  return country !== 'FR';
}

/** Field names change with the country: State/ZIP code in the US, Province/Postal code in Canada. */
export function addressLabels(country: Country) {
  if (country === 'FR') return { region: '', regionPlaceholder: '', postal: t('Postal code'), postalPlaceholder: '75003' };
  return country === 'CA'
    ? { region: t('Province'), regionPlaceholder: 'QC', postal: t('Postal code'), postalPlaceholder: 'H2X 1Y4' }
    : { region: t('State'), regionPlaceholder: 'NY', postal: t('ZIP code'), postalPlaceholder: '10001' };
}

const PROVINCES = ['AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'QC', 'SK', 'YT'];

/** "h2x1y4" becomes "H2X 1Y4"; "75 003" becomes "75003"; US ZIP codes are only trimmed. */
export function normalizePostalCode(country: Country, value: string): string {
  const trimmed = value.trim().toUpperCase();
  if (country === 'FR') return trimmed.replace(/\s/g, '');
  if (country !== 'CA') return trimmed;
  const compact = trimmed.replace(/[\s-]/g, '');
  return compact.length === 6 ? `${compact.slice(0, 3)} ${compact.slice(3)}` : trimmed;
}

/** Returns a message to show when the province/state or postal code looks wrong, or null. */
export function addressProblem(country: Country, region: string, postalCode: string): { title: string; message: string } | null {
  const code = region.trim().toUpperCase();
  const postal = normalizePostalCode(country, postalCode);
  if (country === 'FR') {
    if (!/^\d{5}$/.test(postal)) {
      return { title: t('Check postal code'), message: t('Enter a 5-digit French postal code, for example 75003.') };
    }
    return null;
  }
  if (country === 'CA') {
    if (!PROVINCES.includes(code)) {
      return { title: t('Check province'), message: t('Use the 2-letter province code, for example QC or ON.') };
    }
    if (!/^[A-Z]\d[A-Z] \d[A-Z]\d$/.test(postal)) {
      return { title: t('Check postal code'), message: t('Enter a Canadian postal code, for example H2X 1Y4.') };
    }
    return null;
  }
  if (!/^[A-Z]{2}$/.test(code)) {
    return { title: t('Check state'), message: t('Use the 2-letter state code, for example NY.') };
  }
  if (!/^\d{5}(-\d{4})?$/.test(postal)) {
    return { title: t('Check ZIP code'), message: t('Enter a 5-digit US ZIP code.') };
  }
  return null;
}
