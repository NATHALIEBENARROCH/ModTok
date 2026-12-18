-- ModTok: email each "Report a problem" to the team (info@modtokapp.com).
-- Safe to run more than once. Run in Supabase > SQL Editor > New query > Run,
-- AFTER the report-problem-email function is deployed and RESEND_API_KEY is saved.
--
-- Before this, reports were saved and only sent an in-app alert to the info@ account,
-- never an email. Now each new report also calls the report-problem-email server function.
-- If the email fails, the report is still saved.

alter table public.problem_reports add column if not exists emailed_at timestamptz;
-- The email function reads the report and marks it emailed.
grant select, update on public.problem_reports to service_role;
notify pgrst, 'reload schema';

create or replace function public.email_problem_report()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  begin
    perform net.http_post(
      url := 'https://nfklspshcnthsoholtjc.supabase.co/functions/v1/report-problem-email',
      body := jsonb_build_object('report_id', new.id),
      headers := '{"Content-Type": "application/json"}'::jsonb
    );
  exception when others then
    null; -- Never lose a report because the email failed.
  end;
  return null;
end;
$$;

drop trigger if exists problem_reports_email on public.problem_reports;
create trigger problem_reports_email
  after insert on public.problem_reports
  for each row execute function public.email_problem_report();

-- Email the reports sent in the last 7 days that were never emailed (your test report too).
select net.http_post(
  url := 'https://nfklspshcnthsoholtjc.supabase.co/functions/v1/report-problem-email',
  body := jsonb_build_object('report_id', id),
  headers := '{"Content-Type": "application/json"}'::jsonb
) as request_id, created_at, left(message, 60) as report
from public.problem_reports
where emailed_at is null and created_at > now() - interval '7 days'
order by created_at;
