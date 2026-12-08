-- ============================================================
-- ModTok 1.2 (next version): Pro portals foundation
-- Stylists and influencers get their own portal in the same app.
--
-- Run this whole file once in Supabase > SQL Editor, AFTER all the 1.1 files.
-- Safe to run more than once.
-- ============================================================

-- 1. Account type on every profile: 'member' (shopping/styling for myself),
--    'stylist' (serves clients) or 'influencer' (shares looks with followers).
alter table public.profiles
  add column if not exists account_type text not null default 'member';

alter table public.profiles drop constraint if exists profiles_account_type_check;
alter table public.profiles
  add constraint profiles_account_type_check
  check (account_type in ('member', 'stylist', 'influencer'));

-- New sign-ups pick their type on the first screen; it arrives in the sign-up metadata.
-- (The app also copies it over on first launch, in case this trigger runs before the choice.)
create or replace function public.set_account_type_from_signup()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  chosen text;
begin
  select raw_user_meta_data->>'account_type' into chosen from auth.users where id = new.id;
  if chosen in ('stylist', 'influencer') then
    new.account_type := chosen;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_account_type_from_signup on public.profiles;
create trigger profiles_account_type_from_signup
  before insert on public.profiles
  for each row execute function public.set_account_type_from_signup();

-- 2. Who added a closet item or outfit. Normally the owner; for a stylist's client,
--    it can be the stylist (so the client sees "Added by your stylist").
alter table public.closet_items add column if not exists added_by uuid references auth.users(id) on delete set null;
alter table public.outfits add column if not exists created_by uuid references auth.users(id) on delete set null;
alter table public.closet_items alter column added_by set default auth.uid();
alter table public.outfits alter column created_by set default auth.uid();

-- 3. Stylist <-> client links.
--    A stylist creates an invite (a short code they share as a link). The client accepts it,
--    which lets that stylist see and add to the client's closet and send outfits.
--    Either side can end the link at any time.
create table if not exists public.pro_clients (
  id uuid primary key default gen_random_uuid(),
  pro_id uuid not null references public.profiles(id) on delete cascade,
  client_id uuid references public.profiles(id) on delete cascade,
  invite_code text not null unique,
  invite_name text,                        -- the stylist's note for who the invite is for
  status text not null default 'invited' check (status in ('invited', 'active', 'ended')),
  can_edit_closet boolean not null default true,
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  ended_at timestamptz
);

create index if not exists pro_clients_pro_idx on public.pro_clients (pro_id, status);
create index if not exists pro_clients_client_idx on public.pro_clients (client_id, status);
create unique index if not exists pro_clients_one_active_link
  on public.pro_clients (pro_id, client_id) where status = 'active';

alter table public.pro_clients enable row level security;

drop policy if exists "Pros and clients see their links" on public.pro_clients;
create policy "Pros and clients see their links"
  on public.pro_clients for select to authenticated
  using (pro_id = auth.uid() or client_id = auth.uid());
-- All changes go through the functions below.

grant select on public.pro_clients to authenticated;

-- True when the signed-in person is an active stylist of this client.
create or replace function public.is_active_pro_of(client uuid, needs_edit boolean default false)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.pro_clients
    where pro_id = auth.uid()
      and client_id = client
      and status = 'active'
      and (not needs_edit or can_edit_closet)
  );
$$;

grant execute on function public.is_active_pro_of(uuid, boolean) to authenticated;

-- 4. Stylists can see their clients' closets and outfits, add clothes, edit details,
--    and create outfits for them. Only the client can delete their things.
drop policy if exists "Stylists view client closet items" on public.closet_items;
create policy "Stylists view client closet items"
  on public.closet_items for select to authenticated
  using (public.is_active_pro_of(user_id));

drop policy if exists "Stylists add client closet items" on public.closet_items;
create policy "Stylists add client closet items"
  on public.closet_items for insert to authenticated
  with check (public.is_active_pro_of(user_id, true) and added_by = auth.uid());

drop policy if exists "Stylists update client closet items" on public.closet_items;
create policy "Stylists update client closet items"
  on public.closet_items for update to authenticated
  using (public.is_active_pro_of(user_id, true))
  with check (public.is_active_pro_of(user_id, true));

drop policy if exists "Stylists view client outfits" on public.outfits;
create policy "Stylists view client outfits"
  on public.outfits for select to authenticated
  using (public.is_active_pro_of(user_id));

drop policy if exists "Stylists send client outfits" on public.outfits;
create policy "Stylists send client outfits"
  on public.outfits for insert to authenticated
  with check (public.is_active_pro_of(user_id) and created_by = auth.uid());

-- 5. Functions the app calls.

