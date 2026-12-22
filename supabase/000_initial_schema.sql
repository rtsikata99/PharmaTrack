-- PharmaTrack: initial database schema
-- Run this in Supabase -> SQL Editor -> New Query -> Run.
-- Creates all core tables for the Pharmacy Supply Chain Management System.

-- 1) Enable extensions
create extension if not exists "pgcrypto";

-- 2) Profiles (staff & manager accounts, linked to Supabase Auth users)
create table if not exists public.profiles (
  id uuid references auth.users not null primary key,
  full_name text,
  role text check (role in ('manager', 'staff')) not null default 'staff',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- Idempotent: drop existing policies on all tables to avoid errors on re-run
do $$
declare p record;
begin
  for p in
    select policyname, tablename
    from pg_policies
    where schemaname = 'public'
      and tablename in ('profiles', 'products', 'product_batches', 'stock_movements', 'suppliers', 'notifications', 'audit_logs')
  loop
    execute format('drop policy if exists %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

create policy "profiles read own"
  on public.profiles for select
  to authenticated
  using (auth.uid() = id);

create policy "profiles insert own"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id);

create policy "profiles update own"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- 3) Drugs / product master records
create table if not exists public.products (
  id uuid default gen_random_uuid() primary key,
  sku text unique not null,
  generic_name text not null,
  brand_name text,
  strength text,
  dosage_form text,
  category text,
  manufacturer text,
  unit_of_measure text default 'unit',
  reorder_level integer default 10 not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4) Batches (expiry dates belong here, not on products)
create table if not exists public.product_batches (
  id uuid default gen_random_uuid() primary key,
  product_id uuid not null references public.products(id) on delete cascade,
  batch_number text not null,
  manufacturing_date date,
  expiry_date date not null,
  supplier text,
  quantity_on_hand integer default 0 not null,
  unit_cost numeric(12, 2) default 0,
  selling_price numeric(12, 2) default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5) Stock movements (append-only audit trail)
create table if not exists public.stock_movements (
  id uuid default gen_random_uuid() primary key,
  batch_id uuid not null references public.product_batches(id) on delete cascade,
  movement_type text not null check (movement_type in ('received', 'dispensed', 'damaged', 'expired', 'return', 'transfer')),
  quantity integer not null,
  reference_number text,
  notes text,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

create index if not exists idx_stock_movements_batch_id on public.stock_movements(batch_id);
create index if not exists idx_stock_movements_created_at on public.stock_movements(created_at desc);
create index if not exists idx_product_batches_product_id on public.product_batches(product_id);
create index if not exists idx_product_batches_expiry_date on public.product_batches(expiry_date);

-- 6) Suppliers
create table if not exists public.suppliers (
  id uuid default gen_random_uuid() primary key,
  name text not null,
  contact_person text,
  phone text,
  email text,
  address text,
  products_supplied text[],
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 7) Notifications (expiry & low-stock alerts)
create table if not exists public.notifications (
  id uuid default gen_random_uuid() primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  body text not null,
  type text not null check (type in ('expiry', 'low_stock', 'stock_out', 'system')),
  related_id uuid,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_user_id on public.notifications(user_id);
create index if not exists idx_notifications_read on public.notifications(read);
create index if not exists idx_notifications_created_at on public.notifications(created_at desc);

-- 8) Audit logs (manager activity history)
create table if not exists public.audit_logs (
  id uuid default gen_random_uuid() primary key,
  actor_id uuid not null references public.profiles(id),
  action text not null,
  table_name text not null,
  record_id uuid,
  old_values jsonb,
  new_values jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_actor_id on public.audit_logs(actor_id);
create index if not exists idx_audit_logs_created_at on public.audit_logs(created_at desc);

-- 9) RLS for core tables (baseline; 002/003 migrations refine these)
alter table public.products enable row level security;
alter table public.product_batches enable row level security;
alter table public.stock_movements enable row level security;
alter table public.suppliers enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;

-- Baseline read policies (refined by 002_manager_only_write.sql)
create policy "products read staff"
  on public.products for select
  to authenticated
  using (true);

create policy "product_batches read staff"
  on public.product_batches for select
  to authenticated
  using (true);

create policy "stock_movements read staff"
  on public.stock_movements for select
  to authenticated
  using (true);

create policy "suppliers read staff"
  on public.suppliers for select
  to authenticated
  using (true);

create policy "notifications read own"
  on public.notifications for select
  to authenticated
  using (auth.uid() = user_id);

create policy "notifications insert own"
  on public.notifications for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "notifications update own"
  on public.notifications for update
  to authenticated
  using (auth.uid() = user_id);

create policy "audit_logs read staff"
  on public.audit_logs for select
  to authenticated
  using (true);
