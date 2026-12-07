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

    const [incomeRes, committedItemsRes, pendingUploadsRes] = await Promise.all([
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
    ]);

    const incomeEntries = incomeRes.data || [];
    const recordedIncomeTotal = Number(
      incomeEntries.reduce((sum, r) => sum + (Number(r.amount) || 0), 0).toFixed(2)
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
