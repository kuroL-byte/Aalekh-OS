-- Private per-user personal notes for employees (strictly protected by RLS)
CREATE TABLE IF NOT EXISTS public.employee_personal_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT '',
  content text NOT NULL DEFAULT '',
  is_pinned boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_employee_personal_notes_user_order
  ON public.employee_personal_notes (user_id, is_pinned DESC, updated_at DESC);

ALTER TABLE public.employee_personal_notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can select own personal notes" ON public.employee_personal_notes;
CREATE POLICY "Users can select own personal notes"
  ON public.employee_personal_notes
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own personal notes" ON public.employee_personal_notes;
CREATE POLICY "Users can insert own personal notes"
  ON public.employee_personal_notes
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own personal notes" ON public.employee_personal_notes;
CREATE POLICY "Users can update own personal notes"
  ON public.employee_personal_notes
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own personal notes" ON public.employee_personal_notes;
CREATE POLICY "Users can delete own personal notes"
  ON public.employee_personal_notes
  FOR DELETE
  USING (auth.uid() = user_id);
