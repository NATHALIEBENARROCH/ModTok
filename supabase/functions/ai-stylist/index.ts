import Anthropic from 'npm:@anthropic-ai/sdk@1.20.0';
import { zodOutputFormat } from 'npm:@anthropic-ai/sdk@1.20.0/helpers/zod';
import { z } from 'npm:zod@4.1.12';
import { requireUser, supabaseAdmin } from '../_shared/clients.ts';
import { errorResponse, handleCors, jsonResponse } from '../_shared/http.ts';

// "Style me": the AI stylist builds 3 outfits from the person's OWN closet for an occasion and
// the weather, and says which pieces would complete the look. Those gaps are matched with
// pieces for sale on the ModTok marketplace ("Complete the look").
//
// The closet is read here on the server (names, categories, colors, seasons, tags; no photos),
// so the app cannot send someone else's items. If ANTHROPIC_API_KEY is not set yet, a simple
// built-in stylist is used instead, so the button always works.
//
// Server secrets (supabase secrets set ...):
//   ANTHROPIC_API_KEY          Claude API key (console.anthropic.com). Optional but recommended.
//   AI_STYLIST_MODEL           default claude-opus-5-5
//   AI_STYLIST_DAILY_LIMIT     "Style me" requests per person per 24 hours (default 30)
//   AI_STYLIST_GLOBAL_LIMIT    requests across all of ModTok per 24 hours (default 2000), a spending cap

const MAX_ITEMS = 200;

type Item = {
  id: string;
  name: string;
  category: string;
  brand: string | null;
  color: string | null;
  season: string | null;
  occasions: string[] | null;
  tags: string[] | null;
  is_favorite: boolean | null;
};

type Outfit = { name: string; item_ids: string[]; why: string };
type Gap = { category: string; why: string };

const StylistAnswer = z.object({
  outfits: z.array(z.object({
    name: z.string(),
    item_ids: z.array(z.string()),
    why: z.string(),
  })),
  gaps: z.array(z.object({
    category: z.string(),
    why: z.string(),
  })),
});

function intEnv(name: string, fallback: number): number {
  const value = Number(Deno.env.get(name) ?? fallback);
  return Number.isInteger(value) && value >= 0 ? value : fallback;
}

function cleanText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

// ─── The kinds of pieces, for the built-in stylist and for checking the AI's answer ─────────────
const KIND: Record<string, 'top' | 'bottom' | 'dress' | 'layer' | 'shoes' | 'bag' | 'extra'> = {
  tops: 'top', blouses: 'top', shirts: 'top', 't shirts': 'top', sweaters: 'top', activewear: 'top',
  pants: 'bottom', skirts: 'bottom', shorts: 'bottom', jeans: 'bottom',
  dresses: 'dress', suits: 'dress', jumpsuits: 'dress',
  coats: 'layer', jackets: 'layer', cardigans: 'layer', blazers: 'layer',
  shoes: 'shoes', boots: 'shoes', sneakers: 'shoes', heels: 'shoes', sandals: 'shoes',
  bags: 'bag',
  jewelry: 'extra', hats: 'extra', accessories: 'extra', scarves: 'extra', belts: 'extra',
};
const kindOf = (item: Item) => KIND[item.category.trim().toLowerCase()] ?? 'extra';

const COLD = /cold|snow|freez|winter|chilly|rain/i;
const HOT = /hot|warm|summer|sun|heat/i;

function seasonFits(item: Item, weather: string): boolean {
  const season = (item.season ?? '').toLowerCase();
  if (!season || season.includes('all')) return true;
  if (COLD.test(weather)) return /winter|fall|autumn/.test(season);
  if (HOT.test(weather)) return /summer|spring/.test(season);
  return true;
}

function occasionScore(item: Item, occasion: string): number {
  const words = occasion.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 2);
  const text = [...(item.occasions ?? []), ...(item.tags ?? [])].join(' ').toLowerCase();
  let score = item.is_favorite ? 1 : 0;
  for (const word of words) if (text.includes(word)) score += 3;
  return score + Math.random() * 2;
}

