import { NextResponse } from 'next/server';
import { start } from 'workflow/api';
import { requireChatbotEmployee, type ChatbotEmployeeProfile } from '@/lib/chatbot/supabaseServer';
import {
  finalizeProposalStatus,
  getActionProposal,
  validatePendingProposalOwnership,
  type ChatbotActionProposal,
} from '@/lib/chatbot/actionProposals';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { readCloudJson, writeCloudJson } from '@/lib/cloudStorage';
import { verifyDelegatePresence } from '@/lib/presenceVerification';
import { dispatchDirectEmployeeNotifications } from '@/lib/mentionNotifications';
import {
  extractDelegationInfo,
  formatReasonWithDelegation,
} from '@/lib/delegationUtils';
import {
  ACTIVE_LEAVE_STATUSES,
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
  const priority = String(payload.priority || 'Normal');
  const startTime = typeof payload.startTime === 'string' ? payload.startTime : null;
  const endTime = typeof payload.endTime === 'string' ? payload.endTime : null;
  const projectId = typeof payload.projectId === 'string' ? payload.projectId : null;
  const projectName = typeof payload.projectName === 'string' ? payload.projectName : null;

  const coreInsert = {
    user_id: employee.id,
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
      due_date: null,
      start_time: startTime,
      end_time: endTime,
      reminder_minutes: null,
      project_id: projectId,
      project_name: projectName,
    };
    await writeCloudJson('daily_tasks_meta.json', metaMap);
  } catch {
    // non-blocking metadata sync
  }

  return {
    summary: `Added daily task "${title}" for ${taskDate} (${priority} priority).`,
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

  // Re-check quota and delegate availability cleanly at commit time
  const { data: applicantProfile } = await admin
    .from('user_profiles')
    .select('id, full_name, allocated_leaves_per_year, leaves_taken')
    .eq('id', employee.id)
    .maybeSingle();

  const allocated = Number(applicantProfile?.allocated_leaves_per_year ?? 18);
  const taken = Number(applicantProfile?.leaves_taken ?? 0);
  const remaining = allocated - taken;
  if (daysCount > remaining) {
    throw new Error(
      `Quota exceeded: only ${remaining} day(s) remaining in your annual leave quota.`
    );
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

  const isHalfDay = leaveType.toLowerCase().startsWith('half day');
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

  const canAccess =
    String(note.owner_id) === employee.id ||
    ['team', 'project'].includes(String(note.visibility || ''));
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

async function executeConfirmedProposal(
  proposal: ChatbotActionProposal,
  employee: ChatbotEmployeeProfile
): Promise<ExecutionOutcome> {
  switch (proposal.actionType) {
    case 'create_daily_task':
      return executeCreateDailyTask(proposal, employee);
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
