import {
  ACTIVE_LEAVE_STATUSES,
  isApprovedLeaveStatus,
  isRejectedLeaveStatus,
} from '@/lib/leaveWorkflow';

export const ANNUAL_DEFAULT_LEAVE_QUOTA = 24; // General HR Policies (v2.0): 2 leaves/month * 12
export const MONTHLY_PAID_LEAVE_LIMIT = 2;

export interface LeaveBalanceRequestInput {
  id?: string;
  leave_type?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  days_count?: number | string | null;
  status?: string | null;
}

export interface LeaveProfileBalanceInput {
  allocated_leaves_per_year?: number | null;
  leaves_taken?: number | null;
  comp_off_allocated?: number | null;
  comp_off_used?: number | null;
  comp_off_encashed?: number | null;
}

export interface ComputedLeaveBalances {
  targetMonth: string;
  monthlyLimit: number;
  monthlyUsed: number;
  monthlyRemaining: number;
  annualAllocated: number;
  annualTaken: number;
  annualRemaining: number;
  compOffAllocated: number;
  compOffUsed: number;
  compOffEncashed: number;
  compOffRemaining: number;
  pendingCompOffLeaveDays: number;
  pendingEncashmentDays: number;
  compOffAvailableForNewRequest: number;
}

export function isCompOffLeaveType(leaveType?: string | null): boolean {
  const s = (leaveType || '').toLowerCase().trim();
  return (
    s.includes('comp-off') ||
    s.includes('comp off') ||
    s.includes('compoff') ||
    s.includes('compensatory') ||
    s.includes('earned leave')
  );
}

export function isUnpaidLeaveType(leaveType?: string | null): boolean {
  const s = (leaveType || '').toLowerCase().trim();
  return s.includes('unpaid') || s === 'lop' || s.includes('loss of pay');
}

export function isHalfDayLeaveType(leaveType?: string | null): boolean {
  const s = (leaveType || '').toLowerCase().trim();
  return s.includes('half day') || s.includes('half-day');
}

/**
 * Per Late Sitting Policy (v2.0) Section 4:
 * Min 4 hours = 0.5 day Comp-Off; 8 hours = 1.0 day; proportionate 0.5-day increments.
 */
export function calculateCompOffFromExtraHours(extraHours: number): number {
  const hrs = Number(extraHours);
  if (!Number.isFinite(hrs) || hrs < 4) return 0;
  return Math.floor(hrs / 4) * 0.5;
}

/**
 * Per General HR Policies (v2.0) Section 3: Leave encashment is calculated on Basic Salary.
 */
export function estimateBasicSalaryEncashmentAmount(
  monthlyBasicSalary: number,
  days: number,
  divisor: 30 | 26 = 30
): number {
  const salary = Number(monthlyBasicSalary);
  const d = Number(days);
  if (!Number.isFinite(salary) || salary <= 0 || !Number.isFinite(d) || d <= 0) {
    return 0;
  }
  return Math.round((salary / divisor) * d);
}

export function getYyyyMmFromDateStr(dateStr?: string | null): string {
  const trimmed = (dateStr || '').trim();
  if (/^\d{4}-\d{2}/.test(trimmed)) return trimmed.slice(0, 7);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' })
    .format(new Date())
    .slice(0, 7);
}

export function formatMonthLabel(yyyyMm: string): string {
  const [yrStr, moStr] = (yyyyMm || '').split('-');
  const yr = Number(yrStr);
  const mo = Number(moStr);
  if (!yr || !mo || mo < 1 || mo > 12) return yyyyMm;
  const d = new Date(Date.UTC(yr, mo - 1, 1));
  return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/**
 * Counts how many leave days from `leave` fall inside `targetMonth` (YYYY-MM).
 */
export function computeMonthOverlapDays(
  leave: Pick<LeaveBalanceRequestInput, 'start_date' | 'end_date' | 'days_count' | 'leave_type'>,
  targetMonth: string
): number {
  const startRaw = (leave.start_date || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startRaw)) return 0;

  const endRawCandidate = (leave.end_date || startRaw).trim().slice(0, 10);
  const endRaw =
    /^\d{4}-\d{2}-\d{2}$/.test(endRawCandidate) && endRawCandidate >= startRaw
      ? endRawCandidate
      : startRaw;

  const daysNum = Number(leave.days_count);
  const isHalf = isHalfDayLeaveType(leave.leave_type) || daysNum === 0.5;
  if (isHalf) {
    return startRaw.slice(0, 7) === targetMonth ? 0.5 : 0;
  }

  const startMonth = startRaw.slice(0, 7);
  const endMonth = endRaw.slice(0, 7);

  if (startMonth === targetMonth && endMonth === targetMonth) {
    if (Number.isFinite(daysNum) && daysNum > 0) return daysNum;
  }

  if (endMonth < targetMonth || startMonth > targetMonth) {
    return 0;
  }

  const [sy, sm, sd] = startRaw.split('-').map(Number);
  const [ey, em, ed] = endRaw.split('-').map(Number);
  const cur = new Date(Date.UTC(sy, sm - 1, sd));
  const endDate = new Date(Date.UTC(ey, em - 1, ed));

  let overlapDays = 0;
  let totalSpan = 0;
  while (cur.getTime() <= endDate.getTime() && totalSpan < 366) {
    const ym = `${cur.getUTCFullYear()}-${String(cur.getUTCMonth() + 1).padStart(2, '0')}`;
    if (ym === targetMonth) {
      overlapDays += 1;
    }
    totalSpan += 1;
    cur.setUTCDate(cur.getUTCDate() + 1);
  }

  if (overlapDays === 0) return 0;
  if (Number.isFinite(daysNum) && daysNum > 0 && daysNum < overlapDays && startMonth === endMonth) {
    return daysNum;
  }
  return overlapDays;
}

