/**
 * Archemist Studio OS - Project Access Control & Assignment Verification Engine
 * 
 * Enforces strict project-level data segregation:
 * - Executive Leadership (CEO & Super Admin): Global access to all studio commissions & Portfolio Hub.
 * - Architects & Design Team: Strict access ONLY to projects where they are explicitly
 *   assigned as Project Owner, Principal Architect, Team Member, or granted explicit permissions.
 */

export interface UserAccessContext {
  id: string;
  email?: string | null;
  full_name?: string | null;
  department?: string | null;
  designation?: string | null;
  role_title?: string | null;
}

export interface MinimalProject {
  id: string;
  project_code?: string | null;
  project_name?: string | null;
  name?: string | null;
  client_name?: string | null;
  company_name?: string | null;
  project_owner?: string | null;
  project_manager_id?: string | null;
  site_lead_id?: string | null;
  team?: string | null;
  [key: string]: any;
}

import type { ProjectMilestoneItem, ProjectMeetingItem } from '@/lib/projectMilestones';

export interface ProjectExtendedDetails {
  id: string;
  project_name?: string | null;
  company_name?: string | null;
  principal_architect?: string | null;
  team_members?: string[] | null;
  milestones?: ProjectMilestoneItem[] | null;
  scheduled_meetings?: ProjectMeetingItem[] | null;
  permissions?: {
    can_edit_users?: string[] | null;
    can_view_users?: string[] | null;
  } | null;
}

/**
 * Checks whether the user belongs to CEO or executive leadership.
 */
export function isExecutiveRole(
  department?: string | null,
  roleTitle?: string | null,
  designation?: string | null
): boolean {
  const d = (department || '').toLowerCase().trim();
  const r = (roleTitle || '').toLowerCase().trim();
  const des = (designation || '').toLowerCase().trim();
  return (
    d === 'ceo' ||
    d === 'super_admin' ||
    d === 'superadmin' ||
    d === 'executive' ||
    r === 'ceo' ||
    r.includes('executive') ||
    r.includes('managing director') ||
    r.includes('founder') ||
    des === 'ceo' ||
    des.includes('executive') ||
    des.includes('managing director') ||
    des.includes('founder')
  );
}

/**
 * Checks if a specific user matches a given name or alias.
 * Handles full names, first names, and common studio spelling variations.
 */
export function userMatchesName(user: UserAccessContext, targetName?: string | null): boolean {
  if (!targetName) return false;
  const target = targetName.toLowerCase().trim();
  if (!target) return false;

  const fullName = (user.full_name || '').toLowerCase().trim();
  const firstName = fullName.split(/\s+/)[0] || '';
  const email = (user.email || '').toLowerCase().trim();
  const userId = (user.id || '').toLowerCase().trim();

  // 1. Direct equality
  if (target === userId || target === email || target === fullName || target === firstName) {
    return true;
  }

  // 2. Substring matching
  if (fullName && (fullName.includes(target) || target.includes(fullName))) {
    return true;
  }
  if (firstName && (target === firstName || target.includes(firstName) || firstName.includes(target))) {
    return true;
  }

  // 3. Common spelling variations in Archemist records (e.g. Geetanjali <=> Gitanjali)
  if (
    (fullName.includes('geetan') || fullName.includes('gitan')) &&
    (target.includes('geetan') || target.includes('gitan'))
  ) {
    return true;
  }

  return false;
}

/**
 * Determines whether a given user is assigned to a specific project.
 */
export function isUserAssignedToProject(
  user: UserAccessContext,
  project: MinimalProject,
  pipelineProject?: MinimalProject | null,
  extendedDetails?: ProjectExtendedDetails | null
): boolean {
  // 1. Executive Leadership has universal view access
  if (isExecutiveRole(user.department, user.role_title, user.designation)) {
    return true;
  }

  const userId = (user.id || '').toLowerCase().trim();
  const userEmail = (user.email || '').toLowerCase().trim();

  // 2. Direct project manager / site lead UUID match on projects table
  if (project.project_manager_id && project.project_manager_id.toLowerCase() === userId) {
    return true;
  }
  if (project.site_lead_id && project.site_lead_id.toLowerCase() === userId) {
    return true;
  }

  // 3. Project Owner match on either table
  if (userMatchesName(user, project.project_owner)) {
    return true;
  }
  if (pipelineProject && userMatchesName(user, pipelineProject.project_owner)) {
    return true;
  }

  // 4. Team comma-separated string matches (e.g. "Asmita, Mayur, Gitanjali, Shivani")
  const teamStrings = [project.team, pipelineProject?.team].filter(Boolean) as string[];
  for (const teamStr of teamStrings) {
    const members = teamStr.split(',').map((s) => s.trim());
    for (const m of members) {
      if (userMatchesName(user, m)) {
        return true;
      }
    }
  }

  // 5. Extended metadata assignments (from project_details.json)
  if (extendedDetails) {
    if (userMatchesName(user, extendedDetails.principal_architect)) {
      return true;
    }

    if (Array.isArray(extendedDetails.team_members)) {
      for (const member of extendedDetails.team_members) {
        if (userMatchesName(user, member)) {
          return true;
        }
      }
    }

    const canView = extendedDetails.permissions?.can_view_users || [];
    const canEdit = extendedDetails.permissions?.can_edit_users || [];

    if (canView.some((v) => v.toLowerCase() === userId || v.toLowerCase() === userEmail || userMatchesName(user, v))) {
      return true;
    }
    if (canEdit.some((v) => v.toLowerCase() === userId || v.toLowerCase() === userEmail || userMatchesName(user, v))) {
      return true;
    }
  }

  return false;
}

/**
 * Filters a list of projects so architects only receive the ones they are assigned to.
 */
export function filterProjectsForUser<T extends MinimalProject>(
  projects: T[],
  user: UserAccessContext | null | undefined,
  pipelineProjects?: MinimalProject[] | null,
  extendedDetailsMap?: Record<string, ProjectExtendedDetails> | null
): T[] {
  if (!user) return [];

  // CEO and Super Admin can see all projects
  if (isExecutiveRole(user.department, user.role_title, user.designation)) {
    return projects;
  }

  // Build pipeline lookup map by ID and normalized name
  const pipelineById = new Map<string, MinimalProject>();
  const pipelineByName = new Map<string, MinimalProject>();

  if (pipelineProjects) {
    pipelineProjects.forEach((p) => {
      if (p.id) pipelineById.set(p.id, p);
      const name = (p.project_name || p.name || '').toLowerCase().trim();
      if (name) pipelineByName.set(name, p);
    });
  }

  return projects.filter((p) => {
    const pipelineMatch = pipelineById.get(p.id) || pipelineByName.get((p.project_name || p.name || '').toLowerCase().trim());
    const extDetails = extendedDetailsMap ? extendedDetailsMap[p.id] : null;

    return isUserAssignedToProject(user, p, pipelineMatch, extDetails);
  });
}
