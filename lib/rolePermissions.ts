import { isExecutiveRole, UserAccessContext } from '@/lib/projectAccess';

export type Department =
  | 'super_admin'
  | 'ceo'
  | 'executive'
  | 'it'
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
  executive: '/dashboard',
  it: '/it',
  hr: '/hr',
  architecture: '/architecture',
  design: '/design',
  site_engineering: '/site',
  procurement: '/procurement',
  admin: '/admin',
  finance: '/finance',
};

export const ROUTE_PERMISSIONS: Record<string, Department[]> = {
  '/': ['super_admin', 'ceo', 'executive', 'it', 'hr', 'architecture', 'design', 'site_engineering', 'procurement', 'admin', 'finance'],
  '/dashboard': ['super_admin', 'ceo', 'executive', 'it'],
  '/it': ['super_admin', 'ceo', 'executive', 'it'],
  '/hr': ['super_admin', 'ceo', 'executive', 'it', 'hr'],
  '/architecture': ['super_admin', 'ceo', 'executive', 'it', 'architecture'],
  '/design': ['super_admin', 'ceo', 'executive', 'it', 'design', 'architecture'],
  '/site': ['super_admin', 'ceo', 'executive', 'it', 'site_engineering'],
  '/procurement': ['super_admin', 'ceo', 'executive', 'it', 'procurement'],
  '/admin': ['super_admin', 'ceo', 'executive', 'it', 'hr', 'admin'],
  '/finance': ['super_admin', 'ceo', 'executive', 'it', 'finance'],
  '/notes': ['super_admin', 'ceo', 'executive', 'it', 'hr', 'architecture', 'design', 'site_engineering', 'procurement', 'admin', 'finance'],
  '/tasks': ['super_admin', 'ceo', 'executive', 'it', 'hr', 'architecture', 'design', 'site_engineering', 'procurement', 'admin', 'finance'],
  '/calendar': ['super_admin', 'ceo', 'executive', 'it', 'hr', 'architecture', 'design', 'site_engineering', 'procurement', 'admin', 'finance'],
  '/assistant': ['super_admin', 'ceo', 'executive', 'it', 'hr', 'architecture', 'design', 'site_engineering', 'procurement', 'admin', 'finance'],
  '/lan-drive': ['super_admin', 'ceo', 'executive', 'it', 'hr', 'architecture', 'design', 'site_engineering', 'procurement', 'admin', 'finance'],
};

export function isRouteAllowed(
  pathname: string,
  department: Department,
  user?: UserAccessContext | null
): boolean {
  const normalized = pathname === '/' ? '/' : pathname.replace(/\/+$/, '');
  const normDept = (department || '').toLowerCase().trim() as Department;

  if (
    isExecutiveRole(
      user?.department || normDept,
      user?.role_title,
      user?.designation,
      user?.email,
      user?.full_name
    )
  ) {
    return true;
  }

  if (normalized === '/finance' || normalized.startsWith('/finance/')) {
    return (
      normDept === 'finance' ||
      normDept === 'ceo' ||
      normDept === 'executive' ||
      normDept === 'super_admin' ||
      normDept === 'it'
    );
  }
  if (normDept === 'super_admin') {
    return true;
  }
  const allowedDepartments = ROUTE_PERMISSIONS[normalized];
  if (!allowedDepartments) {
    return true;
  }
  return allowedDepartments.includes(normDept);
}