// ─── Dressy or casual: keeps a chic dress away from casual boots ─────────────────────────────────
const DRESSY_WORDS = /\b(heel|heels|pump|pumps|stiletto|slingback|mule|satin|silk|velvet|sequin|lace|gown|cocktail|evening|formal|elegant|chic|dressy|wedding|party|gala|blazer|suit|clutch|pearl|crystal|tailored|trouser|midi|maxi|valentino|louboutin|balmain|gucci|prada|chanel|dior|saint laurent|ysl|manolo|jimmy choo|bottega|loewe|the row|khaite|alaia)\b/i;
const CASUAL_WORDS = /\b(jean|jeans|denim|sneaker|sneakers|trainer|hoodie|sweatshirt|sweatpant|jogger|legging|t ?shirt|tee|tank|cargo|canvas|flip|slide|crocs|ugg|backpack|tote|cap|beanie|sport|gym|athletic|casual|lounge|weekend|camping|hiking|combat|chunky|flat boot|western|cowboy)\b/i;
const DRESSY_OCCASION = /wedding|party|gala|cocktail|evening|date|dinner|work|office|meeting|interview|ceremony|church|event|night out|formal/i;
const CASUAL_OCCASION = /casual|weekend|everyday|sport|gym|travel|errand|beach|school|home|lounge|park|hike|picnic/i;

/** -2 very casual … +2 very dressy. */
function formality(item: Item): number {
  const category = item.category.trim().toLowerCase();
  const text = [item.name, item.brand, ...(item.occasions ?? []), ...(item.tags ?? [])].filter(Boolean).join(' ');
  let score = 0;
  if (/heels|blazers|suits/.test(category)) score += 1;
  if (/dresses|jumpsuits|blouses/.test(category)) score += 0.5;
  if (/sneakers|activewear|shorts|t shirts|jeans/.test(category)) score -= 1;
  if (/boots/.test(category)) score -= 0.5;
  if (DRESSY_WORDS.test(text)) score += 1;
  if (CASUAL_WORDS.test(text)) score -= 1;
  return Math.max(-2, Math.min(2, score));
}

function occasionTarget(occasion: string): number {
  if (/casual chic|smart casual|brunch/i.test(occasion)) return 0.5;
  if (DRESSY_OCCASION.test(occasion)) return 1.5;
  if (CASUAL_OCCASION.test(occasion)) return -1;
  return 0;
}

