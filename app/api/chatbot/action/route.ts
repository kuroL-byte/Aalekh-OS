import { NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { start } from 'workflow/api';
import { requireChatbotEmployee, type ChatbotEmployeeProfile } from '@/lib/chatbot/supabaseServer';
import {
  finalizeProposalStatus,
  getActionProposal,
  validatePendingProposalOwnership,
  type ChatbotActionProposal,
} from '@/lib/chatbot/actionProposals';
import { isHrOrExecutive } from '@/lib/chatbot/agentTools';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import {
  ANNUAL_DEFAULT_LEAVE_QUOTA,
  computeEmployeeLeaveBalances,
  getYyyyMmFromDateStr,
  isHalfDayLeaveType,
  validateLeaveQuotaRequest,
} from '@/lib/leaveBalance';
import { listCompOffLedgerEntries, resolveCompOffBalance } from '@/lib/leaveServer';
import { createCeoMeetingToken } from '@/lib/ceoTokensServer';
import type { CeoMeetingMode, CeoTokenPriority } from '@/lib/ceoTokens';
import { readCloudJson, writeCloudJson } from '@/lib/cloudStorage';
import { verifyDelegatePresence } from '@/lib/presenceVerification';
import {
  dispatchDirectEmployeeNotifications,
  dispatchMentionNotifications,
} from '@/lib/mentionNotifications';
import {
  crossReferenceWithCeoMatrix,
  filterProjectsForUser,
  type MinimalProject,
  type ProjectExtendedDetails,
} from '@/lib/projectAccess';
import { FEATURE_FLAGS } from '@/lib/featureFlags';
import {
  extractDelegationInfo,
  formatReasonWithDelegation,
} from '@/lib/delegationUtils';
import {
  ACTIVE_LEAVE_STATUSES,
  isApprovedLeaveStatus,
} from '@/lib/leaveWorkflow';
import { isMissingColumnOrSchemaError } from '@/lib/leaveServer';
import { handleLeaveGovernanceWorkflow } from '@/workflows/leaveLifecycle';
import {
  NOTE_DETAIL_COLUMNS,
  syncExtractedActionItems,
} from '@/lib/notes/server';
import type { TipTapNode } from '@/lib/notes/types';

export const dynamic = 'force-dynamic';

interface ExecutionOutcome {
  summary: string;
  linkUrl: string;
}

function buildTipTapDocFromText(contentText: string): TipTapNode {
  const paragraphs = contentText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  return {
    type: 'doc',
    content:
      paragraphs.length > 0
        ? paragraphs.map((text) => ({
            type: 'paragraph',
            content: [{ type: 'text', text }],
          }))
        : [{ type: 'paragraph' }],
  };
}

async function executeCreateDailyTask(
  proposal: ChatbotActionProposal,
  employee: ChatbotEmployeeProfile
): Promise<ExecutionOutcome> {
  const admin = getSupabaseAdmin();
  const payload = proposal.payload;
  const title = String(payload.title || '').trim();
  const taskDate = String(payload.taskDate || new Date().toISOString().slice(0, 10));
  const dueDate = typeof payload.dueDate === 'string' ? payload.dueDate : null;
  const priority = String(payload.priority || 'Normal');
  const startTime = typeof payload.startTime === 'string' ? payload.startTime : null;
  const endTime = typeof payload.endTime === 'string' ? payload.endTime : null;
  const reminderMinutes =
    typeof payload.reminderMinutes === 'number' && Number.isFinite(payload.reminderMinutes)
      ? payload.reminderMinutes
      : null;
  const projectId = typeof payload.projectId === 'string' ? payload.projectId : null;
  const projectName = typeof payload.projectName === 'string' ? payload.projectName : null;
  const requestedTargetId =
    typeof payload.targetUserId === 'string' && payload.targetUserId.trim()
      ? payload.targetUserId.trim()
      : employee.id;
  const targetUserName =
    typeof payload.targetUserName === 'string' && payload.targetUserName.trim()
      ? payload.targetUserName.trim()
      : employee.full_name;

  if (requestedTargetId !== employee.id && !isHrOrExecutive(employee)) {
    throw new Error('Forbidden: Cross-user task assignment requires HR or Executive authorization.');
  }

  const coreInsert = {
    user_id: requestedTargetId,
    task_date: taskDate,
    title,
    priority,
    is_completed: false,
  };
  const extendedInsert = {
    ...coreInsert,
    ...(projectId ? { project_id: projectId } : {}),
    ...(projectName ? { project_name: projectName } : {}),
    ...(startTime ? { start_time: startTime } : {}),
    ...(endTime ? { end_time: endTime } : {}),
    ...(reminderMinutes !== null ? { reminder_minutes: reminderMinutes } : {}),
  };

  let { data, error } = await admin
    .from('daily_tasks')
    .insert([extendedInsert])
    .select()
    .single();

  if (error) {
    const retry = await admin
      .from('daily_tasks')
      .insert([coreInsert])
      .select()
      .single();
    data = retry.data;
    error = retry.error;
  }

  if (error || !data) {
    throw new Error(error?.message || 'Failed to insert daily task.');
  }

  try {
    const metaMap = await readCloudJson<Record<string, Record<string, unknown>>>(
      'daily_tasks_meta.json',
      {}
    );
    metaMap[String(data.id)] = {
      status: 'pending',
      start_date: taskDate,
      due_date: dueDate,
      start_time: startTime,
      end_time: endTime,
      reminder_minutes: reminderMinutes,
      project_id: projectId,
      project_name: projectName,
    };
    await writeCloudJson('daily_tasks_meta.json', metaMap);
  } catch {
    // non-blocking metadata sync
  }

  if (requestedTargetId !== employee.id) {
    try {
      await dispatchDirectEmployeeNotifications({
        supabaseAdmin: admin,
        recipientIds: [requestedTargetId],
        type: 'TASK_ASSIGNED',
        title: `New Task Assigned · ${employee.full_name}`,
        message: `${employee.full_name} assigned you: "${title}" (${taskDate}, ${priority} priority).`,
        senderName: employee.full_name,
        senderId: employee.id,
        linkUrl: '/tasks',
        priority: priority === 'Critical' || priority === 'Urgent' ? 'High' : 'Normal',
      });
    } catch {
      // non-blocking
    }
  }

  return {
    summary:
      requestedTargetId !== employee.id
        ? `Assigned daily task "${title}" to ${targetUserName} for ${taskDate} (${priority} priority).`
        : `Added daily task "${title}" for ${taskDate} (${priority} priority).`,
    linkUrl: '/tasks',
  };
}

async function executeUpdateDailyTask(
  proposal: ChatbotActionProposal,
  employee: ChatbotEmployeeProfile
): Promise<ExecutionOutcome> {
  const admin = getSupabaseAdmin();
  const payload = proposal.payload;
  const taskId = String(payload.taskId || '').trim();

  const { data: existing, error: lookupErr } = await admin
    .from('daily_tasks')
    .select('*')
    .eq('id', taskId)
    .maybeSingle();

  if (lookupErr || !existing) {
    throw new Error('Daily task could not be found.');
  }

  const ownerId = String(existing.user_id || '');
  if (ownerId !== employee.id && !isHrOrExecutive(employee)) {
    throw new Error('Forbidden: You do not have permission to edit another employee’s task.');
  }

  const updates: Record<string, unknown> = {};
  const extendedUpdates: Record<string, unknown> = {};

  if (typeof payload.newTitle === 'string' && payload.newTitle.trim()) {
    updates.title = payload.newTitle.trim();
  }
  if (typeof payload.taskDate === 'string' && payload.taskDate.trim()) {
    updates.task_date = payload.taskDate.trim();
  }
  if (typeof payload.priority === 'string' && payload.priority.trim()) {
    updates.priority = payload.priority.trim();
  }

  const nextStatus =
    typeof payload.nextStatus === 'string' &&
    ['pending', 'wip', 'completed'].includes(payload.nextStatus)
      ? payload.nextStatus
      : undefined;

  if (nextStatus !== undefined) {
    const isComp = nextStatus === 'completed';
    updates.is_completed = isComp;
    updates.completed_at = isComp ? new Date().toISOString() : null;
  }

  if (typeof payload.startTime === 'string') {
    extendedUpdates.start_time = payload.startTime;
  }
  if (typeof payload.endTime === 'string') {
    extendedUpdates.end_time = payload.endTime;
  }
  if (typeof payload.reminderMinutes === 'number' && Number.isFinite(payload.reminderMinutes)) {
    extendedUpdates.reminder_minutes = payload.reminderMinutes;
  }

  const mergedUpdates = { ...updates, ...extendedUpdates };
  if (Object.keys(mergedUpdates).length > 0) {
    let updateErr = (
      await admin.from('daily_tasks').update(mergedUpdates).eq('id', taskId)
    ).error;
    if (updateErr && Object.keys(extendedUpdates).length > 0) {
      updateErr =
        Object.keys(updates).length > 0
          ? (await admin.from('daily_tasks').update(updates).eq('id', taskId)).error
          : null;
    }
    if (updateErr) {
      throw new Error(updateErr.message);
    }
  }

  try {
    const metaMap = await readCloudJson<Record<string, Record<string, unknown>>>(
      'daily_tasks_meta.json',
      {}
    );
    const prev = metaMap[taskId] || {};
    metaMap[taskId] = {
      ...prev,
      ...(nextStatus ? { status: nextStatus } : {}),
      ...(typeof payload.taskDate === 'string' ? { start_date: payload.taskDate } : {}),
      ...(typeof payload.dueDate === 'string' ? { due_date: payload.dueDate } : {}),
      ...(typeof payload.startTime === 'string' ? { start_time: payload.startTime } : {}),
      ...(typeof payload.endTime === 'string' ? { end_time: payload.endTime } : {}),
      ...(typeof payload.reminderMinutes === 'number'
        ? { reminder_minutes: payload.reminderMinutes }
        : {}),
    };
    await writeCloudJson('daily_tasks_meta.json', metaMap);
  } catch {
    // non-blocking
  }

  const finalTitle =
    (typeof payload.newTitle === 'string' && payload.newTitle.trim()) ||
    String(existing.title || payload.currentTitle || 'Daily Task');

  return {
    summary: `Updated daily task "${finalTitle}".`,
    linkUrl: '/tasks',
  };
}

async function executeCompleteDailyTask(
  proposal: ChatbotActionProposal,
  employee: ChatbotEmployeeProfile
): Promise<ExecutionOutcome> {
  const admin = getSupabaseAdmin();
  const payload = proposal.payload;
  const taskId = String(payload.taskId || '').trim();
  const taskTitle = String(payload.taskTitle || 'Task');
  const nextStatus = String(payload.nextStatus || 'completed') === 'wip' ? 'wip' : 'completed';
  const isCompleted = nextStatus === 'completed';

  const { data: existing, error: lookupErr } = await admin
    .from('daily_tasks')
    .select('id, user_id, title')
    .eq('id', taskId)
    .eq('user_id', employee.id)
    .maybeSingle();

  if (lookupErr || !existing) {
    throw new Error('Daily task could not be found under your account.');
  }

  const { error: updateErr } = await admin
    .from('daily_tasks')
    .update({
      is_completed: isCompleted,
      completed_at: isCompleted ? new Date().toISOString() : null,
    })
    .eq('id', taskId)
    .eq('user_id', employee.id);

  if (updateErr) {
    throw new Error(updateErr.message);
  }

  try {
    const metaMap = await readCloudJson<Record<string, Record<string, unknown>>>(
      'daily_tasks_meta.json',
      {}
    );
    metaMap[taskId] = {
      ...(metaMap[taskId] || {}),
      status: nextStatus,
    };
    await writeCloudJson('daily_tasks_meta.json', metaMap);
  } catch {
    // non-blocking
  }

  return {
    summary: `Marked "${existing.title || taskTitle}" as ${isCompleted ? 'Completed' : 'In Progress (WIP)'}.`,
    linkUrl: '/tasks',
  };
}

async function executeApplyLeave(
  proposal: ChatbotActionProposal,
  employee: ChatbotEmployeeProfile
): Promise<ExecutionOutcome> {
  const admin = getSupabaseAdmin();
  const payload = proposal.payload;

  const leaveType = String(payload.leaveType || 'Casual Leave');
  const startDate = String(payload.startDate || '');
  const endDate = String(payload.endDate || startDate);
  const daysCount = Number(payload.daysCount || 1);
  const reason = String(payload.reason || '').trim();
  const designatedApproverId = String(payload.designatedApproverId || '');
  const designatedApproverName = String(payload.designatedApproverName || 'Designated Approver');
  const delegatedPersonId =
    typeof payload.delegatedPersonId === 'string' && payload.delegatedPersonId
      ? payload.delegatedPersonId
      : null;
  const delegationNotes = String(payload.delegationNotes || '').trim();

  // Re-check quota (Monthly 2, Annual 24/yr, Comp-Off) and delegate availability cleanly at commit time
  const [{ data: applicantProfile }, { data: existingLeaves }, compOffRec, compOffLedger] =
    await Promise.all([
      admin
        .from('user_profiles')
        .select('id, full_name, allocated_leaves_per_year, leaves_taken')
        .eq('id', employee.id)
        .maybeSingle(),
      admin
        .from('leave_requests')
        .select('id, leave_type, start_date, end_date, days_count, status')
        .eq('user_id', employee.id),
      resolveCompOffBalance(admin, employee.id),
      listCompOffLedgerEntries(admin, employee.id),
    ]);

  const pendingEncashmentDays = compOffLedger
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
  });

  const quotaCheck = validateLeaveQuotaRequest({
    balances,
    leaveType,
    requestedDays: daysCount,
  });
  if (!quotaCheck.ok) {
    throw new Error(quotaCheck.error || 'Leave quota exceeded.');
  }

  const { data: overlaps } = await admin
    .from('leave_requests')
    .select('id')
    .eq('user_id', employee.id)
    .in('status', [...ACTIVE_LEAVE_STATUSES])
    .lte('start_date', endDate)
    .gte('end_date', startDate);

  if ((overlaps || []).length > 0) {
    throw new Error(`You already have an active leave overlapping ${startDate} to ${endDate}.`);
  }

  let delegatedPersonName: string | null = null;
  let delegationVerified = false;
  if (delegatedPersonId) {
    const presence = await verifyDelegatePresence({
      supabaseAdmin: admin,
      delegatedPersonId,
      startDate,
      endDate,
    });
    if (!presence.valid) {
      throw new Error(presence.error || 'Delegated colleague presence verification failed.');
    }
    delegatedPersonName = presence.colleagueName;
    delegationVerified = true;
  }

  const hasDelegate = Boolean(delegatedPersonId);
  const payloadReason = formatReasonWithDelegation(reason, {
    toId: delegatedPersonId,
    toName: delegatedPersonName,
    notes: delegationNotes,
    status: hasDelegate ? 'pending' : 'accepted',
    delegationVerified,
    approverId: designatedApproverId,
    approverName: designatedApproverName,
  });

  const isHalfDay = isHalfDayLeaveType(leaveType);
  const fullFields = {
    user_id: employee.id,
    leave_type: leaveType,
    start_date: startDate,
    end_date: endDate,
    days_count: daysCount,
    reason: payloadReason,
    status: 'PENDING_DESIGNATED',
    designated_approver_id: designatedApproverId,
    delegated_person_id: delegatedPersonId,
    delegation_verified: delegationVerified,
    delegated_to_id: delegatedPersonId,
    delegated_to_name: delegatedPersonName,
    delegation_notes: delegationNotes || null,
    delegation_status: hasDelegate ? 'pending' : 'accepted',
  };

  const coreFields = {
    user_id: employee.id,
    leave_type: leaveType,
    start_date: startDate,
    end_date: endDate,
    days_count: daysCount,
    reason: payloadReason,
    status: 'PENDING_DESIGNATED',
    designated_approver_id: designatedApproverId,
    delegated_person_id: delegatedPersonId,
    delegation_verified: delegationVerified,
  };

  let { data: savedRow, error: writeErr } = await admin
    .from('leave_requests')
    .insert(fullFields)
    .select()
    .maybeSingle();

  if (writeErr && isMissingColumnOrSchemaError(writeErr)) {
    const retry = await admin
      .from('leave_requests')
      .insert(coreFields)
      .select()
      .maybeSingle();
    savedRow = retry.data;
    writeErr = retry.error;
  }

  if (writeErr && (writeErr as { code?: string }).code === '22P02') {
    const retry = await admin
      .from('leave_requests')
      .insert({
        ...coreFields,
        days_count: Math.ceil(daysCount),
      })
      .select()
      .maybeSingle();
    savedRow = retry.data;
    writeErr = retry.error;
  }

  if (writeErr && (writeErr as { code?: string }).code === '23514') {
    const retry = await admin
      .from('leave_requests')
      .insert({
        ...coreFields,
        days_count: isHalfDay ? Math.ceil(daysCount) : daysCount,
        status: 'pending',
      })
      .select()
      .maybeSingle();
    savedRow = retry.data;
    writeErr = retry.error;
  }

  if (writeErr || !savedRow) {
    throw new Error(writeErr?.message || 'Failed to submit leave request.');
  }

  const applicantDisplay = String(
    applicantProfile?.full_name || employee.full_name || 'Studio Member'
  );

  try {
    const { data: leadershipProfiles } = await admin
      .from('user_profiles')
      .select('id')
      .in('department', ['ceo', 'super_admin', 'hr', 'admin', 'office_admin', 'it']);

    const hrCeoIds = (leadershipProfiles || [])
      .map((p: { id: string }) => p.id)
      .filter(
        (id) =>
          id &&
          id !== employee.id &&
          id !== designatedApproverId &&
          id !== delegatedPersonId
      );

    await Promise.all([
      dispatchDirectEmployeeNotifications({
        supabaseAdmin: admin,
        recipientIds: [designatedApproverId],
        type: 'LEAVE_APPROVAL',
        title: `Leave Approval Requested · ${applicantDisplay}`,
        message: `${applicantDisplay} applied for ${leaveType} (${startDate} → ${endDate}, ${daysCount}d) and selected you as Designated Approver.`,
        senderName: applicantDisplay,
        senderId: employee.id,
        linkUrl: '/hr',
        priority: 'High',
        alsoNotifyCeoDrawer: true,
      }),
      delegatedPersonId
        ? dispatchDirectEmployeeNotifications({
            supabaseAdmin: admin,
            recipientIds: [delegatedPersonId],
            type: 'TASK_DELEGATION',
            title: `Work Delegated to You · ${applicantDisplay}`,
            message: `${applicantDisplay} delegated duties to you during ${leaveType} (${startDate} → ${endDate}).`,
            senderName: applicantDisplay,
            senderId: employee.id,
            linkUrl: '/dashboard',
            priority: 'High',
          })
        : Promise.resolve(0),
      hrCeoIds.length > 0
        ? dispatchDirectEmployeeNotifications({
            supabaseAdmin: admin,
            recipientIds: hrCeoIds,
            type: 'LEAVE_APPLIED',
            title: `New Leave Applied · ${applicantDisplay}`,
            message: `${applicantDisplay} requested ${daysCount}d ${leaveType} (${startDate} → ${endDate}).`,
            senderName: applicantDisplay,
            senderId: employee.id,
            linkUrl: '/hr',
            priority: 'Normal',
            alsoNotifyCeoDrawer: true,
          })
        : Promise.resolve(0),
    ]);
  } catch {
    // non-blocking notifications
  }

  try {
    await start(handleLeaveGovernanceWorkflow, [
      {
        leaveId: String(savedRow.id),
        userId: employee.id,
        applicantName: applicantDisplay,
        leaveType,
        startDate,
        endDate,
        daysCount,
        designatedApproverId,
        designatedApproverName,
        delegatedPersonId,
        delegatedPersonName,
      },
    ]);
  } catch {
    // non-blocking durable workflow fallback
  }

  return {
    summary: `Submitted ${leaveType} (${startDate}${endDate !== startDate ? ` → ${endDate}` : ''}, ${daysCount}d) to Designated Approver ${designatedApproverName}${
      delegatedPersonName ? ` with cover by ${delegatedPersonName}` : ''
    }.`,
    linkUrl: '/hr',
  };
}

