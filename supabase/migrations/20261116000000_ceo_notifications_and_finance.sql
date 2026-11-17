-- CEO Real-Time Notification Stream & Finance Governance Audit Migration
-- Supports live notifications triggered from Finance, Budget, Bank Balance, Quotations & Custom Modules

CREATE TABLE IF NOT EXISTS public.ceo_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_module TEXT NOT NULL DEFAULT 'FINANCE',
  event_type TEXT NOT NULL DEFAULT 'UPDATE',
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info',
  actor_name TEXT,
  actor_email TEXT,
  project_name TEXT,
  metadata JSONB DEFAULT '{}'::jsonb,
  is_read BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ceo_notifications_source ON public.ceo_notifications (source_module, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ceo_notifications_unread ON public.ceo_notifications (is_read, created_at DESC);

ALTER TABLE public.ceo_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Enable authenticated read for ceo_notifications" ON public.ceo_notifications;
CREATE POLICY "Enable authenticated read for ceo_notifications" ON public.ceo_notifications
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Enable authenticated insert for ceo_notifications" ON public.ceo_notifications;
CREATE POLICY "Enable authenticated insert for ceo_notifications" ON public.ceo_notifications
  FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Enable authenticated update for ceo_notifications" ON public.ceo_notifications;
CREATE POLICY "Enable authenticated update for ceo_notifications" ON public.ceo_notifications
  FOR UPDATE TO authenticated USING (true);

-- Add table to Supabase Realtime publication safely
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND tablename = 'ceo_notifications'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.ceo_notifications;
    END IF;
  END IF;
END $$;
