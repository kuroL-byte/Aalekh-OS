import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { isApprovedLeaveStatus } from '@/lib/leaveWorkflow';
import { applyApprovedLeaveDeduction } from '@/lib/leaveServer';
import { getAuthenticatedActor } from '@/lib/serverSessionAuth';

export async function POST(req: NextRequest) {
  try {
    const actor = await getAuthenticatedActor(req);
    if (!actor) {
      return NextResponse.json(
        { success: false, error: 'Authentication required' },
        { status: 401 }
      );
    }

    const supabaseAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        auth: { autoRefreshToken: false, persistSession: false },
      }
    );

    const body = await req.json();
    const { leaveId } = body;

    if (!leaveId) {
      return NextResponse.json(
        { success: false, error: 'Leave request ID is required' },
        { status: 400 }
      );
    }

    // 1. Fetch current leave request record
    const { data: leave, error: fetchErr } = await supabaseAdmin
      .from('leave_requests')
      .select('id, user_id, leave_type, days_count, status, start_date, end_date')
      .eq('id', leaveId)
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json(
        { success: false, error: fetchErr.message },
        { status: 500 }
      );
    }

    if (!leave) {
      return NextResponse.json(
        { success: false, error: 'Leave request not found or already deleted' },
        { status: 404 }
      );
    }

    const targetUserId = leave.user_id;
    const dept = (actor.profile.department || '').toLowerCase().trim();
    const isHrOrExec = actor.isExecutive || dept === 'hr' || dept === 'admin' || dept === 'office_admin';
    if (targetUserId !== actor.user.id && !isHrOrExec) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: you cannot delete another employee’s leave request' },
        { status: 403 }
      );
    }

    // 2. If the leave was approved, restore / refund the matching quota bucket (Comp-Off vs Standard)
    let refundedDays = 0;
    if (isApprovedLeaveStatus(leave.status) && targetUserId) {
      const daysCount = Number(leave.days_count) || 0;
      const refund = await applyApprovedLeaveDeduction(
        supabaseAdmin,
        targetUserId,
        leave.leave_type,
        -daysCount
      );
      if (refund.bucket !== 'unpaid') {
        refundedDays = daysCount;
      }
    }

    // 3. Delete the leave request from leave_requests
    const { error: delErr } = await supabaseAdmin
      .from('leave_requests')
      .delete()
      .eq('id', leaveId);

    if (delErr) {
      return NextResponse.json(
        { success: false, error: delErr.message },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      leaveId,
      refundedDays,
      message:
        refundedDays > 0
          ? `Leave cancelled and ${refundedDays} day(s) refunded to quota.`
          : 'Leave request deleted successfully.',
    });
  } catch (err: unknown) {
    console.error('API delete leave error:', err);
    return NextResponse.json(
      { success: false, error: (err as Error)?.message || 'Internal server error deleting leave' },
      { status: 500 }
    );
  }
}

