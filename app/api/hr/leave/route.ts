import { NextRequest, NextResponse } from 'next/server';
import { start } from 'workflow/api';
import { handleLeaveGovernanceWorkflow } from '@/workflows/leaveLifecycle';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { getAuthenticatedActor } from '@/lib/serverSessionAuth';
import { verifyDelegatePresence } from '@/lib/presenceVerification';
import { dispatchDirectEmployeeNotifications } from '@/lib/mentionNotifications';
import { isExecutiveRole } from '@/lib/projectAccess';
import {
  applyApprovedLeaveDeduction,
  isMissingColumnOrSchemaError,
  listCompOffLedgerEntries,
  resolveCompOffBalance,
} from '@/lib/leaveServer';
import {
  ANNUAL_DEFAULT_LEAVE_QUOTA,
  computeEmployeeLeaveBalances,
  getYyyyMmFromDateStr,
  isHalfDayLeaveType,
  validateLeaveQuotaRequest,
} from '@/lib/leaveBalance';
import {
  isActivePendingLeaveStatus,
  isApprovedLeaveStatus,
  isPendingDesignatedStatus,
} from '@/lib/leaveWorkflow';
import {
  extractDelegationInfo,
  formatReasonWithDelegation,
  getCleanReason,
} from '@/lib/delegationUtils';

function buildTaggedReason(
  baseText: string,
  extraRemark: string | undefined,
  delegationMeta: {
    toId?: string | null;
    toName?: string | null;
    notes?: string | null;
    status: 'pending' | 'accepted' | 'declined';
    acceptedAt?: string | null;
    delegationVerified?: boolean;
    approverId?: string | null;
    approverName?: string | null;
    approverApprovedAt?: string | null;
    approverNote?: string | null;
  }
): string {
  const clean = getCleanReason(baseText);
  const combined = extraRemark?.trim() ? `${clean ? `${clean} ` : ''}(${extraRemark.trim()})` : clean;
  return formatReasonWithDelegation(combined, delegationMeta);
}

