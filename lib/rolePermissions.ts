export type Department =
  | 'super_admin'
  | 'ceo'
  | 'executive'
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
  hr: '/hr',
  architecture: '/architecture',
  design: '/design',
  site_engineering: '/site',
  procurement: '/procurement',
  admin: '/admin',
  finance: '/finance',
};

export const ROUTE_PERMISSIONS: Record<string, Department[]> = {
  '/': ['super_admin', 'ceo', 'executive', 'hr', 'architecture', 'design', 'site_engineering', 'procurement', 'admin', 'finance'],
  '/dashboard': ['super_admin', 'ceo', 'executive'],
  '/hr': ['super_admin', 'ceo', 'executive', 'hr'],
  '/architecture': ['super_admin', 'ceo', 'executive', 'architecture'],
  '/design': ['super_admin', 'ceo', 'executive', 'design', 'architecture'],
  '/site': ['super_admin', 'ceo', 'executive', 'site_engineering'],
  '/procurement': ['super_admin', 'ceo', 'executive', 'procurement'],
  '/admin': ['super_admin', 'ceo', 'executive', 'hr', 'admin'],
  '/finance': ['super_admin', 'ceo', 'executive', 'finance'],
};

export function isRouteAllowed(pathname: string, department: Department): boolean {
  const normalized = pathname === '/' ? '/' : pathname.replace(/\/+$/, '');
  const normDept = (department || '').toLowerCase().trim() as Department;
  if (normalized === '/finance' || normalized.startsWith('/finance/')) {
    return (
      normDept === 'finance' ||
      normDept === 'ceo' ||
      normDept === 'executive' ||
      normDept === 'super_admin'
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
