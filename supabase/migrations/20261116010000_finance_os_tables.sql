-- Archemist Studio OS v2: Live Finance OS Schema Migration
-- Tables: project_budgets, finance_invoices, finance_expenses, payroll_records
-- Also ensures `has_unread_ceo_update` & `last_updated_at` exist on `projects` and `ceo_pipeline_projects`

CREATE TABLE IF NOT EXISTS public.project_budgets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id TEXT NOT NULL UNIQUE,
  project_name TEXT,
  project_code TEXT,
  company_name TEXT,
  total_sanctioned_budget NUMERIC NOT NULL DEFAULT 0,
  allocated_material_budget NUMERIC NOT NULL DEFAULT 0,
  allocated_labour_budget NUMERIC NOT NULL DEFAULT 0,
  excel_income_data JSONB DEFAULT '[]'::jsonb,
  excel_expense_data JSONB DEFAULT '[]'::jsonb,
  updated_by TEXT,
  updated_at TIMESTAMPTZ DEFAULT now(),
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.finance_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id TEXT NOT NULL,
  project_name TEXT,
  invoice_number TEXT NOT NULL,
  client_name TEXT,
  amount NUMERIC NOT NULL DEFAULT 0,
  gst_amount NUMERIC NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Pending',
  priority TEXT NOT NULL DEFAULT 'Important',
  invoice_date DATE DEFAULT CURRENT_DATE,
  notes TEXT,
  created_by TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.finance_expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id TEXT NOT NULL,
  project_name TEXT,
  particular TEXT NOT NULL,
  vendor_name TEXT,
  category TEXT NOT NULL DEFAULT 'Material',
  amount NUMERIC NOT NULL DEFAULT 0,
  gst_amount NUMERIC NOT NULL DEFAULT 0,
  tds_amount NUMERIC NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Paid',
  priority TEXT NOT NULL DEFAULT 'Important',
  expense_date DATE DEFAULT CURRENT_DATE,
  remarks TEXT,
  created_by TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.payroll_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payroll_month INTEGER,
  payroll_year INTEGER,
  month TEXT,
  email TEXT,
  user_id TEXT,
  full_name TEXT,
  base_salary NUMERIC NOT NULL DEFAULT 0,
  present_days NUMERIC DEFAULT 25,
  half_days NUMERIC DEFAULT 0,
  absent_days NUMERIC DEFAULT 0,
  paid_leaves NUMERIC DEFAULT 0,
  overtime_hours NUMERIC DEFAULT 0,
  ot_bonus_amount NUMERIC DEFAULT 0,
  deductions_amount NUMERIC DEFAULT 0,
  net_payable NUMERIC NOT NULL DEFAULT 0,
  status TEXT DEFAULT 'DRAFT',
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Add CEO bubble-up update tracking columns to projects and ceo_pipeline_projects
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'projects') THEN
    ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS last_updated_at TIMESTAMPTZ DEFAULT now();
    ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS has_unread_ceo_update BOOLEAN DEFAULT false;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'ceo_pipeline_projects') THEN
    ALTER TABLE public.ceo_pipeline_projects ADD COLUMN IF NOT EXISTS last_updated_at TIMESTAMPTZ DEFAULT now();
    ALTER TABLE public.ceo_pipeline_projects ADD COLUMN IF NOT EXISTS has_unread_ceo_update BOOLEAN DEFAULT false;
  END IF;
END $$;

-- Indexes
CREATE INDEX IF NOT EXISTS idx_project_budgets_project_id ON public.project_budgets (project_id);
CREATE INDEX IF NOT EXISTS idx_finance_invoices_project_id ON public.finance_invoices (project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_finance_expenses_project_id ON public.finance_expenses (project_id, created_at DESC);

-- Enable Row Level Security
ALTER TABLE public.project_budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payroll_records ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Enable authenticated access for project_budgets" ON public.project_budgets;
CREATE POLICY "Enable authenticated access for project_budgets" ON public.project_budgets
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Enable authenticated access for finance_invoices" ON public.finance_invoices;
CREATE POLICY "Enable authenticated access for finance_invoices" ON public.finance_invoices
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Enable authenticated access for finance_expenses" ON public.finance_expenses;
CREATE POLICY "Enable authenticated access for finance_expenses" ON public.finance_expenses
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Enable authenticated access for payroll_records" ON public.payroll_records;
CREATE POLICY "Enable authenticated access for payroll_records" ON public.payroll_records
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Enable Supabase Realtime for Finance tables
DO $$
DECLARE
  tbl TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH tbl IN ARRAY ARRAY['project_budgets', 'finance_invoices', 'finance_expenses', 'payroll_records']
    LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND tablename = tbl
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
      END IF;
    END LOOP;
  END IF;
END $$;
