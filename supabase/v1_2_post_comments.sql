-- ============================================================
-- ModTok 1.1: comments on Feed posts
--
-- Run once in Supabase -> SQL Editor -> New query, AFTER v1_2_follow_and_feed.sql.
-- Safe to run again. Apps without comments keep working after it runs
-- (they simply ignore the comment counts).
--
-- Adds:
--   post_comments        comments on posts (up to 500 characters)
--   feed_posts.comments_count   kept up to date automatically
--   get_post_comments    the comments on one post, oldest first, with each person's name and photo
--   get_home_feed / get_user_posts now also return comments_count
-- Safety (Apple requires this for user content):
--   - people who blocked each other never see each other's comments and cannot comment on each other's posts
--   - you can delete your own comments, and delete any comment on your own post
--   - comments can be reported (marketplace_reports, target_type 'comment')
--   - guests (anonymous sign-ins) cannot comment
-- ============================================================

-- ============================================================
-- 1. COMMENT COUNT ON POSTS
-- ============================================================
alter table public.feed_posts add column if not exists comments_count integer not null default 0;

-- Owners may only change the caption (not the like or comment counts).
create or replace function public.feed_posts_protect_columns()
returns trigger
language plpgsql
as $$
begin
  if current_setting('modtok.internal', true) = 'on' then
    return new;
  end if;
  new.likes_count := old.likes_count;
  new.comments_count := old.comments_count;
  new.user_id := old.user_id;
  new.created_at := old.created_at;
  return new;
end;
$$;

-- New posts always start with no comments.
create or replace function public.feed_posts_reset_counts()
returns trigger
language plpgsql
as $$
begin
  new.comments_count := 0;
  return new;
end;
$$;

drop trigger if exists feed_posts_reset_counts on public.feed_posts;
create trigger feed_posts_reset_counts
  before insert on public.feed_posts
  for each row execute function public.feed_posts_reset_counts();

-- ============================================================
-- 2. COMMENTS
-- ============================================================
create table if not exists public.post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.feed_posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);

create index if not exists post_comments_post_idx on public.post_comments(post_id, created_at);
create index if not exists post_comments_user_idx on public.post_comments(user_id);

alter table public.post_comments enable row level security;

-- You see a comment when you can see the post, and neither you nor the commenter blocked the other.
drop policy if exists "Signed-in users can see comments" on public.post_comments;
create policy "Signed-in users can see comments"
  on public.post_comments for select to authenticated
  using (
    exists (select 1 from public.feed_posts p where p.id = post_id)
    and (user_id = auth.uid() or not public.is_blocked_between(auth.uid(), user_id))
  );

drop policy if exists "Users comment as themselves" on public.post_comments;
create policy "Users comment as themselves"
  on public.post_comments for insert to authenticated
  with check (
    user_id = auth.uid()
    and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
    -- The post must be visible to you (the feed_posts policy hides posts from people you blocked).
    and exists (
      select 1 from public.feed_posts p
      where p.id = post_id
        and (p.user_id = auth.uid() or not public.is_blocked_between(auth.uid(), p.user_id))
    )
  );

-- Delete your own comment, or any comment on your own post.
drop policy if exists "Users delete own comments or comments on own posts" on public.post_comments;
create policy "Users delete own comments or comments on own posts"
  on public.post_comments for delete to authenticated
  using (
    user_id = auth.uid()
    or exists (select 1 from public.feed_posts p where p.id = post_id and p.user_id = auth.uid())
  );

-- No editing comments (delete and write a new one instead).

-- Keep feed_posts.comments_count in sync.
create or replace function public.update_post_comment_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform set_config('modtok.internal', 'on', true);
  if tg_op = 'INSERT' then
    update public.feed_posts set comments_count = comments_count + 1 where id = new.post_id;
  elsif tg_op = 'DELETE' then
    update public.feed_posts set comments_count = greatest(comments_count - 1, 0) where id = old.post_id;
  end if;
  perform set_config('modtok.internal', 'off', true);
  return null;
end;
$$;

drop trigger if exists post_comments_update_count on public.post_comments;
create trigger post_comments_update_count
  after insert or delete on public.post_comments
  for each row execute function public.update_post_comment_count();

-- Slow down spam: at most 20 comments a minute per person.
create or replace function public.post_comments_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select count(*) from public.post_comments
      where user_id = new.user_id and created_at > now() - interval '1 minute') >= 20 then
    raise exception 'You are commenting too fast. Please wait a minute.';
  end if;
  new.body := btrim(new.body);
  new.created_at := now();
  return new;
end;
$$;

drop trigger if exists post_comments_rate_limit on public.post_comments;
create trigger post_comments_rate_limit
  before insert on public.post_comments
  for each row execute function public.post_comments_rate_limit();

