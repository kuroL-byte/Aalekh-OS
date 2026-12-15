import { FatalError, sleep } from 'workflow';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { readCloudJson, writeCloudJson } from '@/lib/cloudStorage';
import type { StudioNotificationItem } from '@/lib/projectMilestones';
import { isApprovedLeaveStatus, isRejectedLeaveStatus } from '@/lib/leaveWorkflow';
import { dispatchDirectEmployeeNotifications } from '@/lib/mentionNotifications';

export interface LeaveGovernanceWorkflowInput {
  leaveId: string;
  userId: string;
  applicantName: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  daysCount: number;
  designatedApproverId: string;
  designatedApproverName: string;
  delegatedPersonId?: string | null;
  delegatedPersonName?: string | null;
}

/**
 * Durable Leave Approval & Delegation SLA Workflow:
 * 1. Sends studio notifications to the Designated Approver & Delegated Cover colleague.
 * 2. Sleeps cleanly for 24 hours with zero compute cost.
 * 3. Re-checks leave status and logs a gentle pending reminder if not yet reviewed.
 */
export async function handleLeaveGovernanceWorkflow(input: LeaveGovernanceWorkflowInput) {
  'use workflow';

  if (!input?.leaveId || !input?.designatedApproverId) {
    throw new FatalError('leaveId and designatedApproverId are required for leave governance.');
  }

  const initialNotify = await notifyLeaveStakeholdersStep(input);

  await sleep('24h');

  const slaResult = await checkPendingLeaveSlaStep(input);

  return {
    leaveId: input.leaveId,
    notifiedCount: initialNotify.notifiedCount,
    escalated: slaResult.escalated,
  };
}

async function notifyLeaveStakeholdersStep(input: LeaveGovernanceWorkflowInput) {
  'use step';

  const existing = await readCloudJson<StudioNotificationItem[]>('studio_notifications.json', [], {
    bypassCache: true,
  });
  const now = new Date().toISOString();
  const newEntries: StudioNotificationItem[] = [
    {
      id: `leave-notif-apr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      user_id: input.designatedApproverId,
      type: 'milestone_tag',
      title: `Leave Approval Requested · ${input.applicantName}`,
      message: `${input.applicantName} requested ${input.leaveType} (${input.startDate} to ${input.endDate}, ${input.daysCount}d). Please review in HR Governance.`,
      project_id: '',
      project_name: 'HR Leave Governance',
      actor_id: input.userId,
      actor_name: input.applicantName,
      created_at: now,
      is_read: false,
    },
  ];

  let notifiedCount = 1;

  if (input.delegatedPersonId) {
    newEntries.unshift({
      id: `leave-notif-del-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      user_id: input.delegatedPersonId,
      type: 'milestone_tag',
      title: `Duty Delegation Assigned · ${input.applicantName}`,
      message: `${input.applicantName} designated you as coverage (${input.startDate} to ${input.endDate}).`,
      project_id: '',
      project_name: 'HR Duty Handover',
      actor_id: input.userId,
      actor_name: input.applicantName,
      created_at: now,
      is_read: false,
    });
    notifiedCount += 1;
  }

  const nextItems = [...newEntries, ...(Array.isArray(existing) ? existing : [])].slice(0, 500);
  await writeCloudJson('studio_notifications.json', nextItems);
  return { notifiedCount };
}

async function checkPendingLeaveSlaStep(input: LeaveGovernanceWorkflowInput) {
  'use step';

  const supabaseAdmin = getSupabaseAdmin();
  const { data: leaveRow } = await supabaseAdmin
    .from('leave_requests')
    .select('id, status')
    .eq('id', input.leaveId)
    .maybeSingle();

  if (!leaveRow) {
    return { escalated: false, reason: 'Leave record removed' };
  }

  const st = String(leaveRow.status || '');
  if (isApprovedLeaveStatus(st) || isRejectedLeaveStatus(st)) {
    return { escalated: false, reason: `Resolved cleanly with status ${st}` };
  }

  const reminderTitle = `24h Reminder: Pending Leave Review (${input.applicantName})`;
  const reminderMsg = `Leave application (${input.startDate} to ${input.endDate}) is awaiting approval action.`;

  const existing = await readCloudJson<StudioNotificationItem[]>('studio_notifications.json', [], {
    bypassCache: true,
  });
  const slaNotification: StudioNotificationItem = {
    id: `leave-sla-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    user_id: input.designatedApproverId,
    type: 'milestone_tag',
    title: reminderTitle,
    message: reminderMsg,
    project_id: '',
    project_name: 'HR Leave Governance',
    actor_id: input.userId,
    actor_name: 'Studio Workflow Monitor',
    created_at: new Date().toISOString(),
    is_read: false,
  };
  const nextItems: StudioNotificationItem[] = [
    slaNotification,
    ...(Array.isArray(existing) ? existing : []),
  ].slice(0, 500);

  await Promise.all([
    writeCloudJson('studio_notifications.json', nextItems),
    dispatchDirectEmployeeNotifications({
      supabaseAdmin,
      recipientIds: [input.designatedApproverId],
      type: 'LEAVE_SLA_REMINDER',
      title: reminderTitle,
      message: reminderMsg,
      senderName: 'Studio Workflow Monitor',
      senderId: input.userId,
      linkUrl: '/hr',
      priority: 'High',
    }).catch(() => 0),
  ]);
  return { escalated: true };
}
