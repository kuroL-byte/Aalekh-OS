-- ==============================================================================
-- Migration: Department-Wise Timeline, Deadline & Cascading Delay Module
-- Date: 2026-12-18
-- Idempotent migration for:
--   1. public.timeline_department_tracks (per-project customizable swimlanes)
--   2. public.timeline_template_stages (editable studio defaults + 4-track seed)
--   3. public.timeline_milestones (Planned / Predicted / Actual + Delay Owner + CPM)
--   4. public.timeline_dependencies (multi-input FS + lag/lead DAG with same-project FKs)
--   5. public.timeline_bifurcation_items (milestone sub-readiness checklist)
--   6. public.timeline_history_logs (historical duration & variance archive + avg RPC)
--   7. Additive FK public.scrum_tasks.timeline_milestone_id + progress rollup triggers
--   8. RLS helpers (has_project_timeline_access, can_edit_timeline_baseline),
--      baseline lock guard trigger, and supabase_realtime publication
-- ==============================================================================

-- 1. Per-Project Customizable Department Swimlanes
CREATE TABLE IF NOT EXISTS public.timeline_department_tracks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  track_key TEXT NOT NULL,
  label TEXT NOT NULL,
  short_label TEXT,
  color_hex TEXT NOT NULL DEFAULT '#C85A32',
  is_external_client BOOLEAN NOT NULL DEFAULT false,
  mapped_departments TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
  sort_order SMALLINT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT timeline_department_tracks_project_key_unique UNIQUE (project_id, track_key)
);

ALTER TABLE public.timeline_department_tracks
  ADD COLUMN IF NOT EXISTS short_label TEXT,
  ADD COLUMN IF NOT EXISTS color_hex TEXT NOT NULL DEFAULT '#C85A32',
  ADD COLUMN IF NOT EXISTS is_external_client BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS mapped_departments TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
  ADD COLUMN IF NOT EXISTS sort_order SMALLINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_timeline_tracks_project_order
  ON public.timeline_department_tracks (project_id, sort_order ASC);

-- 2. Editable Studio Default Department Stage Templates
CREATE TABLE IF NOT EXISTS public.timeline_template_stages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  track_key TEXT NOT NULL,
  stage_code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT,
  default_duration_days INTEGER NOT NULL CHECK (default_duration_days >= 1),
  sort_order SMALLINT NOT NULL DEFAULT 0,
  phase_key TEXT CHECK (phase_key IS NULL OR phase_key IN ('concept', 'design', 'gfc', 'execution', 'handover')),
  default_dependencies JSONB NOT NULL DEFAULT '[]'::JSONB,
  default_bifurcation_items JSONB NOT NULL DEFAULT '[]'::JSONB,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.timeline_template_stages
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS default_duration_days INTEGER NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS sort_order SMALLINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS phase_key TEXT,
  ADD COLUMN IF NOT EXISTS default_dependencies JSONB NOT NULL DEFAULT '[]'::JSONB,
  ADD COLUMN IF NOT EXISTS default_bifurcation_items JSONB NOT NULL DEFAULT '[]'::JSONB,
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_timeline_template_stages_track_order
  ON public.timeline_template_stages (track_key, sort_order ASC);

