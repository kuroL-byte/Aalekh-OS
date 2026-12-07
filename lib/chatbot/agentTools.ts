import { Type, type FunctionDeclaration } from '@google/genai';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { readCloudJson } from '@/lib/cloudStorage';
import type { ChatbotEmployeeProfile } from '@/lib/chatbot/supabaseServer';
import {
  searchPolicyChunksDetailed,
  type PolicyChunkMatch,
} from '@/lib/chatbot/ragEngine';
import { extractSourceDocumentsFromChunks } from '@/lib/chatbot/knowledgeSources';
import {
  createActionProposal,
  resolveStaffMatches,
  type ChatbotActionProposal,
} from '@/lib/chatbot/actionProposals';
import {
  formatDisplayClockTime,
  getISTNow,
  getMonthDateBounds,
  mapDbStatusToUiStatus,
} from '@/lib/shiftGovernance';
import {
  crossReferenceWithCeoMatrix,
  filterProjectsForUser,
  isExecutiveRole,
  type MinimalProject,
  type ProjectExtendedDetails,
} from '@/lib/projectAccess';
import {
  extractDelegationInfo,
  getCleanReason,
} from '@/lib/delegationUtils';
import { verifyDelegatePresence } from '@/lib/presenceVerification';
import {
  ACTIVE_LEAVE_STATUSES,
  isApprovedLeaveStatus,
} from '@/lib/leaveWorkflow';

export interface AgentToolExecutionContext {
  employee: ChatbotEmployeeProfile;
  sessionId: string;
  collectedChunks: PolicyChunkMatch[];
  createdProposals: ChatbotActionProposal[];
  toolsUsed: string[];
}

interface DailyTaskMetaRecord {
  status?: 'pending' | 'wip' | 'completed';
  start_date?: string | null;
  due_date?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  reminder_minutes?: number | null;
  project_id?: string | null;
  project_name?: string | null;
}

interface StoredAttendanceRecord {
  id: string;
  user_id: string;
  date: string;
  status: string;
  check_in?: string;
  check_out?: string;
  location?: string;
  is_late?: boolean;
  system_remarks?: string;
  notes?: string;
  updated_at?: string;
  updated_by?: string;
}

export function isHrOrExecutive(employee: ChatbotEmployeeProfile): boolean {
  const dept = (employee.department || '').toLowerCase().trim();
  const role = (employee.role_title || '').toLowerCase().trim();
  const des = (employee.designation || '').toLowerCase().trim();
  if (
    dept === 'hr' ||
    dept === 'human resources' ||
    dept === 'admin' ||
    dept === 'office_admin' ||
    role.includes('hr') ||
    des.includes('hr')
  ) {
    return true;
  }
  return isExecutiveRole(
    employee.department,
    employee.role_title,
    employee.designation,
    employee.email,
    employee.full_name
  );
}

function normalizeYmd(raw: unknown, fallback: string): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : fallback;
}

function normalizePriority(raw: unknown): 'Normal' | 'High' | 'Urgent' | 'Critical' {
  switch (String(raw || '').toLowerCase().trim()) {
    case 'critical':
      return 'Critical';
    case 'urgent':
      return 'Urgent';
    case 'high':
      return 'High';
    default:
      return 'Normal';
  }
}

function computeInclusiveDays(startDate: string, endDate: string): number {
  const s = Date.parse(`${startDate}T00:00:00Z`);
  const e = Date.parse(`${endDate}T00:00:00Z`);
  if (!Number.isFinite(s) || !Number.isFinite(e) || e < s) return 1;
  return Math.floor((e - s) / 86400000) + 1;
}

async function getAccessibleProjectsForEmployee(
  employee: ChatbotEmployeeProfile
) {
  const supabase = getSupabaseAdmin();
  const [{ data: projRows }, { data: ceoRows }, extDetailsMap] =
    await Promise.all([
      supabase.from('projects').select('*'),
      supabase.from('ceo_pipeline_projects').select('*'),
      readCloudJson<Record<string, ProjectExtendedDetails>>(
        'project_details.json',
        {}
      ),
    ]);

  const unified = crossReferenceWithCeoMatrix(
    (projRows as Array<Record<string, unknown>> | null) || [],
    (ceoRows as Array<Record<string, unknown>> | null) || []
  );

  const accessUser = {
    id: employee.id,
    email: employee.email,
    full_name: employee.full_name,
    department: employee.department,
    designation: employee.designation,
    role_title: employee.role_title,
  };

  return {
    projects: filterProjectsForUser(
      unified,
      accessUser,
      (ceoRows as MinimalProject[] | null) || [],
      extDetailsMap
    ),
    extDetailsMap,
  };
}

