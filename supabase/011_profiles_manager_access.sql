-- PharmaTrack: manager access to profiles for staff management.
-- Run this in Supabase -> SQL Editor -> New Query -> Run.
-- It is safe to run more than once.

do $$
declare p record;
begin
  for p in
    select policyname, tablename
    from pg_policies
    where schemaname = 'public'
      and tablename = 'profiles'
  loop
    execute format('drop policy if exists %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

-- Staff can read and update their own profile.
create policy "profiles read own"
  on public.profiles for select
  to authenticated
  using (auth.uid() = id or public.is_manager());

create policy "profiles update own"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id or public.is_manager())
  with check (auth.uid() = id or public.is_manager());

-- Staff can insert their own profile on signup.
create policy "profiles insert own"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id);

-- Managers can delete profiles (optional; usually disabled). Keep disabled by omitting delete policy.
