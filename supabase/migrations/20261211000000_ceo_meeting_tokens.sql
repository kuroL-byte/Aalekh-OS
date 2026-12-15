-- ==============================================================================
-- Migration: CEO Meeting Token Queue ("One Token at a Time" for Jayesh Sir)
-- Supports strict single-active-token enforcement per employee, Jayesh Sir & HR
-- slot assignment, booked-slot visibility, and calendar integration.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.ceo_meeting_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token_number INTEGER NOT NULL,
  token_code TEXT NOT NULL,
  requester_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  requester_name TEXT NOT NULL,
  requester_email TEXT,
  requester_department TEXT,
  title TEXT NOT NULL,
  agenda TEXT,
  project_id UUID REFERENCES public.projects(id) ON DELETE SET NULL,
  project_name TEXT,
  priority TEXT NOT NULL DEFAULT 'Normal' CHECK (priority IN ('Normal', 'High', 'Urgent')),
  requested_duration_mins INTEGER NOT NULL DEFAULT 15 CHECK (requested_duration_mins IN (15, 30, 45, 60)),
  preferred_date DATE,
  preferred_window TEXT,
  meeting_mode TEXT NOT NULL DEFAULT 'in_office' CHECK (meeting_mode IN ('in_office', 'online', 'on_site')),
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'DECLINED', 'CANCELLED')),
  scheduled_date DATE,
  scheduled_start_time TEXT,
  scheduled_end_time TEXT,
  scheduled_location_or_link TEXT,
  ceo_notes TEXT,
  outcome_notes TEXT,
  assigned_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  assigned_by_name TEXT,
  assigned_at TIMESTAMPTZ,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_ceo_tokens_one_active_per_user
  ON public.ceo_meeting_tokens(requester_id)
  WHERE status IN ('PENDING', 'SCHEDULED', 'IN_PROGRESS');

CREATE INDEX IF NOT EXISTS idx_ceo_tokens_status_created
  ON public.ceo_meeting_tokens(status, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_ceo_tokens_scheduled_date
  ON public.ceo_meeting_tokens(scheduled_date)
  WHERE status IN ('SCHEDULED', 'IN_PROGRESS');

ALTER TABLE public.ceo_meeting_tokens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users and CEO or HR can view ceo_meeting_tokens" ON public.ceo_meeting_tokens;
CREATE POLICY "Users and CEO or HR can view ceo_meeting_tokens"
ON public.ceo_meeting_tokens
FOR SELECT
USING (
  auth.uid() = requester_id
  OR EXISTS (
    SELECT 1 FROM public.user_profiles up
    WHERE up.id = auth.uid()
      AND (
        lower(coalesce(up.department, '')) IN ('ceo', 'super_admin', 'superadmin', 'hr')
        OR lower(coalesce(up.email, '')) IN ('jayesh@archemist.com', 'ceo@archemist.com', 'superadmin@archemist.com')
      )
  )
);

NOTIFY pgrst, 'reload schema';
