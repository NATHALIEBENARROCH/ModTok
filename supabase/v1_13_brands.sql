-- ============================================================
-- ModTok: Brand accounts
-- A 4th account type next to For myself / Stylist / Influencer.
-- Brands upload their collection, list new pieces in several sizes with stock,
-- and shoppers can try them on and buy them. ModTok keeps a share of each brand
-- sale: free for the first 3 months after becoming a brand, then 10%
-- (BRAND_SALE_BPS / BRAND_FREE_DAYS on the marketplace-checkout function).
--
-- Run this whole file once in Supabase > SQL Editor. Safe to run again.
-- ============================================================

-- 1. 'brand' is a new account type.
alter table public.profiles drop constraint if exists profiles_account_type_check;
alter table public.profiles
  add constraint profiles_account_type_check
  check (account_type in ('member', 'stylist', 'influencer', 'brand'));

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
  if chosen in ('stylist', 'influencer', 'brand') then
    new.account_type := chosen;
  end if;
  return new;
end;
$$;

-- When the account became a brand: brands sell free for their first 3 months.
alter table public.profiles add column if not exists brand_since timestamptz;

create or replace function public.set_brand_since()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.account_type = 'brand' and new.brand_since is null then
    new.brand_since := now();
  end if;
  return new;
end;
$$;

-- Runs after the sign-up trigger above (triggers run in name order).
drop trigger if exists profiles_set_brand_since on public.profiles;
create trigger profiles_set_brand_since
  before insert or update of account_type on public.profiles
  for each row execute function public.set_brand_since();

-- 2. Brand listings: one listing per size, with how many are in stock.
--    size_group ties the sizes of the same piece together (one card in the shop).
--    source_item_id is the piece in the brand's collection it was listed from.
alter table public.marketplace_listings add column if not exists stock integer not null default 1;
alter table public.marketplace_listings drop constraint if exists marketplace_listings_stock_check;
alter table public.marketplace_listings
  add constraint marketplace_listings_stock_check check (stock between 1 and 999);
alter table public.marketplace_listings add column if not exists size_group uuid;
alter table public.marketplace_listings
  add column if not exists source_item_id uuid references public.closet_items(id) on delete set null;

create index if not exists marketplace_listings_size_group_idx
  on public.marketplace_listings(size_group) where size_group is not null;

-- 3. Stock. A checkout always holds exactly one piece:
--    - When a listing with more than 1 in stock goes into someone's checkout, the rest
--      stay for sale as a new listing (same size_group and size).
--    - If that checkout is cancelled or expires, the held piece goes back into the
--      listing that is still for sale (stock + 1).
--    - Only brand accounts can have more than 1 in stock.
create or replace function public.marketplace_listing_stock()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_is_brand boolean;
  v_sibling uuid;
begin
  if tg_op = 'INSERT' then
    if coalesce(new.stock, 1) > 1 then
      select account_type = 'brand' into v_is_brand from public.profiles where id = new.seller_id;
      if not coalesce(v_is_brand, false) or new.listing_kind <> 'item' then
        new.stock := 1;
      end if;
    end if;
    return new;
  end if;

  -- Someone started checkout: hold one, keep the rest for sale.
  if old.status = 'active' and new.status = 'reserved' and old.stock > 1 then
    insert into public.marketplace_listings (
      seller_id, listing_kind, title, description, category, brand, size, condition,
      image_urls, currency, price_cents, package_size, status, stock, size_group, source_item_id
    ) values (
      old.seller_id, old.listing_kind, old.title, old.description, old.category, old.brand, old.size, old.condition,
      old.image_urls, old.currency, old.price_cents, old.package_size, 'active', old.stock - 1,
      coalesce(old.size_group, old.id), old.source_item_id
    );
    new.stock := 1;
    new.size_group := coalesce(old.size_group, old.id);
    return new;
  end if;

  -- A held piece came back: return it to the size that is still for sale.
  if old.status = 'reserved' and new.status = 'active' and new.size_group is not null then
    select id into v_sibling
    from public.marketplace_listings
    where size_group = new.size_group
      and coalesce(size, '') = coalesce(new.size, '')
      and seller_id = new.seller_id
      and status = 'active'
      and id <> new.id
    order by created_at
    limit 1;
    if v_sibling is not null then
      update public.marketplace_listings
      set stock = least(stock + new.stock, 999)
      where id = v_sibling;
      new.status := 'archived';
    end if;
    return new;
  end if;

  return new;
end;
$$;

drop trigger if exists marketplace_stock on public.marketplace_listings;
create trigger marketplace_stock
before insert or update on public.marketplace_listings
for each row execute function public.marketplace_listing_stock();

-- 4. What ModTok keeps from a brand sale (set by the checkout function).
alter table public.orders add column if not exists brand_fee_cents integer not null default 0;

-- 5. Shop pages: anyone can see who is a brand (already public on profiles).
grant select, insert, update on public.marketplace_listings to authenticated;
grant all on public.marketplace_listings to service_role;
grant all on public.orders to service_role;

-- Make the app see the new columns right away.
notify pgrst, 'reload schema';
