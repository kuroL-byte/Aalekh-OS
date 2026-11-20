-- Add Segregation column to public.ceo_pipeline_projects for CEO Excel Matrix & HR Sheet
-- Safely backfills existing rows from status and reloads PostgREST schema cache

ALTER TABLE public.ceo_pipeline_projects
  ADD COLUMN IF NOT EXISTS segregation text;

UPDATE public.ceo_pipeline_projects
SET segregation = status
WHERE segregation IS NULL
  AND status IS NOT NULL
  AND trim(status) <> '';

NOTIFY pgrst, 'reload schema';
