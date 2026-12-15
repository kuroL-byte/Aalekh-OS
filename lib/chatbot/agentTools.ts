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
  HIDDEN_BOQ_PRICE_TEXT,
  isBoqPricingAuthorizedRole,
} from '@/lib/site/boqPricingSecurity';
import {
  ACTIVE_LEAVE_STATUSES,
  isApprovedLeaveStatus,
} from '@/lib/leaveWorkflow';
import {
  ANNUAL_DEFAULT_LEAVE_QUOTA,
  computeEmployeeLeaveBalances,
  getYyyyMmFromDateStr,
  isHalfDayLeaveType,
  validateLeaveQuotaRequest,
} from '@/lib/leaveBalance';
import {
  listCompOffLedgerEntries,
  resolveCompOffBalance,
} from '@/lib/leaveServer';
import {
  canEmployeeRaiseCeoToken,
  isJayeshCeoActor,
  type CeoMeetingMode,
  type CeoTokenPriority,
} from '@/lib/ceoTokens';
import {
  getJayeshBusySlots,
  getQueuePositionForToken,
  listAllCeoTokens,
} from '@/lib/ceoTokensServer';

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

export function isProcurementOrSiteOrExec(
  employee: ChatbotEmployeeProfile
): boolean {
  const dept = (employee.department || '').toLowerCase().trim();
  const role = (employee.role_title || '').toLowerCase().trim();
  const des = (employee.designation || '').toLowerCase().trim();
  const allowedDepts = [
    'procurement',
    'site_engineering',
    'site',
    'finance',
    'admin',
    'office_admin',
  ];
  if (allowedDepts.includes(dept)) {
    return true;
  }
  if (
    role.includes('procurement') ||
    role.includes('site engineer') ||
    role.includes('site_engineering') ||
    role.includes('boq') ||
    des.includes('procurement') ||
    des.includes('site engineer') ||
    des.includes('site_engineering') ||
    des.includes('boq')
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

export function canAssignCrossUserTasks(
  employee: ChatbotEmployeeProfile
): boolean {
  return isHrOrExecutive(employee);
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
        'Fetch the logged-in employee’s annual leave quota (allocated, taken, remaining), leave request statuses, handovers delegated to them, pending approvals assigned to them as Designated Approver (plus HR/CEO approval queues for HR/Executive roles), and active duty delegates for an optional checkDate.',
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
          checkDate: {
            type: Type.STRING,
            description: 'Optional YYYY-MM-DD date to check who is on leave and who is covering duties.',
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
        'Look up projects & CEO pipeline entries that the logged-in employee has permission to view (status, stage, owner, team, priority, deadlines, milestones, and active scrum sprint/blockers).',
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
        'Fetch recent @mention alerts, delegation requests, and notifications for the logged-in employee (plus CEO notification alerts for HR/Executive roles).',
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
        'Prepare a confirmation card (does NOT immediately mutate DB) to add a new daily task. Self-scoped by default; HR/Executive roles may specify assigneeQuery for cross-user task assignment.',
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
          dueDate: {
            type: Type.STRING,
            description: 'Optional due date YYYY-MM-DD.',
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
          reminderMinutes: {
            type: Type.INTEGER,
            description: 'Optional reminder offset in minutes before start time.',
          },
          projectName: {
            type: Type.STRING,
            description: 'Optional project name to link.',
          },
          assigneeQuery: {
            type: Type.STRING,
            description: 'HR/Executive only: optional colleague name or email to assign the task to.',
          },
        },
        required: ['title'],
      },
    },
    {
      name: 'propose_update_daily_task',
      description:
        'Prepare a confirmation card to edit an existing daily task (title, taskDate, dueDate, priority, startTime, endTime, reminderMinutes, or status pending/wip/completed).',
      parameters: {
        type: Type.OBJECT,
        properties: {
          taskId: {
            type: Type.STRING,
            description: 'Exact daily task UUID if already known.',
          },
          taskTitleQuery: {
            type: Type.STRING,
            description: 'Keywords to match against the task title.',
          },
          newTitle: {
            type: Type.STRING,
            description: 'Updated task title.',
          },
          taskDate: {
            type: Type.STRING,
            description: 'Updated task YYYY-MM-DD date.',
          },
          dueDate: {
            type: Type.STRING,
            description: 'Updated due YYYY-MM-DD date.',
          },
          priority: {
            type: Type.STRING,
            description: "Updated priority: 'Normal', 'High', 'Urgent', or 'Critical'.",
          },
          startTime: {
            type: Type.STRING,
            description: 'Updated start time.',
          },
          endTime: {
            type: Type.STRING,
            description: 'Updated end time.',
          },
          reminderMinutes: {
            type: Type.INTEGER,
            description: 'Updated reminder offset in minutes.',
          },
          nextStatus: {
            type: Type.STRING,
            description: "Optional new status: 'pending', 'wip', or 'completed'.",
          },
          assigneeQuery: {
            type: Type.STRING,
            description: 'HR/Executive only: reassign or target a colleague’s task.',
          },
        },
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
    {
      name: 'propose_send_project_chat',
      description:
        'Prepare a confirmation card to post an update message in a project chat room (also triggers @mention and project team notifications upon confirmation).',
      parameters: {
        type: Type.OBJECT,
        properties: {
          projectName: {
            type: Type.STRING,
            description: 'Project name or project code to post into.',
          },
          messageText: {
            type: Type.STRING,
            description: 'Chat message content (may include @colleague mentions).',
          },
          messageType: {
            type: Type.STRING,
            description: "Optional message type: 'note' (default) or 'ceo_directive' (Executive only).",
          },
        },
        required: ['projectName', 'messageText'],
      },
    },
    {
      name: 'get_my_ceo_token_status',
      description:
        'Check the logged-in employee’s active CEO meeting token with Jayesh Sir (only 1 active token at a time), past tokens, and Jayesh Sir’s booked busy time slots for a date.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          date: {
            type: Type.STRING,
            description: 'Optional YYYY-MM-DD date to check Jayesh Sir’s booked slots.',
          },
        },
      },
    },
    {
      name: 'propose_raise_ceo_token',
      description:
        'Prepare a confirmation card to raise ONE active CEO Meeting Token for a meeting with Jayesh Sir (CEO) ONLY (not Anagh or Rohit). Fails if the employee already holds an active unresolved token.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          title: {
            type: Type.STRING,
            description: 'Short meeting agenda / topic for Jayesh Sir.',
          },
          agenda: {
            type: Type.STRING,
            description: 'Optional summary of context or decision needed.',
          },
          requestedDurationMins: {
            type: Type.NUMBER,
            description: '15, 30, 45, or 60 minutes (default 15).',
          },
          preferredDate: {
            type: Type.STRING,
            description: 'Optional preferred date (YYYY-MM-DD).',
          },
          preferredWindow: {
            type: Type.STRING,
            description: "Optional window: 'Flexible', 'Morning (10 AM–1 PM)', 'Afternoon (2 PM–5 PM)', or 'Evening (5 PM–7 PM)'.",
          },
          meetingMode: {
            type: Type.STRING,
            description: "'in_office' (default), 'online', or 'on_site'.",
          },
          priority: {
            type: Type.STRING,
            description: "'Normal' (default), 'High', or 'Urgent'.",
          },
        },
        required: ['title'],
      },
    },
    {
      name: 'propose_sync_calendar',
      description:
        'Prepare a confirmation card to sync the logged-in employee’s personal daily tasks, leaves, and accessible project milestones/meetings to their Calendar sync mapping and generate their personal ICS feed/download link.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          includeTasks: {
            type: Type.BOOLEAN,
            description: 'Include personal daily tasks (default true).',
          },
          includeLeaves: {
            type: Type.BOOLEAN,
            description: 'Include approved/active leaves (default true).',
          },
          includeProjectEvents: {
            type: Type.BOOLEAN,
            description: 'Include accessible project deadlines, milestones, and meetings (default true).',
          },
        },
      },
    },
  ];

  if (isProcurementOrSiteOrExec(employee)) {
    declarations.push({
      name: 'lookup_procurement_and_boq',
      description:
        'Procurement / Site Engineering / Executive only: Look up project vendors and inspect site Bill of Quantities (BOQ) revisions and items.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          mode: {
            type: Type.STRING,
            description: "Scope: 'all' (default), 'vendors', or 'boq'.",
          },
          projectName: {
            type: Type.STRING,
            description: 'Optional project name or code filter.',
          },
          query: {
            type: Type.STRING,
            description: 'Optional vendor name, category, work scope, or BOQ item keyword.',
          },
        },
      },
    });
  }

  if (isHrOrExecutive(employee)) {
    declarations.push(
      {
        name: 'get_employee_attendance',
        description:
          'HR / Executive only: Fetch historical attendance records, late marks, check-in/out times, and overtime count for any specific named employee.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            employeeQuery: {
              type: Type.STRING,
              description: 'Employee full name, first name, or email.',
            },
            month: {
              type: Type.STRING,
              description: 'Optional YYYY-MM month filter (defaults to current month).',
            },
            date: {
              type: Type.STRING,
              description: 'Optional exact YYYY-MM-DD date filter.',
            },
          },
          required: ['employeeQuery'],
        },
      },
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
          'Executive / HR only: Fetch live Studio OS KPIs (active projects, critical alerts, pending leaves count, unread CEO alerts) and optionally trigger the durable Executive Daily Digest workflow.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            publishToCeoFeed: {
              type: Type.BOOLEAN,
              description: 'Set true to also publish a briefing card via handleExecutiveDigestWorkflow (default false).',
            },
          },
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

