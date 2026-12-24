-- =====================================================================
-- Arkan Real Estate Platform — Supabase Storage Bucket & Policies
-- File: supabase/003_storage.sql
-- Run third in Supabase SQL Editor
-- =====================================================================

-- Create property-images bucket (5 MB limit, image MIME types only)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'property-images',
  'property-images',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Public read access for displaying property images
create policy "property_images_storage_read"
  on storage.objects for select
  using (bucket_id = 'property-images');

-- Non-banned authenticated users upload only inside their own folder:
-- <user_id>/<property_id>/<filename> OR avatars/<user_id>/<filename>
create policy "property_images_storage_insert_own"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'property-images'
    and not public.is_banned()
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or (
        (storage.foldername(name))[1] = 'avatars'
        and (storage.foldername(name))[2] = auth.uid()::text
      )
    )
  );

-- Owners (own folder) or Admins can delete images
create policy "property_images_storage_delete_own_or_admin"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'property-images'
    and (
      public.is_admin()
      or (storage.foldername(name))[1] = auth.uid()::text
      or (
        (storage.foldername(name))[1] = 'avatars'
        and (storage.foldername(name))[2] = auth.uid()::text
      )
    )
  );