-- Stylist: make a new invite. Returns the code to share.
create or replace function public.create_client_invite(for_name text default null)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  code text;
begin
  if me is null then raise exception 'Please sign in again.'; end if;
  if not exists (select 1 from public.profiles where id = me and account_type = 'stylist') then
    raise exception 'Only stylist accounts can invite clients.';
  end if;
  loop
    code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
    exit when not exists (select 1 from public.pro_clients where invite_code = code);
  end loop;
  insert into public.pro_clients (pro_id, invite_code, invite_name)
  values (me, code, nullif(trim(for_name), ''));
  return code;
end;
$$;

-- Client: look at an invite before saying yes (who is the stylist?).
create or replace function public.get_client_invite(code text)
returns table (pro_id uuid, username text, display_name text, avatar_url text, status text)
language sql
stable
security definer
set search_path = public
as $$
  select pc.pro_id, p.username, p.display_name, p.avatar_url, pc.status
  from public.pro_clients pc
  join public.profiles p on p.id = pc.pro_id
  where pc.invite_code = upper(trim(code));
$$;

-- Client: accept an invite. Returns the link id.
create or replace function public.accept_client_invite(code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  link public.pro_clients%rowtype;
begin
  if me is null then raise exception 'Please sign in again.'; end if;
  select * into link from public.pro_clients where invite_code = upper(trim(code)) for update;
  if not found then raise exception 'This invite link is not valid.'; end if;
  if link.pro_id = me then raise exception 'This is your own invite. Send it to your client.'; end if;
  if link.status = 'active' and link.client_id = me then return link.id; end if;
  if link.status <> 'invited' then raise exception 'This invite was already used. Ask your stylist for a new one.'; end if;

  -- Already linked to this stylist through an older invite: keep that one.
  if exists (select 1 from public.pro_clients where pro_id = link.pro_id and client_id = me and status = 'active') then
    update public.pro_clients set status = 'ended', ended_at = now() where id = link.id;
    return (select id from public.pro_clients where pro_id = link.pro_id and client_id = me and status = 'active' limit 1);
  end if;

  update public.pro_clients
  set client_id = me, status = 'active', accepted_at = now()
  where id = link.id;
  return link.id;
end;
$$;

-- Either side: end a link (or a stylist cancels an unused invite).
create or replace function public.end_client_link(link_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.pro_clients
  set status = 'ended', ended_at = now()
  where id = link_id
    and (pro_id = auth.uid() or client_id = auth.uid())
    and status <> 'ended';
end;
$$;

-- Client: allow or stop the stylist adding to / editing the closet (they can still look).
create or replace function public.set_client_link_editing(link_id uuid, allowed boolean)
returns void
language sql
security definer
set search_path = public
as $$
  update public.pro_clients
  set can_edit_closet = allowed
  where id = link_id and client_id = auth.uid();
$$;

-- Stylist: my clients and open invites, with a closet count.
create or replace function public.get_my_clients()
returns table (
  link_id uuid, client_id uuid, username text, display_name text, avatar_url text,
  status text, invite_code text, invite_name text, can_edit_closet boolean,
  item_count bigint, created_at timestamptz, accepted_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select pc.id, pc.client_id, p.username, p.display_name, p.avatar_url,
         pc.status, pc.invite_code, pc.invite_name, pc.can_edit_closet,
         (select count(*) from public.closet_items ci where ci.user_id = pc.client_id),
         pc.created_at, pc.accepted_at
  from public.pro_clients pc
  left join public.profiles p on p.id = pc.client_id
  where pc.pro_id = auth.uid() and pc.status <> 'ended'
  order by pc.status = 'active' desc, coalesce(pc.accepted_at, pc.created_at) desc;
$$;

-- Client: my stylists.
create or replace function public.get_my_stylists()
returns table (
  link_id uuid, pro_id uuid, username text, display_name text, avatar_url text,
  can_edit_closet boolean, accepted_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select pc.id, pc.pro_id, p.username, p.display_name, p.avatar_url, pc.can_edit_closet, pc.accepted_at
  from public.pro_clients pc
  join public.profiles p on p.id = pc.pro_id
  where pc.client_id = auth.uid() and pc.status = 'active'
  order by pc.accepted_at desc;
$$;

revoke all on function public.create_client_invite(text) from public, anon;
revoke all on function public.get_client_invite(text) from public, anon;
revoke all on function public.accept_client_invite(text) from public, anon;
revoke all on function public.end_client_link(uuid) from public, anon;
revoke all on function public.set_client_link_editing(uuid, boolean) from public, anon;
revoke all on function public.get_my_clients() from public, anon;
revoke all on function public.get_my_stylists() from public, anon;
grant execute on function public.create_client_invite(text) to authenticated;
grant execute on function public.get_client_invite(text) to authenticated;
grant execute on function public.accept_client_invite(text) to authenticated;
grant execute on function public.end_client_link(uuid) to authenticated;
grant execute on function public.set_client_link_editing(uuid, boolean) to authenticated;
grant execute on function public.get_my_clients() to authenticated;
grant execute on function public.get_my_stylists() to authenticated;
