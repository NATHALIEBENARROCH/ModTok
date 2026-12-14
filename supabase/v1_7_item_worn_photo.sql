-- ============================================================
-- ModTok: "Me wearing it" photo on each closet piece
-- Run once in Supabase > SQL Editor. Safe to run again.
-- ============================================================

alter table public.closet_items
  add column if not exists worn_image_url text;