-- Idempotent seed of 16 default turnkey AEC stages across 4 starter tracks
INSERT INTO public.timeline_template_stages (
  track_key,
  stage_code,
  title,
  description,
  default_duration_days,
  sort_order,
  phase_key,
  default_dependencies,
  default_bifurcation_items
)
VALUES
  -- Architects (DEC)
  (
    'architects_dec',
    'DEC_SURVEY',
    'Site Survey & Measurements',
    'As-built laser/physical site measurement, photo documentation, and existing MEP audit.',
    3,
    1,
    'concept',
    '[]'::JSONB,
    '[{"title":"Physical dimensions & ceiling heights verified","department_key":"architects_dec"},{"title":"Existing plumbing/electrical shafts mapped","department_key":"architects_dec"}]'::JSONB
  ),
  (
    'architects_dec',
    'DEC_CONCEPT',
    'Concept Design & Layout',
    'Space planning options, zoning, moodboards, and preliminary 3D massing.',
    10,
    2,
    'concept',
    '[{"predecessor_stage_code":"DEC_SURVEY","lag_days":0}]'::JSONB,
    '[{"title":"Furniture & zoning layout options finalized","department_key":"architects_dec"},{"title":"Moodboard & initial look-and-feel deck ready","department_key":"architects_dec"}]'::JSONB
  ),
  (
    'architects_dec',
    'DEC_DD',
    'Design Development (DD)',
    'Detailed 3D renders, elevations, lighting intent, and material palette lock.',
    14,
    3,
    'design',
    '[{"predecessor_stage_code":"CLIENT_CONCEPT","lag_days":0}]'::JSONB,
    '[{"title":"3D views & key wall elevations complete","department_key":"architects_dec"},{"title":"Preliminary BOQ & finish schedule aligned","department_key":"architects_dec"}]'::JSONB
  ),
  (
    'architects_dec',
    'DEC_GFC',
    'GFC Drawings Package',
    'Good-for-Construction architectural, RCP, joinery, and coordinated MEP working drawings.',
    14,
    4,
    'gfc',
    '[{"predecessor_stage_code":"DEC_DD","lag_days":0}]'::JSONB,
    '[{"title":"Civil, masonry & partition GFC sheets issued","department_key":"architects_dec"},{"title":"Electrical, HVAC & plumbing MEP overlay coordinated","department_key":"architects_dec"},{"title":"Joinery & millwork shop details checked","department_key":"architects_dec"}]'::JSONB
  ),
  -- Client Gates
  (
    'client_gates',
    'CLIENT_CONCEPT',
    'Client Concept Sign-Off',
    'Formal client approval on space plan, concept direction, and initial budget bracket.',
    3,
    1,
    'concept',
    '[{"predecessor_stage_code":"DEC_CONCEPT","lag_days":0}]'::JSONB,
    '[{"title":"Concept layout presentation conducted","department_key":"client_gates"},{"title":"Written email/sign-off recorded","department_key":"client_gates"}]'::JSONB
  ),
  (
    'client_gates',
    'CLIENT_SAMPLES',
    'Client Material & Sample Sign-Off',
    'Client approval on physical veneer, stone, tile, fabric, and hardware swatches.',
    4,
    2,
    'design',
    '[{"predecessor_stage_code":"PROC_SAMPLING","lag_days":0}]'::JSONB,
    '[{"title":"Physical sample board reviewed with client","department_key":"client_gates"},{"title":"Swatch selections signed off without alternates","department_key":"client_gates"}]'::JSONB
  ),
  (
    'client_gates',
    'CLIENT_GFC_FREEZE',
    'Client GFC & Budget Freeze',
    'Final client sign-off on frozen BOQ, execution schedule, and GFC release.',
    4,
    3,
    'gfc',
    '[{"predecessor_stage_code":"DEC_GFC","lag_days":0}]'::JSONB,
    '[{"title":"Commercial BOQ freeze approved by client","department_key":"client_gates"},{"title":"Execution mobilization advance cleared","department_key":"client_gates"}]'::JSONB
  ),
  (
    'client_gates',
    'CLIENT_HANDOVER',
    'Client Final Handover Sign-Off',
    'Joint walkthrough, snag closure verification, and project handover certificate.',
    3,
    4,
    'handover',
    '[{"predecessor_stage_code":"CIVIL_FINISH","lag_days":0}]'::JSONB,
    '[{"title":"Zero open critical snags confirmed","department_key":"client_gates"},{"title":"As-built drawings & warranties handed over","department_key":"client_gates"}]'::JSONB
  ),
  -- Procurement & Sampling
  (
    'procurement_sampling',
    'PROC_SAMPLING',
    'Material Sourcing & Sampling',
    'Vendor shortlisting and physical sample curation (fast-tracked during late DD).',
    7,
    1,
    'design',
    '[{"predecessor_stage_code":"DEC_DD","lag_days":-5}]'::JSONB,
    '[{"title":"Primary stone, tile & laminate swatches sourced","department_key":"procurement_sampling"},{"title":"Long-lead fixture lead times verified with vendors","department_key":"procurement_sampling"}]'::JSONB
  ),
  (
    'procurement_sampling',
    'PROC_SAMPLE_APPR',
    'Technical Sample & Rate Approval',
    'Verify technical specs, warranty, and commercial rates post client swatch selection.',
    5,
    2,
    'design',
    '[{"predecessor_stage_code":"CLIENT_SAMPLES","lag_days":0}]'::JSONB,
    '[{"title":"Vendor technical submittals vetted by DEC","department_key":"architects_dec"},{"title":"Final commercial quotes locked","department_key":"procurement_sampling"}]'::JSONB
  ),
  (
    'procurement_sampling',
    'PROC_PO',
    'Vendor PO Issuance & Advances',
    'Release purchase orders and vendor mobilization advances for approved items.',
    4,
    3,
    'gfc',
    '[{"predecessor_stage_code":"PROC_SAMPLE_APPR","lag_days":0},{"predecessor_stage_code":"CLIENT_GFC_FREEZE","lag_days":0}]'::JSONB,
    '[{"title":"POs issued for long-lead MEP & finish items","department_key":"procurement_sampling"},{"title":"Vendor delivery schedule committed","department_key":"procurement_sampling"}]'::JSONB
  ),
  (
    'procurement_sampling',
    'PROC_DELIVERY',
    'Site Material Delivery (Long-Lead)',
    'Fabrication, QC inspection, and delivery of 1st-fix & long-lead materials to site.',
    14,
    4,
    'execution',
    '[{"predecessor_stage_code":"PROC_PO","lag_days":0}]'::JSONB,
    '[{"title":"Factory QC / dispatch photos verified","department_key":"procurement_sampling"},{"title":"Site engineer GRN & quantity check logged","department_key":"civil_site_mep"}]'::JSONB
  ),
  -- Civil & Site (MEP/Finishing)
  (
    'civil_site_mep',
    'CIVIL_MOB',
    'Site Mobilization & Demolition',
    'Society NOCs, site protection, stripping/demolition, and line-out marking.',
    5,
    1,
    'execution',
    '[{"predecessor_stage_code":"DEC_GFC","lag_days":-5}]'::JSONB,
    '[{"title":"Society / building work permits secured","department_key":"civil_site_mep"},{"title":"Site safety hoarding & debris disposal set up","department_key":"civil_site_mep"}]'::JSONB
  ),
  (
    'civil_site_mep',
    'CIVIL_MEP_1ST',
    'Masonry & MEP 1st Fix',
    'Core execution start: blockwork, concealed plumbing, electrical conduits, HVAC ducting.',
    18,
    2,
    'execution',
    '[{"predecessor_stage_code":"DEC_GFC","lag_days":0},{"predecessor_stage_code":"PROC_DELIVERY","lag_days":0},{"predecessor_stage_code":"CLIENT_GFC_FREEZE","lag_days":0},{"predecessor_stage_code":"CIVIL_MOB","lag_days":0}]'::JSONB,
    '[{"title":"DEC GFC set & line-out approved on site","department_key":"architects_dec"},{"title":"1st-fix MEP materials & conduits on site","department_key":"procurement_sampling"},{"title":"Hydro-testing & conduit pressure checks passed","department_key":"civil_site_mep"},{"title":"Client execution gate cleared","department_key":"client_gates"}]'::JSONB
  ),
  (
    'civil_site_mep',
    'CIVIL_CEIL_FLOOR',
    'False Ceiling & Flooring',
    'POP/gypsum framing, stone/tile laying, waterproofing checks, and level verification.',
    15,
    3,
    'execution',
    '[{"predecessor_stage_code":"CIVIL_MEP_1ST","lag_days":0}]'::JSONB,
    '[{"title":"Concealed MEP clearance signed before ceiling close","department_key":"civil_site_mep"},{"title":"Flooring levels & grout joints inspected","department_key":"civil_site_mep"}]'::JSONB
  ),
  (
    'civil_site_mep',
    'CIVIL_FINISH',
    'Finishing, Joinery & Snagging',
    'Fixed furniture installation, final paint coats, MEP 2nd-fix, deep clean, and snagging.',
    12,
    4,
    'handover',
    '[{"predecessor_stage_code":"CIVIL_CEIL_FLOOR","lag_days":0}]'::JSONB,
    '[{"title":"2nd-fix lighting, sanitary & hardware installed","department_key":"civil_site_mep"},{"title":"Internal DEC + Site snag list cleared","department_key":"architects_dec"}]'::JSONB
  )
