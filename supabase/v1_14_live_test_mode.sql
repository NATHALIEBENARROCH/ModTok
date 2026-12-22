-- ModTok Live test mode. Run AFTER v1_11_ai_stylist_and_live.sql. Safe to run more than once.
--
-- Until Live is opened to everyone, only the accounts in public.live_testers can see Live in the
-- app, go live, bid or chat, and only testers get the "is live" notification. Nothing changes for
-- anyone else. Works with the current app build (the app asks the live-auction function).
--
-- Add a tester (by the email they sign in with):
--   insert into public.live_testers(user_id) select id from auth.users where email = 'someone@example.com' on conflict do nothing;
-- Open Live to everyone:
--   update public.live_settings set open_to_everyone = true, updated_at = now();
-- Back to test mode:
--   update public.live_settings set open_to_everyone = false, updated_at = now();

create table if not exists public.live_settings (
  id boolean primary key default true check (id),
  open_to_everyone boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.live_settings (id) values (true) on conflict (id) do nothing;

create table if not exists public.live_testers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  added_at timestamptz not null default now()
);

alter table public.live_settings enable row level security;
alter table public.live_testers enable row level security;
-- No policies: only the server and the functions below read these.
grant all on public.live_settings to service_role;
grant all on public.live_testers to service_role;

create or replace function public.live_allowed(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select open_to_everyone from public.live_settings where id), false)
      or exists (select 1 from public.live_testers where user_id = p_user);
$$;
revoke all on function public.live_allowed(uuid) from public;
grant execute on function public.live_allowed(uuid) to authenticated, service_role;

-- Going live, bidding and chatting are refused for people outside the test.
create or replace function public.live_check_access()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid;
begin
  if TG_TABLE_NAME = 'live_shows' then
    v_user := new.host_id;
  elsif TG_TABLE_NAME = 'live_bids' then
    v_user := new.bidder_id;
  elsif TG_TABLE_NAME = 'live_chat' then
    if new.kind <> 'chat' then return new; end if;
    v_user := new.user_id;
  end if;
  if v_user is not null and not public.live_allowed(v_user) then
    raise exception 'ModTok Live is not open yet.';
  end if;
  return new;
end;
$$;

drop trigger if exists live_shows_access on public.live_shows;
create trigger live_shows_access before insert on public.live_shows
  for each row execute function public.live_check_access();
drop trigger if exists live_bids_access on public.live_bids;
create trigger live_bids_access before insert on public.live_bids
  for each row execute function public.live_check_access();
drop trigger if exists live_chat_access on public.live_chat;
create trigger live_chat_access before insert on public.live_chat
  for each row execute function public.live_check_access();

-- "X is live" notifications only reach testers while Live is in test mode.
create or replace function public.live_filter_notifications()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.type = 'live' and not public.live_allowed(new.user_id) then
    return null;
  end if;
  return new;
end;
$$;
drop trigger if exists notifications_live_test_mode on public.notifications;
create trigger notifications_live_test_mode before insert on public.notifications
  for each row execute function public.live_filter_notifications();
