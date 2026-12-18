-- Deploy the backend that omits stock before applying this schema change.
ALTER TABLE public.books DROP COLUMN IF EXISTS stok;