async function executeRespondDelegation(
  proposal: ChatbotActionProposal,
  employee: ChatbotEmployeeProfile
): Promise<ExecutionOutcome> {
  const admin = getSupabaseAdmin();
  const payload = proposal.payload;
  const leaveId = String(payload.leaveId || '');
  const decision = String(payload.decision || 'accepted') as 'accepted' | 'declined';

  const { data: leave, error: fetchErr } = await admin
    .from('leave_requests')
    .select('*')
    .eq('id', leaveId)
    .maybeSingle();

  if (fetchErr || !leave) {
    throw new Error('Leave request not found.');
  }

  const info = extractDelegationInfo(leave);
  if (info.delegated_to_id !== employee.id) {
    throw new Error('Unauthorized: you are not the assigned delegate for this leave.');
  }

  const now = new Date().toISOString();
  const updatedDelegation = {
    toId: employee.id,
    toName: info.delegated_to_name || employee.full_name,
    notes: info.delegation_notes || '',
    status: decision,
    acceptedAt: decision === 'accepted' ? now : null,
  };
  const updatedReason = formatReasonWithDelegation(leave.reason, updatedDelegation);

  const { error: updateErr } = await admin
    .from('leave_requests')
    .update({
      delegated_to_id: employee.id,
      delegated_to_name: updatedDelegation.toName,
      delegation_notes: updatedDelegation.notes,
      delegation_status: decision,
      delegated_accepted_at: updatedDelegation.acceptedAt,
      reason: updatedReason,
    })
    .eq('id', leaveId);

  if (updateErr && isMissingColumnOrSchemaError(updateErr)) {
    const { error: fallbackErr } = await admin
      .from('leave_requests')
      .update({ reason: updatedReason })
      .eq('id', leaveId);
    if (fallbackErr) {
      throw new Error(fallbackErr.message);
    }
  } else if (updateErr) {
    throw new Error(updateErr.message);
  }

  try {
    const { data: leadership } = await admin
      .from('user_profiles')
      .select('id')
      .in('department', ['ceo', 'super_admin', 'hr', 'admin', 'office_admin']);

    const recipients = [
      String(leave.user_id || ''),
      String(leave.designated_approver_id || info.designated_approver_id || ''),
      ...((leadership || []).map((p: { id: string }) => p.id)),
    ].filter(Boolean);

    await dispatchDirectEmployeeNotifications({
      supabaseAdmin: admin,
      recipientIds: recipients,
      type: 'DELEGATION_RESPONSE',
      title: `Delegation ${decision === 'accepted' ? 'Accepted' : 'Declined'} · ${employee.full_name}`,
      message: `${employee.full_name} ${decision} work handover for ${leave.leave_type || 'Leave'} (${leave.start_date} → ${leave.end_date}).`,
      senderName: employee.full_name,
      senderId: employee.id,
      linkUrl: '/dashboard',
      priority: decision === 'declined' ? 'High' : 'Normal',
      alsoNotifyCeoDrawer: true,
    });
  } catch {
    // non-blocking
  }

  return {
    summary: `${decision === 'accepted' ? 'Accepted' : 'Declined'} work delegation for ${leave.start_date} → ${leave.end_date}.`,
    linkUrl: '/dashboard',
  };
}

