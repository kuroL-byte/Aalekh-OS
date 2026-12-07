-- Finance Project Expense Staging, Verification & Manual Income Tables
-- Standard 6-column Expense Excel uploads + Finance Head / CEO sign-off + Manual Project Income

CREATE TABLE IF NOT EXISTS public.finance_expense_uploads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  file_url TEXT,
  uploaded_by UUID NOT NULL,
  uploaded_by_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending_verification',
  row_count INTEGER NOT NULL DEFAULT 0,
  total_amount NUMERIC NOT NULL DEFAULT 0,
  verified_by UUID,
  verified_by_name TEXT,
  verified_at TIMESTAMPTZ,
  rejection_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.finance_expense_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  upload_id UUID NOT NULL REFERENCES public.finance_expense_uploads(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  sr_no INTEGER NOT NULL DEFAULT 1,
  party_name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Material',
  description TEXT NOT NULL DEFAULT '',
  paid_amount NUMERIC NOT NULL DEFAULT 0,
  remarks TEXT NOT NULL DEFAULT '',
  is_committed BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.finance_project_income (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  entry_date DATE NOT NULL DEFAULT CURRENT_DATE,
  title TEXT NOT NULL,
  amount NUMERIC NOT NULL DEFAULT 0,
  payment_mode TEXT NOT NULL DEFAULT 'Bank Transfer',
  reference_no TEXT NOT NULL DEFAULT '',
  remarks TEXT NOT NULL DEFAULT '',
  recorded_by UUID NOT NULL,
  recorded_by_name TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_finance_exp_uploads_project ON public.finance_expense_uploads (project_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_finance_exp_items_upload ON public.finance_expense_items (upload_id, sr_no ASC);
CREATE INDEX IF NOT EXISTS idx_finance_exp_items_committed ON public.finance_expense_items (project_id, is_committed);
CREATE INDEX IF NOT EXISTS idx_finance_proj_income_project ON public.finance_project_income (project_id, entry_date DESC);

ALTER TABLE public.finance_expense_uploads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_expense_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_project_income ENABLE ROW LEVEL SECURITY;