ON CONFLICT (stage_code) DO NOTHING;

-- 3. Timeline Milestones (Graph Nodes)
CREATE TABLE IF NOT EXISTS public.timeline_milestones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  track_id UUID NOT NULL REFERENCES public.timeline_department_tracks(id) ON DELETE CASCADE,
  stage_code TEXT,
  title TEXT NOT NULL,
  description TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  phase_key TEXT CHECK (phase_key IS NULL OR phase_key IN ('concept', 'design', 'gfc', 'execution', 'handover')),
  owner_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  owner_name TEXT,
  status TEXT NOT NULL DEFAULT 'not_started'
    CHECK (status IN ('not_started', 'in_progress', 'completed', 'blocked')),
  planned_start DATE NOT NULL,
  planned_end DATE NOT NULL,
  baseline_locked BOOLEAN NOT NULL DEFAULT false,
  baseline_locked_at TIMESTAMPTZ,
  baseline_locked_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  predicted_start DATE NOT NULL,
  predicted_end DATE NOT NULL,
  actual_start DATE,
  actual_end DATE,
  delay_days INTEGER NOT NULL DEFAULT 0,
  delay_owner_dept TEXT,
  delay_reason TEXT,
  is_critical_path BOOLEAN NOT NULL DEFAULT false,
  slack_days INTEGER NOT NULL DEFAULT 0,
  progress_pct SMALLINT NOT NULL DEFAULT 0 CHECK (progress_pct BETWEEN 0 AND 100),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT timeline_milestones_planned_range_check CHECK (planned_end >= planned_start),
  CONSTRAINT timeline_milestones_predicted_range_check CHECK (predicted_end >= predicted_start),
  CONSTRAINT timeline_milestones_project_id_unique UNIQUE (project_id, id)
);

