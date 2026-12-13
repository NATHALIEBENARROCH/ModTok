// Addresses for shipping in Canada and the United States.

export type Country = 'US' | 'CA';

export const COUNTRY_NAMES: Record<Country, string> = { CA: 'Canada', US: 'United States' };

/** Field names change with the country: State/ZIP code in the US, Province/Postal code in Canada. */
export function addressLabels(country: Country) {
  return country === 'CA'
    ? { region: 'Province', regionPlaceholder: 'QC', postal: 'Postal code', postalPlaceholder: 'H2X 1Y4' }
    : { region: 'State', regionPlaceholder: 'NY', postal: 'ZIP code', postalPlaceholder: '10001' };
}

const PROVINCES = ['AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'QC', 'SK', 'YT'];

/** "h2x1y4" becomes "H2X 1Y4"; US ZIP codes are only trimmed. */
export function normalizePostalCode(country: Country, value: string): string {
  const trimmed = value.trim().toUpperCase();
  if (country !== 'CA') return trimmed;
  const compact = trimmed.replace(/[\s-]/g, '');
  return compact.length === 6 ? `${compact.slice(0, 3)} ${compact.slice(3)}` : trimmed;
}

/** Returns a message to show when the province/state or postal code looks wrong, or null. */
export function addressProblem(country: Country, region: string, postalCode: string): { title: string; message: string } | null {
  const code = region.trim().toUpperCase();
  const postal = normalizePostalCode(country, postalCode);
  if (country === 'CA') {
    if (!PROVINCES.includes(code)) {
      return { title: 'Check province', message: 'Use the 2-letter province code, for example QC or ON.' };
    }
    if (!/^[A-Z]\d[A-Z] \d[A-Z]\d$/.test(postal)) {
      return { title: 'Check postal code', message: 'Enter a Canadian postal code, for example H2X 1Y4.' };
    }
    return null;
  }
  if (!/^[A-Z]{2}$/.test(code)) {
    return { title: 'Check state', message: 'Use the 2-letter state code, for example NY.' };
  }
  if (!/^\d{5}(-\d{4})?$/.test(postal)) {
    return { title: 'Check ZIP code', message: 'Enter a 5-digit US ZIP code.' };
  }
  return null;
}
