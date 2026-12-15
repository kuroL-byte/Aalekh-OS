-- ==============================================================================
-- Migration: Monthly BOQ Rate Passkeys (CEO / Exec / Procurement Only)
-- Automatically rotates monthly (YYYY-MM) and tracks which authorized users
-- have received the monthly passkey rotation reminder.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.boq_monthly_passkeys (
  month_key TEXT PRIMARY KEY,
  passkey TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  rotated_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  rotated_by_name TEXT,
  rotated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  notified_user_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.boq_monthly_passkeys ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "No direct client table reads on boq_monthly_passkeys" ON public.boq_monthly_passkeys;
CREATE POLICY "No direct client table reads on boq_monthly_passkeys"
ON public.boq_monthly_passkeys
FOR SELECT
USING (false);

NOTIFY pgrst, 'reload schema';
