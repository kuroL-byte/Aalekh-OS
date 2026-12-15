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

export type MeetingMode = 'in_office' | 'on_site' | 'in_person' | 'at_client' | 'online';

export const MEETING_MODE_OPTIONS: Array<{
  id: MeetingMode;
  label: string;
  shortLabel: string;
  badgeClass: string;
}> = [
  {
    id: 'in_office',
    label: 'In Office',
    shortLabel: 'In Office',
    badgeClass: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-emerald-500/35',
  },
  {
    id: 'on_site',
    label: 'On-Site',
    shortLabel: 'On-Site',
    badgeClass: 'bg-amber-500/15 text-amber-900 dark:text-amber-200 border-amber-500/35',
  },
  {
    id: 'in_person',
    label: 'In-Person',
    shortLabel: 'In-Person',
    badgeClass: 'bg-violet-500/15 text-violet-900 dark:text-violet-200 border-violet-500/35',
  },
  {
    id: 'at_client',
    label: 'At Client',
    shortLabel: 'At Client',
    badgeClass: 'bg-rose-500/15 text-rose-800 dark:text-rose-200 border-rose-500/35',
  },
  {
    id: 'online',
    label: 'Online / Virtual',
    shortLabel: 'Online',
    badgeClass: 'bg-sky-500/15 text-sky-900 dark:text-sky-200 border-sky-500/35',
  },
];

export function getMeetingModeMeta(mode?: string | null) {
  const clean = String(mode || '').trim().toLowerCase();
  return (
    MEETING_MODE_OPTIONS.find((opt) => opt.id === clean) || {
      id: 'in_office' as MeetingMode,
      label: 'In Office',
      shortLabel: 'In Office',
      badgeClass: 'bg-slate-500/15 text-slate-700 dark:text-slate-200 border-slate-500/30',
    }
  );
}

export interface ProjectMeetingItem {
  id: string;
  title: string;
  meeting_date: string; // YYYY-MM-DD
  meeting_time?: string | null; // Start time HH:MM
  end_time?: string | null; // Optional end time HH:MM
  start_at?: string | null; // ISO-8601 timestamp
  end_at?: string | null; // ISO-8601 timestamp
  meeting_mode?: MeetingMode | null;
  meeting_location?: string | null;
  attendees?: string | string[] | null;
  attendee_ids?: string[];
  attendee_emails?: string[];
  notes?: string | null;
  meeting_link?: string | null;
  reminder_minutes?: number | null;
  reminder_method?: 'popup' | 'email' | 'both' | null;
  rsvp_by_user?: Record<string, 'accepted' | 'maybe' | 'declined'>;
  created_by_id?: string | null;
  created_by_name?: string | null;
  created_at: string;
}

export interface ProjectPlannedTaskItem {
  id: string;
  title: string;
  phase?: string | null;
  owner_id?: string | null;
  owner_name?: string | null;
  start_date?: string | null; // YYYY-MM-DD
  deadline_date?: string | null; // YYYY-MM-DD
  start_time?: string | null; // HH:MM
  end_time?: string | null; // HH:MM
  status: 'planned' | 'in_progress' | 'completed' | 'blocked';
  priority?: 'Normal' | 'High' | 'Urgent' | 'Critical' | string;
  notes?: string | null;
  linked_daily_task_id?: string | null;
  created_at: string;
  updated_at?: string;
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

/**
 * Normalizes a time input ("10:30", "10:30 AM", ISO timestamp) into clean 24-hour "HH:MM".
 */
export function normalizeMeetingTimeHHMM(val?: string | null): string {
  if (!val) return '';
  const s = String(val).trim();
  if (!s) return '';

  const m24 = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (m24) {
    const h = Math.min(23, Math.max(0, Number(m24[1])));
    const min = Math.min(59, Math.max(0, Number(m24[2])));
    return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  }

  const m12 = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$/i);
  if (m12) {
    let h = Number(m12[1]);
    const min = Math.min(59, Math.max(0, Number(m12[2])));
    const mer = m12[3].toUpperCase();
    if (mer === 'PM' && h < 12) h += 12;
    if (mer === 'AM' && h === 12) h = 0;
    return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  }

