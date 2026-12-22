-- PharmaTrack: PWA push notifications and automated expiry alerts.
-- Safe to run more than once. Does not delete existing records.

-- 1) Store browser push subscriptions per user/device.
create table if not exists public.push_subscriptions (
  id uuid default gen_random_uuid() primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (endpoint)
);

create index if not exists idx_push_subscriptions_user_id
  on public.push_subscriptions(user_id);

alter table public.push_subscriptions enable row level security;

do $$
declare p record;
begin
  for p in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'push_subscriptions'
  loop
    execute format('drop policy if exists %I on public.push_subscriptions', p.policyname);
  end loop;
end $$;

create policy "push_subscriptions read own"
  on public.push_subscriptions for select
  to authenticated
  using (auth.uid() = user_id);

create policy "push_subscriptions insert own"
  on public.push_subscriptions for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "push_subscriptions update own"
  on public.push_subscriptions for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "push_subscriptions delete own"
  on public.push_subscriptions for delete
  to authenticated
  using (auth.uid() = user_id);

-- 2) Store per-user notification preferences.
create table if not exists public.notification_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  push_enabled boolean not null default false,
  expiry_enabled boolean not null default true,
  alert_90 boolean not null default true,
  alert_60 boolean not null default true,
  alert_30 boolean not null default true,
  alert_7 boolean not null default true,
  alert_expired boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.notification_preferences enable row level security;

do $$
declare p record;
begin
  for p in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'notification_preferences'
  loop
    execute format('drop policy if exists %I on public.notification_preferences', p.policyname);
  end loop;
end $$;

create policy "notification_preferences read own"
  on public.notification_preferences for select
  to authenticated
  using (auth.uid() = user_id);

create policy "notification_preferences insert own"
  on public.notification_preferences for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "notification_preferences update own"
  on public.notification_preferences for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 3) Log successful push deliveries to prevent duplicates.
create table if not exists public.push_notification_log (
  id uuid default gen_random_uuid() primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  batch_id uuid not null references public.product_batches(id) on delete cascade,
  threshold_days integer not null,
  sent_at timestamptz not null default now(),
  unique (user_id, batch_id, threshold_days)
);

create index if not exists idx_push_notification_log_user_id
  on public.push_notification_log(user_id);

alter table public.push_notification_log enable row level security;

-- Users can read their own delivery log. Writes are done by the service role.
do $$
declare p record;
begin
  for p in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'push_notification_log'
  loop
    execute format('drop policy if exists %I on public.push_notification_log', p.policyname);
  end loop;
end $$;

create policy "push_notification_log read own"
  on public.push_notification_log for select
  to authenticated
  using (auth.uid() = user_id);

-- 4) Add threshold tracking to in-app notifications.
alter table public.notifications
  add column if not exists threshold_days integer;

-- Prevent duplicate in-app alerts per user/batch/type/threshold.
create unique index if not exists idx_notifications_user_batch_threshold
  on public.notifications (user_id, related_id, type, coalesce(threshold_days, -1));