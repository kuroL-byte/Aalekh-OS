export type CeoTokenStatus =
  | 'PENDING'
  | 'SCHEDULED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'DECLINED'
  | 'CANCELLED';

export type CeoMeetingMode = 'in_office' | 'online' | 'on_site';
export type CeoTokenPriority = 'Normal' | 'High' | 'Urgent';

export interface CeoMeetingTokenRecord {
  id: string;
  token_number: number;
  token_code: string;
  requester_id: string;
  requester_name: string;
  requester_email?: string | null;
  requester_department?: string | null;
  title: string;
  agenda?: string | null;
  project_id?: string | null;
  project_name?: string | null;
  priority: CeoTokenPriority;
  requested_duration_mins: 15 | 30 | 45 | 60 | number;
  preferred_date?: string | null;
  preferred_window?: string | null;
  meeting_mode: CeoMeetingMode;
  status: CeoTokenStatus;
  scheduled_date?: string | null;
  scheduled_start_time?: string | null;
  scheduled_end_time?: string | null;
  scheduled_location_or_link?: string | null;
  ceo_notes?: string | null;
  outcome_notes?: string | null;
  assigned_by?: string | null;
  assigned_by_name?: string | null;
  assigned_at?: string | null;
  started_at?: string | null;
  completed_at?: string | null;
  cancelled_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface CeoBusySlot {
  id: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  source: 'ceo_token' | 'studio_meeting';
  label: string;
  tokenId?: string;
  tokenCode?: string;
  projectName?: string | null;
  isOwnToken?: boolean;
}

export interface CeoActorIdentity {
  id?: string | null;
  email?: string | null;
  full_name?: string | null;
  department?: string | null;
  role_title?: string | null;
  designation?: string | null;
}

export const ACTIVE_CEO_TOKEN_STATUSES: readonly CeoTokenStatus[] = [
  'PENDING',
  'SCHEDULED',
  'IN_PROGRESS',
];

export const TERMINAL_CEO_TOKEN_STATUSES: readonly CeoTokenStatus[] = [
  'COMPLETED',
  'DECLINED',
  'CANCELLED',
];

export const CEO_DURATION_OPTIONS: readonly (15 | 30 | 45 | 60)[] = [15, 30, 45, 60];

export const CEO_PREFERRED_WINDOWS = [
  'Flexible',
  'Morning (10 AM–1 PM)',
  'Afternoon (2 PM–5 PM)',
  'Evening (5 PM–7 PM)',
] as const;

export const CEO_MEETING_MODE_OPTIONS: ReadonlyArray<{
  id: CeoMeetingMode;
  label: string;
}> = [
  { id: 'in_office', label: 'In Cabin / Office' },
  { id: 'online', label: 'Online Video Call' },
  { id: 'on_site', label: 'On-Site Visit' },
];

export function isActiveCeoTokenStatus(status?: string | null): boolean {
  return ACTIVE_CEO_TOKEN_STATUSES.includes(String(status || '').toUpperCase() as CeoTokenStatus);
}

/**
 * Explicit check ensuring Anagh & Rohit remain excluded from CEO token ownership/management
 * even though they carry executive clearance across the wider studio OS.
 */
export function isExcludedFromCeoTokenAuthority(actor?: CeoActorIdentity | null): boolean {
  if (!actor) return false;
  const email = (actor.email || '').toLowerCase().trim();
  const fullName = (actor.full_name || '').toLowerCase().trim();
  return (
    email === 'anagh@archemist.com' ||
    email === 'rohit@archemist.com' ||
    fullName.includes('anagh') ||
    fullName.includes('rohit')
  );
}

/**
 * Identifies Jayesh Sir (CEO) / root super admin strictly — excludes Anagh & Rohit.
 */
export function isJayeshCeoActor(actor?: CeoActorIdentity | null): boolean {
  if (!actor || isExcludedFromCeoTokenAuthority(actor)) return false;

  const dept = (actor.department || '').toLowerCase().trim();
  const role = (actor.role_title || '').toLowerCase().trim();
  const desig = (actor.designation || '').toLowerCase().trim();
  const email = (actor.email || '').toLowerCase().trim();
  const fullName = (actor.full_name || '').toLowerCase().trim();

  if (
    email === 'jayesh@archemist.com' ||
    email === 'ceo@archemist.com' ||
    email === 'superadmin@archemist.com'
  ) {
    return true;
  }
  if (fullName.includes('jayesh')) {
    return true;
  }
  return (
    dept === 'ceo' ||
    dept === 'super_admin' ||
    dept === 'superadmin' ||
    role === 'ceo' ||
    desig === 'ceo'
  );
}

/**
 * Only Jayesh Sir (CEO / Super Admin) and HR may manage tokens and allot slots on Jayesh Sir's behalf.
 */
export function canManageCeoTokens(actor?: CeoActorIdentity | null): boolean {
  if (!actor) return false;
  if (isJayeshCeoActor(actor)) return true;
  if (isExcludedFromCeoTokenAuthority(actor)) return false;
  const dept = (actor.department || '').toLowerCase().trim();
  return dept === 'hr';
}

export function formatCeoTokenCode(tokenNumber: number): string {
  const safeNum = Number.isFinite(tokenNumber) && tokenNumber > 0 ? Math.floor(tokenNumber) : 1;
  return `JK-${String(safeNum).padStart(3, '0')}`;
}

/**
 * Converts 24h ("14:30") or 12h ("02:30 PM") strings to total minutes since midnight.
 */
export function timeStrToMinutes(rawTime?: string | null): number | null {
  const cleaned = String(rawTime || '').trim();
  if (!cleaned) return null;

  const match12 = cleaned.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (match12) {
    let hrs = parseInt(match12[1], 10);
    const mins = parseInt(match12[2], 10);
    const period = match12[3].toUpperCase();
    if (!Number.isFinite(hrs) || !Number.isFinite(mins) || mins < 0 || mins > 59) return null;
    if (period === 'PM' && hrs < 12) hrs += 12;
    if (period === 'AM' && hrs === 12) hrs = 0;
    return hrs * 60 + mins;
  }

  const match24 = cleaned.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (match24) {
    const hrs = parseInt(match24[1], 10);
    const mins = parseInt(match24[2], 10);
    if (!Number.isFinite(hrs) || !Number.isFinite(mins) || hrs < 0 || hrs > 23 || mins < 0 || mins > 59) {
      return null;
    }
    return hrs * 60 + mins;
  }

  return null;
}

export function minutesToHHmm(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const hh = Math.floor(clamped / 60);
  const mm = clamped % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function computeEndTimeFromDuration(startTimeRaw: string, durationMins: number): string {
  const startMins = timeStrToMinutes(startTimeRaw);
  if (startMins === null) return '11:30';
  const safeDur = Number.isFinite(durationMins) && durationMins > 0 ? durationMins : 15;
  return minutesToHHmm(startMins + safeDur);
}

export function formatTime12hLabel(rawTime?: string | null): string {
  const mins = timeStrToMinutes(rawTime);
  if (mins === null) return String(rawTime || '').trim();
  const hrs24 = Math.floor(mins / 60);
  const mm = mins % 60;
  const period = hrs24 >= 12 ? 'PM' : 'AM';
  const hrs12 = hrs24 % 12 === 0 ? 12 : hrs24 % 12;
  return `${hrs12}:${String(mm).padStart(2, '0')} ${period}`;
}

export function doTimeRangesOverlap(
  startA?: string | null,
  endA?: string | null,
  startB?: string | null,
  endB?: string | null
): boolean {
  const aStart = timeStrToMinutes(startA);
  const aEndRaw = timeStrToMinutes(endA);
  const bStart = timeStrToMinutes(startB);
  const bEndRaw = timeStrToMinutes(endB);

  if (aStart === null || bStart === null) return false;
  const aEnd = aEndRaw !== null && aEndRaw > aStart ? aEndRaw : aStart + 15;
  const bEnd = bEndRaw !== null && bEndRaw > bStart ? bEndRaw : bStart + 15;

  return aStart < bEnd && bStart < aEnd;
}

export function findCeoSlotConflicts(
  busySlots: CeoBusySlot[],
  params: {
    scheduledDate?: string | null;
    startTime?: string | null;
    endTime?: string | null;
    excludeTokenId?: string | null;
  }
): CeoBusySlot[] {
  const targetDate = String(params.scheduledDate || '').slice(0, 10);
  if (!targetDate || !params.startTime) return [];

  return busySlots.filter((slot) => {
    if (params.excludeTokenId && slot.tokenId === params.excludeTokenId) {
      return false;
    }
    if (slot.date !== targetDate) return false;
    return doTimeRangesOverlap(params.startTime, params.endTime, slot.startTime, slot.endTime);
  });
}

/**
 * Enforces the core rule: an employee may hold only ONE unresolved CEO token at a time.
 */
export function canEmployeeRaiseCeoToken(
  tokens: CeoMeetingTokenRecord[],
  requesterId?: string | null
): { allowed: boolean; activeToken: CeoMeetingTokenRecord | null; reason?: string } {
  if (!requesterId) {
    return { allowed: false, activeToken: null, reason: 'Employee identity is required.' };
  }
  const active =
    tokens.find(
      (tok) => tok.requester_id === requesterId && isActiveCeoTokenStatus(tok.status)
    ) || null;

  if (active) {
    return {
      allowed: false,
      activeToken: active,
      reason: `You already have an active token (${active.token_code} — ${active.status}). Only one active CEO meeting token is allowed at a time.`,
    };
  }
  return { allowed: true, activeToken: null };
}

/**
 * Verifies whether an employee currently has an allotted (SCHEDULED / IN_PROGRESS) CEO token.
 */
export function hasScheduledAccessToJayesh(
  tokens: CeoMeetingTokenRecord[],
  requesterId?: string | null
): CeoMeetingTokenRecord | null {
  if (!requesterId) return null;
  return (
    tokens.find(
      (tok) =>
        tok.requester_id === requesterId &&
        (tok.status === 'SCHEDULED' || tok.status === 'IN_PROGRESS')
    ) || null
  );
}

/**
 * Checks whether free text, email list, or explicit IDs reference Jayesh Sir (never Anagh or Rohit).
 */
export function referencesJayeshCeo(params: {
  text?: string | null;
  emails?: Array<string | null | undefined>;
  names?: Array<string | null | undefined>;
}): boolean {
  const textLower = String(params.text || '').toLowerCase();
  if (/@jayesh\b|\bjayesh\s+sir\b|\bjayesh\s+kulkarni\b/i.test(textLower)) {
    return true;
  }
  if (
    Array.isArray(params.emails) &&
    params.emails.some((em) => {
      const e = String(em || '').toLowerCase().trim();
      return e === 'jayesh@archemist.com' || e === 'ceo@archemist.com';
    })
  ) {
    return true;
  }
  if (
    Array.isArray(params.names) &&
    params.names.some((nm) => {
      const n = String(nm || '').toLowerCase().trim();
      return n.includes('jayesh') && !n.includes('anagh') && !n.includes('rohit');
    })
  ) {
    return true;
  }
  return false;
}
