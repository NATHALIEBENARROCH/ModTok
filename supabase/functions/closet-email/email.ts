// Reading an order email: who it is for, whether it looks like an order, and a short text version
// with numbered pictures that the AI can read. No network and no database here.

/** The private part of an address: closet-abcde23456@... */
const ADDRESS = /\bcloset-([a-z2-9]{10})@/gi;
const TOKEN_LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789'; // no i, l, o, 0 or 1: easy to read out

export function newToken(): string {
  let token = '';
  while (token.length < 10) {
    for (const byte of crypto.getRandomValues(new Uint8Array(16))) {
      // Skip the last few values so every letter is equally likely.
      if (byte < TOKEN_LETTERS.length * 8 && token.length < 10) token += TOKEN_LETTERS[byte % TOKEN_LETTERS.length];
    }
  }
  return token;
}

/**
 * Finds whose address this email was sent to. An auto-forwarded email often still says
 * "To: the person's own address", so every place that can hold ours is checked.
 */
export function findTokens(...places: unknown[]): string[] {
  const text = places.map((place) => (typeof place === 'string' ? place : JSON.stringify(place ?? ''))).join(' ');
  return [...new Set([...text.matchAll(ADDRESS)].map((match) => match[1].toLowerCase()))].slice(0, 3);
}

/** Checks that Resend really sent this (https://docs.svix.com/receiving/verifying-payloads/how-manual). */
export async function isFromResend(headers: Headers, body: string, secret: string, now = Date.now()): Promise<boolean> {
  const id = headers.get('svix-id') ?? '';
  const timestamp = headers.get('svix-timestamp') ?? '';
  const signatures = headers.get('svix-signature') ?? '';
  if (!id || !signatures || !/^\d+$/.test(timestamp)) return false;
  if (Math.abs(now / 1000 - Number(timestamp)) > 5 * 60) return false;
  try {
    const bytes = (base64: string) => Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const key = await crypto.subtle.importKey(
      'raw', bytes(secret.replace(/^whsec_/, '')), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'],
    );
    const signed = new TextEncoder().encode(`${id}.${timestamp}.${body}`);
    for (const entry of signatures.split(' ')) {
      const [version, signature] = entry.split(',');
      if (version === 'v1' && signature && await crypto.subtle.verify('HMAC', key, bytes(signature), signed)) return true;
    }
  } catch {
    // A malformed secret or signature is simply not valid.
  }
  return false;
}

/** Gmail's "may this address receive your mail?" email: the code and the link to say yes. */
export function gmailConfirmation(from: string, subject: string, body: string): { code: string | null; link: string | null } | null {
  if (!/forwarding-noreply@google\.com/i.test(from)) return null;
  const code = subject.match(/#\s?(\d{6,12})/)?.[1] ?? body.match(/\b(\d{9})\b/)?.[1] ?? null;
  const link = body.match(/https:\/\/(?:mail-settings|mail)\.google\.com\/mail\/[^\s"'<>)]+/i)?.[0]?.replace(/&amp;/g, '&') ?? null;
  return code || link ? { code, link } : null;
}

const ORDER_WORDS = /\b(orders?|ordered|purchase[ds]?|receipt|invoice|shipped|shipment|delivered|commandes?|achats?|re[çc]u|facture|exp[ée]di[ée]e?s?|livraison|ordin[ei]|acquist[oi]|ricevuta|fattura|spedit[oi]|pedidos?|compras?|recibo|factura|enviado|bestellung|rechnung)\b/i;
/** Cheap first check, so newsletters and personal mail never reach (or cost) the AI. */
export const looksLikeOrder = (subject: string, text: string) => ORDER_WORDS.test(subject) || ORDER_WORDS.test(text.slice(0, 20_000));

const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', eacute: 'é', egrave: 'è', ecirc: 'ê', agrave: 'à',
  acirc: 'â', ccedil: 'ç', ocirc: 'ô', ugrave: 'ù', icirc: 'î', euro: '€', pound: '£', rsquo: '’', lsquo: '‘',
  ndash: '–', mdash: '-', trade: '™', reg: '®', copy: '©', times: '×', middot: '·', bull: '•', ntilde: 'ñ',
  deg: '°', ordm: 'º', ordf: 'ª', aacute: 'á', iacute: 'í', oacute: 'ó', uacute: 'ú', igrave: 'ì', ograve: 'ò',
  auml: 'ä', ouml: 'ö', uuml: 'ü', euml: 'ë', iuml: 'ï', ucirc: 'û', szlig: 'ß', laquo: '«', raquo: '»', hellip: '…',
};
export function decodeEntities(text: string): string {
  return text.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|([a-z]{2,8}));/gi, (whole, hex, decimal, name) => {
    if (name) return ENTITIES[name] ?? ENTITIES[name.toLowerCase()] ?? whole;
    const code = hex ? parseInt(hex, 16) : Number(decimal);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  });
}

