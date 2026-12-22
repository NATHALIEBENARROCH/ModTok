-- ============================================================
-- ModTok: start the daily mystery email (8 AM Toronto/Montreal time)
-- Run ONLY when you are ready to email people. First: v1_14 is run, the mystery-email
-- function is deployed, modtokapp.com is verified in Resend, and the MYSTERY_EMAIL_ secrets
-- are saved. Safe to run again.
--
-- To stop the emails at any time:  select cron.unschedule('mystery-daily-email');
-- ============================================================
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Tries every half hour in the morning (summer and winter time). The function waits for
-- 8 AM and emails each person once a day at most.
select cron.schedule('mystery-daily-email', '0,30 12-16 * * *', $$
  select net.http_post(
    url := 'https://nfklspshcnthsoholtjc.supabase.co/functions/v1/mystery-email',
    body := '{"action":"send"}'::jsonb,
    headers := '{"Content-Type": "application/json"}'::jsonb
  );
$$);