async function executeCreateNote(
  proposal: ChatbotActionProposal,
  employee: ChatbotEmployeeProfile
): Promise<ExecutionOutcome> {
  const admin = getSupabaseAdmin();
  const payload = proposal.payload;
  const title = String(payload.title || 'Untitled Note').trim();
  const contentText = String(payload.contentText || '').trim();
  const noteType = String(payload.noteType || 'Design');
  const visibility = String(payload.visibility || 'private');
  const projectId = typeof payload.projectId === 'string' ? payload.projectId : null;
  const projectName = typeof payload.projectName === 'string' ? payload.projectName : null;

  const contentJson = buildTipTapDocFromText(contentText);

  const { data: created, error } = await admin
    .from('notes')
    .insert({
      org_id: 'archemist-studio',
      owner_id: employee.id,
      owner_name: employee.full_name,
      title,
      type: noteType,
      visibility,
      pinned: false,
      content_json: contentJson,
      content_text: contentText,
    })
    .select(NOTE_DETAIL_COLUMNS)
    .single();

  if (error || !created) {
    throw new Error(error?.message || 'Failed to create note.');
  }

  const noteId = String(created.id);
  if (projectId && projectName) {
    await admin.from('note_links').insert({
      note_id: noteId,
      entity_type: 'project',
      entity_id: projectId,
      entity_label: projectName,
    });
  }

  await syncExtractedActionItems(admin, noteId, contentJson);
  await admin.from('note_versions').insert({
    note_id: noteId,
    edited_by: employee.id,
    content_json: contentJson,
  });

  return {
    summary: `Saved ${noteType} note "${title}" (${visibility}).`,
    linkUrl: `/notes?note=${encodeURIComponent(noteId)}`,
  };
}

