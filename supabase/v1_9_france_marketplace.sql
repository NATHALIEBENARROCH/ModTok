-- ModTok: the marketplace in France (run after v1_8_problem_reports.sql). Safe to run more than once.
--
-- Two marketplaces now share one app:
--   Canada + United States  prices in USD (unchanged)
--   France                  prices in EUR, shipping within France (Colissimo), French sellers
--                           get a French Stripe account with euro payouts.
-- A buyer can only buy from sellers in their own marketplace (no shipping between France and
-- North America).
--
-- French shipping prices (euros, within France; change any time):
--   update public.shipping_rates set price_fr_cents = 699 where package_size = 'small';

-- 1. Which marketplace a country belongs to, and its money.
create or replace function public.market_region(p_country text)
returns text
language sql
immutable
as $$
  select case when upper(coalesce(p_country, 'US')) = 'FR' then 'FR' else 'NA' end;
$$;
grant execute on function public.market_region(text) to anon, authenticated, service_role;

create or replace function public.market_currency(p_country text)
returns text
language sql
immutable
as $$
  select case when upper(coalesce(p_country, 'US')) = 'FR' then 'eur' else 'usd' end;
$$;
grant execute on function public.market_currency(text) to anon, authenticated, service_role;

-- 2. Money and country rules: listings and orders can be in euros; sellers can be French.
do $$
declare c record;
begin
  for c in
    select rel.relname, con.conname
      from pg_constraint con
      join pg_class rel on rel.oid = con.conrelid
      join pg_namespace n on n.oid = rel.relnamespace
     where n.nspname = 'public' and con.contype = 'c'
       and (
         (rel.relname in ('marketplace_listings', 'orders') and pg_get_constraintdef(con.oid) ilike '%currency%')
         or (rel.relname = 'seller_accounts' and (pg_get_constraintdef(con.oid) ilike '%country%' or pg_get_constraintdef(con.oid) ilike '%currency%'))
       )
  loop
    execute format('alter table public.%I drop constraint %I', c.relname, c.conname);
  end loop;
end $$;

alter table public.marketplace_listings
  add constraint marketplace_listings_currency_check check (lower(currency) in ('usd', 'eur'));
alter table public.orders
  add constraint orders_currency_check check (lower(currency) in ('usd', 'eur'));
alter table public.seller_accounts
  add constraint seller_accounts_country_check check (upper(country) in ('US', 'CA', 'FR'));
alter table public.seller_accounts
  add constraint seller_accounts_currency_check check (lower(default_currency) in ('usd', 'cad', 'eur'));

-- 3. Shipping within France, in euro cents (Colissimo home delivery, tracked).
alter table public.shipping_rates add column if not exists price_fr_cents integer;
update public.shipping_rates set price_fr_cents = 799  where package_size = 'small'  and price_fr_cents is null;
update public.shipping_rates set price_fr_cents = 1199 where package_size = 'medium' and price_fr_cents is null;
update public.shipping_rates set price_fr_cents = 1799 where package_size = 'large'  and price_fr_cents is null;

create or replace function public.seller_ship_from_country(p_seller uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select case upper(coalesce(ship_from ->> 'country', 'US')) when 'CA' then 'CA' when 'FR' then 'FR' else 'US' end
    from public.seller_settings where user_id = p_seller
  ), 'US');
$$;
revoke all on function public.seller_ship_from_country(uuid) from public;
grant execute on function public.seller_ship_from_country(uuid) to anon, authenticated, service_role;

-- No price (null) means the route is not offered: France <-> Canada/US.
create or replace function public.shipping_price_cents(p_size text, p_from text, p_to text)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select case
    when upper(coalesce(p_from, 'US')) = 'FR' and upper(coalesce(p_to, 'US')) = 'FR' then price_fr_cents
    when upper(coalesce(p_from, 'US')) = 'FR' or upper(coalesce(p_to, 'US')) = 'FR' then null
    when upper(coalesce(p_from, 'US')) <> upper(coalesce(p_to, 'US')) then coalesce(price_cross_border_cents, price_cents)
    when upper(coalesce(p_from, 'US')) = 'CA' then coalesce(price_ca_cents, price_cents)
    else price_cents
  end
  from public.shipping_rates where package_size = p_size;
