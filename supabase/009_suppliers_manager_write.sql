-- PharmaTrack: manager write access for suppliers.
-- Run this in Supabase -> SQL Editor -> New Query -> Run.
-- It is safe to run more than once.

alter table public.suppliers enable row level security;

do $$
declare p record;
begin
  for p in
    select policyname, tablename
    from pg_policies
    where schemaname = 'public'
      and tablename = 'suppliers'
      and policyname in ('suppliers insert manager', 'suppliers update manager', 'suppliers delete manager')
  loop
    execute format('drop policy if exists %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

create policy "suppliers insert manager"
  on public.suppliers for insert
  to authenticated
  with check (public.is_manager());

create policy "suppliers update manager"
  on public.suppliers for update
  to authenticated
  using (public.is_manager())
  with check (public.is_manager());

create policy "suppliers delete manager"
  on public.suppliers for delete
  to authenticated
  using (public.is_manager());
