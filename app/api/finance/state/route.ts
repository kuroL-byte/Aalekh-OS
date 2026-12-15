import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { readCloudJson, writeCloudJson } from '@/lib/cloudStorage';
import { getFinanceActorContext, resolveOrEnsureProjectUuid } from '@/lib/finance/serverAuth';
import { ALLOWED_BANKS } from '@/lib/finance/financeData';

const FINANCE_STATE_FILE = 'finance_state.json';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function toDbInvoiceStatus(raw: unknown): 'PENDING' | 'PAID' | 'OVERDUE' {
  const s = String(raw || '').trim().toUpperCase();
  if (s === 'PAID' || s === 'RECEIVED') return 'PAID';
  if (s === 'OVERDUE') return 'OVERDUE';
  return 'PENDING';
}

function toUiInvoiceStatus(raw: unknown): 'Pending' | 'Received' | 'Overdue' {
  const s = String(raw || '').trim().toUpperCase();
  if (s === 'PAID' || s === 'RECEIVED') return 'Received';
  if (s === 'OVERDUE') return 'Overdue';
  return 'Pending';
}

function mapInvoiceToUi(row: Record<string, unknown>) {
  const createdAt = row.created_at ? String(row.created_at).slice(0, 10) : '';
  const baseAmount = Number(row.base_amount ?? 0);
  const gstPercentage = Number(row.gst_percentage ?? 0);
  const gstAmount = Number(row.gst_amount ?? ((baseAmount * gstPercentage) / 100));
  const totalAmount = Number(row.total_amount ?? (baseAmount + gstAmount));
  return {
    ...row,
    client_name: String(row.party_name || ''),
    base_amount: Number(baseAmount.toFixed(2)),
    gst_percentage: Number(gstPercentage.toFixed(2)),
    gst_amount: Number(gstAmount.toFixed(2)),
    total_amount: Number(totalAmount.toFixed(2)),
    amount: Number((totalAmount > 0 ? totalAmount : baseAmount).toFixed(2)),
    invoice_date: String(row.due_date || createdAt || ''),
    status: toUiInvoiceStatus(row.status),
  };
}

function toDbExpenseCategory(raw: unknown): 'SITE_MATERIAL' | 'LABOUR_WAGES' | 'PETTY_CASH' | 'OTHER' {
  const s = String(raw || '').trim().toLowerCase();
  if (s.includes('labour') || s.includes('labor')) return 'LABOUR_WAGES';
  if (s.includes('petty')) return 'PETTY_CASH';
  if (s.includes('overhead') || s.includes('other')) return 'OTHER';
  return 'SITE_MATERIAL';
}

function toUiExpenseCategory(raw: unknown): string {
  const s = String(raw || '').trim().toUpperCase();
  if (s === 'LABOUR_WAGES') return 'Labour';
  if (s === 'PETTY_CASH') return 'Petty Cash';
  if (s === 'OTHER') return 'Other';
  return 'Material';
}

function toDbExpenseStatus(raw: unknown): 'PENDING_FINANCE' | 'APPROVED' | 'PAID' | 'REJECTED' {
  const s = String(raw || '').trim().toUpperCase();
  if (s === 'PAID') return 'PAID';
  if (s === 'APPROVED') return 'APPROVED';
  if (s === 'REJECTED') return 'REJECTED';
  return 'PENDING_FINANCE';
}

function toUiExpenseStatus(raw: unknown): string {
  const s = String(raw || '').trim().toUpperCase();
  if (s === 'PAID') return 'Paid';
  if (s === 'APPROVED') return 'Approved';
  if (s === 'REJECTED') return 'Rejected';
  return 'Pending';
}

const GST_META_REGEX = /\s*\[GST_META:(\{[^[\]]+\})\]\s*$/;