async function executeCreateTaskFromNoteActionItem(
  proposal: ChatbotActionProposal,
  employee: ChatbotEmployeeProfile
): Promise<ExecutionOutcome> {
  const admin = getSupabaseAdmin();
  const payload = proposal.payload;
  const noteId = String(payload.noteId || '');
  const actionItemId = String(payload.actionItemId || '');
  const dueDate = String(payload.dueDate || new Date().toISOString().slice(0, 10));
  const priority = String(payload.priority || 'High');

  const [{ data: note }, { data: item }, { data: projLink }] = await Promise.all([
    admin.from('notes').select('id, owner_id, visibility, title').eq('id', noteId).maybeSingle(),
    admin
      .from('note_action_items')
      .select('id, text, assignee_id')
      .eq('id', actionItemId)
      .eq('note_id', noteId)
      .maybeSingle(),
    admin
      .from('note_links')
      .select('entity_id, entity_label')
      .eq('note_id', noteId)
      .eq('entity_type', 'project')
      .maybeSingle(),
  ]);

  if (!note || !item) {
    throw new Error('Source note or action item was not found.');
  }

  const vis = String(note.visibility || '');
  let canAccess =
    String(note.owner_id) === employee.id ||
    vis === 'team' ||
    (vis === 'project' && isHrOrExecutive(employee));
  if (!canAccess && vis === 'project' && projLink?.entity_id) {
    const [{ data: projRows }, { data: ceoRows }, extDetailsMap] = await Promise.all([
      admin.from('projects').select('*'),
      admin.from('ceo_pipeline_projects').select('*'),
      readCloudJson<Record<string, ProjectExtendedDetails>>('project_details.json', {}),
    ]);
    const unified = crossReferenceWithCeoMatrix(
      (projRows as Array<Record<string, unknown>> | null) || [],
      (ceoRows as Array<Record<string, unknown>> | null) || []
    );
    const accessible = filterProjectsForUser(
      unified,
      employee,
      (ceoRows as MinimalProject[] | null) || [],
      extDetailsMap
    );
    canAccess = accessible.some((p) => String(p.id) === String(projLink.entity_id));
  }
  if (!canAccess) {
    throw new Error('Unauthorized to convert this note action item.');
  }

  const projectPrefix = projLink?.entity_label ? `[${projLink.entity_label}] ` : '';
  const taskTitle = `${projectPrefix}${String(item.text || 'Action Item')}`;
  const targetUserId = item.assignee_id ? String(item.assignee_id) : employee.id;

  const corePayload = {
    user_id: targetUserId,
    task_date: dueDate,
    title: taskTitle,
    priority,
    is_completed: false,
  };

  const { data: createdTask, error: taskErr } = await admin
    .from('daily_tasks')
    .insert(corePayload)
    .select('id')
    .single();

  if (taskErr || !createdTask) {
    throw new Error(taskErr?.message || 'Failed to create task.');
  }

  await admin
    .from('note_action_items')
    .update({
      task_id: String(createdTask.id),
      due_date: dueDate,
      updated_at: new Date().toISOString(),
    })
    .eq('id', actionItemId)
    .eq('note_id', noteId);

  return {
    summary: `Converted note action item into task "${taskTitle}" for ${dueDate}.`,
    linkUrl: `/notes?note=${encodeURIComponent(noteId)}`,
  };
}

