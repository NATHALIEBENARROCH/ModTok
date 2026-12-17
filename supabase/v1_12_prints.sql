-- ============================================================
-- ModTok: prints as a color choice ("Add print" in the Color section)
-- A print is a saved color with a small photo swatch (pattern_url).
-- Run once in Supabase > SQL Editor. Safe to run again.
-- ============================================================

alter table public.wardrobe_choices
  add column if not exists pattern_url text;

-- Let the app (signed-in people) and server functions use the table.
grant select, insert, update, delete on public.wardrobe_choices to authenticated;
grant all on public.wardrobe_choices to service_role;

-- Make the app see the new column right away.
notify pgrst, 'reload schema';
