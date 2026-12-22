import { supabase } from './supabase';
import { openShareBar } from './shareBar';
import { t } from '../i18n';

/** One outfit of the daily Mystery Mod game ("Guess who wore this?"), as players see it. */
export interface DailyLook {
  id: string;
  look_number: number;
  play_date: string;
  revealed: boolean;
  image_urls: string[];
  clue: string | null;
  choices: string[];
  guess_count: number;
  my_guess: number | null;
  my_stars: number | null;
  rating_count: number;
  rating_average: number | null;
  /** Empty until the day after (the server doesn't send it before). */
  answer_index: number | null;
  correct_count: number | null;
  reveal_text: string | null;
  reveal_link: string | null;
  reveal_image_url: string | null;
}

/** The full row, which only the team accounts can read and write. */
export interface DailyLookEntry {
  id: string;
  play_date: string;
  image_urls: string[];
  clue: string | null;
  choices: string[];
  answer_index: number;
  reveal_text: string | null;
  reveal_link: string | null;
  reveal_image_url: string | null;
}

export type DailyLookDraft = Omit<DailyLookEntry, 'id'>;

const WEBSITE = 'https://modtokapp.com';

/** Today's outfit and the latest reveals. Empty if the game isn't turned on in Supabase yet. */
export async function getDailyLooks(maxResults = 2): Promise<DailyLook[]> {
  const { data, error } = await supabase.rpc('get_daily_looks', { max_results: maxResults });
  if (error) throw error;
  return ((data ?? []) as any[]).map((row) => ({
    ...row,
    rating_average: row.rating_average == null ? null : Number(row.rating_average),
  }));
}

export async function getDailyLookStreak(): Promise<number> {
  const { data, error } = await supabase.rpc('my_daily_look_streak');
  return error ? 0 : Number(data ?? 0);
}

/** Saves your guess and returns the one that counts (the first one you made). */
export async function guessDailyLook(lookId: string, choice: number): Promise<number> {
  const { data, error } = await supabase.rpc('guess_daily_look', { target_look_id: lookId, choice });
  if (error) throw error;
  return Number(data);
}

export async function rateDailyLook(lookId: string, stars: number): Promise<void> {
  const { error } = await supabase.rpc('rate_daily_look', { target_look_id: lookId, new_stars: stars });
  if (error) throw error;
}

export async function isDailyLookEditor(): Promise<boolean> {
  const { data, error } = await supabase.rpc('is_daily_look_editor');
  return !error && data === true;
}

export async function getDailyLookToday(): Promise<string> {
  const { data, error } = await supabase.rpc('daily_look_today');
  if (error) throw error;
  return String(data);
}

/** Today's and the coming outfits, plus the last two so their reveal can still be completed (team accounts only). */
export async function getDailyLookSchedule(today: string): Promise<DailyLookEntry[]> {
  const { data, error } = await supabase
    .from('daily_looks')
    .select('id, play_date, image_urls, clue, choices, answer_index, reveal_text, reveal_link, reveal_image_url')
    .gte('play_date', addDays(today, -2))
    .order('play_date');
  if (error) throw error;
  return (data ?? []) as DailyLookEntry[];
}

export async function saveDailyLook(draft: DailyLookDraft, id?: string): Promise<void> {
  const row = { ...draft, photo_rights_confirmed: true };
  const { error } = id
    ? await supabase.from('daily_looks').update(row).eq('id', id)
    : await supabase.from('daily_looks').insert(row);
  if (error) throw error;
}

export async function deleteDailyLook(id: string): Promise<void> {
  const { error } = await supabase.from('daily_looks').delete().eq('id', id);
  if (error) throw error;
}

/** Moves a "2026-12-24" day forward or back without any time zone surprises. */
export function addDays(day: string, amount: number): string {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

/**
 * Opens the share bar for an outfit. Like Wordle, the text never gives the answer away, so
 * friends can still play or be curious about the reveal.
 */
export function shareDailyLook(look: DailyLook, streak: number, navigation: any) {
  const lines = [t('Mystery Mod #{n}: guess who wore this?', { n: look.look_number })];
  if (look.revealed && look.my_guess != null) {
    lines.push(look.my_guess === look.answer_index ? t('✅ I guessed it!') : t('❌ I got it wrong. Would you have known?'));
    if (streak > 1) lines.push(t('🔥 {n} in a row', { n: streak }));
  } else if (!look.revealed && look.my_guess != null) {
    lines.push(t('🤫 I made my guess. The answer comes tomorrow. What’s yours?'));
  }
  if (look.my_stars) lines.push(t('My rating: {stars}', { stars: '⭐️'.repeat(look.my_stars) }));
  openShareBar({
    title: t('Share Mystery Mod'),
    message: lines.join('\n'),
    link: WEBSITE,
    image: look.image_urls[0] ?? null,
    onInstagramStory: () => navigation.navigate('InstagramShare', {
      urls: look.image_urls,
      title: t('Mystery Mod #{n}', { n: look.look_number }),
      subtitle: t('Guess who wore this?'),
      stars: look.my_stars,
      footnote: look.revealed ? t('Play every day on ModTok') : t('Answer tomorrow on ModTok'),
    }),
  });
}
