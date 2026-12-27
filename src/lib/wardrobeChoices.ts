import { supabase } from './supabase';

/** A reusable color or print the person saved. A print has a small photo swatch in pattern_url. */
export type SavedChoice = {
  id: string;
  choice_type: 'color';
  label: string;
  color_hex: string | null;
  pattern_url?: string | null;
};

const WITH_PRINT = 'id, choice_type, label, color_hex, pattern_url';
const WITHOUT_PRINT = 'id, choice_type, label, color_hex';

/** True when the database doesn't have the print column yet (prints SQL not run). */
function missingPrintColumn(error: { message?: string } | null): boolean {
  return !!error && /pattern_url/i.test(error.message ?? '');
}

/** Loads the person's saved colors and prints. Still works if the prints SQL hasn't been run. */
export async function loadSavedChoices(userId: string): Promise<SavedChoice[]> {
  const query = (columns: string) => supabase
    .from('wardrobe_choices')
    .select(columns)
    .eq('user_id', userId)
    .order('created_at', { ascending: true });

  let { data, error } = await query(WITH_PRINT);
  if (missingPrintColumn(error)) ({ data, error } = await query(WITHOUT_PRINT));
  if (error) {
    console.warn('Could not load saved wardrobe choices:', error.message);
    return [];
  }
  return (data ?? []) as unknown as SavedChoice[];
}

/** The columns to read back after an insert or update. */
export const SAVED_CHOICE_COLUMNS = WITH_PRINT;
export const SAVED_CHOICE_COLUMNS_NO_PRINT = WITHOUT_PRINT;

/** Saves a named print (its swatch is already uploaded) so it can be picked like a color. */
export async function savePrintChoice(label: string, patternUrl: string): Promise<SavedChoice> {
  const { data: { session } } = await supabase.auth.getSession();
  const user = session?.user;
  if (!user) throw new Error('signed-out');
  const { data, error } = await supabase
    .from('wardrobe_choices')
    .upsert(
      // color_hex is a neutral gray so older app versions still show something.
      { user_id: user.id, choice_type: 'color', label, color_hex: '#8E8E93', pattern_url: patternUrl },
      { onConflict: 'user_id,choice_type,label' },
    )
    .select(WITH_PRINT)
    .single();
  if (error || !data) {
    if (missingPrintColumn(error)) throw new Error('needs-sql');
    throw new Error(error?.message ?? 'save-failed');
  }
  return data as unknown as SavedChoice;
}

/** Saves a named color so it can be picked again for other pieces. */
export async function saveColorChoice(label: string, hex: string): Promise<SavedChoice> {
  const { data: { session } } = await supabase.auth.getSession();
  const user = session?.user;
  if (!user) throw new Error('signed-out');
  const { data, error } = await supabase
    .from('wardrobe_choices')
    .upsert(
      { user_id: user.id, choice_type: 'color', label, color_hex: hex },
      { onConflict: 'user_id,choice_type,label' },
    )
    .select(WITHOUT_PRINT)
    .single();
  if (error || !data) throw new Error(error?.message ?? 'save-failed');
  return data as unknown as SavedChoice;
}
