-- ==============================================================================
-- Migration: Attendance Realtime Engine, Shift Governance & Session Logs
-- Date: 2026-11-14
-- ==============================================================================

-- 1. Ensure public.attendance_records table exists with all shift governance columns
CREATE TABLE IF NOT EXISTS public.attendance_records (
    id TEXT PRIMARY KEY, -- Composite key: `${user_id}_${work_date}`
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    work_date DATE NOT NULL,
    clock_in TEXT,
    clock_out TEXT,
    status TEXT NOT NULL DEFAULT 'PRESENT', -- 'PRESENT', 'LATE', 'HALF_DAY', 'LEAVE', 'ABSENT', 'OT'
    is_late BOOLEAN DEFAULT FALSE,
    late_count_in_month INT DEFAULT 0,
    active_duration_minutes INT DEFAULT 0,
    last_logout_at TIMESTAMPTZ,
    last_seen_at TIMESTAMPTZ DEFAULT NOW(),
    logout_reason TEXT, -- 'MANUAL_LOGOUT', 'TAB_CLOSED', 'SYSTEM_TIMEOUT'
    system_remarks TEXT,
    location TEXT DEFAULT 'Studio',
    notes TEXT,
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    updated_by TEXT
);

-- Ensure columns exist if table was previously created
ALTER TABLE public.attendance_records
ADD COLUMN IF NOT EXISTS is_late BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS late_count_in_month INT DEFAULT 0,
ADD COLUMN IF NOT EXISTS active_duration_minutes INT DEFAULT 0,
ADD COLUMN IF NOT EXISTS last_logout_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ DEFAULT NOW(),
ADD COLUMN IF NOT EXISTS logout_reason TEXT,
ADD COLUMN IF NOT EXISTS system_remarks TEXT;

-- Indexes on attendance_records
CREATE INDEX IF NOT EXISTS idx_attendance_records_user_id ON public.attendance_records(user_id);
CREATE INDEX IF NOT EXISTS idx_attendance_records_work_date ON public.attendance_records(work_date DESC);
CREATE INDEX IF NOT EXISTS idx_attendance_records_status ON public.attendance_records(status);

-- Enable RLS
ALTER TABLE public.attendance_records ENABLE ROW LEVEL SECURITY;

-- Policies for attendance_records
DROP POLICY IF EXISTS "Users can read own attendance or HR can read all" ON public.attendance_records;
CREATE POLICY "Users can read own attendance or HR can read all"
ON public.attendance_records
FOR SELECT
TO authenticated
USING (
    auth.uid() = user_id
    OR EXISTS (
        SELECT 1 FROM public.user_profiles
        WHERE user_profiles.id = auth.uid()
        AND LOWER(TRIM(user_profiles.department)) IN ('super_admin', 'ceo', 'admin', 'hr')
    )
);

DROP POLICY IF EXISTS "Authenticated users and service role can upsert attendance" ON public.attendance_records;
CREATE POLICY "Authenticated users and service role can upsert attendance"
ON public.attendance_records
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- 2. Create public.user_session_logs table for exact login/shutdown session auditing
CREATE TABLE IF NOT EXISTS public.user_session_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT,
    full_name TEXT,
    login_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    logout_at TIMESTAMPTZ,
    session_status TEXT NOT NULL DEFAULT 'ACTIVE', -- 'ACTIVE', 'MANUAL_LOGOUT', 'TAB_CLOSED', 'DISCONNECTED'
    work_date DATE NOT NULL DEFAULT CURRENT_DATE,
    ip_address TEXT,
    user_agent TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes on user_session_logs
CREATE INDEX IF NOT EXISTS idx_user_session_logs_user_id ON public.user_session_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_user_session_logs_work_date ON public.user_session_logs(work_date DESC);
CREATE INDEX IF NOT EXISTS idx_user_session_logs_session_status ON public.user_session_logs(session_status);

-- Enable RLS
ALTER TABLE public.user_session_logs ENABLE ROW LEVEL SECURITY;

-- Policies for user_session_logs
DROP POLICY IF EXISTS "Users view own sessions or HR views all" ON public.user_session_logs;
CREATE POLICY "Users view own sessions or HR views all"
ON public.user_session_logs
FOR SELECT
TO authenticated
USING (
    auth.uid() = user_id
    OR EXISTS (
        SELECT 1 FROM public.user_profiles
        WHERE user_profiles.id = auth.uid()
        AND LOWER(TRIM(user_profiles.department)) IN ('super_admin', 'ceo', 'admin', 'hr')
    )
);

DROP POLICY IF EXISTS "Service role and users can insert session logs" ON public.user_session_logs;
CREATE POLICY "Service role and users can insert session logs"
ON public.user_session_logs
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- 3. Enable Supabase Realtime Replication for attendance and sessions
DO $$
BEGIN
    BEGIN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.attendance_records;
    EXCEPTION
        WHEN duplicate_object THEN NULL;
    END;
    BEGIN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.user_session_logs;
    EXCEPTION
        WHEN duplicate_object THEN NULL;
    END;
END $$;
