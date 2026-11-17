-- ==============================================================================
-- Migration: Unify public.ceo_notifications schema & ClickUp Bubble-Up Columns
-- Ensures both Project Updates (DSR, Site, Architecture, Procurement, Notes)
-- and Finance OS alerts share public.ceo_notifications cleanly.
-- ==============================================================================

ALTER TABLE IF EXISTS public.ceo_notifications
  ADD COLUMN IF NOT EXISTS project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS sender_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS source_module TEXT NOT NULL DEFAULT 'FINANCE',
  ADD COLUMN IF NOT EXISTS title TEXT,
  ADD COLUMN IF NOT EXISTS message TEXT,
  ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'Normal',
  ADD COLUMN IF NOT EXISTS media_urls TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS event_type TEXT DEFAULT 'UPDATE',
  ADD COLUMN IF NOT EXISTS severity TEXT DEFAULT 'info',
  ADD COLUMN IF NOT EXISTS actor_name TEXT,
  ADD COLUMN IF NOT EXISTS actor_email TEXT,
  ADD COLUMN IF NOT EXISTS project_name TEXT,
  ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS is_read BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'projects') THEN
    ALTER TABLE public.projects
      ADD COLUMN IF NOT EXISTS last_updated_at TIMESTAMPTZ DEFAULT now(),
      ADD COLUMN IF NOT EXISTS last_update_priority TEXT DEFAULT 'Normal',
      ADD COLUMN IF NOT EXISTS last_update_summary TEXT,
      ADD COLUMN IF NOT EXISTS has_unread_ceo_update BOOLEAN DEFAULT false;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'ceo_pipeline_projects') THEN
    ALTER TABLE public.ceo_pipeline_projects
      ADD COLUMN IF NOT EXISTS last_updated_at TIMESTAMPTZ DEFAULT now(),
      ADD COLUMN IF NOT EXISTS has_unread_ceo_update BOOLEAN DEFAULT false;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
