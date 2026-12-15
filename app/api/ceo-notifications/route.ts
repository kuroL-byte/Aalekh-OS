import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { normalizeCeoPriority } from '@/lib/ceoNotifications';
import { resolveValidProjectsFkId } from '@/lib/projectFk';
import { getAuthenticatedActor, requireAuthorizedActor } from '@/lib/serverSessionAuth';

// GET /api/ceo-notifications - Fetch recent CEO alerts with project & sender details
export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthorizedActor(req, {
      allowedDepartments: ['it', 'hr', 'admin', 'office_admin'],
      allowExecutive: true,
    });
    if (auth.errorResponse) return auth.errorResponse;

    const { searchParams } = new URL(req.url);
    const projectId = searchParams.get('projectId')?.trim();
    const sourceModule = searchParams.get('sourceModule')?.trim();
    const unreadOnly = searchParams.get('unreadOnly') === 'true';
    const limitParam = parseInt(searchParams.get('limit') || '50', 10);
    const limit = Number.isFinite(limitParam) && limitParam > 0 ? Math.min(limitParam, 150) : 50;

    const supabaseAdmin = getSupabaseAdmin();

    let query = supabaseAdmin
      .from('ceo_notifications')
      .select(`
        id,
        project_id,
        sender_id,
        source_module,
        title,
        message,
        priority,
        media_urls,
        is_read,
        created_at,
        project:projects(id, project_code, project_name, name, company_name),
        sender:user_profiles(id, full_name, department, email)
      `)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (projectId) {
      query = query.eq('project_id', projectId);
    }
    if (sourceModule) {
      query = query.eq('source_module', sourceModule);
    }
    if (unreadOnly) {
      query = query.eq('is_read', false);
    }

    let notifications: Record<string, unknown>[] = [];
    const { data, error } = await query;
    if (error) {
      // Graceful fallback if optional FK columns or relations aren't in schema cache yet
      let fallbackQuery = supabaseAdmin
        .from('ceo_notifications')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limit);
      if (projectId) fallbackQuery = fallbackQuery.eq('project_id', projectId);
      if (sourceModule) fallbackQuery = fallbackQuery.eq('source_module', sourceModule);
      if (unreadOnly) fallbackQuery = fallbackQuery.eq('is_read', false);

      const { data: fbData, error: fbErr } = await fallbackQuery;
      if (fbErr) {
        throw new Error(fbErr.message);
      }
      notifications = fbData || [];
    } else {
      notifications = data || [];
    }

    return NextResponse.json({
      success: true,
      notifications,
      unreadCount: notifications.filter((n) => !n.is_read).length,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: (err as Error)?.message || 'Failed to load CEO notifications' },
      { status: 500 }
    );
  }
}

// POST /api/ceo-notifications - Insert CEO notification AND mark parent project unread/prioritized
export async function POST(req: NextRequest) {
  try {
    const actor = await getAuthenticatedActor(req);
    if (!actor) {
      return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
    }

    const body = await req.json();
    const {
      projectId,
      senderId = null,
      sourceModule,
      title,
      message,
      priority = 'Normal',
      mediaUrls = [],
    } = body;

    if (!projectId || !sourceModule || !title || !message) {
      return NextResponse.json(
        {
          success: false,
          error: 'projectId, sourceModule, title, and message are required.',
        },
        { status: 400 }
      );
    }

    const normalizedPriority = normalizeCeoPriority(priority);
    const cleanMediaUrls = Array.isArray(mediaUrls)
      ? mediaUrls.filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
      : [];
    const nowIso = new Date().toISOString();
    const summaryText = `${String(sourceModule).toUpperCase()}: ${String(message).trim()}`.slice(0, 400);

    const supabaseAdmin = getSupabaseAdmin();
    const validProjectId = await resolveValidProjectsFkId(supabaseAdmin, projectId);
    const normalizedModule = String(sourceModule).toUpperCase().trim();
    const cleanTitle = String(title).trim();
    const cleanMessage = String(message).trim();

    // 0. Deduplicate identical CEO notifications within a 10-second window
    try {
      const recentCutoff = new Date(Date.now() - 10_000).toISOString();
      let dupQ = supabaseAdmin
        .from('ceo_notifications')
        .select('id, project_id, sender_id, source_module, title, message, priority, media_urls, is_read, created_at')
        .eq('source_module', normalizedModule)
        .eq('title', cleanTitle)
        .eq('message', cleanMessage)
        .gte('created_at', recentCutoff)
        .limit(1);
      if (validProjectId) {
        dupQ = dupQ.eq('project_id', validProjectId);
      }
      const { data: existingDup } = await dupQ;
      if (Array.isArray(existingDup) && existingDup.length > 0) {
        return NextResponse.json({
          success: true,
          deduplicated: true,
          notification: existingDup[0],
          project: null,
        });
      }
    } catch {
      // non-blocking dedupe check
    }

    // 1. Insert notification record into public.ceo_notifications (project_id: null if pipeline-only/non-FK)
    const { data: notifRow, error: notifError } = await supabaseAdmin
      .from('ceo_notifications')
      .insert({
        project_id: validProjectId,
        sender_id: senderId || null,
        source_module: normalizedModule,
        title: cleanTitle,
        message: cleanMessage,
        priority: normalizedPriority,
        media_urls: cleanMediaUrls,
        is_read: false,
        created_at: nowIso,
      })
      .select(`
        id,
        project_id,
        sender_id,
        source_module,
        title,
        message,
        priority,
        media_urls,
        is_read,
        created_at
      `)
      .single();

    if (notifError) {
      throw new Error(`ceo_notifications insert failed: ${notifError.message}`);
    }

    // 2. Update parent row in public.projects when valid FK project exists
    let updatedProject: Record<string, unknown> | null = null;
    if (validProjectId) {
      const { data: projUpd, error: projectErr } = await supabaseAdmin
        .from('projects')
        .update({
          last_updated_at: nowIso,
          last_update_priority: normalizedPriority,
          last_update_summary: summaryText,
          has_unread_ceo_update: true,
          updated_at: nowIso,
        })
        .eq('id', validProjectId)
        .select('id, project_code, project_name, last_updated_at, last_update_priority, last_update_summary, has_unread_ceo_update')
        .maybeSingle();

      if (projectErr) {
        console.warn('projects update notice:', projectErr.message);
      } else {
        updatedProject = projUpd as Record<string, unknown> | null;
      }
    }

    // Touch matching row in ceo_pipeline_projects using guaranteed updated_at column only
    try {
      await supabaseAdmin
        .from('ceo_pipeline_projects')
        .update({
          updated_at: nowIso,
        })
        .eq('id', projectId);
    } catch {
      // non-fatal
    }

    return NextResponse.json({
      success: true,
      notification: notifRow,
      project: updatedProject || null,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: (err as Error)?.message || 'Failed to dispatch CEO notification' },
      { status: 500 }
    );
  }
}

