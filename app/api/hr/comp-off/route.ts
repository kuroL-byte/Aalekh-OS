import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedActor } from '@/lib/serverSessionAuth';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { dispatchDirectEmployeeNotifications } from '@/lib/mentionNotifications';
import { readCloudJson } from '@/lib/cloudStorage';
import {
  ANNUAL_DEFAULT_LEAVE_QUOTA,
  calculateCompOffFromExtraHours,
  computeEmployeeLeaveBalances,
  estimateBasicSalaryEncashmentAmount,
  getYyyyMmFromDateStr,
} from '@/lib/leaveBalance';
import {
  appendCompOffLedgerEntry,
  listCompOffLedgerEntries,
  persistCompOffBalanceRecord,
  resolveCompOffBalance,
} from '@/lib/leaveServer';

export const dynamic = 'force-dynamic';

function isHrOrLeadership(actor: NonNullable<Awaited<ReturnType<typeof getAuthenticatedActor>>>): boolean {
  const dept = (actor.profile.department || '').toLowerCase().trim();
  const role = (actor.profile.role_title || '').toLowerCase().trim();
  const des = (actor.profile.designation || '').toLowerCase().trim();
  return (
    actor.isExecutive ||
    dept === 'hr' ||
    dept === 'human resources' ||
    dept === 'admin' ||
    dept === 'office_admin' ||
    role.includes('hr') ||
    des.includes('hr')
  );
}