const attribute = (tag: string, name: string): string => {
  const match = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return decodeEntities(match?.[1] ?? match?.[2] ?? match?.[3] ?? '').trim();
};

const MAX_TEXT = 60_000;

/** The email as plain text, with each picture that could be a product marked [IMG 1], [IMG 2]... */
export function readEmail(html: string, plain: string): { text: string; images: string[] } {
  const images: string[] = [];
  if (!html.trim()) return { text: plain.slice(0, MAX_TEXT), images };
  const text = html
    .slice(0, 3_000_000)
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(style|script|head|title)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<img\b(?:"[^"]*"|'[^']*'|[^>"'])*>/gi, (tag) => {
      const src = attribute(tag, 'src').replace(/^\/\//, 'https://');
      const width = parseInt(attribute(tag, 'width'), 10);
      const height = parseInt(attribute(tag, 'height'), 10);
      // Tracking dots, spacers and icons are not clothes.
      if (!/^(https?:|cid:)/i.test(src) || width < 40 || height < 40) return ' ';
      let index = images.indexOf(src);
      if (index < 0) index = images.push(src) - 1;
      const alt = attribute(tag, 'alt').replace(/[\[\]\s]+/g, ' ').slice(0, 150);
      return ` [IMG ${index + 1}${alt ? `: ${alt}` : ''}] `;
    })
    .replace(/<(br|\/p|\/div|\/tr|\/table|\/li|\/h\d|hr)\b[^>]*>/gi, '\n')
    .replace(/<\/t[dh]\s*>/gi, ' | ')
    .replace(/<(?:"[^"]*"|'[^']*'|[^>"'])*>/g, ' ');
  const tidy = decodeEntities(text)
    .replace(/[\u00ad\u034f\u200b-\u200f\u2060\ufeff]/g, '')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/(?: ?\| ?){2,}/g, ' | ')
    .replace(/^[ |]+|[ |]+$/gm, '')
    .replace(/\n{2,}/g, '\n')
    .trim();
  return { text: tidy.slice(0, MAX_TEXT), images };
}

/**
 * Order emails show tiny pictures. Most shops keep the full one at the same address, so these are
 * tried first and the email's own picture is the fallback.
 */
export function largerVersions(src: string): string[] {
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return [];
  }
  url.protocol = 'https:';
  const original = url.href;
  if (/(^|\.)shopify\.com$/i.test(url.hostname) || url.pathname.includes('/cdn/shop/')) {
    url.pathname = url.pathname.replace(/_(?:pico|icon|thumb|small|compact|medium|large|grande|\d+x\d*|x\d+)(?:_crop(?:ped|_[a-z]+))?(?:@\dx)?(?=\.[a-z]+$)/i, '');
  }
  for (const name of [...url.searchParams.keys()]) {
    const size = Number(url.searchParams.get(name));
    if (/^(w|wid|width|sw|imwidth)$/i.test(name) && size > 0 && size < 1000) url.searchParams.set(name, '1000');
    if (/^(h|hei|height|sh|imheight|crop)$/i.test(name)) url.searchParams.delete(name);
  }
  return url.href === original ? [original] : [url.href, original];
}

/** Only ordinary public websites: the addresses come from an email anyone could have written. */
export function isPublicUrl(url: URL): boolean {
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  return url.protocol === 'https:' && !url.username && !url.password && (!url.port || url.port === '443')
    && host.includes('.') && /[a-z]$/.test(host) && !host.startsWith('[')
    && !/(^|\.)(localhost|local|internal|intranet|lan|home|corp|arpa|test|invalid|onion)$/.test(host);
}

/** True for addresses inside a private network (the host name of a public site can point at one). */
export function isPrivateIp(ip: string): boolean {
  if (ip.includes(':')) return !/^[23]/.test(ip) || /^2002:/i.test(ip);
  const [a, b] = ip.split('.').map(Number);
  return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128)
    || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && (b === 168 || b === 0)) || (a === 198 && (b === 18 || b === 19));
}

/** What a file really is, from its first bytes. Null when it isn't a photo the app can show. */
export function photoType(bytes: Uint8Array): { type: string; extension: string } | null {
  const text = String.fromCharCode(...bytes.slice(0, 12));
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { type: 'image/jpeg', extension: 'jpg' };
  if (text.startsWith('\x89PNG')) return { type: 'image/png', extension: 'png' };
  if (text.startsWith('RIFF') && text.slice(8) === 'WEBP') return { type: 'image/webp', extension: 'webp' };
  return null;
}

/** The same order must give the same key from its confirmation, shipping and delivery emails. */
export function orderKey(orderNumber: string, shop: string, names: string[]): string {
  const simple = (value: string) => value.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '');
  const number = simple(orderNumber);
  if (number.length >= 5) return number;
  return `${simple(shop)}:${number || names.map(simple).sort().join('+')}`.slice(0, 300);
}
