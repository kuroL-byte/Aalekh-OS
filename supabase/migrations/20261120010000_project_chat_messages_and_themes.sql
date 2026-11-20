-- Inter-Departmental Project Chat Messages & Per-User Color Theme Preferences

CREATE TABLE IF NOT EXISTS public.project_chat_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id TEXT NOT NULL,
  project_name TEXT,
  sender_id TEXT,
  sender_name TEXT NOT NULL,
  sender_email TEXT,
  sender_department TEXT DEFAULT 'Studio',
  message_type TEXT NOT NULL DEFAULT 'note', -- 'note' | 'ceo_directive' | 'task_assigned'
  content TEXT NOT NULL,
  bubble_color TEXT DEFAULT '#10b981',
  task_payload JSONB DEFAULT '{}'::jsonb,
  attachments JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.project_chat_messages
  ADD COLUMN IF NOT EXISTS attachments JSONB DEFAULT '[]'::jsonb;

CREATE INDEX IF NOT EXISTS idx_project_chat_messages_project_created
  ON public.project_chat_messages (project_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_project_chat_messages_created_desc
  ON public.project_chat_messages (created_at DESC);

ALTER TABLE public.project_chat_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Enable authenticated read for project_chat_messages" ON public.project_chat_messages;
CREATE POLICY "Enable authenticated read for project_chat_messages" ON public.project_chat_messages
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Enable authenticated insert for project_chat_messages" ON public.project_chat_messages;
CREATE POLICY "Enable authenticated insert for project_chat_messages" ON public.project_chat_messages
  FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Enable authenticated update for project_chat_messages" ON public.project_chat_messages;
CREATE POLICY "Enable authenticated update for project_chat_messages" ON public.project_chat_messages
  FOR UPDATE TO authenticated USING (true);

DROP POLICY IF EXISTS "Enable authenticated delete for project_chat_messages" ON public.project_chat_messages;
CREATE POLICY "Enable authenticated delete for project_chat_messages" ON public.project_chat_messages
  FOR DELETE TO authenticated USING (true);

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS chat_bubble_color TEXT DEFAULT '#10b981';

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS chat_room_theme TEXT DEFAULT '#0c1938';

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND tablename = 'project_chat_messages'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.project_chat_messages;
    END IF;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