/** Simple stylist used when no AI key is set (or the AI is unavailable). */
function builtInStylist(items: Item[], occasion: string, weather: string): { outfits: Outfit[]; gaps: Gap[] } {
  const fitting = items.filter((item) => seasonFits(item, weather));
  const pool = fitting.length >= 3 ? fitting : items;
  const target = occasionTarget(occasion);
  const fit = (item: Item) => occasionScore(item, occasion) - 2 * Math.abs(formality(item) - target);
  const byKind = (kind: string) => {
    const list = pool.filter((item) => kindOf(item) === kind);
    const scored = new Map(list.map((item) => [item.id, fit(item)]));
    return list.sort((a, b) => scored.get(b.id)! - scored.get(a.id)!);
  };
  // Best match to the outfit's base (same dressiness), varied a little between the 3 looks.
  const matching = (list: Item[], level: number, index: number) => {
    if (!list.length) return undefined;
    const ranked = [...list].sort((a, b) => Math.abs(formality(a) - level) - Math.abs(formality(b) - level));
    const close = ranked.filter((item) => Math.abs(formality(item) - level) <= Math.abs(formality(ranked[0]) - level) + 0.5);
    return close[index % close.length];
  };
  const tops = byKind('top');
  const bottoms = byKind('bottom');
  const dresses = byKind('dress');
  const layers = byKind('layer');
  const shoes = byKind('shoes');
  const bags = byKind('bag');
  const extras = byKind('extra');

  const outfits: Outfit[] = [];
  const pick = <T,>(list: T[], index: number) => (list.length ? list[index % list.length] : undefined);
  for (let i = 0; i < 8 && outfits.length < 3; i += 1) {
    const base: Item[] = [];
    const useDress = dresses.length > 0 &&
      (tops.length === 0 || bottoms.length === 0 || (outfits.length === 1 && target >= 0) || i >= 5);
    if (useDress) base.push(pick(dresses, i)!);
    else {
      const top = pick(tops, i);
      const bottom = top ? matching(bottoms.slice(0, Math.max(3, i + 1)), (formality(top) + target) / 2, i) : pick(bottoms, i);
      if (top) base.push(top);
      if (bottom) base.push(bottom);
    }
    if (base.length === 0) continue;
    const level = (base.reduce((sum, item) => sum + formality(item), 0) / base.length + target) / 2;
    if (COLD.test(weather)) {
      const layer = matching(layers, level, i);
      if (layer) base.push(layer);
    }
    for (const list of [shoes, bags, extras]) {
      const piece = matching(list, level, i);
      if (piece) base.push(piece);
    }
    const ids = Array.from(new Set(base.map((item) => item.id)));
    if (outfits.some((outfit) => outfit.item_ids.join() === ids.join())) continue;
    outfits.push({
      name: `${occasion} look ${outfits.length + 1}`,
      item_ids: ids,
      why: `Pieces from your closet that suit ${occasion.toLowerCase()} and ${weather.toLowerCase()} weather.`,
    });
  }

  const gaps: Gap[] = [];
  if (shoes.length === 0) gaps.push({ category: 'Shoes', why: 'Shoes would finish these looks.' });
  if (COLD.test(weather) && layers.length === 0) gaps.push({ category: 'Coats', why: 'A coat for the cold.' });
  if (bags.length === 0) gaps.push({ category: 'Bags', why: 'A bag to carry the look.' });
  if (dresses.length === 0 && (tops.length === 0 || bottoms.length === 0)) {
    gaps.push({ category: tops.length === 0 ? 'Tops' : 'Pants', why: 'A key piece to build more outfits.' });
  }
  return { outfits, gaps: gaps.slice(0, 3) };
}

/** The languages the app speaks. */
const LANGUAGES: Record<string, string> = { en: 'English', fr: 'French', it: 'Italian', es: 'Spanish' };