$$;
revoke all on function public.shipping_price_cents(text, text, text) from public;
grant execute on function public.shipping_price_cents(text, text, text) to anon, authenticated, service_role;

-- 4. Private or professional seller. EU law: buyers must see whether a seller is a business,
-- and buying from a business comes with a 14-day right to return (droit de rétractation).
alter table public.seller_settings add column if not exists seller_type text not null default 'private';
alter table public.seller_settings drop constraint if exists seller_settings_seller_type_check;
alter table public.seller_settings
  add constraint seller_settings_seller_type_check check (seller_type in ('private', 'professional'));
alter table public.seller_settings add column if not exists business_name text;
alter table public.seller_settings add column if not exists business_id text;  -- SIRET in France

-- What a buyer may see about a seller: country, private/professional, and (for businesses) the
-- business name and registration number. Never the address.
create or replace function public.seller_public_info(p_seller uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'country', public.seller_ship_from_country(p_seller),
    'seller_type', coalesce(s.seller_type, 'private'),
    'business_name', case when s.seller_type = 'professional' then s.business_name end,
    'business_id', case when s.seller_type = 'professional' then s.business_id end
  )
  from (select 1) one
  left join public.seller_settings s on s.user_id = p_seller;
$$;
revoke all on function public.seller_public_info(uuid) from public;
grant execute on function public.seller_public_info(uuid) to anon, authenticated, service_role;