function parseExpenseGstMeta(remarksRaw: unknown, storedAmount: number) {
  const rawStr = remarksRaw ? String(remarksRaw) : '';
  const match = rawStr.match(GST_META_REGEX);
  if (match) {
    try {
      const parsed = JSON.parse(match[1]) as {
        base_amount?: number;
        gst_percentage?: number;
        gst_amount?: number;
      };
      const cleanRemarks = rawStr.replace(GST_META_REGEX, '').trim();
      const baseAmt = Number(parsed.base_amount ?? storedAmount) || 0;
      const gstPct = Number(parsed.gst_percentage ?? 0) || 0;
      const gstAmt = Number(parsed.gst_amount ?? ((baseAmt * gstPct) / 100)) || 0;
      return {
        cleanRemarks,
        base_amount: Number(baseAmt.toFixed(2)),
        gst_percentage: Number(gstPct.toFixed(2)),
        gst_amount: Number(gstAmt.toFixed(2)),
      };
    } catch {
      // fall back to flat amount
    }
  }
  return {
    cleanRemarks: rawStr,
    base_amount: Number(storedAmount.toFixed(2)),
    gst_percentage: 0,
    gst_amount: 0,
  };
}

function mapExpenseToUi(row: Record<string, unknown>) {
  const totalAmt = Number(row.amount || 0);
  const meta = parseExpenseGstMeta(row.remarks, totalAmt);
  return {
    ...row,
    particular: String(row.title || ''),
    category: toUiExpenseCategory(row.category),
    amount: Number(totalAmt.toFixed(2)),
    total_amount: Number(totalAmt.toFixed(2)),
    base_amount: meta.base_amount,
    gst_percentage: meta.gst_percentage,
    gst_amount: meta.gst_amount,
    remarks: meta.cleanRemarks,
    status: toUiExpenseStatus(row.approval_status),
  };
}

function toDbExpensePriority(
  raw: unknown
): 'Normal' | 'High' | 'Low' | 'Urgent' | 'Critical' {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'critical') return 'Critical';
  if (s === 'urgent') return 'Urgent';
  if (s === 'high' || s === 'important') return 'High';
  if (s === 'low') return 'Low';
  return 'Normal';
}

function toDbPayrollStatus(raw: unknown): 'DRAFT' | 'APPROVED' | 'PAID' {
  const s = String(raw || '').trim().toUpperCase();
  if (s === 'PAID') return 'PAID';
  if (s === 'APPROVED') return 'APPROVED';
  return 'DRAFT';
}

function mapPayrollToUi(
  row: Record<string, unknown>,
  profileMap?: Map<string, { full_name?: string | null; email?: string | null }>
) {
  const uid = String(row.user_id || '');
  const prof = profileMap?.get(uid);
  const yr = Number(row.payroll_year) || new Date().getFullYear();
  const mo = Number(row.payroll_month) || 1;
  return {
    ...row,
    full_name: String(row.full_name || prof?.full_name || prof?.email || 'Employee'),
    email: String(row.email || prof?.email || ''),
    month: String(row.month || `${yr}-${String(mo).padStart(2, '0')}`),
  };
}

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

/**
 * GET /api/finance/state
 * Returns the shared Finance OS bank balances, transaction history, and budget tracker arrays.
 * When `?include=ledgers` is passed, also returns `project_budgets`, `finance_invoices`,
 * `finance_expenses`, and `payroll_records` via `supabaseAdmin` after enforcing Finance/CEO auth.
 */
