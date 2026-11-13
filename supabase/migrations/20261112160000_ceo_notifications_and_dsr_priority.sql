-- =========================================================================
-- ARCHEMIST STUDIO OS v2 - REAL-TIME CEO NOTIFICATIONS & MULTI-PHOTO DSR
-- Idempotent migration for:
--   1. daily_site_reports.priority + photo_urls / site_photos array safety
--   2. ceo_notifications table + indexes + RLS + Realtime publication
--   3. projects update tracking columns + indexes + Realtime publication
-- =========================================================================

-- 1. Ensure priority & photo_urls columns on daily_site_reports
ALTER TABLE public.daily_site_reports
  ADD COLUMN IF NOT EXISTS priority TEXT DEFAULT 'Normal',
  ADD COLUMN IF NOT EXISTS photo_urls TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS site_photos TEXT[] DEFAULT ARRAY[]::TEXT[];

-- 2. Ensure ClickUp update-tracking columns on public.projects
ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS last_updated_at TIMESTAMPTZ DEFAULT now(),
  ADD COLUMN IF NOT EXISTS last_update_priority TEXT DEFAULT 'Normal',
  ADD COLUMN IF NOT EXISTS last_update_summary TEXT,
  ADD COLUMN IF NOT EXISTS has_unread_ceo_update BOOLEAN DEFAULT false;

-- 3. Ensure public.ceo_notifications exists
CREATE TABLE IF NOT EXISTS public.ceo_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE,
  sender_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  source_module TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'Normal',
  media_urls TEXT[] DEFAULT ARRAY[]::TEXT[],
  is_read BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Performance indexes for ClickUp sorting and notification feed
CREATE INDEX IF NOT EXISTS idx_ceo_notifications_unread_created
  ON public.ceo_notifications (is_read, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ceo_notifications_project_created
  ON public.ceo_notifications (project_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_projects_clickup_sort
  ON public.projects (has_unread_ceo_update DESC, last_updated_at DESC);

-- 5. Enable RLS & safe authenticated access on public.ceo_notifications
ALTER TABLE public.ceo_notifications ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'ceo_notifications' AND policyname = 'Allow authenticated read ceo_notifications'
  ) THEN
    CREATE POLICY "Allow authenticated read ceo_notifications"
      ON public.ceo_notifications FOR SELECT
      TO authenticated
      USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'ceo_notifications' AND policyname = 'Allow authenticated insert ceo_notifications'
  ) THEN
    CREATE POLICY "Allow authenticated insert ceo_notifications"
      ON public.ceo_notifications FOR INSERT
      TO authenticated
      WITH CHECK (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'ceo_notifications' AND policyname = 'Allow authenticated update ceo_notifications'
  ) THEN
    CREATE POLICY "Allow authenticated update ceo_notifications"
      ON public.ceo_notifications FOR UPDATE
      TO authenticated
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;

-- 6. Ensure Supabase Realtime publication includes ceo_notifications and projects
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'ceo_notifications'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.ceo_notifications;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'projects'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.projects;
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Realtime publication update skipped: %', SQLERRM;
END $$;

