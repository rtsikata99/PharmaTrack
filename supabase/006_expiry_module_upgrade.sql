-- PharmaTrack: Expiry Tracking module upgrade
-- Run this in Supabase -> SQL Editor -> New Query -> Run.
-- It is safe to run more than once.
-- Run supabase/005_expiry_tracking.sql first if you have not run it already.

-- 1) Track quarantine state on the existing batch record.
--    No duplicate batch table is created.
alter table public.product_batches
  add column if not exists stock_status text not null default 'available';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.product_batches'::regclass
      and conname = 'product_batches_stock_status_check'
  ) then
    alter table public.product_batches
      add constraint product_batches_stock_status_check
      check (stock_status in ('available', 'quarantined'));
  end if;
end $$;

-- 2) Let expiry actions be recorded in the existing stock movement history.
--    Old check rules on movement_type are removed, then one wider rule is added.
do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.stock_movements'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%movement_type%'
  loop
    execute format('alter table public.stock_movements drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.stock_movements
  add constraint stock_movements_movement_type_check
  check (movement_type in (
    'received', 'dispensed', 'damaged', 'expired',
    'return', 'transfer', 'quarantined', 'disposed'
  ));

-- 3) Database guard: expired or quarantined batches cannot be dispensed.
--    This protects the shared backend even if a future screen tries to issue them.
create or replace function public.block_expired_dispense()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  b record;
begin
  if new.movement_type = 'dispensed' then
    select batch_number, expiry_date, stock_status
      into b
    from public.product_batches
    where id = new.batch_id;

    if not found then
      raise exception 'Batch not found.';
    end if;

    if b.expiry_date < current_date then
      raise exception 'Cannot dispense batch %: it expired on %.', b.batch_number, b.expiry_date;
    end if;

    if b.stock_status = 'quarantined' then
      raise exception 'Cannot dispense batch %: it is quarantined.', b.batch_number;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_block_expired_dispense on public.stock_movements;
create trigger trg_block_expired_dispense
  before insert on public.stock_movements
  for each row execute function public.block_expired_dispense();

-- 4) In-app expiry alert log.
--    One row per batch per threshold, enforced by the unique rule.
--    This stops the same alert from being generated again and again.
create table if not exists public.expiry_alerts (
  id uuid default gen_random_uuid() primary key,
  batch_id uuid not null references public.product_batches(id) on delete cascade,
  threshold_days integer not null,
  alert_level text not null,
  expiry_date date not null,
  quantity integer not null default 0,
  created_at timestamptz not null default now(),
  unique (batch_id, threshold_days)
);

create index if not exists idx_expiry_alerts_batch_id
  on public.expiry_alerts(batch_id);
create index if not exists idx_expiry_alerts_created_at
  on public.expiry_alerts(created_at desc);

alter table public.expiry_alerts enable row level security;

do $$
declare
  p record;
begin
  for p in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'expiry_alerts'
  loop
    execute format('drop policy if exists %I on public.expiry_alerts', p.policyname);
  end loop;
end $$;

create policy "expiry_alerts read staff"
  on public.expiry_alerts for select
  to authenticated
  using (public.is_staff());

create policy "expiry_alerts insert staff"
  on public.expiry_alerts for insert
  to authenticated
  with check (public.is_staff());
