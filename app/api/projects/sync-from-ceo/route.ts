import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { syncAllCeoProjectsToProjects, syncCeoRowToProjects } from '@/lib/projectSync';
import { requireAuthorizedActor } from '@/lib/serverSessionAuth';

// POST /api/projects/sync-from-ceo
// Syncs a single CEO Matrix project (when project/projectId passed) or all CEO Matrix projects into public.projects
export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuthorizedActor(req, {
      allowedDepartments: ['hr', 'it', 'admin', 'office_admin'],
      allowExecutive: true,
    });
    if (auth.errorResponse) return auth.errorResponse;

    const body = await req.json().catch(() => ({}));
    const supabaseAdmin = getSupabaseAdmin();

    if (body?.deleteId) {
      const targetId = String(body.deleteId).trim();
      if (targetId) {
        await supabaseAdmin.from('projects').delete().eq('id', targetId);
      }
      return NextResponse.json({ success: true, deletedId: targetId });
    }

    if (body?.project) {
      const res = await syncCeoRowToProjects(supabaseAdmin, body.project);
      if (!res.ok) {
        return NextResponse.json({ success: false, error: res.error }, { status: 400 });
      }
      return NextResponse.json({ success: true, syncedId: res.syncedId, skipped: res.skipped });
    }

    if (body?.projectId) {
      const { data: ceoRow, error } = await supabaseAdmin
        .from('ceo_pipeline_projects')
        .select('id, project_name, company_name, sr_no, status, typology, ticket_size, project_owner')
        .eq('id', String(body.projectId))
        .maybeSingle();

      if (error || !ceoRow) {
        return NextResponse.json(
          { success: false, error: error?.message || 'CEO project not found' },
          { status: 404 }
        );
      }

      const res = await syncCeoRowToProjects(supabaseAdmin, ceoRow);
      return NextResponse.json({ success: res.ok, syncedId: res.syncedId, error: res.error });
    }

    const result = await syncAllCeoProjectsToProjects(supabaseAdmin);
    return NextResponse.json({
      success: result.errors.length === 0,
      syncedCount: result.syncedCount,
      errors: result.errors,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Sync failed';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
