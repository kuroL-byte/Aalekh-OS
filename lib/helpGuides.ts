import { Department, isRouteAllowed } from '@/lib/rolePermissions';
import { isExecutiveRole, UserAccessContext } from '@/lib/projectAccess';

export type HelpModuleId =
  | 'executive'
  | 'site'
  | 'finance'
  | 'notes'
  | 'lan-drive'
  | 'hr';

export interface HelpQuickStep {
  title: string;
  description: string;
}

export interface HelpShortcut {
  keys: string;
  description: string;
}

export interface HelpGuideSection {
  id: HelpModuleId;
  title: string;
  shortLabel: string;
  route: string;
  accessCheckRoute: string;
  matchPrefixes: string[];
  badge: string;
  shortDescription: string;
  summary: string;
  quickSteps: HelpQuickStep[];
  shortcuts: HelpShortcut[];
  proTips: string[];
}

export const HELP_GUIDES: HelpGuideSection[] = [
  {
    id: 'executive',
    title: 'Pipeline Matrix & Project Dossier',
    shortLabel: 'Pipeline Matrix',
    route: '/dashboard',
    accessCheckRoute: '/dashboard',
    matchPrefixes: ['/dashboard', '/projects'],
    badge: 'Executive Command',
    shortDescription: 'KPI strip, PIN-protected valuation reveal, Grouped Table & Detail Drawer.',
    summary:
      'Monitor studio-wide commissions across Pipeline Matrix (/dashboard), inspect valuation safely with PIN protection, and manage project meetings, tasks, and notes inside the Project Dossier Drawer.',
    quickSteps: [
      {
        title: 'Scan the KPI Strip',
        description:
          'Review live counts for Active WIP, Leads, Critical Escalations, and Portfolio Value across the top KPI cards. Click filter chips to isolate urgent items.',
      },
      {
        title: 'Reveal ₹ Valuation with PIN',
        description:
          'Financial values stay masked by default for screen privacy. Click the lock badge on a row or toolbar and enter your executive PIN to temporarily unhide ₹ ticket sizes.',
      },
      {
        title: 'Use Grouped Table & Sticky Drag-Drop',
        description:
          'Group the matrix by Status, filter by Color Coding, and drag any project row onto the top/bottom sticky drop dock (Lead, WIP, Hold, Completed) to update status cleanly.',
      },
      {
        title: 'Open the Project Detail Drawer',
        description:
          'Click any project name to open the right Detail Drawer for inline edits, scheduling Meetings (A → B time), or adding linked Plan & Tasks.',
      },
    ],
    shortcuts: [
      { keys: '⌘K / Ctrl+K', description: 'Quick search projects & jump across modules' },
      { keys: '⌘B / Ctrl+B', description: 'Collapse or expand the studio sidebar' },
    ],
    proTips: [
      'Use Color Coding highlights on rows alongside the Color Filter dropdown to isolate priority client accounts during weekly leadership reviews.',
      'In the Detail Drawer, switch between Meetings and Plan & Tasks to schedule reviews or deliverables without leaving the Matrix.',
    ],
  },
  {
    id: 'site',
    title: 'Site Ops & Daily Site Reports (DSR)',
    shortLabel: 'Site & DSR',
    route: '/site',
    accessCheckRoute: '/site',
    matchPrefixes: ['/site', '/dsr'],
    badge: 'Field Operations',
    shortDescription: 'Log daily labor counts & site progress, raise blockers, and upload photos.',
    summary:
      'Keep architecture and executive leadership synced with ground reality by logging structured Daily Site Reports, flagging critical site impediments, and uploading timestamped progress photos.',
    quickSteps: [
      {
        title: 'Select Commission & Log Daily DSR',
        description:
          'Open /site or /dsr, select the active project, record daily labor headcount, and summarize concrete, MEP, civil, or finishing work completed.',
      },
      {
        title: 'Upload Timestamped Field Photos',
        description:
          'Attach site progress photographs directly inside your DSR entry so studio architects and the CEO can visually verify slab pours, mockups, and snag fixes.',
      },
      {
        title: 'Raise Instant Site Blockers',
        description:
          'Flag stalled approvals, missing GFC drawings, or vendor material delays with Critical/High severity so alerts escalate straight into the project Scrum Watchlist.',
      },
    ],
    shortcuts: [
      { keys: '⌘K / Ctrl+K', description: 'Jump directly between Site Ops and DSR forms' },
      { keys: '⌘B / Ctrl+B', description: 'Toggle navigation sidebar for wider mobile/tablet view' },
    ],
    proTips: [
      'Always link each DSR and photo batch to the exact project so updates appear automatically under that project’s Site Activity & DSR tab.',
      'Resolve cleared field blockers from Scrum Cockpit once drawing or material approvals arrive so Sprint Health returns to On Track.',
    ],
  },
  {
    id: 'finance',
    title: 'Finance Ledger, Excel Upload & Income',
    shortLabel: 'Finance',
    route: '/finance',
    accessCheckRoute: '/finance',
    matchPrefixes: ['/finance'],
    badge: 'Treasury & Expenses',
    shortDescription: '6-column Excel expense upload, Finance/CEO verification & income tracking.',
    summary:
      'Manage project cashflow by importing standardized expense sheets, routing entries through dual Finance Head and CEO verification, and recording manual client payment inflows.',
    quickSteps: [
      {
        title: 'Upload Standard 6-Column Expense Excel',
        description:
          'Format sheets with exact column headers: Sr. No, Party Name, Material/Labour, Descr, Paid Amt, and Remarks, then upload inside the Expense & Income workflow.',
      },
      {
        title: 'Complete Finance Head Verification',
        description:
          'Review parsed rows for project tagging, vendor accuracy, and duplicate checks, then submit verified expense batches forward for executive approval.',
      },
      {
        title: 'CEO Final Sign-Off & Audit',
        description:
          'Pending verified uploads trigger CEO notification alerts. Approve or flag discrepancies to keep commission cost snapshots accurate in real time.',
      },
      {
        title: 'Record Manual Project Income',
        description:
          'Log client milestone receipts and retainer inflows under the Income ledger to keep net project balances and bank snapshots up to date.',
      },
    ],
    shortcuts: [
      { keys: '⌘K / Ctrl+K', description: 'Search a project or jump to Finance tabs' },
      { keys: '⌘B / Ctrl+B', description: 'Expand canvas width for wide financial tables' },
    ],
    proTips: [
      'Double-check the exact 6 header names (Sr. No, Party Name, Material/Labour, Descr, Paid Amt, Remarks) before Excel upload so auto-mapping succeeds cleanly.',
      'Reconcile manual income entries weekly so Project Financial Snapshots stay aligned with bank balances.',
    ],
  },
  {
    id: 'notes',
    title: 'Studio Notes & Slash Commands',
    shortLabel: 'Notes',
    route: '/notes',
    accessCheckRoute: '/notes',
    matchPrefixes: ['/notes'],
    badge: 'Knowledge & MOMs',
    shortDescription: 'MOM/Site/Vendor notes, /slash commands, task conversion & private visibility.',
    summary:
      'Capture Minutes of Meeting (MOM), Site inspections, Vendor discussions, and Design reviews with rich slash commands, @mentions, one-click task creation, and controlled sharing.',
    quickSteps: [
      {
        title: 'Create Typed Studio Notes',
        description:
          'Click + New Note and categorize your entry (MOM, Site, Client, Vendor, Design, Finance, or Blocker) linked to an optional commission.',
      },
      {
        title: 'Use / Slash Commands Inline',
        description:
          'Type / anywhere inside the editor to trigger /checklist (interactive action items), /photo (upload images), /voice (dictate/transcribe audio), or /mention to alert teammates.',
      },
      {
        title: 'Convert Checklist Items to Tasks',
        description:
          'Turn any MOM action item or checklist bullet straight into an assignable Daily Task so follow-ups sync into Daily Tasks and Calendar.',
      },
      {
        title: 'Control Private vs. Shared Visibility',
        description:
          'Keep drafts or sensitive notes Private (Mine) or toggle Shared access with specific colleagues and department leads when ready.',
      },
    ],
    shortcuts: [
      { keys: '/checklist', description: 'Insert interactive action-item checkboxes' },
      { keys: '/photo', description: 'Attach and preview site or mockup images' },
      { keys: '/voice', description: 'Record or attach voice notes with transcription' },
      { keys: '/mention', description: 'Tag a teammate to trigger instant notification' },
    ],
    proTips: [
      'Pin high-priority MOM notes so they stay at the top of the Pinned view during project reviews.',
      'Use Previous Version history inside any shared note to inspect or restore earlier edits safely.',
    ],
  },
  {
    id: 'lan-drive',
    title: 'Common Drive & Office File Share',
    shortLabel: 'Common Drive',
    route: '/lan-drive',
    accessCheckRoute: '/lan-drive',
    matchPrefixes: ['/lan-drive'],
    badge: 'Studio Storage',
    shortDescription: 'Browse office LAN folders, preview PDFs/images inline & upload files.',
    summary:
      'Access shared studio directories across the office LAN, preview CAD PDFs and reference images directly in the browser without downloading, and upload project deliverables.',
    quickSteps: [
      {
        title: 'Browse Shared Office LAN Folders',
        description:
          'Navigate the folder tree to inspect studio standards, client briefs, GFC drawing packages, and vendor catalogues synced on the office drive.',
      },
      {
        title: 'Preview PDFs & Images Inline',
        description:
          'Click any PDF drawing set or render image to inspect it immediately in the inline viewer before downloading large files.',
      },
      {
        title: 'Upload & Organize Deliverables',
        description:
          'Select the target project folder and upload new drawings, BOQs, or site records so teammates always pull from the latest shared revision.',
      },
    ],
    shortcuts: [
      { keys: '⌘K / Ctrl+K', description: 'Quickly navigate across studio workspaces' },
      { keys: 'Esc', description: 'Close inline file preview overlays' },
    ],
    proTips: [
      'Use clear revision tags (e.g., R0, R1, GFC) in uploaded filenames so Site Engineers never print superseded drawings.',
    ],
  },
  {
    id: 'hr',
    title: 'HR, Attendance & Meeting Schedules',
    shortLabel: 'HR & Meetings',
    route: '/hr',
    accessCheckRoute: '/hr',
    matchPrefixes: ['/hr', '/calendar', '/tasks', '/assistant', '/architecture', '/design', '/procurement', '/admin', '/it'],
    badge: 'People & Schedule',
    shortDescription: 'Shift attendance, Leave delegation, HR Policy Chatbot & Calendar meetings.',
    summary:
      'Track 09:30 AM–06:30 PM IST attendance, manage delegated leave requests, query studio policies via the AI HR Policy Assistant, and schedule time-boxed meetings across Archemist Matrix & Apple Calendar.',
    quickSteps: [
      {
        title: 'Review Attendance & Shift Telemetry',
        description:
          'Open /hr → Member Attendance to audit studio check-in/check-out punches, late flags, and half-day session gaps against IST shift rules.',
      },
      {
        title: 'Manage Leaves & Duty Delegation',
        description:
          'Approve or review employee leave requests along with verified cover colleagues so active project deliverables remain staffed.',
      },
      {
        title: 'Schedule Meetings with A → B Timings',
        description:
          'Open /calendar (Apple Calendar) or any project drawer to add meetings with A → B start/end times, attendees, reminder alerts, and .ics/Google Calendar sync.',
      },
      {
        title: 'Ask the HR Policy Assistant',
        description:
          'Use the Policy Assistant (/assistant or floating chatbot widget) anytime to ask instant questions about leave quotas, shift rules, and expense policy.',
      },
    ],
    shortcuts: [
      { keys: '⌘K / Ctrl+K', description: 'Jump to Calendar, Daily Tasks, or HR Hub' },
      { keys: '⌘B / Ctrl+B', description: 'Toggle compact sidebar rail on /calendar or /hr' },
    ],
    proTips: [
      'In /calendar, use the My Schedule | All Studio toggle to switch between your personal agenda and studio-wide attendance, leaves, and meetings.',
      'Ensure Project Filter is set to All Projects and Attendance & Shifts is checked when auditing team availability across the week.',
    ],
  },
];

/**
 * Filters help guides based on the signed-in user's RBAC role permissions.
 */
export function getAccessibleHelpGuides(user?: UserAccessContext | null): HelpGuideSection[] {
  if (!user) return [];
  const dept = (user.department || 'architecture').toLowerCase().trim() as Department;
  const isExec = isExecutiveRole(
    user.department,
    user.role_title,
    user.designation,
    user.email,
    user.full_name
  );

  return HELP_GUIDES.filter((section) => {
    if (section.id === 'executive') {
      return isExec || isRouteAllowed('/dashboard', dept, user);
    }
    return isRouteAllowed(section.accessCheckRoute, dept, user);
  });
}

/**
 * Resolves the most relevant contextual help guide for the active pathname.
 */
export function resolveGuideForPath(
  pathname: string | null | undefined,
  guides: HelpGuideSection[]
): HelpGuideSection | null {
  if (guides.length === 0) return null;
  const cleanPath = (pathname || '/').split('?')[0].toLowerCase();

  const exactOrPrefix = guides.find((sec) =>
    sec.matchPrefixes.some(
      (prefix) => cleanPath === prefix || cleanPath.startsWith(`${prefix}/`)
    )
  );
  return exactOrPrefix || guides[0];
}
