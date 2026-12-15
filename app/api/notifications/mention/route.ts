import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { dispatchMentionNotifications } from '@/lib/mentionNotifications';
import { getAuthenticatedActor } from '@/lib/serverSessionAuth';

export const dynamic = 'force-dynamic';

// GET /api/notifications/mention?userId=...&email=...
export async function GET(req: NextRequest) {
  try {
    const actor = await getAuthenticatedActor(req);
    if (!actor) {
      return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const userId = searchParams.get('userId')?.trim() || actor.user.id;
    const email = searchParams.get('email')?.trim() || '';
    if (!actor.isExecutive && userId && userId !== actor.user.id) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: cannot read another user’s mentions' },
        { status: 403 }
      );
    }
    if (!actor.isExecutive && email && email.toLowerCase() !== actor.profile.email.toLowerCase()) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: cannot read another user’s mentions' },
        { status: 403 }
      );
    }

    const supabaseAdmin = getSupabaseAdmin();
    let query = supabaseAdmin
      .from('employee_notifications')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(50);

    if (userId && email) {
      query = query.or(`recipient_user_id.eq.${userId},recipient_email.ilike.${email}`);
    } else if (userId) {
      query = query.eq('recipient_user_id', userId);
    } else {
      query = query.ilike('recipient_email', email);
    }

    const { data, error } = await query;
    if (error) {
      return NextResponse.json({
        success: true,
        notifications: [],
        warning: error.message,
      });
    }

    return NextResponse.json({
      success: true,
      notifications: data || [],
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to load mentions' },
      { status: 500 }
    );
  }
}

// POST /api/notifications/mention
export async function POST(req: NextRequest) {
  try {
    const actor = await getAuthenticatedActor(req);
    if (!actor) {
      return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
    }

    const body = await req.json();
    const {
      text = '',
      taskTitle,
      dueDate,
      priority = 'Normal',
      senderId = null,
      senderName,
      senderEmail,
      linkUrl = '/dashboard',
      projectId = null,
      explicitRecipientIds = [],
      skipCeoAlert = false,
    } = body || {};

    if (!taskTitle && !text) {
      return NextResponse.json(
        { success: false, error: 'taskTitle or text is required.' },
        { status: 400 }
      );
    }

    const supabaseAdmin = getSupabaseAdmin();
    const result = await dispatchMentionNotifications({
      supabaseAdmin,
      text: String(text || taskTitle || ''),
      taskTitle: String(taskTitle || text || 'Studio Task Mention'),
      dueDate: dueDate ? String(dueDate) : undefined,
      priority: String(priority || 'Normal'),
      senderId: senderId ? String(senderId) : null,
      senderName: String(senderName || 'Studio Colleague'),
      senderEmail: senderEmail ? String(senderEmail) : undefined,
      linkUrl: String(linkUrl || '/dashboard'),
      projectId: projectId ? String(projectId) : null,
      explicitRecipientIds: Array.isArray(explicitRecipientIds) ? explicitRecipientIds : [],
      skipCeoAlert: Boolean(skipCeoAlert),
    });

    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (err: unknown) {
    console.error('[API notifications/mention POST] Error:', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to process mentions' },
      { status: 500 }
    );
  }
}

// PATCH /api/notifications/mention - Mark mention notification(s) read
export async function PATCH(req: NextRequest) {
  try {
    const actor = await getAuthenticatedActor(req);
    if (!actor) {
      return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
    }

    const body = await req.json();
    const { notificationId, userId, email, markAll } = body || {};
    if (!actor.isExecutive && userId && String(userId).trim() !== actor.user.id) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: cannot update another user’s notifications' },
        { status: 403 }
      );
    }
    if (!actor.isExecutive && email && String(email).trim().toLowerCase() !== actor.profile.email.toLowerCase()) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: cannot update another user’s notifications' },
        { status: 403 }
      );
    }
    const supabaseAdmin = getSupabaseAdmin();

    if (notificationId) {
      const cleanId = String(notificationId).replace(/^mnt_/, '');
      const { error } = await supabaseAdmin
        .from('employee_notifications')
        .update({ is_read: true })
        .eq('id', cleanId);
      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 500 });
      }
      return NextResponse.json({ success: true });
    }

    if (markAll && (userId || email)) {
      let q = supabaseAdmin.from('employee_notifications').update({ is_read: true }).eq('is_read', false);
      if (userId && email) {
        q = q.or(`recipient_user_id.eq.${userId},recipient_email.ilike.${email}`);
      } else if (userId) {
        q = q.eq('recipient_user_id', userId);
      } else {
        q = q.ilike('recipient_email', email);
      }
      const { error } = await q;
      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 500 });
      }
      return NextResponse.json({ success: true });
    }

    return NextResponse.json(
      { success: false, error: 'notificationId or markAll with userId/email is required' },
      { status: 400 }
    );
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to mark read' },
      { status: 500 }
    );
  }
}
