-- ============================================================================
-- Studio Notes Module: Tables, FTS Search Vector, Triggers, RLS & Storage
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  owner_name text NOT NULL DEFAULT '',
  title text NOT NULL DEFAULT 'Untitled Note',
  note_type text NOT NULL DEFAULT 'Design' CHECK (note_type IN ('MOM', 'Site', 'Client', 'Vendor', 'Design', 'Finance', 'Blocker')),
  visibility text NOT NULL DEFAULT 'team' CHECK (visibility IN ('private', 'team', 'project')),
  is_pinned boolean NOT NULL DEFAULT false,
  is_archived boolean NOT NULL DEFAULT false,
  project_id uuid NULL,
  project_name text NULL,
  content_json jsonb NOT NULL DEFAULT '{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb,
  content_text text NOT NULL DEFAULT '',
  search_vector tsvector GENERATED ALWAYS AS (
    to_tsvector(
      'english',
      coalesce(title, '') || ' ' || coalesce(content_text, '') || ' ' || coalesce(project_name, '')
    )
  ) STORED,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notes_search_vector ON public.notes USING GIN (search_vector);
CREATE INDEX IF NOT EXISTS idx_notes_owner_updated ON public.notes (owner_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_notes_project ON public.notes (project_id) WHERE project_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_notes_type ON public.notes (note_type);

CREATE TABLE IF NOT EXISTS public.note_tags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  note_id uuid NOT NULL REFERENCES public.notes(id) ON DELETE CASCADE,
  tag text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (note_id, tag)
);

CREATE TABLE IF NOT EXISTS public.note_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  note_id uuid NOT NULL REFERENCES public.notes(id) ON DELETE CASCADE,
  entity_type text NOT NULL CHECK (entity_type IN ('project', 'vendor', 'client', 'task', 'gfc_revision', 'note')),
  entity_id text NOT NULL,
  entity_label text NOT NULL DEFAULT '',
  entity_meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (note_id, entity_type, entity_id)
);

CREATE INDEX IF NOT EXISTS idx_note_links_entity ON public.note_links (entity_type, entity_id);

CREATE TABLE IF NOT EXISTS public.note_action_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  note_id uuid NOT NULL REFERENCES public.notes(id) ON DELETE CASCADE,
  item_key text NOT NULL,
  title text NOT NULL,
  is_completed boolean NOT NULL DEFAULT false,
  assignee_id uuid NULL,
  assignee_name text NULL,
  due_date date NULL,
  task_id text NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (note_id, item_key)
);

CREATE INDEX IF NOT EXISTS idx_note_action_items_note ON public.note_action_items (note_id, sort_order ASC);

