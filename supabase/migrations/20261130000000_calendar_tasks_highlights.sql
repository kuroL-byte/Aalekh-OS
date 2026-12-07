-- =========================================================================
-- ARCHEMIST STUDIO OS - ADDITIVE SCHEMA FOR LINKED TASKS, TIME A-B,
-- REMINDERS, PROJECT DEADLINES, COLOR HIGHLIGHTS & SYNC MAPPINGS
-- Safe & Idempotent: No destructive changes, no breaking constraints.
-- =========================================================================

-- 1. Extend public.daily_tasks for Project Linking, Time A-to-B & Reminders
ALTER TABLE public.daily_tasks
  ADD COLUMN IF NOT EXISTS project_id TEXT NULL,
  ADD COLUMN IF NOT EXISTS project_name TEXT NULL,
  ADD COLUMN IF NOT EXISTS start_time TEXT NULL,
  ADD COLUMN IF NOT EXISTS end_time TEXT NULL,
  ADD COLUMN IF NOT EXISTS reminder_minutes INTEGER NULL;

CREATE INDEX IF NOT EXISTS idx_daily_tasks_project_date
  ON public.daily_tasks (project_id, task_date);

CREATE INDEX IF NOT EXISTS idx_daily_tasks_user_date
  ON public.daily_tasks (user_id, task_date);

-- 2. Ensure deadline, start_date & highlight_theme exist on projects & pipeline
ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS start_date DATE NULL,
  ADD COLUMN IF NOT EXISTS deadline DATE NULL,
  ADD COLUMN IF NOT EXISTS highlight_theme TEXT NULL;

ALTER TABLE public.ceo_pipeline_projects
  ADD COLUMN IF NOT EXISTS start_date DATE NULL,
  ADD COLUMN IF NOT EXISTS deadline DATE NULL,
  ADD COLUMN IF NOT EXISTS highlight_theme TEXT NULL;

-- 3. Create calendar_sync_mappings (referenced by /api/calendar/google-sync)
CREATE TABLE IF NOT EXISTS public.calendar_sync_mappings (
  user_id TEXT NOT NULL,
  internal_item_key TEXT NOT NULL,
  google_event_id TEXT NULL,
  calendar_id TEXT NOT NULL DEFAULT 'primary',
  last_synced_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, internal_item_key)
);

ALTER TABLE public.calendar_sync_mappings ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'calendar_sync_mappings'
      AND policyname = 'Allow authenticated all calendar_sync_mappings'
  ) THEN
    CREATE POLICY "Allow authenticated all calendar_sync_mappings"
      ON public.calendar_sync_mappings FOR ALL
      TO authenticated
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;

-- 4. Refresh PostgREST schema cache
NOTIFY pgrst, 'reload schema';
