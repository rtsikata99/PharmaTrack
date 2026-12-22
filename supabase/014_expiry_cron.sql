-- PharmaTrack: daily automated expiry check.
-- Run AFTER deploying the expiry-push-check Edge Function.
-- Replace <PROJECT_REF> and <SERVICE_ROLE_KEY> with your values.
-- Do not commit real keys.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Remove any existing schedule with the same name.
select cron.unschedule('pharmatrack-expiry-push-check')
where exists (
  select 1 from cron.job where jobname = 'pharmatrack-expiry-push-check'
);

select cron.schedule(
  'pharmatrack-expiry-push-check',
  '0 8 * * *', -- every day at 08:00 UTC
  $$
  select net.http_post(
    url := 'https://<PROJECT_REF>.supabase.co/functions/v1/expiry-push-check',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer <SERVICE_ROLE_KEY>'
    ),
    body := '{}'::jsonb
  );
  $$
);