-- 5. Returns within 14 days (professional sellers in France).
alter table public.orders add column if not exists seller_type text;
alter table public.orders add column if not exists return_requested_at timestamptz;
alter table public.orders add column if not exists return_reason text;
-- Where the buyer sends the item back (the seller's ship-from address), shown to the buyer only.
alter table public.orders add column if not exists return_address jsonb;

-- 6. Checkout: same as v1_4_canada_shipping.sql, plus the France marketplace (EUR, France only).
create or replace function public.reserve_marketplace_cart_with_buyer_fee(
  p_listing_ids uuid[],
  p_buyer_id uuid,
  p_shipping_address jsonb,
  p_buyer_fee_fixed_cents integer default 70,
  p_buyer_fee_bps integer default 500
)
returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ids uuid[];
  v_linked uuid[];
  v_all uuid[];
  v_count integer;
  v_listing public.marketplace_listings%rowtype;
  v_seller uuid;
  v_order public.orders%rowtype;
  v_old_order_id uuid;
  v_subtotal integer := 0;
  v_discount_bps integer := 0;
  v_discount integer := 0;
  v_items_total integer;
  v_shipping integer;
  v_fee integer;
  v_kind text;
  v_size text;
  v_size_rank integer := 0;
  v_rank integer;
  v_pieces integer := 0;
  v_piece_count integer;
  v_snapshot jsonb;
  v_snapshots jsonb := '[]'::jsonb;
  v_images text[] := '{}';
  v_settings public.seller_bundle_discounts%rowtype;
  v_title text;
  v_currency text;
  v_buyer_country text;
  v_seller_country text;
begin
  if p_buyer_fee_fixed_cents < 0 or p_buyer_fee_fixed_cents > 1000
     or p_buyer_fee_bps < 0 or p_buyer_fee_bps > 2000 then
    raise exception 'Invalid Buyer Protection fee configuration';
  end if;

  select coalesce(array_agg(distinct x), '{}') into v_ids
  from unnest(p_listing_ids) as x where x is not null;
  v_count := coalesce(array_length(v_ids, 1), 0);
  if v_count = 0 then
    raise exception 'Choose at least one item.';
  end if;
  if v_count > 20 then
    raise exception 'A bundle can have up to 20 items.';
  end if;

  -- A piece and the outfit it belongs to cannot be bought together.
  if exists (
    select 1 from public.marketplace_outfit_pieces p
    where p.outfit_listing_id = any(v_ids) and p.piece_listing_id = any(v_ids)
  ) then
    raise exception 'This bundle has a piece that is already included in an outfit you chose.';
  end if;

  -- Listings to hold back so nobody else can buy an overlapping piece meanwhile.
  select coalesce(array_agg(distinct linked_id), '{}') into v_linked
  from (
    select p.piece_listing_id as linked_id
    from public.marketplace_outfit_pieces p
    where p.outfit_listing_id = any(v_ids) and p.piece_listing_id is not null
    union
    select p.outfit_listing_id
    from public.marketplace_outfit_pieces p
    join public.marketplace_listings o on o.id = p.outfit_listing_id
    where p.piece_listing_id = any(v_ids) and o.status in ('active','reserved')
  ) linked
  where not (linked_id = any(v_ids));

  v_all := v_ids || v_linked;
  perform public.release_expired_reservations(v_all);

  -- Lock every listing involved, always in the same order.
  perform 1 from public.marketplace_listings where id = any(v_all) order by id for update;

  -- If this buyer already has an open checkout for exactly these items, reuse it.
  select o.* into v_order
  from public.orders o
  where o.buyer_id = p_buyer_id
    and o.status = 'pending_payment'
    and o.reserved_expires_at > now()
    and exists (select 1 from public.order_items oi where oi.order_id = o.id)
    and (select array_agg(oi.listing_id order by oi.listing_id) from public.order_items oi
         where oi.order_id = o.id and oi.role = 'purchased')
        = (select array_agg(x order by x) from unnest(v_ids) x)
  order by o.created_at desc
  limit 1;
  if found then
    return v_order;
  end if;

  -- Any other open checkout of this buyer that holds these items is replaced.
  for v_old_order_id in
    select distinct o.id
    from public.orders o
    left join public.order_items oi on oi.order_id = o.id
    where o.buyer_id = p_buyer_id
      and o.status = 'pending_payment'
      and (o.listing_id = any(v_all) or oi.listing_id = any(v_all))
  loop
    perform public.release_order_reservation(v_old_order_id, 'checkout_replaced');
  end loop;

  -- Items stay visible while someone checks out. The hold lives on their order, so anyone
  -- else is told to wait (this also covers an outfit and its separately listed pieces).
  if exists (
    select 1
    from public.orders o
    left join public.order_items oi on oi.order_id = o.id
    where o.buyer_id is distinct from p_buyer_id
      and o.status = 'pending_payment'
      and o.reserved_expires_at > now()
      and (o.listing_id = any(v_all) or oi.listing_id = any(v_all))
  ) then
    raise exception 'Someone is checking out this item right now. Please try again in a few minutes.';
  end if;

  -- Items hidden by an older checkout (before holds moved onto orders) go back on sale.
  update public.marketplace_listings
  set status = 'active'
  where id = any(v_all) and status = 'reserved';

  for v_listing in
    select * from public.marketplace_listings where id = any(v_ids) order by created_at
  loop
    if v_listing.status <> 'active' then
      raise exception '"%" is no longer available.', v_listing.title;
    end if;
    if v_listing.seller_id = p_buyer_id then
      raise exception 'You cannot purchase your own listing.';
    end if;
    if v_seller is null then
      v_seller := v_listing.seller_id;
    elsif v_seller is distinct from v_listing.seller_id then
      raise exception 'A bundle can only include items from one seller.';
    end if;

    v_subtotal := v_subtotal + v_listing.price_cents;
    v_rank := case v_listing.package_size when 'small' then 1 when 'medium' then 2 else 3 end;
    v_size_rank := greatest(v_size_rank, v_rank);

    if v_listing.listing_kind = 'outfit' then
      select count(*) into v_piece_count from public.marketplace_outfit_pieces where outfit_listing_id = v_listing.id;
      v_pieces := v_pieces + greatest(v_piece_count, 1);
    else
      v_pieces := v_pieces + 1;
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
      'price_cents', v_listing.price_cents,
      'package_size', v_listing.package_size,
      'currency', v_listing.currency,
      'pieces', coalesce((
        select jsonb_agg(jsonb_build_object('title', p.title, 'category', p.category, 'size', p.size, 'image_url', p.image_url) order by p.position)
        from public.marketplace_outfit_pieces p where p.outfit_listing_id = v_listing.id
      ), '[]'::jsonb)
    );
    v_snapshots := v_snapshots || jsonb_build_array(v_snapshot);
    if coalesce(array_length(v_listing.image_urls, 1), 0) > 0 then
      v_images := v_images || v_listing.image_urls[1];
    end if;
  end loop;

  if (select count(*) from public.marketplace_listings
      where id = any(v_linked) and status not in ('active','archived','draft')) > 0 then
    raise exception 'Part of this outfit is being bought by someone else right now. Please try again later.';
  end if;

  if not exists (
    select 1 from public.seller_accounts sa
    where sa.user_id = v_seller and sa.details_submitted and sa.charges_enabled and sa.payouts_enabled
  ) then
    raise exception 'Seller payouts are not ready';
  end if;

  -- Package for the whole order: the biggest item decides, and more pieces need a bigger box.
  if v_count > 1 then
    if v_pieces >= 5 then
      v_size_rank := 3;
    elsif v_pieces >= 3 then
      v_size_rank := greatest(v_size_rank, 2);
    end if;
  end if;
  v_size := case v_size_rank when 1 then 'small' when 2 then 'medium' else 'large' end;

  -- Two marketplaces: Canada + US (prices in USD) and France (prices in EUR).
  -- A buyer can only buy from a seller in their own marketplace.
  v_seller_country := public.seller_ship_from_country(v_seller);
  v_buyer_country := upper(coalesce(p_shipping_address ->> 'country', 'US'));
  if public.market_region(v_buyer_country) <> public.market_region(v_seller_country) then
    if v_seller_country = 'FR' then
      raise exception 'This seller ships within France only.';
    else
      raise exception 'This seller ships within Canada and the United States only.';
    end if;
  end if;
  v_currency := public.market_currency(v_seller_country);
  if exists (select 1 from public.marketplace_listings where id = any(v_ids) and lower(currency) <> v_currency) then
    raise exception 'This seller moved to another country, so this item is not for sale right now.';
  end if;

  -- Route-aware price: within the US, within Canada, between the two, or within France (EUR).
  v_shipping := public.shipping_price_cents(v_size, v_seller_country, v_buyer_country);
  if v_shipping is null then
    raise exception 'Shipping rates are not set up.';
  end if;

  -- Seller's bundle discount applies when the buyer picks 2 or more listings.
  if v_count >= 2 then
    select * into v_settings from public.seller_bundle_discounts where seller_id = v_seller;
    if found and v_settings.enabled then
      v_discount_bps := case
        when v_count >= 5 then v_settings.five_items_bps
        when v_count >= 3 then v_settings.three_items_bps
        else v_settings.two_items_bps
      end;
    end if;
  end if;
  v_discount := round(v_subtotal * v_discount_bps / 10000.0);
  v_items_total := v_subtotal - v_discount;
  if v_items_total < 100 then
    raise exception 'The order total is too low.';
  end if;
  -- Buyer Protection: a fixed amount plus a percentage of the items (not shipping).
  -- The buyer pays it on top; the seller keeps the full item price.
  v_fee := p_buyer_fee_fixed_cents + round(v_items_total * p_buyer_fee_bps / 10000.0);

  if v_count = 1 then
    v_kind := case when (v_snapshots -> 0 ->> 'listing_kind') = 'outfit' then 'outfit' else 'single' end;
    v_snapshot := (v_snapshots -> 0) || jsonb_build_object('shipping_price_cents', v_shipping);
  else
    v_kind := 'bundle';
    v_title := format('Bundle of %s items', v_count);
    v_snapshot := jsonb_build_object(
      'title', v_title,
      'listing_kind', 'bundle',
      'image_urls', to_jsonb(v_images),
      'price_cents', v_subtotal,
      'discount_bps', v_discount_bps,
      'shipping_price_cents', v_shipping,
      'package_size', v_size,
      'currency', v_currency,
      'items', v_snapshots
    );
  end if;

  insert into public.orders (
    listing_id, buyer_id, seller_id, status, currency, order_kind, package_size,
    item_amount_cents, discount_amount_cents, shipping_amount_cents, tax_amount_cents,
    platform_fee_cents, buyer_protection_cents, platform_shipping_cents, seller_net_cents, total_amount_cents,
    shipping_address, listing_snapshot, reserved_expires_at
  ) values (
    case when v_count = 1 then v_ids[1] else null end, p_buyer_id, v_seller, 'pending_payment', v_currency, v_kind, v_size,
    v_items_total, v_discount, v_shipping, 0,
    v_fee, v_fee, v_shipping, v_items_total, v_items_total + v_shipping + v_fee,
    p_shipping_address, v_snapshot, now() + interval '30 minutes'
  ) returning * into v_order;

  insert into public.order_items(order_id, listing_id, role, price_cents, listing_snapshot)
  select v_order.id, (s ->> 'id')::uuid, 'purchased', (s ->> 'price_cents')::integer, s
  from jsonb_array_elements(v_snapshots) s;

  insert into public.order_items(order_id, listing_id, role)
  select v_order.id, l.id, 'linked'
  from public.marketplace_listings l
  where l.id = any(v_linked) and l.status = 'active';

  -- Keep the items 'active' (visible); only note when the hold ends.
  update public.marketplace_listings
  set reserved_until = v_order.reserved_expires_at
  where status = 'active'
    and id in (select oi.listing_id from public.order_items oi where oi.order_id = v_order.id);

  insert into public.order_events(order_id, event_type, actor_id, metadata)
  values (v_order.id, 'checkout_started', p_buyer_id,
          jsonb_build_object('listing_ids', to_jsonb(v_ids), 'kind', v_kind, 'discount_bps', v_discount_bps,
                             'buyer_protection_cents', v_fee));

  return v_order;