CREATE INDEX IF NOT EXISTS idx_timeline_milestones_project_track
  ON public.timeline_milestones (project_id, track_id, sort_order ASC);

CREATE INDEX IF NOT EXISTS idx_timeline_milestones_project_critical
  ON public.timeline_milestones (project_id, is_critical_path)
  WHERE is_critical_path = true;

-- 4. Multi-Input Cross-Department Dependency Graph (Same-Project Composite FKs)
CREATE TABLE IF NOT EXISTS public.timeline_dependencies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  predecessor_id UUID NOT NULL,
  successor_id UUID NOT NULL,
  dependency_type TEXT NOT NULL DEFAULT 'FS' CHECK (dependency_type IN ('FS')),
  lag_days INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT timeline_dependencies_project_pred_fk
    FOREIGN KEY (project_id, predecessor_id)
    REFERENCES public.timeline_milestones(project_id, id) ON DELETE CASCADE,
  CONSTRAINT timeline_dependencies_project_succ_fk
    FOREIGN KEY (project_id, successor_id)
    REFERENCES public.timeline_milestones(project_id, id) ON DELETE CASCADE,
  CONSTRAINT timeline_dependencies_edge_unique UNIQUE (predecessor_id, successor_id),
  CONSTRAINT timeline_dependencies_no_self_loop CHECK (predecessor_id <> successor_id)
);

CREATE INDEX IF NOT EXISTS idx_timeline_dependencies_project
  ON public.timeline_dependencies (project_id);

CREATE INDEX IF NOT EXISTS idx_timeline_dependencies_predecessor
  ON public.timeline_dependencies (predecessor_id);

CREATE INDEX IF NOT EXISTS idx_timeline_dependencies_successor
  ON public.timeline_dependencies (successor_id);

-- 5. Bifurcation Check (Milestone Sub-Readiness Checklist)
CREATE TABLE IF NOT EXISTS public.timeline_bifurcation_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  milestone_id UUID NOT NULL REFERENCES public.timeline_milestones(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  department_key TEXT,
  owner_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  owner_name TEXT,
  is_checked BOOLEAN NOT NULL DEFAULT false,
  checked_at TIMESTAMPTZ,
  checked_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_timeline_bifurcations_milestone
  ON public.timeline_bifurcation_items (milestone_id, sort_order ASC);

CREATE INDEX IF NOT EXISTS idx_timeline_bifurcations_project
  ON public.timeline_bifurcation_items (project_id);

-- 6. Historical Duration & Variance Archive
CREATE TABLE IF NOT EXISTS public.timeline_history_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID REFERENCES public.projects(id) ON DELETE SET NULL,
  project_name TEXT,
  project_typology TEXT,
  milestone_id UUID REFERENCES public.timeline_milestones(id) ON DELETE SET NULL,
  snapshot_type TEXT NOT NULL DEFAULT 'milestone_completed'
    CHECK (snapshot_type IN ('milestone_completed', 'project_archived')),
  track_key TEXT NOT NULL,
  stage_code TEXT,
  milestone_title TEXT NOT NULL,
  planned_start DATE,
  planned_end DATE,
  actual_start DATE,
  actual_end DATE,
  planned_duration_days INTEGER NOT NULL CHECK (planned_duration_days >= 1),
  actual_duration_days INTEGER NOT NULL CHECK (actual_duration_days >= 1),
  variance_days INTEGER NOT NULL DEFAULT 0,
  delay_owner_dept TEXT,
  delay_reason TEXT,
  logged_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  logged_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  CONSTRAINT timeline_history_milestone_snapshot_unique UNIQUE (milestone_id, snapshot_type)
);

CREATE INDEX IF NOT EXISTS idx_timeline_history_stage
  ON public.timeline_history_logs (track_key, stage_code, logged_at DESC);

