-- ============================================================
-- ModTok 1.2 (next version): paid styling
-- Stylists set a closet setup fee and a monthly plan (which includes a live
-- one-on-one session). Clients pay in the app through Stripe; the stylist is paid
-- to their Stripe payout account and ModTok keeps 10% (STYLING_PLATFORM_BPS).
--
-- Run once in Supabase > SQL Editor, AFTER v1_3_pro_portals.sql. Safe to run again.
-- ============================================================

-- 1. A stylist's prices.
create table if not exists public.stylist_services (
  pro_id uuid primary key references public.profiles(id) on delete cascade,
  setup_fee_cents integer check (setup_fee_cents is null or setup_fee_cents between 1000 and 1000000),
  monthly_cents integer check (monthly_cents is null or monthly_cents between 1000 and 1000000),
  monthly_includes text,
  updated_at timestamptz not null default now()
);

alter table public.stylist_services enable row level security;

drop policy if exists "Signed-in people see stylist prices" on public.stylist_services;
create policy "Signed-in people see stylist prices"
  on public.stylist_services for select to authenticated using (true);

drop policy if exists "Stylists set their prices" on public.stylist_services;
create policy "Stylists set their prices"
  on public.stylist_services for insert to authenticated
  with check (
    pro_id = auth.uid()
    and exists (select 1 from public.profiles where id = auth.uid() and account_type = 'stylist')
  );

drop policy if exists "Stylists update their prices" on public.stylist_services;
create policy "Stylists update their prices"
  on public.stylist_services for update to authenticated
  using (pro_id = auth.uid()) with check (pro_id = auth.uid());

grant select, insert, update on public.stylist_services to authenticated;

-- 2. One-time payments (closet setup fee). Written only by the server.
create table if not exists public.styling_payments (
  id uuid primary key default gen_random_uuid(),
  link_id uuid not null references public.pro_clients(id) on delete cascade,
  pro_id uuid not null references public.profiles(id) on delete cascade,
  client_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null default 'setup' check (kind in ('setup')),
  amount_cents integer not null,
  platform_fee_cents integer not null,
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed', 'canceled', 'refunded')),
  stripe_payment_intent_id text unique,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index if not exists styling_payments_link_idx on public.styling_payments (link_id, status);

-- 3. Monthly plans. Written only by the server.
create table if not exists public.styling_subscriptions (
  id uuid primary key default gen_random_uuid(),
  link_id uuid not null references public.pro_clients(id) on delete cascade,
  pro_id uuid not null references public.profiles(id) on delete cascade,
  client_id uuid not null references public.profiles(id) on delete cascade,
  amount_cents integer not null,
  status text not null default 'incomplete'
    check (status in ('incomplete', 'active', 'past_due', 'canceling', 'canceled')),
  stripe_subscription_id text unique,
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  canceled_at timestamptz
);
create index if not exists styling_subscriptions_link_idx on public.styling_subscriptions (link_id, status);

-- 4. Server-only Stripe ids: the product behind a stylist's monthly plan, and the
--    Stripe customer for each paying client.
create table if not exists public.stylist_stripe_products (
  pro_id uuid primary key references public.profiles(id) on delete cascade,
  stripe_product_id text not null
);
alter table public.stylist_stripe_products enable row level security;

create table if not exists public.stripe_customers (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  stripe_customer_id text not null unique,
  created_at timestamptz not null default now()
);

alter table public.styling_payments enable row level security;
alter table public.styling_subscriptions enable row level security;
alter table public.stripe_customers enable row level security;

drop policy if exists "Stylist and client see setup payments" on public.styling_payments;
create policy "Stylist and client see setup payments"
  on public.styling_payments for select to authenticated
  using (pro_id = auth.uid() or client_id = auth.uid());

drop policy if exists "Stylist and client see monthly plans" on public.styling_subscriptions;
create policy "Stylist and client see monthly plans"
  on public.styling_subscriptions for select to authenticated
  using (pro_id = auth.uid() or client_id = auth.uid());

grant select on public.styling_payments to authenticated;
grant select on public.styling_subscriptions to authenticated;
-- stripe_customers and stylist_stripe_products: no policies, so only the server (service role) can read it.
