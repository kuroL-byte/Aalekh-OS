import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { getFinanceActorContext, resolveOrEnsureProjectUuid } from '@/lib/finance/serverAuth';
import { parseStandardExpenseWorkbook } from '@/lib/finance/expenseExcelParser';

export const dynamic = 'force-dynamic';

const UPLOAD_COLUMNS =
  'id, project_id, file_name, file_url, uploaded_by, uploaded_by_name, status, row_count, total_amount, verified_by, verified_by_name, verified_at, rejection_reason, created_at, updated_at';

const ITEM_COLUMNS =
  'id, upload_id, project_id, sr_no, party_name, category, description, paid_amount, remarks, is_committed, created_at';

// GET /api/finance/expense-uploads?projectId=...&status=...&category=...&includeItems=true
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
    const statusFilter = searchParams.get('status')?.trim() || '';
    const categoryFilter = searchParams.get('category')?.trim() || '';
    const includeItems = searchParams.get('includeItems') === 'true';

    const supabaseAdmin = getSupabaseAdmin();

    let resolvedProjectId = '';
    if (rawProjectId && rawProjectId !== 'ALL') {
      const resolved = await resolveOrEnsureProjectUuid(supabaseAdmin, rawProjectId);
      resolvedProjectId = resolved.projectId || rawProjectId;
    }

    let query = supabaseAdmin
      .from('finance_expense_uploads')
      .select(UPLOAD_COLUMNS)
      .order('created_at', { ascending: false })
      .limit(100);

    if (resolvedProjectId) {
      query = query.eq('project_id', resolvedProjectId);
    }
    if (statusFilter && ['pending_verification', 'verified', 'rejected'].includes(statusFilter)) {
      query = query.eq('status', statusFilter);
    }

    const [{ data: uploads, error }, { data: projects }] = await Promise.all([
      query,
      supabaseAdmin
        .from('projects')
        .select('id, project_name, name, company_name'),
    ]);

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 400 });
    }

    const projectNameMap = new Map<string, { name: string; company: string }>();
    for (const p of projects || []) {
      projectNameMap.set(String(p.id), {
        name: String(p.project_name || p.name || 'Studio Project'),
        company: String(p.company_name || ''),
      });
    }

    const enrichedUploads = (uploads || []).map((u) => {
      const meta = projectNameMap.get(String(u.project_id));
      return {
        ...u,
        project_name: meta?.name || 'Studio Project',
        company_name: meta?.company || '',
      };
    });

    let items: Array<Record<string, unknown>> = [];
    if (includeItems || categoryFilter) {
      let itemQuery = supabaseAdmin
        .from('finance_expense_items')
        .select(ITEM_COLUMNS)
        .order('created_at', { ascending: false })
        .limit(500);

      if (resolvedProjectId) {
        itemQuery = itemQuery.eq('project_id', resolvedProjectId);
      }
      if (statusFilter === 'verified') {
        itemQuery = itemQuery.eq('is_committed', true);
      }
      if (categoryFilter && ['Material', 'Labour', 'Other'].includes(categoryFilter)) {
        itemQuery = itemQuery.eq('category', categoryFilter);
      }

      const { data: itemRows } = await itemQuery;
      items = (itemRows || []).map((item) => ({
        ...item,
        project_name: projectNameMap.get(String(item.project_id))?.name || 'Studio Project',
      }));
    }

    return NextResponse.json({
      success: true,
      uploads: enrichedUploads,
      items,
      actorCapabilities: {
        canVerifyExpenses: actor.canVerifyExpenses,
        isFinanceHead: actor.isFinanceHead,
        isExecutive: actor.isExecutive,
      },
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Failed to load expense uploads',
      },
      { status: 500 }
    );
  }
}