  if (s.includes('T') || s.endsWith('Z')) {
    const dt = new Date(s);
    if (!Number.isNaN(dt.getTime())) {
      const ist = new Date(dt.getTime() + 330 * 60 * 1000);
      return `${String(ist.getUTCHours()).padStart(2, '0')}:${String(ist.getUTCMinutes()).padStart(2, '0')}`;
    }
  }

  return '';
}

/**
 * Formats a single HH:MM or ISO time string into readable 12-hour format (e.g., "10:30 AM").
 */
export function formatMeetingClock12h(val?: string | null): string {
  const hhmm = normalizeMeetingTimeHHMM(val);
  if (!hhmm) return val ? String(val).trim() : '';
  const [hStr, mStr] = hhmm.split(':');
  const h24 = Number(hStr);
  const mer = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 || 12;
  return `${String(h12).padStart(2, '0')}:${mStr} ${mer}`;
}

/**
 * Formats start & optional end times (e.g., "10:30 AM – 11:15 AM").
 */
export function formatMeetingTimeRange(
  startTime?: string | null,
  endTime?: string | null
): string {
  const startLabel = formatMeetingClock12h(startTime);
  const endLabel = formatMeetingClock12h(endTime);
  if (startLabel && endLabel) return `${startLabel} – ${endLabel}`;
  return startLabel || endLabel || 'Time TBD';
}

/**
 * Splits a time or range string (e.g., "11:00 AM – 12:30 PM", "10:00 - 11:30", or "11:00 AM")
 * into normalized 24-hour { startTime, endTime } strings ("HH:MM").
 */
export function parseMeetingTimeRange(val?: string | null): {
  startTime: string;
  endTime: string;
} {
  if (!val) return { startTime: '', endTime: '' };
  const raw = String(val).trim();
  if (!raw) return { startTime: '', endTime: '' };
  const parts = raw.split(/\s*(?:–|—|-|to)\s*/i).filter(Boolean);
  if (parts.length >= 2) {
    const startTime = normalizeMeetingTimeHHMM(parts[0]);
    const endTime = normalizeMeetingTimeHHMM(parts[1]);
    return { startTime, endTime };
  }
  return { startTime: normalizeMeetingTimeHHMM(raw), endTime: '' };
}

/**
 * Safely extracts valid email addresses from meeting `attendees` (CSV string,
 * array of strings/objects, or null/undefined) merged with `attendee_emails`.
 */
export function extractMeetingAttendeeEmails(
  attendees?: unknown,
  attendeeEmails?: unknown
): string[] {
  const fromAttendeeEmails = Array.isArray(attendeeEmails)
    ? attendeeEmails.filter((item): item is string => typeof item === 'string')
    : [];

  let fromAttendees: string[] = [];
  if (typeof attendees === 'string') {
    fromAttendees = attendees.split(',');
  } else if (Array.isArray(attendees)) {
    fromAttendees = attendees.flatMap((entry) => {
      if (typeof entry === 'string') return [entry];
      if (entry && typeof entry === 'object' && 'email' in entry) {
        const email = (entry as { email?: unknown }).email;
        return typeof email === 'string' ? [email] : [];
      }
      return [];
    });
  }

  return Array.from(
    new Set(
      [...fromAttendeeEmails, ...fromAttendees]
        .map((s) => s.trim())
        .filter((s) => s.includes('@'))
    )
  );
}

/**
 * Returns meetings sorted chronologically by meeting_date and normalized start time.
 */
export function sortMeetingsChronologically(
  meetings: ProjectMeetingItem[]
): ProjectMeetingItem[] {
  return [...meetings].sort((a, b) => {
    const dateCmp = String(a.meeting_date || '').localeCompare(String(b.meeting_date || ''));
    if (dateCmp !== 0) return dateCmp;
    const tA = normalizeMeetingTimeHHMM(a.meeting_time || a.start_at) || '99:99';
    const tB = normalizeMeetingTimeHHMM(b.meeting_time || b.start_at) || '99:99';
    const timeCmp = tA.localeCompare(tB);
    if (timeCmp !== 0) return timeCmp;
    return String(a.created_at || '').localeCompare(String(b.created_at || ''));
  });
}
