-- ==============================================================================
-- Migration: Add Work Delegation and Handover Fields to leave_requests
-- Date: 2026-11-10
-- ==============================================================================

-- 1. Add delegation tracking columns to public.leave_requests
ALTER TABLE public.leave_requests
ADD COLUMN IF NOT EXISTS delegated_to_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS delegated_to_name TEXT,
ADD COLUMN IF NOT EXISTS delegation_notes TEXT,
ADD COLUMN IF NOT EXISTS delegation_status TEXT DEFAULT 'pending' CHECK (delegation_status IN ('pending', 'accepted', 'declined')),
ADD COLUMN IF NOT EXISTS delegated_accepted_at TIMESTAMPTZ;

-- 2. Performance indexes for fast querying of delegated colleague leaves
CREATE INDEX IF NOT EXISTS idx_leave_requests_delegated_to_id ON public.leave_requests(delegated_to_id);
CREATE INDEX IF NOT EXISTS idx_leave_requests_delegation_status ON public.leave_requests(delegation_status);

-- 3. Update RLS policies to allow delegated employees to view and accept delegated duties
DROP POLICY IF EXISTS "Delegated employees can view and update their assigned delegations" ON public.leave_requests;
CREATE POLICY "Delegated employees can view and update their assigned delegations"
ON public.leave_requests
FOR ALL
TO authenticated
USING (
    auth.uid() = user_id
    OR auth.uid() = delegated_to_id
    OR EXISTS (
        SELECT 1 FROM public.user_profiles
        WHERE user_profiles.id = auth.uid()
        AND LOWER(TRIM(user_profiles.department)) IN ('super_admin', 'ceo', 'admin', 'hr')
    )
)
WITH CHECK (
    auth.uid() = user_id
    OR auth.uid() = delegated_to_id
    OR EXISTS (
        SELECT 1 FROM public.user_profiles
        WHERE user_profiles.id = auth.uid()
        AND LOWER(TRIM(user_profiles.department)) IN ('super_admin', 'ceo', 'admin', 'hr')
    )
);