async function buildAttendanceSummaryForUser(
  targetUserId: string,
  targetDate: string | null,
  targetMonth: string
) {
  const istNow = getISTNow();
  const supabase = getSupabaseAdmin();
  const bounds = getMonthDateBounds(targetMonth);
  let dbQuery = supabase
    .from('attendance_records')
    .select('*')
    .eq('user_id', targetUserId);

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
      .eq('user_id', targetUserId)
      .order('login_at', { ascending: false })
      .limit(10),
  ]);

  const merged = new Map<string, StoredAttendanceRecord>();
  for (const [key, rec] of Object.entries(allCloudMap || {})) {
    if (!rec || typeof rec !== 'object') continue;
    const recUser = String(rec.user_id || key.split('_').slice(0, -1).join('_'));
    const recDate = String(rec.date || key.split('_').pop() || '');
    if (recUser !== targetUserId || !recDate) continue;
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
      id: `${targetUserId}_${workDate}`,
      user_id: targetUserId,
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
    todayDateIST: istNow.dateStr,
    month: targetMonth,
    dateFilter: targetDate,
    summary,
    records: records.slice(-31),
    recentSessions: (loginHistory || []).slice(0, 5),
  };
}

function parseAttendanceFilters(args: Record<string, unknown>) {
  const istNow = getISTNow();
  const targetDate =
    typeof args.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.date.trim())
      ? args.date.trim()
      : null;
  const targetMonth =
    typeof args.month === 'string' && /^\d{4}-\d{2}$/.test(args.month.trim())
      ? args.month.trim()
      : targetDate
      ? targetDate.slice(0, 7)
      : istNow.dateStr.slice(0, 7);
  return { targetDate, targetMonth };
}

async function execGetMyAttendanceSummary(
  args: Record<string, unknown>,
  employee: ChatbotEmployeeProfile
) {
  const { targetDate, targetMonth } = parseAttendanceFilters(args);
  const data = await buildAttendanceSummaryForUser(
    employee.id,
    targetDate,
    targetMonth
  );
  return { ok: true, ...data };
}

async function execGetEmployeeAttendance(
  args: Record<string, unknown>,
  employee: ChatbotEmployeeProfile
) {
  if (!isHrOrExecutive(employee)) {
    return {
      ok: false,
      authorized: false,
      error: 'Forbidden: Looking up another employee’s attendance is restricted to HR and Executive roles.',
    };
  }

  const employeeQuery = String(args.employeeQuery || '').trim();
  if (!employeeQuery) {
    return { ok: false, error: 'employeeQuery (name or email) is required.' };
  }

  const supabase = getSupabaseAdmin();
  const matches = await resolveStaffMatches(supabase, employeeQuery);
  if (matches.length === 0) {
    return {
      ok: false,
      error: `No active employee matched "${employeeQuery}".`,
    };
  }
  if (matches.length > 1) {
    return {
      ok: false,
      ambiguous: true,
      error: `Multiple employees matched "${employeeQuery}". Ask for the full name.`,
      candidates: matches.map((m) => m.full_name),
    };
  }

  const target = matches[0];
  const { targetDate, targetMonth } = parseAttendanceFilters(args);
  const data = await buildAttendanceSummaryForUser(
    target.id,
    targetDate,
    targetMonth
  );
  return {
    ok: true,
    employee: {
      id: target.id,
      full_name: target.full_name,
      department: target.department,
      designation: target.designation,
    },
    ...data,
  };
}

