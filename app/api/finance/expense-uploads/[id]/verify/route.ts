import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { getFinanceActorContext } from '@/lib/finance/serverAuth';

export const dynamic = 'force-dynamic';

const UPLOAD_COLUMNS =
  'id, project_id, file_name, file_url, uploaded_by, uploaded_by_name, status, row_count, total_amount, verified_by, verified_by_name, verified_at, rejection_reason, created_at, updated_at';

// POST /api/finance/expense-uploads/[id]/verify - Finance Head & CEO ONLY
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await getFinanceActorContext(req);
    if (!actor) {
      return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    }

    if (!actor.canVerifyExpenses) {
      return NextResponse.json(
        {
          success: false,
          error: 'Forbidden: Only Finance Head or CEO can verify and commit project expenses.',
        },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const uploadId = String(id || '').trim();
    if (!uploadId) {
      return NextResponse.json({ success: false, error: 'Upload ID is required.' }, { status: 400 });
    }

    const body = await req.json().catch(() => ({}));
    const decision = String(body?.decision || '').trim().toLowerCase();
    const rejectionReason = String(body?.rejection_reason || '').trim();

    if (decision !== 'verify' && decision !== 'reject') {
      return NextResponse.json(
        { success: false, error: 'decision must be "verify" or "reject".' },
        { status: 400 }
      );
    }

    if (decision === 'reject' && !rejectionReason) {
      return NextResponse.json(
        { success: false, error: 'A rejection_reason is required when rejecting an expense batch.' },
        { status: 400 }
      );
    }

    const supabaseAdmin = getSupabaseAdmin();

    const { data: existing, error: fetchErr } = await supabaseAdmin
      .from('finance_expense_uploads')
      .select(UPLOAD_COLUMNS)
      .eq('id', uploadId)
      .maybeSingle();

    if (fetchErr || !existing) {
      return NextResponse.json(
        { success: false, error: fetchErr?.message || 'Expense batch not found.' },
        { status: 404 }
      );
    }

    const now = new Date().toISOString();

    if (decision === 'verify') {
      const { data: updatedUpload, error: updErr } = await supabaseAdmin
        .from('finance_expense_uploads')
        .update({
          status: 'verified',
          verified_by: actor.user.id,
          verified_by_name: actor.profile.full_name,
          verified_at: now,
          rejection_reason: null,
          updated_at: now,
        })
        .eq('id', uploadId)
        .select(UPLOAD_COLUMNS)
        .single();

      if (updErr) {
        return NextResponse.json({ success: false, error: updErr.message }, { status: 400 });
      }

      const { error: commitItemsErr } = await supabaseAdmin
        .from('finance_expense_items')
        .update({ is_committed: true })
        .eq('upload_id', uploadId);

      if (commitItemsErr) {
        return NextResponse.json({ success: false, error: commitItemsErr.message }, { status: 400 });
      }

      return NextResponse.json({
        success: true,
        upload: updatedUpload,
        message: 'Expense sheet verified and committed to project ledger.',
      });
    }

    // Reject flow: status = 'rejected', is_committed stays false
    const { data: rejectedUpload, error: rejErr } = await supabaseAdmin
      .from('finance_expense_uploads')
      .update({
        status: 'rejected',
        verified_by: actor.user.id,
        verified_by_name: actor.profile.full_name,
        verified_at: now,
        rejection_reason: rejectionReason,
        updated_at: now,
      })
      .eq('id', uploadId)
      .select(UPLOAD_COLUMNS)
      .single();

    if (rejErr) {
      return NextResponse.json({ success: false, error: rejErr.message }, { status: 400 });
    }

    await supabaseAdmin
      .from('finance_expense_items')
      .update({ is_committed: false })
      .eq('upload_id', uploadId);

    return NextResponse.json({
      success: true,
      upload: rejectedUpload,
      message: 'Expense sheet rejected with reason logged.',
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Verification request failed',
      },
      { status: 500 }
    );
  }
}