-- 7. Additive Task Link on public.scrum_tasks + Automatic Progress Rollup Triggers
ALTER TABLE public.scrum_tasks
  ADD COLUMN IF NOT EXISTS timeline_milestone_id UUID REFERENCES public.timeline_milestones(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_scrum_tasks_timeline_milestone
  ON public.scrum_tasks (timeline_milestone_id)
  WHERE timeline_milestone_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.recalculate_timeline_milestone_progress(
  p_milestone_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_total_tasks INTEGER := 0;
  v_done_tasks INTEGER := 0;
  v_total_checks INTEGER := 0;
  v_checked_checks INTEGER := 0;
  v_total_items INTEGER := 0;
  v_done_items INTEGER := 0;
  v_milestone_status TEXT;
  v_pct SMALLINT := 0;
BEGIN
  IF p_milestone_id IS NULL THEN
    RETURN;
  END IF;

  SELECT status INTO v_milestone_status
  FROM public.timeline_milestones
  WHERE id = p_milestone_id;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT
    COUNT(*)::INTEGER,
    COUNT(*) FILTER (WHERE status = 'done')::INTEGER
  INTO v_total_tasks, v_done_tasks
  FROM public.scrum_tasks
  WHERE timeline_milestone_id = p_milestone_id;

  SELECT
    COUNT(*)::INTEGER,
    COUNT(*) FILTER (WHERE is_checked = true)::INTEGER
  INTO v_total_checks, v_checked_checks
  FROM public.timeline_bifurcation_items
  WHERE milestone_id = p_milestone_id;

  v_total_items := COALESCE(v_total_tasks, 0) + COALESCE(v_total_checks, 0);
  v_done_items := COALESCE(v_done_tasks, 0) + COALESCE(v_checked_checks, 0);

  IF v_total_items = 0 THEN
    v_pct := CASE WHEN v_milestone_status = 'completed' THEN 100 ELSE 0 END;
  ELSE
    v_pct := LEAST(
      100,
      GREATEST(0, ROUND((v_done_items::NUMERIC / v_total_items::NUMERIC) * 100)::SMALLINT)
    );
  END IF;

  UPDATE public.timeline_milestones
  SET
    progress_pct = v_pct,
    updated_at = now()
  WHERE id = p_milestone_id
    AND progress_pct IS DISTINCT FROM v_pct;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_timeline_progress_from_tasks()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public.recalculate_timeline_milestone_progress(OLD.timeline_milestone_id);
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.timeline_milestone_id IS DISTINCT FROM NEW.timeline_milestone_id THEN
    PERFORM public.recalculate_timeline_milestone_progress(OLD.timeline_milestone_id);
  END IF;

  PERFORM public.recalculate_timeline_milestone_progress(NEW.timeline_milestone_id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_timeline_progress_from_tasks ON public.scrum_tasks;
CREATE TRIGGER trg_sync_timeline_progress_from_tasks
  AFTER INSERT OR UPDATE OR DELETE ON public.scrum_tasks
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_timeline_progress_from_tasks();

CREATE OR REPLACE FUNCTION public.sync_timeline_progress_from_bifurcations()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public.recalculate_timeline_milestone_progress(OLD.milestone_id);
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.milestone_id IS DISTINCT FROM NEW.milestone_id THEN
    PERFORM public.recalculate_timeline_milestone_progress(OLD.milestone_id);
  END IF;

  PERFORM public.recalculate_timeline_milestone_progress(NEW.milestone_id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_timeline_progress_from_bifurcations ON public.timeline_bifurcation_items;
CREATE TRIGGER trg_sync_timeline_progress_from_bifurcations
  AFTER INSERT OR UPDATE OR DELETE ON public.timeline_bifurcation_items
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_timeline_progress_from_bifurcations();

-- 8. RLS Access Helpers, Baseline Lock Guard Trigger & Anonymized Historical Averages RPC
CREATE OR REPLACE FUNCTION public.has_project_timeline_access(p_project_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL OR p_project_id IS NULL THEN
    RETURN false;
  END IF;

  IF public.has_project_scrum_access(p_project_id) THEN
    RETURN true;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.timeline_milestones tm
    WHERE tm.project_id = p_project_id
      AND tm.owner_id = v_uid
  ) THEN
    RETURN true;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.timeline_bifurcation_items tb
    WHERE tb.project_id = p_project_id
      AND tb.owner_id = v_uid
  ) THEN
    RETURN true;
  END IF;

  RETURN false;
END;
$$;

CREATE OR REPLACE FUNCTION public.can_edit_timeline_baseline(p_project_id UUID)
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
BEGIN
  IF v_uid IS NULL THEN
    RETURN false;
  END IF;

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
    OR v_email IN ('jayesh@archemist.com', 'anagh@archemist.com', 'rohit@archemist.com', 'ceo@archemist.com', 'superadmin@archemist.com')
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

  IF p_project_id IS NULL THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.projects p
    WHERE p.id = p_project_id
      AND (
        p.project_manager_id = v_uid
        OR (
          v_name <> ''
          AND p.project_owner IS NOT NULL
          AND (
            LOWER(p.project_owner) LIKE '%' || v_name || '%'
            OR v_name LIKE '%' || LOWER(TRIM(p.project_owner)) || '%'
          )
        )
      )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_timeline_baseline_lock()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item_count INTEGER := 0;
BEGIN
  NEW.updated_at := now();

  IF auth.uid() IS NOT NULL AND (
    OLD.baseline_locked = true
    OR NEW.baseline_locked IS DISTINCT FROM OLD.baseline_locked
  ) THEN
    IF NEW.planned_start IS DISTINCT FROM OLD.planned_start
      OR NEW.planned_end IS DISTINCT FROM OLD.planned_end
      OR NEW.baseline_locked IS DISTINCT FROM OLD.baseline_locked
    THEN
      IF NOT public.can_edit_timeline_baseline(NEW.project_id) THEN
        RAISE EXCEPTION 'TIMELINE_BASELINE_LOCKED: Only Executives, CEO, or Project Owner may lock, unlock, or edit locked baseline dates.'
          USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  IF NEW.baseline_locked = true AND OLD.baseline_locked = false THEN
    NEW.baseline_locked_at := COALESCE(NEW.baseline_locked_at, now());
    NEW.baseline_locked_by := COALESCE(NEW.baseline_locked_by, auth.uid());
  ELSIF NEW.baseline_locked = false AND OLD.baseline_locked = true THEN
    NEW.baseline_locked_at := NULL;
    NEW.baseline_locked_by := NULL;
  END IF;

  -- Sync progress_pct to 100/0 when milestone status toggles with zero linked items
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    SELECT
      (SELECT COUNT(*) FROM public.scrum_tasks WHERE timeline_milestone_id = NEW.id)
      + (SELECT COUNT(*) FROM public.timeline_bifurcation_items WHERE milestone_id = NEW.id)
    INTO v_item_count;

    IF COALESCE(v_item_count, 0) = 0 THEN
      NEW.progress_pct := CASE WHEN NEW.status = 'completed' THEN 100 ELSE 0 END;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_timeline_baseline_lock ON public.timeline_milestones;
CREATE TRIGGER trg_guard_timeline_baseline_lock
  BEFORE UPDATE ON public.timeline_milestones
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_timeline_baseline_lock();

-- Row Level Security Policies
ALTER TABLE public.timeline_department_tracks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.timeline_template_stages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.timeline_milestones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.timeline_dependencies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.timeline_bifurcation_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.timeline_history_logs ENABLE ROW LEVEL SECURITY;

-- timeline_department_tracks
DROP POLICY IF EXISTS "timeline_tracks_select_authenticated" ON public.timeline_department_tracks;
CREATE POLICY "timeline_tracks_select_authenticated"
  ON public.timeline_department_tracks FOR SELECT TO authenticated
  USING (auth.uid() IS NOT NULL AND public.has_project_timeline_access(project_id));

DROP POLICY IF EXISTS "timeline_tracks_insert_authenticated" ON public.timeline_department_tracks;
CREATE POLICY "timeline_tracks_insert_authenticated"
  ON public.timeline_department_tracks FOR INSERT TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL AND public.has_project_timeline_access(project_id));

DROP POLICY IF EXISTS "timeline_tracks_update_authenticated" ON public.timeline_department_tracks;
CREATE POLICY "timeline_tracks_update_authenticated"
  ON public.timeline_department_tracks FOR UPDATE TO authenticated
  USING (auth.uid() IS NOT NULL AND public.has_project_timeline_access(project_id))
  WITH CHECK (auth.uid() IS NOT NULL AND public.has_project_timeline_access(project_id));

DROP POLICY IF EXISTS "timeline_tracks_delete_authenticated" ON public.timeline_department_tracks;
CREATE POLICY "timeline_tracks_delete_authenticated"
  ON public.timeline_department_tracks FOR DELETE TO authenticated
  USING (auth.uid() IS NOT NULL AND public.has_project_timeline_access(project_id));

-- timeline_template_stages (Global studio catalog)
DROP POLICY IF EXISTS "timeline_templates_select_authenticated" ON public.timeline_template_stages;
CREATE POLICY "timeline_templates_select_authenticated"
  ON public.timeline_template_stages FOR SELECT TO authenticated
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "timeline_templates_manage_exec" ON public.timeline_template_stages;
CREATE POLICY "timeline_templates_manage_exec"
  ON public.timeline_template_stages FOR ALL TO authenticated
  USING (auth.uid() IS NOT NULL AND public.can_edit_timeline_baseline(NULL))
  WITH CHECK (auth.uid() IS NOT NULL AND public.can_edit_timeline_baseline(NULL));

-- timeline_milestones
DROP POLICY IF EXISTS "timeline_milestones_select_authenticated" ON public.timeline_milestones;
CREATE POLICY "timeline_milestones_select_authenticated"
  ON public.timeline_milestones FOR SELECT TO authenticated
  USING (auth.uid() IS NOT NULL AND public.has_project_timeline_access(project_id));

DROP POLICY IF EXISTS "timeline_milestones_insert_authenticated" ON public.timeline_milestones;
CREATE POLICY "timeline_milestones_insert_authenticated"
  ON public.timeline_milestones FOR INSERT TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL AND public.has_project_timeline_access(project_id));

DROP POLICY IF EXISTS "timeline_milestones_update_authenticated" ON public.timeline_milestones;
CREATE POLICY "timeline_milestones_update_authenticated"
  ON public.timeline_milestones FOR UPDATE TO authenticated
  USING (auth.uid() IS NOT NULL AND public.has_project_timeline_access(project_id))
  WITH CHECK (auth.uid() IS NOT NULL AND public.has_project_timeline_access(project_id));

DROP POLICY IF EXISTS "timeline_milestones_delete_authenticated" ON public.timeline_milestones;
CREATE POLICY "timeline_milestones_delete_authenticated"
  ON public.timeline_milestones FOR DELETE TO authenticated
  USING (auth.uid() IS NOT NULL AND public.has_project_timeline_access(project_id));

-- timeline_dependencies
DROP POLICY IF EXISTS "timeline_dependencies_select_authenticated" ON public.timeline_dependencies;
CREATE POLICY "timeline_dependencies_select_authenticated"
  ON public.timeline_dependencies FOR SELECT TO authenticated
  USING (auth.uid() IS NOT NULL AND public.has_project_timeline_access(project_id));

DROP POLICY IF EXISTS "timeline_dependencies_insert_authenticated" ON public.timeline_dependencies;
CREATE POLICY "timeline_dependencies_insert_authenticated"
  ON public.timeline_dependencies FOR INSERT TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL AND public.has_project_timeline_access(project_id));

