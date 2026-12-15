-- ============================================================
-- ModTok: make sure people can post and delete their own stories
-- Run once in Supabase > SQL Editor. Safe to run again.
-- (v1_6 turned on row security for share_stories; if the old
-- prototype table had no write rules, posting a story would fail.)
-- ============================================================

alter table public.share_stories enable row level security;

drop policy if exists "share_stories_insert_own" on public.share_stories;
create policy "share_stories_insert_own"
  on public.share_stories for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "share_stories_update_own" on public.share_stories;
create policy "share_stories_update_own"
  on public.share_stories for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "share_stories_delete_own" on public.share_stories;
create policy "share_stories_delete_own"
  on public.share_stories for delete to authenticated
  using (user_id = auth.uid());
