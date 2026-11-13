export type Department =
  | 'super_admin'
  | 'ceo'
  | 'architecture'
  | 'design'
  | 'site_engineering'
  | 'procurement'
  | 'hr'
  | 'admin'
  | 'finance';

export const DEPARTMENT_HOME_ROUTES: Record<Department, string> = {
  super_admin: '/dashboard',
  ceo: '/dashboard',
  hr: '/hr',
  architecture: '/architecture',
  design: '/design',
  site_engineering: '/site',
  procurement: '/procurement',
  admin: '/admin',
  finance: '/finance',
};

export const ROUTE_PERMISSIONS: Record<string, Department[]> = {
  '/': ['super_admin', 'ceo', 'hr', 'architecture', 'design', 'site_engineering', 'procurement', 'admin', 'finance'],
  '/calendar': ['super_admin', 'ceo', 'hr', 'architecture', 'design', 'site_engineering', 'procurement', 'admin', 'finance'],
  '/projects': ['super_admin', 'ceo', 'hr', 'architecture', 'design', 'site_engineering', 'procurement', 'admin', 'finance'],
  '/dsr': ['super_admin', 'ceo', 'site_engineering', 'architecture'],
  '/dashboard': ['super_admin', 'ceo'],
  '/executive': ['super_admin', 'ceo'],
  '/executive/dashboard': ['super_admin', 'ceo'],
  '/executive/pipeline': ['super_admin', 'ceo'],
  '/hr': ['super_admin', 'ceo', 'hr'],
  '/architecture': ['super_admin', 'ceo', 'architecture'],
  '/design': ['super_admin', 'ceo', 'design', 'architecture'],
  '/site': ['super_admin', 'ceo', 'site_engineering'],
  '/procurement': ['super_admin', 'ceo', 'procurement'],
  '/admin': ['super_admin', 'ceo', 'hr', 'admin'],
  '/finance': ['super_admin', 'ceo', 'finance'],
};

export function isRouteAllowed(pathname: string, department: Department | string): boolean {
  const normDept = (department || '').toLowerCase().trim() as Department;
  if (normDept === 'super_admin') {
    return true;
  }
  const allowedDepartments = ROUTE_PERMISSIONS[pathname];
  if (!allowedDepartments) {
    return true;
  }
  return allowedDepartments.includes(normDept);
}

export interface AccessViewSummary {
  name: string;
  href: string;
  scope: string;
}

export interface UserAccessSummary {
  views: AccessViewSummary[];
  capabilities: string[];
}

const VIEW_DEFINITIONS: AccessViewSummary[] = [
  { name: 'Studio Calendar', href: '/calendar', scope: 'Reviews, Absences & Tasks' },
  { name: 'Portfolio Hub', href: '/projects', scope: 'Assigned & Studio Projects' },
  { name: 'Executive Cockpit', href: '/dashboard', scope: 'CEO Pipeline & Financials' },
  { name: 'Architecture Hub', href: '/architecture', scope: 'GFC Drawings & Concepts' },
  { name: 'Design Workspace', href: '/design', scope: 'Design Boards & Specs' },
  { name: 'Civil & Site', href: '/site', scope: 'Site Execution & Snags' },
  { name: 'Daily Site Report', href: '/dsr', scope: 'Field Reporting' },
  { name: 'Procurement & BOQ', href: '/procurement', scope: 'Vendors & PO Tracking' },
  { name: 'People & HR', href: '/hr', scope: 'Attendance & Leaves' },
  { name: 'Admin / Ops', href: '/admin', scope: 'Office Operations' },
  { name: 'Finance Hub', href: '/finance', scope: 'Cashflow & Contracts' },
];

export function getUserAccessList(
  department?: string | null,
  flags?: {
    can_approve_budget?: boolean;
    can_advance_stage?: boolean;
    can_release_gfc?: boolean;
    can_log_blocker?: boolean;
  } | null
): UserAccessSummary {
  const normDept = (department || '').toLowerCase().trim() as Department;
  const views = VIEW_DEFINITIONS.filter((v) => isRouteAllowed(v.href, normDept));

  const capabilities: string[] = [
    'Studio Calendar & Review Schedule',
    'Daily Tasks & Leave Application',
  ];

  if (normDept === 'super_admin' || normDept === 'ceo') {
    capabilities.unshift('Full Executive CRUD & Valuation Access', 'Final Leave & Delegation Sign-Off');
  } else if (normDept === 'hr') {
    capabilities.unshift('HR Attendance & Leave Verification', 'Staff Directory Management');
  } else {
    capabilities.push(
      normDept === 'architecture'
        ? 'Assigned Commission Projects & Drawings'
        : 'Department Workspace Access'
    );
  }

  if (flags?.can_approve_budget) capabilities.push('Approve Project Budgets');
  if (flags?.can_advance_stage) capabilities.push('Advance Project Stages');
  if (flags?.can_release_gfc) capabilities.push('Release GFC Drawings');
  if (flags?.can_log_blocker) capabilities.push('Log Site Blockers');

  return {
    views,
    capabilities: Array.from(new Set(capabilities)),
  };
}