async function executeSendMention(
  proposal: ChatbotActionProposal,
  employee: ChatbotEmployeeProfile
): Promise<ExecutionOutcome> {
  const admin = getSupabaseAdmin();
  const payload = proposal.payload;
  const recipientId = String(payload.recipientId || '');
  const recipientName = String(payload.recipientName || 'Colleague');
  const title = String(payload.title || `Message from ${employee.full_name}`);
  const messageText = String(payload.messageText || '');
  const projectId = typeof payload.projectId === 'string' ? payload.projectId : null;

  await dispatchDirectEmployeeNotifications({
    supabaseAdmin: admin,
    recipientIds: [recipientId],
    type: 'CHATBOT_MENTION',
    title,
    message: messageText,
    senderName: employee.full_name,
    senderId: employee.id,
    linkUrl: projectId ? `/projects/${projectId}` : '/dashboard',
    projectId,
    priority: 'Normal',
  });

  return {
    summary: `Sent notification "${title}" to ${recipientName}.`,
    linkUrl: projectId ? `/projects/${projectId}` : '/dashboard',
  };
}

async function executeSendProjectChat(
  proposal: ChatbotActionProposal,
  employee: ChatbotEmployeeProfile
): Promise<ExecutionOutcome> {
  const admin = getSupabaseAdmin();
  const payload = proposal.payload;
  const projectId = String(payload.projectId || '').trim();
  const projectName = String(payload.projectName || 'Project').trim();
  const messageText = String(payload.messageText || '').trim();
  const rawMessageType = String(payload.messageType || 'note');
  const messageType =
    rawMessageType === 'ceo_directive' && isHrOrExecutive(employee)
      ? 'ceo_directive'
      : 'note';

  if (!projectId || !messageText) {
    throw new Error('Project ID and message text are required.');
  }

  // Re-verify project access at commit time
  const [{ data: projRows }, { data: ceoRows }, extDetailsMap] = await Promise.all([
    admin.from('projects').select('*'),
    admin.from('ceo_pipeline_projects').select('*'),
    readCloudJson<Record<string, ProjectExtendedDetails>>('project_details.json', {}),
  ]);
  const unified = crossReferenceWithCeoMatrix(
    (projRows as Array<Record<string, unknown>> | null) || [],
    (ceoRows as Array<Record<string, unknown>> | null) || []
  );
  const accessible = filterProjectsForUser(
    unified,
    employee,
    (ceoRows as MinimalProject[] | null) || [],
    extDetailsMap
  );
  if (!accessible.some((p) => String(p.id) === projectId)) {
    throw new Error('Unauthorized: you do not have access to post in this project chat.');
  }

  const nowIso = new Date().toISOString();
  const record = {
    id: randomUUID(),
    project_id: projectId,
    project_name: projectName,
    sender_id: employee.id,
    sender_name: employee.full_name,
    sender_email: employee.email,
    sender_department: employee.department || 'Studio',
    message_type: messageType,
    content: messageText,
    bubble_color: '#10b981',
    task_payload: {},
    attachments: [],
    created_at: nowIso,
  };

  try {
    const store = await readCloudJson<{
      messages?: Array<Record<string, unknown>>;
      themes?: Record<string, unknown>;
    }>('project_chat_messages.json', { messages: [], themes: {} });
    const nextMessages = Array.isArray(store?.messages) ? [...store.messages, record] : [record];
    await writeCloudJson('project_chat_messages.json', {
      messages: nextMessages,
      themes: store?.themes || {},
    });
  } catch {
    // non-blocking fallback sync
  }

  const dbRecord = {
    id: record.id,
    project_id: record.project_id,
    sender_id: record.sender_id,
    sender_name: record.sender_name,
    sender_email: record.sender_email,
    sender_department: record.sender_department,
    message_type: record.message_type,
    content: record.content,
    bubble_color: record.bubble_color,
    task_payload: record.task_payload,
    attachments: record.attachments,
    created_at: record.created_at,
  };
  await admin.from('project_chat_messages').insert([dbRecord]);

  const linkUrl = FEATURE_FLAGS.ENABLE_SCRUM_MASTER_VIEW
    ? `/projects/${encodeURIComponent(projectId)}`
    : `/?chat=${encodeURIComponent(projectId)}`;

  try {
    if (messageText.includes('@')) {
      await dispatchMentionNotifications({
        supabaseAdmin: admin,
        text: messageText,
        taskTitle: `Project Chat (${projectName}): ${messageText.slice(0, 80)}`,
        priority: messageType === 'ceo_directive' ? 'High' : 'Normal',
        senderId: employee.id,
        senderName: employee.full_name,
        senderEmail: employee.email,
        linkUrl,
        projectId,
      });
    }
  } catch {
    // non-blocking mention notification
  }

  return {
    summary: `Posted project chat update in ${projectName}.`,
    linkUrl,
  };
}

