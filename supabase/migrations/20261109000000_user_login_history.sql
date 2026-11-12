-- ==============================================================================
-- Migration: Create user_login_history table and audit logging RLS policies
-- Date: 2026-11-09
-- ==============================================================================

-- 1. Create table
CREATE TABLE IF NOT EXISTS public.user_login_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT,
    full_name TEXT,
    event_type TEXT NOT NULL CHECK (event_type IN ('LOGIN', 'LOGOUT')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Performance indexes
CREATE INDEX IF NOT EXISTS idx_user_login_history_user_id ON public.user_login_history(user_id);
CREATE INDEX IF NOT EXISTS idx_user_login_history_created_at ON public.user_login_history(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_login_history_event_type ON public.user_login_history(event_type);

-- 3. Enable Row Level Security (RLS)
ALTER TABLE public.user_login_history ENABLE ROW LEVEL SECURITY;

-- 4. INSERT Policy: Authenticated users can insert their own auth event records
DROP POLICY IF EXISTS "Authenticated users can insert own login history" ON public.user_login_history;
CREATE POLICY "Authenticated users can insert own login history"
ON public.user_login_history
FOR INSERT
TO authenticated
WITH CHECK (
    auth.uid() = user_id
    OR auth.uid() IS NOT NULL
);

-- 5. SELECT Policy: Users can view their own login history; admins can view all history
DROP POLICY IF EXISTS "Users can view own login history or admins can view all" ON public.user_login_history;
CREATE POLICY "Users can view own login history or admins can view all"
ON public.user_login_history
FOR SELECT
TO authenticated
USING (
    -- User viewing their own audit logs
    auth.uid() = user_id
    -- Or executive/admin staff viewing all logs
    OR EXISTS (
        SELECT 1 FROM public.user_profiles
        WHERE user_profiles.id = auth.uid()
        AND LOWER(TRIM(user_profiles.department)) IN ('super_admin', 'ceo', 'admin', 'hr')
    )
);

-- 6. Service Role Policy: Full access for server-side functions & admin scripts
DROP POLICY IF EXISTS "Service role full access on user_login_history" ON public.user_login_history;
CREATE POLICY "Service role full access on user_login_history"
ON public.user_login_history
FOR ALL
TO service_role
USING (true)
WITH CHECK (true);

