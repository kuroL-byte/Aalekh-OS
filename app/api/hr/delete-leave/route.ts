import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { adjustUserLeaveQuota } from '@/lib/leaveServer';
import { isApprovedLeaveStatus } from '@/lib/leaveWorkflow';

export async function POST(req: NextRequest) {
  try {
    const supabaseAdmin = getSupabaseAdmin();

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

    // 2. If the leave was approved (APPROVED or legacy approved), restore / refund the quota
    let refundedDays = 0;
    if (isApprovedLeaveStatus(leave.status) && targetUserId) {
      const daysCount = Number(leave.days_count) || 0;
      refundedDays = daysCount;
      await adjustUserLeaveQuota(supabaseAdmin, targetUserId, -daysCount);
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