// GET /api/hr/comp-off?userId=...&month=YYYY-MM&scope=all
export async function GET(req: NextRequest) {
  const actor = await getAuthenticatedActor(req);
  if (!actor) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const elevated = isHrOrLeadership(actor);
  const { searchParams } = new URL(req.url);
  const scope = searchParams.get('scope');
  const targetUserId = (searchParams.get('userId') || actor.user.id).trim();
  const targetMonth = getYyyyMmFromDateStr(searchParams.get('month') || undefined);

  if (targetUserId !== actor.user.id && !elevated) {
    return NextResponse.json(
      { success: false, error: 'Forbidden: Only HR, Executive, or CEO can inspect another employee’s Comp-Off balance.' },
      { status: 403 }
    );
  }

  try {
    const supabaseAdmin = getSupabaseAdmin();

    if (scope === 'all' && elevated) {
      const ledger = await listCompOffLedgerEntries(supabaseAdmin);
      return NextResponse.json({ success: true, ledger });
    }

    const [{ data: profile }, { data: leaveRows }, compOffRec, ledger, empRecords] =
      await Promise.all([
        supabaseAdmin
          .from('user_profiles')
          .select('id, full_name, department, allocated_leaves_per_year, leaves_taken')
          .eq('id', targetUserId)
          .maybeSingle(),
        supabaseAdmin
          .from('leave_requests')
          .select('id, leave_type, start_date, end_date, days_count, status')
          .eq('user_id', targetUserId),
        resolveCompOffBalance(supabaseAdmin, targetUserId),
        listCompOffLedgerEntries(supabaseAdmin, targetUserId),
        readCloudJson<Record<string, { base_monthly_salary?: number }>>('employee_records.json', {}),
      ]);

    const pendingEncashmentDays = ledger
      .filter((entry) => entry.entry_type === 'ENCASHMENT' && entry.status === 'PENDING')
      .reduce((acc, entry) => acc + Math.abs(Number(entry.delta_days) || 0), 0);

    const balances = computeEmployeeLeaveBalances({
      profile: {
        allocated_leaves_per_year:
          profile?.allocated_leaves_per_year ?? ANNUAL_DEFAULT_LEAVE_QUOTA,
        leaves_taken: profile?.leaves_taken ?? 0,
        comp_off_allocated: compOffRec.comp_off_allocated,
        comp_off_used: compOffRec.comp_off_used,
        comp_off_encashed: compOffRec.comp_off_encashed,
      },
      leaveRequests: (leaveRows || []) as Array<{
        id: string;
        leave_type: string;
        start_date: string;
        end_date: string;
        days_count: number;
        status: string;
      }>,
      targetMonth,
      pendingEncashmentDays,
    });

    const salaryRaw = Number(empRecords?.[targetUserId]?.base_monthly_salary ?? 0);
    const basicSalaryEstimate = Number.isFinite(salaryRaw) && salaryRaw > 0 ? salaryRaw : 0;

    return NextResponse.json(
      {
        success: true,
        userId: targetUserId,
        employeeName: profile?.full_name || actor.profile.full_name,
        balances,
        ledger,
        basicSalaryMonthly: basicSalaryEstimate,
        perDayEncashRateEstimate:
          basicSalaryEstimate > 0
            ? estimateBasicSalaryEncashmentAmount(basicSalaryEstimate, 1, 30)
            : 0,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to fetch Comp-Off summary';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

// POST /api/hr/comp-off - Grant or adjust Comp-Off (HR, Executive, or CEO only)
export async function POST(req: NextRequest) {
  const actor = await getAuthenticatedActor(req);
  if (!actor) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  if (!isHrOrLeadership(actor)) {
    return NextResponse.json(
      {
        success: false,
        error: 'Only HR, Executive Leadership, or the CEO can credit or adjust Comp-Off days.',
      },
      { status: 403 }
    );
  }

  try {
    const body = (await req.json()) as {
      targetUserId?: string;
      deltaDays?: number | string;
      extraHours?: number | string;
      reason?: string;
      workDate?: string;
    };

    const targetUserId = String(body?.targetUserId || '').trim();
    if (!targetUserId) {
      return NextResponse.json(
        { success: false, error: 'targetUserId is required.' },
        { status: 400 }
      );
    }

    const extraHoursNum =
      body?.extraHours !== undefined && body?.extraHours !== ''
        ? Number(body.extraHours)
        : undefined;

    let deltaDays =
      body?.deltaDays !== undefined && body?.deltaDays !== ''
        ? Number(body.deltaDays)
        : extraHoursNum !== undefined
          ? calculateCompOffFromExtraHours(extraHoursNum)
          : 0;

    deltaDays = Number(deltaDays.toFixed(1));

    if (!Number.isFinite(deltaDays) || deltaDays === 0) {
      return NextResponse.json(
        {
          success: false,
          error:
            extraHoursNum !== undefined && extraHoursNum < 4
              ? 'Minimum 4 qualifying extra hours is required to earn 0.5 day of Comp-Off.'
              : 'deltaDays must be a non-zero number (in 0.5-day increments).',
        },
        { status: 400 }
      );
    }

    if (Math.abs(deltaDays * 2 - Math.round(deltaDays * 2)) > 1e-6) {
      return NextResponse.json(
        { success: false, error: 'Comp-Off credits/adjustments must be in 0.5-day increments.' },
        { status: 400 }
      );
    }

    const supabaseAdmin = getSupabaseAdmin();
    const [{ data: targetProf }, currentRec] = await Promise.all([
      supabaseAdmin
        .from('user_profiles')
        .select('id, full_name, department')
        .eq('id', targetUserId)
        .maybeSingle(),
      resolveCompOffBalance(supabaseAdmin, targetUserId),
    ]);

    if (!targetProf) {
      return NextResponse.json(
        { success: false, error: 'Target employee profile not found.' },
        { status: 404 }
      );
    }

    const nextAllocated = Number((currentRec.comp_off_allocated + deltaDays).toFixed(1));
    const committedFloor = Number(
      (currentRec.comp_off_used + currentRec.comp_off_encashed).toFixed(1)
    );
    if (nextAllocated < committedFloor) {
      return NextResponse.json(
        {
          success: false,
          error: `Cannot reduce Comp-Off allocation (${nextAllocated}d) below already used/encashed days (${committedFloor}d).`,
        },
        { status: 400 }
      );
    }

    const savedRec = await persistCompOffBalanceRecord(supabaseAdmin, targetUserId, {
      ...currentRec,
      comp_off_allocated: nextAllocated,
    });

    const remainingAfter = Number(
      Math.max(0, savedRec.comp_off_allocated - savedRec.comp_off_used - savedRec.comp_off_encashed).toFixed(1)
    );

    const ledgerEntry = await appendCompOffLedgerEntry(supabaseAdmin, {
      user_id: targetUserId,
      entry_type: deltaDays > 0 ? 'CREDIT' : 'ADJUSTMENT',
      delta_days: deltaDays,
      extra_hours: extraHoursNum ?? null,
      encashment_amount: null,
      payout_month: null,
      status: 'APPROVED',
      reason: String(body?.reason || '').trim() || (deltaDays > 0 ? 'Comp-Off credited by leadership' : 'Comp-Off balance adjustment'),
      work_date:
        body?.workDate && /^\d{4}-\d{2}-\d{2}$/.test(body.workDate) ? body.workDate : null,
      granted_by: actor.user.id,
      granted_by_name: actor.profile.full_name || actor.profile.email,
      reviewed_by: actor.user.id,
      reviewed_by_name: actor.profile.full_name || actor.profile.email,
      reviewed_at: new Date().toISOString(),
    });

    const actorName = actor.profile.full_name || 'HR / Leadership';
    try {
      await dispatchDirectEmployeeNotifications({
        supabaseAdmin,
        recipientIds: [targetUserId],
        type: 'COMP_OFF_CREDITED',
        title:
          deltaDays > 0
            ? `Comp-Off Credited (+${deltaDays}d)`
            : `Comp-Off Balance Adjusted (${deltaDays}d)`,
        message: `${actorName} updated your Comp-Off (Earned Leave) balance by ${
          deltaDays > 0 ? `+${deltaDays}` : deltaDays
        } day(s). Remaining Comp-Off: ${remainingAfter} day(s).${
          ledgerEntry.reason ? ` Reason: ${ledgerEntry.reason}` : ''
        }`,
        senderName: actorName,
        senderId: actor.user.id,
        linkUrl: '/dashboard',
        priority: 'Normal',
      });
    } catch {
      // Non-blocking notification failure
    }

    return NextResponse.json({
      success: true,
      balance: {
        ...savedRec,
        comp_off_remaining: remainingAfter,
      },
      ledgerEntry,
      message: `Comp-Off ${deltaDays > 0 ? `credited (+${deltaDays}d)` : `adjusted (${deltaDays}d)`} for ${targetProf.full_name}.`,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to update Comp-Off balance';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
