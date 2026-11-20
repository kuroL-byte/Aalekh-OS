/**
 * Shared types & helpers for Project Actionable Milestones, @Tagging, Completion Logs,
 * Review Date Calendar Sync, and Studio Notifications.
 */

export interface TaggedColleague {
  id: string;
  full_name: string;
  email?: string;
  department?: string;
}

export interface ProjectMilestoneItem {
  id: string;
  title: string;
  is_completed: boolean;
  review_date?: string | null; // YYYY-MM-DD
  tagged_users?: TaggedColleague[];
  created_by_id?: string | null;
  created_by_name?: string | null;
  created_at: string;
  completed_by_id?: string | null;
  completed_by_name?: string | null;
  completed_at?: string | null;
}

export interface MilestoneActivityLog {
  id: string;
  milestone_id: string;
  milestone_title: string;
  action: 'created' | 'completed' | 'reopened' | 'deleted';
  actor_id?: string | null;
  actor_name: string;
  timestamp: string;
  review_date?: string | null;
  tagged_names?: string[];
}

export interface ProjectMeetingItem {
  id: string;
  title: string;
  meeting_date: string; // YYYY-MM-DD
  meeting_time?: string | null;
  attendees?: string | null;
  attendee_ids?: string[];
  attendee_emails?: string[];
  notes?: string | null;
  created_by_id?: string | null;
  created_by_name?: string | null;
  created_at: string;
}

export interface StudioNotificationItem {
  id: string;
  user_id: string;
  type: 'milestone_tag' | 'milestone_completed' | 'meeting_scheduled';
  title: string;
  message: string;
  project_id: string;
  project_name: string;
  milestone_id?: string;
  review_date?: string | null;
  actor_id?: string | null;
  actor_name?: string | null;
  created_at: string;
  is_read: boolean;
}

/**
 * Strips leading numbering (`1.`, `2)`), bullets (`-`, `*`, `•`), or checkbox prefixes
 * so every milestone displays cleanly as a bullet checklist item.
 */
export function stripMilestoneListPrefix(line: string): string {
  return line
    .trim()
    .replace(/^[-*•]\s*(\[[ xX]\]\s*)?/, '')
    .replace(/^\d+[.)]\s*(\[[ xX]\]\s*)?/, '')
    .replace(/^\[[ xX]\]\s*/, '')
    .trim();
}

/**
 * Converts legacy multiline `next_steps` strings into structured `ProjectMilestoneItem[]`
 * if structured milestones have not yet been initialized for a project.
 */
export function normalizeLegacyNextSteps(
  nextSteps?: string | null,
  existingMilestones?: ProjectMilestoneItem[] | null
): ProjectMilestoneItem[] {
  if (Array.isArray(existingMilestones) && existingMilestones.length > 0) {
    return existingMilestones;
  }
  if (!nextSteps || !nextSteps.trim()) {
    return [];
  }

  const lines = nextSteps
    .split(/\r?\n/)
    .map((raw) => raw.trim())
    .filter(Boolean);

  const now = new Date().toISOString();
  return lines.map((raw, idx) => {
    const isChecked = /^[-*•]?\s*\[[xX]\]/.test(raw);
    const cleaned = stripMilestoneListPrefix(raw);
    return {
      id: `legacy-ms-${idx}-${Buffer.from(cleaned).toString('base64').slice(0, 8)}`,
      title: cleaned || raw,
      is_completed: isChecked,
      review_date: null,
      tagged_users: [],
      created_by_name: 'Studio Archive',
      created_at: now,
      completed_at: isChecked ? now : null,
    };
  });
}

/**
 * Safe browser/Node bullet formatter keeping legacy `next_steps` string synced
 * using strictly bulleted lines (never numbered prefixes).
 */
export function formatMilestonesAsBullets(milestones: ProjectMilestoneItem[]): string {
  return milestones
    .map((m) => {
      const box = m.is_completed ? '[x]' : '[ ]';
      const reviewTag = m.review_date ? ` (Review: ${m.review_date})` : '';
      return `• ${box} ${m.title}${reviewTag}`;
    })
    .join('\n');
}

/**
 * Normalizes a human-readable user's name match against `@mentions` or `tagged_users`.
 */
export function isUserTaggedInMilestone(
  milestone: Pick<ProjectMilestoneItem, 'tagged_users'> & { title?: string },
  userId?: string | null,
  userName?: string | null
): boolean {
  if (!userId && !userName) return false;
  if (Array.isArray(milestone.tagged_users)) {
    const matchedByIdOrEmail = milestone.tagged_users.some(
      (t) =>
        (userId && t.id === userId) ||
        (userName && t.full_name?.toLowerCase().trim() === userName.toLowerCase().trim())
    );
    if (matchedByIdOrEmail) return true;
  }
  if (userName && milestone.title) {
    const first = userName.trim().split(/\s+/)[0]?.toLowerCase();
    const lowerTitle = milestone.title.toLowerCase();
    if (
      lowerTitle.includes(`@${userName.toLowerCase().trim()}`) ||
      (first && first.length >= 3 && new RegExp(`@${first}\\b`, 'i').test(lowerTitle))
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Formats YYYY-MM-DD cleanly for badges without timezone shift.
 */
export function formatShortDate(dateStr?: string | null): string {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr || '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}
