import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { getFinanceActorContext, resolveOrEnsureProjectUuid } from '@/lib/finance/serverAuth';

export const dynamic = 'force-dynamic';

const INCOME_COLUMNS =
  'id, project_id, entry_date, title, amount, payment_mode, reference_no, remarks, recorded_by, recorded_by_name, created_at, updated_at';

const ALLOWED_PAYMENT_MODES = new Set([
  'Bank Transfer',
  'NEFT/RTGS',
  'UPI',
  'Cheque',
  'Cash',
]);

// GET /api/finance/income?projectId=...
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
    const supabaseAdmin = getSupabaseAdmin();

    let resolvedProjectId = '';
    if (rawProjectId && rawProjectId !== 'ALL') {
      const resolved = await resolveOrEnsureProjectUuid(supabaseAdmin, rawProjectId);
      resolvedProjectId = resolved.projectId || rawProjectId;
    }

    let query = supabaseAdmin
      .from('finance_project_income')
      .select(INCOME_COLUMNS)
      .order('entry_date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(200);

    if (resolvedProjectId) {
      query = query.eq('project_id', resolvedProjectId);
    }

    const [{ data, error }, { data: projects }] = await Promise.all([
      query,
      supabaseAdmin.from('projects').select('id, project_name, name'),
    ]);

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 400 });
    }

    const projectNameMap = new Map<string, string>();
    for (const p of projects || []) {
      projectNameMap.set(String(p.id), String(p.project_name || p.name || 'Studio Project'));
    }

    const entries = (data || []).map((row) => ({
      ...row,
      project_name: projectNameMap.get(String(row.project_id)) || 'Studio Project',
    }));

    return NextResponse.json({ success: true, entries });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to load income entries' },
      { status: 500 }
    );
  }
}

// POST /api/finance/income - Record manual project income entry
export async function POST(req: NextRequest) {
  try {
    const actor = await getFinanceActorContext(req);
    if (!actor || !actor.canAccessFinance) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Finance or Executive access required.' },
        { status: actor ? 403 : 401 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const rawProjectId = String(body?.project_id || body?.projectId || '').trim();
    const entryDate = String(body?.entry_date || new Date().toISOString().slice(0, 10)).trim();
    const title = String(body?.title || '').trim();
    const amount = Number(body?.amount);
    const rawMode = String(body?.payment_mode || 'Bank Transfer').trim();
    const paymentMode = ALLOWED_PAYMENT_MODES.has(rawMode) ? rawMode : 'Bank Transfer';
    const referenceNo = String(body?.reference_no || '').trim();
    const remarks = String(body?.remarks || '').trim();

    if (!rawProjectId || !title || !Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json(
        { success: false, error: 'Project, title, and positive amount (₹) are required.' },
        { status: 400 }
      );
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { projectId, projectName } = await resolveOrEnsureProjectUuid(supabaseAdmin, rawProjectId);
    if (!projectId) {
      return NextResponse.json(
        { success: false, error: 'Could not resolve valid Project ID.' },
        { status: 400 }
      );
    }

    const { data: created, error } = await supabaseAdmin
      .from('finance_project_income')
      .insert({
        project_id: projectId,
        entry_date: entryDate,
        title,
        amount: Number(amount.toFixed(2)),
        payment_mode: paymentMode,
        reference_no: referenceNo,
        remarks,
        recorded_by: actor.user.id,
        recorded_by_name: actor.profile.full_name,
      })
      .select(INCOME_COLUMNS)
      .single();

    if (error || !created) {
      return NextResponse.json(
        { success: false, error: error?.message || 'Failed recording income entry.' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      entry: { ...created, project_name: projectName },
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to record income' },
      { status: 500 }
    );
  }
}

// PATCH /api/finance/income - Edit existing manual income entry
export async function PATCH(req: NextRequest) {
  try {
    const actor = await getFinanceActorContext(req);
    if (!actor || !actor.canAccessFinance) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Finance or Executive access required.' },
        { status: actor ? 403 : 401 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const id = String(body?.id || '').trim();
    if (!id) {
      return NextResponse.json({ success: false, error: 'Income entry id is required.' }, { status: 400 });
    }

    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof body.entry_date === 'string' && body.entry_date.trim()) {
      updates.entry_date = body.entry_date.trim();
    }
    if (typeof body.title === 'string' && body.title.trim()) {
      updates.title = body.title.trim();
    }
    if (body.amount !== undefined) {
      const amt = Number(body.amount);
      if (!Number.isFinite(amt) || amt <= 0) {
        return NextResponse.json({ success: false, error: 'Amount must be > 0.' }, { status: 400 });
      }
      updates.amount = Number(amt.toFixed(2));
    }
    if (typeof body.payment_mode === 'string' && ALLOWED_PAYMENT_MODES.has(body.payment_mode.trim())) {
      updates.payment_mode = body.payment_mode.trim();
    }
    if (typeof body.reference_no === 'string') {
      updates.reference_no = body.reference_no.trim();
    }
    if (typeof body.remarks === 'string') {
      updates.remarks = body.remarks.trim();
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { data: updated, error } = await supabaseAdmin
      .from('finance_project_income')
      .update(updates)
      .eq('id', id)
      .select(INCOME_COLUMNS)
      .single();

    if (error || !updated) {
      return NextResponse.json(
        { success: false, error: error?.message || 'Failed updating income entry.' },
        { status: 400 }
      );
    }

    return NextResponse.json({ success: true, entry: updated });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to update income' },
      { status: 500 }
    );
  }
}

// DELETE /api/finance/income?id=...
export async function DELETE(req: NextRequest) {
  try {
    const actor = await getFinanceActorContext(req);
    if (!actor || !actor.canAccessFinance) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Finance or Executive access required.' },
        { status: actor ? 403 : 401 }
      );
    }

    const { searchParams } = new URL(req.url);
    let id = searchParams.get('id')?.trim() || '';
    if (!id) {
      const body = await req.json().catch(() => ({}));
      id = String(body?.id || '').trim();
    }

    if (!id) {
      return NextResponse.json({ success: false, error: 'Income entry id is required.' }, { status: 400 });
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { error } = await supabaseAdmin.from('finance_project_income').delete().eq('id', id);

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 400 });
    }

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to delete income' },
      { status: 500 }
    );
  }
}