end;
$$;

revoke all on function public.reserve_marketplace_cart_with_buyer_fee(uuid[], uuid, jsonb, integer, integer) from public, anon, authenticated;
grant execute on function public.reserve_marketplace_cart_with_buyer_fee(uuid[], uuid, jsonb, integer, integer) to service_role;

-- 7. Listings: the price currency follows the seller's country.
create or replace function public.marketplace_listing_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rate integer;
begin
  if tg_op = 'UPDATE' then
    if new.listing_kind is distinct from old.listing_kind or new.outfit_id is distinct from old.outfit_id then
      raise exception 'A listing cannot be changed between an item and an outfit.';
    end if;
  end if;

  if tg_op = 'INSERT' and new.listing_kind = 'outfit'
     and coalesce(current_setting('modtok.creating_outfit', true), '') <> 'on' then
    raise exception 'Outfits must be listed with the Sell an Outfit flow.';
  end if;

  if tg_op = 'INSERT' and new.listing_kind = 'item' and new.closet_item_id is not null
     and coalesce(current_setting('modtok.creating_outfit', true), '') <> 'on'
     and exists (
       select 1
       from public.marketplace_outfit_pieces p
       join public.marketplace_listings o on o.id = p.outfit_listing_id
       where p.closet_item_id = new.closet_item_id
         and p.piece_listing_id is null
         and o.status in ('draft','active','reserved')
     ) then
    raise exception 'This piece is part of an outfit listing that is sold only as a whole.';
  end if;

  -- The price shown on the listing is for buyers in the seller's own country.
  v_rate := public.shipping_price_cents(new.package_size, public.seller_ship_from_country(new.seller_id), public.seller_ship_from_country(new.seller_id));
  if v_rate is null then
    raise exception 'Choose a package size: small, medium, or large.';
  end if;
  new.shipping_price_cents := v_rate;
  -- Prices are in the seller's money: euros in France, US dollars in Canada and the US.
  new.currency := public.market_currency(public.seller_ship_from_country(new.seller_id));
  return new;
