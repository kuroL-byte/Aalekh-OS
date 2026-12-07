import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { isExecutiveRole } from '@/lib/projectAccess';
import { syncCeoRowToProjects } from '@/lib/projectSync';

const ALLOWED_FIELDS = new Set([
  'company_name',
  'project_name',
  'referred_by',
  'probability',
  'priority',
  'status',
  'segregation',
  'typology',
  'ticket_size',
  'project_owner',
  'team',
  'team_value',
  'sr_no',
  'start_date',
  'deadline',
  'highlight_theme',
  'has_unread_ceo_update',
  'last_updated_at',
]);

// PATCH /api/pipeline/update - Server-verified update for ceo_pipeline_projects
// Prevents silent 0-row client RLS rejections for executive/IT/super_admin/HR editors.
export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const id = String(body?.id || '').trim();
    const actorId = String(body?.actorId || '').trim();
    const rawUpdates = (body?.updates || {}) as Record<string, unknown>;

    if (!id) {
      return NextResponse.json({ success: false, error: 'Missing project id' }, { status: 400 });
    }

    const supabaseAdmin = getSupabaseAdmin();

    if (actorId) {
      const { data: actor } = await supabaseAdmin
        .from('user_profiles')
        .select('id, full_name, email, department, role_title, designation')
        .eq('id', actorId)
        .maybeSingle();

      if (actor) {
        const dept = String(actor.department || '').toLowerCase().trim();
        const allowed =
          dept === 'hr' ||
          isExecutiveRole(
            actor.department,
            actor.role_title,
            actor.designation,
            actor.email,
            actor.full_name
          );
        if (!allowed) {
          return NextResponse.json(
            { success: false, error: 'Insufficient permissions to edit pipeline project.' },
            { status: 403 }
          );
        }
      }
    }

    const sanitizedUpdates: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    for (const [k, v] of Object.entries(rawUpdates)) {
      if (ALLOWED_FIELDS.has(k)) {
        sanitizedUpdates[k] = v;
      }
    }

    const { data, error } = await supabaseAdmin
      .from('ceo_pipeline_projects')
      .update(sanitizedUpdates)
      .eq('id', id)
      .select('*')
      .maybeSingle();

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 400 });
    }

    if (data) {
      await syncCeoRowToProjects(supabaseAdmin, data);
    }

    return NextResponse.json({ success: true, project: data });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to update pipeline row';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
