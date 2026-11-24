import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { readCloudJson, writeCloudJson } from '@/lib/cloudStorage';
import { isExecutiveRole } from '@/lib/projectAccess';
import { ALLOWED_BANKS } from '@/lib/finance/financeData';

const FINANCE_STATE_FILE = 'finance_state.json';

export interface BankRecord {
  id: string;
  srNo: number;
  bankName: string;
  amount: number;
  credit: number;
  debit: number;
}

export interface FinanceCloudState {
  bankRecords: BankRecord[];
  transactionHistory: Record<string, unknown>[];
  budgetIncomes: Record<string, unknown>[];
  budgetExpenses: Record<string, unknown>[];
  updatedAt: string;
  updatedBy?: string;
}

function buildDefaultBankRecords(): BankRecord[] {
  return ALLOWED_BANKS.map((bank, idx) => ({
    id: bank.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
    srNo: idx + 1,
    bankName: bank,
    amount: 0,
    credit: 0,
    debit: 0,
  }));
}

function normalizeBankRecords(raw: unknown): BankRecord[] {
  const existing = Array.isArray(raw) ? raw : [];
  const byName = new Map<string, Record<string, unknown>>();
  for (const item of existing) {
    if (item && typeof item === 'object') {
      const rec = item as Record<string, unknown>;
      const key = String(rec.bankName || rec.name || '').trim();
      if (key) byName.set(key, rec);
    }
  }

  return ALLOWED_BANKS.map((bank, idx) => {
    const found = byName.get(bank);
    const id =
      found && typeof found.id === 'string' && found.id
        ? found.id
        : bank.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return {
      id,
      srNo: Number(found?.srNo) || idx + 1,
      bankName: bank,
      amount: Number(found?.amount) || 0,
      credit: Number(found?.credit) || 0,
      debit: Number(found?.debit) || 0,
    };
  });
}

function ensureValidState(raw: unknown): FinanceCloudState {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    bankRecords: normalizeBankRecords(obj.bankRecords),
    transactionHistory: Array.isArray(obj.transactionHistory)
      ? (obj.transactionHistory as Record<string, unknown>[])
      : [],
    budgetIncomes: Array.isArray(obj.budgetIncomes)
      ? (obj.budgetIncomes as Record<string, unknown>[])
      : [],
    budgetExpenses: Array.isArray(obj.budgetExpenses)
      ? (obj.budgetExpenses as Record<string, unknown>[])
      : [],
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : new Date().toISOString(),
    updatedBy: typeof obj.updatedBy === 'string' ? obj.updatedBy : undefined,
  };
}

async function verifyFinanceActor(actorId: string): Promise<{ allowed: boolean; error?: string }> {
  if (!actorId) return { allowed: true };

  const supabaseAdmin = getSupabaseAdmin();
  const { data: actor } = await supabaseAdmin
    .from('user_profiles')
    .select('id, full_name, email, department, role_title, designation')
    .eq('id', actorId)
    .maybeSingle();

  if (!actor) return { allowed: true };

  const dept = String(actor.department || '').toLowerCase().trim();
  const role = String(actor.role_title || '').toLowerCase().trim();
  const isFinanceMember =
    dept.includes('finance') ||
    dept.includes('account') ||
    dept.includes('admin') ||
    role.includes('finance') ||
    role.includes('account');

  const allowed =
    isFinanceMember ||
    isExecutiveRole(
      actor.department,
      actor.role_title,
      actor.designation,
      actor.email,
      actor.full_name
    );

  if (!allowed) {
    return {
      allowed: false,
      error: 'Insufficient permissions to modify Finance OS records.',
    };
  }

  return { allowed: true };
}

/**
 * GET /api/finance/state
 * Returns the shared Finance OS bank balances, transaction history, and budget tracker arrays.
 */
