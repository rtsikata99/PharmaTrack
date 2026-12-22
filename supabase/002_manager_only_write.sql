-- PharmaTrack: only managers can change stock records.
-- Staff can read products, batches and stock movements, but cannot add, edit or delete.
-- Copy ALL of this text into Supabase -> SQL Editor -> Run.

-- 1) Turn on row level security (safe to run again).
alter table public.products enable row level security;
alter table public.product_batches enable row level security;
alter table public.stock_movements enable row level security;

-- 2) Remove old policies on these three tables so the new rules are the only ones.
do $$
declare p record;
begin
  for p in
    select policyname, tablename
    from pg_policies
    where schemaname = 'public'
      and tablename in ('products', 'product_batches', 'stock_movements')
  loop
    execute format('drop policy if exists %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

-- 3) Helper functions that read the logged-in user's role.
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

-- 4) PRODUCTS: all staff read; only managers add, edit or delete.
create policy "products read staff"
  on public.products for select
  to authenticated
  using (public.is_staff());

create policy "products insert manager"
  on public.products for insert
  to authenticated
  with check (public.is_manager());

create policy "products update manager"
  on public.products for update
  to authenticated
  using (public.is_manager())
  with check (public.is_manager());

create policy "products delete manager"
  on public.products for delete
  to authenticated
  using (public.is_manager());

-- 5) BATCHES: all staff read; only managers add or edit. No delete (keep history).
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

-- 6) STOCK MOVEMENTS: all staff read; only managers insert. No edit or delete (audit trail).
create policy "movements read staff"
  on public.stock_movements for select
  to authenticated
  using (public.is_staff());

create policy "movements insert manager"
  on public.stock_movements for insert
  to authenticated
  with check (public.is_manager());