DROP POLICY IF EXISTS "timeline_dependencies_update_authenticated" ON public.timeline_dependencies;
CREATE POLICY "timeline_dependencies_update_authenticated"
  ON public.timeline_dependencies FOR UPDATE TO authenticated
  USING (auth.uid() IS NOT NULL AND public.has_project_timeline_access(project_id))
  WITH CHECK (auth.uid() IS NOT NULL AND public.has_project_timeline_access(project_id));

DROP POLICY IF EXISTS "timeline_dependencies_delete_authenticated" ON public.timeline_dependencies;
CREATE POLICY "timeline_dependencies_delete_authenticated"
  ON public.timeline_dependencies FOR DELETE TO authenticated
  USING (auth.uid() IS NOT NULL AND public.has_project_timeline_access(project_id));

-- timeline_bifurcation_items
DROP POLICY IF EXISTS "timeline_bifurcations_select_authenticated" ON public.timeline_bifurcation_items;
CREATE POLICY "timeline_bifurcations_select_authenticated"
  ON public.timeline_bifurcation_items FOR SELECT TO authenticated
  USING (auth.uid() IS NOT NULL AND public.has_project_timeline_access(project_id));

DROP POLICY IF EXISTS "timeline_bifurcations_insert_authenticated" ON public.timeline_bifurcation_items;
CREATE POLICY "timeline_bifurcations_insert_authenticated"
  ON public.timeline_bifurcation_items FOR INSERT TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL AND public.has_project_timeline_access(project_id));