async function aiStylist(items: Item[], occasion: string, weather: string, note: string, language: string) {
  const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
  if (!apiKey) return null;
  const client = new Anthropic({ apiKey, maxRetries: 1, timeout: 45_000 });

  const closet = items.map((item) => ({
    id: item.id,
    name: item.name,
    category: item.category,
    brand: item.brand || undefined,
    color: item.color || undefined,
    season: item.season || undefined,
    occasions: item.occasions?.length ? item.occasions : undefined,
    style: item.tags?.length ? item.tags : undefined,
    favorite: item.is_favorite || undefined,
    looks: formality(item) >= 1 ? 'dressy' : formality(item) <= -1 ? 'casual' : undefined,
  }));

  const system = [
    'You are the ModTok stylist: warm, confident, and practical, like a friend with great taste.',
    'You build outfits ONLY from the pieces in the person\'s closet list, using their exact ids.',
    'Each outfit is complete and wearable: a dress or jumpsuit, or a top with a bottom; add shoes, an outer layer when the weather calls for it, and a bag or jewelry when the closet has them.',
    'Never put two pieces of the same kind in one outfit (two pairs of shoes, two bottoms) unless one is a layer over a top.',
    'Respect the weather and the occasion. Pay attention to colors that go together.',
    'Keep every outfit at ONE level of dressiness. This matters more than anything else. Chic goes only with chic: a silk, print, brocade or party dress or skirt gets heels or dressy heeled sandals, a dressy bag and jewelry. Casual goes only with casual. Pieces marked looks: "casual", or with casual, sporty, denim, utility or everyday in their name, never go in a dressy look.',
    'For weddings, parties, galas, evenings and date nights: heels or dressy heeled sandals (no ballet flats, loafers, boots or sneakers unless the person asks), no jeans, no casual or sporty jackets. If the weather does not need a layer, leave the layer out rather than add one that does not match. A layer for a dressy look must itself be dressy (a blazer, a tailored or evening jacket).',
    'When you are not sure how dressy a piece is, leave it out.',
    'Make the 3 outfits clearly different from each other.',
    'Then list up to 3 pieces the closet is missing that would make these looks better ("gaps"); use one of these category names: Coats, Jackets, Cardigans, Sweaters, Tops, Blouses, Shirts, T shirts, Dresses, Pants, Skirts, Shorts, Shoes, Boots, Sneakers, Bags, Jewelry, Hats, Accessories.',
    'Outfit names are short and fun (2 to 4 words). Each "why" is one short sentence.',
    `Write the names and sentences in ${LANGUAGES[language] ?? 'English'}.`,
  ].join('\n');

  const request = [
    `Occasion: ${occasion}`,
    `Weather: ${weather}`,
    note ? `Their note: ${note}` : '',
    `Closet (${closet.length} pieces):`,
    JSON.stringify(closet),
    'Give exactly 3 outfits (fewer only if the closet cannot make 3).',
  ].filter(Boolean).join('\n');

  const response = await client.messages.parse({
    model: Deno.env.get('AI_STYLIST_MODEL') || 'claude-opus-5-5',
    max_tokens: 8000,
    output_config: { effort: 'low', format: zodOutputFormat(StylistAnswer) },
    system,
    messages: [{ role: 'user', content: request }],
  });
  if (response.stop_reason === 'refusal' || !response.parsed_output) return null;
  return response.parsed_output as { outfits: Outfit[]; gaps: Gap[] };
}

/** Keeps only real closet ids, one piece per kind (except extras), and at least 2 pieces. */
function checkOutfits(outfits: Outfit[], items: Item[]): Outfit[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const result: Outfit[] = [];
  for (const outfit of outfits) {
    const seen = new Set<string>();
    const ids: string[] = [];
    for (const id of outfit.item_ids ?? []) {
      const item = byId.get(id);
      if (!item || ids.includes(id)) continue;
      const kind = kindOf(item);
      if (kind !== 'extra' && seen.has(kind)) continue;
      seen.add(kind);
      ids.push(id);
    }
    if (ids.length >= 2 || (ids.length === 1 && kindOf(byId.get(ids[0])!) === 'dress')) {
      result.push({ name: cleanText(outfit.name, 40) || 'Your look', item_ids: ids, why: cleanText(outfit.why, 200) });
    }
  }
  return result.slice(0, 3);
}

async function completeTheLook(userId: string, gaps: Gap[]) {
  const categories = Array.from(new Set(gaps.map((gap) => cleanText(gap.category, 30)).filter(Boolean))).slice(0, 3);
  if (categories.length === 0) return [];
  const { data, error } = await supabaseAdmin
    .from('marketplace_listings')
    .select('id, title, category, brand, size, price_cents, currency, image_urls, seller_id')
    .eq('status', 'active')
    .neq('seller_id', userId)
    .in('category', categories)
    .order('created_at', { ascending: false })
    .limit(24);
  if (error) {
    console.error('complete the look', error);
    return [];
  }
  // A few from each missing category, newest first.
  const picked: any[] = [];
  for (const category of categories) {
    picked.push(...(data ?? []).filter((listing) => listing.category === category).slice(0, 4));
  }
  return picked.slice(0, 8).map(({ seller_id: _seller, ...listing }) => listing);
}

