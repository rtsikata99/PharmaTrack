-- PharmaTrack: add missing Stage 4 fields
-- Run this in Supabase -> SQL Editor -> New Query -> Run.

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS category text,
  ADD COLUMN IF NOT EXISTS manufacturer text;

ALTER TABLE public.product_batches
  ADD COLUMN IF NOT EXISTS manufacturing_date date,
  ADD COLUMN IF NOT EXISTS supplier text;