// POST /api/finance/expense-uploads - Stage uploaded 6-column Expense Excel sheet
export async function POST(req: NextRequest) {
  try {
    const actor = await getFinanceActorContext(req);
    if (!actor || !actor.canAccessFinance) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Finance or Executive access required.' },
        { status: actor ? 403 : 401 }
      );
    }

    const formData = await req.formData();
    const rawProjectId = String(formData.get('projectId') || '').trim();
    const file = formData.get('file');

    if (!rawProjectId) {
      return NextResponse.json({ success: false, error: 'Project is required.' }, { status: 400 });
    }
    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json(
        { success: false, error: 'Valid Excel/CSV expense file is required.' },
        { status: 400 }
      );
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { projectId, projectName } = await resolveOrEnsureProjectUuid(supabaseAdmin, rawProjectId);
    if (!projectId) {
      return NextResponse.json(
        { success: false, error: 'Selected project could not be resolved in database.' },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const parsed = parseStandardExpenseWorkbook(arrayBuffer);

    if (parsed.rows.length === 0) {
      return NextResponse.json(
        { success: false, error: 'No expense line items found in uploaded file.' },
        { status: 400 }
      );
    }

    if (parsed.invalidCount > 0) {
      return NextResponse.json(
        {
          success: false,
          error: `Sheet has ${parsed.invalidCount} invalid row(s). Ensure Party Name and Paid Amt > 0 for every row.`,
        },
        { status: 400 }
      );
    }

    // 1. Upload original Excel file to Storage bucket `finance-expense-sheets`
    const safeFileName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `${projectId}/${Date.now()}_${safeFileName}`;
    const { error: uploadErr } = await supabaseAdmin.storage
      .from('finance-expense-sheets')
      .upload(storagePath, Buffer.from(arrayBuffer), {
        contentType: file.type || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        upsert: false,
      });

    if (uploadErr) {
      return NextResponse.json(
        { success: false, error: `Storage upload failed: ${uploadErr.message}` },
        { status: 500 }
      );
    }

    // 2. Insert parent upload record (`status = 'pending_verification'`)
    const { data: uploadRecord, error: insertUploadErr } = await supabaseAdmin
      .from('finance_expense_uploads')
      .insert({
        project_id: projectId,
        file_name: file.name,
        file_url: storagePath,
        uploaded_by: actor.user.id,
        uploaded_by_name: actor.profile.full_name,
        status: 'pending_verification',
        row_count: parsed.rows.length,
        total_amount: parsed.totalAmount,
      })
      .select(UPLOAD_COLUMNS)
      .single();

    if (insertUploadErr || !uploadRecord) {
      await supabaseAdmin.storage.from('finance-expense-sheets').remove([storagePath]).catch(() => {});
      return NextResponse.json(
        { success: false, error: insertUploadErr?.message || 'Failed saving expense upload record.' },
        { status: 400 }
      );
    }

    // 3. Insert child items with `is_committed = false`
    const itemPayloads = parsed.rows.map((row) => ({
      upload_id: uploadRecord.id,
      project_id: projectId,
      sr_no: row.sr_no,
      party_name: row.party_name,
      category: row.category,
      description: row.description,
      paid_amount: row.paid_amount,
      remarks: row.remarks || '',
      is_committed: false,
    }));

    const { error: itemsErr } = await supabaseAdmin
      .from('finance_expense_items')
      .insert(itemPayloads);

    if (itemsErr) {
      await supabaseAdmin.from('finance_expense_uploads').delete().eq('id', uploadRecord.id);
      await supabaseAdmin.storage.from('finance-expense-sheets').remove([storagePath]).catch(() => {});
      return NextResponse.json(
        { success: false, error: `Failed saving expense line items: ${itemsErr.message}` },
        { status: 400 }
      );
    }

    // 4. Notify CEO drawer cleanly (non-blocking)
    try {
      await supabaseAdmin.from('ceo_notifications').insert({
        project_id: projectId,
        sender_id: actor.user.id,
        source_module: 'FINANCE',
        title: `Pending Verification: ${projectName || file.name}`,
        message: `${actor.profile.full_name} uploaded ${parsed.rows.length} expense line(s) totaling ₹${parsed.totalAmount.toLocaleString('en-IN')} awaiting Finance Head / CEO verification.`,
        priority: parsed.totalAmount >= 500000 ? 'Urgent' : 'Important',
        is_read: false,
      });
    } catch {
      // ignore non-critical notification failure
    }

    return NextResponse.json({
      success: true,
      upload: {
        ...uploadRecord,
        project_name: projectName,
      },
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Failed to upload expense sheet',
      },
      { status: 500 }
    );
  }
}
