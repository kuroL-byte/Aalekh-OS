-- ==============================================================================
-- Migration: Separate Comp-Off (Earned Leave), Encashment Ledger & Monthly Quota
-- Grounded in General HR Policies (v2.0) (24d/yr = 2/mo, Basic Salary encashment)
-- and Late Sitting Policy (v2.0) (4 extra hrs = 0.5d Comp-Off in 0.5d increments)
-- ==============================================================================

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS comp_off_allocated NUMERIC(5,1) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS comp_off_used NUMERIC(5,1) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS comp_off_encashed NUMERIC(5,1) NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.comp_off_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('CREDIT', 'ADJUSTMENT', 'ENCASHMENT')),
  delta_days NUMERIC(5,1) NOT NULL,
  extra_hours NUMERIC(5,1),
  encashment_amount NUMERIC(12,2),
  payout_month TEXT,
  status TEXT NOT NULL DEFAULT 'APPROVED' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  reason TEXT,
  work_date DATE,
  granted_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  granted_by_name TEXT,
  reviewed_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  reviewed_by_name TEXT,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_comp_off_ledger_user_id ON public.comp_off_ledger(user_id);
CREATE INDEX IF NOT EXISTS idx_comp_off_ledger_status ON public.comp_off_ledger(status);
CREATE INDEX IF NOT EXISTS idx_comp_off_ledger_created_at ON public.comp_off_ledger(created_at DESC);

ALTER TABLE public.comp_off_ledger ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Employees can read their own comp-off ledger" ON public.comp_off_ledger;
CREATE POLICY "Employees can read their own comp-off ledger"
ON public.comp_off_ledger
FOR SELECT
USING (auth.uid() = user_id);

NOTIFY pgrst, 'reload schema';
