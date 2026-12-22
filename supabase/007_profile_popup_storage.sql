-- PharmaTrack: profile pop-up storage and profile role protection.
-- Run this in Supabase -> SQL Editor -> New Query -> Run. Safe to run again.
-- Prerequisite: 002_manager_only_write.sql or 003_fix_receive_stock.sql
-- must already be applied, because this file uses public.is_manager().

-- 1) Profile picture column on profiles (same as 004; safe to repeat).
alter table public.profiles add column if not exists avatar_url text;

-- 2) Storage bucket for profile pictures.
-- The app displays pictures with public URLs, so the bucket must be public.
-- Uploads are still limited to each user's own folder by the policies below.
insert into storage.buckets (id, name, public)
values ('profile-images', 'profile-images', true)
on conflict (id) do update set public = true;

-- 3) Storage policies (drop first so this file can run again).
drop policy if exists "Users can upload their own profile image" on storage.objects;
drop policy if exists "Anyone can view profile images" on storage.objects;
drop policy if exists "Users can update their own profile image" on storage.objects;
drop policy if exists "Users can delete their own profile image" on storage.objects;

create policy "Users can upload their own profile image"
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'profile-images'
  and split_part(name, '/', 1) = auth.uid()::text
);

create policy "Anyone can view profile images"
on storage.objects for select
to public
using (bucket_id = 'profile-images');

create policy "Users can update their own profile image"
on storage.objects for update
to authenticated
using (
  bucket_id = 'profile-images'
  and split_part(name, '/', 1) = auth.uid()::text
)
with check (
  bucket_id = 'profile-images'
  and split_part(name, '/', 1) = auth.uid()::text
);

create policy "Users can delete their own profile image"
on storage.objects for delete
to authenticated
using (
  bucket_id = 'profile-images'
  and split_part(name, '/', 1) = auth.uid()::text
);

-- 4) Block role changes made by non-managers through the API.
--    The profile pop-up never sends a role field, and this trigger makes
--    sure a modified request cannot change it either.
create or replace function public.protect_profile_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if new.role is distinct from 'staff' and not public.is_manager() then
      raise exception 'Only a manager can assign this role';
    end if;
  elsif tg_op = 'UPDATE' then
    if new.role is distinct from old.role and not public.is_manager() then
      raise exception 'You cannot change your own role';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists protect_profile_role on public.profiles;
create trigger protect_profile_role
before insert or update on public.profiles
for each row execute function public.protect_profile_role();