export async function GET() {
  try {
    const raw = await readCloudJson<FinanceCloudState | null>(FINANCE_STATE_FILE, null);
    const state = raw
      ? ensureValidState(raw)
      : {
          bankRecords: buildDefaultBankRecords(),
          transactionHistory: [],
          budgetIncomes: [],
          budgetExpenses: [],
          updatedAt: new Date().toISOString(),
        };

    return NextResponse.json({ success: true, state });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load Finance state';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

async function handleFinanceMutation(req: NextRequest) {
  try {
    const body = await req.json();
    const action = String(body?.action || '').trim();
    const actorId = String(body?.actorId || '').trim();
    const actorName = String(body?.actorName || '').trim();
    const payload = (body?.payload || {}) as Record<string, unknown>;

    if (!action) {
      return NextResponse.json({ success: false, error: 'Missing finance action.' }, { status: 400 });
    }

    const authCheck = await verifyFinanceActor(actorId);
    if (!authCheck.allowed) {
      return NextResponse.json({ success: false, error: authCheck.error }, { status: 403 });
    }

    const supabaseAdmin = getSupabaseAdmin();

    if (action === 'save_bank_and_budget') {
      const currentRaw = await readCloudJson<FinanceCloudState | null>(FINANCE_STATE_FILE, null);
      const current = ensureValidState(currentRaw);

      const nextState: FinanceCloudState = {
        bankRecords:
          payload.bankRecords !== undefined
            ? normalizeBankRecords(payload.bankRecords)
            : current.bankRecords,
        transactionHistory: Array.isArray(payload.transactionHistory)
          ? (payload.transactionHistory as Record<string, unknown>[])
          : current.transactionHistory,
        budgetIncomes: Array.isArray(payload.budgetIncomes)
          ? (payload.budgetIncomes as Record<string, unknown>[])
          : current.budgetIncomes,
        budgetExpenses: Array.isArray(payload.budgetExpenses)
          ? (payload.budgetExpenses as Record<string, unknown>[])
          : current.budgetExpenses,
        updatedAt: new Date().toISOString(),
        updatedBy: actorName || current.updatedBy,
      };

      await writeCloudJson(FINANCE_STATE_FILE, nextState);
      return NextResponse.json({ success: true, state: nextState });
    }

    if (action === 'upsert_project_budget') {
      const projectId = String(payload.project_id || '').trim();
      const projectName = String(payload.project_name || '').trim();

      if (!projectId || !projectName) {
        return NextResponse.json(
          { success: false, error: 'Missing project_id or project_name.' },
          { status: 400 }
        );
      }

      // Strictly whitelist verified live public.project_budgets columns
      const budgetRow: Record<string, unknown> = {
        project_id: projectId,
        project_name: projectName,
        client_name: payload.client_name ? String(payload.client_name) : null,
        status: payload.status ? String(payload.status) : 'Active',
        total_sanctioned_budget: Number(payload.total_sanctioned_budget) || 0,
        allocated_material_budget: Number(payload.allocated_material_budget) || 0,
        allocated_labour_budget: Number(payload.allocated_labour_budget) || 0,
        total_spent: Number(payload.total_spent) || 0,
        total_invoiced_to_client: Number(payload.total_invoiced_to_client) || 0,
        total_received_from_client: Number(payload.total_received_from_client) || 0,
        excel_income_data: Array.isArray(payload.excel_income_data) ? payload.excel_income_data : [],
        excel_expense_data: Array.isArray(payload.excel_expense_data) ? payload.excel_expense_data : [],
        updated_at: new Date().toISOString(),
      };

      const { data: existing, error: findErr } = await supabaseAdmin
        .from('project_budgets')
        .select('id')
        .eq('project_id', projectId)
        .maybeSingle();

      if (findErr) {
        return NextResponse.json({ success: false, error: findErr.message }, { status: 400 });
      }

      const query = existing?.id
        ? supabaseAdmin
            .from('project_budgets')
            .update(budgetRow)
            .eq('id', existing.id)
            .select('*')
            .single()
        : supabaseAdmin.from('project_budgets').insert([budgetRow]).select('*').single();

      const { data, error } = await query;
      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 400 });
      }

      return NextResponse.json({ success: true, budget: data });
    }

    if (action === 'create_invoice') {
      const invoiceRow = {
        project_id: String(payload.project_id || ''),
        project_name: String(payload.project_name || ''),
        invoice_number: String(payload.invoice_number || '').trim(),
        client_name: payload.client_name ? String(payload.client_name) : null,
        amount: Number(payload.amount) || 0,
        gst_amount: Number(payload.gst_amount) || 0,
        status: String(payload.status || 'Pending'),
        priority: String(payload.priority || 'Moderate'),
        invoice_date: payload.invoice_date ? String(payload.invoice_date) : new Date().toISOString().slice(0, 10),
        notes: payload.notes ? String(payload.notes) : null,
        created_by: payload.created_by ? String(payload.created_by) : actorName || null,
      };

      if (!invoiceRow.project_id || !invoiceRow.invoice_number) {
        return NextResponse.json(
          { success: false, error: 'Project ID and Invoice Number are required.' },
          { status: 400 }
        );
      }

      const { data, error } = await supabaseAdmin
        .from('finance_invoices')
        .insert([invoiceRow])
        .select('*')
        .single();

      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 400 });
      }

      return NextResponse.json({ success: true, invoice: data });
    }

    if (action === 'update_invoice_status') {
      const id = String(payload.id || '').trim();
      const status = String(payload.status || '').trim();
      if (!id || !status) {
        return NextResponse.json({ success: false, error: 'Missing invoice id or status.' }, { status: 400 });
      }

      const { data, error } = await supabaseAdmin
        .from('finance_invoices')
        .update({ status })
        .eq('id', id)
        .select('*')
        .single();

      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 400 });
      }

      return NextResponse.json({ success: true, invoice: data });
    }

    if (action === 'delete_invoice') {
      const id = String(payload.id || '').trim();
      if (!id) {
        return NextResponse.json({ success: false, error: 'Missing invoice id.' }, { status: 400 });
      }

      const { error } = await supabaseAdmin.from('finance_invoices').delete().eq('id', id);
      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 400 });
      }

      return NextResponse.json({ success: true });
    }

    if (action === 'create_expense') {
      const expenseRow = {
        project_id: String(payload.project_id || ''),
        project_name: String(payload.project_name || ''),
        particular: String(payload.particular || '').trim(),
        vendor_name: payload.vendor_name ? String(payload.vendor_name) : null,
        category: String(payload.category || 'Material'),
        amount: Number(payload.amount) || 0,
        gst_amount: Number(payload.gst_amount) || 0,
        tds_amount: Number(payload.tds_amount) || 0,
        status: String(payload.status || 'Paid'),
        priority: String(payload.priority || 'Moderate'),
        expense_date: payload.expense_date ? String(payload.expense_date) : new Date().toISOString().slice(0, 10),
        remarks: payload.remarks ? String(payload.remarks) : null,
        created_by: payload.created_by ? String(payload.created_by) : actorName || null,
      };

      if (!expenseRow.project_id || !expenseRow.particular) {
        return NextResponse.json(
          { success: false, error: 'Project ID and Expense Particular are required.' },
          { status: 400 }
        );
      }

      const { data, error } = await supabaseAdmin
        .from('finance_expenses')
        .insert([expenseRow])
        .select('*')
        .single();

      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 400 });
      }

      return NextResponse.json({ success: true, expense: data });
    }

    if (action === 'update_expense_status') {
      const id = String(payload.id || '').trim();
      const status = String(payload.status || '').trim();
      if (!id || !status) {
        return NextResponse.json({ success: false, error: 'Missing expense id or status.' }, { status: 400 });
      }

      const { data, error } = await supabaseAdmin
        .from('finance_expenses')
        .update({ status })
        .eq('id', id)
        .select('*')
        .single();

      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 400 });
      }

      return NextResponse.json({ success: true, expense: data });
    }

    if (action === 'delete_expense') {
      const id = String(payload.id || '').trim();
      if (!id) {
        return NextResponse.json({ success: false, error: 'Missing expense id.' }, { status: 400 });
      }

      const { error } = await supabaseAdmin.from('finance_expenses').delete().eq('id', id);
      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 400 });
      }

      return NextResponse.json({ success: true });
    }

    if (action === 'create_payroll') {
      const baseSalary = Number(payload.base_salary) || 0;
      const otBonus = Number(payload.ot_bonus_amount) || 0;
      const deductions = Number(payload.deductions_amount) || 0;
      const netPayable =
        payload.net_payable !== undefined
          ? Number(payload.net_payable) || 0
          : Math.max(0, baseSalary + otBonus - deductions);

      const payrollRow = {
        payroll_month: Number(payload.payroll_month) || new Date().getMonth() + 1,
        payroll_year: Number(payload.payroll_year) || new Date().getFullYear(),
        month: String(payload.month || new Date().toISOString().slice(0, 7)),
        email: payload.email ? String(payload.email) : null,
        user_id: payload.user_id ? String(payload.user_id) : null,
        full_name: String(payload.full_name || '').trim(),
        base_salary: baseSalary,
        present_days: Number(payload.present_days) || 0,
        half_days: Number(payload.half_days) || 0,
        absent_days: Number(payload.absent_days) || 0,
        paid_leaves: Number(payload.paid_leaves) || 0,
        overtime_hours: Number(payload.overtime_hours) || 0,
        ot_bonus_amount: otBonus,
        deductions_amount: deductions,
        net_payable: netPayable,
        status: String(payload.status || 'Draft'),
      };

      if (!payrollRow.full_name) {
        return NextResponse.json({ success: false, error: 'Employee name is required.' }, { status: 400 });
      }

      const { data, error } = await supabaseAdmin
        .from('payroll_records')
        .insert([payrollRow])
        .select('*')
        .single();

      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 400 });
      }

      return NextResponse.json({ success: true, payroll: data });
    }

    if (action === 'delete_payroll') {
      const id = String(payload.id || '').trim();
      if (!id) {
        return NextResponse.json({ success: false, error: 'Missing payroll id.' }, { status: 400 });
      }

      const { error } = await supabaseAdmin.from('payroll_records').delete().eq('id', id);
      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 400 });
      }

      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ success: false, error: `Unsupported action: ${action}` }, { status: 400 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Finance operation failed';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  return handleFinanceMutation(req);
}

export async function PATCH(req: NextRequest) {
  return handleFinanceMutation(req);
}
