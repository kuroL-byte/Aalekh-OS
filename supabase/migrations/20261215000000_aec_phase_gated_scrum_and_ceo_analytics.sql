-- ==============================================================================
-- Migration: AEC Phase-Gated Scrum Engine & CEO Portfolio Analytics
-- Date: 2026-12-15
-- Idempotent migration for:
--   1. public.project_phase_gates (5 AEC phase gates per project)
--   2. public.scrum_tasks (phase-gated tasks with self-FK dependency guard)
--   3. Trigger public.enforce_task_dependency() -> SQLSTATE P0001 on blocked Done
--   4. Trigger public.sync_phase_gate_progress() -> live phase completion % rollup
--   5. View public.ceo_portfolio_analytics (security_invoker = true)
--   6. Strict authenticated RLS (executive + project access) & supabase_realtime
-- ==============================================================================

-- 1. Phase Gates Table (Concept -> Design -> GFC -> Execution -> Handover)
CREATE TABLE IF NOT EXISTS public.project_phase_gates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  phase_key TEXT NOT NULL CHECK (phase_key IN ('concept', 'design', 'gfc', 'execution', 'handover')),
  phase_label TEXT NOT NULL,
  phase_order SMALLINT NOT NULL CHECK (phase_order BETWEEN 1 AND 5),
  status TEXT NOT NULL DEFAULT 'not_started'
    CHECK (status IN ('not_started', 'in_progress', 'blocked', 'completed')),
  completion_pct SMALLINT NOT NULL DEFAULT 0
    CHECK (completion_pct BETWEEN 0 AND 100),
  target_date DATE,
  completed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT project_phase_gates_project_phase_unique UNIQUE (project_id, phase_key)
);

-- Ensure columns exist if project_phase_gates was pre-created by an earlier schema
ALTER TABLE public.project_phase_gates
  ADD COLUMN IF NOT EXISTS phase_key TEXT NOT NULL DEFAULT 'concept',
  ADD COLUMN IF NOT EXISTS phase_label TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS phase_order SMALLINT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'not_started',
  ADD COLUMN IF NOT EXISTS completion_pct SMALLINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS target_date DATE,
  ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

UPDATE public.project_phase_gates
SET phase_order = CASE phase_key
  WHEN 'concept' THEN 1
  WHEN 'design' THEN 2
  WHEN 'gfc' THEN 3
  WHEN 'execution' THEN 4
  WHEN 'handover' THEN 5
  ELSE phase_order
END
WHERE phase_key IN ('concept', 'design', 'gfc', 'execution', 'handover');

CREATE INDEX IF NOT EXISTS idx_project_phase_gates_project_order
  ON public.project_phase_gates (project_id, phase_order ASC);

-- 2. Phase-Gated Scrum Tasks Table
CREATE TABLE IF NOT EXISTS public.scrum_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  phase_gate_id UUID REFERENCES public.project_phase_gates(id) ON DELETE SET NULL,
  phase_key TEXT NOT NULL DEFAULT 'concept'
    CHECK (phase_key IN ('concept', 'design', 'gfc', 'execution', 'handover')),
  title TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'todo'
    CHECK (status IN ('todo', 'in_progress', 'in_review', 'blocked', 'done')),
  priority TEXT NOT NULL DEFAULT 'medium'
    CHECK (priority IN ('critical', 'high', 'medium', 'low')),
  assignee_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  assignee_name TEXT,
  depends_on_task_id UUID REFERENCES public.scrum_tasks(id) ON DELETE SET NULL,
  blocker_reason TEXT,
  due_date DATE,
  position INTEGER NOT NULL DEFAULT 0,
  completed_at TIMESTAMPTZ,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT scrum_tasks_no_self_dependency
    CHECK (depends_on_task_id IS NULL OR depends_on_task_id <> id)
);