CREATE TABLE IF NOT EXISTS public.note_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  note_id uuid NOT NULL REFERENCES public.notes(id) ON DELETE CASCADE,
  uploaded_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('photo', 'voice', 'file')),
  file_name text NOT NULL,
  mime_type text NOT NULL DEFAULT 'application/octet-stream',
  byte_size bigint NOT NULL DEFAULT 0,
  storage_path text NOT NULL,
  public_url text NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.note_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  note_id uuid NOT NULL REFERENCES public.notes(id) ON DELETE CASCADE,
  editor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  editor_name text NOT NULL DEFAULT '',
  title text NOT NULL,
  content_json jsonb NOT NULL,
  content_text text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_note_versions_note ON public.note_versions (note_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.note_activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  note_id uuid NOT NULL REFERENCES public.notes(id) ON DELETE CASCADE,
  actor_id uuid NULL,
  actor_name text NOT NULL DEFAULT '',
  action text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_note_activity_logs_note ON public.note_activity_logs (note_id, created_at DESC);

-- Auto-touch updated_at
CREATE OR REPLACE FUNCTION public.touch_notes_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notes_updated_at ON public.notes;
CREATE TRIGGER trg_notes_updated_at
  BEFORE UPDATE ON public.notes
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_notes_updated_at();

-- Helper verifying caller can access a note without exposing private notes
CREATE OR REPLACE FUNCTION public.can_user_read_note(p_note_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.notes n
    WHERE n.id = p_note_id
      AND (
        n.owner_id = auth.uid()
        OR (auth.uid() IS NOT NULL AND n.visibility IN ('team', 'project'))
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.can_user_edit_note(p_note_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.notes n
    WHERE n.id = p_note_id
      AND (
        n.owner_id = auth.uid()
        OR (auth.uid() IS NOT NULL AND n.visibility IN ('team', 'project'))
      )
  );
$$;

-- RLS Policies
ALTER TABLE public.notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.note_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.note_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.note_action_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.note_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.note_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.note_activity_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Notes read own or shared" ON public.notes;
CREATE POLICY "Notes read own or shared"
  ON public.notes FOR SELECT
  USING (
    owner_id = auth.uid()
    OR (auth.uid() IS NOT NULL AND visibility IN ('team', 'project'))
  );

DROP POLICY IF EXISTS "Notes insert own" ON public.notes;
CREATE POLICY "Notes insert own"
  ON public.notes FOR INSERT
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS "Notes update own or shared" ON public.notes;
CREATE POLICY "Notes update own or shared"
  ON public.notes FOR UPDATE
  USING (
    owner_id = auth.uid()
    OR (auth.uid() IS NOT NULL AND visibility IN ('team', 'project'))
  )
  WITH CHECK (
    owner_id = auth.uid()
    OR (auth.uid() IS NOT NULL AND visibility IN ('team', 'project'))
  );

DROP POLICY IF EXISTS "Notes delete own only" ON public.notes;
CREATE POLICY "Notes delete own only"
  ON public.notes FOR DELETE
  USING (owner_id = auth.uid());

DROP POLICY IF EXISTS "Note tags policy" ON public.note_tags;
CREATE POLICY "Note tags policy"
  ON public.note_tags FOR ALL
  USING (public.can_user_read_note(note_id))
  WITH CHECK (public.can_user_edit_note(note_id));

DROP POLICY IF EXISTS "Note links policy" ON public.note_links;
CREATE POLICY "Note links policy"
  ON public.note_links FOR ALL
  USING (public.can_user_read_note(note_id))
  WITH CHECK (public.can_user_edit_note(note_id));

DROP POLICY IF EXISTS "Note action items policy" ON public.note_action_items;
CREATE POLICY "Note action items policy"
  ON public.note_action_items FOR ALL
  USING (public.can_user_read_note(note_id))
  WITH CHECK (public.can_user_edit_note(note_id));

DROP POLICY IF EXISTS "Note attachments policy" ON public.note_attachments;
CREATE POLICY "Note attachments policy"
  ON public.note_attachments FOR ALL
  USING (public.can_user_read_note(note_id))
  WITH CHECK (public.can_user_edit_note(note_id));

DROP POLICY IF EXISTS "Note versions policy" ON public.note_versions;
CREATE POLICY "Note versions policy"
  ON public.note_versions FOR ALL
  USING (public.can_user_read_note(note_id))
  WITH CHECK (public.can_user_edit_note(note_id));

DROP POLICY IF EXISTS "Note activity logs policy" ON public.note_activity_logs;
CREATE POLICY "Note activity logs policy"
  ON public.note_activity_logs FOR ALL
  USING (public.can_user_read_note(note_id))
  WITH CHECK (public.can_user_edit_note(note_id));

-- Storage bucket for compressed photos & voice memos
INSERT INTO storage.buckets (id, name, public)
VALUES ('note-attachments', 'note-attachments', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Authenticated read note attachments" ON storage.objects;
CREATE POLICY "Authenticated read note attachments"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'note-attachments' AND auth.role() = 'authenticated');

DROP POLICY IF EXISTS "Authenticated upload note attachments" ON storage.objects;
CREATE POLICY "Authenticated upload note attachments"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'note-attachments' AND auth.role() = 'authenticated');

DROP POLICY IF EXISTS "Owner delete note attachments" ON storage.objects;
CREATE POLICY "Owner delete note attachments"
  ON storage.objects FOR DELETE
  USING (bucket_id = 'note-attachments' AND auth.uid() = owner);
