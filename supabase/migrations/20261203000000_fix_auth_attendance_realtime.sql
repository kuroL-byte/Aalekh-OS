-- ==============================================================================
-- Migration: Fix Auth Audit Constraints, Tab-Scoped Heartbeat & Realtime CDC
-- Date: 2026-12-03
-- ==============================================================================

-- 1. Ensure user_login_history accepts all session lifecycle events
ALTER TABLE IF EXISTS public.user_login_history
  DROP CONSTRAINT IF EXISTS user_login_history_event_type_check;

ALTER TABLE IF EXISTS public.user_login_history
  ADD CONSTRAINT user_login_history_event_type_check
  CHECK (event_type IN ('LOGIN', 'LOGOUT', 'TAB_CLOSED', 'SESSION_RESUME', 'HEARTBEAT'));

-- 2. Add tab_id and last_heartbeat_at to user_session_logs for multi-tab safety
ALTER TABLE IF EXISTS public.user_session_logs
  ADD COLUMN IF NOT EXISTS tab_id TEXT,
  ADD COLUMN IF NOT EXISTS last_heartbeat_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE IF EXISTS public.user_session_logs
  DROP CONSTRAINT IF EXISTS user_session_logs_session_status_check;

ALTER TABLE IF EXISTS public.user_session_logs
  ADD CONSTRAINT user_session_logs_session_status_check
  CHECK (session_status IN ('ONLINE', 'ACTIVE', 'OFFLINE', 'MANUAL_LOGOUT', 'TAB_CLOSED', 'DISCONNECTED'));

CREATE INDEX IF NOT EXISTS idx_user_session_logs_tab_id
  ON public.user_session_logs(user_id, work_date, tab_id);

CREATE INDEX IF NOT EXISTS idx_user_session_logs_heartbeat
  ON public.user_session_logs(work_date, session_status, last_heartbeat_at DESC);

-- 3. Ensure Realtime CDC emits full row payloads on attendance_records & user_session_logs
ALTER TABLE IF EXISTS public.attendance_records REPLICA IDENTITY FULL;
ALTER TABLE IF EXISTS public.user_session_logs REPLICA IDENTITY FULL;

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