Deno.serve(async (request) => {
  const cors = handleCors(request);
  if (cors) return cors;
  if (request.method !== 'POST') return errorResponse('Method not allowed', 405);

  let usageId: number | null = null;
  try {
    const user = await requireUser(request);
    // Each request costs ModTok money, so guests (anonymous profiles) need a free account first.
    if (user.is_anonymous) return errorResponse('Create a free account to get styled.', 403);
    const body = await request.json().catch(() => ({}));
    const occasion = cleanText(body?.occasion, 60) || 'Everyday';
    const weather = cleanText(body?.weather, 40) || 'Mild';
    const note = cleanText(body?.note, 200);
    const language = String(body?.language ?? 'en');

    const { data: rows, error: itemsError } = await supabaseAdmin
      .from('closet_items')
      .select('id, name, category, brand, color, season, occasions, tags, is_favorite')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(MAX_ITEMS);
    if (itemsError) throw itemsError;
    const items = (rows ?? []) as Item[];
    if (items.length < 2) {
      return errorResponse('Add a few more pieces to your closet first (a top, a bottom and shoes is a great start).');
    }

    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const [{ count: mine, error: mineError }, { count: everyone, error: everyoneError }] = await Promise.all([
      supabaseAdmin.from('ai_stylist_usage').select('id', { count: 'exact', head: true }).eq('user_id', user.id).gte('created_at', since),
      supabaseAdmin.from('ai_stylist_usage').select('id', { count: 'exact', head: true }).gte('created_at', since),
    ]);
    if (mineError) throw mineError;
    if (everyoneError) throw everyoneError;
    const dailyLimit = intEnv('AI_STYLIST_DAILY_LIMIT', 30);
    if ((mine ?? 0) >= dailyLimit) {
      return errorResponse(`You've been styled ${dailyLimit} times today. Come back tomorrow for more looks.`, 429);
    }
    const overGlobal = (everyone ?? 0) >= intEnv('AI_STYLIST_GLOBAL_LIMIT', 2000);

    const { data: usage, error: usageError } = await supabaseAdmin
      .from('ai_stylist_usage').insert({ user_id: user.id }).select('id').single();
    if (usageError) throw usageError;
    usageId = usage.id;

    let answer: { outfits: Outfit[]; gaps: Gap[] } | null = null;
    let source: 'ai' | 'basic' = 'basic';
    if (!overGlobal) {
      try {
        // Dressy occasions: casual pieces aren't even offered to the stylist (unless the note names them).
        const noteText = note.toLowerCase();
        const offered = occasionTarget(occasion) > 1
          ? items.filter((item) => formality(item) > -1 || (noteText && noteText.includes(item.name.toLowerCase())))
          : items;
        answer = await aiStylist(offered.length >= 6 ? offered : items, occasion, weather, note, language);
        if (answer) source = 'ai';
      } catch (error) {
        // The AI being busy or down should never leave the person without looks.
        if (error instanceof Anthropic.RateLimitError) console.error('ai-stylist: rate limited');
        else if (error instanceof Anthropic.APIError) console.error('ai-stylist: API error', error.status, error.message);
        else console.error('ai-stylist: AI failed', error);
      }
    }
    let outfits = answer ? checkOutfits(answer.outfits, items) : [];
    let gaps = answer?.gaps ?? [];
    if (outfits.length === 0) {
      const basic = builtInStylist(items, occasion, weather);
      outfits = basic.outfits;
      gaps = gaps.length ? gaps : basic.gaps;
      source = 'basic';
    }
    if (outfits.length === 0) {
      throw new Error('Your closet needs a top and a bottom, or a dress, to make an outfit.');
    }

    const listings = await completeTheLook(user.id, gaps);
    return jsonResponse({
      outfits,
      gaps: gaps.slice(0, 3).map((gap) => ({ category: cleanText(gap.category, 30), why: cleanText(gap.why, 200) })),
      listings,
      source,
      remaining_today: Math.max(0, dailyLimit - (mine ?? 0) - 1),
    });
  } catch (error) {
    console.error('ai-stylist error', error);
    if (usageId !== null) await supabaseAdmin.from('ai_stylist_usage').delete().eq('id', usageId);
    const message = typeof (error as any)?.message === 'string' ? (error as any).message : 'Style me did not work. Please try again.';
    const status = message.includes('signed in') || message.includes('session') ? 401 : 400;
    return errorResponse(message, status);
  }
});
