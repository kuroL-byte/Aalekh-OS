import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export async function POST(req: NextRequest) {
  try {
    const supabaseAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        auth: { autoRefreshToken: false, persistSession: false },
      }
    );

    const body = await req.json();
    const { leaveId, userId } = body;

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

    // 2. If the leave was approved, restore / refund the quota in user_profiles
    let refundedDays = 0;
    if (leave.status === 'approved' && targetUserId) {
      const daysCount = Number(leave.days_count) || 0;
      refundedDays = daysCount;

      const { data: userProf } = await supabaseAdmin
        .from('user_profiles')
        .select('leaves_taken')
        .eq('id', targetUserId)
        .maybeSingle();

      const currentTaken = userProf?.leaves_taken ?? 0;
      const newTaken = Math.max(0, currentTaken - daysCount);

      let { error: updateProfErr } = await supabaseAdmin
        .from('user_profiles')
        .update({ leaves_taken: newTaken })
        .eq('id', targetUserId);

      // Integer column fallback
      if (updateProfErr && (updateProfErr as any).code === '22P02') {
        const roundedTaken = Math.ceil(newTaken);
        await supabaseAdmin
          .from('user_profiles')
          .update({ leaves_taken: roundedTaken })
          .eq('id', targetUserId);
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

