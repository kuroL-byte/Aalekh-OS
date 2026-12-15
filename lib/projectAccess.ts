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

const EXECUTIVE_MEMBER_NAMES = ['rohit kadam', 'anagh kulkarni', 'jayesh kulkarni', 'super admin'];
const EXECUTIVE_MEMBER_EMAILS = [
  'jayesh@archemist.com',
  'anagh@archemist.com',
  'rohit@archemist.com',
  'ceo@archemist.com',
  'superadmin@archemist.com',
];

/**
 * Checks whether the user belongs to CEO, IT Leadership, or executive leadership.
 */
export function isExecutiveRole(
  department?: string | null,
  roleTitle?: string | null,
  designation?: string | null,
  email?: string | null,
  fullName?: string | null
): boolean {
  const d = (department || '').toLowerCase().trim();
  const r = (roleTitle || '').toLowerCase().trim();
  const des = (designation || '').toLowerCase().trim();
  const em = (email || '').toLowerCase().trim();
  const fn = (fullName || '').toLowerCase().trim();

  return (
    d === 'ceo' ||
    d === 'super_admin' ||
    d === 'superadmin' ||
    d === 'executive' ||
    d === 'exec' ||
    d === 'it' ||
    d === 'software' ||
    d === 'tech' ||
    r === 'ceo' ||
    r.includes('executive') ||
    /\bexec\b/.test(r) ||
    r.includes('managing director') ||
    r.includes('founder') ||
    r.includes('software developer') ||
    des === 'ceo' ||
    des.includes('executive') ||
    /\bexec\b/.test(des) ||
    des.includes('managing director') ||
    des.includes('founder') ||
    des.includes('software developer') ||
    EXECUTIVE_MEMBER_EMAILS.includes(em) ||
    /^(anagh|jayesh|rohit)([.@]|$)/.test(em) ||
    /\b(anagh|jayesh|rohit)\b/.test(fn) ||
    EXECUTIVE_MEMBER_NAMES.some((n) => fn === n || (fn.length > 3 && fn.includes(n)))
  );
}

/**
 * Verifies access to the dedicated IT Department Command Matrix (`/it`):
 * Rohit Kadam, Anagh Kulkarni, Jayesh Kulkarni, Root Super Admin, CEO & IT Leadership.
 */
export function canAccessItCommandDashboard(user?: UserAccessContext | null): boolean {
  if (!user) return false;
  return isExecutiveRole(
    user.department,
    user.role_title,
    user.designation,
    user.email,
    user.full_name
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
  if (
    isExecutiveRole(
      user.department,
      user.role_title,
      user.designation,
      user.email,
      user.full_name
    )
  ) {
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

  // CEO and Super Admin / Executive Leadership can see all projects
  if (
    isExecutiveRole(
      user.department,
      user.role_title,
      user.designation,
      user.email,
      user.full_name
    )
  ) {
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

export interface CeoCrossReferencedProject extends MinimalProject {
  id: string;
  project_code: string;
  project_name: string;
  name: string;
  client_name: string;
  company_name: string;
  current_stage: string;
  status: string;
  typology?: string;
  project_owner?: string | null;
  project_manager_id?: string | null;
  site_lead_id?: string | null;
  team?: string | null;
}

const normalizeProjectNameKey = (val?: string | null) =>
  String(val || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

/**
 * Cross-references public.projects rows strictly against ceo_pipeline_projects (the CEO Matrix source of truth).
 * - Excludes any unmatched/dummy rows in public.projects that do not exist in ceo_pipeline_projects.
 * - Includes newly added CEO Matrix rows immediately even before a separate sync completes.
 */
export function crossReferenceWithCeoMatrix(
  studioProjects: Array<Record<string, any>> | null | undefined,
  ceoPipelineProjects: Array<Record<string, any>> | null | undefined
): CeoCrossReferencedProject[] {
  const projList = Array.isArray(studioProjects) ? studioProjects : [];
  const ceoList = Array.isArray(ceoPipelineProjects) ? ceoPipelineProjects : [];

  const result: CeoCrossReferencedProject[] = [];
  const seenIds = new Set<string>();

  for (const cp of ceoList) {
    const rawProjectName = String(cp.project_name || '').trim();
    const rawCompanyName = String(cp.company_name || '').trim();
    const displayName = rawProjectName || rawCompanyName;
    if (!displayName) continue;

    const cpKey = normalizeProjectNameKey(displayName);
    const matchedProj = projList.find((p) => {
      if (p.id && p.id === cp.id) return true;
      const pKey = normalizeProjectNameKey(p.project_name || p.name);
      return Boolean(cpKey && pKey && cpKey === pKey);
    });

    const resolvedId = String(matchedProj?.id || cp.id);
    if (!resolvedId || seenIds.has(resolvedId)) continue;
    seenIds.add(resolvedId);

    const resolvedCode = String(
      cp.sr_no || matchedProj?.project_code || cp.typology || 'PRJ'
    ).trim();
    const resolvedStatus = String(cp.status || matchedProj?.status || 'Lead').trim();

    result.push({
      id: resolvedId,
      project_code: resolvedCode || 'PRJ',
      project_name: displayName,
      name: displayName,
      client_name: rawCompanyName || String(matchedProj?.client_name || matchedProj?.company_name || ''),
      company_name: rawCompanyName || String(matchedProj?.company_name || matchedProj?.client_name || ''),
      current_stage: String(
        matchedProj?.current_stage ||
          (resolvedStatus.toLowerCase() === 'wip'
            ? 'STAGE_04_WIP_EXECUTION'
            : 'STAGE_01_CLIENT_BRIEF')
      ),
      status: resolvedStatus,
      typology: String(cp.typology || matchedProj?.typology || 'Commission'),
      project_owner: (cp.project_owner || matchedProj?.project_owner || null) as string | null,
      project_manager_id: (matchedProj?.project_manager_id || null) as string | null,
      site_lead_id: (matchedProj?.site_lead_id || null) as string | null,
      team: (cp.team || null) as string | null,
    });
  }

  return result.sort((a, b) => a.project_name.localeCompare(b.project_name));
}
