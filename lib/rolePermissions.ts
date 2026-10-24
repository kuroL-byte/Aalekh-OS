export type Department = 'super_admin' | 'ceo' | 'architecture' | 'design' | 'site_engineering' | 'procurement' | 'hr';

export const DEPARTMENT_HOME_ROUTES: Record<Department, string> = {
  super_admin: '/dashboard',
  ceo: '/dashboard',
  hr: '/hr',
  architecture: '/architecture',
  design: '/design',
  site_engineering: '/site',
  procurement: '/procurement',
};

export const ROUTE_PERMISSIONS: Record<string, Department[]> = {
  '/': ['super_admin', 'ceo', 'hr', 'architecture', 'design', 'site_engineering', 'procurement'],
  '/dashboard': ['super_admin', 'ceo'],
  '/hr': ['super_admin', 'ceo', 'hr'],
  '/architecture': ['super_admin', 'ceo', 'architecture'],
  '/design': ['super_admin', 'ceo', 'design', 'architecture'],
  '/site': ['super_admin', 'ceo', 'site_engineering'],
  '/procurement': ['super_admin', 'ceo', 'procurement'],
};

export function isRouteAllowed(pathname: string, department: Department): boolean {
  if (department === 'super_admin') {
    return true;
  }
  const allowedDepartments = ROUTE_PERMISSIONS[pathname];
  if (!allowedDepartments) {
    return true;
  }
  return allowedDepartments.includes(department);
}