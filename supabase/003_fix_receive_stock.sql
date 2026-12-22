-- PharmaTrack: fix Receive Stock (stock_movements inserts).
-- Run this in Supabase -> SQL Editor -> New Query -> Run.
-- It is safe to run more than once.

-- 1) Helper: is the logged-in user a manager?
create or replace function public.is_manager()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'manager'
  );
$$;

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('manager', 'staff')
  );
$$;

-- 2) stock_movements.created_by: give it a default, or add the column if missing.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'stock_movements'
      and column_name = 'created_by'
  ) then
    execute 'alter table public.stock_movements alter column created_by set default auth.uid()';
    execute 'alter table public.stock_movements alter column created_by drop not null';
  else
    execute 'alter table public.stock_movements add column created_by uuid default auth.uid()';
  end if;
end $$;

-- 3) movement_type: allow the values the app uses ('received', 'dispensed').
--    First change an enum type to text, if needed.
do $$
declare
  col_type text;
begin
  select data_type into col_type
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'stock_movements'
    and column_name = 'movement_type';

  if col_type = 'USER-DEFINED' then
    execute 'alter table public.stock_movements alter column movement_type type text using movement_type::text';
  end if;
end $$;

-- Drop any old check rule that limits movement_type.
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
  check (movement_type in ('received', 'dispensed'));

-- 4) Row level security: staff read, managers write.
alter table public.product_batches enable row level security;
alter table public.stock_movements enable row level security;

do $$
declare p record;
begin
  for p in
    select policyname, tablename
    from pg_policies
    where schemaname = 'public'
      and tablename in ('product_batches', 'stock_movements')
  loop
    execute format('drop policy if exists %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

create policy "batches read staff"
  on public.product_batches for select
  to authenticated
  using (public.is_staff());

create policy "batches insert manager"
  on public.product_batches for insert
  to authenticated
  with check (public.is_manager());

create policy "batches update manager"
  on public.product_batches for update
  to authenticated
  using (public.is_manager())
  with check (public.is_manager());

create policy "movements read staff"
  on public.stock_movements for select
  to authenticated
  using (public.is_staff());

create policy "movements insert manager"
  on public.stock_movements for insert
  to authenticated
  with check (public.is_manager());