// POST /api/hr/leave - Create or update a leave request with Designated Approver & Presence Verification
export async function POST(req: NextRequest) {
  try {
    const sessionActor = await getAuthenticatedActor(req);
    if (!sessionActor) {
      return NextResponse.json(
        { success: false, error: 'Authentication required.' },
        { status: 401 }
      );
    }

    const body = await req.json();
    const {
      leaveId,
      userId: requestedUserId,
      leaveType,
      startDate,
      endDate,
      daysCount,
      reason,
      designatedApproverId,
      delegatedPersonId,
      delegationNotes,
    } = body;

    const actorDeptLower = (sessionActor.profile.department || '').toLowerCase().trim();
    const canActOnBehalf =
      sessionActor.isExecutive ||
      actorDeptLower === 'hr' ||
      actorDeptLower === 'admin' ||
      actorDeptLower === 'office_admin';
    const userId = String(requestedUserId || sessionActor.user.id).trim();
    if (userId !== sessionActor.user.id && !canActOnBehalf) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: you can only submit leave requests for yourself.' },
        { status: 403 }
      );
    }

    if (!userId || !leaveType || !startDate || !endDate) {
      return NextResponse.json(
        { success: false, error: 'userId, leaveType, startDate, and endDate are required.' },
        { status: 400 }
      );
    }

    if (new Date(endDate) < new Date(startDate)) {
      return NextResponse.json(
        { success: false, error: 'End date cannot be prior to start date.' },
        { status: 400 }
      );
    }

    if (!designatedApproverId) {
      return NextResponse.json(
        { success: false, error: 'Please select a Designated Approver (colleague or supervisor).' },
        { status: 400 }
      );
    }

    if (designatedApproverId === userId) {
      return NextResponse.json(
        { success: false, error: 'You cannot select yourself as your Designated Approver.' },
        { status: 400 }
      );
    }

    if (delegatedPersonId && delegatedPersonId === userId) {
      return NextResponse.json(
        { success: false, error: 'You cannot delegate work duties to yourself.' },
        { status: 400 }
      );
    }

    const supabaseAdmin = getSupabaseAdmin();

    // 1. Validate leave quota balance (Monthly 2 limit, Annual 24/yr, and separate Comp-Off balance)
    const isHalfDay = isHalfDayLeaveType(leaveType);
    const finalDays = isHalfDay ? 0.5 : Number(daysCount || 1);
    const finalEnd = isHalfDay ? startDate : endDate;

    const [{ data: applicantProfile }, { data: existingLeaves }, compOffRec, ledger] =
      await Promise.all([
        supabaseAdmin
          .from('user_profiles')
          .select('id, full_name, allocated_leaves_per_year, leaves_taken')
          .eq('id', userId)
          .maybeSingle(),
        supabaseAdmin
          .from('leave_requests')
          .select('id, leave_type, start_date, end_date, days_count, status')
          .eq('user_id', userId),
        resolveCompOffBalance(supabaseAdmin, userId),
        listCompOffLedgerEntries(supabaseAdmin, userId),
      ]);

    const pendingEncashmentDays = ledger
      .filter((entry) => entry.entry_type === 'ENCASHMENT' && entry.status === 'PENDING')
      .reduce((acc, entry) => acc + Math.abs(Number(entry.delta_days) || 0), 0);

    const balances = computeEmployeeLeaveBalances({
      profile: {
        allocated_leaves_per_year:
          applicantProfile?.allocated_leaves_per_year ?? ANNUAL_DEFAULT_LEAVE_QUOTA,
        leaves_taken: applicantProfile?.leaves_taken ?? 0,
        comp_off_allocated: compOffRec.comp_off_allocated,
        comp_off_used: compOffRec.comp_off_used,
        comp_off_encashed: compOffRec.comp_off_encashed,
      },
      leaveRequests: (existingLeaves || []) as Array<{
        id: string;
        leave_type: string;
        start_date: string;
        end_date: string;
        days_count: number;
        status: string;
      }>,
      targetMonth: getYyyyMmFromDateStr(startDate),
      pendingEncashmentDays,
      excludeLeaveId: leaveId || null,
    });

    const quotaCheck = validateLeaveQuotaRequest({
      balances,
      leaveType,
      requestedDays: finalDays,
    });

    if (!quotaCheck.ok) {
      return NextResponse.json(
        { success: false, error: quotaCheck.error || 'Leave quota exceeded.' },
        { status: 400 }
      );
    }

    // 2. Presence Verification Check when a delegated colleague is tagged
    let delegationVerified = false;
    let delegatedPersonName: string | null = null;
    if (delegatedPersonId) {
      const presence = await verifyDelegatePresence({
        supabaseAdmin,
        delegatedPersonId,
        startDate,
        endDate: finalEnd,
      });

      if (!presence.valid) {
        return NextResponse.json(
          {
            success: false,
            code: 'DELEGATION_PRESENCE_FAILED',
            error: presence.error,
            reasonCode: presence.reasonCode,
          },
          { status: 400 }
        );
      }

      delegationVerified = true;
      delegatedPersonName = presence.colleagueName;
    }

    // 3. Resolve Designated Approver name
    const { data: approverProfile } = await supabaseAdmin
      .from('user_profiles')
      .select('id, full_name')
      .eq('id', designatedApproverId)
      .maybeSingle();

    const designatedApproverName = approverProfile?.full_name || 'Designated Approver';
    const hasDelegate = Boolean(delegatedPersonId);

    const payloadReason = formatReasonWithDelegation(String(reason || '').trim(), {
      toId: delegatedPersonId || null,
      toName: delegatedPersonName,
      notes: String(delegationNotes || '').trim(),
      status: hasDelegate ? 'pending' : 'accepted',
      delegationVerified,
      approverId: designatedApproverId,
      approverName: designatedApproverName,
    });

    const fullFields = {
      leave_type: leaveType,
      start_date: startDate,
      end_date: finalEnd,
      days_count: finalDays,
      reason: payloadReason,
      status: 'PENDING_DESIGNATED',
      designated_approver_id: designatedApproverId,
      delegated_person_id: delegatedPersonId || null,
      delegation_verified: delegationVerified,
      delegated_to_id: delegatedPersonId || null,
      delegated_to_name: delegatedPersonName,
      delegation_notes: String(delegationNotes || '').trim() || null,
      delegation_status: hasDelegate ? 'pending' : 'accepted',
    };

    const coreFields = {
      leave_type: leaveType,
      start_date: startDate,
      end_date: finalEnd,
      days_count: finalDays,
      reason: payloadReason,
      status: 'PENDING_DESIGNATED',
      designated_approver_id: designatedApproverId,
      delegated_person_id: delegatedPersonId || null,
      delegation_verified: delegationVerified,
    };

    const executeWrite = async (payload: Record<string, unknown>) => {
      if (leaveId) {
        return supabaseAdmin
          .from('leave_requests')
          .update(payload)
          .eq('id', leaveId)
          .select()
          .maybeSingle();
      }
      return supabaseAdmin
        .from('leave_requests')
        .insert({ user_id: userId, ...payload })
        .select()
        .maybeSingle();
    };

    let { data: savedRow, error: writeErr } = await executeWrite(fullFields);

    // Fallback if optional migration columns from 20261110/20261112 are missing
    if (writeErr && isMissingColumnOrSchemaError(writeErr)) {
      const retry = await executeWrite(coreFields);
      savedRow = retry.data;
      writeErr = retry.error;
    }

    // Integer fallback for 0.5 days on legacy integer days_count column
    if (writeErr && (writeErr as { code?: string }).code === '22P02') {
      const cleanWithHalfNote = `[Half Day Request - 0.5d] ${String(reason || '').trim()}`;
      const halfReason = formatReasonWithDelegation(cleanWithHalfNote, {
        toId: delegatedPersonId || null,
        toName: delegatedPersonName,
        notes: String(delegationNotes || '').trim(),
        status: hasDelegate ? 'pending' : 'accepted',
        delegationVerified,
        approverId: designatedApproverId,
        approverName: designatedApproverName,
      });
      const intFields = {
        ...coreFields,
        days_count: Math.ceil(finalDays),
        reason: halfReason,
      };
      const retry = await executeWrite(intFields);
      savedRow = retry.data;
      writeErr = retry.error;
    }

    // Legacy status check fallback if pre-migration DB rejects 'PENDING_DESIGNATED'
    if (writeErr && (writeErr as { code?: string }).code === '23514') {
      const legacyRetry = await executeWrite({
        ...coreFields,
        days_count: isHalfDay ? Math.ceil(finalDays) : finalDays,
        status: 'pending',
      });
      savedRow = legacyRetry.data;
      writeErr = legacyRetry.error;
    }

    if (writeErr) {
      return NextResponse.json(
        { success: false, error: writeErr.message },
        { status: 500 }
      );
    }

    let workflowRunId: string | null = null;
    if (!leaveId && savedRow?.id) {
      const applicantDisplay = String(applicantProfile?.full_name || 'Studio Member');
      // Synchronous realtime notifications via employee_notifications + ceo_notifications
      try {
        const [{ data: leadershipProfiles }] = await Promise.all([
          supabaseAdmin
            .from('user_profiles')
            .select('id, department')
            .in('department', ['ceo', 'super_admin', 'hr', 'admin', 'office_admin', 'it']),
        ]);

        const hrCeoIds = (leadershipProfiles || [])
          .map((p: { id: string }) => p.id)
          .filter((id) => id && id !== userId && id !== designatedApproverId && id !== delegatedPersonId);

        await Promise.all([
          dispatchDirectEmployeeNotifications({
            supabaseAdmin,
            recipientIds: [String(designatedApproverId)],
            type: 'LEAVE_APPROVAL',
            title: `Leave Approval Requested · ${applicantDisplay}`,
            message: `${applicantDisplay} applied for ${leaveType} (${startDate} → ${finalEnd}, ${finalDays}d) and selected you as Designated Approver.`,
            senderName: applicantDisplay,
            senderId: String(userId),
            linkUrl: '/hr',
            priority: 'High',
            alsoNotifyCeoDrawer: true,
          }),
          delegatedPersonId
            ? dispatchDirectEmployeeNotifications({
                supabaseAdmin,
                recipientIds: [String(delegatedPersonId)],
                type: 'TASK_DELEGATION',
                title: `Work Delegated to You · ${applicantDisplay}`,
                message: `${applicantDisplay} delegated duties to you during ${leaveType} (${startDate} → ${finalEnd}). Click to Accept or Decline.`,
                senderName: applicantDisplay,
                senderId: String(userId),
                linkUrl: '/dashboard',
                priority: 'High',
              })
            : Promise.resolve(0),
          hrCeoIds.length > 0
            ? dispatchDirectEmployeeNotifications({
                supabaseAdmin,
                recipientIds: hrCeoIds,
                type: 'LEAVE_APPLIED',
                title: `New Leave Applied · ${applicantDisplay}`,
                message: `${applicantDisplay} requested ${finalDays}d ${leaveType} (${startDate} → ${finalEnd}).`,
                senderName: applicantDisplay,
                senderId: String(userId),
                linkUrl: '/hr',
                priority: 'Normal',
                alsoNotifyCeoDrawer: true,
              })
            : Promise.resolve(0),
        ]);
      } catch (notifErr) {
        console.warn('[API hr/leave POST] Non-blocking notification dispatch warning:', notifErr);
      }

      try {
        const run = await start(handleLeaveGovernanceWorkflow, [
          {
            leaveId: String(savedRow.id),
            userId: String(userId),
            applicantName: String(applicantProfile?.full_name || 'Studio Member'),
            leaveType: String(leaveType),
            startDate: String(startDate),
            endDate: String(finalEnd),
            daysCount: finalDays,
            designatedApproverId: String(designatedApproverId),
            designatedApproverName: String(designatedApproverName || 'Designated Approver'),
            delegatedPersonId: delegatedPersonId ? String(delegatedPersonId) : null,
            delegatedPersonName,
          },
        ]);
        workflowRunId = run.runId;
      } catch (wfErr) {
        console.warn('[Leave Governance Workflow Fallback]:', wfErr);
      }
    }

    return NextResponse.json({
      success: true,
      record: savedRow,
      delegation_verified: delegationVerified,
      workflowRunId,
      message: `Leave application submitted to Designated Approver (${designatedApproverName})${
        delegatedPersonName ? ` with verified handover to ${delegatedPersonName}` : ''
      }.`,
    });
  } catch (err: unknown) {
    console.error('[API hr/leave POST] Error:', err);
    return NextResponse.json(
      { success: false, error: (err as Error)?.message || 'Failed to save leave request' },
      { status: 500 }
    );
  }
}

