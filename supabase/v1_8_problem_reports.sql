-- ModTok: "Report a problem" (Settings > Help > Report a problem)
-- Safe to run more than once. Run in Supabase > SQL Editor > New query > Run.
--
-- 1. A problem_reports table: what the person wrote, an optional screenshot link,
--    the app version and phone model. People can only add and see their own reports.
-- 2. Each new report sends an alert (Activity + phone notification) to the ModTok
--    team account info@modtokapp.com. If that alert ever fails, the report is still saved.

-- ============================================================
-- 1. REPORTS TABLE
-- ============================================================
create table if not exists public.problem_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  message text not null check (char_length(btrim(message)) between 1 and 4000),
  screenshot_url text check (screenshot_url is null or char_length(screenshot_url) <= 1000),
  app_version text check (app_version is null or char_length(app_version) <= 40),
  device text check (device is null or char_length(device) <= 200),
  status text not null default 'new' check (status in ('new','seen','fixed')),
  created_at timestamptz not null default now()
);

create index if not exists problem_reports_created_idx on public.problem_reports(created_at desc);

alter table public.problem_reports enable row level security;

drop policy if exists "Users send own problem reports" on public.problem_reports;
create policy "Users send own problem reports"
  on public.problem_reports for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "Users see own problem reports" on public.problem_reports;
create policy "Users see own problem reports"
  on public.problem_reports for select to authenticated
  using (user_id = auth.uid());

revoke all on public.problem_reports from anon;
grant select, insert on public.problem_reports to authenticated;

-- ============================================================
-- 2. ALERT THE MODTOK TEAM
-- ============================================================

-- Allow the new alert type 'report' (keeps all existing types).
do $$
declare
  c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.notifications'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%type%follow%'
  loop
    execute format('alter table public.notifications drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.notifications
  add constraint notifications_type_check
  check (type in ('follow','like','comment','sale','shipped','delivered','live','report'));

create or replace function public.notify_on_problem_report()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  team_id uuid;
  reporter text;
begin
  begin
    select p.id into team_id
    from auth.users u join public.profiles p on p.id = u.id
    where lower(u.email) = 'info@modtokapp.com'
    limit 1;

    if team_id is not null then
      reporter := coalesce(public.notification_name(new.user_id), 'Someone');
      insert into public.notifications (user_id, actor_id, type, title, body, data)
      values (
        team_id,
        null,
        'report',
        'New problem report',
        left(reporter || ': ' || new.message, 240),
        jsonb_build_object('reportId', new.id)
      );
    end if;
  exception when others then
    -- Never lose a report because the alert failed.
    null;
  end;
  return null;
end;
$$;

drop trigger if exists problem_reports_notify on public.problem_reports;
create trigger problem_reports_notify
  after insert on public.problem_reports
  for each row execute function public.notify_on_problem_report();
