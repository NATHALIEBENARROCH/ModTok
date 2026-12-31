-- ============================================================
-- ModTok: delete a person's photo files when they delete their account
-- Used only by the delete-account function. Running this file deletes nothing.
-- Run once in Supabase > SQL Editor. Safe to run again.
-- ============================================================

-- The photo files of ONE account that was just deleted, minus the ones other people still need:
-- a piece someone bought (its photo is in their closet and their order), a piece a stylist added
-- to a client's closet, a daily game picture. If in doubt, a file is kept.
create or replace function public.account_files_to_delete(p_user_id uuid)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_folder text := p_user_id::text || '/';
  v_table record;
  v_found text;
  v_used text := '';
  v_files text[];
begin
  if p_user_id is null then
    raise exception 'No account given';
  end if;
  -- Never touch the files of an account that still exists.
  if exists (select 1 from auth.users where id = p_user_id) then
    raise exception 'This account still exists';
  end if;

  -- The person's own rows are gone by now, so any row that still names one of the files belongs to
  -- someone else, or is an order record. Every table is checked, so new features are covered too.
  for v_table in
    select c.relname from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relispartition
  loop
    execute pg_catalog.format(
      'select string_agg(t::text, '' '') from public.%I t where strpos(t::text, $1) > 0 %s',
      v_table.relname,
      case v_table.relname
        -- Old listings stay without a seller. Nobody can see them, so they don't keep photos.
        when 'marketplace_listings' then 'and t.seller_id is not null'
        when 'marketplace_outfit_pieces' then
          'and exists (select 1 from public.marketplace_listings l where l.id = t.outfit_listing_id and l.seller_id is not null)'
        else ''
      end
    ) into v_found using v_folder;
    v_used := v_used || ' ' || coalesce(v_found, '');
  end loop;

  select coalesce(pg_catalog.array_agg(o.name order by o.name), '{}') into v_files
  from storage.objects o
  where o.bucket_id = 'clothing-photos'
    and pg_catalog.starts_with(o.name, v_folder)
    -- The app only makes simple file names. Anything else is left alone.
    and pg_catalog.substr(o.name, pg_catalog.length(v_folder) + 1) ~ '^[A-Za-z0-9._-]+$'
    and pg_catalog.strpos(v_used, o.name) = 0;
  return v_files;
end;
$$;
revoke all on function public.account_files_to_delete(uuid) from public, anon, authenticated;
grant execute on function public.account_files_to_delete(uuid) to service_role;

-- Supabase can refuse to delete an account that is marked as the owner of photo files. This takes
-- that mark off ONE account's files. The files themselves are not changed.
create or replace function public.release_account_files(p_user_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update storage.objects set owner = null, owner_id = null
  where p_user_id is not null and (owner = p_user_id or owner_id = p_user_id::text);
$$;
revoke all on function public.release_account_files(uuid) from public, anon, authenticated;
grant execute on function public.release_account_files(uuid) to service_role;

notify pgrst, 'reload schema';