async function execGetMyLeaveBalanceAndRequests(
  args: Record<string, unknown>,
  employee: ChatbotEmployeeProfile
) {
  const includeDelegations = args.includeDelegationsToMe !== false;
  const includeApprovalQueue = args.includeApprovalQueue !== false;
  const checkDate =
    typeof args.checkDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.checkDate.trim())
      ? args.checkDate.trim()
      : null;
  const isElevated = isHrOrExecutive(employee);
  const supabase = getSupabaseAdmin();

  const [profileRes, myLeavesRes, allLeavesRes, profilesMapRes] = await Promise.all([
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
    includeDelegations || includeApprovalQueue || checkDate || isElevated
      ? supabase
          .from('leave_requests')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(120)
      : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
    isElevated || checkDate || includeDelegations || includeApprovalQueue
      ? supabase.from('user_profiles').select('id, full_name')
      : Promise.resolve({ data: [] as Array<{ id: string; full_name?: string }> }),
  ]);

  const nameByUserId = new Map<string, string>();
  for (const p of (profilesMapRes.data || []) as Array<{ id: string; full_name?: string }>) {
    if (p?.id && p?.full_name) {
      nameByUserId.set(String(p.id), String(p.full_name));
    }
  }

  const [compOffRec, compOffLedger] = await Promise.all([
    resolveCompOffBalance(supabase, employee.id),
    listCompOffLedgerEntries(supabase, employee.id),
  ]);
  const pendingEncashmentDays = compOffLedger
    .filter((entry) => entry.entry_type === 'ENCASHMENT' && entry.status === 'PENDING')
    .reduce((acc, entry) => acc + Math.abs(Number(entry.delta_days) || 0), 0);

  const balances = computeEmployeeLeaveBalances({
    profile: {
      allocated_leaves_per_year:
        profileRes.data?.allocated_leaves_per_year ?? ANNUAL_DEFAULT_LEAVE_QUOTA,
      leaves_taken: profileRes.data?.leaves_taken ?? 0,
      comp_off_allocated: compOffRec.comp_off_allocated,
      comp_off_used: compOffRec.comp_off_used,
      comp_off_encashed: compOffRec.comp_off_encashed,
    },
    leaveRequests: (myLeavesRes.data || []) as Array<{
      id: string;
      leave_type: string;
      start_date: string;
      end_date: string;
      days_count: number;
      status: string;
    }>,
    targetMonth: getYyyyMmFromDateStr(checkDate || undefined),
    pendingEncashmentDays,
  });

  const allocated = balances.annualAllocated;
  const taken = balances.annualTaken;
  const remaining = balances.annualRemaining;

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
            applicantName: nameByUserId.get(String(row.user_id)) || null,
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
          applicantName: nameByUserId.get(String(row.user_id)) || null,
          leave_type: row.leave_type,
          start_date: row.start_date,
          end_date: row.end_date,
          days_count: row.days_count,
          status: row.status,
          reason: getCleanReason(String(row.reason || '')),
        }))
    : [];

  const hrCeoApprovalQueue =
    isElevated && includeApprovalQueue
      ? allRows
          .filter((row) =>
            ['PENDING_DESIGNATED', 'PENDING_HR', 'hr_verified', 'pending'].includes(
              String(row.status || '')
            )
          )
          .slice(0, 20)
          .map((row) => {
            const info = extractDelegationInfo(row);
            return {
              leaveId: String(row.id),
              applicantName:
                nameByUserId.get(String(row.user_id)) || String(row.user_id),
              leave_type: row.leave_type,
              start_date: row.start_date,
              end_date: row.end_date,
              days_count: row.days_count,
              status: row.status,
              designated_approver_name: info.designated_approver_name,
              delegated_to_name: info.delegated_to_name,
              delegation_status: info.delegation_status,
            };
          })
      : undefined;

  const delegatesForDate = checkDate
    ? allRows
        .filter((row) => {
          const s = String(row.start_date || '').slice(0, 10);
          const e = String(row.end_date || s).slice(0, 10);
          const st = String(row.status || '');
          const isActive =
            ACTIVE_LEAVE_STATUSES.includes(st as (typeof ACTIVE_LEAVE_STATUSES)[number]) ||
            isApprovedLeaveStatus(st);
          if (!isActive || !s || checkDate < s || checkDate > e) return false;
          if (isElevated) return true;
          const info = extractDelegationInfo(row);
          return (
            String(row.user_id) === employee.id ||
            info.delegated_to_id === employee.id
          );
        })
        .slice(0, 20)
        .map((row) => {
          const info = extractDelegationInfo(row);
          return {
            leaveId: String(row.id),
            applicantName:
              nameByUserId.get(String(row.user_id)) || String(row.user_id),
            leave_type: row.leave_type,
            status: row.status,
            delegated_to_name: info.delegated_to_name,
            delegation_status: info.delegation_status,
          };
        })
    : undefined;

  return {
    ok: true,
    quota: {
      monthlyLimit: balances.monthlyLimit,
      monthlyUsed: balances.monthlyUsed,
      monthlyRemaining: balances.monthlyRemaining,
      targetMonth: balances.targetMonth,
      compOffAllocated: balances.compOffAllocated,
      compOffUsed: balances.compOffUsed,
      compOffEncashed: balances.compOffEncashed,
      compOffRemaining: balances.compOffRemaining,
      compOffAvailableForNewRequest: balances.compOffAvailableForNewRequest,
      allocatedLeavesPerYear: allocated,
      leavesTaken: taken,
      remainingLeaves: remaining,
    },
    myRequests,
    delegatedToMe,
    awaitingMyApproval,
    ...(hrCeoApprovalQueue !== undefined ? { hrCeoApprovalQueue } : {}),
    ...(delegatesForDate !== undefined ? { checkDate, delegatesForDate } : {}),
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
      const dueDate = meta.due_date || null;
      const effectiveDeadline = dueDate || String(row.task_date || '');
      const isOverdue =
        !isCompleted &&
        Boolean(effectiveDeadline && effectiveDeadline < istNow.dateStr);
      return {
        id,
        title: String(row.title || ''),
        task_date: String(row.task_date || ''),
        priority: String(row.priority || 'Normal'),
        status,
        is_completed: isCompleted,
        is_overdue: isOverdue,
        due_date: dueDate,
        start_time: meta.start_time || null,
        end_time: meta.end_time || null,
        reminder_minutes:
          meta.reminder_minutes !== undefined
            ? meta.reminder_minutes
            : typeof row.reminder_minutes === 'number'
            ? row.reminder_minutes
            : null,
        project_name: meta.project_name || (row.project_name as string | null) || null,
      };
    })
    .filter((t) => includeCompleted || !t.is_completed);

  return {
    ok: true,
    todayDateIST: istNow.dateStr,
    anchorDate: anchor,
    range,
    totalCount: hydrated.length,
    pendingCount: hydrated.filter((t) => !t.is_completed).length,
    overdueCount: hydrated.filter((t) => t.is_overdue).length,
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

  const candidateIds = (noteRows || []).map((n: { id: string }) => String(n.id));
  const [{ data: actionItems }, { data: noteLinks }, accessInfo] = await Promise.all([
    candidateIds.length > 0
      ? supabase
          .from('note_action_items')
          .select('id, note_id, text, assignee_id, due_date, status, task_id')
          .in('note_id', candidateIds)
      : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
    candidateIds.length > 0
      ? supabase
          .from('note_links')
          .select('note_id, entity_type, entity_id, entity_label')
          .in('note_id', candidateIds)
      : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
    getAccessibleProjectsForEmployee(employee),
  ]);

  const accessibleProjectIds = new Set(accessInfo.projects.map((p) => String(p.id)));
  const linksByNote = new Map<string, Array<{ entity_type: string; entity_id: string; entity_label: string }>>();
  for (const link of (noteLinks || []) as Array<Record<string, unknown>>) {
    const nid = String(link.note_id);
    if (!linksByNote.has(nid)) linksByNote.set(nid, []);
    linksByNote.get(nid)!.push({
      entity_type: String(link.entity_type || ''),
      entity_id: String(link.entity_id || ''),
      entity_label: String(link.entity_label || ''),
    });
  }

  const accessibleNotes = (noteRows || []).filter((n: Record<string, unknown>) => {
    if (String(n.owner_id) === employee.id) return true;
    const vis = String(n.visibility || '');
    if (vis === 'team') return true;
    if (vis === 'project') {
      if (isHrOrExecutive(employee)) return true;
      const projectLinks = (linksByNote.get(String(n.id)) || []).filter(
        (l) => l.entity_type === 'project' && l.entity_id
      );
      return projectLinks.some((l) => accessibleProjectIds.has(l.entity_id));
    }
    return false;
  });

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
    notes: accessibleNotes.map((n: Record<string, unknown>) => ({
      noteId: String(n.id),
      title: String(n.title || 'Untitled Note'),
      type: String(n.type || 'Design'),
      visibility: String(n.visibility || 'team'),
      owner_name: String(n.owner_name || ''),
      updated_at: n.updated_at,
      excerpt: String(n.content_text || '').slice(0, 350),
      links: linksByNote.get(String(n.id)) || [],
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

  const [{ projects, extDetailsMap }, scrumMap] = await Promise.all([
    getAccessibleProjectsForEmployee(employee),
    readCloudJson<Record<string, Record<string, unknown>>>('project_scrum_data.json', {}),
  ]);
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
      const rawProj = p as Record<string, unknown>;
      const milestones = Array.isArray(ext?.milestones) ? ext.milestones : [];
      const upcomingMilestones = milestones
        .filter((m) => !m?.is_completed)
        .slice(0, 4)
        .map((m) => ({
          title: m.title,
          review_date: m.review_date || null,
        }));
      const scrum = scrumMap?.[p.id] as Record<string, unknown> | undefined;
      const scrumTasks = Array.isArray(scrum?.tasks)
        ? (scrum.tasks as Array<Record<string, unknown>>)
        : [];
      const scrumBlockers = Array.isArray(scrum?.blockers)
        ? (scrum.blockers as Array<Record<string, unknown>>).filter(
            (b) => String(b.status || '').toLowerCase() !== 'resolved'
          )
        : [];
      const sprint =
        scrum?.sprint && typeof scrum.sprint === 'object'
          ? (scrum.sprint as Record<string, unknown>)
          : null;

      return {
        id: p.id,
        project_code: p.project_code,
        project_name: p.project_name,
        client_name: p.client_name,
        status: p.status,
        priority: rawProj.last_update_priority || rawProj.priority || null,
        current_stage: p.current_stage,
        start_date: rawProj.start_date || null,
        due_date: rawProj.due_date || rawProj.deadline || null,
        project_owner: p.project_owner,
        team: p.team,
        principal_architect: ext?.principal_architect || null,
        milestonesCount: milestones.length,
        upcomingMilestones,
        scrumSummary: scrum
          ? {
              sprintName: sprint?.sprintName || null,
              sprintStatus: sprint?.status || null,
              sprintEndDate: sprint?.endDate || null,
              totalTasks: scrumTasks.length,
              inProgressTasks: scrumTasks.filter((t) => t.status === 'in_progress').length,
              blockedTasks: scrumTasks.filter((t) => t.status === 'blocked').length,
              doneTasks: scrumTasks.filter((t) => t.status === 'done').length,
              activeBlockers: scrumBlockers.slice(0, 4).map((b) => ({
                title: b.title,
                severity: b.severity,
              })),
            }
          : null,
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

  let ceoQuery = isHrOrExecutive(employee)
    ? supabase
        .from('ceo_notifications')
        .select('id, project_id, source_module, title, message, priority, is_read, created_at')
        .order('created_at', { ascending: false })
        .limit(limit)
    : null;
  if (ceoQuery && unreadOnly) {
    ceoQuery = ceoQuery.eq('is_read', false);
  }

  const [{ data, error }, ceoRes] = await Promise.all([
    query,
    ceoQuery || Promise.resolve({ data: null, error: null }),
  ]);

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
    ...(isHrOrExecutive(employee)
      ? {
          ceoAlerts: ((ceoRes?.data as Array<Record<string, unknown>>) || []).map(
            (c) => ({
              id: c.id,
              source_module: c.source_module,
              title: c.title,
              message: c.message,
              priority: c.priority,
              is_read: Boolean(c.is_read),
              created_at: c.created_at,
            })
          ),
        }
      : {}),
  };
}

async function execLookupProcurementAndBoq(
  args: Record<string, unknown>,
  employee: ChatbotEmployeeProfile
) {
  if (!isProcurementOrSiteOrExec(employee)) {
    return {
      ok: false,
      authorized: false,
      error:
        'Forbidden: Procurement vendors and Site BOQ lookup are restricted to Procurement, Site Engineering, Finance, Admin, and Executive roles.',
    };
  }

  const mode = String(args.mode || 'all').toLowerCase().trim();
  const projectFilter = String(args.projectName || '').trim().toLowerCase();
  const queryText = String(args.query || '').trim().toLowerCase();
  const includeVendors = mode === 'all' || mode === 'vendors';
  const includeBoq = mode === 'all' || mode === 'boq';

  const supabase = getSupabaseAdmin();
  const { projects: accessibleProjects } = await getAccessibleProjectsForEmployee(employee);
  const accessibleIds = new Set(accessibleProjects.map((p) => String(p.id)));
  const dept = String(employee.department || '').toLowerCase().trim();
  const hasStudioScope =
    isExecutiveRole(
      employee.department,
      employee.role_title,
      employee.designation,
      employee.email,
      employee.full_name
    ) || ['procurement', 'site_engineering', 'site', 'finance', 'admin', 'office_admin'].includes(dept);

  let vendorsOut: Array<Record<string, unknown>> = [];
  if (includeVendors) {
    const [storedVendors, sbVendorsRes] = await Promise.all([
      readCloudJson<Array<Record<string, unknown>>>('procurement_vendors.json', []),
      supabase.from('project_vendors').select('*').then(
        (r) => r,
        () => ({ data: [] as Array<Record<string, unknown>> })
      ),
    ]);

    const byId = new Map<string, Record<string, unknown>>();
    for (const v of [...(storedVendors || []), ...((sbVendorsRes.data as Array<Record<string, unknown>>) || [])]) {
      if (!v?.id || byId.has(String(v.id))) continue;
      byId.set(String(v.id), v);
    }

    vendorsOut = Array.from(byId.values())
      .filter((v) => hasStudioScope || !v.project_id || accessibleIds.has(String(v.project_id)))
      .filter((v) => {
        if (projectFilter) {
          const pHay = `${v.project_name || ''} ${v.project_code || ''}`.toLowerCase();
          if (!pHay.includes(projectFilter)) return false;
        }
        if (queryText) {
          const hay = `${v.name || ''} ${v.category || ''} ${v.work || ''} ${v.project_name || ''}`.toLowerCase();
          if (!hay.includes(queryText)) return false;
        }
        return true;
      })
      .slice(0, 20)
      .map((v) => ({
        id: v.id,
        name: v.name,
        category: v.category || 'Vendor',
        work: v.work || '',
        contact: v.contact || '',
        email: v.email || null,
        project_id: v.project_id || null,
        project_name: v.project_name || null,
        project_code: v.project_code || null,
      }));
  }

  let boqProjectsOut: Array<Record<string, unknown>> = [];
  const canViewBoqRates = isBoqPricingAuthorizedRole(employee);
  if (includeBoq) {
    const store = await readCloudJson<{ projects?: Array<Record<string, unknown>> }>(
      'site_boq_revisions.json',
      { projects: [] }
    );
    const rawProjects = Array.isArray(store?.projects) ? store.projects : [];

    boqProjectsOut = rawProjects
      .filter((bp) => {
        const pid = String(bp.linkedProjectId || bp.id || '');
        return hasStudioScope || !pid || accessibleIds.has(pid);
      })
      .filter((bp) => {
        if (!projectFilter) return true;
        const pHay = `${bp.name || ''} ${bp.code || ''} ${bp.client || ''}`.toLowerCase();
        return pHay.includes(projectFilter);
      })
      .map((bp) => {
        const revisions = Array.isArray(bp.revisions)
          ? (bp.revisions as Array<Record<string, unknown>>)
          : [];
        const latestRev = revisions[revisions.length - 1] || null;
        const rawItems = Array.isArray(latestRev?.items)
          ? (latestRev.items as Array<Record<string, unknown>>)
          : [];

        const matchingItems = queryText
          ? rawItems.filter((it) => {
              const hay = `${it.itemName || ''} ${it.itemCode || ''} ${it.majorCategory || ''} ${it.subSection || ''} ${it.brand || ''} ${it.specification || ''}`.toLowerCase();
              return hay.includes(queryText);
            })
          : rawItems;

        const totalEstimatedValue = rawItems.reduce(
          (sum, it) => sum + Number(it.qty || 0) * Number(it.rate || 0),
          0
        );

        return {
          id: bp.id,
          code: bp.code || null,
          name: bp.name || 'BOQ Project',
          client: bp.client || null,
          revisionsCount: revisions.length,
          latestRevisionName: latestRev?.name || null,
          totalItemsCount: rawItems.length,
          totalEstimatedValue: canViewBoqRates ? Math.round(totalEstimatedValue) : HIDDEN_BOQ_PRICE_TEXT,
          matchedItemsCount: matchingItems.length,
          items: matchingItems.slice(0, 12).map((it) => ({
            srNo: it.srNo || null,
            itemCode: it.itemCode || null,
            itemName: it.itemName || '',
            majorCategory: it.majorCategory || null,
            subSection: it.subSection || null,
            brand: it.brand || null,
            qty: Number(it.qty || 0),
            unit: it.unit || '',
            rate: canViewBoqRates ? Number(it.rate || 0) : HIDDEN_BOQ_PRICE_TEXT,
          })),
        };
      })
      .filter((bp) => !queryText || bp.matchedItemsCount > 0 || String(bp.name).toLowerCase().includes(queryText))
      .slice(0, 8);
  }

  return {
    ok: true,
    ...(includeVendors ? { vendorsCount: vendorsOut.length, vendors: vendorsOut } : {}),
    ...(includeBoq ? { boqProjectsCount: boqProjectsOut.length, boqProjects: boqProjectsOut } : {}),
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

async function execGetExecutiveDigest(
  args: Record<string, unknown>,
  employee: ChatbotEmployeeProfile
) {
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

  let publishedRunId: string | null = null;
  if (Boolean(args.publishToCeoFeed)) {
    try {
      const [{ start }, { handleExecutiveDigestWorkflow }] = await Promise.all([
        import('workflow/api'),
        import('@/workflows/executiveBriefing'),
      ]);
      const run = await start(handleExecutiveDigestWorkflow, [
        `Chatbot (${employee.full_name})`,
      ]);
      publishedRunId = run?.runId || null;
    } catch {
      // Non-blocking fallback if workflow runtime is unavailable in local unit checks
    }
  }

  return {
    ok: true,
    activeProjects: projects.length,
    criticalProjects,
    pendingLeaves: leavesRes.count || 0,
    unreadCeoAlerts: alertsRes.count || 0,
    ...(publishedRunId ? { publishedRunId } : {}),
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
  const dueDate =
    typeof args.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.dueDate.trim())
      ? args.dueDate.trim()
      : null;
  const priority = normalizePriority(args.priority);
  const startTime = typeof args.startTime === 'string' ? args.startTime.trim() || null : null;
  const endTime = typeof args.endTime === 'string' ? args.endTime.trim() || null : null;
  const reminderMinutes =
    args.reminderMinutes !== undefined &&
    args.reminderMinutes !== null &&
    Number.isFinite(Number(args.reminderMinutes))
      ? Math.max(0, Math.round(Number(args.reminderMinutes)))
      : null;

  const supabase = getSupabaseAdmin();
  let targetUserId = ctx.employee.id;
  let targetUserName = ctx.employee.full_name;
  const assigneeQuery =
    typeof args.assigneeQuery === 'string' ? args.assigneeQuery.trim() : '';

  if (assigneeQuery) {
    if (!canAssignCrossUserTasks(ctx.employee)) {
      return {
        ok: false,
        authorized: false,
        error:
          'Forbidden: Assigning daily tasks to other employees requires HR or Executive authorization.',
      };
    }
    const matches = await resolveStaffMatches(supabase, assigneeQuery);
    if (matches.length === 0) {
      return {
        ok: false,
        error: `No active colleague matched "${assigneeQuery}".`,
      };
    }
    if (matches.length > 1) {
      return {
        ok: false,
        ambiguous: true,
        error: `Multiple colleagues matched "${assigneeQuery}". Ask for the full name.`,
        candidates: matches.map((m) => m.full_name),
      };
    }
    targetUserId = matches[0].id;
    targetUserName = matches[0].full_name;
  }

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
    ...(targetUserId !== ctx.employee.id
      ? [{ label: 'Assignee', value: targetUserName }]
      : []),
    { label: 'Date', value: taskDate },
    ...(dueDate ? [{ label: 'Due Date', value: dueDate }] : []),
    { label: 'Priority', value: priority },
    ...(startTime ? [{ label: 'Time', value: endTime ? `${startTime} - ${endTime}` : startTime }] : []),
    ...(reminderMinutes !== null
      ? [{ label: 'Reminder', value: `${reminderMinutes} min before` }]
      : []),
    ...(projectName ? [{ label: 'Project', value: projectName }] : []),
  ];

  const proposal = await createActionProposal({
    actionType: 'create_daily_task',
    title: 'Create Daily Task',
    description: `Add task to ${targetUserName}'s daily board`,
    userId: ctx.employee.id,
    userName: ctx.employee.full_name,
    sessionId: ctx.sessionId,
    fields,
    payload: {
      title,
      taskDate,
      dueDate,
      priority,
      startTime,
      endTime,
      reminderMinutes,
      projectId,
      projectName,
      targetUserId,
      targetUserName,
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

async function execProposeUpdateDailyTask(
  args: Record<string, unknown>,
  ctx: AgentToolExecutionContext
) {
  const supabase = getSupabaseAdmin();
  let targetUserId = ctx.employee.id;
  let targetUserName = ctx.employee.full_name;
  const assigneeQuery =
    typeof args.assigneeQuery === 'string' ? args.assigneeQuery.trim() : '';

  if (assigneeQuery) {
    if (!canAssignCrossUserTasks(ctx.employee)) {
      return {
        ok: false,
        authorized: false,
        error:
          'Forbidden: Updating another employee’s daily task requires HR or Executive authorization.',
      };
    }
    const matches = await resolveStaffMatches(supabase, assigneeQuery);
    if (matches.length === 0) {
      return {
        ok: false,
        error: `No active colleague matched "${assigneeQuery}".`,
      };
    }
    if (matches.length > 1) {
      return {
        ok: false,
        ambiguous: true,
        error: `Multiple colleagues matched "${assigneeQuery}". Ask for the full name.`,
        candidates: matches.map((m) => m.full_name),
      };
    }
    targetUserId = matches[0].id;
    targetUserName = matches[0].full_name;
  }

  const taskId = typeof args.taskId === 'string' ? args.taskId.trim() : '';
  const taskTitleQuery =
    typeof args.taskTitleQuery === 'string' ? args.taskTitleQuery.trim() : '';

  let existingTask: Record<string, unknown> | null = null;
  if (taskId) {
    let q = supabase.from('daily_tasks').select('*').eq('id', taskId);
    if (!canAssignCrossUserTasks(ctx.employee)) {
      q = q.eq('user_id', ctx.employee.id);
    }
    const { data } = await q.maybeSingle();
    if (!data) {
      return { ok: false, error: 'Task not found in accessible daily tasks.' };
    }
    existingTask = data as Record<string, unknown>;
  } else if (taskTitleQuery) {
    const { data: candidateTasks } = await supabase
      .from('daily_tasks')
      .select('*')
      .eq('user_id', targetUserId)
      .order('task_date', { ascending: false })
      .limit(50);

    const q = taskTitleQuery.toLowerCase();
    const matches = (candidateTasks || []).filter((t: { title?: string }) =>
      String(t.title || '').toLowerCase().includes(q)
    );
    if (matches.length === 0) {
      return { ok: false, error: `No task matched "${taskTitleQuery}".` };
    }
    if (matches.length > 1) {
      return {
        ok: false,
        ambiguous: true,
        error: 'Multiple tasks matched. Ask the employee which specific task to update.',
        candidates: matches.slice(0, 5).map((m: Record<string, unknown>) => ({
          id: m.id,
          title: m.title,
          task_date: m.task_date,
        })),
      };
    }
    existingTask = matches[0] as Record<string, unknown>;
  } else {
    return {
      ok: false,
      error: 'Provide either taskId or taskTitleQuery to identify the task to update.',
    };
  }

  const newTitle =
    typeof args.newTitle === 'string' && args.newTitle.trim()
      ? args.newTitle.trim()
      : undefined;
  const taskDate =
    typeof args.taskDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.taskDate.trim())
      ? args.taskDate.trim()
      : undefined;
  const dueDate =
    typeof args.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.dueDate.trim())
      ? args.dueDate.trim()
      : undefined;
  const priority =
    typeof args.priority === 'string' && args.priority.trim()
      ? normalizePriority(args.priority)
      : undefined;
  const startTime =
    typeof args.startTime === 'string' && args.startTime.trim()
      ? args.startTime.trim()
      : undefined;
  const endTime =
    typeof args.endTime === 'string' && args.endTime.trim()
      ? args.endTime.trim()
      : undefined;
  const reminderMinutes =
    args.reminderMinutes !== undefined &&
    args.reminderMinutes !== null &&
    Number.isFinite(Number(args.reminderMinutes))
      ? Math.max(0, Math.round(Number(args.reminderMinutes)))
      : undefined;
  const rawNextStatus = String(args.nextStatus || '').toLowerCase().trim();
  const nextStatus = ['pending', 'wip', 'completed'].includes(rawNextStatus)
    ? (rawNextStatus as 'pending' | 'wip' | 'completed')
    : undefined;

  if (
    !newTitle &&
    !taskDate &&
    !dueDate &&
    !priority &&
    !startTime &&
    !endTime &&
    reminderMinutes === undefined &&
    !nextStatus
  ) {
    return {
      ok: false,
      error:
        'Specify at least one field to update (newTitle, taskDate, dueDate, priority, startTime, endTime, reminderMinutes, or nextStatus).',
    };
  }

  const currentTitle = String(existingTask.title || 'Daily Task');
  const fields = [
    { label: 'Task', value: currentTitle },
    ...(String(existingTask.user_id) !== ctx.employee.id
      ? [{ label: 'Assignee', value: targetUserName }]
      : []),
    ...(newTitle ? [{ label: 'New Title', value: newTitle }] : []),
    ...(taskDate ? [{ label: 'New Date', value: taskDate }] : []),
    ...(dueDate ? [{ label: 'New Due Date', value: dueDate }] : []),
    ...(priority ? [{ label: 'New Priority', value: priority }] : []),
    ...(startTime || endTime
      ? [{ label: 'New Time', value: [startTime, endTime].filter(Boolean).join(' - ') }]
      : []),
    ...(reminderMinutes !== undefined
      ? [{ label: 'Reminder', value: `${reminderMinutes} min before` }]
      : []),
    ...(nextStatus ? [{ label: 'New Status', value: nextStatus.toUpperCase() }] : []),
  ];

  const proposal = await createActionProposal({
    actionType: 'update_daily_task',
    title: 'Update Daily Task',
    description: `Modify "${currentTitle}"`,
    userId: ctx.employee.id,
    userName: ctx.employee.full_name,
    sessionId: ctx.sessionId,
    fields,
    payload: {
      taskId: String(existingTask.id),
      taskOwnerId: String(existingTask.user_id),
      currentTitle,
      newTitle,
      taskDate,
      dueDate,
      priority,
      startTime,
      endTime,
      reminderMinutes,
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
  const isHalfDay = isHalfDayLeaveType(leaveType);
  const finalEnd = isHalfDay ? startDate : endDate;
  const daysCount = isHalfDay ? 0.5 : computeInclusiveDays(startDate, finalEnd);

  // 1. Check Monthly 2, Annual 24/yr, and Comp-Off (Earned Leave) quotas
  const [{ data: profile }, { data: existingLeaves }, compOffRec, compOffLedger] =
    await Promise.all([
      supabase
        .from('user_profiles')
        .select('id, full_name, allocated_leaves_per_year, leaves_taken')
        .eq('id', ctx.employee.id)
        .maybeSingle(),
      supabase
        .from('leave_requests')
        .select('id, leave_type, start_date, end_date, days_count, status')
        .eq('user_id', ctx.employee.id),
      resolveCompOffBalance(supabase, ctx.employee.id),
      listCompOffLedgerEntries(supabase, ctx.employee.id),
    ]);

  const pendingEncashmentDays = compOffLedger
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
    return {
      ok: false,
      error: quotaCheck.error || 'Leave quota exceeded.',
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
      {
        label: quotaCheck.bucket === 'comp_off' ? 'Comp-Off Remaining' : 'Monthly / Annual Left',
        value:
          quotaCheck.bucket === 'comp_off'
            ? `${balances.compOffAvailableForNewRequest}d Comp-Off`
            : `${balances.monthlyRemaining}/2d mo (${balances.annualRemaining}d yr)`,
      },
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
  const [{ data: note }, { data: item }, { data: projLink }] = await Promise.all([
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
    supabase
      .from('note_links')
      .select('entity_id, entity_label')
      .eq('note_id', noteId)
      .eq('entity_type', 'project')
      .maybeSingle(),
  ]);

  if (!note || !item) {
    return { ok: false, error: 'Note or action item was not found.' };
  }

  const vis = String(note.visibility || '');
  let canAccess =
    String(note.owner_id) === ctx.employee.id ||
    vis === 'team' ||
    (vis === 'project' && isHrOrExecutive(ctx.employee));
  if (!canAccess && vis === 'project' && projLink?.entity_id) {
    const { projects } = await getAccessibleProjectsForEmployee(ctx.employee);
    canAccess = projects.some((p) => String(p.id) === String(projLink.entity_id));
  }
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

async function execProposeSendProjectChat(
  args: Record<string, unknown>,
  ctx: AgentToolExecutionContext
) {
  const projectQuery = String(args.projectName || '').trim();
  const messageText = String(args.messageText || '').trim();
  if (!projectQuery || !messageText) {
    return { ok: false, error: 'projectName and messageText are required.' };
  }

  const { projects } = await getAccessibleProjectsForEmployee(ctx.employee);
  const q = projectQuery.toLowerCase();
  const matches = projects.filter((p) => {
    const hay = `${p.id} ${p.project_code || ''} ${p.project_name || ''} ${p.client_name || ''}`.toLowerCase();
    return hay.includes(q);
  });

  if (matches.length === 0) {
    return {
      ok: false,
      error: `No accessible project matched "${projectQuery}".`,
    };
  }
  if (matches.length > 1) {
    const exact = matches.find(
      (p) =>
        String(p.project_name || '').toLowerCase() === q ||
        String(p.project_code || '').toLowerCase() === q
    );
    if (!exact) {
      return {
        ok: false,
        ambiguous: true,
        error: `Multiple projects matched "${projectQuery}". Ask which project to post in.`,
        candidates: matches.slice(0, 5).map((p) => p.project_name || p.project_code || p.id),
      };
    }
    matches.splice(0, matches.length, exact);
  }

  const project = matches[0];
  const requestedType = String(args.messageType || 'note').toLowerCase().trim();
  const messageType =
    requestedType === 'ceo_directive' && isHrOrExecutive(ctx.employee)
      ? 'ceo_directive'
      : 'note';

  const proposal = await createActionProposal({
    actionType: 'send_project_chat',
    title: 'Post Project Chat Update',
    description: `Send message in ${project.project_name || project.project_code} chat room`,
    userId: ctx.employee.id,
    userName: ctx.employee.full_name,
    sessionId: ctx.sessionId,
    fields: [
      { label: 'Project', value: String(project.project_name || project.project_code || project.id) },
      { label: 'Message Type', value: messageType === 'ceo_directive' ? 'CEO Directive' : 'Project Note' },
      { label: 'Message', value: messageText },
    ],
    payload: {
      projectId: String(project.id),
      projectName: String(project.project_name || project.project_code || 'Project'),
      messageText,
      messageType,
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

async function execProposeSyncCalendar(
  args: Record<string, unknown>,
  ctx: AgentToolExecutionContext
) {
  const includeTasks = args.includeTasks !== false;
  const includeLeaves = args.includeLeaves !== false;
  const includeProjectEvents = args.includeProjectEvents !== false;

  const scopeParts = [
    includeTasks ? 'Daily Tasks' : null,
    includeLeaves ? 'Leaves' : null,
    includeProjectEvents ? 'Project Milestones & Deadlines' : null,
  ].filter(Boolean);

  if (scopeParts.length === 0) {
    return {
      ok: false,
      error: 'Select at least one calendar source to sync (tasks, leaves, or project events).',
    };
  }

  const proposal = await createActionProposal({
    actionType: 'sync_calendar',
    title: 'Sync Personal Calendar & ICS Feed',
    description: `Sync ${ctx.employee.full_name}'s schedule and refresh ICS feed`,
    userId: ctx.employee.id,
    userName: ctx.employee.full_name,
    sessionId: ctx.sessionId,
    fields: [
      { label: 'Employee', value: ctx.employee.full_name },
      { label: 'Included Sources', value: scopeParts.join(', ') },
      { label: 'ICS Feed', value: `/api/calendar/ics?userId=${ctx.employee.id}` },
    ],
    payload: {
      includeTasks,
      includeLeaves,
      includeProjectEvents,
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

async function execGetMyCeoTokenStatus(
  args: Record<string, unknown>,
  employee: ChatbotEmployeeProfile
) {
  const supabase = getSupabaseAdmin();
  const { tokens } = await listAllCeoTokens(supabase);
  const targetDate = String(args.date || '').slice(0, 10) || getISTNow().dateStr;
  const gate = canEmployeeRaiseCeoToken(tokens, employee.id);
  const queuePos = getQueuePositionForToken(tokens, gate.activeToken);
  const busySlots = await getJayeshBusySlots(supabase, {
    tokens,
    requesterId: employee.id,
    includeDetails: false,
  });

  return {
    ok: true,
    canRaiseNewToken: gate.allowed,
    activeToken: gate.activeToken,
    queuePosition: queuePos,
    bookedSlotsOnDate: busySlots
      .filter((s) => s.date === targetDate)
      .map((s) => ({
        startTime: s.startTime,
        endTime: s.endTime,
        label: s.label,
      })),
    recentHistory: tokens
      .filter((t) => t.requester_id === employee.id)
      .slice(0, 5)
      .map((t) => ({
        token_code: t.token_code,
        title: t.title,
        status: t.status,
        scheduled_date: t.scheduled_date,
        scheduled_start_time: t.scheduled_start_time,
        scheduled_end_time: t.scheduled_end_time,
      })),
  };
}

async function execProposeRaiseCeoToken(
  args: Record<string, unknown>,
  ctx: AgentToolExecutionContext
) {
  if (
    isJayeshCeoActor({
      id: ctx.employee.id,
      email: ctx.employee.email,
      full_name: ctx.employee.full_name,
      department: ctx.employee.department,
      role_title: ctx.employee.role_title,
      designation: ctx.employee.designation,
    })
  ) {
    return {
      ok: false,
      error: 'Jayesh Sir is the CEO receiving tokens — use the CEO Queue Desk in the top bar instead.',
    };
  }

  const title = String(args.title || '').trim();
  if (!title) {
    return { ok: false, error: 'Please provide the meeting topic/agenda for Jayesh Sir.' };
  }
  if (/\b(anagh|rohit)\b/i.test(title)) {
    return {
      ok: false,
      error: 'CEO Meeting Tokens are exclusively for Jayesh Sir (CEO) — Anagh Sir and Rohit Sir are excluded from CEO token booking.',
    };
  }

  const supabase = getSupabaseAdmin();
  const { tokens } = await listAllCeoTokens(supabase);
  const gate = canEmployeeRaiseCeoToken(tokens, ctx.employee.id);
  if (!gate.allowed) {
    return {
      ok: false,
      code: 'ACTIVE_CEO_TOKEN_EXISTS',
      error: gate.reason || 'You already have an active CEO meeting token.',
    };
  }

  const duration = ([15, 30, 45, 60].includes(Number(args.requestedDurationMins))
    ? Number(args.requestedDurationMins)
    : 15) as 15 | 30 | 45 | 60;
  const preferredDate = String(args.preferredDate || '').slice(0, 10) || getISTNow().dateStr;
  const preferredWindow = String(args.preferredWindow || 'Flexible').trim() || 'Flexible';
  const modeRaw = String(args.meetingMode || 'in_office').toLowerCase().trim();
  const meetingMode: CeoMeetingMode =
    modeRaw === 'online' || modeRaw === 'on_site' ? modeRaw : 'in_office';
  const prioRaw = String(args.priority || 'Normal').trim();
  const priority: CeoTokenPriority =
    prioRaw === 'Urgent' || prioRaw === 'High' ? prioRaw : 'Normal';
  const agenda = String(args.agenda || '').trim() || undefined;

  const proposal = await createActionProposal({
    actionType: 'raise_ceo_token',
    title: 'Raise CEO Meeting Token (Jayesh Sir)',
    description: 'Submit 1 active meeting token for Jayesh Sir / HR slot allocation',
    userId: ctx.employee.id,
    userName: ctx.employee.full_name,
    sessionId: ctx.sessionId,
    fields: [
      { label: 'Target Executive', value: 'Jayesh Sir (CEO)' },
      { label: 'Agenda / Topic', value: title },
      { label: 'Requested Slot', value: `${duration} mins • ${preferredDate} (${preferredWindow})` },
      { label: 'Mode & Priority', value: `${meetingMode} • ${priority}` },
    ],
    payload: {
      title,
      agenda,
      requestedDurationMins: duration,
      preferredDate,
      preferredWindow,
      meetingMode,
      priority,
    },
  });

  ctx.createdProposals.push(proposal);
  return {
    ok: true,
    requiresConfirmation: true,
    proposalId: proposal.id,
    preview: proposal.fields,
    instruction:
      'Present the confirmation card to the employee; the CEO token is created only after they click Confirm.',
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
      case 'get_employee_attendance':
        return await execGetEmployeeAttendance(args, ctx.employee);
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
      case 'lookup_procurement_and_boq':
        return await execLookupProcurementAndBoq(args, ctx.employee);
      case 'get_team_attendance_overview':
        return await execGetTeamAttendanceOverview(args, ctx.employee);
      case 'get_executive_digest':
        return await execGetExecutiveDigest(args, ctx.employee);
      case 'propose_create_daily_task':
        return await execProposeCreateDailyTask(args, ctx);
      case 'propose_update_daily_task':
        return await execProposeUpdateDailyTask(args, ctx);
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
      case 'propose_send_project_chat':
        return await execProposeSendProjectChat(args, ctx);
      case 'propose_sync_calendar':
        return await execProposeSyncCalendar(args, ctx);
      case 'get_my_ceo_token_status':
        return await execGetMyCeoTokenStatus(args, ctx.employee);
      case 'propose_raise_ceo_token':
        return await execProposeRaiseCeoToken(args, ctx);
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
