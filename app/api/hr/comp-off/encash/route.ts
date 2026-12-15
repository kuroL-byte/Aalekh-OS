import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedActor } from '@/lib/serverSessionAuth';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { dispatchDirectEmployeeNotifications } from '@/lib/mentionNotifications';
import { readCloudJson } from '@/lib/cloudStorage';
import {
  computeEmployeeLeaveBalances,
  estimateBasicSalaryEncashmentAmount,
  getYyyyMmFromDateStr,
} from '@/lib/leaveBalance';
import {
  appendCompOffLedgerEntry,
  listCompOffLedgerEntries,
  persistCompOffBalanceRecord,
  resolveCompOffBalance,
  updateCompOffLedgerEntry,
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

// POST /api/hr/comp-off/encash - Request or Approve/Reject/Direct-Process Comp-Off Encashment
export async function POST(req: NextRequest) {
  const actor = await getAuthenticatedActor(req);
  if (!actor) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const elevated = isHrOrLeadership(actor);
  const supabaseAdmin = getSupabaseAdmin();

  try {
    const body = (await req.json()) as {
      action?: 'request' | 'approve' | 'reject' | 'direct_encash';
      entryId?: string;
      targetUserId?: string;
      days?: number | string;
      payoutMonth?: string;
      encashmentAmount?: number | string;
      reason?: string;
    };

    const action = body?.action || 'request';

    // 1. Employee requests Comp-Off Encashment
    if (action === 'request') {
      const targetUserId = String(body?.targetUserId || actor.user.id).trim();
      if (targetUserId !== actor.user.id && !elevated) {
        return NextResponse.json(
          { success: false, error: 'You can only request Comp-Off encashment for yourself.' },
          { status: 403 }
        );
      }

      const days = Number(Number(body?.days || 0).toFixed(1));
      if (!Number.isFinite(days) || days < 0.5 || Math.abs(days * 2 - Math.round(days * 2)) > 1e-6) {
        return NextResponse.json(
          { success: false, error: 'Encashment days must be at least 0.5 in 0.5-day increments.' },
          { status: 400 }
        );
      }

      const payoutMonth = getYyyyMmFromDateStr(body?.payoutMonth || undefined);
      const [{ data: leaveRows }, compOffRec, ledger, empRecords] = await Promise.all([
        supabaseAdmin
          .from('leave_requests')
          .select('id, leave_type, start_date, end_date, days_count, status')
          .eq('user_id', targetUserId),
        resolveCompOffBalance(supabaseAdmin, targetUserId),
        listCompOffLedgerEntries(supabaseAdmin, targetUserId),
        readCloudJson<Record<string, { base_monthly_salary?: number }>>('employee_records.json', {}),
      ]);

      const pendingEncashmentDays = ledger
        .filter((e) => e.entry_type === 'ENCASHMENT' && e.status === 'PENDING')
        .reduce((acc, e) => acc + Math.abs(Number(e.delta_days) || 0), 0);

      const balances = computeEmployeeLeaveBalances({
        profile: compOffRec,
        leaveRequests: (leaveRows || []) as Array<{
          id: string;
          leave_type: string;
          start_date: string;
          end_date: string;
          days_count: number;
          status: string;
        }>,
        pendingEncashmentDays,
      });

      if (days > balances.compOffAvailableForNewRequest) {
        return NextResponse.json(
          {
            success: false,
            error: `Insufficient Comp-Off (Earned Leave) balance for encashment: only ${balances.compOffAvailableForNewRequest} day(s) available.`,
          },
          { status: 400 }
        );
      }

      const basicSalary = Number(empRecords?.[targetUserId]?.base_monthly_salary ?? 0);
      const suggestedAmount =
        basicSalary > 0 ? estimateBasicSalaryEncashmentAmount(basicSalary, days, 30) : null;

      const entry = await appendCompOffLedgerEntry(supabaseAdmin, {
        user_id: targetUserId,
        entry_type: 'ENCASHMENT',
        delta_days: -days,
        extra_hours: null,
        encashment_amount: suggestedAmount,
        payout_month: payoutMonth,
        status: 'PENDING',
        reason:
          String(body?.reason || '').trim() ||
          `Comp-Off encashment requested for ${payoutMonth} payroll`,
        work_date: null,
        granted_by: actor.user.id,
        granted_by_name: actor.profile.full_name || actor.profile.email,
      });

      try {
        const { data: leaders } = await supabaseAdmin
          .from('user_profiles')
          .select('id')
          .in('department', ['ceo', 'super_admin', 'hr', 'admin', 'finance']);

        const recipientIds = (leaders || [])
          .map((l: { id: string }) => l.id)
          .filter((id) => id && id !== actor.user.id);

        if (recipientIds.length > 0) {
          await dispatchDirectEmployeeNotifications({
            supabaseAdmin,
            recipientIds,
            type: 'COMP_OFF_ENCASHMENT_REQUEST',
            title: `Comp-Off Encashment Requested · ${actor.profile.full_name}`,
            message: `${actor.profile.full_name} requested encashment of ${days} Comp-Off day(s) for ${payoutMonth}${
              suggestedAmount ? ` (Est. ₹${suggestedAmount.toLocaleString('en-IN')} on Basic)` : ''
            }.`,
            senderName: actor.profile.full_name || 'Employee',
            senderId: actor.user.id,
            linkUrl: '/hr',
            priority: 'High',
            alsoNotifyCeoDrawer: true,
          });
        }
      } catch {
        // Non-blocking notification failure
      }

      return NextResponse.json({
        success: true,
        entry,
        message: `Submitted Comp-Off encashment request for ${days} day(s) (${payoutMonth}).`,
      });
    }

    // All approval/rejection/direct encashment actions require HR / Executive / CEO
    if (!elevated) {
      return NextResponse.json(
        {
          success: false,
          error: 'Only HR, Executive Leadership, or CEO can approve or process Comp-Off encashments.',
        },
        { status: 403 }
      );
    }

    // 2. Direct encashment by HR / Executive / CEO on behalf of an employee
    if (action === 'direct_encash') {
      const targetUserId = String(body?.targetUserId || '').trim();
      const days = Number(Number(body?.days || 0).toFixed(1));
      if (!targetUserId || !Number.isFinite(days) || days < 0.5) {
        return NextResponse.json(
          { success: false, error: 'targetUserId and days (>= 0.5) are required.' },
          { status: 400 }
        );
      }

      const currentRec = await resolveCompOffBalance(supabaseAdmin, targetUserId);
      const remaining = Number(
        Math.max(
          0,
          currentRec.comp_off_allocated - currentRec.comp_off_used - currentRec.comp_off_encashed
        ).toFixed(1)
      );
      if (days > remaining) {
        return NextResponse.json(
          {
            success: false,
            error: `Cannot encash ${days} day(s): employee only has ${remaining} Comp-Off day(s) remaining.`,
          },
          { status: 400 }
        );
      }

      const payoutMonth = getYyyyMmFromDateStr(body?.payoutMonth || undefined);
      const explicitAmount =
        body?.encashmentAmount !== undefined && body?.encashmentAmount !== ''
          ? Math.max(0, Math.round(Number(body.encashmentAmount)))
          : null;

      const nextRec = await persistCompOffBalanceRecord(supabaseAdmin, targetUserId, {
        ...currentRec,
        comp_off_encashed: Number((currentRec.comp_off_encashed + days).toFixed(1)),
      });

      const entry = await appendCompOffLedgerEntry(supabaseAdmin, {
        user_id: targetUserId,
        entry_type: 'ENCASHMENT',
        delta_days: -days,
        extra_hours: null,
        encashment_amount: explicitAmount,
        payout_month: payoutMonth,
        status: 'APPROVED',
        reason:
          String(body?.reason || '').trim() ||
          `Comp-Off encashed for ${payoutMonth} payroll`,
        work_date: null,
        granted_by: actor.user.id,
        granted_by_name: actor.profile.full_name || actor.profile.email,
        reviewed_by: actor.user.id,
        reviewed_by_name: actor.profile.full_name || actor.profile.email,
        reviewed_at: new Date().toISOString(),
      });

      const [{ data: targetProf }, { data: financeLeaders }] = await Promise.all([
        supabaseAdmin
          .from('user_profiles')
          .select('full_name')
          .eq('id', targetUserId)
          .maybeSingle(),
        supabaseAdmin
          .from('user_profiles')
          .select('id')
          .in('department', ['finance', 'ceo', 'super_admin']),
      ]);

      const empName = targetProf?.full_name || 'Employee';
      const amountTxt = explicitAmount ? ` • Payout: ₹${explicitAmount.toLocaleString('en-IN')}` : '';

      try {
        await Promise.all([
          dispatchDirectEmployeeNotifications({
            supabaseAdmin,
            recipientIds: [targetUserId],
            type: 'COMP_OFF_ENCASHED',
            title: `Comp-Off Encashed (${days}d)`,
            message: `${actor.profile.full_name || 'HR'} processed encashment of ${days} Comp-Off day(s) for ${payoutMonth}${amountTxt}.`,
            senderName: actor.profile.full_name || 'HR / CEO',
            senderId: actor.user.id,
            linkUrl: '/dashboard',
            priority: 'Normal',
          }),
          dispatchDirectEmployeeNotifications({
            supabaseAdmin,
            recipientIds: (financeLeaders || []).map((f: { id: string }) => f.id).filter(Boolean),
            type: 'COMP_OFF_ENCASHMENT_PAYROLL',
            title: `Payroll Comp-Off Encashment · ${empName}`,
            message: `${empName}: ${days} Comp-Off day(s) encashed for ${payoutMonth}${amountTxt} (Approved by ${actor.profile.full_name}).`,
            senderName: actor.profile.full_name || 'HR / CEO',
            senderId: actor.user.id,
            linkUrl: '/finance',
            priority: 'High',
            alsoNotifyCeoDrawer: true,
          }),
        ]);
      } catch {
        // Non-blocking notification failure
      }

      return NextResponse.json({
        success: true,
        entry,
        balance: {
          ...nextRec,
          comp_off_remaining: Number(
            Math.max(0, nextRec.comp_off_allocated - nextRec.comp_off_used - nextRec.comp_off_encashed).toFixed(1)
          ),
        },
        message: `Encashed ${days} Comp-Off day(s) for ${empName}${amountTxt}.`,
      });
    }

    // 3. Approve or Reject an existing PENDING encashment request
    const entryId = String(body?.entryId || '').trim();
    if (!entryId) {
      return NextResponse.json({ success: false, error: 'entryId is required.' }, { status: 400 });
    }

    const allLedger = await listCompOffLedgerEntries(supabaseAdmin);
    const targetEntry = allLedger.find((e) => e.id === entryId);
    if (!targetEntry || targetEntry.entry_type !== 'ENCASHMENT') {
      return NextResponse.json(
        { success: false, error: 'Encashment request not found.' },
        { status: 404 }
      );
    }
    if (targetEntry.status !== 'PENDING') {
      return NextResponse.json(
        { success: false, error: `Encashment request is already ${targetEntry.status}.` },
        { status: 400 }
      );
    }

    const days = Math.abs(Number(targetEntry.delta_days) || 0);

    if (action === 'reject') {
      const updated = await updateCompOffLedgerEntry(supabaseAdmin, entryId, {
        status: 'REJECTED',
        reviewed_by: actor.user.id,
        reviewed_by_name: actor.profile.full_name || actor.profile.email,
        reviewed_at: new Date().toISOString(),
        reason: body?.reason
          ? `${targetEntry.reason || ''} (Rejected: ${String(body.reason).trim()})`.trim()
          : targetEntry.reason,
      });

      try {
        await dispatchDirectEmployeeNotifications({
          supabaseAdmin,
          recipientIds: [targetEntry.user_id],
          type: 'COMP_OFF_ENCASHMENT_REJECTED',
          title: 'Comp-Off Encashment Declined',
          message: `Your request to encash ${days} Comp-Off day(s) was declined by ${actor.profile.full_name || 'HR/CEO'}. Days remain in your Comp-Off leave balance.`,
          senderName: actor.profile.full_name || 'HR / CEO',
          senderId: actor.user.id,
          linkUrl: '/dashboard',
          priority: 'Normal',
        });
      } catch {
        // Non-blocking notification failure
      }

      return NextResponse.json({
        success: true,
        entry: updated,
        message: 'Comp-Off encashment request declined.',
      });
    }

    // Approve pending encashment
    const currentRec = await resolveCompOffBalance(supabaseAdmin, targetEntry.user_id);
    const remaining = Number(
      Math.max(
        0,
        currentRec.comp_off_allocated - currentRec.comp_off_used - currentRec.comp_off_encashed
      ).toFixed(1)
    );
    if (days > remaining) {
      return NextResponse.json(
        {
          success: false,
          error: `Cannot approve encashment of ${days} day(s): employee only has ${remaining} Comp-Off day(s) remaining.`,
        },
        { status: 400 }
      );
    }

    const finalAmount =
      body?.encashmentAmount !== undefined && body?.encashmentAmount !== ''
        ? Math.max(0, Math.round(Number(body.encashmentAmount)))
        : targetEntry.encashment_amount ?? null;
    const payoutMonth = body?.payoutMonth
      ? getYyyyMmFromDateStr(body.payoutMonth)
      : targetEntry.payout_month || getYyyyMmFromDateStr();

    const nextRec = await persistCompOffBalanceRecord(supabaseAdmin, targetEntry.user_id, {
      ...currentRec,
      comp_off_encashed: Number((currentRec.comp_off_encashed + days).toFixed(1)),
    });

    const updatedEntry = await updateCompOffLedgerEntry(supabaseAdmin, entryId, {
      status: 'APPROVED',
      encashment_amount: finalAmount,
      payout_month: payoutMonth,
      reviewed_by: actor.user.id,
      reviewed_by_name: actor.profile.full_name || actor.profile.email,
      reviewed_at: new Date().toISOString(),
    });

    const [{ data: targetProf }, { data: financeLeaders }] = await Promise.all([
      supabaseAdmin
        .from('user_profiles')
        .select('full_name')
        .eq('id', targetEntry.user_id)
        .maybeSingle(),
      supabaseAdmin
        .from('user_profiles')
        .select('id')
        .in('department', ['finance', 'ceo', 'super_admin']),
    ]);
    const empName = targetProf?.full_name || 'Employee';
    const amountTxt = finalAmount ? ` • ₹${finalAmount.toLocaleString('en-IN')}` : '';

    try {
      await Promise.all([
        dispatchDirectEmployeeNotifications({
          supabaseAdmin,
          recipientIds: [targetEntry.user_id],
          type: 'COMP_OFF_ENCASHED',
          title: `Comp-Off Encashment Approved (${days}d)`,
          message: `${actor.profile.full_name || 'HR/CEO'} approved encashment of ${days} Comp-Off day(s) for ${payoutMonth}${amountTxt}.`,
          senderName: actor.profile.full_name || 'HR / CEO',
          senderId: actor.user.id,
          linkUrl: '/dashboard',
          priority: 'High',
        }),
        dispatchDirectEmployeeNotifications({
          supabaseAdmin,
          recipientIds: (financeLeaders || []).map((f: { id: string }) => f.id).filter(Boolean),
          type: 'COMP_OFF_ENCASHMENT_PAYROLL',
          title: `Payroll Comp-Off Encashment · ${empName}`,
          message: `${empName}: ${days} Comp-Off day(s) encashed for ${payoutMonth}${amountTxt}.`,
          senderName: actor.profile.full_name || 'HR / CEO',
          senderId: actor.user.id,
          linkUrl: '/finance',
          priority: 'High',
          alsoNotifyCeoDrawer: true,
        }),
      ]);
    } catch {
      // Non-blocking notification failure
    }

    return NextResponse.json({
      success: true,
      entry: updatedEntry,
      balance: {
        ...nextRec,
        comp_off_remaining: Number(
          Math.max(0, nextRec.comp_off_allocated - nextRec.comp_off_used - nextRec.comp_off_encashed).toFixed(1)
        ),
      },
      message: `Approved Comp-Off encashment (${days}d) for ${empName}${amountTxt}.`,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to process Comp-Off encashment';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
