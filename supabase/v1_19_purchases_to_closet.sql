-- ============================================================
-- ModTok: purchases go into the closet by themselves
-- Run once in Supabase > SQL Editor. Safe to run again.
--
-- 1. Bought in any shop: each person gets a private ModTok email address. Order emails sent to
--    it are read by the closet-email server function, which adds the pieces with their photos.
-- 2. Bought on ModTok: the pieces are added to the buyer's closet when the order is paid,
--    and removed again if the order is refunded or canceled.
-- ============================================================

-- Where a piece came from: 'email' or 'modtok'. Empty for pieces people add themselves.
alter table public.closet_items
  add column if not exists source text,
  add column if not exists source_key text;
create index if not exists closet_items_source_idx on public.closet_items(user_id, source, source_key);

-- One private address per person. Only the server function reads this table.
create table if not exists public.closet_inboxes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  token text not null unique check (token ~ '^[a-z2-9]{10}$'),
  active boolean not null default true,
  -- Gmail asks the new address to confirm before it forwards anything. The app shows these.
  gmail_code text,
  gmail_link text,
  gmail_at timestamptz,
  created_at timestamptz not null default now()
);

-- One row per email received. The email itself is never saved here.
create table if not exists public.closet_email_imports (
  id bigint generated always as identity primary key,
  email_id text not null unique,
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'reading'
    check (status in ('reading','added','duplicate','no_clothes','not_order','limit','failed')),
  shop text,
  order_key text,
  items_added integer not null default 0,
  used_ai boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists closet_email_imports_user_idx on public.closet_email_imports(user_id, created_at desc);
create index if not exists closet_email_imports_created_idx on public.closet_email_imports(created_at);
-- The confirmation, shipping and delivery emails of one order add its pieces only once.
create unique index if not exists closet_email_imports_order_idx
  on public.closet_email_imports(user_id, order_key) where order_key is not null;

alter table public.closet_inboxes enable row level security;
alter table public.closet_email_imports enable row level security;
revoke all on table public.closet_inboxes, public.closet_email_imports from anon, authenticated;
grant all on table public.closet_inboxes, public.closet_email_imports to service_role;
grant select, insert, update, delete on table public.closet_items to service_role;
grant select on table public.profiles to service_role;

-- A new alert type: "2 pieces added to your closet". Keeps every type already allowed.
do $$
declare c record;
begin
  for c in
    select con.conname from pg_constraint con
     where con.conrelid = 'public.notifications'::regclass and con.contype = 'c'
       and pg_get_constraintdef(con.oid) ilike '%type%follow%'
  loop
    execute format('alter table public.notifications drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.notifications add constraint notifications_type_check
  check (type in ('follow','like','comment','sale','shipped','delivered','live','report','return','closet'));

-- ── Bought on ModTok ─────────────────────────────────────────────────────────
create or replace function public.order_to_closet()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status is not distinct from old.status or new.buyer_id is null then
    return null;
  end if;
  -- Whatever goes wrong here must never stop a payment or a refund.
  begin
    if new.status = 'paid' then
      insert into public.closet_items
        (user_id, name, category, brand, size, price, price_currency, image_url, source, source_key, added_by)
      select new.buyer_id, piece.name, piece.category, piece.brand, piece.size, piece.price,
             case when piece.price is not null then upper(new.currency) end, piece.image_url,
             'modtok', new.id::text, new.buyer_id
      from public.order_items oi
      cross join lateral (
        -- A whole outfit: one closet piece for each of its pieces.
        select coalesce(nullif(p ->> 'title', ''), 'New piece') as name,
               coalesce(nullif(p ->> 'category', ''), 'Other') as category,
               null::text as brand, nullif(p ->> 'size', '') as size,
               null::numeric as price, nullif(p ->> 'image_url', '') as image_url
        from jsonb_array_elements(
          case when jsonb_typeof(oi.listing_snapshot -> 'pieces') = 'array'
               then oi.listing_snapshot -> 'pieces' else '[]'::jsonb end) p
        union all
        select coalesce(nullif(oi.listing_snapshot ->> 'title', ''), 'New piece'),
               coalesce(nullif(oi.listing_snapshot ->> 'category', ''), 'Other'),
               nullif(oi.listing_snapshot ->> 'brand', ''), nullif(oi.listing_snapshot ->> 'size', ''),
               round(oi.price_cents / 100.0, 2), oi.listing_snapshot -> 'image_urls' ->> 0
        where jsonb_array_length(
          case when jsonb_typeof(oi.listing_snapshot -> 'pieces') = 'array'
               then oi.listing_snapshot -> 'pieces' else '[]'::jsonb end) = 0
      ) piece
      where oi.order_id = new.id and oi.role = 'purchased'
        and not exists (
          select 1 from public.closet_items c
          where c.user_id = new.buyer_id and c.source = 'modtok' and c.source_key = new.id::text
        );
    elsif new.status in ('refunded', 'canceled') then
      delete from public.closet_items
      where user_id = new.buyer_id and source = 'modtok' and source_key = new.id::text
        and not coalesce(for_sale, false);
    end if;
  exception when others then
    raise warning 'order_to_closet: %', sqlerrm;
  end;
  return null;
end;
$$;
revoke all on function public.order_to_closet() from public, anon, authenticated;

drop trigger if exists orders_to_closet on public.orders;
create trigger orders_to_closet
  after update of status on public.orders
  for each row execute function public.order_to_closet();

notify pgrst, 'reload schema';