-- Ensure columns exist if scrum_tasks was pre-created by an earlier schema
ALTER TABLE public.scrum_tasks
  ADD COLUMN IF NOT EXISTS phase_gate_id UUID REFERENCES public.project_phase_gates(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS phase_key TEXT NOT NULL DEFAULT 'concept',
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'todo',
  ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'medium',
  ADD COLUMN IF NOT EXISTS assignee_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS assignee_name TEXT,
  ADD COLUMN IF NOT EXISTS depends_on_task_id UUID REFERENCES public.scrum_tasks(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS blocker_reason TEXT,
  ADD COLUMN IF NOT EXISTS due_date DATE,
  ADD COLUMN IF NOT EXISTS position INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_scrum_tasks_project_phase_status
  ON public.scrum_tasks (project_id, phase_key, status, position ASC);

CREATE INDEX IF NOT EXISTS idx_scrum_tasks_depends_on
  ON public.scrum_tasks (depends_on_task_id)
  WHERE depends_on_task_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_scrum_tasks_blockers_overdue
  ON public.scrum_tasks (status, due_date)
  WHERE status <> 'done';

CREATE INDEX IF NOT EXISTS idx_scrum_tasks_completed_velocity
  ON public.scrum_tasks (project_id, completed_at DESC)
  WHERE status = 'done';

-- 3. Iron-Clad Dependency Enforcement & Timestamp Maintenance Trigger
CREATE OR REPLACE FUNCTION public.enforce_task_dependency()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  upstream_title TEXT;
  upstream_status TEXT;
  resolved_gate_id UUID;
BEGIN
  NEW.updated_at := now();

  IF NEW.depends_on_task_id IS NOT NULL AND NEW.depends_on_task_id = NEW.id THEN
    RAISE EXCEPTION 'TASK_DEPENDENCY_BLOCKED: Task cannot depend on itself'
      USING ERRCODE = 'P0001';
  END IF;

  -- Keep phase_gate_id linked to the matching project phase gate when available
  IF NEW.phase_gate_id IS NULL THEN
    SELECT id INTO resolved_gate_id
    FROM public.project_phase_gates
    WHERE project_id = NEW.project_id
      AND phase_key = NEW.phase_key
    LIMIT 1;
    NEW.phase_gate_id := resolved_gate_id;
  END IF;

  -- Enforce upstream dependency completion before moving task to 'done'
  IF NEW.status = 'done' AND NEW.depends_on_task_id IS NOT NULL THEN
    SELECT title, status
    INTO upstream_title, upstream_status
    FROM public.scrum_tasks
    WHERE id = NEW.depends_on_task_id;

    IF FOUND AND upstream_status IS DISTINCT FROM 'done' THEN
      RAISE EXCEPTION 'TASK_DEPENDENCY_BLOCKED: %', upstream_title
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  -- Maintain completed_at timestamp
  IF NEW.status = 'done' THEN
    IF TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'done' THEN
      NEW.completed_at := COALESCE(NEW.completed_at, now());
    END IF;
  ELSE
    NEW.completed_at := NULL;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_task_dependency ON public.scrum_tasks;
CREATE TRIGGER trg_enforce_task_dependency
  BEFORE INSERT OR UPDATE ON public.scrum_tasks
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_task_dependency();

-- 4. Live Phase Gate Progress Rollup Trigger
CREATE OR REPLACE FUNCTION public.recalculate_phase_gate_progress(
  p_project_id UUID,
  p_phase_key TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_total INTEGER := 0;
  v_done INTEGER := 0;
  v_blocked INTEGER := 0;
  v_active INTEGER := 0;
  v_pct SMALLINT := 0;
  v_status TEXT := 'not_started';
BEGIN
  IF p_project_id IS NULL OR p_phase_key IS NULL THEN
    RETURN;
  END IF;

  SELECT
    COUNT(*)::INTEGER,
    COUNT(*) FILTER (WHERE status = 'done')::INTEGER,
    COUNT(*) FILTER (WHERE status = 'blocked')::INTEGER,
    COUNT(*) FILTER (WHERE status IN ('in_progress', 'in_review'))::INTEGER
  INTO v_total, v_done, v_blocked, v_active
  FROM public.scrum_tasks
  WHERE project_id = p_project_id
    AND phase_key = p_phase_key;

  IF v_total = 0 THEN
    v_pct := 0;
    v_status := 'not_started';
  ELSE
    v_pct := LEAST(100, GREATEST(0, ROUND((v_done::NUMERIC / v_total::NUMERIC) * 100)::SMALLINT));
    IF v_done = v_total THEN
      v_status := 'completed';
    ELSIF v_blocked > 0 THEN
      v_status := 'blocked';
    ELSIF v_done > 0 OR v_active > 0 THEN
      v_status := 'in_progress';
    ELSE
      v_status := 'not_started';
    END IF;
  END IF;

  UPDATE public.project_phase_gates
  SET
    completion_pct = v_pct,
    status = v_status,
    completed_at = CASE
      WHEN v_status = 'completed' THEN COALESCE(completed_at, now())
      ELSE NULL
    END,
    updated_at = now()
  WHERE project_id = p_project_id
    AND phase_key = p_phase_key;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_phase_gate_progress()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public.recalculate_phase_gate_progress(OLD.project_id, OLD.phase_key);
    RETURN OLD;
  END IF;

  PERFORM public.recalculate_phase_gate_progress(NEW.project_id, NEW.phase_key);

  IF TG_OP = 'UPDATE' AND (
    OLD.project_id IS DISTINCT FROM NEW.project_id
    OR OLD.phase_key IS DISTINCT FROM NEW.phase_key
  ) THEN
    PERFORM public.recalculate_phase_gate_progress(OLD.project_id, OLD.phase_key);
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_phase_gate_progress ON public.scrum_tasks;
CREATE TRIGGER trg_sync_phase_gate_progress
  AFTER INSERT OR UPDATE OR DELETE ON public.scrum_tasks
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_phase_gate_progress();

-- 5. CEO Portfolio Analytics View (Respects caller RLS via security_invoker)
CREATE OR REPLACE VIEW public.ceo_portfolio_analytics
WITH (security_invoker = true) AS
WITH task_stats AS (
  SELECT
    t.project_id,
    COUNT(*)::INTEGER AS total_tasks,
    COUNT(*) FILTER (WHERE t.status = 'done')::INTEGER AS completed_tasks,
    COUNT(*) FILTER (
      WHERE t.status = 'blocked'
        OR (
          t.depends_on_task_id IS NOT NULL
          AND t.status <> 'done'
          AND EXISTS (
            SELECT 1
            FROM public.scrum_tasks up
            WHERE up.id = t.depends_on_task_id
              AND up.status <> 'done'
          )
        )
    )::INTEGER AS blocked_count,
    COUNT(*) FILTER (
      WHERE t.due_date IS NOT NULL
        AND t.due_date < CURRENT_DATE
        AND t.status <> 'done'
    )::INTEGER AS overdue_count,
    COUNT(*) FILTER (
      WHERE t.status = 'done'
        AND t.completed_at >= (now() - INTERVAL '7 days')
    )::INTEGER AS velocity_7d,
    COUNT(*) FILTER (
      WHERE t.status = 'blocked' AND t.priority = 'critical'
    )::INTEGER AS critical_blocked_count,
    MAX(t.updated_at) AS last_task_updated_at
  FROM public.scrum_tasks t
  GROUP BY t.project_id
),
gate_stats AS (
  SELECT
    g.project_id,
    ROUND(AVG(g.completion_pct))::INTEGER AS avg_gate_pct,
    (
      ARRAY_AGG(g.phase_key ORDER BY g.phase_order ASC)
        FILTER (WHERE g.status <> 'completed')
    )[1] AS next_incomplete_phase,
    BOOL_AND(g.status = 'completed') AS all_gates_completed,
    MAX(g.updated_at) AS last_gate_updated_at
  FROM public.project_phase_gates g
  GROUP BY g.project_id
)
SELECT
  p.id AS project_id,
  COALESCE(NULLIF(TRIM(p.project_code), ''), NULLIF(TRIM(p.code), ''), 'PRJ') AS project_code,
  COALESCE(NULLIF(TRIM(p.project_name), ''), NULLIF(TRIM(p.name), ''), 'Untitled Project') AS project_name,
  COALESCE(NULLIF(TRIM(p.client_name), ''), NULLIF(TRIM(p.company_name), '')) AS client_name,
  p.project_owner,
  p.status AS project_status,
  COALESCE(ts.total_tasks, 0) AS total_tasks,
  COALESCE(ts.completed_tasks, 0) AS completed_tasks,
  CASE
    WHEN COALESCE(ts.total_tasks, 0) > 0
      THEN ROUND((ts.completed_tasks::NUMERIC / ts.total_tasks::NUMERIC) * 100)::INTEGER
    ELSE COALESCE(gs.avg_gate_pct, 0)
  END AS completion_pct,
  COALESCE(ts.blocked_count, 0) AS blocked_count,
  COALESCE(ts.overdue_count, 0) AS overdue_count,
  COALESCE(ts.velocity_7d, 0) AS velocity_7d,
  CASE
    WHEN gs.next_incomplete_phase IS NOT NULL THEN gs.next_incomplete_phase
    WHEN COALESCE(gs.all_gates_completed, false) THEN 'handover'
    ELSE 'concept'
  END AS active_phase,
  CASE
    WHEN COALESCE(ts.critical_blocked_count, 0) > 0
      OR COALESCE(ts.blocked_count, 0) >= 2
      OR COALESCE(ts.overdue_count, 0) >= 2
      THEN 'red'
    WHEN COALESCE(ts.blocked_count, 0) >= 1
      OR COALESCE(ts.overdue_count, 0) >= 1
      THEN 'amber'
    ELSE 'green'
  END AS rag_status,
  GREATEST(
    COALESCE(p.updated_at, p.created_at, now()),
    COALESCE(ts.last_task_updated_at, to_timestamp(0)),
    COALESCE(gs.last_gate_updated_at, to_timestamp(0))
  ) AS updated_at
FROM public.projects p
LEFT JOIN task_stats ts ON ts.project_id = p.id
LEFT JOIN gate_stats gs ON gs.project_id = p.id
WHERE COALESCE(p.is_active, true) = true;

-- 6. Row Level Security (Authenticated session + Executive/Project Access)
CREATE OR REPLACE FUNCTION public.has_project_scrum_access(p_project_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_dept TEXT;
  v_role TEXT;
  v_desig TEXT;
  v_name TEXT;
  v_email TEXT;
  v_has_assignment BOOLEAN := false;
BEGIN
  IF v_uid IS NULL THEN
    RETURN false;
  END IF;

  -- Check user_profiles for Executive / CEO / Super Admin / IT Leadership
  SELECT
    LOWER(COALESCE(department, '')),
    LOWER(COALESCE(role_title, '')),
    LOWER(COALESCE(designation, '')),
    LOWER(COALESCE(full_name, '')),
    LOWER(COALESCE(email, ''))
  INTO v_dept, v_role, v_desig, v_name, v_email
  FROM public.user_profiles
  WHERE id = v_uid
  LIMIT 1;

  IF v_dept IN ('ceo', 'super_admin', 'superadmin', 'executive', 'exec', 'it', 'software', 'tech', 'admin')
    OR v_role LIKE '%ceo%'
    OR v_role LIKE '%executive%'
    OR v_role LIKE '%managing director%'
    OR v_role LIKE '%founder%'
    OR v_desig LIKE '%ceo%'
    OR v_desig LIKE '%executive%'
    OR v_desig LIKE '%managing director%'
    OR v_desig LIKE '%founder%'
  THEN
    RETURN true;
  END IF;

  -- Check direct project assignment (manager, site lead, owner name, or unassigned active studio project)
  SELECT EXISTS (
    SELECT 1
    FROM public.projects p
    WHERE p.id = p_project_id
      AND (
        p.project_manager_id = v_uid
        OR p.site_lead_id = v_uid
        OR (
          v_name <> ''
          AND p.project_owner IS NOT NULL
          AND (
            LOWER(p.project_owner) LIKE '%' || v_name || '%'
            OR v_name LIKE '%' || LOWER(TRIM(p.project_owner)) || '%'
          )
        )
        OR (p.project_manager_id IS NULL AND p.site_lead_id IS NULL)
      )
  ) INTO v_has_assignment;

  IF v_has_assignment THEN
    RETURN true;
  END IF;

  -- Check if user is assigned or creator of any scrum task in this project
  IF EXISTS (
    SELECT 1
    FROM public.scrum_tasks st
    WHERE st.project_id = p_project_id
      AND (st.assignee_id = v_uid OR st.created_by = v_uid)
  ) THEN
    RETURN true;
  END IF;

  RETURN false;
END;
$$;

ALTER TABLE public.project_phase_gates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scrum_tasks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "project_phase_gates_select_authenticated" ON public.project_phase_gates;
CREATE POLICY "project_phase_gates_select_authenticated"
  ON public.project_phase_gates
  FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL AND public.has_project_scrum_access(project_id));

DROP POLICY IF EXISTS "project_phase_gates_insert_authenticated" ON public.project_phase_gates;
CREATE POLICY "project_phase_gates_insert_authenticated"
  ON public.project_phase_gates
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL AND public.has_project_scrum_access(project_id));

DROP POLICY IF EXISTS "project_phase_gates_update_authenticated" ON public.project_phase_gates;
CREATE POLICY "project_phase_gates_update_authenticated"
  ON public.project_phase_gates
  FOR UPDATE
  TO authenticated
  USING (auth.uid() IS NOT NULL AND public.has_project_scrum_access(project_id))
  WITH CHECK (auth.uid() IS NOT NULL AND public.has_project_scrum_access(project_id));

DROP POLICY IF EXISTS "project_phase_gates_delete_authenticated" ON public.project_phase_gates;
CREATE POLICY "project_phase_gates_delete_authenticated"
  ON public.project_phase_gates
  FOR DELETE
  TO authenticated
  USING (auth.uid() IS NOT NULL AND public.has_project_scrum_access(project_id));

DROP POLICY IF EXISTS "scrum_tasks_select_authenticated" ON public.scrum_tasks;
CREATE POLICY "scrum_tasks_select_authenticated"
  ON public.scrum_tasks
  FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL AND public.has_project_scrum_access(project_id));

DROP POLICY IF EXISTS "scrum_tasks_insert_authenticated" ON public.scrum_tasks;
CREATE POLICY "scrum_tasks_insert_authenticated"
  ON public.scrum_tasks
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL AND public.has_project_scrum_access(project_id));

