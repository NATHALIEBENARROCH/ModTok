-- ============================================================
-- ModTok: the currency a closet piece's price is in (USD, CAD, EUR...)
-- Run once in Supabase > SQL Editor. Safe to run again.
-- Pieces saved before this keep an empty currency.
-- ============================================================

alter table public.closet_items
  add column if not exists price_currency text;

alter table public.closet_items drop constraint if exists closet_items_price_currency_check;
alter table public.closet_items add constraint closet_items_price_currency_check
  check (price_currency ~ '^[A-Z]{3}$');
