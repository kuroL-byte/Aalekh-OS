-- ==============================================================================
-- Migration: Advanced Leave Request, Designated Approver & Delegation Workflow
-- Date: 2026-11-12
-- ==============================================================================

-- 1. Ensure Designated Approver, Delegated Person & Verification columns exist
ALTER TABLE public.leave_requests
ADD COLUMN IF NOT EXISTS designated_approver_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS delegated_person_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS delegation_verified BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS designated_approved_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS designated_approver_note TEXT,
ADD COLUMN IF NOT EXISTS delegated_to_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS delegated_to_name TEXT,
ADD COLUMN IF NOT EXISTS delegation_notes TEXT,
ADD COLUMN IF NOT EXISTS delegation_status TEXT DEFAULT 'pending',
ADD COLUMN IF NOT EXISTS delegated_accepted_at TIMESTAMPTZ;

-- 2. Backfill delegated_to_id / delegated_person_id parity if either is set
UPDATE public.leave_requests
SET delegated_to_id = COALESCE(delegated_to_id, delegated_person_id),
    delegated_person_id = COALESCE(delegated_person_id, delegated_to_id)
WHERE delegated_to_id IS DISTINCT FROM delegated_person_id
  AND (delegated_to_id IS NOT NULL OR delegated_person_id IS NOT NULL);

-- 3. Update status check constraint cleanly to support both 3-tier uppercase states and legacy states
DO $$
DECLARE
    constraint_name_var TEXT;
BEGIN
    SELECT con.conname INTO constraint_name_var
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'leave_requests'
      AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) ILIKE '%status%';

    IF constraint_name_var IS NOT NULL THEN
        EXECUTE format('ALTER TABLE public.leave_requests DROP CONSTRAINT IF EXISTS %I', constraint_name_var);
    END IF;
END $$;

ALTER TABLE public.leave_requests
ADD CONSTRAINT leave_requests_status_check
CHECK (
    status IN (
        'PENDING_DESIGNATED',
        'PENDING_HR',
        'hr_verified',
        'APPROVED',
        'REJECTED',
        'pending',
        'approved',
        'rejected'
    )
);

-- 4. Update delegation_status check constraint safely
DO $$
DECLARE
    del_constraint_var TEXT;
BEGIN
    SELECT con.conname INTO del_constraint_var
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'leave_requests'
      AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) ILIKE '%delegation_status%';

    IF del_constraint_var IS NOT NULL THEN
        EXECUTE format('ALTER TABLE public.leave_requests DROP CONSTRAINT IF EXISTS %I', del_constraint_var);
    END IF;
END $$;

ALTER TABLE public.leave_requests
ADD CONSTRAINT leave_requests_delegation_status_check
CHECK (delegation_status IN ('pending', 'accepted', 'declined'));

-- 5. Performance indexes for workflow queues and calendar overlap checks
CREATE INDEX IF NOT EXISTS idx_leave_requests_designated_approver_id ON public.leave_requests(designated_approver_id);
CREATE INDEX IF NOT EXISTS idx_leave_requests_delegated_person_id ON public.leave_requests(delegated_person_id);
CREATE INDEX IF NOT EXISTS idx_leave_requests_delegated_to_id ON public.leave_requests(delegated_to_id);
CREATE INDEX IF NOT EXISTS idx_leave_requests_status ON public.leave_requests(status);
CREATE INDEX IF NOT EXISTS idx_leave_requests_dates ON public.leave_requests(start_date, end_date);

-- 6. Updated RLS Policy: applicants, designated approvers, delegated colleagues, HR/Admin/CEO
DROP POLICY IF EXISTS "Delegated employees can view and update their assigned delegations" ON public.leave_requests;
DROP POLICY IF EXISTS "Leave workflow participants can view and act" ON public.leave_requests;

CREATE POLICY "Leave workflow participants can view and act"
ON public.leave_requests
FOR ALL
TO authenticated
USING (
    auth.uid() = user_id
    OR auth.uid() = designated_approver_id
    OR auth.uid() = delegated_person_id
    OR auth.uid() = delegated_to_id
    OR EXISTS (
        SELECT 1 FROM public.user_profiles
        WHERE user_profiles.id = auth.uid()
        AND LOWER(TRIM(user_profiles.department)) IN ('super_admin', 'ceo', 'admin', 'hr')
    )
)
WITH CHECK (
    auth.uid() = user_id
    OR auth.uid() = designated_approver_id
    OR auth.uid() = delegated_person_id
    OR auth.uid() = delegated_to_id
    OR EXISTS (
        SELECT 1 FROM public.user_profiles
        WHERE user_profiles.id = auth.uid()
        AND LOWER(TRIM(user_profiles.department)) IN ('super_admin', 'ceo', 'admin', 'hr')
    )
);

