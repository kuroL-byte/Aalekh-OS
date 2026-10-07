export type Department = 'ceo' | 'architecture' | 'design' | 'site_engineering' | 'procurement' | 'hr';

export const DEPARTMENT_HOME_ROUTES: Record<Department, string> = {
  ceo: '/',
  hr: '/hr',
  architecture: '/architecture',
  design: '/design',
  site_engineering: '/site',
  procurement: '/pipeline',
};

export const ROUTE_PERMISSIONS: Record<string, Department[]> = {
  '/': ['ceo'],
  '/dashboard': ['ceo'],
  '/hr': ['ceo', 'hr'],
  '/architecture': ['ceo', 'architecture'],
  '/design': ['ceo', 'design', 'architecture'],
  '/site': ['ceo', 'site_engineering'],
  '/pipeline': ['ceo', 'architecture', 'design', 'site_engineering', 'procurement'],
};

export function isRouteAllowed(pathname: string, department: Department): boolean {
  const allowedDepartments = ROUTE_PERMISSIONS[pathname];
  if (!allowedDepartments) {
    return true;
  }
  return allowedDepartments.includes(department);
}