end;
$$;

drop trigger if exists marketplace_listing_guard on public.marketplace_listings;
create trigger marketplace_listing_guard
before insert or update on public.marketplace_listings
for each row execute function public.marketplace_listing_guard();

-- The seller type is saved on each new order, so the return right stays what it was at purchase.
create or replace function public.orders_set_seller_type()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.seller_type is null then
    select coalesce(s.seller_type, 'private') into new.seller_type
    from (select 1) one left join public.seller_settings s on s.user_id = new.seller_id;
  end if;
  return new;
end;
$$;
drop trigger if exists orders_set_seller_type on public.orders;
create trigger orders_set_seller_type
before insert on public.orders
for each row execute function public.orders_set_seller_type();

-- 8. Existing listings get their currency (all USD today) and the right shipping price.
update public.marketplace_listings
set package_size = package_size
where status in ('draft','active');

-- 9. Alerts in the person's language. The app saves the phone's language ('en', 'fr', 'it' or 'es').
-- Same functions as v1_17_alert_languages.sql: change both files together.
alter table public.profiles add column if not exists app_language text;

-- The alert text in the person's language; English when ModTok doesn't know it.
create or replace function public.alert_text(p_user uuid, en text, fr text, it text, es text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case (select left(lower(app_language), 2) from public.profiles where id = p_user)
    when 'fr' then fr when 'it' then it when 'es' then es else en end;
$$;
revoke all on function public.alert_text(uuid, text, text, text, text) from public, anon, authenticated;

-- A new alert type for return requests.
do $$
declare c record;
begin
  for c in
    select con.conname from pg_constraint con
      join pg_class rel on rel.oid = con.conrelid
      join pg_namespace n on n.oid = rel.relnamespace
     where n.nspname = 'public' and rel.relname = 'notifications' and con.contype = 'c'
       and pg_get_constraintdef(con.oid) ilike '%type%'
  loop
    execute format('alter table public.notifications drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.notifications add constraint notifications_type_check
  check (type in ('follow','like','comment','sale','shipped','delivered','live','report','return','closet'));

create or replace function public.notify_on_follow()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  who text := public.notification_name(new.follower_id);
begin
  perform public.add_notification(
    new.following_id, new.follower_id, 'follow',
    public.alert_text(new.following_id, 'New follower', 'Nouvel abonné', 'Nuovo follower', 'Nuevo seguidor'),
    who || public.alert_text(new.following_id,
      ' started following you.', ' s''est abonné(e) à vous.', ' ha iniziato a seguirti.', ' empezó a seguirte.'),
    null, null, jsonb_build_object('screen', 'UserProfile', 'userId', new.follower_id)
  );
  return null;
end;
$$;

create or replace function public.notify_on_like()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  owner uuid;
  who text := public.notification_name(new.user_id);
begin
  select user_id into owner from public.feed_posts where id = new.post_id;
  perform public.add_notification(
    owner, new.user_id, 'like',
    public.alert_text(owner, 'New like', 'Nouveau j''aime', 'Nuovo Mi piace', 'Nuevo Me gusta'),
    public.alert_text(owner,
      who || ' liked your post.', who || ' a aimé votre publication.',
      'A ' || who || ' piace il tuo post.', 'A ' || who || ' le gusta tu publicación.'),
    new.post_id, null, jsonb_build_object('screen', 'PostDetail', 'postId', new.post_id)
  );
  return null;
end;
$$;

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
    public.notification_name(new.user_id)
      || public.alert_text(owner, ' commented', ' a commenté', ' ha commentato', ' comentó'),
    left(new.body, 200),
    new.post_id, null, jsonb_build_object('screen', 'Comments', 'postId', new.post_id)
  );
  return null;
end;
$$;

create or replace function public.notify_on_order_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  title text := nullif(new.listing_snapshot->>'title', '');
  person uuid := case when new.status = 'paid' then new.seller_id else new.buyer_id end;
  item text := coalesce(title, public.alert_text(person, 'your item', 'votre article', 'il tuo articolo', 'tu artículo'));
begin
  if new.status is not distinct from old.status then
    return null;
  end if;
  if new.status = 'paid' then
    perform public.add_notification(
      person, null, 'sale',
      public.alert_text(person, 'You made a sale! 🎉', 'Vous avez fait une vente ! 🎉', 'Hai fatto una vendita! 🎉', '¡Hiciste una venta! 🎉'),
      public.alert_text(person,
        'Someone bought ' || item || '. Ship it within 2 days.',
        'Quelqu''un a acheté ' || item || '. Expédiez-le sous 2 jours.',
        'Hai venduto: ' || item || '. Spedisci entro 2 giorni.',
        'Vendiste: ' || item || '. Envíalo en un plazo de 2 días.'),
      null, new.id, jsonb_build_object('screen', 'Orders')
    );
  elsif new.status = 'shipped' then
    perform public.add_notification(
      person, null, 'shipped',
      public.alert_text(person, 'Your order shipped', 'Votre commande est expédiée', 'Il tuo ordine è stato spedito', 'Tu pedido fue enviado'),
      item || public.alert_text(person, ' is on its way.', ' est en route.', ' è in viaggio.', ' está en camino.'),
      null, new.id, jsonb_build_object('screen', 'Orders')
    );
  elsif new.status = 'delivered' then
    perform public.add_notification(
      person, null, 'delivered',
      public.alert_text(person, 'Your order was delivered', 'Votre commande est livrée', 'Il tuo ordine è stato consegnato', 'Tu pedido fue entregado'),
      public.alert_text(person,
        item || ' has arrived. Enjoy!', item || ' est arrivé. Profitez-en !',
        'Consegna completata: ' || item || '. Buon divertimento!', 'Entrega completada: ' || item || '. ¡Que lo disfrutes!'),
      null, new.id, jsonb_build_object('screen', 'Orders')
    );
  end if;
  return null;
end;
$$;

-- The seller hears about a return request right away.
create or replace function public.notify_on_return_request()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  item text := coalesce(nullif(new.listing_snapshot->>'title', ''),
    public.alert_text(new.seller_id, 'your item', 'votre article', 'il tuo articolo', 'tu artículo'));
begin
  if new.return_requested_at is null or old.return_requested_at is not null then
    return null;
  end if;
  perform public.add_notification(
    new.seller_id, new.buyer_id, 'return',
    public.alert_text(new.seller_id, 'Return requested', 'Demande de retour', 'Reso richiesto', 'Devolución solicitada'),
    public.alert_text(new.seller_id,
      'The buyer is returning ' || item || ' (14-day right of withdrawal). Refund once the parcel is back.',
      'L''acheteur renvoie ' || item || ' (droit de rétractation de 14 jours). Remboursez à réception du colis.',
      'L''acquirente sta restituendo: ' || item || ' (diritto di recesso di 14 giorni). Rimborsa quando ricevi il pacco.',
      'El comprador devuelve: ' || item || ' (derecho de desistimiento de 14 días). Reembolsa cuando recibas el paquete.'),
    null, new.id, jsonb_build_object('screen', 'Orders')
  );
  return null;
end;
$$;
drop trigger if exists orders_notify_return on public.orders;
create trigger orders_notify_return
  after update of return_requested_at on public.orders
  for each row execute function public.notify_on_return_request();
