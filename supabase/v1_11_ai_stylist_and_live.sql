-- ============================================================
-- ModTok: AI stylist ("Style me") and ModTok Live (live video auctions)
--
-- Run once in Supabase -> SQL Editor -> New query. Safe to run again.
-- Works before or after the France update (v1_9_france_marketplace.sql).
-- Then deploy the ai-stylist and live-auction functions (see AI_STYLIST_AND_LIVE.md).
--
-- Adds:
--   ai_stylist_usage   one row per "Style me" request (daily limit, like photo clean-up)
--   live_shows         a seller's live video show
--   live_lots          the items auctioned in a show, one at a time, with a countdown
--   live_bids          every bid
--   live_chat          the show's live chat (bids and wins also appear here)
--   live_bidders       each bidder's saved card + shipping address, so winners are charged automatically
--   orders.live_show_id  wins from one show and one seller become ONE order with ONE shipping fee
-- ============================================================

-- ============================================================
-- 1. AI STYLIST
-- ============================================================
create table if not exists public.ai_stylist_usage (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists ai_stylist_usage_user_idx on public.ai_stylist_usage(user_id, created_at desc);
create index if not exists ai_stylist_usage_created_idx on public.ai_stylist_usage(created_at desc);
alter table public.ai_stylist_usage enable row level security;
-- No policies: only the ai-stylist server function reads and writes it.
grant select, insert, delete on public.ai_stylist_usage to service_role;
grant usage, select on sequence public.ai_stylist_usage_id_seq to service_role;

-- ============================================================
-- 2. LIVE SHOWS
-- ============================================================
create table if not exists public.live_shows (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  status text not null default 'live' check (status in ('live','ended')),
  room_name text not null unique default ('modtok-live-' || replace(gen_random_uuid()::text, '-', '')),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  charged_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists live_shows_status_idx on public.live_shows(status, started_at desc);
create index if not exists live_shows_host_idx on public.live_shows(host_id, started_at desc);
-- One live show at a time per seller.
create unique index if not exists live_shows_one_live_per_host on public.live_shows(host_id) where status = 'live';

create table if not exists public.live_lots (
  id uuid primary key default gen_random_uuid(),
  show_id uuid not null references public.live_shows(id) on delete cascade,
  listing_id uuid not null references public.marketplace_listings(id) on delete cascade,
  seller_id uuid not null references public.profiles(id) on delete cascade,
  position integer not null default 0,
  title text not null,
  image_url text,
  category text,
  size text,
  currency text not null default 'usd',
  status text not null default 'queued' check (status in ('queued','open','sold','unsold','canceled')),
  starting_bid_cents integer not null check (starting_bid_cents >= 100),
  current_bid_cents integer,
  leader_id uuid references public.profiles(id) on delete set null,
  leader_name text,
  bid_count integer not null default 0,
  opened_at timestamptz,
  ends_at timestamptz,
  closed_at timestamptz,
  order_id uuid references public.orders(id) on delete set null,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists live_lots_show_idx on public.live_lots(show_id, position);
-- One lot open at a time in a show.
create unique index if not exists live_lots_one_open_per_show on public.live_lots(show_id) where status = 'open';

create table if not exists public.live_bids (
  id bigserial primary key,
  lot_id uuid not null references public.live_lots(id) on delete cascade,
  show_id uuid not null references public.live_shows(id) on delete cascade,
  bidder_id uuid not null references public.profiles(id) on delete cascade,
  amount_cents integer not null,
  created_at timestamptz not null default now()
);
create index if not exists live_bids_lot_idx on public.live_bids(lot_id, amount_cents desc);

create table if not exists public.live_chat (
  id bigserial primary key,
  show_id uuid not null references public.live_shows(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  name text not null default '',
  body text not null check (char_length(btrim(body)) between 1 and 200),
  -- chat: body is the message. bid/win: body is the amount in cents. open/nobid/gone: body is the
  -- item's title. start/end: body is empty-ish. The app writes the sentence in the phone's language.
  kind text not null default 'chat' check (kind in ('chat','bid','win','open','nobid','gone','start','end')),
  created_at timestamptz not null default now()
);
create index if not exists live_chat_show_idx on public.live_chat(show_id, id desc);

create table if not exists public.live_bidders (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  stripe_customer_id text,
  payment_method_id text,
  card_label text,
  setup_intent_id text,
  shipping_address jsonb,
  updated_at timestamptz not null default now()
);

alter table public.orders add column if not exists live_show_id uuid references public.live_shows(id) on delete set null;
create index if not exists orders_live_show_idx on public.orders(live_show_id) where live_show_id is not null;

-- Who can see what. Everything is changed only through the functions below or the server.
alter table public.live_shows enable row level security;
alter table public.live_lots enable row level security;
alter table public.live_bids enable row level security;
alter table public.live_chat enable row level security;
alter table public.live_bidders enable row level security;

drop policy if exists "Anyone signed in sees shows" on public.live_shows;
create policy "Anyone signed in sees shows" on public.live_shows for select to authenticated using (true);
drop policy if exists "Anyone signed in sees lots" on public.live_lots;
create policy "Anyone signed in sees lots" on public.live_lots for select to authenticated using (true);
drop policy if exists "Bidders see own bids" on public.live_bids;
create policy "Bidders see own bids" on public.live_bids for select to authenticated using (bidder_id = auth.uid());
drop policy if exists "Anyone signed in sees chat" on public.live_chat;
create policy "Anyone signed in sees chat" on public.live_chat for select to authenticated
  using (not exists (
    select 1 from public.user_blocks b
    where (b.blocker_id = auth.uid() and b.blocked_id = live_chat.user_id)
  ));
drop policy if exists "Bidders see own setup" on public.live_bidders;
create policy "Bidders see own setup" on public.live_bidders for select to authenticated using (user_id = auth.uid());

grant select on public.live_shows, public.live_lots, public.live_bids, public.live_chat, public.live_bidders to authenticated;
grant all on public.live_shows, public.live_lots, public.live_bids, public.live_chat, public.live_bidders to service_role;
grant usage, select on sequence public.live_bids_id_seq, public.live_chat_id_seq to service_role;

-- Live updates on phones (bids, countdown, chat) through Supabase Realtime.
do $$
declare
  t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  foreach t in array array['live_shows','live_lots','live_chat'] loop
    if not exists (
      select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- ============================================================
-- 3. HELPERS
-- ============================================================

-- Smallest next bid: +$1 under $20, +$2 under $100, +$5 under $500, +$10 above.
create or replace function public.live_min_next_bid(p_current integer, p_starting integer)
returns integer
language sql
immutable
as $$
  select case
    when p_current is null then p_starting
    when p_current < 2000 then p_current + 100
    when p_current < 10000 then p_current + 200
    when p_current < 50000 then p_current + 500
    else p_current + 1000
  end;
$$;
grant execute on function public.live_min_next_bid(integer, integer) to authenticated, service_role;

create or replace function public.live_post(p_show uuid, p_user uuid, p_kind text, p_body text)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.live_chat (show_id, user_id, name, body, kind)
  values (p_show, p_user, coalesce(public.notification_name(p_user), ''), left(p_body, 200), p_kind);
$$;
revoke all on function public.live_post(uuid, uuid, text, text) from public, anon, authenticated;

-- ============================================================
-- 4. GO LIVE (seller)
-- p_lots: [{ "listing_id": "...", "starting_bid_cents": 500 }, ...] in the order to auction them.
-- ============================================================
create or replace function public.start_live_show(p_title text, p_lots jsonb)
returns public.live_shows
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_show public.live_shows%rowtype;
  v_lot jsonb;
  v_listing public.marketplace_listings%rowtype;
  v_start integer;
  v_pos integer := 0;
  v_follower uuid;
  v_name text;
begin
  if v_user is null then
    raise exception 'Please sign in again.';
  end if;
  if not exists (
    select 1 from public.seller_accounts sa
    where sa.user_id = v_user and sa.details_submitted and sa.charges_enabled and sa.payouts_enabled
  ) then
    raise exception 'Set up payouts on the Sell tab before going live.';
  end if;
  if jsonb_typeof(p_lots) <> 'array' or jsonb_array_length(p_lots) = 0 then
    raise exception 'Choose at least one item to auction.';
  end if;
  if jsonb_array_length(p_lots) > 50 then
    raise exception 'A show can have up to 50 items.';
  end if;
  if exists (select 1 from public.live_shows where host_id = v_user and status = 'live') then
    raise exception 'You are already live. End that show first.';
  end if;

  insert into public.live_shows (host_id, title)
  values (v_user, btrim(coalesce(nullif(btrim(p_title), ''), 'ModTok Live')))
  returning * into v_show;

  for v_lot in select * from jsonb_array_elements(p_lots) loop
    select * into v_listing from public.marketplace_listings
    where id = (v_lot ->> 'listing_id')::uuid;
    if not found or v_listing.seller_id is distinct from v_user then
      raise exception 'You can only auction your own items.';
    end if;
    if v_listing.status <> 'active' then
      raise exception '"%" is not on sale right now.', v_listing.title;
    end if;
    if exists (select 1 from public.live_lots where show_id = v_show.id and listing_id = v_listing.id) then
      continue;
    end if;
    v_start := coalesce((v_lot ->> 'starting_bid_cents')::integer, 100);
    if v_start < 100 then
      raise exception 'Starting bids must be at least 1.00.';
    end if;
    insert into public.live_lots (show_id, listing_id, seller_id, position, title, image_url, category, size, currency, starting_bid_cents)
    values (v_show.id, v_listing.id, v_user, v_pos, v_listing.title, v_listing.image_urls[1], v_listing.category, v_listing.size,
            coalesce(v_listing.currency, 'usd'), v_start);
    v_pos := v_pos + 1;
  end loop;

  -- Tell followers (phone notification + Activity).
  v_name := public.notification_name(v_user);
  for v_follower in select f.follower_id from public.follows f where f.following_id = v_user loop
    perform public.add_notification(
      v_follower, v_user, 'live',
      format('%s is live now', v_name),
      left(format('%s. Tap to watch and bid.', v_show.title), 240),
      null, null,
      jsonb_build_object('screen', 'LiveShow', 'showId', v_show.id)
    );
  end loop;

  perform public.live_post(v_show.id, v_user, 'start', '-');
  return v_show;
end;
$$;
grant execute on function public.start_live_show(text, jsonb) to authenticated;

-- Add more items to a show that is already live.
create or replace function public.add_live_lot(p_show_id uuid, p_listing_id uuid, p_starting_bid_cents integer)
returns public.live_lots
language plpgsql
security definer
set search_path = public
as $$
declare
  v_show public.live_shows%rowtype;
  v_listing public.marketplace_listings%rowtype;
  v_lot public.live_lots%rowtype;
begin
  select * into v_show from public.live_shows where id = p_show_id;
  if not found or v_show.host_id is distinct from auth.uid() or v_show.status <> 'live' then
    raise exception 'This show is not live.';
  end if;
  select * into v_listing from public.marketplace_listings where id = p_listing_id;
  if not found or v_listing.seller_id is distinct from auth.uid() or v_listing.status <> 'active' then
    raise exception 'That item is not on sale right now.';
  end if;
  if exists (select 1 from public.live_lots where show_id = p_show_id and listing_id = p_listing_id and status in ('queued','open')) then
    raise exception 'That item is already in this show.';
  end if;
  if coalesce(p_starting_bid_cents, 0) < 100 then
    raise exception 'Starting bids must be at least 1.00.';
  end if;
  insert into public.live_lots (show_id, listing_id, seller_id, position, title, image_url, category, size, currency, starting_bid_cents)
  values (p_show_id, p_listing_id, v_show.host_id,
          coalesce((select max(position) + 1 from public.live_lots where show_id = p_show_id), 0),
          v_listing.title, v_listing.image_urls[1], v_listing.category, v_listing.size, coalesce(v_listing.currency, 'usd'),
          p_starting_bid_cents)
  returning * into v_lot;
  return v_lot;
end;
$$;
grant execute on function public.add_live_lot(uuid, uuid, integer) to authenticated;

-- Start the countdown on one item (host only). 15 to 120 seconds, default 30.
create or replace function public.open_live_lot(p_lot_id uuid, p_seconds integer default 30)
returns public.live_lots
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lot public.live_lots%rowtype;
  v_show public.live_shows%rowtype;
begin
  select * into v_lot from public.live_lots where id = p_lot_id for update;
  if not found then
    raise exception 'That item is not in this show.';
  end if;
  select * into v_show from public.live_shows where id = v_lot.show_id;
  if v_show.host_id is distinct from auth.uid() then
    raise exception 'Only the host can start an auction.';
  end if;
  if v_show.status <> 'live' then
    raise exception 'This show has ended.';
  end if;
  if v_lot.status <> 'queued' then
    raise exception 'This item was already auctioned.';
  end if;
  -- Finish the item before it, if its time is up.
  perform public.close_live_lot(l.id) from public.live_lots l
  where l.show_id = v_lot.show_id and l.status = 'open' and l.ends_at <= now();
  if exists (select 1 from public.live_lots where show_id = v_lot.show_id and status = 'open') then
    raise exception 'Wait for the current auction to finish.';
  end if;
  if not exists (select 1 from public.marketplace_listings where id = v_lot.listing_id and status = 'active') then
    update public.live_lots set status = 'canceled', closed_at = now(), note = 'Sold elsewhere' where id = v_lot.id;
    raise exception '"%" was already sold.', v_lot.title;
  end if;

  update public.live_lots
  set status = 'open', opened_at = now(),
      ends_at = now() + make_interval(secs => least(greatest(coalesce(p_seconds, 30), 15), 120))
  where id = v_lot.id
  returning * into v_lot;
  perform public.live_post(v_lot.show_id, v_show.host_id, 'open', v_lot.title);
  return v_lot;
end;
$$;
grant execute on function public.open_live_lot(uuid, integer) to authenticated;

-- ============================================================
-- 5. BIDDING
-- ============================================================
create or replace function public.place_live_bid(p_lot_id uuid, p_amount_cents integer)
returns public.live_lots
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_lot public.live_lots%rowtype;
  v_min integer;
  v_name text;
  v_ends timestamptz;
begin
  if v_user is null then
    raise exception 'Please sign in again.';
  end if;
  if exists (select 1 from auth.users where id = v_user and is_anonymous) then
    raise exception 'Create a free account to bid.';
  end if;
  select * into v_lot from public.live_lots where id = p_lot_id for update;
  if not found or v_lot.status <> 'open' or v_lot.ends_at <= now() then
    raise exception 'Bidding has closed on this item.';
  end if;
  if v_lot.seller_id = v_user then
    raise exception 'You cannot bid on your own item.';
  end if;
  if not exists (
    select 1 from public.live_bidders
    where user_id = v_user and payment_method_id is not null and shipping_address is not null
  ) then
    raise exception 'Add a card and shipping address before bidding.';
  end if;
  if exists (
    select 1 from public.user_blocks
    where (blocker_id = v_lot.seller_id and blocked_id = v_user) or (blocker_id = v_user and blocked_id = v_lot.seller_id)
  ) then
    raise exception 'You cannot bid in this show.';
  end if;
  if v_lot.leader_id = v_user then
    raise exception 'You are already the highest bidder.';
  end if;
  v_min := public.live_min_next_bid(v_lot.current_bid_cents, v_lot.starting_bid_cents);
  if p_amount_cents is null or p_amount_cents < v_min then
    raise exception 'The bid must be at least %.', to_char(v_min / 100.0, 'FM999990.00');
  end if;
  if p_amount_cents > 1000000 then
    raise exception 'That bid is too high.';
  end if;

  v_name := public.notification_name(v_user);
  -- A bid in the last 10 seconds gives everyone 10 more seconds.
  v_ends := greatest(v_lot.ends_at, now() + interval '10 seconds');

  insert into public.live_bids (lot_id, show_id, bidder_id, amount_cents)
  values (v_lot.id, v_lot.show_id, v_user, p_amount_cents);

  update public.live_lots
  set current_bid_cents = p_amount_cents, leader_id = v_user, leader_name = v_name,
      bid_count = bid_count + 1, ends_at = v_ends
  where id = v_lot.id
  returning * into v_lot;

  perform public.live_post(v_lot.show_id, v_user, 'bid', p_amount_cents::text);
  return v_lot;
end;
$$;
grant execute on function public.place_live_bid(uuid, integer) to authenticated;

-- ============================================================
-- 6. A WIN BECOMES (PART OF) AN ORDER
-- Wins from the same show and seller go into ONE unpaid order, so the buyer pays one shipping
-- fee and the seller prints one label. The order holds the items for 3 days. The live-auction
-- function charges the winner's saved card when the show ends.
-- ============================================================
create or replace function public.live_add_win(p_lot_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lot public.live_lots%rowtype;
  v_listing public.marketplace_listings%rowtype;
  v_address jsonb;
  v_order public.orders%rowtype;
  v_snapshot jsonb;
  v_items jsonb;
  v_count integer;
  v_subtotal integer;
  v_size_rank integer;
  v_pieces integer;
  v_size text;
  v_shipping integer;
  v_fee integer;
begin
  select * into v_lot from public.live_lots where id = p_lot_id;
  select * into v_listing from public.marketplace_listings where id = v_lot.listing_id for update;
  if not found or v_listing.status <> 'active' then
    return null;
  end if;
  -- Someone else is in the middle of buying it at its normal price.
  if exists (
    select 1 from public.orders o
    left join public.order_items oi on oi.order_id = o.id
    where o.status = 'pending_payment' and o.reserved_expires_at > now()
      and o.buyer_id is distinct from v_lot.leader_id
      and (o.listing_id = v_listing.id or oi.listing_id = v_listing.id)
  ) then
    return null;
  end if;
  select shipping_address into v_address from public.live_bidders where user_id = v_lot.leader_id;
  if v_address is null then
    return null;
  end if;

  v_snapshot := jsonb_build_object(
    'id', v_listing.id,
    'listing_kind', v_listing.listing_kind,
    'title', v_listing.title,
    'description', v_listing.description,
    'category', v_listing.category,
    'brand', v_listing.brand,
    'size', v_listing.size,
    'condition', v_listing.condition,
    'image_urls', v_listing.image_urls,
    'price_cents', v_lot.current_bid_cents,
    'list_price_cents', v_listing.price_cents,
    'won_live', true,
    'package_size', v_listing.package_size,
    'currency', coalesce(v_listing.currency, 'usd'),
    'pieces', coalesce((
      select jsonb_agg(jsonb_build_object('title', p.title, 'category', p.category, 'size', p.size, 'image_url', p.image_url) order by p.position)
      from public.marketplace_outfit_pieces p where p.outfit_listing_id = v_listing.id
    ), '[]'::jsonb)
  );

  select * into v_order from public.orders
  where buyer_id = v_lot.leader_id and seller_id = v_lot.seller_id and live_show_id = v_lot.show_id
    and status = 'pending_payment' and stripe_payment_intent_id is null
  order by created_at desc limit 1
  for update;

  if not found then
    insert into public.orders (
      listing_id, buyer_id, seller_id, status, currency, order_kind, package_size,
      item_amount_cents, discount_amount_cents, shipping_amount_cents, tax_amount_cents,
      platform_fee_cents, buyer_protection_cents, platform_shipping_cents, seller_net_cents, total_amount_cents,
      shipping_address, listing_snapshot, reserved_expires_at, live_show_id
    ) values (
      v_listing.id, v_lot.leader_id, v_lot.seller_id, 'pending_payment', coalesce(v_listing.currency, 'usd'), 'single', 'small',
      0, 0, 0, 0, 0, 0, 0, 0, 0,
      v_address, v_snapshot, now() + interval '3 days', v_lot.show_id
    ) returning * into v_order;
  end if;

  insert into public.order_items(order_id, listing_id, role, price_cents, listing_snapshot)
  values (v_order.id, v_listing.id, 'purchased', v_lot.current_bid_cents, v_snapshot);

  -- Totals for everything won in this show from this seller.
  select count(*), sum(oi.price_cents),
         max(case l.package_size when 'small' then 1 when 'medium' then 2 else 3 end),
         sum(case when l.listing_kind = 'outfit'
                  then greatest((select count(*) from public.marketplace_outfit_pieces p where p.outfit_listing_id = l.id), 1)
                  else 1 end),
         jsonb_agg(oi.listing_snapshot order by oi.created_at)
    into v_count, v_subtotal, v_size_rank, v_pieces, v_items
  from public.order_items oi
  join public.marketplace_listings l on l.id = oi.listing_id
  where oi.order_id = v_order.id and oi.role = 'purchased';

  if v_count > 1 then
    if v_pieces >= 5 then v_size_rank := 3;
    elsif v_pieces >= 3 then v_size_rank := greatest(v_size_rank, 2);
    end if;
  end if;
  v_size := case v_size_rank when 1 then 'small' when 2 then 'medium' else 'large' end;
  v_shipping := public.shipping_price_cents(v_size, public.seller_ship_from_country(v_lot.seller_id), v_address ->> 'country');
  if v_shipping is null then
    raise exception 'Shipping rates are not set up.';
  end if;
  -- Buyer Protection, same as checkout: 0.70 + 5% of the items, paid by the buyer.
  v_fee := 70 + round(v_subtotal * 500 / 10000.0);

  update public.orders set
    listing_id = case when v_count = 1 then v_listing.id else null end,
    order_kind = case when v_count = 1 then 'single' else 'bundle' end,
    package_size = v_size,
    item_amount_cents = v_subtotal,
    shipping_amount_cents = v_shipping,
    platform_fee_cents = v_fee,
    buyer_protection_cents = v_fee,
    platform_shipping_cents = v_shipping,
    seller_net_cents = v_subtotal,
    total_amount_cents = v_subtotal + v_shipping + v_fee,
    listing_snapshot = case when v_count = 1
      then (v_items -> 0) || jsonb_build_object('shipping_price_cents', v_shipping)
      else jsonb_build_object(
        'title', format('%s items won live', v_count),
        'listing_kind', 'bundle',
        'image_urls', (select coalesce(jsonb_agg(s -> 'image_urls' -> 0), '[]'::jsonb) from jsonb_array_elements(v_items) s),
        'price_cents', v_subtotal,
        'discount_bps', 0,
        'shipping_price_cents', v_shipping,
        'package_size', v_size,
        'currency', coalesce(v_listing.currency, 'usd'),
        'won_live', true,
        'items', v_items)
      end
  where id = v_order.id;

  -- Keep the item visible as normal, but held by this order.
  update public.marketplace_listings set reserved_until = now() + interval '3 days' where id = v_listing.id;

  insert into public.order_events(order_id, event_type, actor_id, metadata)
  values (v_order.id, 'won_live', v_lot.leader_id,
          jsonb_build_object('lot_id', v_lot.id, 'show_id', v_lot.show_id, 'amount_cents', v_lot.current_bid_cents));
  return v_order.id;
end;
$$;
revoke all on function public.live_add_win(uuid) from public, anon, authenticated;

-- Close an item whose countdown has ended. Anyone watching can call it (the phones call it when
-- the timer hits zero); it does nothing before the time is up, so it can't be used to cheat.
create or replace function public.close_live_lot(p_lot_id uuid)
returns public.live_lots
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lot public.live_lots%rowtype;
  v_order_id uuid;
begin
  select * into v_lot from public.live_lots where id = p_lot_id for update;
  if not found or v_lot.status <> 'open' or v_lot.ends_at > now() then
    return v_lot;
  end if;

  if v_lot.leader_id is null then
    update public.live_lots set status = 'unsold', closed_at = now() where id = v_lot.id returning * into v_lot;
    perform public.live_post(v_lot.show_id, null, 'nobid', v_lot.title);
    return v_lot;
  end if;

  v_order_id := public.live_add_win(v_lot.id);
  if v_order_id is null then
    update public.live_lots set status = 'canceled', closed_at = now(), note = 'Item no longer available'
    where id = v_lot.id returning * into v_lot;
    perform public.live_post(v_lot.show_id, null, 'gone', v_lot.title);
    return v_lot;
  end if;

  update public.live_lots set status = 'sold', closed_at = now(), order_id = v_order_id
  where id = v_lot.id returning * into v_lot;
  perform public.live_post(v_lot.show_id, v_lot.leader_id, 'win', v_lot.current_bid_cents::text);
  perform public.add_notification(
    v_lot.leader_id, null, 'live',
    'You won!',
    left(format('%s for %s. Your card is charged once when the show ends, with one shipping fee for everything you win.',
      v_lot.title, to_char(v_lot.current_bid_cents / 100.0, 'FM999990.00')), 240),
    null, null,
    jsonb_build_object('screen', 'LiveShows')
  );
  return v_lot;
end;
$$;
grant execute on function public.close_live_lot(uuid) to authenticated;

-- End the show (host). Items still counting down are finished first; items not started are skipped.
-- The app then calls the live-auction function to charge the winners.
create or replace function public.end_live_show(p_show_id uuid)
returns public.live_shows
language plpgsql
security definer
set search_path = public
as $$
declare
  v_show public.live_shows%rowtype;
  v_lot public.live_lots%rowtype;
begin
  select * into v_show from public.live_shows where id = p_show_id for update;
  if not found or v_show.host_id is distinct from auth.uid() then
    raise exception 'Only the host can end this show.';
  end if;
  if v_show.status = 'ended' then
    return v_show;
  end if;
  for v_lot in select * from public.live_lots where show_id = p_show_id and status = 'open' loop
    -- Bring the countdown to an end now so the item goes to the current highest bidder.
    update public.live_lots set ends_at = now() where id = v_lot.id;
    perform public.close_live_lot(v_lot.id);
  end loop;
  update public.live_lots set status = 'canceled', note = 'Show ended' where show_id = p_show_id and status = 'queued';
  update public.live_shows set status = 'ended', ended_at = now() where id = p_show_id returning * into v_show;
  perform public.live_post(p_show_id, null, 'end', '-');
  return v_show;
end;
$$;
grant execute on function public.end_live_show(uuid) to authenticated;

-- ============================================================
-- 7. CHAT
-- ============================================================
create or replace function public.send_live_chat(p_show_id uuid, p_body text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'Please sign in again.';
  end if;
  if btrim(coalesce(p_body, '')) = '' then
    return;
  end if;
  if not exists (select 1 from public.live_shows where id = p_show_id and status = 'live') then
    raise exception 'This show has ended.';
  end if;
  if exists (
    select 1 from public.live_shows s join public.user_blocks b
      on (b.blocker_id = s.host_id and b.blocked_id = v_user)
    where s.id = p_show_id
  ) then
    raise exception 'You cannot chat in this show.';
  end if;
  -- At most 5 messages in 10 seconds.
  if (select count(*) from public.live_chat
      where show_id = p_show_id and user_id = v_user and kind = 'chat' and created_at > now() - interval '10 seconds') >= 5 then
    raise exception 'Slow down a little.';
  end if;
  perform public.live_post(p_show_id, v_user, 'chat', btrim(p_body));
end;
$$;
grant execute on function public.send_live_chat(uuid, text) to authenticated;

-- Remove a chat message: the show's host can remove any message, everyone can remove their own.
create or replace function public.remove_live_chat(p_chat_id bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_line public.live_chat%rowtype;
begin
  select * into v_line from public.live_chat where id = p_chat_id;
  if not found then
    return;
  end if;
  if v_line.user_id is distinct from auth.uid()
     and not exists (select 1 from public.live_shows where id = v_line.show_id and host_id = auth.uid()) then
    raise exception 'Only the host can remove this message.';
  end if;
  delete from public.live_chat where id = p_chat_id;
end;
$$;
grant execute on function public.remove_live_chat(bigint) to authenticated;

-- Shows ended over a day ago with orders never charged (the host's phone closed): unpaid wins
-- still expire on their own after 3 days and the items go back on sale.

-- Style me (ai-stylist) and live-auction read these older tables with the service role.
grant select on public.closet_items to service_role;
grant select on public.profiles to service_role;

-- Server functions (live-auction) use these with the service role.
grant execute on function public.live_add_win(uuid) to service_role;
grant execute on function public.close_live_lot(uuid) to service_role;
grant execute on function public.live_post(uuid, uuid, text, text) to service_role;
grant execute on function public.add_notification(uuid, uuid, text, text, text, uuid, uuid, jsonb) to service_role;
