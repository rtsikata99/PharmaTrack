-- PharmaTrack: expiry tracking module
-- Run this in Supabase -> SQL Editor -> New Query -> Run.
-- Adds expiry alert configuration and audit support for expiry actions.

-- 1) Expiry alert threshold settings (manager-configurable in future)
create table if not exists public.expiry_alert_settings (
  id uuid default gen_random_uuid() primary key,
  threshold_days integer not null default 30,
  threshold_label text not null default 'Critical (30 days)',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.expiry_alert_settings enable row level security;

-- Staff can read settings; only managers can write
create policy "expiry_alert_settings read staff"
  on public.expiry_alert_settings for select
  to authenticated
  using (true);

create policy "expiry_alert_settings write manager"
  on public.expiry_alert_settings for all
  to authenticated
  using (public.is_manager())
  with check (public.is_manager());

-- 2) Default alert thresholds (insert if not exists)
insert into public.expiry_alert_settings (threshold_days, threshold_label, is_active)
values
  (90, 'Upcoming (90 days)', true),
  (60, 'Warning (60 days)', true),
  (30, 'Critical (30 days)', true),
  (0, 'Expired (0 days)', true)
on conflict do nothing;

-- 3) Expiry actions audit log (tracks quarantine, disposal, return actions)
create table if not exists public.expiry_action_log (
  id uuid default gen_random_uuid() primary key,
  batch_id uuid not null references public.product_batches(id) on delete cascade,
  action_type text not null check (action_type in ('quarantined', 'disposed', 'returned_to_supplier', 'restored')),
  quantity_affected integer not null default 0,
  notes text,
  performed_by uuid not null references public.profiles(id),
  performed_at timestamptz not null default now()
);

alter table public.expiry_action_log enable row level security;

create policy "expiry_action_log read staff"
  on public.expiry_action_log for select
  to authenticated
  using (true);

create policy "expiry_action_log insert manager"
  on public.expiry_action_log for insert
  to authenticated
  with check (public.is_manager());

-- 4) Index for expiry date lookups (already exists in 000, but ensure)
create index if not exists idx_product_batches_expiry_date on public.product_batches(expiry_date);
create index if not exists idx_product_batches_quantity on public.product_batches(quantity_on_hand);