export function getAgentFunctionDeclarations(
  employee: ChatbotEmployeeProfile
): FunctionDeclaration[] {
  const declarations: FunctionDeclaration[] = [
    {
      name: 'search_hr_policies',
      description:
        'Search official Archemist & Sarvatva HR & Studio OS policy manuals (timings, leave rules, late sitting, POSH, disciplinary, exit, DSR, procurement). Use this whenever a question asks about rules, policies, eligibility, or workflows—alone or combined with live DB lookups.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          query: {
            type: Type.STRING,
            description: 'Focused search query describing the policy or rule.',
          },
          maxResults: {
            type: Type.INTEGER,
            description: 'Maximum policy chunks to return (default 3, max 5).',
          },
        },
        required: ['query'],
      },
    },
    {
      name: 'get_my_attendance_summary',
      description:
        'Fetch the logged-in employee’s live attendance records, check-in/check-out times, late marks, and overtime count for a specific date (YYYY-MM-DD) or month (YYYY-MM, defaults to current month).',
      parameters: {
        type: Type.OBJECT,
        properties: {
          month: {
            type: Type.STRING,
            description: 'Optional YYYY-MM month filter (defaults to current month).',
          },
          date: {
            type: Type.STRING,
            description: 'Optional exact YYYY-MM-DD date filter.',
          },
        },
      },
    },
    {
      name: 'get_my_leave_balance_and_requests',
      description:
        'Fetch the logged-in employee’s annual leave quota (allocated, taken, remaining), their leave request statuses, any leave handovers delegated to them, and any leaves awaiting their approval as Designated Approver.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          includeDelegationsToMe: {
            type: Type.BOOLEAN,
            description: 'Include leaves delegated to this employee (default true).',
          },
          includeApprovalQueue: {
            type: Type.BOOLEAN,
            description: 'Include pending approvals assigned to this employee (default true).',
          },
        },
      },
    },
    {
      name: 'get_my_daily_tasks',
      description:
        'Fetch the logged-in employee’s daily tasks for a date or window (day, week, month, or all recent/pending tasks).',
      parameters: {
        type: Type.OBJECT,
        properties: {
          date: {
            type: Type.STRING,
            description: 'Anchor YYYY-MM-DD date (defaults to today IST).',
          },
          range: {
            type: Type.STRING,
            description: "Window scope: 'day', 'week', 'month', or 'all' (default 'day').",
          },
          includeCompleted: {
            type: Type.BOOLEAN,
            description: 'Whether to include completed tasks (default true).',
          },
        },
      },
    },
    {
      name: 'search_my_notes',
      description:
        'Search personal and shared/project Studio Notes accessible to the logged-in employee, including extracted action items.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          query: {
            type: Type.STRING,
            description: 'Keyword or project topic to search inside notes.',
          },
          view: {
            type: Type.STRING,
            description: "Filter scope: 'all', 'mine', 'shared', or 'pinned'.",
          },
          limit: {
            type: Type.INTEGER,
            description: 'Maximum notes to return (default 8, max 15).',
          },
        },
      },
    },
    {
      name: 'lookup_project_status',
      description:
        'Look up projects & CEO pipeline entries that the logged-in employee has permission to view (status, stage, owner, team, priority, milestones).',
      parameters: {
        type: Type.OBJECT,
        properties: {
          query: {
            type: Type.STRING,
            description: 'Project name, client name, code, or owner search text.',
          },
          onlyCritical: {
            type: Type.BOOLEAN,
            description: 'If true, only return critical/urgent priority projects.',
          },
        },
      },
    },
    {
      name: 'get_my_notifications',
      description:
        'Fetch recent @mention alerts, delegation requests, and notifications for the logged-in employee.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          unreadOnly: {
            type: Type.BOOLEAN,
            description: 'Filter to unread notifications only (default false).',
          },
          limit: {
            type: Type.INTEGER,
            description: 'Maximum items to return (default 10).',
          },
        },
      },
    },
    {
      name: 'propose_create_daily_task',
      description:
        'Prepare a confirmation card (does NOT immediately mutate DB) to add a new daily task for the logged-in employee.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          title: {
            type: Type.STRING,
            description: 'Task title / description.',
          },
          taskDate: {
            type: Type.STRING,
            description: 'Target YYYY-MM-DD date (defaults to today IST).',
          },
          priority: {
            type: Type.STRING,
            description: "Priority: 'Normal', 'High', 'Urgent', or 'Critical'.",
          },
          startTime: {
            type: Type.STRING,
            description: 'Optional start time (e.g. "11:00 AM" or "14:30").',
          },
          endTime: {
            type: Type.STRING,
            description: 'Optional end time.',
          },
          projectName: {
            type: Type.STRING,
            description: 'Optional project name to link.',
          },
        },
        required: ['title'],
      },
    },
    {
      name: 'propose_complete_daily_task',
      description:
        'Prepare a confirmation card to mark one of the employee’s existing daily tasks completed (or wip). First matches open tasks owned by the employee.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          taskId: {
            type: Type.STRING,
            description: 'Exact daily task UUID if already known from get_my_daily_tasks.',
          },
          taskTitleQuery: {
            type: Type.STRING,
            description: 'Task title keywords to match against open tasks.',
          },
          nextStatus: {
            type: Type.STRING,
            description: "Target status: 'completed' (default) or 'wip'.",
          },
        },
      },
    },
    {
      name: 'propose_apply_leave',
      description:
        'Validate leave quota, designated approver, and colleague delegate presence, then prepare a confirmation card to submit a leave application.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          leaveType: {
            type: Type.STRING,
            description:
              "Leave type (e.g., 'Casual Leave', 'Sick Leave', 'Earned Leave', 'Half Day - First Half', 'Half Day - Second Half').",
          },
          startDate: {
            type: Type.STRING,
            description: 'Start date in YYYY-MM-DD.',
          },
          endDate: {
            type: Type.STRING,
            description: 'End date in YYYY-MM-DD (same as startDate for 1-day or Half Day).',
          },
          reason: {
            type: Type.STRING,
            description: 'Reason for leave.',
          },
          designatedApproverQuery: {
            type: Type.STRING,
            description: 'Full name, first name, or email of the Designated Approver colleague.',
          },
          delegatedColleagueQuery: {
            type: Type.STRING,
            description: 'Optional full name, first name, or email of colleague covering duties.',
          },
          delegationNotes: {
            type: Type.STRING,
            description: 'Optional handover instructions for the delegate.',
          },
        },
        required: [
          'leaveType',
          'startDate',
          'endDate',
          'reason',
          'designatedApproverQuery',
        ],
      },
    },
    {
      name: 'propose_respond_delegation',
      description:
        'Prepare a confirmation card to accept or decline a pending leave work-delegation assigned to the logged-in employee.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          leaveId: {
            type: Type.STRING,
            description: 'Leave request ID delegated to this employee.',
          },
          decision: {
            type: Type.STRING,
            description: "'accepted' or 'declined'.",
          },
        },
        required: ['leaveId', 'decision'],
      },
    },
    {
      name: 'propose_create_note',
      description:
        'Prepare a confirmation card to create a new Studio Note for the logged-in employee.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          title: {
            type: Type.STRING,
            description: 'Short title for the note.',
          },
          contentText: {
            type: Type.STRING,
            description: 'Note body content in plain text.',
          },
          noteType: {
            type: Type.STRING,
            description: "Category: 'Design', 'Meeting', 'Site', 'HR', or 'Personal' (default 'Design').",
          },
          visibility: {
            type: Type.STRING,
            description: "'private', 'team', or 'project'.",
          },
          projectName: {
            type: Type.STRING,
            description: 'Optional project name to link to the note.',
          },
        },
        required: ['title', 'contentText'],
      },
    },
    {
      name: 'propose_create_task_from_note_action_item',
      description:
        'Prepare a confirmation card to convert an action item from an accessible Studio Note into a daily task.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          noteId: {
            type: Type.STRING,
            description: 'Note ID containing the action item.',
          },
          actionItemId: {
            type: Type.STRING,
            description: 'Action item ID inside the note.',
          },
          dueDate: {
            type: Type.STRING,
            description: 'Optional due date YYYY-MM-DD (defaults to today IST).',
          },
          priority: {
            type: Type.STRING,
            description: "'Normal', 'High', 'Urgent', or 'Critical'.",
          },
        },
        required: ['noteId', 'actionItemId'],
      },
    },
    {
      name: 'propose_send_mention',
      description:
        'Prepare a confirmation card to send an @mention notification to an Internal Tool colleague.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          recipientQuery: {
            type: Type.STRING,
            description: 'Recipient name or email.',
          },
          messageText: {
            type: Type.STRING,
            description: 'Message to send to the colleague.',
          },
          title: {
            type: Type.STRING,
            description: 'Optional short notification subject.',
          },
          projectName: {
            type: Type.STRING,
            description: 'Optional related project name.',
          },
        },
        required: ['recipientQuery', 'messageText'],
      },
    },
  ];

  if (isHrOrExecutive(employee)) {
    declarations.push(
      {
        name: 'get_team_attendance_overview',
        description:
          'HR / Executive only: Fetch studio-wide daily attendance summary (present, site, WFH, late, leave, absent) for a given YYYY-MM-DD date (defaults to today IST).',
        parameters: {
          type: Type.OBJECT,
          properties: {
            date: {
              type: Type.STRING,
              description: 'Optional YYYY-MM-DD date (defaults to today IST).',
            },
          },
        },
      },
      {
        name: 'get_executive_digest',
        description:
          'Executive / HR only: Fetch live Studio OS KPIs (active projects, critical alerts, pending leaves count, unread CEO alerts).',
        parameters: {
          type: Type.OBJECT,
          properties: {},
        },
      }
    );
  }

  return declarations;
}

