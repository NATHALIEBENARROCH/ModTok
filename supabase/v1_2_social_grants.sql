-- ModTok: let signed-in people use Following, the Feed, likes, comments and notifications.
-- The rules about who may see or change what (row security) were already in place;
-- this only opens the tables to signed-in users so those rules can apply. Safe to run again.
do $$
begin
  grant select, insert, delete on table public.follows to authenticated;
  grant select, insert, update, delete on table public.feed_posts to authenticated;
  grant select, insert, delete on table public.post_likes to authenticated;
  grant all on table public.follows, public.feed_posts, public.post_likes to service_role;

  if to_regclass('public.post_comments') is not null then
    grant select, insert, delete on table public.post_comments to authenticated;
    grant all on table public.post_comments to service_role;
  end if;
  if to_regclass('public.notifications') is not null then
    grant select, update on table public.notifications to authenticated;
    grant all on table public.notifications to service_role;
  end if;
  if to_regclass('public.push_tokens') is not null then
    grant select, delete on table public.push_tokens to authenticated;
    grant all on table public.push_tokens to service_role;
  end if;
end $$;

select 'Feed permissions fixed' as result;
