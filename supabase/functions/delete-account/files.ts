// Deletes the photo files of an account that was just deleted, except the ones other people still need
// (see supabase/v1_20_delete_account_files.sql).
const BUCKET = 'clothing-photos';
const BATCH = 100;

// deno-lint-ignore no-explicit-any
export async function deleteAccountFiles(db: any, userId: string): Promise<number> {
  const { data, error } = await db.rpc('account_files_to_delete', { p_user_id: userId });
  if (error) throw error;
  // Checked again here: only files inside this person's own folder.
  const files = ((data ?? []) as string[]).filter((name) => userId.length === 36 && name.startsWith(`${userId}/`));

  let deleted = 0;
  let failed: unknown = null;
  for (let i = 0; i < files.length; i += BATCH) {
    const batch = files.slice(i, i + BATCH);
    let result = await db.storage.from(BUCKET).remove(batch);
    if (result.error) result = await db.storage.from(BUCKET).remove(batch);
    if (result.error) failed = result.error;
    else deleted += batch.length;
  }
  if (failed) throw failed;
  return deleted;
}
