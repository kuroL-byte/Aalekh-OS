import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { extractDelegationInfo, formatReasonWithDelegation, getCleanReason } from '@/lib/delegationUtils';
import { dispatchDirectEmployeeNotifications } from '@/lib/mentionNotifications';
import { getAuthenticatedActor } from '@/lib/serverSessionAuth';

const getSupabaseAdmin = () => {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      auth: { autoRefreshToken: false, persistSession: false },
    }
  );
};

// GET /api/hr/delegation?userId=...
export async function GET(req: NextRequest) {
  try {
    const actor = await getAuthenticatedActor(req);
    if (!actor) {
      return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const userId = searchParams.get('userId') || actor.user.id;
    const actorDept = (actor.profile.department || '').toLowerCase().trim();
    const isHrOrExec =
      actor.isExecutive || actorDept === 'hr' || actorDept === 'admin' || actorDept === 'office_admin';

    if (userId !== actor.user.id && !isHrOrExec) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: cannot inspect another colleague’s delegations' },
        { status: 403 }
      );
    }

    const supabase = getSupabaseAdmin();

    // Fetch leave requests that might be delegated to this user
    let { data, error } = await supabase
      .from('leave_requests')
      .select('*, user:user_profiles!leave_requests_user_id_fkey(full_name, department, designation, email)')
      .order('created_at', { ascending: false });

    // Graceful fallback if foreign key relationship alias differs
    if (error) {
      const [leavesRes, profilesRes] = await Promise.all([
        supabase.from('leave_requests').select('*').order('created_at', { ascending: false }),
        supabase.from('user_profiles').select('id, full_name, department, designation, email'),
      ]);

      if (leavesRes.error) {
        return NextResponse.json({ success: false, error: leavesRes.error.message }, { status: 500 });
      }

      const profileMap = new Map((profilesRes.data || []).map((p: any) => [p.id, p]));
      data = (leavesRes.data || []).map((row: any) => ({
        ...row,
        user: profileMap.get(row.user_id) || null,
      }));
    }

    // Filter to leaves delegated to this user
    const delegatedToMe = (data || []).filter((item: any) => {
      const info = extractDelegationInfo(item);
      return info.delegated_to_id === userId;
    }).map((item: any) => {
      const info = extractDelegationInfo(item);
      return {
        ...item,
        clean_reason: getCleanReason(item.reason),
        delegation: info,
      };
    });

    return NextResponse.json({
      success: true,
      records: delegatedToMe,
      count: delegatedToMe.length,
    });
  } catch (err: unknown) {
    console.error('Error fetching delegations:', err);
    return NextResponse.json(
      { success: false, error: (err as Error)?.message || 'Failed to fetch delegations' },
      { status: 500 }
    );
  }
}

