-- ============================================================
-- ModTok: "Clean up background" for clothing photos
--
-- Run ONCE in the Supabase SQL Editor before deploying the
-- remove-background server function. Safe to re-run.
--
-- Keeps a count of photo clean-ups so each person gets a daily
-- limit and ModTok's AI bill stays capped. No photos are stored
-- here: only who cleaned up a photo, and when.
-- ============================================================

create table if not exists public.photo_cleanup_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists photo_cleanup_usage_user_created_idx on public.photo_cleanup_usage (user_id, created_at desc);
create index if not exists photo_cleanup_usage_created_idx on public.photo_cleanup_usage (created_at desc);

-- Only the server function reads and writes this table.
alter table public.photo_cleanup_usage enable row level security;
revoke all on table public.photo_cleanup_usage from anon, authenticated;
grant all on table public.photo_cleanup_usage to service_role;