async function executeSyncCalendar(
  proposal: ChatbotActionProposal,
  employee: ChatbotEmployeeProfile
): Promise<ExecutionOutcome> {
  const admin = getSupabaseAdmin();
  const payload = proposal.payload;
  const includeTasks = payload.includeTasks !== false;
  const includeLeaves = payload.includeLeaves !== false;
  const includeProjectEvents = payload.includeProjectEvents !== false;
  const nowIso = new Date().toISOString();

  const keys: string[] = [];

  if (includeTasks) {
    const { data: tasks } = await admin
      .from('daily_tasks')
      .select('id')
      .eq('user_id', employee.id)
      .limit(100);
    for (const t of (tasks || []) as Array<{ id: string }>) {
      if (t?.id) keys.push(`task-${t.id}`);
    }
  }

  if (includeLeaves) {
    const { data: leaves } = await admin
      .from('leave_requests')
      .select('id, status')
      .eq('user_id', employee.id)
      .limit(50);
    for (const l of (leaves || []) as Array<{ id: string; status?: string }>) {
      if (l?.id && isApprovedLeaveStatus(String(l.status || ''))) {
        keys.push(`leave-${l.id}`);
      }
    }
  }

  if (includeProjectEvents) {
    const [{ data: projRows }, { data: ceoRows }, extDetailsMap] = await Promise.all([
      admin.from('projects').select('*'),
      admin.from('ceo_pipeline_projects').select('*'),
      readCloudJson<Record<string, ProjectExtendedDetails>>('project_details.json', {}),
    ]);
    const unified = crossReferenceWithCeoMatrix(
      (projRows as Array<Record<string, unknown>> | null) || [],
      (ceoRows as Array<Record<string, unknown>> | null) || []
    );
    const accessible = filterProjectsForUser(
      unified,
      employee,
      (ceoRows as MinimalProject[] | null) || [],
      extDetailsMap
    );
    for (const p of accessible.slice(0, 50)) {
      keys.push(`project-${p.id}`);
    }
  }

  const mappingRows = keys.slice(0, 100).map((key) => ({
    user_id: employee.id,
    internal_item_key: key,
    last_synced_at: nowIso,
  }));

  if (mappingRows.length > 0) {
    try {
      await admin
        .from('calendar_sync_mappings')
        .upsert(mappingRows, { onConflict: 'user_id,internal_item_key' });
    } catch {
      // ignore if optional table missing
    }
  }

  try {
    const cloudMappings = await readCloudJson<
      Record<string, { google_event_id?: string; last_synced_at: string }>
    >('calendar_sync_mappings.json', {});
    for (const row of mappingRows) {
      const composite = `${employee.id}::${row.internal_item_key}`;
      cloudMappings[composite] = {
        ...(cloudMappings[composite] || {}),
        last_synced_at: nowIso,
      };
    }
    cloudMappings[`${employee.id}::__last_sync__`] = { last_synced_at: nowIso };
    await writeCloudJson('calendar_sync_mappings.json', cloudMappings);
  } catch {
    // non-blocking
  }

  const icsDownloadUrl = `/api/calendar/ics?userId=${encodeURIComponent(employee.id)}&download=true`;
  return {
    summary: `Synced ${mappingRows.length} calendar item(s) for ${employee.full_name}. ICS feed ready at /api/calendar/ics?userId=${encodeURIComponent(employee.id)}.`,
    linkUrl: icsDownloadUrl,
  };
}

