/**
 * Archemist Studio OS - Multi-Tier Leave Workflow Helpers
 * Canonical state checks, UI status metadata, attendance code normalization,
 * and shared delegation validation messages.
 */

export type CanonicalLeaveStatus =
  | 'PENDING_DESIGNATED'
  | 'PENDING_HR'
  | 'hr_verified'
  | 'APPROVED'
  | 'REJECTED'
  | 'pending'
  | 'approved'
  | 'rejected';

export const ACTIVE_LEAVE_STATUSES = [
  'PENDING_DESIGNATED',
  'PENDING_HR',
  'hr_verified',
  'pending',
  'APPROVED',
  'approved',
] as const;

export const PENDING_LEAVE_STATUSES = [
  'PENDING_DESIGNATED',
  'PENDING_HR',
  'hr_verified',
  'pending',
] as const;

/** Present/active status codes recognized across public.attendance_records & HR ledger */
export const PRESENT_ATTENDANCE_STATUSES = new Set([
  'p',
  'ot',
  'h',
  'present',
  'site',
  'wfh',
  'half_day',
]);

/** Absent/on-leave status codes recognized across public.attendance_records & HR ledger */
export const ABSENT_OR_LEAVE_ATTENDANCE_STATUSES = new Set([
  'a',
  'absent',
  'l',
  'leave',
]);

export function isApprovedLeaveStatus(status?: string | null): boolean {
  return status === 'APPROVED' || status === 'approved';
}

export function isRejectedLeaveStatus(status?: string | null): boolean {
  return status === 'REJECTED' || status === 'rejected';
}

export function isPendingDesignatedStatus(status?: string | null): boolean {
  return status === 'PENDING_DESIGNATED';
}

export function isPendingHRStatus(status?: string | null): boolean {
  return status === 'PENDING_HR' || status === 'pending';
}

export function isHRVerifiedStatus(status?: string | null): boolean {
  return status === 'hr_verified';
}

export function isActivePendingLeaveStatus(status?: string | null): boolean {
  return !isApprovedLeaveStatus(status) && !isRejectedLeaveStatus(status);
}

export function getStudioTodayDateStr(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

export function formatAttendanceTime(timestamp?: string | null): string | null {
  if (!timestamp) return null;
  // Already formatted like "09:30 AM"
  if (/^\d{1,2}:\d{2}(\s?[AP]M)?$/i.test(timestamp.trim())) {
    return timestamp.trim();
  }
  const d = new Date(timestamp);
  if (Number.isNaN(d.getTime())) return timestamp;
  return d.toLocaleTimeString('en-US', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function normalizeAttendanceStatusCode(
  rawStatus?: string | null
): 'present' | 'site' | 'wfh' | 'half_day' | 'leave' | 'absent' | 'holiday' | 'ot' {
  const s = (rawStatus || '').toLowerCase().trim();
  if (s === 'ot' || s === 'overtime') return 'ot';
  if (s === 'h' || s === 'half_day' || s === 'half day') return 'half_day';
  if (s === 'a' || s === 'absent') return 'absent';
  if (s === 'l' || s === 'leave') return 'leave';
  if (s === 'site') return 'site';
  if (s === 'wfh') return 'wfh';
  if (s === 'holiday' || s === 'off') return 'holiday';
  return 'present';
}

export function buildDelegationErrorMessage(colleagueName: string): string {
  const safeName = colleagueName?.trim() || 'Selected colleague';
  return `Delegation Error: ${safeName} is scheduled on leave or absent on selected dates. Please select an active, present colleague for delegation.`;
}

export interface LeaveStatusMeta {
  label: string;
  shortLabel: string;
  calendarBadge: string;
  tierStep: 1 | 2 | 3 | 4 | 0; // 1=Designated, 2=HR, 3=CEO, 4=Approved, 0=Rejected
  pillClass: string;
  dotColor: string;
}

export function getLeaveStatusMeta(status?: string | null): LeaveStatusMeta {
  if (isApprovedLeaveStatus(status)) {
    return {
      label: 'Approved by CEO',
      shortLabel: 'Approved',
      calendarBadge: 'Approved Leave',
      tierStep: 4,
      pillClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      dotColor: 'bg-emerald-600',
    };
  }
  if (isRejectedLeaveStatus(status)) {
    return {
      label: 'Denied',
      shortLabel: 'Denied',
      calendarBadge: 'Leave Denied',
      tierStep: 0,
      pillClass: 'bg-red-50 text-red-800 border-red-200',
      dotColor: 'bg-red-600',
    };
  }
  if (isHRVerifiedStatus(status)) {
    return {
      label: 'HR Verified • Pending CEO',
      shortLabel: 'HR Verified',
      calendarBadge: 'On Leave - Pending',
      tierStep: 3,
      pillClass: 'bg-cyan-50 text-cyan-800 border-cyan-200',
      dotColor: 'bg-cyan-600',
    };
  }
  if (isPendingDesignatedStatus(status)) {
    return {
      label: 'Awaiting Designated Approver',
      shortLabel: 'Pending Designated',
      calendarBadge: 'On Leave - Pending',
      tierStep: 1,
      pillClass: 'bg-violet-50 text-violet-900 border-violet-300',
      dotColor: 'bg-violet-600',
    };
  }
  return {
    label: 'Pending HR Verification',
    shortLabel: 'Pending HR',
    calendarBadge: 'On Leave - Pending',
    tierStep: 2,
    pillClass: 'bg-amber-50 text-amber-800 border-amber-200',
    dotColor: 'bg-amber-500',
  };
}

