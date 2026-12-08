-- ============================================================
-- ModTok 1.2: phone notifications
--
-- Run once in Supabase -> SQL Editor -> New query, AFTER v1_2_post_comments.sql.
-- Safe to run again. Then deploy the send-push server function (see PUSH_NOTIFICATIONS.md).
--
-- Adds:
--   push_tokens     each phone's Expo push address, saved by the app after the person says Allow
--   notifications   one row per alert (new follower, like, comment, sale, shipped, delivered, going live)
-- Database triggers create the alerts; each new alert calls the send-push function, which sends it
-- through Expo's free push service. The function only sends alerts that are already in this table,
-- so nobody can use it to send their own messages.
-- ============================================================

create extension if not exists pg_net;

-- ============================================================
-- 1. PUSH TOKENS
-- ============================================================
create table if not exists public.push_tokens (
  token text primary key check (token like 'ExponentPushToken[%' or token like 'ExpoPushToken[%'),
  user_id uuid not null references public.profiles(id) on delete cascade,
  platform text not null default 'ios' check (platform in ('ios','android')),
  updated_at timestamptz not null default now()
);

create index if not exists push_tokens_user_idx on public.push_tokens(user_id);

alter table public.push_tokens enable row level security;

drop policy if exists "Users see own push tokens" on public.push_tokens;
create policy "Users see own push tokens"
  on public.push_tokens for select to authenticated using (user_id = auth.uid());

drop policy if exists "Users delete own push tokens" on public.push_tokens;
create policy "Users delete own push tokens"
  on public.push_tokens for delete to authenticated using (user_id = auth.uid());

-- Save this phone's token for the signed-in person. A phone that changes account moves to the new one.
create or replace function public.register_push_token(push_token text, device_platform text default 'ios')
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Please sign in again.';
  end if;
  insert into public.push_tokens (token, user_id, platform, updated_at)
  values (push_token, auth.uid(), coalesce(device_platform, 'ios'), now())
  on conflict (token) do update
    set user_id = excluded.user_id, platform = excluded.platform, updated_at = now();
end;
$$;

grant execute on function public.register_push_token(text, text) to authenticated;

-- Turn off alerts for this phone (used when signing out).
create or replace function public.unregister_push_token(push_token text)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.push_tokens where token = push_token and user_id = auth.uid();
$$;

grant execute on function public.unregister_push_token(text) to authenticated;