async function executeRaiseCeoToken(
  proposal: ChatbotActionProposal,
  employee: ChatbotEmployeeProfile
): Promise<ExecutionOutcome> {
  const admin = getSupabaseAdmin();
  const payload = proposal.payload;
  const result = await createCeoMeetingToken(admin, {
    requesterId: employee.id,
    requesterName: employee.full_name,
    requesterEmail: employee.email,
    requesterDepartment: employee.department,
    title: String(payload.title || ''),
    agenda: typeof payload.agenda === 'string' ? payload.agenda : null,
    requestedDurationMins: Number(payload.requestedDurationMins) || 15,
    preferredDate: typeof payload.preferredDate === 'string' ? payload.preferredDate : null,
    preferredWindow: typeof payload.preferredWindow === 'string' ? payload.preferredWindow : null,
    meetingMode: (payload.meetingMode as CeoMeetingMode) || 'in_office',
    priority: (payload.priority as CeoTokenPriority) || 'Normal',
  });

  if (!result.ok) {
    throw new Error(result.error || 'Could not raise CEO meeting token.');
  }

  return {
    summary: `Raised CEO Meeting Token ${result.token.token_code} for Jayesh Sir. HR & Jayesh Sir have been notified to allot your slot.`,
    linkUrl: '/?ceoToken=1',
  };
}