export async function GET(req: NextRequest) {
  try {
    const actor = await getFinanceActorContext(req);
    if (!actor) {
      return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    }
    if (!actor.canAccessFinance) {
      return NextResponse.json({ success: false, error: 'Insufficient permissions to view Finance OS records.' }, { status: 403 });
    }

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

    const includeLedgers = new URL(req.url).searchParams.get('include') === 'ledgers';
    if (!includeLedgers) {
      return NextResponse.json({ success: true, state });
    }

    const supabaseAdmin = getSupabaseAdmin();
    const [budgetsRes, invoicesRes, expensesRes, payrollRes, profilesRes, committedItemsRes, incomeEntriesRes] =
      await Promise.all([
        supabaseAdmin
          .from('project_budgets')
          .select(
            'id, project_id, project_name, client_name, status, total_sanctioned_budget, allocated_material_budget, allocated_labour_budget, total_spent, total_invoiced_to_client, total_received_from_client, excel_income_data, excel_expense_data, updated_at'
          )
          .order('updated_at', { ascending: false }),
        supabaseAdmin
          .from('finance_invoices')
          .select('*')
          .order('created_at', { ascending: false }),
        supabaseAdmin
          .from('finance_expenses')
          .select('*')
          .order('created_at', { ascending: false }),
        supabaseAdmin
          .from('payroll_records')
          .select('*')
          .order('created_at', { ascending: false }),
        supabaseAdmin.from('user_profiles').select('id, full_name, email'),
        supabaseAdmin
          .from('finance_expense_items')
          .select('id, project_id, category, paid_amount, is_committed')
          .eq('is_committed', true),
        supabaseAdmin
          .from('finance_project_income')
          .select('id, project_id, amount, title, entry_date'),
      ]);

    const profileMap = new Map<string, { full_name?: string | null; email?: string | null }>();
    if (!profilesRes.error && Array.isArray(profilesRes.data)) {
      for (const p of profilesRes.data) {
        if (p.id) profileMap.set(String(p.id), p);
      }
    }

    return NextResponse.json({
      success: true,
      state,
      ledgers: {
        projectBudgets: !budgetsRes.error && Array.isArray(budgetsRes.data) ? budgetsRes.data : [],
        projectInvoices:
          !invoicesRes.error && Array.isArray(invoicesRes.data)
            ? invoicesRes.data.map((r) => mapInvoiceToUi(r as Record<string, unknown>))
            : [],
        projectExpenses:
          !expensesRes.error && Array.isArray(expensesRes.data)
            ? expensesRes.data.map((r) => mapExpenseToUi(r as Record<string, unknown>))
            : [],
        payrollRecords:
          !payrollRes.error && Array.isArray(payrollRes.data)
            ? payrollRes.data.map((r) => mapPayrollToUi(r as Record<string, unknown>, profileMap))
            : [],
        committedExpenseItems:
          !committedItemsRes.error && Array.isArray(committedItemsRes.data)
            ? committedItemsRes.data
            : [],
        projectIncomeEntries:
          !incomeEntriesRes.error && Array.isArray(incomeEntriesRes.data)
            ? incomeEntriesRes.data
            : [],
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load Finance state';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

async function handleFinanceMutation(req: NextRequest) {
  try {
    const actor = await getFinanceActorContext(req);
    if (!actor) {
      return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    }
    if (!actor.canAccessFinance) {
      return NextResponse.json(
        { success: false, error: 'Insufficient permissions to modify Finance OS records.' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const action = String(body?.action || '').trim();
    const actorName = actor.profile.full_name || String(body?.actorName || '').trim();
    const payload = (body?.payload || {}) as Record<string, unknown>;

    if (!action) {
      return NextResponse.json({ success: false, error: 'Missing finance action.' }, { status: 400 });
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

      const { data: existing, error: findErr } = await supabaseAdmin
        .from('project_budgets')
        .select(
          'id, client_name, status, total_sanctioned_budget, allocated_material_budget, allocated_labour_budget, total_spent, total_invoiced_to_client, total_received_from_client, excel_income_data, excel_expense_data'
        )
        .eq('project_id', projectId)
        .maybeSingle();

      if (findErr) {
        return NextResponse.json({ success: false, error: findErr.message }, { status: 400 });
      }

      // Preserve existing uploaded Excel sheets & totals unless explicitly supplied in payload
      const budgetRow: Record<string, unknown> = {
        project_id: projectId,
        project_name: projectName,
        client_name:
          payload.client_name !== undefined
            ? payload.client_name
              ? String(payload.client_name)
              : null
            : existing?.client_name ?? null,
        status:
          payload.status !== undefined
            ? payload.status
              ? String(payload.status)
              : 'Active'
            : existing?.status ?? 'Active',
        total_sanctioned_budget:
          payload.total_sanctioned_budget !== undefined
            ? Number(payload.total_sanctioned_budget) || 0
            : Number(existing?.total_sanctioned_budget) || 0,
        allocated_material_budget:
          payload.allocated_material_budget !== undefined
            ? Number(payload.allocated_material_budget) || 0
            : Number(existing?.allocated_material_budget) || 0,
        allocated_labour_budget:
          payload.allocated_labour_budget !== undefined
            ? Number(payload.allocated_labour_budget) || 0
            : Number(existing?.allocated_labour_budget) || 0,
        total_spent:
          payload.total_spent !== undefined
            ? Number(payload.total_spent) || 0
            : Number(existing?.total_spent) || 0,
        total_invoiced_to_client:
          payload.total_invoiced_to_client !== undefined
            ? Number(payload.total_invoiced_to_client) || 0
            : Number(existing?.total_invoiced_to_client) || 0,
        total_received_from_client:
          payload.total_received_from_client !== undefined
            ? Number(payload.total_received_from_client) || 0
            : Number(existing?.total_received_from_client) || 0,
        excel_income_data:
          payload.excel_income_data !== undefined
            ? Array.isArray(payload.excel_income_data)
              ? payload.excel_income_data
              : []
            : Array.isArray(existing?.excel_income_data)
              ? existing.excel_income_data
              : [],
        excel_expense_data:
          payload.excel_expense_data !== undefined
            ? Array.isArray(payload.excel_expense_data)
              ? payload.excel_expense_data
              : []
            : Array.isArray(existing?.excel_expense_data)
              ? existing.excel_expense_data
              : [],
        updated_at: new Date().toISOString(),
      };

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
      const rawProjectId = String(payload.project_id || '').trim();
      const invoiceNumber = String(payload.invoice_number || '').trim();
      if (!rawProjectId || !invoiceNumber) {
        return NextResponse.json(
          { success: false, error: 'Project ID and Invoice Number are required.' },
          { status: 400 }
        );
      }

      const { projectId, projectName } = await resolveOrEnsureProjectUuid(supabaseAdmin, rawProjectId);
      if (!projectId) {
        return NextResponse.json(
          { success: false, error: 'Could not resolve a valid project UUID for invoice.' },
          { status: 400 }
        );
      }

      const baseAmount = Number(payload.base_amount ?? payload.amount) || 0;
      const rawGstAmount = Number(payload.gst_amount) || 0;
      const gstPercentage =
        payload.gst_percentage !== undefined
          ? Number(payload.gst_percentage) || 0
          : baseAmount > 0 && rawGstAmount > 0
            ? Number(((rawGstAmount / baseAmount) * 100).toFixed(4))
            : 0;
      const dbStatus = toDbInvoiceStatus(payload.status);

      // Live `public.finance_invoices` has generated `gst_amount` & `total_amount` columns — omit them on insert.
      const invoiceRow: Record<string, unknown> = {
        project_id: projectId,
        invoice_number: invoiceNumber,
        invoice_type: String(payload.invoice_type || 'CLIENT_RECEIVABLE'),
        party_name: String(
          payload.party_name || payload.client_name || payload.project_name || projectName || 'Studio Client'
        ).trim(),
        gst_number: payload.gst_number ? String(payload.gst_number) : null,
        base_amount: baseAmount,
        gst_percentage: gstPercentage,
        status: dbStatus,
        due_date: payload.due_date || payload.invoice_date ? String(payload.due_date || payload.invoice_date) : new Date().toISOString().slice(0, 10),
        paid_at: dbStatus === 'PAID' ? new Date().toISOString() : null,
        payment_mode: payload.payment_mode ? String(payload.payment_mode) : null,
        created_by: actor.user.id,
      };

      const { data, error } = await supabaseAdmin
        .from('finance_invoices')
        .insert([invoiceRow])
        .select('*')
        .single();

      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 400 });
      }

      return NextResponse.json({
        success: true,
        invoice: mapInvoiceToUi(data as Record<string, unknown>),
      });
    }

    if (action === 'update_invoice_status') {
      const id = String(payload.id || '').trim();
      const rawStatus = String(payload.status || '').trim();
      if (!id || !rawStatus) {
        return NextResponse.json({ success: false, error: 'Missing invoice id or status.' }, { status: 400 });
      }

      const dbStatus = toDbInvoiceStatus(rawStatus);
      const { data, error } = await supabaseAdmin
        .from('finance_invoices')
        .update({
          status: dbStatus,
          paid_at: dbStatus === 'PAID' ? new Date().toISOString() : null,
        })
        .eq('id', id)
        .select('*')
        .single();

      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 400 });
      }

      return NextResponse.json({
        success: true,
        invoice: mapInvoiceToUi(data as Record<string, unknown>),
      });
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
      const rawProjectId = String(payload.project_id || '').trim();
      const title = String(payload.title || payload.particular || '').trim();
      if (!rawProjectId || !title) {
        return NextResponse.json(
          { success: false, error: 'Project ID and Expense Particular are required.' },
          { status: 400 }
        );
      }

      const { projectId } = await resolveOrEnsureProjectUuid(supabaseAdmin, rawProjectId);
      if (!projectId) {
        return NextResponse.json(
          { success: false, error: 'Could not resolve a valid project UUID for expense.' },
          { status: 400 }
        );
      }

      const approvalStatus = toDbExpenseStatus(payload.approval_status ?? payload.status);
      const vendorNote = payload.vendor_name ? `Vendor: ${String(payload.vendor_name).trim()}` : '';
      const rawRemarks = payload.remarks ? String(payload.remarks).trim() : '';

      const baseAmount = Math.max(0, Number(payload.base_amount ?? payload.amount) || 0);
      const hasExplicitPct = payload.gst_percentage !== undefined && payload.gst_percentage !== null && payload.gst_percentage !== '';
      const rawGstAmt = Math.max(0, Number(payload.gst_amount) || 0);
      const gstPercentage = hasExplicitPct
        ? Math.max(0, Number(payload.gst_percentage) || 0)
        : baseAmount > 0 && rawGstAmt > 0
          ? Number(((rawGstAmt / baseAmount) * 100).toFixed(4))
          : 0;
      const gstAmount = hasExplicitPct
        ? Number(((baseAmount * gstPercentage) / 100).toFixed(2))
        : Number(rawGstAmt.toFixed(2));
      const totalAmount = Number((baseAmount + gstAmount).toFixed(2));

      const baseRemarks = [vendorNote, rawRemarks].filter(Boolean).join(' • ');
      const gstMetaTag =
        gstPercentage > 0 || gstAmount > 0
          ? `[GST_META:${JSON.stringify({
              base_amount: Number(baseAmount.toFixed(2)),
              gst_percentage: Number(gstPercentage.toFixed(2)),
              gst_amount: gstAmount,
            })}]`
          : '';
      const combinedRemarks = [baseRemarks, gstMetaTag].filter(Boolean).join(' ') || null;

      const expenseRow: Record<string, unknown> = {
        project_id: projectId,
        submitted_by: actor.user.id,
        category: toDbExpenseCategory(payload.category),
        title,
        amount: totalAmount,
        approval_status: approvalStatus,
        approved_by: approvalStatus === 'APPROVED' || approvalStatus === 'PAID' ? actor.user.id : null,
        priority: toDbExpensePriority(payload.priority),
        expense_date: payload.expense_date ? String(payload.expense_date) : new Date().toISOString().slice(0, 10),
        remarks: combinedRemarks,
      };

      const { data, error } = await supabaseAdmin
        .from('finance_expenses')
        .insert([expenseRow])
        .select('*')
        .single();

      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 400 });
      }

      return NextResponse.json({
        success: true,
        expense: mapExpenseToUi(data as Record<string, unknown>),
      });
    }

    if (action === 'update_expense_status') {
      const id = String(payload.id || '').trim();
      const rawStatus = String(payload.status || payload.approval_status || '').trim();
      if (!id || !rawStatus) {
        return NextResponse.json({ success: false, error: 'Missing expense id or status.' }, { status: 400 });
      }

      const approvalStatus = toDbExpenseStatus(rawStatus);
      const { data, error } = await supabaseAdmin
        .from('finance_expenses')
        .update({
          approval_status: approvalStatus,
          approved_by: approvalStatus === 'APPROVED' || approvalStatus === 'PAID' ? actor.user.id : null,
        })
        .eq('id', id)
        .select('*')
        .single();

      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 400 });
      }

      return NextResponse.json({
        success: true,
        expense: mapExpenseToUi(data as Record<string, unknown>),
      });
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

      const fullNameInput = String(payload.full_name || '').trim();
      const emailInput = String(payload.email || '').trim().toLowerCase();
      let resolvedUserId =
        payload.user_id && UUID_RE.test(String(payload.user_id)) ? String(payload.user_id) : '';
      let matchedProf: { id: string; full_name?: string | null; email?: string | null } | null = null;

      if (resolvedUserId) {
        const { data } = await supabaseAdmin
          .from('user_profiles')
          .select('id, full_name, email')
          .eq('id', resolvedUserId)
          .maybeSingle();
        matchedProf = data;
      } else if (emailInput) {
        const { data } = await supabaseAdmin
          .from('user_profiles')
          .select('id, full_name, email')
          .ilike('email', emailInput)
          .limit(1)
          .maybeSingle();
        matchedProf = data;
        resolvedUserId = data?.id || '';
      } else if (fullNameInput) {
        const { data } = await supabaseAdmin
          .from('user_profiles')
          .select('id, full_name, email')
          .ilike('full_name', `%${fullNameInput}%`)
          .limit(1)
          .maybeSingle();
        matchedProf = data;
        resolvedUserId = data?.id || '';
      }

      if (!resolvedUserId) {
        return NextResponse.json(
          {
            success: false,
            error: fullNameInput
              ? `No matching staff profile found for "${fullNameInput}". Enter an existing staff member's full name.`
              : 'Staff member user_id or full_name is required.',
          },
          { status: 400 }
        );
      }

      const payrollRow = {
        user_id: resolvedUserId,
        payroll_month: Number(payload.payroll_month) || new Date().getMonth() + 1,
        payroll_year: Number(payload.payroll_year) || new Date().getFullYear(),
        base_salary: baseSalary,
        present_days: Number(payload.present_days) || 0,
        half_days: Number(payload.half_days) || 0,
        absent_days: Number(payload.absent_days) || 0,
        paid_leaves: Number(payload.paid_leaves) || 0,
        overtime_hours: Number(payload.overtime_hours) || 0,
        ot_bonus_amount: otBonus,
        deductions_amount: deductions,
        net_payable: netPayable,
        status: toDbPayrollStatus(payload.status),
      };

      const { data, error } = await supabaseAdmin
        .from('payroll_records')
        .insert([payrollRow])
        .select('*')
        .single();

      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 400 });
      }

      const profileMap = new Map<string, { full_name?: string | null; email?: string | null }>();
      if (matchedProf?.id) profileMap.set(matchedProf.id, matchedProf);

      return NextResponse.json({
        success: true,
        payroll: mapPayrollToUi(data as Record<string, unknown>, profileMap),
      });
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