// PATCH /api/hr/leave - Multi-tier status transitions (designated_approve | hr_verify | ceo_approve | reject | edit_terms)
export async function PATCH(req: NextRequest) {
  try {
    const sessionActor = await getAuthenticatedActor(req);
    if (!sessionActor) {
      return NextResponse.json(
        { success: false, error: 'Authentication required.' },
        { status: 401 }
      );
    }

    const body = await req.json();
    const { leaveId, action, note, terms } = body;
    const actorId = sessionActor.user.id;

    if (!leaveId || !action) {
      return NextResponse.json(
        { success: false, error: 'leaveId and action are required.' },
        { status: 400 }
      );
    }

    const supabaseAdmin = getSupabaseAdmin();

    const [{ data: leave, error: leaveErr }, { data: actor }] = await Promise.all([
      supabaseAdmin.from('leave_requests').select('*').eq('id', leaveId).maybeSingle(),
      supabaseAdmin
        .from('user_profiles')
        .select('id, full_name, department, role_title, designation, email')
        .eq('id', actorId)
        .maybeSingle(),
    ]);

    if (leaveErr || !leave) {
      return NextResponse.json(
        { success: false, error: leaveErr?.message || 'Leave request not found.' },
        { status: 404 }
      );
    }

    const actorDept = (actor?.department || '').toLowerCase().trim();
    const isCEO = isExecutiveRole(
      actor?.department,
      actor?.role_title,
      actor?.designation,
      actor?.email,
      actor?.full_name
    );
    const isHR = actorDept === 'hr' || actorDept === 'admin' || actorDept === 'office_admin';
    const delegation = extractDelegationInfo(leave);
    const designatedApproverId =
      leave.designated_approver_id || delegation.designated_approver_id || null;
    const isDesignatedApprover = Boolean(designatedApproverId && designatedApproverId === actorId);
    const now = new Date().toISOString();

    if (action === 'designated_approve') {
      if (!isDesignatedApprover && !isCEO) {
        return NextResponse.json(
          { success: false, error: 'Only the selected Designated Approver or CEO can perform Tier-1 sign-off.' },
          { status: 403 }
        );
      }

      if (delegation.delegated_to_id && delegation.delegation_status !== 'accepted') {
        return NextResponse.json(
          {
            success: false,
            error: `Cannot forward to HR: ${delegation.delegated_to_name || 'the delegated colleague'} has not accepted handover responsibilities yet.`,
          },
          { status: 400 }
        );
      }

      const updatedReason = buildTaggedReason(
        leave.reason,
        note ? `Designated Approver (${actor?.full_name || 'Supervisor'}): ${note}` : undefined,
        {
          toId: delegation.delegated_to_id,
          toName: delegation.delegated_to_name,
          notes: delegation.delegation_notes,
          status: (delegation.delegation_status as 'pending' | 'accepted' | 'declined') || 'accepted',
          acceptedAt: delegation.delegated_accepted_at,
          delegationVerified: Boolean(delegation.delegation_verified),
          approverId: designatedApproverId,
          approverName: delegation.designated_approver_name || actor?.full_name || 'Designated Approver',
          approverApprovedAt: now,
          approverNote: note?.trim() || null,
        }
      );

      let { data: updated, error: upErr } = await supabaseAdmin
        .from('leave_requests')
        .update({
          status: 'PENDING_HR',
          designated_approved_at: now,
          designated_approver_note: note?.trim() || null,
          reason: updatedReason,
        })
        .eq('id', leaveId)
        .select()
        .maybeSingle();

      if (upErr && isMissingColumnOrSchemaError(upErr)) {
        const retry = await supabaseAdmin
          .from('leave_requests')
          .update({
            status: 'PENDING_HR',
            reason: updatedReason,
          })
          .eq('id', leaveId)
          .select()
          .maybeSingle();
        updated = retry.data;
        upErr = retry.error;
      }

      if (upErr && (upErr as { code?: string }).code === '23514') {
        const retry = await supabaseAdmin
          .from('leave_requests')
          .update({
            status: 'pending',
            reason: updatedReason,
          })
          .eq('id', leaveId)
          .select()
          .maybeSingle();
        updated = retry.data;
        upErr = retry.error;
      }

      if (upErr) throw upErr;

      return NextResponse.json({
        success: true,
        record: updated,
        status: updated?.status || 'PENDING_HR',
        message: 'Approved by Designated Approver and routed to HR Verification.',
      });
    }

    if (action === 'hr_verify') {
      if (!isHR && !isCEO) {
        return NextResponse.json(
          { success: false, error: 'Only HR, Admin, or CEO can verify leave requests.' },
          { status: 403 }
        );
      }

      if (isPendingDesignatedStatus(leave.status) && !isCEO) {
        return NextResponse.json(
          {
            success: false,
            error: `Cannot verify yet: awaiting Tier-1 sign-off from Designated Approver (${delegation.designated_approver_name || 'Supervisor'}).`,
          },
          { status: 400 }
        );
      }

      if (delegation.delegated_to_id && delegation.delegation_status !== 'accepted') {
        return NextResponse.json(
          {
            success: false,
            error: `Cannot verify or escalate to CEO: ${delegation.delegated_to_name || 'the delegated colleague'} has not accepted handover responsibilities yet.`,
          },
          { status: 400 }
        );
      }

      const updatedReason = buildTaggedReason(
        leave.reason,
        note ? `HR Verification Note: ${note}` : undefined,
        {
          toId: delegation.delegated_to_id,
          toName: delegation.delegated_to_name,
          notes: delegation.delegation_notes,
          status: (delegation.delegation_status as 'pending' | 'accepted' | 'declined') || 'accepted',
          acceptedAt: delegation.delegated_accepted_at,
          delegationVerified: Boolean(delegation.delegation_verified),
          approverId: designatedApproverId,
          approverName: delegation.designated_approver_name,
          approverApprovedAt: delegation.designated_approved_at,
          approverNote: delegation.designated_approver_note,
        }
      );

      const { data: updated, error: upErr } = await supabaseAdmin
        .from('leave_requests')
        .update({
          status: 'hr_verified',
          reviewed_by: actorId,
          reason: updatedReason,
        })
        .eq('id', leaveId)
        .select()
        .maybeSingle();

      if (upErr) throw upErr;

      return NextResponse.json({
        success: true,
        record: updated,
        status: 'hr_verified',
        message: 'Leave verified by HR and forwarded to CEO for final approval.',
      });
    }

    if (action === 'ceo_approve') {
      if (!isCEO) {
        return NextResponse.json(
          { success: false, error: 'Only CEO or Super Admin can grant final leave approval and deduct quota.' },
          { status: 403 }
        );
      }

      const updatedReason = buildTaggedReason(
        leave.reason,
        note ? `CEO Approval Remarks: ${note}` : undefined,
        {
          toId: delegation.delegated_to_id,
          toName: delegation.delegated_to_name,
          notes: delegation.delegation_notes,
          status: (delegation.delegation_status as 'pending' | 'accepted' | 'declined') || 'accepted',
          acceptedAt: delegation.delegated_accepted_at,
          delegationVerified: Boolean(delegation.delegation_verified),
          approverId: designatedApproverId,
          approverName: delegation.designated_approver_name,
          approverApprovedAt: delegation.designated_approved_at || now,
          approverNote: delegation.designated_approver_note,
        }
      );

      let { data: updated, error: upErr } = await supabaseAdmin
        .from('leave_requests')
        .update({
          status: 'APPROVED',
          reviewed_by: actorId,
          reason: updatedReason,
        })
        .eq('id', leaveId)
        .select()
        .maybeSingle();

      if (upErr && (upErr as { code?: string }).code === '23514') {
        const retry = await supabaseAdmin
          .from('leave_requests')
          .update({
            status: 'approved',
            reviewed_by: actorId,
            reason: updatedReason,
          })
          .eq('id', leaveId)
          .select()
          .maybeSingle();
        updated = retry.data;
        upErr = retry.error;
      }

      if (upErr) throw upErr;

      let deductionResult: { bucket: string; newValue: number | null } = {
        bucket: 'standard',
        newValue: null,
      };
      if (!isApprovedLeaveStatus(leave.status) && leave.user_id) {
        deductionResult = await applyApprovedLeaveDeduction(
          supabaseAdmin,
          leave.user_id,
          leave.leave_type,
          Number(leave.days_count)
        );
      }

      return NextResponse.json({
        success: true,
        record: updated,
        status: updated?.status || 'APPROVED',
        deduction_bucket: deductionResult.bucket,
        leaves_taken: deductionResult.bucket === 'standard' ? deductionResult.newValue : null,
        comp_off_used: deductionResult.bucket === 'comp_off' ? deductionResult.newValue : null,
        message:
          deductionResult.bucket === 'comp_off'
            ? 'Leave approved by CEO and deducted from Comp-Off (Earned Leave) balance.'
            : deductionResult.bucket === 'unpaid'
              ? 'Unpaid Leave approved by CEO (no paid quota deducted).'
              : 'Leave approved by CEO and annual/monthly quota updated.',
      });
    }

    if (action === 'reject') {
      const canReject =
        isCEO || isHR || (isPendingDesignatedStatus(leave.status) && isDesignatedApprover);
      if (!canReject) {
        return NextResponse.json(
          { success: false, error: 'You do not have authority to deny this leave request.' },
          { status: 403 }
        );
      }

      const authorityLabel = isCEO ? 'CEO' : isHR ? 'HR' : 'Designated Approver';
      const updatedReason = buildTaggedReason(
        leave.reason,
        note ? `${authorityLabel} Rejection Note: ${note}` : undefined,
        {
          toId: delegation.delegated_to_id,
          toName: delegation.delegated_to_name,
          notes: delegation.delegation_notes,
          status: (delegation.delegation_status as 'pending' | 'accepted' | 'declined') || 'pending',
          acceptedAt: delegation.delegated_accepted_at,
          delegationVerified: Boolean(delegation.delegation_verified),
          approverId: designatedApproverId,
          approverName: delegation.designated_approver_name,
          approverApprovedAt: delegation.designated_approved_at,
          approverNote: delegation.designated_approver_note,
        }
      );

      let { data: updated, error: upErr } = await supabaseAdmin
        .from('leave_requests')
        .update({
          status: 'REJECTED',
          reviewed_by: actorId,
          reason: updatedReason,
        })
        .eq('id', leaveId)
        .select()
        .maybeSingle();

      if (upErr && (upErr as { code?: string }).code === '23514') {
        const retry = await supabaseAdmin
          .from('leave_requests')
          .update({
            status: 'rejected',
            reviewed_by: actorId,
            reason: updatedReason,
          })
          .eq('id', leaveId)
          .select()
          .maybeSingle();
        updated = retry.data;
        upErr = retry.error;
      }

      if (upErr) throw upErr;

      if (isApprovedLeaveStatus(leave.status) && leave.user_id) {
        await applyApprovedLeaveDeduction(
          supabaseAdmin,
          leave.user_id,
          leave.leave_type,
          -Number(leave.days_count)
        );
      }

      return NextResponse.json({
        success: true,
        record: updated,
        status: updated?.status || 'REJECTED',
        message: `Leave application denied by ${authorityLabel}.`,
      });
    }

    if (action === 'edit_terms' && terms) {
      const canEdit =
        isCEO ||
        isHR ||
        (leave.user_id === actorId && isActivePendingLeaveStatus(leave.status));
      if (!canEdit) {
        return NextResponse.json(
          { success: false, error: 'You do not have permission to modify this leave request.' },
          { status: 403 }
        );
      }

      const oldDays = Number(leave.days_count);
      const newDays = Number(terms.days_count ?? oldDays);
      const nextLeaveType = terms.leave_type ?? leave.leave_type;
      const isHalf = isHalfDayLeaveType(nextLeaveType);
      const finalDays = isHalf ? 0.5 : newDays;
      const finalEnd = isHalf ? terms.start_date : terms.end_date;

      const updatedReason = buildTaggedReason(
        terms.reason ?? leave.reason,
        undefined,
        {
          toId: delegation.delegated_to_id,
          toName: delegation.delegated_to_name,
          notes: delegation.delegation_notes,
          status: (delegation.delegation_status as 'pending' | 'accepted' | 'declined') || 'pending',
          acceptedAt: delegation.delegated_accepted_at,
          delegationVerified: Boolean(delegation.delegation_verified),
          approverId: designatedApproverId,
          approverName: delegation.designated_approver_name,
          approverApprovedAt: delegation.designated_approved_at,
          approverNote: delegation.designated_approver_note,
        }
      );

      let { data: updated, error: upErr } = await supabaseAdmin
        .from('leave_requests')
        .update({
          leave_type: terms.leave_type ?? leave.leave_type,
          start_date: terms.start_date ?? leave.start_date,
          end_date: finalEnd ?? leave.end_date,
          days_count: finalDays,
          reason: updatedReason,
        })
        .eq('id', leaveId)
        .select()
        .maybeSingle();

      if (upErr && (upErr as { code?: string }).code === '22P02') {
        const retry = await supabaseAdmin
          .from('leave_requests')
          .update({
            leave_type: terms.leave_type ?? leave.leave_type,
            start_date: terms.start_date ?? leave.start_date,
            end_date: finalEnd ?? leave.end_date,
            days_count: Math.ceil(finalDays),
            reason: updatedReason,
          })
          .eq('id', leaveId)
          .select()
          .maybeSingle();
        updated = retry.data;
        upErr = retry.error;
      }

      if (upErr) throw upErr;

      if (isApprovedLeaveStatus(leave.status) && leave.user_id) {
        if (nextLeaveType !== leave.leave_type) {
          await applyApprovedLeaveDeduction(supabaseAdmin, leave.user_id, leave.leave_type, -oldDays);
          await applyApprovedLeaveDeduction(supabaseAdmin, leave.user_id, nextLeaveType, finalDays);
        } else {
          const delta = finalDays - oldDays;
          if (delta !== 0) {
            await applyApprovedLeaveDeduction(supabaseAdmin, leave.user_id, leave.leave_type, delta);
          }
        }
      }

      return NextResponse.json({
        success: true,
        record: updated,
        message: 'Leave parameters updated cleanly.',
      });
    }

    return NextResponse.json(
      { success: false, error: `Unsupported action: ${action}` },
      { status: 400 }
    );
  } catch (err: unknown) {
    console.error('[API hr/leave PATCH] Error:', err);
    return NextResponse.json(
      { success: false, error: (err as Error)?.message || 'Failed to update leave request' },
      { status: 500 }
    );
  }
}