-- Re-sync the counts once.
do $$
begin
  perform set_config('modtok.internal', 'on', true);
  update public.feed_posts p set
    comments_count = (select count(*) from public.post_comments c where c.post_id = p.id);
  perform set_config('modtok.internal', 'off', true);
end;
$$;

-- ============================================================
-- 3. REPORTS: allow reporting a comment
-- ============================================================
alter table public.marketplace_reports drop constraint if exists marketplace_reports_target_type_check;
alter table public.marketplace_reports add constraint marketplace_reports_target_type_check
  check (target_type in ('listing','story','user','post','comment'));

-- ============================================================
-- 4. READ COMMENTS for one post, oldest first, with the commenter's name and photo.
-- ============================================================
create or replace function public.get_post_comments(target_post_id uuid, max_results integer default 200)
returns table (
  id uuid,
  post_id uuid,
  user_id uuid,
  body text,
  created_at timestamptz,
  username text,
  display_name text,
  avatar_url text
)
language sql
stable
security invoker
set search_path = public
as $$
  select c.id, c.post_id, c.user_id, c.body, c.created_at,
         pr.username, pr.display_name, pr.avatar_url
  from public.post_comments c
  join public.profiles pr on pr.id = c.user_id
  where c.post_id = target_post_id
  order by c.created_at asc
  limit least(greatest(coalesce(max_results, 200), 1), 500);
$$;

grant execute on function public.get_post_comments(uuid, integer) to authenticated;

-- ============================================================
-- 5. FEED FUNCTIONS now also return comments_count.
--    (The return shape changes, so they are dropped and recreated.)
-- ============================================================
drop function if exists public.get_home_feed(timestamptz, integer);
create function public.get_home_feed(before timestamptz default null, page_size integer default 20)
returns table (
  id uuid,
  user_id uuid,
  kind text,
  outfit_id uuid,
  closet_item_id uuid,
  tagged_listing_id uuid,
  caption text,
  image_urls text[],
  likes_count integer,
  created_at timestamptz,
  liked_by_me boolean,
  username text,
  display_name text,
  avatar_url text,
  listing_title text,
  listing_price_cents integer,
  listing_status text,
  comments_count integer
)
language sql
stable
security invoker
set search_path = public
as $$
  select
    p.id, p.user_id, p.kind, p.outfit_id, p.closet_item_id, p.tagged_listing_id,
    p.caption, p.image_urls, p.likes_count, p.created_at,
    exists (select 1 from public.post_likes l where l.post_id = p.id and l.user_id = auth.uid()) as liked_by_me,
    pr.username, pr.display_name, pr.avatar_url,
    ml.title, ml.price_cents, ml.status,
    p.comments_count
  from public.feed_posts p
  join public.profiles pr on pr.id = p.user_id
  left join public.marketplace_listings ml on ml.id = p.tagged_listing_id
  where (p.user_id = auth.uid()
         or p.user_id in (select f.following_id from public.follows f where f.follower_id = auth.uid()))
    and (before is null or p.created_at < before)
  order by p.created_at desc
  limit least(greatest(coalesce(page_size, 20), 1), 50);
$$;

grant execute on function public.get_home_feed(timestamptz, integer) to authenticated;

drop function if exists public.get_user_posts(uuid, timestamptz, integer);
create function public.get_user_posts(profile_id uuid, before timestamptz default null, page_size integer default 30)
returns table (
  id uuid,
  user_id uuid,
  kind text,
  outfit_id uuid,
  closet_item_id uuid,
  tagged_listing_id uuid,
  caption text,
  image_urls text[],
  likes_count integer,
  created_at timestamptz,
  liked_by_me boolean,
  username text,
  display_name text,
  avatar_url text,
  listing_title text,
  listing_price_cents integer,
  listing_status text,
  comments_count integer
)
language sql
stable
security invoker
set search_path = public
as $$
  select
    p.id, p.user_id, p.kind, p.outfit_id, p.closet_item_id, p.tagged_listing_id,
    p.caption, p.image_urls, p.likes_count, p.created_at,
    exists (select 1 from public.post_likes l where l.post_id = p.id and l.user_id = auth.uid()) as liked_by_me,
    pr.username, pr.display_name, pr.avatar_url,
    ml.title, ml.price_cents, ml.status,
    p.comments_count
  from public.feed_posts p
  join public.profiles pr on pr.id = p.user_id
  left join public.marketplace_listings ml on ml.id = p.tagged_listing_id
  where p.user_id = profile_id
    and (before is null or p.created_at < before)
  order by p.created_at desc
  limit least(greatest(coalesce(page_size, 30), 1), 60);
$$;

grant execute on function public.get_user_posts(uuid, timestamptz, integer) to authenticated;

grant select, insert, delete on table public.post_comments to authenticated;
grant all on table public.post_comments to service_role;