async function execSearchHrPolicies(
  args: Record<string, unknown>,
  ctx: AgentToolExecutionContext
) {
  const query = String(args.query || '').trim();
  if (!query) {
    return { ok: false, error: 'Missing policy search query.' };
  }
  const topK = Math.min(5, Math.max(1, Number(args.maxResults || 3)));
  const rag = await searchPolicyChunksDetailed(query, topK, 0.55);

  const seenIds = new Set(ctx.collectedChunks.map((c) => c.id));
  for (const chunk of rag.matches) {
    if (!seenIds.has(chunk.id)) {
      seenIds.add(chunk.id);
      ctx.collectedChunks.push(chunk);
    }
  }

  const docs = extractSourceDocumentsFromChunks(rag.matches);
  return {
    ok: true,
    matchCount: rag.matches.length,
    detectedCategory: rag.detectedCategory,
    sourceDocuments: docs.map((d) => ({ title: d.title, fileName: d.fileName })),
    excerpts: rag.matches.map((m) => ({
      section: m.section,
      score: Number(m.score.toFixed(3)),
      documentTitle: m.documentTitle,
      text: m.text
        .replace(/\[Document:\s*[^\]]*\]\s*/gi, '')
        .replace(/\[Section:\s*[^\]]*\]\s*/gi, '')
        .trim(),
    })),
  };
}

async function execGetMyAttendanceSummary(
  args: Record<string, unknown>,
  employee: ChatbotEmployeeProfile
) {
  const istNow = getISTNow();
  const targetDate = typeof args.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.date.trim())
    ? args.date.trim()
    : null;
  const targetMonth =
    typeof args.month === 'string' && /^\d{4}-\d{2}$/.test(args.month.trim())
      ? args.month.trim()
      : targetDate
      ? targetDate.slice(0, 7)
      : istNow.dateStr.slice(0, 7);

  const supabase = getSupabaseAdmin();
  const bounds = getMonthDateBounds(targetMonth);
  let dbQuery = supabase
    .from('attendance_records')
    .select('*')
    .eq('user_id', employee.id);

  if (targetDate) {
    dbQuery = dbQuery.eq('work_date', targetDate);
  } else if (bounds) {
    dbQuery = dbQuery.gte('work_date', bounds.start).lte('work_date', bounds.end);
  }

  const [{ data: dbRows }, allCloudMap, { data: loginHistory }] = await Promise.all([
    dbQuery.order('work_date', { ascending: true }),
    readCloudJson<Record<string, StoredAttendanceRecord | null>>(
      'member_attendance.json',
      {}
    ),
    supabase
      .from('user_login_history')
      .select('login_at, logout_at, work_date')
      .eq('user_id', employee.id)
      .order('login_at', { ascending: false })
      .limit(10),
  ]);

  const merged = new Map<string, StoredAttendanceRecord>();
  for (const [key, rec] of Object.entries(allCloudMap || {})) {
    if (!rec || typeof rec !== 'object') continue;
    const recUser = String(rec.user_id || key.split('_').slice(0, -1).join('_'));
    const recDate = String(rec.date || key.split('_').pop() || '');
    if (recUser !== employee.id || !recDate) continue;
    if (targetDate && recDate !== targetDate) continue;
    if (!targetDate && !recDate.startsWith(targetMonth)) continue;
    merged.set(recDate, { ...rec, user_id: recUser, date: recDate });
  }

  for (const row of (dbRows || []) as Array<Record<string, unknown>>) {
    const workDate = String(row.work_date || '');
    if (!workDate) continue;
    const existing = merged.get(workDate);
    const mappedStatus = mapDbStatusToUiStatus(
      row.status as string | undefined,
      row.system_remarks as string | undefined
    );
    merged.set(workDate, {
      id: `${employee.id}_${workDate}`,
      user_id: employee.id,
      date: workDate,
      status: existing?.updated_by && existing.updated_by !== 'system'
        ? existing.status
        : mappedStatus,
      check_in:
        existing?.check_in ||
        formatDisplayClockTime(row.clock_in as string | null) ||
        undefined,
      check_out:
        formatDisplayClockTime(row.clock_out as string | null) ||
        existing?.check_out ||
        undefined,
      location: String(row.location || existing?.location || 'Studio'),
      is_late: Boolean(row.is_late ?? existing?.is_late ?? false),
      system_remarks: String(row.system_remarks || existing?.system_remarks || ''),
    });
  }

  const records = Array.from(merged.values()).sort((a, b) =>
    a.date.localeCompare(b.date)
  );

  const summary = {
    totalRecordedDays: records.length,
    presentOrSiteOrWfh: records.filter((r) =>
      ['present', 'site', 'wfh', 'late', 'ot'].includes(String(r.status).toLowerCase())
    ).length,
    lateCount: records.filter((r) => Boolean(r.is_late) || r.status === 'late').length,
    overtimeCount: records.filter(
      (r) =>
        r.status === 'ot' ||
        String(r.system_remarks || '').toLowerCase().includes('overtime')
    ).length,
    halfDayCount: records.filter((r) => r.status === 'half_day').length,
    leaveCount: records.filter((r) => r.status === 'leave').length,
    absentCount: records.filter((r) => r.status === 'absent').length,
  };

  return {
    ok: true,
    todayDateIST: istNow.dateStr,
    month: targetMonth,
    dateFilter: targetDate,
    summary,
    records: records.slice(-31),
    recentSessions: (loginHistory || []).slice(0, 5),
  };
}

async function execGetMyLeaveBalanceAndRequests(
  args: Record<string, unknown>,
  employee: ChatbotEmployeeProfile
) {
  const includeDelegations = args.includeDelegationsToMe !== false;
  const includeApprovalQueue = args.includeApprovalQueue !== false;
  const supabase = getSupabaseAdmin();

  const [profileRes, myLeavesRes, allLeavesRes] = await Promise.all([
    supabase
      .from('user_profiles')
      .select('id, full_name, allocated_leaves_per_year, leaves_taken')
      .eq('id', employee.id)
      .maybeSingle(),
    supabase
      .from('leave_requests')
      .select('*')
      .eq('user_id', employee.id)
      .order('created_at', { ascending: false })
      .limit(20),
    includeDelegations || includeApprovalQueue
      ? supabase
          .from('leave_requests')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(100)
      : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
  ]);

  const allocated = Number(profileRes.data?.allocated_leaves_per_year ?? 18);
  const taken = Number(profileRes.data?.leaves_taken ?? 0);
  const remaining = Math.max(0, Number((allocated - taken).toFixed(1)));

  const myRequests = (myLeavesRes.data || []).map((row: Record<string, unknown>) => {
    const info = extractDelegationInfo(row);
    return {
      id: String(row.id),
      leave_type: row.leave_type,
      start_date: row.start_date,
      end_date: row.end_date,
      days_count: row.days_count,
      status: row.status,
      reason: getCleanReason(String(row.reason || '')),
      delegated_to_name: info.delegated_to_name,
      delegation_status: info.delegation_status,
      designated_approver_name: info.designated_approver_name,
    };
  });

  const allRows = (allLeavesRes.data || []) as Array<Record<string, unknown>>;
  const delegatedToMe = includeDelegations
    ? allRows
        .filter((row) => extractDelegationInfo(row).delegated_to_id === employee.id)
        .slice(0, 10)
        .map((row) => {
          const info = extractDelegationInfo(row);
          return {
            leaveId: String(row.id),
            applicantUserId: String(row.user_id),
            leave_type: row.leave_type,
            start_date: row.start_date,
            end_date: row.end_date,
            days_count: row.days_count,
            leave_status: row.status,
            delegation_status: info.delegation_status || 'pending',
            notes: info.delegation_notes,
          };
        })
    : [];

  const awaitingMyApproval = includeApprovalQueue
    ? allRows
        .filter((row) => {
          const info = extractDelegationInfo(row);
          const designatedId = String(
            row.designated_approver_id || info.designated_approver_id || ''
          );
          return (
            designatedId === employee.id &&
            String(row.status || '') === 'PENDING_DESIGNATED'
          );
        })
        .slice(0, 10)
        .map((row) => ({
          leaveId: String(row.id),
          applicantUserId: String(row.user_id),
          leave_type: row.leave_type,
          start_date: row.start_date,
          end_date: row.end_date,
          days_count: row.days_count,
          status: row.status,
          reason: getCleanReason(String(row.reason || '')),
        }))
    : [];

  return {
    ok: true,
    quota: {
      allocatedLeavesPerYear: allocated,
      leavesTaken: taken,
      remainingLeaves: remaining,
    },
    myRequests,
    delegatedToMe,
    awaitingMyApproval,
  };
}