// PATCH /api/ceo-notifications - Mark single notification, entire project, or all notifications as read
export async function PATCH(req: NextRequest) {
  try {
    const auth = await requireAuthorizedActor(req, {
      allowedDepartments: ['it', 'hr', 'admin', 'office_admin'],
      allowExecutive: true,
    });
    if (auth.errorResponse) return auth.errorResponse;

    const body = await req.json();
    const { notificationId, projectId, markProjectRead, markAllRead } = body;

    if (!notificationId && !projectId && !markAllRead) {
      return NextResponse.json(
        { success: false, error: 'notificationId, projectId, or markAllRead is required.' },
        { status: 400 }
      );
    }

    const supabaseAdmin = getSupabaseAdmin();

    if (markAllRead) {
      const { error: notifErr } = await supabaseAdmin
        .from('ceo_notifications')
        .update({ is_read: true })
        .eq('is_read', false);
      if (notifErr) {
        return NextResponse.json({ success: false, error: notifErr.message }, { status: 500 });
      }

      await supabaseAdmin
        .from('projects')
        .update({ has_unread_ceo_update: false })
        .eq('has_unread_ceo_update', true);

      return NextResponse.json({ success: true, cleared: 'all' });
    }

    if (projectId && markProjectRead) {
      const { error: projNotifErr } = await supabaseAdmin
        .from('ceo_notifications')
        .update({ is_read: true })
        .eq('project_id', projectId)
        .eq('is_read', false);
      if (projNotifErr) {
        return NextResponse.json({ success: false, error: projNotifErr.message }, { status: 500 });
      }

      await supabaseAdmin
        .from('projects')
        .update({ has_unread_ceo_update: false })
        .eq('id', projectId);

      return NextResponse.json({ success: true, cleared: 'project', projectId });
    }

    if (notificationId) {
      const { data: row, error: singleErr } = await supabaseAdmin
        .from('ceo_notifications')
        .update({ is_read: true })
        .eq('id', notificationId)
        .select('id, project_id')
        .maybeSingle();
      if (singleErr) {
        return NextResponse.json({ success: false, error: singleErr.message }, { status: 500 });
      }

      // If no other unread notifications exist for this project, clear the project's unread badge
      if (row?.project_id) {
        const { count } = await supabaseAdmin
          .from('ceo_notifications')
          .select('id', { count: 'exact', head: true })
          .eq('project_id', row.project_id)
          .eq('is_read', false);

        if (!count || count === 0) {
          await supabaseAdmin
            .from('projects')
            .update({ has_unread_ceo_update: false })
            .eq('id', row.project_id);
        }
      }

      return NextResponse.json({ success: true, cleared: 'notification', notificationId });
    }

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: (err as Error)?.message || 'Failed to mark notifications read' },
      { status: 500 }
    );
  }
}

