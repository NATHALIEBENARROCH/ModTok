import { t } from '../i18n';

/** Saved for bags, scarves and anything else that has no size. */
export const ONE_SIZE = 'One size';

const LETTERS = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'];
const NUMBERS = ['0', '2', '4', '6', '8', '10', '12', '14', '16'];
const WAISTS = ['28', '30', '32', '34', '36', '38'];
const SUITS = ['36', '38', '40', '42', '44', '46'];
const SHOES = ['5', '5.5', '6', '6.5', '7', '7.5', '8', '8.5', '9', '9.5', '10', '10.5', '11', '11.5', '12', '13'];

/** The sizes offered as buttons for a category. Any other size can be typed in. */
export function sizesForCategory(category?: string | null): string[] {
  const value = category ?? '';
  if (/shoe|boot|sneaker|heel|sandal/i.test(value)) return SHOES;
  if (/bag|jewel|accessor|\bhat|belt|scar/i.test(value)) return [ONE_SIZE, 'S', 'M', 'L'];
  if (/pant|jean|\bshorts?\b/i.test(value)) return [...LETTERS, ...NUMBERS, ...WAISTS, ONE_SIZE];
  if (/dress|skirt/i.test(value)) return [...LETTERS, ...NUMBERS, ONE_SIZE];
  if (/suit/i.test(value)) return [...LETTERS, ...SUITS, ONE_SIZE];
  return [...LETTERS, ONE_SIZE];
}

/** Tidies a typed size: " 2x " becomes "2X". */
export function cleanSize(text: string): string {
  const value = text.trim().replace(/\s+/g, ' ').toUpperCase();
  return value === ONE_SIZE.toUpperCase() ? ONE_SIZE : value;
}

/** "Size M", "One size", or null when no size was given. */
export function sizeText(size?: string | null): string | null {
  if (!size) return null;
  return size === ONE_SIZE ? t('One size') : t('Size {size}', { size });
}