async function execGetMyDailyTasks(
  args: Record<string, unknown>,
  employee: ChatbotEmployeeProfile
) {
  const istNow = getISTNow();
  const anchor = normalizeYmd(args.date, istNow.dateStr);
  const range = String(args.range || 'day').toLowerCase().trim();
  const includeCompleted = args.includeCompleted !== false;

  const supabase = getSupabaseAdmin();
  let query = supabase
    .from('daily_tasks')
    .select('*')
    .eq('user_id', employee.id)
    .order('task_date', { ascending: true })
    .order('created_at', { ascending: true });

  if (range === 'week') {
    const [y, m, d] = anchor.split('-').map(Number);
    const base = new Date(Date.UTC(y, m - 1, d));
    const dow = base.getUTCDay();
    const diffToMon = dow === 0 ? -6 : 1 - dow;
    const mon = new Date(
      Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() + diffToMon)
    );
    const sun = new Date(
      Date.UTC(mon.getUTCFullYear(), mon.getUTCMonth(), mon.getUTCDate() + 6)
    );
    const fmt = (dt: Date) => dt.toISOString().slice(0, 10);
    query = query.gte('task_date', fmt(mon)).lte('task_date', fmt(sun));
  } else if (range === 'month') {
    const bounds = getMonthDateBounds(anchor.slice(0, 7));
    if (bounds) {
      query = query.gte('task_date', bounds.start).lte('task_date', bounds.end);
    }
  } else if (range !== 'all') {
    query = query.eq('task_date', anchor);
  }

  const [{ data: rows, error }, metaMap] = await Promise.all([
    query.limit(50),
    readCloudJson<Record<string, DailyTaskMetaRecord>>('daily_tasks_meta.json', {}),
  ]);

  if (error) {
    return { ok: false, error: error.message };
  }

  const hydrated = (rows || [])
    .map((row: Record<string, unknown>) => {
      const id = String(row.id);
      const meta = metaMap[id] || {};
      const isCompleted = Boolean(row.is_completed);
      const status = isCompleted
        ? 'completed'
        : meta.status === 'wip'
        ? 'wip'
        : 'pending';
      return {
        id,
        title: String(row.title || ''),
        task_date: String(row.task_date || ''),
        priority: String(row.priority || 'Normal'),
        status,
        is_completed: isCompleted,
        due_date: meta.due_date || null,
        start_time: meta.start_time || null,
        end_time: meta.end_time || null,
        project_name: meta.project_name || (row.project_name as string | null) || null,
      };
    })
    .filter((t) => includeCompleted || !t.is_completed);

  return {
    ok: true,
    anchorDate: anchor,
    range,
    totalCount: hydrated.length,
    pendingCount: hydrated.filter((t) => !t.is_completed).length,
    tasks: hydrated,
  };
}

async function execSearchMyNotes(
  args: Record<string, unknown>,
  employee: ChatbotEmployeeProfile
) {
  const q = String(args.query || '').trim();
  const view = String(args.view || 'all').toLowerCase();
  const limit = Math.min(15, Math.max(1, Number(args.limit || 8)));

  const supabase = getSupabaseAdmin();
  let query = supabase
    .from('notes')
    .select('id, owner_id, owner_name, title, type, visibility, pinned, content_text, updated_at')
    .order('pinned', { ascending: false })
    .order('updated_at', { ascending: false })
    .limit(limit);

  if (view === 'mine') {
    query = query.eq('owner_id', employee.id);
  } else if (view === 'shared') {
    query = query.in('visibility', ['team', 'project']);
  } else {
    query = query.or(`owner_id.eq.${employee.id},visibility.in.(team,project)`);
  }

  if (view === 'pinned') {
    query = query.eq('pinned', true);
  }

  if (q) {
    const safeLike = `%${q.replace(/[%_]/g, '')}%`;
    query = query.or(`title.ilike.${safeLike},content_text.ilike.${safeLike}`);
  }

  const { data: noteRows, error } = await query;
  if (error) {
    return { ok: false, error: error.message };
  }

  const noteIds = (noteRows || []).map((n: { id: string }) => String(n.id));
  const { data: actionItems } =
    noteIds.length > 0
      ? await supabase
          .from('note_action_items')
          .select('id, note_id, text, assignee_id, due_date, status, task_id')
          .in('note_id', noteIds)
      : { data: [] };

  const itemsByNote = new Map<string, Array<Record<string, unknown>>>();
  for (const item of (actionItems || []) as Array<Record<string, unknown>>) {
    const nid = String(item.note_id);
    if (!itemsByNote.has(nid)) itemsByNote.set(nid, []);
    itemsByNote.get(nid)!.push({
      actionItemId: String(item.id),
      text: String(item.text || ''),
      status: String(item.status || 'open'),
      due_date: item.due_date || null,
      task_id: item.task_id || null,
    });
  }

  return {
    ok: true,
    notes: (noteRows || []).map((n: Record<string, unknown>) => ({
      noteId: String(n.id),
      title: String(n.title || 'Untitled Note'),
      type: String(n.type || 'Design'),
      visibility: String(n.visibility || 'team'),
      owner_name: String(n.owner_name || ''),
      updated_at: n.updated_at,
      excerpt: String(n.content_text || '').slice(0, 350),
      actionItems: itemsByNote.get(String(n.id)) || [],
    })),
  };
}