const ACTIVE_STATUS_SET = new Set<string>(ACTIVE_LEAVE_STATUSES);

export function computeEmployeeLeaveBalances({
  profile,
  leaveRequests = [],
  targetMonth,
  pendingEncashmentDays = 0,
  excludeLeaveId,
}: {
  profile?: LeaveProfileBalanceInput | null;
  leaveRequests?: LeaveBalanceRequestInput[];
  targetMonth?: string;
  pendingEncashmentDays?: number;
  excludeLeaveId?: string | null;
}): ComputedLeaveBalances {
  const month = targetMonth || getYyyyMmFromDateStr();

  let monthlyUsed = 0;
  let pendingCompOffLeaveDays = 0;

  for (const req of leaveRequests) {
    if (excludeLeaveId && req.id === excludeLeaveId) continue;
    const status = (req.status || '').trim();
    if (status && (isRejectedLeaveStatus(status) || !ACTIVE_STATUS_SET.has(status))) {
      continue;
    }

    if (isUnpaidLeaveType(req.leave_type)) {
      continue;
    }

    if (isCompOffLeaveType(req.leave_type)) {
      if (!isApprovedLeaveStatus(status)) {
        pendingCompOffLeaveDays += Math.max(0, Number(req.days_count) || 0);
      }
      continue;
    }

    monthlyUsed += computeMonthOverlapDays(req, month);
  }

  const cleanMonthlyUsed = Number(monthlyUsed.toFixed(1));
  const monthlyRemaining = Math.max(
    0,
    Number((MONTHLY_PAID_LEAVE_LIMIT - cleanMonthlyUsed).toFixed(1))
  );

  const annualAllocated = Number(
    profile?.allocated_leaves_per_year ?? ANNUAL_DEFAULT_LEAVE_QUOTA
  );
  const annualTaken = Number(profile?.leaves_taken ?? 0);
  const annualRemaining = Math.max(0, Number((annualAllocated - annualTaken).toFixed(1)));

  const compOffAllocated = Number(profile?.comp_off_allocated ?? 0);
  const compOffUsed = Number(profile?.comp_off_used ?? 0);
  const compOffEncashed = Number(profile?.comp_off_encashed ?? 0);
  const compOffRemaining = Math.max(
    0,
    Number((compOffAllocated - compOffUsed - compOffEncashed).toFixed(1))
  );

  const cleanPendingCompOff = Number(pendingCompOffLeaveDays.toFixed(1));
  const cleanPendingEncash = Math.max(0, Number((Number(pendingEncashmentDays) || 0).toFixed(1)));
  const compOffAvailableForNewRequest = Math.max(
    0,
    Number((compOffRemaining - cleanPendingCompOff - cleanPendingEncash).toFixed(1))
  );

  return {
    targetMonth: month,
    monthlyLimit: MONTHLY_PAID_LEAVE_LIMIT,
    monthlyUsed: cleanMonthlyUsed,
    monthlyRemaining,
    annualAllocated,
    annualTaken,
    annualRemaining,
    compOffAllocated: Number(compOffAllocated.toFixed(1)),
    compOffUsed: Number(compOffUsed.toFixed(1)),
    compOffEncashed: Number(compOffEncashed.toFixed(1)),
    compOffRemaining,
    pendingCompOffLeaveDays: cleanPendingCompOff,
    pendingEncashmentDays: cleanPendingEncash,
    compOffAvailableForNewRequest,
  };
}

/**
 * Validates whether a prospective leave request fits within Monthly (2/mo), Annual, or Comp-Off quotas.
 */
export function validateLeaveQuotaRequest({
  balances,
  leaveType,
  requestedDays,
}: {
  balances: ComputedLeaveBalances;
  leaveType: string;
  requestedDays: number;
}): { ok: boolean; bucket: 'comp_off' | 'standard' | 'unpaid'; error?: string } {
  const days = Number(requestedDays) || 0;
  if (days <= 0) {
    return { ok: false, bucket: 'standard', error: 'Leave duration must be greater than 0 days.' };
  }

  if (isUnpaidLeaveType(leaveType)) {
    return { ok: true, bucket: 'unpaid' };
  }

  if (isCompOffLeaveType(leaveType)) {
    if (days > balances.compOffAvailableForNewRequest) {
      return {
        ok: false,
        bucket: 'comp_off',
        error: `Insufficient Comp-Off (Earned Leave) balance: only ${balances.compOffAvailableForNewRequest} day(s) available (${balances.compOffRemaining} remaining, ${balances.pendingCompOffLeaveDays + balances.pendingEncashmentDays} pending).`,
      };
    }
    return { ok: true, bucket: 'comp_off' };
  }

  const monthLabel = formatMonthLabel(balances.targetMonth);
  if (days > balances.monthlyRemaining) {
    const compOffHint =
      balances.compOffAvailableForNewRequest >= days
        ? ` You have ${balances.compOffAvailableForNewRequest} day(s) Comp-Off (Earned Leave) available — select "Compensatory Off (Earned Leave)" or "Unpaid Leave" instead.`
        : ' Apply as "Unpaid Leave" or request HR/CEO Comp-Off credit if you worked qualifying extra hours.';
    return {
      ok: false,
      bucket: 'standard',
      error: `Monthly paid leave limit (2/month) exceeded for ${monthLabel}: ${balances.monthlyRemaining} day(s) remaining this month.${compOffHint}`,
    };
  }

  if (days > balances.annualRemaining) {
    return {
      ok: false,
      bucket: 'standard',
      error: `Annual quota exceeded: ${balances.annualRemaining} day(s) remaining in annual balance.`,
    };
  }

  return { ok: true, bucket: 'standard' };
}
