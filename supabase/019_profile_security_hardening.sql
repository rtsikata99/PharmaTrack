-- PharmaTrack: profile security hardening
-- Run this in Supabase -> SQL Editor -> New Query -> Run.
-- It is safe to run more than once.
--
-- Problems fixed:
--   1) The "profiles insert own" policy let any authenticated user create a
--      Staff profile for themselves and reach pharmacy data.
--   2) Profile policies on expiry tables and audit logs used "using (true)",
--      so a deactivated account could still read them.
--   3) A Staff user could change their own role or account status through a
--      direct API call if a policy was ever widened.
--
-- Staff accounts are still created by the existing manage-staff Edge Function.
-- That function checks the caller is an active manager and then writes with the
-- service role, which is not affected by these policies.

-- ============================================================
-- 1) No self-service profile creation
-- ============================================================

do $$
declare
  p record;
begin
  for p in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'profiles'
      and cmd = 'INSERT'
  loop
    execute format('drop policy if exists %I on public.profiles', p.policyname);
  end loop;
end $$;

-- Only an active manager may insert a profile directly. The Edge Function
-- uses the service role and does not need this policy.
create policy "profiles insert manager"
  on public.profiles for insert
  to authenticated
  with check (public.is_manager());

-- ============================================================
-- 2) Own-profile updates only, and only for active accounts
-- ============================================================

do $$
declare
  p record;
begin
  for p in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'profiles'
      and cmd = 'UPDATE'
  loop
    execute format('drop policy if exists %I on public.profiles', p.policyname);
  end loop;
end $$;

create policy "profiles update own"
  on public.profiles for update
  to authenticated
  using (public.is_manager() or (auth.uid() = id and public.is_staff()))
  with check (public.is_manager() or (auth.uid() = id and public.is_staff()));

-- Read stays as before: a user can read their own row so the app can detect a
-- deactivated account, and managers can read all rows.
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'profiles'
      and policyname = 'profiles read own'
  ) then
    create policy "profiles read own"
      on public.profiles for select
      to authenticated
      using (auth.uid() = id or public.is_manager());
  end if;
end $$;

-- ============================================================
-- 3) Server-side guard on protected profile fields
-- ============================================================

create or replace function public.protect_profile_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- No auth.uid() means a trusted server-side operation (service role), such
  -- as the manage-staff Edge Function.
  if auth.uid() is null then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if not public.is_manager() then
      raise exception 'Only a manager can create staff accounts.';
    end if;
    if new.role is distinct from 'staff' and new.role is distinct from 'manager' then
      raise exception 'Invalid role.';
    end if;
    return new;
  end if;

  -- UPDATE
  if not public.is_manager() then
    if new.role is distinct from old.role then
      raise exception 'You cannot change your own role.';
    end if;
    if new.is_active is distinct from old.is_active then
      raise exception 'You cannot change account status.';
    end if;
    if new.email is distinct from old.email then
      raise exception 'You cannot change this account email.';
    end if;
    if new.username is distinct from old.username then
      raise exception 'You cannot change your username.';
    end if;
    if new.id is distinct from old.id then
      raise exception 'You cannot change the account id.';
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

-- ============================================================
-- 4) Deactivated accounts lose read access to audit and expiry tables
-- ============================================================

do $$
declare
  p record;
begin
  for p in
    select policyname, tablename
    from pg_policies
    where schemaname = 'public'
      and tablename in ('audit_logs', 'expiry_alert_settings', 'expiry_action_log')
      and policyname in (
        'audit_logs read staff',
        'expiry_alert_settings read staff',
        'expiry_action_log read staff'
      )
  loop
    execute format('drop policy if exists %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

create policy "audit_logs read staff"
  on public.audit_logs for select
  to authenticated
  using (public.is_staff());

create policy "expiry_alert_settings read staff"
  on public.expiry_alert_settings for select
  to authenticated
  using (public.is_staff());

create policy "expiry_action_log read staff"
  on public.expiry_action_log for select
  to authenticated
  using (public.is_staff());

-- Managers keep their write policies from earlier migrations.
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'expiry_alert_settings'
      and policyname = 'expiry_alert_settings write manager'
  ) then
    create policy "expiry_alert_settings write manager"
      on public.expiry_alert_settings for all
      to authenticated
      using (public.is_manager())
      with check (public.is_manager());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'expiry_action_log'
      and policyname = 'expiry_action_log insert manager'
  ) then
    create policy "expiry_action_log insert manager"
      on public.expiry_action_log for insert
      to authenticated
      with check (public.is_manager());
  end if;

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