async function execLookupProjectStatus(
  args: Record<string, unknown>,
  employee: ChatbotEmployeeProfile
) {
  const q = String(args.query || '').trim().toLowerCase();
  const onlyCritical = Boolean(args.onlyCritical);

  const { projects, extDetailsMap } = await getAccessibleProjectsForEmployee(employee);
  let filtered = projects;

  if (q) {
    filtered = filtered.filter((p) => {
      const hay = [
        p.project_name,
        p.client_name,
        p.company_name,
        p.project_code,
        p.project_owner,
        p.team,
        p.status,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }

  if (onlyCritical) {
    filtered = filtered.filter((p) =>
      ['critical', 'urgent'].includes(String(p.status || '').toLowerCase()) ||
      String((p as Record<string, unknown>).priority || '').toLowerCase() === 'critical'
    );
  }

  return {
    ok: true,
    accessibleCount: filtered.length,
    projects: filtered.slice(0, 12).map((p) => {
      const ext = extDetailsMap[p.id];
      return {
        id: p.id,
        project_code: p.project_code,
        project_name: p.project_name,
        client_name: p.client_name,
        status: p.status,
        current_stage: p.current_stage,
        project_owner: p.project_owner,
        team: p.team,
        principal_architect: ext?.principal_architect || null,
        milestonesCount: Array.isArray(ext?.milestones) ? ext.milestones.length : 0,
      };
    }),
  };
}

async function execGetMyNotifications(
  args: Record<string, unknown>,
  employee: ChatbotEmployeeProfile
) {
  const unreadOnly = Boolean(args.unreadOnly);
  const limit = Math.min(25, Math.max(1, Number(args.limit || 10)));
  const supabase = getSupabaseAdmin();

  let query = supabase
    .from('employee_notifications')
    .select('*')
    .or(
      employee.email
        ? `recipient_user_id.eq.${employee.id},recipient_email.ilike.${employee.email}`
        : `recipient_user_id.eq.${employee.id}`
    )
    .order('created_at', { ascending: false })
    .limit(limit);

  if (unreadOnly) {
    query = query.eq('is_read', false);
  }

  const { data, error } = await query;
  if (error) {
    return { ok: false, error: error.message };
  }

  return {
    ok: true,
    notifications: (data || []).map((n: Record<string, unknown>) => ({
      id: n.id,
      type: n.type,
      title: n.title,
      message: n.message,
      sender_name: n.sender_name,
      priority: n.priority,
      is_read: Boolean(n.is_read),
      link_url: n.link_url,
      created_at: n.created_at,
    })),
  };
}

async function execGetTeamAttendanceOverview(
  args: Record<string, unknown>,
  employee: ChatbotEmployeeProfile
) {
  if (!isHrOrExecutive(employee)) {
    return {
      ok: false,
      authorized: false,
      error: 'Forbidden: Team attendance overview is restricted to HR and Executive roles.',
    };
  }

  const targetDate = normalizeYmd(args.date, getISTNow().dateStr);
  const supabase = getSupabaseAdmin();

  const [{ data: profiles }, { data: dbRows }, cloudMap] = await Promise.all([
    supabase
      .from('user_profiles')
      .select('id, full_name, department, is_active')
      .order('full_name', { ascending: true }),
    supabase
      .from('attendance_records')
      .select('*')
      .eq('work_date', targetDate),
    readCloudJson<Record<string, StoredAttendanceRecord | null>>(
      'member_attendance.json',
      {}
    ),
  ]);

  const activeStaff = (profiles || []).filter(
    (p: { is_active?: boolean }) => p.is_active !== false
  );
  const byUser = new Map<string, { status: string; isLate: boolean; checkIn?: string }>();

  for (const [key, rec] of Object.entries(cloudMap || {})) {
    if (!rec || rec.date !== targetDate) continue;
    const uid = rec.user_id || key.split('_').slice(0, -1).join('_');
    byUser.set(uid, {
      status: String(rec.status || 'present'),
      isLate: Boolean(rec.is_late),
      checkIn: rec.check_in,
    });
  }

  for (const row of (dbRows || []) as Array<Record<string, unknown>>) {
    const uid = String(row.user_id || '');
    if (!uid) continue;
    const mapped = mapDbStatusToUiStatus(
      row.status as string | undefined,
      row.system_remarks as string | undefined
    );
    byUser.set(uid, {
      status: mapped,
      isLate: Boolean(row.is_late),
      checkIn: formatDisplayClockTime(row.clock_in as string | null),
    });
  }

  const counts: Record<string, number> = {
    present: 0,
    site: 0,
    wfh: 0,
    late: 0,
    leave: 0,
    half_day: 0,
    absent_or_unlogged: 0,
  };
  const notLoggedNames: string[] = [];
  const lateNames: string[] = [];

  for (const staff of activeStaff as Array<{ id: string; full_name: string }>) {
    const rec = byUser.get(staff.id);
    if (!rec) {
      counts.absent_or_unlogged += 1;
      notLoggedNames.push(staff.full_name);
      continue;
    }
    const st = rec.status.toLowerCase();
    if (st === 'site') counts.site += 1;
    else if (st === 'wfh') counts.wfh += 1;
    else if (st === 'leave') counts.leave += 1;
    else if (st === 'half_day') counts.half_day += 1;
    else if (st === 'absent') {
      counts.absent_or_unlogged += 1;
      notLoggedNames.push(staff.full_name);
    } else {
      counts.present += 1;
    }
    if (rec.isLate || st === 'late') {
      counts.late += 1;
      lateNames.push(staff.full_name);
    }
  }

  return {
    ok: true,
    date: targetDate,
    totalActiveStaff: activeStaff.length,
    counts,
    lateStaff: lateNames.slice(0, 15),
    absentOrNotLoggedStaff: notLoggedNames.slice(0, 15),
  };
}

async function execGetExecutiveDigest(employee: ChatbotEmployeeProfile) {
  if (!isHrOrExecutive(employee)) {
    return {
      ok: false,
      authorized: false,
      error: 'Forbidden: Executive digest is restricted to HR and Executive roles.',
    };
  }

  const supabase = getSupabaseAdmin();
  const [projectsRes, leavesRes, alertsRes] = await Promise.all([
    supabase
      .from('projects')
      .select('id, status, priority, last_update_priority'),
    supabase
      .from('leave_requests')
      .select('id', { count: 'exact', head: true })
      .in('status', ['pending', 'hr_verified', 'PENDING_DESIGNATED']),
    supabase
      .from('ceo_notifications')
      .select('id', { count: 'exact', head: true })
      .eq('is_read', false),
  ]);

  const projects = (projectsRes.data as Array<Record<string, unknown>>) || [];
  const criticalProjects = projects.filter(
    (p) =>
      String(p.last_update_priority || p.priority || '').toLowerCase() ===
      'critical'
  ).length;

  return {
    ok: true,
    activeProjects: projects.length,
    criticalProjects,
    pendingLeaves: leavesRes.count || 0,
    unreadCeoAlerts: alertsRes.count || 0,
  };
}

async function execProposeCreateDailyTask(
  args: Record<string, unknown>,
  ctx: AgentToolExecutionContext
) {
  const title = String(args.title || '').trim();
  if (!title) {
    return { ok: false, error: 'Task title is required.' };
  }

  const istNow = getISTNow();
  const taskDate = normalizeYmd(args.taskDate, istNow.dateStr);
  const priority = normalizePriority(args.priority);
  const startTime = typeof args.startTime === 'string' ? args.startTime.trim() || null : null;
  const endTime = typeof args.endTime === 'string' ? args.endTime.trim() || null : null;

  let projectId: string | null = null;
  let projectName: string | null = null;
  if (typeof args.projectName === 'string' && args.projectName.trim()) {
    const search = args.projectName.trim().toLowerCase();
    const { projects } = await getAccessibleProjectsForEmployee(ctx.employee);
    const match = projects.find((p) =>
      String(p.project_name || '').toLowerCase().includes(search)
    );
    if (match) {
      projectId = match.id;
      projectName = match.project_name;
    } else {
      projectName = args.projectName.trim();
    }
  }

  const fields = [
    { label: 'Task', value: title },
    { label: 'Date', value: taskDate },
    { label: 'Priority', value: priority },
    ...(startTime ? [{ label: 'Time', value: endTime ? `${startTime} - ${endTime}` : startTime }] : []),
    ...(projectName ? [{ label: 'Project', value: projectName }] : []),
  ];

  const proposal = await createActionProposal({
    actionType: 'create_daily_task',
    title: 'Create Daily Task',
    description: `Add task to ${ctx.employee.full_name}'s daily board`,
    userId: ctx.employee.id,
    userName: ctx.employee.full_name,
    sessionId: ctx.sessionId,
    fields,
    payload: {
      title,
      taskDate,
      priority,
      startTime,
      endTime,
      projectId,
      projectName,
    },
  });

  ctx.createdProposals.push(proposal);
  return {
    ok: true,
    requiresConfirmation: true,
    proposalId: proposal.id,
    preview: proposal.fields,
    noteForModel:
      'A confirmation card has been generated for the employee. Summarize the details briefly and ask them to click Confirm on the card.',
  };
}

async function execProposeCompleteDailyTask(
  args: Record<string, unknown>,
  ctx: AgentToolExecutionContext
) {
  const supabase = getSupabaseAdmin();
  const nextStatus =
    String(args.nextStatus || 'completed').toLowerCase() === 'wip'
      ? 'wip'
      : 'completed';
  const taskId = typeof args.taskId === 'string' ? args.taskId.trim() : '';
  const taskTitleQuery =
    typeof args.taskTitleQuery === 'string' ? args.taskTitleQuery.trim() : '';

  let targetTask: { id: string; title: string; task_date: string; priority: string } | null = null;

  if (taskId) {
    const { data } = await supabase
      .from('daily_tasks')
      .select('id, title, task_date, priority, user_id, is_completed')
      .eq('id', taskId)
      .eq('user_id', ctx.employee.id)
      .maybeSingle();
    if (!data) {
      return { ok: false, error: 'Task not found in your daily tasks.' };
    }
    targetTask = {
      id: String(data.id),
      title: String(data.title),
      task_date: String(data.task_date),
      priority: String(data.priority || 'Normal'),
    };
  } else if (taskTitleQuery) {
    const { data: openTasks } = await supabase
      .from('daily_tasks')
      .select('id, title, task_date, priority, is_completed')
      .eq('user_id', ctx.employee.id)
      .eq('is_completed', false)
      .order('task_date', { ascending: false })
      .limit(50);

    const q = taskTitleQuery.toLowerCase();
    const matches = (openTasks || []).filter((t: { title?: string }) =>
      String(t.title || '').toLowerCase().includes(q)
    );
    if (matches.length === 0) {
      return {
        ok: false,
        error: `No open task matched "${taskTitleQuery}".`,
      };
    }
    if (matches.length > 1) {
      return {
        ok: false,
        ambiguous: true,
        error: 'Multiple open tasks matched. Ask the user which specific task to update.',
        candidates: matches.slice(0, 5).map((m: Record<string, unknown>) => ({
          id: m.id,
          title: m.title,
          task_date: m.task_date,
        })),
      };
    }
    const single = matches[0];
    targetTask = {
      id: String(single.id),
      title: String(single.title),
      task_date: String(single.task_date),
      priority: String(single.priority || 'Normal'),
    };
  } else {
    return {
      ok: false,
      error: 'Provide either taskId or taskTitleQuery to identify the task.',
    };
  }

  const proposal = await createActionProposal({
    actionType: 'complete_daily_task',
    title:
      nextStatus === 'completed'
        ? 'Mark Daily Task Completed'
        : 'Move Task to In Progress (WIP)',
    description: `Update status for "${targetTask.title}"`,
    userId: ctx.employee.id,
    userName: ctx.employee.full_name,
    sessionId: ctx.sessionId,
    fields: [
      { label: 'Task', value: targetTask.title },
      { label: 'Date', value: targetTask.task_date },
      { label: 'New Status', value: nextStatus === 'completed' ? 'Completed' : 'WIP' },
    ],
    payload: {
      taskId: targetTask.id,
      taskTitle: targetTask.title,
      taskDate: targetTask.task_date,
      nextStatus,
    },
  });

  ctx.createdProposals.push(proposal);
  return {
    ok: true,
    requiresConfirmation: true,
    proposalId: proposal.id,
    preview: proposal.fields,
  };
}

async function execProposeApplyLeave(
  args: Record<string, unknown>,
  ctx: AgentToolExecutionContext
) {
  const istNow = getISTNow();
  const leaveType = String(args.leaveType || 'Casual Leave').trim();
  const startDate = normalizeYmd(args.startDate, '');
  const endDate = normalizeYmd(args.endDate, startDate);
  const reason = String(args.reason || '').trim();
  const approverQuery = String(args.designatedApproverQuery || '').trim();
  const delegateQuery = String(args.delegatedColleagueQuery || '').trim();
  const delegationNotes = String(args.delegationNotes || '').trim();

  if (!startDate || !endDate) {
    return {
      ok: false,
      error: 'Valid startDate and endDate (YYYY-MM-DD) are required.',
    };
  }
  if (new Date(endDate) < new Date(startDate)) {
    return { ok: false, error: 'End date cannot be earlier than start date.' };
  }
  if (!reason) {
    return { ok: false, error: 'A leave reason is required.' };
  }
  if (!approverQuery) {
    return {
      ok: false,
      error: 'Please specify a Designated Approver (supervisor or colleague).',
    };
  }

  const supabase = getSupabaseAdmin();
  const isHalfDay = leaveType.toLowerCase().startsWith('half day');
  const finalEnd = isHalfDay ? startDate : endDate;
  const daysCount = isHalfDay ? 0.5 : computeInclusiveDays(startDate, finalEnd);

  // 1. Check quota
  const { data: profile } = await supabase
    .from('user_profiles')
    .select('id, full_name, allocated_leaves_per_year, leaves_taken')
    .eq('id', ctx.employee.id)
    .maybeSingle();

  const allocated = Number(profile?.allocated_leaves_per_year ?? 18);
  const taken = Number(profile?.leaves_taken ?? 0);
  const remaining = Math.max(0, Number((allocated - taken).toFixed(1)));
  if (daysCount > remaining) {
    return {
      ok: false,
      error: `Leave quota exceeded: requested ${daysCount} day(s) but only ${remaining} day(s) remain in your annual quota (${allocated} allocated, ${taken} taken).`,
    };
  }

  // 2. Check overlapping own leave requests
  const { data: ownOverlaps } = await supabase
    .from('leave_requests')
    .select('id, start_date, end_date, status')
    .eq('user_id', ctx.employee.id)
    .in('status', [...ACTIVE_LEAVE_STATUSES])
    .lte('start_date', finalEnd)
    .gte('end_date', startDate);

  if ((ownOverlaps || []).length > 0) {
    return {
      ok: false,
      error: `You already have an active/approved leave overlapping ${startDate} to ${finalEnd}.`,
    };
  }

  // 3. Resolve Designated Approver
  const approverMatches = await resolveStaffMatches(
    supabase,
    approverQuery,
    ctx.employee.id
  );
  if (approverMatches.length === 0) {
    return {
      ok: false,
      error: `Could not find an active colleague matching "${approverQuery}" for Designated Approver.`,
    };
  }
  if (approverMatches.length > 1) {
    return {
      ok: false,
      ambiguous: true,
      error: `Multiple colleagues matched "${approverQuery}" for Designated Approver. Ask the employee to specify the full name.`,
      candidates: approverMatches.map((m) => m.full_name),
    };
  }
  const approver = approverMatches[0];

  // 4. Optional Delegate resolution + Presence Verification
  let delegateId: string | null = null;
  let delegateName: string | null = null;
  let delegationVerified = false;

  if (delegateQuery) {
    const delegateMatches = await resolveStaffMatches(
      supabase,
      delegateQuery,
      ctx.employee.id
    );
    if (delegateMatches.length === 0) {
      return {
        ok: false,
        error: `Could not find an active colleague matching "${delegateQuery}" for work delegation.`,
      };
    }
    if (delegateMatches.length > 1) {
      return {
        ok: false,
        ambiguous: true,
        error: `Multiple colleagues matched "${delegateQuery}" for delegation. Ask the employee to specify the full name.`,
        candidates: delegateMatches.map((m) => m.full_name),
      };
    }
    const delegate = delegateMatches[0];
    const presence = await verifyDelegatePresence({
      supabaseAdmin: supabase,
      delegatedPersonId: delegate.id,
      startDate,
      endDate: finalEnd,
      colleagueName: delegate.full_name,
    });
    if (!presence.valid) {
      return {
        ok: false,
        code: 'DELEGATION_PRESENCE_FAILED',
        error: presence.error || `${delegate.full_name} is unavailable for cover during those dates.`,
      };
    }
    delegateId = delegate.id;
    delegateName = presence.colleagueName;
    delegationVerified = true;
  }

  const proposal = await createActionProposal({
    actionType: 'apply_leave',
    title: 'Submit Leave Application',
    description: `Submit ${leaveType} through HR governance (PENDING_DESIGNATED → HR → Approved)`,
    userId: ctx.employee.id,
    userName: ctx.employee.full_name,
    sessionId: ctx.sessionId,
    fields: [
      { label: 'Leave Type', value: leaveType },
      {
        label: 'Dates',
        value:
          startDate === finalEnd
            ? `${startDate} (${daysCount}d)`
            : `${startDate} → ${finalEnd} (${daysCount}d)`,
      },
      { label: 'Remaining Quota', value: `${remaining}d available` },
      { label: 'Designated Approver', value: approver.full_name },
      {
        label: 'Work Cover Delegate',
        value: delegateName ? `${delegateName} (Available)` : 'None specified',
      },
      { label: 'Reason', value: reason },
    ],
    payload: {
      leaveType,
      startDate,
      endDate: finalEnd,
      daysCount,
      reason,
      designatedApproverId: approver.id,
      designatedApproverName: approver.full_name,
      delegatedPersonId: delegateId,
      delegatedPersonName: delegateName,
      delegationNotes,
      delegationVerified,
      todayDateIST: istNow.dateStr,
    },
  });

  ctx.createdProposals.push(proposal);
  return {
    ok: true,
    requiresConfirmation: true,
    proposalId: proposal.id,
    preview: proposal.fields,
  };
}

async function execProposeRespondDelegation(
  args: Record<string, unknown>,
  ctx: AgentToolExecutionContext
) {
  const leaveId = String(args.leaveId || '').trim();
  const decision = String(args.decision || '').toLowerCase().trim();
  if (!leaveId || !['accepted', 'declined'].includes(decision)) {
    return {
      ok: false,
      error: "leaveId and decision ('accepted' or 'declined') are required.",
    };
  }

  const supabase = getSupabaseAdmin();
  const { data: leave } = await supabase
    .from('leave_requests')
    .select('*')
    .eq('id', leaveId)
    .maybeSingle();

  if (!leave) {
    return { ok: false, error: 'Leave request not found.' };
  }

  const info = extractDelegationInfo(leave);
  if (info.delegated_to_id !== ctx.employee.id) {
    return {
      ok: false,
      error: 'Unauthorized: this leave delegation is not assigned to you.',
    };
  }

  const { data: applicantProfile } = await supabase
    .from('user_profiles')
    .select('full_name')
    .eq('id', leave.user_id)
    .maybeSingle();

  const applicantName = String(applicantProfile?.full_name || 'Colleague');
  const proposal = await createActionProposal({
    actionType: 'respond_delegation',
    title:
      decision === 'accepted'
        ? 'Accept Work Delegation'
        : 'Decline Work Delegation',
    description: `Respond to ${applicantName}'s handover request`,
    userId: ctx.employee.id,
    userName: ctx.employee.full_name,
    sessionId: ctx.sessionId,
    fields: [
      { label: 'Applicant', value: applicantName },
      { label: 'Leave Type', value: String(leave.leave_type || 'Leave') },
      { label: 'Dates', value: `${leave.start_date} → ${leave.end_date}` },
      { label: 'Decision', value: decision.toUpperCase() },
    ],
    payload: {
      leaveId,
      decision,
      applicantName,
    },
  });

  ctx.createdProposals.push(proposal);
  return {
    ok: true,
    requiresConfirmation: true,
    proposalId: proposal.id,
    preview: proposal.fields,
  };
}

async function execProposeCreateNote(
  args: Record<string, unknown>,
  ctx: AgentToolExecutionContext
) {
  const title = String(args.title || '').trim();
  const contentText = String(args.contentText || '').trim();
  if (!title || !contentText) {
    return { ok: false, error: 'Note title and contentText are required.' };
  }

  const rawType = String(args.noteType || 'Design').trim();
  const validTypes = ['Design', 'Meeting', 'Site', 'HR', 'Personal'];
  const noteType =
    validTypes.find((t) => t.toLowerCase() === rawType.toLowerCase()) || 'Design';

  let projectId: string | null = null;
  let projectName: string | null = null;
  if (typeof args.projectName === 'string' && args.projectName.trim()) {
    const search = args.projectName.trim().toLowerCase();
    const { projects } = await getAccessibleProjectsForEmployee(ctx.employee);
    const match = projects.find((p) =>
      String(p.project_name || '').toLowerCase().includes(search)
    );
    if (match) {
      projectId = match.id;
      projectName = match.project_name;
    }
  }

  const rawVisibility = String(args.visibility || '').toLowerCase().trim();
  const visibility = ['private', 'team', 'project'].includes(rawVisibility)
    ? rawVisibility
    : projectId
    ? 'project'
    : 'private';

  const proposal = await createActionProposal({
    actionType: 'create_note',
    title: 'Create Studio Note',
    description: `Save a ${noteType} note (${visibility})`,
    userId: ctx.employee.id,
    userName: ctx.employee.full_name,
    sessionId: ctx.sessionId,
    fields: [
      { label: 'Title', value: title },
      { label: 'Type', value: noteType },
      { label: 'Visibility', value: visibility },
      ...(projectName ? [{ label: 'Project', value: projectName }] : []),
      {
        label: 'Preview',
        value:
          contentText.length > 140
            ? `${contentText.slice(0, 140)}...`
            : contentText,
      },
    ],
    payload: {
      title,
      contentText,
      noteType,
      visibility,
      projectId,
      projectName,
    },
  });

  ctx.createdProposals.push(proposal);
  return {
    ok: true,
    requiresConfirmation: true,
    proposalId: proposal.id,
    preview: proposal.fields,
  };
}

async function execProposeCreateTaskFromNoteActionItem(
  args: Record<string, unknown>,
  ctx: AgentToolExecutionContext
) {
  const noteId = String(args.noteId || '').trim();
  const actionItemId = String(args.actionItemId || '').trim();
  if (!noteId || !actionItemId) {
    return { ok: false, error: 'noteId and actionItemId are required.' };
  }

  const supabase = getSupabaseAdmin();
  const [{ data: note }, { data: item }] = await Promise.all([
    supabase
      .from('notes')
      .select('id, owner_id, visibility, title')
      .eq('id', noteId)
      .maybeSingle(),
    supabase
      .from('note_action_items')
      .select('id, text, due_date, assignee_id')
      .eq('id', actionItemId)
      .eq('note_id', noteId)
      .maybeSingle(),
  ]);

  if (!note || !item) {
    return { ok: false, error: 'Note or action item was not found.' };
  }

  const canAccess =
    String(note.owner_id) === ctx.employee.id ||
    ['team', 'project'].includes(String(note.visibility || ''));
  if (!canAccess) {
    return { ok: false, error: 'Unauthorized: you do not have access to this note.' };
  }

  const dueDate = normalizeYmd(
    args.dueDate || item.due_date,
    getISTNow().dateStr
  );
  const priority = normalizePriority(args.priority || 'High');

  const proposal = await createActionProposal({
    actionType: 'create_task_from_note_action_item',
    title: 'Convert Note Action Item to Task',
    description: `Create daily task from note "${note.title}"`,
    userId: ctx.employee.id,
    userName: ctx.employee.full_name,
    sessionId: ctx.sessionId,
    fields: [
      { label: 'Source Note', value: String(note.title) },
      { label: 'Action Item', value: String(item.text) },
      { label: 'Due Date', value: dueDate },
      { label: 'Priority', value: priority },
    ],
    payload: {
      noteId,
      actionItemId,
      actionItemText: String(item.text),
      dueDate,
      priority,
    },
  });

  ctx.createdProposals.push(proposal);
  return {
    ok: true,
    requiresConfirmation: true,
    proposalId: proposal.id,
    preview: proposal.fields,
  };
}

async function execProposeSendMention(
  args: Record<string, unknown>,
  ctx: AgentToolExecutionContext
) {
  const recipientQuery = String(args.recipientQuery || '').trim();
  const messageText = String(args.messageText || '').trim();
  if (!recipientQuery || !messageText) {
    return { ok: false, error: 'recipientQuery and messageText are required.' };
  }

  const supabase = getSupabaseAdmin();
  const matches = await resolveStaffMatches(
    supabase,
    recipientQuery,
    ctx.employee.id
  );
  if (matches.length === 0) {
    return {
      ok: false,
      error: `No active colleague matched "${recipientQuery}".`,
    };
  }
  if (matches.length > 1) {
    return {
      ok: false,
      ambiguous: true,
      error: `Multiple colleagues matched "${recipientQuery}". Ask the user for full name.`,
      candidates: matches.map((m) => m.full_name),
    };
  }
  const recipient = matches[0];

  let projectId: string | null = null;
  let projectName: string | null = null;
  if (typeof args.projectName === 'string' && args.projectName.trim()) {
    const search = args.projectName.trim().toLowerCase();
    const { projects } = await getAccessibleProjectsForEmployee(ctx.employee);
    const proj = projects.find((p) =>
      String(p.project_name || '').toLowerCase().includes(search)
    );
    if (proj) {
      projectId = proj.id;
      projectName = proj.project_name;
    }
  }

  const title =
    typeof args.title === 'string' && args.title.trim()
      ? args.title.trim()
      : projectName
      ? `Update on ${projectName}`
      : `Message from ${ctx.employee.full_name}`;

  const proposal = await createActionProposal({
    actionType: 'send_mention',
    title: 'Send Colleague Notification (@mention)',
    description: `Notify ${recipient.full_name} inside Internal Tool`,
    userId: ctx.employee.id,
    userName: ctx.employee.full_name,
    sessionId: ctx.sessionId,
    fields: [
      { label: 'Recipient', value: `${recipient.full_name} (${recipient.email})` },
      { label: 'Subject', value: title },
      ...(projectName ? [{ label: 'Project', value: projectName }] : []),
      { label: 'Message', value: messageText },
    ],
    payload: {
      recipientId: recipient.id,
      recipientName: recipient.full_name,
      recipientEmail: recipient.email,
      title,
      messageText,
      projectId,
      projectName,
    },
  });

  ctx.createdProposals.push(proposal);
  return {
    ok: true,
    requiresConfirmation: true,
    proposalId: proposal.id,
    preview: proposal.fields,
  };
}

export async function executeAgentToolCall(
  name: string,
  args: Record<string, unknown>,
  ctx: AgentToolExecutionContext
): Promise<Record<string, unknown>> {
  if (!ctx.toolsUsed.includes(name)) {
    ctx.toolsUsed.push(name);
  }

  try {
    switch (name) {
      case 'search_hr_policies':
        return await execSearchHrPolicies(args, ctx);
      case 'get_my_attendance_summary':
        return await execGetMyAttendanceSummary(args, ctx.employee);
      case 'get_my_leave_balance_and_requests':
        return await execGetMyLeaveBalanceAndRequests(args, ctx.employee);
      case 'get_my_daily_tasks':
        return await execGetMyDailyTasks(args, ctx.employee);
      case 'search_my_notes':
        return await execSearchMyNotes(args, ctx.employee);
      case 'lookup_project_status':
        return await execLookupProjectStatus(args, ctx.employee);
      case 'get_my_notifications':
        return await execGetMyNotifications(args, ctx.employee);
      case 'get_team_attendance_overview':
        return await execGetTeamAttendanceOverview(args, ctx.employee);
      case 'get_executive_digest':
        return await execGetExecutiveDigest(ctx.employee);
      case 'propose_create_daily_task':
        return await execProposeCreateDailyTask(args, ctx);
      case 'propose_complete_daily_task':
        return await execProposeCompleteDailyTask(args, ctx);
      case 'propose_apply_leave':
        return await execProposeApplyLeave(args, ctx);
      case 'propose_respond_delegation':
        return await execProposeRespondDelegation(args, ctx);
      case 'propose_create_note':
        return await execProposeCreateNote(args, ctx);
      case 'propose_create_task_from_note_action_item':
        return await execProposeCreateTaskFromNoteActionItem(args, ctx);
      case 'propose_send_mention':
        return await execProposeSendMention(args, ctx);
      default:
        return { ok: false, error: `Unknown tool: ${name}` };
    }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Tool execution error.',
    };
  }
}

export { isApprovedLeaveStatus };