DROP POLICY IF EXISTS "timeline_bifurcations_update_authenticated" ON public.timeline_bifurcation_items;
CREATE POLICY "timeline_bifurcations_update_authenticated"
  ON public.timeline_bifurcation_items FOR UPDATE TO authenticated
  USING (auth.uid() IS NOT NULL AND public.has_project_timeline_access(project_id))
  WITH CHECK (auth.uid() IS NOT NULL AND public.has_project_timeline_access(project_id));

DROP POLICY IF EXISTS "timeline_bifurcations_delete_authenticated" ON public.timeline_bifurcation_items;
CREATE POLICY "timeline_bifurcations_delete_authenticated"
  ON public.timeline_bifurcation_items FOR DELETE TO authenticated
  USING (auth.uid() IS NOT NULL AND public.has_project_timeline_access(project_id));

-- timeline_history_logs
DROP POLICY IF EXISTS "timeline_history_select_authenticated" ON public.timeline_history_logs;
CREATE POLICY "timeline_history_select_authenticated"
  ON public.timeline_history_logs FOR SELECT TO authenticated
  USING (
    auth.uid() IS NOT NULL AND (
      public.can_edit_timeline_baseline(project_id)
      OR (project_id IS NOT NULL AND public.has_project_timeline_access(project_id))
    )
  );