// POST /api/hr/delegation
// Body: { leaveId, decision: 'accepted' | 'declined', userId }
export async function POST(req: NextRequest) {
  try {
    const actor = await getAuthenticatedActor(req);
    if (!actor) {
      return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
    }

    const body = await req.json();
    const { leaveId, decision } = body;
    const userId = actor.user.id;

    if (!leaveId || !decision) {
      return NextResponse.json(
        { success: false, error: 'leaveId and decision (accepted|declined) are required' },
        { status: 400 }
      );
    }

    if (!['accepted', 'declined'].includes(decision)) {
      return NextResponse.json(
        { success: false, error: 'decision must be accepted or declined' },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdmin();

    // 1. Fetch current leave request
    const { data: leave, error: fetchErr } = await supabase
      .from('leave_requests')
      .select('*')
      .eq('id', leaveId)
      .maybeSingle();

    if (fetchErr || !leave) {
      return NextResponse.json(
        { success: false, error: fetchErr?.message || 'Leave request not found' },
        { status: 404 }
      );
    }

    const currentInfo = extractDelegationInfo(leave);
    const actorDept = (actor.profile.department || '').toLowerCase().trim();
    const isHrOrExec =
      actor.isExecutive || actorDept === 'hr' || actorDept === 'admin' || actorDept === 'office_admin';
    if (
      currentInfo.delegated_to_id &&
      currentInfo.delegated_to_id !== actor.user.id &&
      !isHrOrExec
    ) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: only the assigned delegate, HR, or CEO can respond to this handover' },
        { status: 403 }
      );
    }
    const now = new Date().toISOString();

    const updatedDelegation = {
      toId: currentInfo.delegated_to_id || userId,
      toName: currentInfo.delegated_to_name || 'Assigned Colleague',
      notes: currentInfo.delegation_notes || '',
      status: decision as 'accepted' | 'declined',
      acceptedAt: decision === 'accepted' ? now : null,
    };

    const updatedReason = formatReasonWithDelegation(leave.reason, updatedDelegation);

    // Try updating with direct columns first
    const updatePayload: Record<string, unknown> = {
      delegated_to_id: updatedDelegation.toId,
      delegated_to_name: updatedDelegation.toName,
      delegation_notes: updatedDelegation.notes,
      delegation_status: decision,
      delegated_accepted_at: updatedDelegation.acceptedAt,
      reason: updatedReason,
    };

    const { error: updateErr } = await supabase
      .from('leave_requests')
      .update(updatePayload)
      .eq('id', leaveId);

    // If direct columns don't exist yet, fallback to updating reason with tag
    if (updateErr && (updateErr.code === 'PGRST204' || updateErr.message?.includes('column'))) {
      const { error: fallbackErr } = await supabase
        .from('leave_requests')
        .update({ reason: updatedReason })
        .eq('id', leaveId);

      if (fallbackErr) {
        return NextResponse.json({ success: false, error: fallbackErr.message }, { status: 500 });
      }
    } else if (updateErr) {
      return NextResponse.json({ success: false, error: updateErr.message }, { status: 500 });
    }

    // Notify applicant, designated approver, HR & CEO about delegation response
    try {
      const [{ data: delegateProfile }, { data: leadershipProfiles }] = await Promise.all([
        userId
          ? supabase.from('user_profiles').select('id, full_name').eq('id', userId).maybeSingle()
          : Promise.resolve({ data: null }),
        supabase
          .from('user_profiles')
          .select('id')
          .in('department', ['ceo', 'super_admin', 'hr', 'admin', 'office_admin']),
      ]);

      const delegateName = delegateProfile?.full_name || updatedDelegation.toName || 'Colleague';
      const actionLabel = decision === 'accepted' ? 'Accepted' : 'Declined';
      const targetIds = [
        leave.user_id,
        leave.designated_approver_id || currentInfo.designated_approver_id,
        ...((leadershipProfiles || []).map((p: { id: string }) => p.id)),
      ].filter((id): id is string => Boolean(id));

      await dispatchDirectEmployeeNotifications({
        supabaseAdmin: supabase,
        recipientIds: targetIds,
        type: 'DELEGATION_RESPONSE',
        title: `Delegation ${actionLabel} · ${delegateName}`,
        message: `${delegateName} ${decision} the work handover for ${leave.leave_type || 'Leave'} (${leave.start_date} → ${leave.end_date}).`,
        senderName: delegateName,
        senderId: userId || null,
        linkUrl: '/dashboard',
        priority: decision === 'declined' ? 'High' : 'Normal',
        alsoNotifyCeoDrawer: true,
      });
    } catch (notifErr) {
      console.warn('[API hr/delegation POST] Non-blocking notification warning:', notifErr);
    }

    return NextResponse.json({
      success: true,
      leaveId,
      decision,
      acceptedAt: updatedDelegation.acceptedAt,
      message: `Work delegation ${decision} successfully.`,
    });
  } catch (err: unknown) {
    console.error('Error updating delegation status:', err);
    return NextResponse.json(
      { success: false, error: (err as Error)?.message || 'Failed to update delegation status' },
      { status: 500 }
    );
  }
}
