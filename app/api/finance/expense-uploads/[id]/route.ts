import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { getFinanceActorContext } from '@/lib/finance/serverAuth';

export const dynamic = 'force-dynamic';

const UPLOAD_COLUMNS =
  'id, project_id, file_name, file_url, uploaded_by, uploaded_by_name, status, row_count, total_amount, verified_by, verified_by_name, verified_at, rejection_reason, created_at, updated_at';

const ITEM_COLUMNS =
  'id, upload_id, project_id, sr_no, party_name, category, description, paid_amount, remarks, is_committed, created_at';

// GET /api/finance/expense-uploads/[id] - Batch metadata + 6-column rows + signed Excel URL
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await getFinanceActorContext(req);
    if (!actor || !actor.canAccessFinance) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Finance or Executive access required.' },
        { status: actor ? 403 : 401 }
      );
    }

    const { id } = await context.params;
    const uploadId = String(id || '').trim();
    if (!uploadId) {
      return NextResponse.json({ success: false, error: 'Upload ID is required.' }, { status: 400 });
    }

    const supabaseAdmin = getSupabaseAdmin();

    const [{ data: upload, error: upErr }, { data: items, error: itemsErr }] = await Promise.all([
      supabaseAdmin
        .from('finance_expense_uploads')
        .select(UPLOAD_COLUMNS)
        .eq('id', uploadId)
        .maybeSingle(),
      supabaseAdmin
        .from('finance_expense_items')
        .select(ITEM_COLUMNS)
        .eq('upload_id', uploadId)
        .order('sr_no', { ascending: true }),
    ]);

    if (upErr || !upload) {
      return NextResponse.json(
        { success: false, error: upErr?.message || 'Expense batch not found.' },
        { status: 404 }
      );
    }

    if (itemsErr) {
      return NextResponse.json({ success: false, error: itemsErr.message }, { status: 400 });
    }

    const { data: projectRow } = await supabaseAdmin
      .from('projects')
      .select('id, project_name, name, company_name')
      .eq('id', upload.project_id)
      .maybeSingle();

    let signedDownloadUrl: string | null = null;
    if (upload.file_url) {
      const { data: signed } = await supabaseAdmin.storage
        .from('finance-expense-sheets')
        .createSignedUrl(upload.file_url, 3600, { download: upload.file_name || true });
      signedDownloadUrl = signed?.signedUrl || null;
    }

    return NextResponse.json({
      success: true,
      upload: {
        ...upload,
        project_name: String(projectRow?.project_name || projectRow?.name || 'Studio Project'),
        company_name: String(projectRow?.company_name || ''),
        signed_download_url: signedDownloadUrl,
      },
      items: items || [],
      canVerifyExpenses: actor.canVerifyExpenses,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Failed to load batch details',
      },
      { status: 500 }
    );
  }
}
