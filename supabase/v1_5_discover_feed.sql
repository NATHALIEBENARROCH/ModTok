-- ============================================================
-- ModTok: "For you" feed (everyone's posts, newest first)
-- Run once in Supabase > SQL Editor. Safe to run again.
-- The Feed tab gets a For you / Following switch. Following keeps using get_home_feed.
-- ============================================================

drop function if exists public.get_discover_feed(timestamptz, integer);
create function public.get_discover_feed(before timestamptz default null, page_size integer default 20)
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
  -- Everyone's posts. The feed_posts policy already hides people who blocked each other.
  where (before is null or p.created_at < before)
  order by p.created_at desc
  limit least(greatest(coalesce(page_size, 20), 1), 50);
$$;

grant execute on function public.get_discover_feed(timestamptz, integer) to authenticated;
