import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { unzlibSync } from 'fflate';
import { t } from '../i18n';

/** Hue 0-360, saturation and lightness 0-1. */
export type Hsl = { h: number; s: number; l: number };
type Rgb = [number, number, number];

const toHex = (rgb: number[]) => `#${rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
const toRgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;

export function hslToHex({ h, s, l }: Hsl): string {
  const a = s * Math.min(l, 1 - l);
  const channel = (n: number) => {
    const k = (n + h / 30) % 12;
    return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };
  return toHex([channel(0), channel(8), channel(4)]);
}

export function hexToHsl(hex: string): Hsl {
  const [r, g, b] = toRgb(hex).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s: Math.min(1, s), l };
}

/** Black or white, whichever shows better on this color. */
export function inkOn(hex: string): string {
  const [r, g, b] = toRgb(hex);
  return r * 0.299 + g * 0.587 + b * 0.114 > 160 ? '#1A1A1A' : '#FFFFFF';
}

/** CIELAB, where distance is close to how different two colors look. */
function toLab(hex: string): Rgb {
  const [r, g, b] = toRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const f = (v: number) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** Shades people name clothes by. None repeats a color that is always on the item page. */
const colorNames = (): [string, string][] => [
  ['#FAF7EE', t('Off-white')], ['#FFF6DC', t('Cream')], ['#C9BBA6', t('Taupe')], ['#C19A6B', t('Camel')],
  ['#A9714B', t('Caramel')], ['#4B2E20', t('Chocolate')], ['#8A7F5C', t('Khaki')], ['#D8D8DC', t('Light gray')],
  ['#4A4D52', t('Charcoal')], ['#C0C0C0', t('Silver')], ['#D4AF37', t('Gold')], ['#D9A521', t('Mustard')],
  ['#FBF0A8', t('Pale yellow')], ['#F97316', t('Orange')], ['#F9C9A5', t('Peach')], ['#FF7F50', t('Coral')],
  ['#B5532A', t('Rust')], ['#A21C2B', t('Cherry red')], ['#6B1426', t('Burgundy')], ['#FAD9E0', t('Light pink')],
  ['#C98B94', t('Dusty rose')], ['#E6338B', t('Hot pink')], ['#F3E3F5', t('Pale lilac')], ['#C3B1E1', t('Lavender')],
  ['#8E5A8C', t('Mauve')], ['#4B1F4F', t('Plum')], ['#CFE0F0', t('Pale blue')], ['#A3B8D3', t('Light blue')],
  ['#6F8FB3', t('Dusty blue')], ['#3B82F6', t('Bright blue')], ['#3F5F85', t('Denim blue')], ['#1F2A44', t('Midnight blue')],
  ['#3FC1C9', t('Turquoise')], ['#0F766E', t('Teal')], ['#C9EBD9', t('Mint')], ['#A3B18A', t('Sage')],
  ['#6B7037', t('Olive')], ['#84CC16', t('Lime')], ['#10A562', t('Emerald')], ['#1F4031', t('Forest green')],
];

/** An everyday name for a shade, e.g. "Light blue". */
export function nameForColor(hex: string): string {
  const lab = toLab(hex);
  let best = '';
  let bestDistance = Infinity;
  for (const [candidate, name] of colorNames()) {
    const distance = Math.hypot(...toLab(candidate).map((v, i) => v - lab[i]));
    if (distance < bestDistance) [best, bestDistance] = [name, distance];
  }
  return best;
}

/** Reads the pixels of a small PNG (what the image cropper returns). */
function pngPixels(bytes: Uint8Array): { data: Uint8Array; channels: number; step: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  const step = bytes[24] / 8;
  const channels = ({ 0: 1, 2: 3, 4: 2, 6: 4 } as Record<number, number>)[bytes[25]];
  if (!channels || step < 1 || bytes[28]) throw new Error('unsupported png');
  const parts: Uint8Array[] = [];
  for (let at = 8; at < bytes.length;) {
    const length = view.getUint32(at);
    if (String.fromCharCode(...bytes.subarray(at + 4, at + 8)) === 'IDAT') parts.push(bytes.subarray(at + 8, at + 8 + length));
    at += length + 12;
  }
  const zipped = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  parts.reduce((at, part) => { zipped.set(part, at); return at + part.length; }, 0);
  const raw = unzlibSync(zipped);

  const size = channels * step;
  const stride = width * size;
  const data = new Uint8Array(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x += 1) {
      const left = x >= size ? data[y * stride + x - size] : 0;
      const up = y ? data[(y - 1) * stride + x] : 0;
      const corner = y && x >= size ? data[(y - 1) * stride + x - size] : 0;
      let guess = 0;
      if (filter === 1) guess = left;
      else if (filter === 2) guess = up;
      else if (filter === 3) guess = (left + up) >> 1;
      else if (filter === 4) {
        const p = left + up - corner;
        const [pl, pu, pc] = [Math.abs(p - left), Math.abs(p - up), Math.abs(p - corner)];
        guess = pl <= pu && pl <= pc ? left : pu <= pc ? up : corner;
      }
      data[y * stride + x] = (raw[y * (stride + 1) + 1 + x] + guess) & 255;
    }
  }
  return { data, channels, step };
}

/** The photo can be on the phone (file://) or already online (https://). The cropper needs a local or data URI. */
export async function readableUri(uri: string): Promise<string> {
  if (!uri.startsWith('http')) return uri;
  const response = await fetch(uri);
  if (!response.ok) throw new Error(t('Could not read that photo.'));
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(t('Could not read that photo.')));
    reader.readAsDataURL(blob);
  });
}

/**
 * The color of a piece where it was tapped: the average of a small square, so fabric texture
 * doesn't matter. x and y are 0-1 across the photo. Null when the tap was beside a cut-out piece.
 */
export async function colorAt(uri: string, photo: { width: number; height: number }, x: number, y: number): Promise<string | null> {
  const side = Math.max(1, Math.round(Math.min(photo.width, photo.height) * 0.03));
  const origin = (at: number, full: number) => Math.max(0, Math.min(full - side, Math.round(at * full - side / 2)));
  const context = ImageManipulator.manipulate(uri);
  context.crop({ originX: origin(x, photo.width), originY: origin(y, photo.height), width: side, height: side });
  if (side > 12) context.resize({ width: 12, height: 12 });
  const rendered = await context.renderAsync();
  const { base64 } = await rendered.saveAsync({ format: SaveFormat.PNG, base64: true });
  if (!base64) throw new Error('no pixels');

  const bytes = Uint8Array.from(atob(base64.slice(base64.indexOf(',') + 1)), (c) => c.charCodeAt(0));
  const { data, channels, step } = pngPixels(bytes);
  const total = [0, 0, 0];
  let weight = 0;
  let count = 0;
  for (let i = 0; i < data.length; i += channels * step) {
    const alpha = channels % 2 === 0 ? data[i + (channels - 1) * step] / 255 : 1;
    for (let c = 0; c < 3; c += 1) total[c] += data[i + (channels >= 3 ? c * step : 0)] * alpha;
    weight += alpha;
    count += 1;
  }
  return weight < count * 0.3 ? null : toHex(total.map((v) => v / weight));
}
