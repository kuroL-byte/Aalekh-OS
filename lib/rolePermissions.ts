export type Department = 'ceo' | 'architecture' | 'design' | 'site_engineering' | 'procurement' | 'hr';

export const DEPARTMENT_HOME_ROUTES: Record<Department, string> = {
  ceo: '/dashboard',
  hr: '/hr',
  architecture: '/architecture',
  design: '/design',
  site_engineering: '/site',
  procurement: '/procurement',
};

export const ROUTE_PERMISSIONS: Record<string, Department[]> = {
  '/': ['ceo', 'hr', 'architecture', 'design', 'site_engineering', 'procurement'],
  '/dashboard': ['ceo'],
  '/hr': ['ceo', 'hr'],
  '/architecture': ['ceo', 'architecture'],
  '/design': ['ceo', 'design', 'architecture'],
  '/site': ['ceo', 'site_engineering'],
  '/procurement': ['ceo', 'procurement'],
};

export function isRouteAllowed(pathname: string, department: Department): boolean {
  const allowedDepartments = ROUTE_PERMISSIONS[pathname];
  if (!allowedDepartments) {
    return true;
  }
  return allowedDepartments.includes(department);
}