async function executeConfirmedProposal(
  proposal: ChatbotActionProposal,
  employee: ChatbotEmployeeProfile
): Promise<ExecutionOutcome> {
  switch (proposal.actionType) {
    case 'create_daily_task':
      return executeCreateDailyTask(proposal, employee);
    case 'update_daily_task':
      return executeUpdateDailyTask(proposal, employee);
    case 'complete_daily_task':
      return executeCompleteDailyTask(proposal, employee);
    case 'apply_leave':
      return executeApplyLeave(proposal, employee);
    case 'respond_delegation':
      return executeRespondDelegation(proposal, employee);
    case 'create_note':
      return executeCreateNote(proposal, employee);
    case 'create_task_from_note_action_item':
      return executeCreateTaskFromNoteActionItem(proposal, employee);
    case 'send_mention':
      return executeSendMention(proposal, employee);
    case 'send_project_chat':
      return executeSendProjectChat(proposal, employee);
    case 'sync_calendar':
      return executeSyncCalendar(proposal, employee);
    case 'raise_ceo_token':
      return executeRaiseCeoToken(proposal, employee);
    default:
      throw new Error(`Unsupported action type: ${String(proposal.actionType)}`);
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      proposalId?: string;
      sessionId?: string;
      decision?: 'confirm' | 'cancel';
      userEmail?: string;
    };

    const proposalId = String(body?.proposalId || '').trim();
    const sessionId = String(body?.sessionId || '').trim();
    const decision = body?.decision;

    if (!proposalId || !sessionId || (decision !== 'confirm' && decision !== 'cancel')) {
      return NextResponse.json(
        {
          success: false,
          error: "proposalId, sessionId, and decision ('confirm' | 'cancel') are required.",
        },
        { status: 400 }
      );
    }

    const { employee, supabase, errorResponse } = await requireChatbotEmployee(
      request,
      body?.userEmail || null
    );
    if (errorResponse || !employee || !supabase) return errorResponse!;

    const rawProposal = await getActionProposal(proposalId);
    const guard = validatePendingProposalOwnership(
      rawProposal,
      employee.id,
      sessionId
    );

    if (!guard.ok) {
      const status =
        guard.code === 'NOT_FOUND'
          ? 404
          : guard.code === 'FORBIDDEN_USER' || guard.code === 'SESSION_MISMATCH'
          ? 403
          : 409;
      return NextResponse.json(
        {
          success: false,
          code: guard.code,
          error: guard.error,
          proposal: guard.proposal,
        },
        { status }
      );
    }

    if (decision === 'cancel') {
      const cancelled = await finalizeProposalStatus({
        proposalId,
        nextStatus: 'cancelled',
        resultSummary: 'Cancelled by employee before execution.',
      });
      return NextResponse.json({
        success: true,
        proposal: cancelled,
        auditText: `Cancelled: ${guard.proposal.title}.`,
      });
    }

    const outcome = await executeConfirmedProposal(guard.proposal, employee);
    const executed = await finalizeProposalStatus({
      proposalId,
      nextStatus: 'executed',
      resultSummary: outcome.summary,
      resultLink: outcome.linkUrl,
    });

    // Write audit trail message into chatbot_messages
    const { data: insertedAudit } = await supabase
      .from('chatbot_messages')
      .insert({
        session_id: sessionId,
        user_id: employee.id,
        role: 'assistant',
        content: `Confirmed & Completed: ${outcome.summary}`,
        cited_chunks: [],
        rewritten_query: null,
        model_used: 'agent-action',
        is_chitchat: false,
      })
      .select('id, created_at')
      .maybeSingle();

    await supabase
      .from('chatbot_sessions')
      .update({ updated_at: new Date().toISOString() })
      .eq('id', sessionId)
      .eq('user_id', employee.id);

    return NextResponse.json({
      success: true,
      proposal: executed,
      auditText: `Confirmed & Completed: ${outcome.summary}`,
      auditMessageId: insertedAudit?.id || null,
    });
  } catch (err) {
    console.error('[API chatbot/action] Error:', err);
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Action execution failed.',
      },
      { status: 500 }
    );
  }
}