DROP POLICY IF EXISTS "timeline_history_insert_authenticated" ON public.timeline_history_logs;
CREATE POLICY "timeline_history_insert_authenticated"
  ON public.timeline_history_logs FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() IS NOT NULL AND (
      public.can_edit_timeline_baseline(project_id)
      OR (project_id IS NOT NULL AND public.has_project_timeline_access(project_id))
    )
  );

DROP POLICY IF EXISTS "timeline_history_update_authenticated" ON public.timeline_history_logs;
CREATE POLICY "timeline_history_update_authenticated"
  ON public.timeline_history_logs FOR UPDATE TO authenticated
  USING (
    auth.uid() IS NOT NULL AND (
      public.can_edit_timeline_baseline(project_id)
      OR (project_id IS NOT NULL AND public.has_project_timeline_access(project_id))
    )
  )
  WITH CHECK (
    auth.uid() IS NOT NULL AND (
      public.can_edit_timeline_baseline(project_id)
      OR (project_id IS NOT NULL AND public.has_project_timeline_access(project_id))
    )
  );

DROP POLICY IF EXISTS "timeline_history_delete_authenticated" ON public.timeline_history_logs;
CREATE POLICY "timeline_history_delete_authenticated"
  ON public.timeline_history_logs FOR DELETE TO authenticated
  USING (auth.uid() IS NOT NULL AND public.can_edit_timeline_baseline(project_id));

-- Anonymized studio-wide historical averages RPC for template seeding
CREATE OR REPLACE FUNCTION public.get_timeline_stage_historical_averages()
RETURNS TABLE (
  track_key TEXT,
  stage_code TEXT,
  sample_count BIGINT,
  avg_planned_duration_days NUMERIC,
  avg_actual_duration_days NUMERIC,
  avg_variance_days NUMERIC,
  top_delay_owner_dept TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    h.track_key,
    h.stage_code,
    COUNT(*)::BIGINT AS sample_count,
    ROUND(AVG(h.planned_duration_days)::NUMERIC, 1) AS avg_planned_duration_days,
    ROUND(AVG(h.actual_duration_days)::NUMERIC, 1) AS avg_actual_duration_days,
    ROUND(AVG(h.variance_days)::NUMERIC, 1) AS avg_variance_days,
    (
      ARRAY_AGG(h.delay_owner_dept ORDER BY h.logged_at DESC)
        FILTER (WHERE h.delay_owner_dept IS NOT NULL AND h.variance_days > 0)
    )[1] AS top_delay_owner_dept
  FROM public.timeline_history_logs h
  WHERE h.stage_code IS NOT NULL
  GROUP BY h.track_key, h.stage_code;
$$;

GRANT EXECUTE ON FUNCTION public.get_timeline_stage_historical_averages() TO authenticated;

-- 9. Supabase Realtime Publication & Full Replica Identity
ALTER TABLE public.timeline_department_tracks REPLICA IDENTITY FULL;
ALTER TABLE public.timeline_milestones REPLICA IDENTITY FULL;
ALTER TABLE public.timeline_dependencies REPLICA IDENTITY FULL;
ALTER TABLE public.timeline_bifurcation_items REPLICA IDENTITY FULL;

DO $$
DECLARE
  v_table TEXT;
  v_tables TEXT[] := ARRAY[
    'timeline_department_tracks',
    'timeline_milestones',
    'timeline_dependencies',
    'timeline_bifurcation_items'
  ];
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH v_table IN ARRAY v_tables LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = v_table
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_table);
      END IF;
    END LOOP;
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Realtime publication update skipped: %', SQLERRM;
END $$;

NOTIFY pgrst, 'reload schema';
