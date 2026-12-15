import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { getFinanceActorContext, resolveOrEnsureProjectUuid } from '@/lib/finance/serverAuth';

export const dynamic = 'force-dynamic';

const INCOME_COLUMNS =
  'id, project_id, entry_date, title, amount, payment_mode, reference_no, remarks, recorded_by, recorded_by_name, created_at';

// GET /api/finance/project-summary?projectId=...
export async function GET(req: NextRequest) {
  try {
    const actor = await getFinanceActorContext(req);
    if (!actor || !actor.canAccessFinance) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Finance or Executive access required.' },
        { status: actor ? 403 : 401 }
      );
    }

    const { searchParams } = new URL(req.url);
    const rawProjectId = searchParams.get('projectId')?.trim() || '';
    if (!rawProjectId) {
      return NextResponse.json({ success: false, error: 'projectId is required.' }, { status: 400 });
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { projectId, projectName } = await resolveOrEnsureProjectUuid(supabaseAdmin, rawProjectId);

    if (!projectId) {
      return NextResponse.json({
        success: true,
        summary: {
          projectId: rawProjectId,
          projectName: 'Studio Project',
          recordedIncomeTotal: 0,
          committedExpensesTotal: 0,
          materialTotal: 0,
          labourTotal: 0,
          otherTotal: 0,
          pendingVerificationTotal: 0,
          pendingBatchesCount: 0,
          netPosition: 0,
          incomeEntries: [],
        },
      });
    }

    const candidateIds = Array.from(new Set([projectId, rawProjectId].filter(Boolean)));

    const [incomeRes, committedItemsRes, pendingUploadsRes, budgetRes, paidInvoicesRes, ledgerExpensesRes] =
      await Promise.all([
        supabaseAdmin
          .from('finance_project_income')
          .select(INCOME_COLUMNS)
          .eq('project_id', projectId)
          .order('entry_date', { ascending: false })
          .order('created_at', { ascending: false }),
        supabaseAdmin
          .from('finance_expense_items')
          .select('id, category, paid_amount')
          .eq('project_id', projectId)
          .eq('is_committed', true),
        supabaseAdmin
          .from('finance_expense_uploads')
          .select('id, total_amount')
          .eq('project_id', projectId)
          .eq('status', 'pending_verification'),
        supabaseAdmin
          .from('project_budgets')
          .select('total_spent, total_received_from_client, excel_income_data, excel_expense_data')
          .in('project_id', candidateIds)
          .order('updated_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabaseAdmin
          .from('finance_invoices')
          .select('base_amount, total_amount, status')
          .eq('project_id', projectId)
          .eq('status', 'PAID'),
        supabaseAdmin
          .from('finance_expenses')
          .select('category, amount, approval_status')
          .eq('project_id', projectId)
          .in('approval_status', ['APPROVED', 'PAID']),
      ]);

    const incomeEntries = incomeRes.data || [];
    const manualIncomeTotal = incomeEntries.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);

    const budgetRow = budgetRes.data as
      | {
          total_spent?: number;
          total_received_from_client?: number;
          excel_income_data?: Array<Record<string, unknown>>;
          excel_expense_data?: Array<Record<string, unknown>>;
        }
      | null;

    let excelIncomeTotal = 0;
    if (Array.isArray(budgetRow?.excel_income_data) && budgetRow.excel_income_data.length > 0) {
      for (const r of budgetRow.excel_income_data) {
        excelIncomeTotal += Number(r.paid_amt !== undefined ? r.paid_amt : r.amount) || 0;
      }
    } else if (Number(budgetRow?.total_received_from_client) > 0) {
      excelIncomeTotal = Number(budgetRow?.total_received_from_client) || 0;
    }

    const paidInvoiceTotal = (paidInvoicesRes.data || []).reduce(
      (sum, inv) => sum + (Number(inv.total_amount ?? inv.base_amount) || 0),
      0
    );

    const recordedIncomeTotal = Number(
      (manualIncomeTotal + excelIncomeTotal + paidInvoiceTotal).toFixed(2)
    );

    let materialTotal = 0;
    let labourTotal = 0;
    let otherTotal = 0;
    for (const item of committedItemsRes.data || []) {
      const amt = Number(item.paid_amount) || 0;
      const cat = String(item.category || '').toLowerCase();
      if (cat === 'labour' || cat === 'labor') labourTotal += amt;
      else if (cat === 'other') otherTotal += amt;
      else materialTotal += amt;
    }

    if (Array.isArray(budgetRow?.excel_expense_data) && budgetRow.excel_expense_data.length > 0) {
      for (const r of budgetRow.excel_expense_data) {
        const amt =
          Number(
            r.paid_amt !== undefined &&
              (Number(r.loi_amt) > 0 || Number(r.pi_bill_amt) > 0 || Number(r.paid_amt) > 0)
              ? r.paid_amt
              : r.amount
          ) || 0;
        const txt = `${String(r.category || '')} ${String(r.work_description || '')}`.toLowerCase();
        const hasMat = txt.includes('material') || txt.includes('supply');
        const hasLab = txt.includes('labour') || txt.includes('labor') || txt.includes('wages');
        if (hasMat && hasLab) {
          materialTotal += amt * 0.5;
          labourTotal += amt * 0.5;
        } else if (hasLab) {
          labourTotal += amt;
        } else if (hasMat) {
          materialTotal += amt;
        } else {
          otherTotal += amt;
        }
      }
    } else if (Number(budgetRow?.total_spent) > 0) {
      otherTotal += Number(budgetRow?.total_spent) || 0;
    }

    for (const exp of ledgerExpensesRes.data || []) {
      const amt = Number(exp.amount) || 0;
      const cat = String(exp.category || '').toUpperCase();
      if (cat === 'LABOUR_WAGES') labourTotal += amt;
      else if (cat === 'SITE_MATERIAL') materialTotal += amt;
      else otherTotal += amt;
    }

    materialTotal = Number(materialTotal.toFixed(2));
    labourTotal = Number(labourTotal.toFixed(2));
    otherTotal = Number(otherTotal.toFixed(2));
    const committedExpensesTotal = Number((materialTotal + labourTotal + otherTotal).toFixed(2));

    const pendingBatches = pendingUploadsRes.data || [];
    const pendingVerificationTotal = Number(
      pendingBatches.reduce((sum, b) => sum + (Number(b.total_amount) || 0), 0).toFixed(2)
    );

    const netPosition = Number((recordedIncomeTotal - committedExpensesTotal).toFixed(2));

    return NextResponse.json({
      success: true,
      summary: {
        projectId,
        projectName,
        recordedIncomeTotal,
        committedExpensesTotal,
        materialTotal,
        labourTotal,
        otherTotal,
        pendingVerificationTotal,
        pendingBatchesCount: pendingBatches.length,
        netPosition,
        incomeEntries,
      },
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Failed to load project summary',
      },
      { status: 500 }
    );
  }
}