-- ============================================================
-- 2. NOTIFICATIONS
-- ============================================================
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete cascade,
  type text not null check (type in ('follow','like','comment','sale','shipped','delivered','live')),
  title text not null,
  body text not null,
  post_id uuid references public.feed_posts(id) on delete cascade,
  order_id uuid references public.orders(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  push_sent_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists notifications_user_created_idx on public.notifications(user_id, created_at desc);
create index if not exists notifications_dedupe_idx on public.notifications(user_id, actor_id, type, post_id, created_at desc);

alter table public.notifications enable row level security;

drop policy if exists "Users see own notifications" on public.notifications;
create policy "Users see own notifications"
  on public.notifications for select to authenticated using (user_id = auth.uid());

-- People can only mark their own alerts as read.
drop policy if exists "Users mark own notifications read" on public.notifications;
create policy "Users mark own notifications read"
  on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- From the app, only read_at may change.
create or replace function public.notifications_protect_columns()
returns trigger
language plpgsql
as $$
declare
  new_read_at timestamptz := new.read_at;
begin
  if current_setting('modtok.internal', true) = 'on' or auth.uid() is null then
    return new;
  end if;
  new := old;
  new.read_at := new_read_at;
  return new;
end;
$$;

drop trigger if exists notifications_protect on public.notifications;
create trigger notifications_protect
  before update on public.notifications
  for each row execute function public.notifications_protect_columns();

-- Display name for alerts.
create or replace function public.notification_name(profile_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(nullif(btrim(display_name), ''), nullif(ltrim(username, '@'), ''), 'Someone')
  from public.profiles where id = profile_id;
$$;

-- Add one alert. Skips alerts to yourself, between people who blocked each other,
-- and repeats of the same like/follow within a day (so like-unlike-like doesn't spam).
create or replace function public.add_notification(
  recipient uuid, actor uuid, kind text, alert_title text, alert_body text,
  target_post uuid default null, target_order uuid default null, extra jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if recipient is null or (actor is not null and recipient = actor) then
    return;
  end if;
  if actor is not null and exists (
    select 1 from public.user_blocks
    where (blocker_id = recipient and blocked_id = actor) or (blocker_id = actor and blocked_id = recipient)
  ) then
    return;
  end if;
  if kind in ('like','follow') and exists (
    select 1 from public.notifications n
    where n.user_id = recipient and n.actor_id = actor and n.type = kind
      and n.post_id is not distinct from target_post
      and n.created_at > now() - interval '1 day'
  ) then
    return;
  end if;
  insert into public.notifications (user_id, actor_id, type, title, body, post_id, order_id, data)
  values (recipient, actor, kind, left(alert_title, 120), left(alert_body, 240), target_post, target_order, coalesce(extra, '{}'::jsonb));
end;
$$;

revoke all on function public.add_notification(uuid, uuid, text, text, text, uuid, uuid, jsonb) from public, anon, authenticated;

-- ============================================================
-- 3. WHAT CREATES ALERTS
-- ============================================================

-- New follower
create or replace function public.notify_on_follow()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.add_notification(
    new.following_id, new.follower_id, 'follow',
    'New follower',
    public.notification_name(new.follower_id) || ' started following you.',
    null, null, jsonb_build_object('screen', 'UserProfile', 'userId', new.follower_id)
  );
  return null;
end;
$$;

drop trigger if exists follows_notify on public.follows;
create trigger follows_notify
  after insert on public.follows
  for each row execute function public.notify_on_follow();

-- Like on your post
create or replace function public.notify_on_like()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  owner uuid;
begin
  select user_id into owner from public.feed_posts where id = new.post_id;
  perform public.add_notification(
    owner, new.user_id, 'like',
    'New like',
    public.notification_name(new.user_id) || ' liked your post.',
    new.post_id, null, jsonb_build_object('screen', 'PostDetail', 'postId', new.post_id)
  );
  return null;
end;
$$;

drop trigger if exists post_likes_notify on public.post_likes;
create trigger post_likes_notify
  after insert on public.post_likes
  for each row execute function public.notify_on_like();

-- Comment on your post
create or replace function public.notify_on_comment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  owner uuid;
begin
  select user_id into owner from public.feed_posts where id = new.post_id;
  perform public.add_notification(
    owner, new.user_id, 'comment',
    public.notification_name(new.user_id) || ' commented',
    left(new.body, 200),
    new.post_id, null, jsonb_build_object('screen', 'Comments', 'postId', new.post_id)
  );
  return null;
end;
$$;

drop trigger if exists post_comments_notify on public.post_comments;
create trigger post_comments_notify
  after insert on public.post_comments
  for each row execute function public.notify_on_comment();

-- Orders: sold (to the seller), shipped and delivered (to the buyer)
create or replace function public.notify_on_order_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  item text := coalesce(nullif(new.listing_snapshot->>'title', ''), 'your item');
begin
  if new.status is not distinct from old.status then
    return null;
  end if;
  if new.status = 'paid' then
    perform public.add_notification(
      new.seller_id, null, 'sale', 'You made a sale! 🎉',
      'Someone bought ' || item || '. Ship it within 2 days.',
      null, new.id, jsonb_build_object('screen', 'Orders')
    );
  elsif new.status = 'shipped' then
    perform public.add_notification(
      new.buyer_id, null, 'shipped', 'Your order shipped',
      item || ' is on its way.',
      null, new.id, jsonb_build_object('screen', 'Orders')
    );
  elsif new.status = 'delivered' then
    perform public.add_notification(
      new.buyer_id, null, 'delivered', 'Your order was delivered',
      item || ' has arrived. Enjoy!',
      null, new.id, jsonb_build_object('screen', 'Orders')
    );
  end if;
  return null;
end;
$$;

drop trigger if exists orders_notify on public.orders;
create trigger orders_notify
  after update of status on public.orders
  for each row execute function public.notify_on_order_status();

-- ============================================================
-- 4. SEND EACH NEW ALERT TO THE PHONE (calls the send-push server function)
-- ============================================================
create or replace function public.push_new_notification()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from public.push_tokens where user_id = new.user_id) then
    perform net.http_post(
      url := 'https://nfklspshcnthsoholtjc.supabase.co/functions/v1/send-push',
      body := jsonb_build_object('notification_id', new.id),
      headers := '{"Content-Type": "application/json"}'::jsonb
    );
  end if;
  return null;
end;
$$;

drop trigger if exists notifications_push on public.notifications;
create trigger notifications_push
  after insert on public.notifications
  for each row execute function public.push_new_notification();

-- Unread count for the bell badge.
create or replace function public.unread_notification_count()
returns integer
language sql
stable
security invoker
set search_path = public
as $$
  select count(*)::integer from public.notifications where user_id = auth.uid() and read_at is null;
$$;

grant execute on function public.unread_notification_count() to authenticated;

-- Activity list with the other person's name and photo.
create or replace function public.get_notifications(max_results integer default 60)
returns table (
  id uuid,
  type text,
  title text,
  body text,
  post_id uuid,
  order_id uuid,
  data jsonb,
  read_at timestamptz,
  created_at timestamptz,
  actor_id uuid,
  actor_username text,
  actor_display_name text,
  actor_avatar_url text,
  post_image_url text
)
language sql
stable
security invoker
set search_path = public
as $$
  select n.id, n.type, n.title, n.body, n.post_id, n.order_id, n.data, n.read_at, n.created_at,
         n.actor_id, pr.username, pr.display_name, pr.avatar_url,
         p.image_urls[1]
  from public.notifications n
  left join public.profiles pr on pr.id = n.actor_id
  left join public.feed_posts p on p.id = n.post_id
  where n.user_id = auth.uid()
  order by n.created_at desc
  limit least(greatest(coalesce(max_results, 60), 1), 200);
$$;

grant execute on function public.get_notifications(integer) to authenticated;

-- Mark everything read (when the Activity page opens).
create or replace function public.mark_notifications_read()
returns void
language sql
security invoker
set search_path = public
as $$
  update public.notifications set read_at = now() where user_id = auth.uid() and read_at is null;
$$;

grant execute on function public.mark_notifications_read() to authenticated;

grant select, update on table public.notifications to authenticated;
grant select, delete on table public.push_tokens to authenticated;
grant all on table public.notifications, public.push_tokens to service_role;
