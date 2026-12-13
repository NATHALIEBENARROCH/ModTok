-- ModTok: let sellers be in Canada (CA accounts, CAD payouts) as well as the US.
-- Run once in Supabase > SQL Editor. Safe to run again.
do $$
declare c record;
begin
  for c in
    select con.conname
      from pg_constraint con
      join pg_class rel on rel.oid = con.conrelid
      join pg_namespace n on n.oid = rel.relnamespace
     where n.nspname = 'public' and rel.relname = 'seller_accounts' and con.contype = 'c'
       and (pg_get_constraintdef(con.oid) ilike '%country%' or pg_get_constraintdef(con.oid) ilike '%currency%')
  loop
    execute format('alter table public.seller_accounts drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.seller_accounts
  add constraint seller_accounts_country_check check (upper(country) in ('US', 'CA'));
alter table public.seller_accounts
  add constraint seller_accounts_currency_check check (lower(default_currency) in ('usd', 'cad'));
