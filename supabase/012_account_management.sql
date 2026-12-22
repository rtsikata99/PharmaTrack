-- PharmaTrack: controlled account management support.
-- Run this in Supabase -> SQL Editor -> New Query -> Run.
-- It is safe to run more than once.
-- It does not drop tables or remove existing records.

-- 1) Account status and email on profiles.
alter table public.profiles
  add column if not exists is_active boolean not null default true;

alter table public.profiles
  add column if not exists email text;

alter table public.profiles
  add column if not exists username text;

create unique index if not exists idx_profiles_username_lower
  on public.profiles (lower(username))
  where username is not null;

create index if not exists idx_profiles_is_active
  on public.profiles(is_active);

-- 2) Role helpers now require an active profile.
create or replace function public.is_manager()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'manager'
      and is_active = true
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
    select 1
    from public.profiles
    where id = auth.uid()
      and role in ('manager', 'staff')
      and is_active = true
  );
$$;

-- 3) Prevent non-managers from changing protected profile fields.
create or replace function public.protect_profile_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Service-role/admin operations may have no auth.uid(). They are used by
  -- controlled server-side account management.
  if auth.uid() is not null and not public.is_manager() then
    if tg_op = 'INSERT' then
      if new.role is distinct from 'staff' then
        raise exception 'Only a manager can assign this role.';
      end if;
      if new.is_active is distinct from true then
        raise exception 'Only a manager can change account status.';
      end if;
    elsif tg_op = 'UPDATE' then
      if new.role is distinct from old.role then
        raise exception 'You cannot change your own role.';
      end if;
      if new.is_active is distinct from old.is_active then
        raise exception 'You cannot change account status.';
      end if;
      if new.email is distinct from old.email then
        raise exception 'You cannot change this account email.';
      end if;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists protect_profile_role on public.profiles;
drop trigger if exists protect_profile_fields on public.profiles;

create trigger protect_profile_fields
before insert or update on public.profiles
for each row execute function public.protect_profile_fields();

-- 4) Let managers record account-management audit events.
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'audit_logs'
      and policyname = 'audit_logs insert manager'
  ) then
    create policy "audit_logs insert manager"
      on public.audit_logs for insert
      to authenticated
      with check (public.is_manager());
  end if;
end $$;

-- 5) Include email and active status in the staff directory helper.
drop function if exists public.get_staff_directory();
create or replace function public.get_staff_directory()
returns table(id uuid, full_name text, role text, username text, email text, is_active boolean)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.full_name, p.role, p.username, p.email, p.is_active
  from public.profiles p
  where public.is_staff()
  order by p.full_name;
$$;
