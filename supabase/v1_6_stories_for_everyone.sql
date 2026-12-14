-- ============================================================
-- ModTok: everyone signed in can see stories (top row of the Feed)
-- Run once in Supabase > SQL Editor. Safe to run again.
--
-- The share_stories table came from the June prototype. If its only read rule was
-- "see your own stories", the Feed shows nothing but "Your Story". This adds a rule
-- that lets signed-in people see every story that hasn't expired, except from people
-- they blocked or who blocked them. Stories from people you follow come first (app side).
-- ============================================================

alter table public.share_stories enable row level security;

grant select, insert, update, delete on table public.share_stories to authenticated;

drop policy if exists "share_stories_read_everyone" on public.share_stories;
create policy "share_stories_read_everyone"
  on public.share_stories
  for select
  to authenticated
  using (
    user_id = auth.uid()
    or (
      expires_at > now()
      and not exists (
        select 1 from public.user_blocks b
        where (b.blocker_id = auth.uid() and b.blocked_id = share_stories.user_id)
           or (b.blocker_id = share_stories.user_id and b.blocked_id = auth.uid())
      )
    )
  );

-- People's names on stories come from profiles; make sure signed-in people can read them.
grant select on table public.profiles to authenticated;
