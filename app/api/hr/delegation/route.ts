import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { isMissingColumnOrSchemaError } from '@/lib/leaveServer';
import { extractDelegationInfo, formatReasonWithDelegation, getCleanReason } from '@/lib/delegationUtils';

// GET /api/hr/delegation?userId=...
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get('userId');

    if (!userId) {
      return NextResponse.json({ success: false, error: 'User ID is required' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();

    // Fetch leave requests including designated approver & delegated person columns
    const { data, error } = await supabase
      .from('leave_requests')
      .select(
        'id, user_id, leave_type, start_date, end_date, days_count, reason, status, created_at, designated_approver_id, delegated_person_id, delegation_verified, user:user_profiles!leave_requests_user_id_fkey(full_name, department, designation, email)'
      )
      .order('created_at', { ascending: false });

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    // Filter to leaves where this user is either the delegated colleague OR the designated approver
    const assignedToMe = (data || [])
      .filter((item: any) => {
        const info = extractDelegationInfo(item);
        return (
          info.delegated_to_id === userId ||
          item.delegated_person_id === userId ||
          info.designated_approver_id === userId ||
          item.designated_approver_id === userId
        );
      })
      .map((item: any) => {
        const info = extractDelegationInfo(item);
        const isDelegatedColleague =
          info.delegated_to_id === userId || item.delegated_person_id === userId;
        const isDesignatedApprover =
          info.designated_approver_id === userId || item.designated_approver_id === userId;
        return {
          ...item,
          clean_reason: getCleanReason(item.reason),
          delegation: info,
          is_delegated_colleague: isDelegatedColleague,
          is_designated_approver: isDesignatedApprover,
        };
      });

    return NextResponse.json({
      success: true,
      records: assignedToMe,
      count: assignedToMe.length,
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
    const body = await req.json();
    const { leaveId, decision, userId } = body;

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
    const now = new Date().toISOString();

    const updatedDelegation = {
      toId: currentInfo.delegated_to_id || userId,
      toName: currentInfo.delegated_to_name || 'Assigned Colleague',
      notes: currentInfo.delegation_notes || '',
      status: decision as 'accepted' | 'declined',
      acceptedAt: decision === 'accepted' ? now : null,
      delegationVerified: Boolean(currentInfo.delegation_verified ?? leave.delegation_verified),
      approverId: leave.designated_approver_id || currentInfo.designated_approver_id || null,
      approverName: currentInfo.designated_approver_name || null,
      approverApprovedAt: currentInfo.designated_approved_at || null,
      approverNote: currentInfo.designated_approver_note || null,
    };

    const updatedReason = formatReasonWithDelegation(leave.reason, updatedDelegation);

    // Try updating with full columns first
    const updatePayload = {
      delegated_person_id: updatedDelegation.toId,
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

    // Fallback to live core columns if optional columns don't exist yet
    if (updateErr && isMissingColumnOrSchemaError(updateErr)) {
      const { error: fallbackErr } = await supabase
        .from('leave_requests')
        .update({
          delegated_person_id: updatedDelegation.toId,
          reason: updatedReason,
        })
        .eq('id', leaveId);

      if (fallbackErr) {
        return NextResponse.json({ success: false, error: fallbackErr.message }, { status: 500 });
      }
    } else if (updateErr) {
      return NextResponse.json({ success: false, error: updateErr.message }, { status: 500 });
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

