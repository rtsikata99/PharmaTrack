-- PharmaTrack: add profile picture support
-- Run this in Supabase -> SQL Editor -> New Query -> Run.
-- Then create the 'profile-images' storage bucket in Supabase Dashboard -> Storage.

-- 1) Add avatar_url column to profiles table
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS avatar_url TEXT;

-- 2) Storage RLS policies for profile-images bucket
-- Create these policies after creating the 'profile-images' bucket in the dashboard.
-- The bucket should be set to Public: false (private), with the policies below
-- controlling access.

-- Allow authenticated users to upload their own profile images
create policy "Users can upload their own profile image"
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'profile-images'
  and split_part(name, '/', 1) = auth.uid()::text
);

-- Allow public read access to profile images (needed to display avatars)
create policy "Anyone can view profile images"
on storage.objects for select
to public
using (bucket_id = 'profile-images');

-- Allow users to update their own profile images
create policy "Users can update their own profile image"
on storage.objects for update
to authenticated
using (
  bucket_id = 'profile-images'
  and split_part(name, '/', 1) = auth.uid()::text
);

-- Allow users to delete their own profile images
create policy "Users can delete their own profile image"
on storage.objects for delete
to authenticated
using (
  bucket_id = 'profile-images'
  and split_part(name, '/', 1) = auth.uid()::text
);