DROP POLICY IF EXISTS "scrum_tasks_update_authenticated" ON public.scrum_tasks;
CREATE POLICY "scrum_tasks_update_authenticated"
  ON public.scrum_tasks
  FOR UPDATE
  TO authenticated
  USING (auth.uid() IS NOT NULL AND public.has_project_scrum_access(project_id))
  WITH CHECK (auth.uid() IS NOT NULL AND public.has_project_scrum_access(project_id));

DROP POLICY IF EXISTS "scrum_tasks_delete_authenticated" ON public.scrum_tasks;
CREATE POLICY "scrum_tasks_delete_authenticated"
  ON public.scrum_tasks
  FOR DELETE
  TO authenticated
  USING (auth.uid() IS NOT NULL AND public.has_project_scrum_access(project_id));

-- Grant view access to authenticated role
GRANT SELECT ON public.ceo_portfolio_analytics TO authenticated;

-- 7. Supabase Realtime Publication & Full Replica Identity
ALTER TABLE public.project_phase_gates REPLICA IDENTITY FULL;
ALTER TABLE public.scrum_tasks REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'project_phase_gates'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.project_phase_gates;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'scrum_tasks'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.scrum_tasks;
    END IF;
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Realtime publication update skipped: %', SQLERRM;
END $$;

NOTIFY pgrst, 'reload schema';
