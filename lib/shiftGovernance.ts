/**
 * Shift Governance & IST Timekeeper for Archemist Studio OS v2
 * 
 * Shift Schedule:
 * - Official Shift Start: 09:30:00 AM IST (570 minutes)
 * - Official Shift End:   06:30:00 PM IST (1110 minutes)
 * - Workday Span:         9 hours (540 minutes)
 * - Late Threshold:       Arrival after 09:30:00 AM IST
 * - First Login:          Always sets the workday Check-In timestamp
 * - Last Logout:          Always updates the workday Check-Out timestamp
 * - Mid-Day Half-Day Rule: Only if a user logs out in between sessions for MORE than 3.5 hours (> 210 mins)
 */

export const SHIFT_CONFIG = {
  START_HOUR: 9,
  START_MINUTE: 30,
  START_SECOND: 0,
  START_MINUTES: 9 * 60 + 30, // 570 minutes
  END_HOUR: 18,
  END_MINUTE: 30,
  END_SECOND: 0,
  END_MINUTES: 18 * 60 + 30, // 1110 minutes
  TOTAL_SHIFT_MINUTES: 540, // 9 hours
  HALF_DAY_START_MINUTES: 14 * 60, // 2:00 PM = 840 mins
  HALF_DAY_END_MINUTES: 18 * 60 + 30, // 6:30 PM = 1110 mins
  MAX_MIDDAY_LOGOUT_MINUTES: 210, // 3.5 hours = 210 minutes
  RELOGIN_GRACE_MINUTES: 210, // 3.5 hours buffer between logout and re-login
  TIMEZONE: 'Asia/Kolkata',
};

/**
 * Returns valid zero-padded YYYY-MM-DD start and end dates for a `YYYY-MM` month string
 * using the actual last day of that month (e.g. Nov -> 30, Feb -> 28/29).
 */
export function getMonthDateBounds(monthStr: string): { start: string; end: string } | null {
  const match = String(monthStr || '').trim().match(/^(\d{4})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  if (!Number.isFinite(year) || monthIndex < 0 || monthIndex > 11) return null;
  const lastDay = new Date(year, monthIndex + 1, 0).getDate();
  const ym = `${match[1]}-${match[2]}`;
  return {
    start: `${ym}-01`,
    end: `${ym}-${String(lastDay).padStart(2, '0')}`,
  };
}

/**
 * Converts a display clock string (`"06:30 PM"`, `"09:46 AM"`, `"18:30"`) or ISO timestamp
 * combined with `workDate` (`YYYY-MM-DD`) into a valid ISO-8601 UTC string for Postgres `TIMESTAMPTZ`.
 */
export function toIstIsoTimestamp(
  workDate: string,
  timeOrIso?: string | null
): string | null {
  if (!timeOrIso) return null;
  const raw = String(timeOrIso).trim();
  if (!raw || raw === '—' || raw === '-' || raw === 'Pending') return null;

  if (/^\d{4}-\d{2}-\d{2}T/.test(raw)) {
    const parsed = new Date(raw);
    return isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }

  const m = raw.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  if (!m) return null;

  let hours = parseInt(m[1], 10);
  const minutes = parseInt(m[2], 10);
  const seconds = parseInt(m[3] || '0', 10);
  const period = m[4]?.toUpperCase();

  if (period === 'PM' && hours < 12) hours += 12;
  if (period === 'AM' && hours === 12) hours = 0;

  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59 || seconds < 0 || seconds > 59) {
    return null;
  }

  const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(workDate) ? workDate : getISTNow().dateStr;
  const pad = (n: number) => String(n).padStart(2, '0');
  const istIso = `${cleanDate}T${pad(hours)}:${pad(minutes)}:${pad(seconds)}+05:30`;
  const parsed = new Date(istIso);
  return isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

/**
 * Formats stored DB `clock_in` / `clock_out` (ISO timestamptz or legacy `"09:30 AM"`) into clean IST short display.
 */
export function formatDisplayClockTime(val?: string | null): string | undefined {
  if (!val) return undefined;
  const trimmed = String(val).trim();
  if (!trimmed || trimmed === '—' || trimmed === '-') return undefined;
  if (/^\d{4}-\d{2}-\d{2}T/.test(trimmed)) {
    return formatISTTime(trimmed, false);
  }
  return trimmed;
}

/**
 * Normalizes UI/API attendance status strings to the canonical uppercase short codes
 * accepted by Postgres `attendance_records_status_check` ('P', 'A', 'H', 'OT', 'OFF', 'CL', 'SL').
 */
export function normalizeDbAttendanceStatus(
  status?: string | null
): 'P' | 'A' | 'H' | 'OT' | 'OFF' | 'CL' | 'SL' {
  const s = String(status || 'P').trim().toUpperCase();
  if (s === 'OT' || s === 'OVERTIME') return 'OT';
  if (s === 'H' || s === 'HD' || s === 'HALF_DAY' || s === 'HALF DAY') return 'H';
  if (s === 'A' || s === 'ABSENT') return 'A';
  if (s === 'CL' || s === 'LEAVE' || s === 'ON_LEAVE') return 'CL';
  if (s === 'SL' || s === 'SICK_LEAVE') return 'SL';
  if (s === 'OFF' || s === 'HOLIDAY') return 'OFF';
  return 'P';
}

/**
 * Maps Postgres `attendance_records.status` codes ('P', 'OT', 'H', 'A', 'OFF', 'CL', 'SL')
 * to the lowercase UI status union used across HR calendars and dossiers.
 */
export function mapDbStatusToUiStatus(
  dbStatus?: string | null,
  systemRemarks?: string | null
): 'present' | 'site' | 'wfh' | 'half_day' | 'leave' | 'absent' | 'holiday' | 'ot' | 'late' {
  const s = String(dbStatus || 'P').trim().toUpperCase();
  const remarks = String(systemRemarks || '').toLowerCase();
  if (s === 'OT' || s === 'OVERTIME') return 'ot';
  if (s === 'H' || s === 'HD' || s === 'HALF_DAY' || s === 'HALF DAY') return 'half_day';
  if (s === 'A' || s === 'ABSENT') return 'absent';
  if (s === 'CL' || s === 'SL' || s === 'LEAVE' || s === 'ON_LEAVE') return 'leave';
  if (s === 'OFF' || s === 'HOLIDAY') return 'holiday';
  if (s === 'LATE') return 'late';
  if (s === 'S' || s === 'SITE' || remarks.includes('on-site')) return 'site';
  if (s === 'W' || s === 'WFH' || remarks.includes('work from home')) return 'wfh';
  return 'present';
}

/**
 * Returns true only for genuine confirmed/logged overtime remarks (excluding unconfirmed timeout notices).
 */
export function isOvertimeConfirmedRemark(text?: string | null): boolean {
  if (!text) return false;
  const lower = String(text).toLowerCase();
  if (
    lower.includes('unconfirmed') ||
    lower.includes('auto-logout') ||
    lower.includes('timed out')
  ) {
    return false;
  }
  return (
    lower.includes('overtime presence verified') ||
    lower.includes('overtime confirmed') ||
    lower.includes('extended overtime confirmed') ||
    lower.includes('post-06:30 pm overtime') ||
    lower.includes('post-06:30 pm)')
  );
}

/**
 * Returns the current date and time components in Asia/Kolkata (IST).
 */
export function getISTNow(): {
  dateObj: Date;
  dateStr: string; // YYYY-MM-DD
  timeStr: string; // hh:mm:ss A
  timeShortStr: string; // hh:mm A
  hours: number;
  minutes: number;
  seconds: number;
  totalMinutes: number;
} {
  const now = new Date();
  const istFormatter = new Intl.DateTimeFormat('en-IN', {
    timeZone: SHIFT_CONFIG.TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

  const parts = istFormatter.formatToParts(now);
  const partMap: Record<string, string> = {};
  parts.forEach((p) => {
    partMap[p.type] = p.value;
  });

  const year = partMap.year;
  const month = partMap.month;
  const day = partMap.day;
  const hour12 = parseInt(partMap.hour, 10);
  const minute = parseInt(partMap.minute, 10);
  const second = parseInt(partMap.second || '0', 10);
  const dayPeriod = partMap.dayPeriod?.toUpperCase() || (now.getHours() >= 12 ? 'PM' : 'AM');

  let hour24 = hour12;
  if (dayPeriod === 'PM' && hour12 < 12) hour24 += 12;
  if (dayPeriod === 'AM' && hour12 === 12) hour24 = 0;

  const dateStr = `${year}-${month}-${day}`;
  const pad = (n: number) => String(n).padStart(2, '0');
  const timeStr = `${pad(hour12)}:${pad(minute)}:${pad(second)} ${dayPeriod}`;
  const timeShortStr = `${pad(hour12)}:${pad(minute)} ${dayPeriod}`;
  const totalMinutes = hour24 * 60 + minute;

  return {
    dateObj: now,
    dateStr,
    timeStr,
    timeShortStr,
    hours: hour24,
    minutes: minute,
    seconds: second,
    totalMinutes,
  };
}

/**
 * Formats any ISO string or Date into IST time.
 */
export function formatISTTime(dateInput?: string | Date | null, includeSeconds: boolean = true): string {
  if (!dateInput) return '—';
  try {
    const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
    if (isNaN(d.getTime())) {
      // Extract only the time portion even if passed a formatted date+time string
      if (typeof dateInput === 'string') {
        const timeMatch = dateInput.match(/(\d{1,2}:\d{2}(?::\d{2})?\s*(?:AM|PM)?)/i);
        if (timeMatch) {
          const rawTime = timeMatch[1].trim();
          if (!includeSeconds) {
            return rawTime.replace(/(:\d{2}):\d{2}(\s*(?:AM|PM)?)/i, '$1$2').toUpperCase();
          }
          return rawTime.toUpperCase();
        }
      }
      return '—';
    }
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: SHIFT_CONFIG.TIMEZONE,
      hour: '2-digit',
      minute: '2-digit',
      second: includeSeconds ? '2-digit' : undefined,
      hour12: true,
    })
      .format(d)
      .toUpperCase();
  } catch {
    return String(dateInput);
  }
}

/**
 * Evaluates whether a punch-in is late against the 09:30:00 AM IST cutoff.
 */
export function evaluateShiftClockIn(clockInTimeString: string): {
  isLate: boolean;
  minutesLate: number;
  status: 'PRESENT' | 'LATE';
  badgeLabel: string;
} {
  try {
    // Parse 12-hour ("09:30 AM") or 24-hour ("09:30" / "14:15") time string
    const regex12 = /(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)/i;
    const match12 = clockInTimeString.match(regex12);
    let h: number;
    let m: number;
    let s: number;

    if (match12) {
      h = parseInt(match12[1], 10);
      m = parseInt(match12[2], 10);
      s = match12[3] ? parseInt(match12[3], 10) : 0;
      const period = match12[4].toUpperCase();
      if (period === 'PM' && h < 12) h += 12;
      if (period === 'AM' && h === 12) h = 0;
    } else {
      const regex24 = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/;
      const match24 = clockInTimeString.trim().match(regex24);
      if (!match24) {
        return { isLate: false, minutesLate: 0, status: 'PRESENT', badgeLabel: 'On Time' };
      }
      h = parseInt(match24[1], 10);
      m = parseInt(match24[2], 10);
      s = match24[3] ? parseInt(match24[3], 10) : 0;
    }

    const punchMinutes = h * 60 + m + s / 60;
    const shiftStartMinutes = SHIFT_CONFIG.START_MINUTES; // 565 mins (09:30:00)

    if (punchMinutes > shiftStartMinutes) {
      const minutesLate = Math.round(punchMinutes - shiftStartMinutes);
      return {
        isLate: true,
        minutesLate,
        status: 'LATE',
        badgeLabel: `Late (+${minutesLate}m after 09:30 AM)`,
      };
    }

    return {
      isLate: false,
      minutesLate: 0,
      status: 'PRESENT',
      badgeLabel: 'On Time (before 09:30 AM)',
    };
  } catch {
    return { isLate: false, minutesLate: 0, status: 'PRESENT', badgeLabel: 'Present' };
  }
}

/**
 * Evaluates whether an offline logout-to-relogin gap in between sessions exceeds 3.5 hours (210 minutes).
 */
export function evaluateMiddayLogoutGap(
  logoutTimestampMs: number | string,
  reloginTimestampMs: number | string = Date.now()
): {
  gapMinutes: number;
  isHalfDayGap: boolean;
  remarks: string;
} {
  const outMs =
    typeof logoutTimestampMs === 'number'
      ? logoutTimestampMs
      : new Date(logoutTimestampMs).getTime();
  const inMs =
    typeof reloginTimestampMs === 'number'
      ? reloginTimestampMs
      : new Date(reloginTimestampMs).getTime();

  if (!Number.isFinite(outMs) || !Number.isFinite(inMs) || inMs <= outMs) {
    return { gapMinutes: 0, isHalfDayGap: false, remarks: 'Session resumed' };
  }

  const gapMinutes = Math.round((inMs - outMs) / (1000 * 60));
  const isHalfDayGap = gapMinutes > SHIFT_CONFIG.MAX_MIDDAY_LOGOUT_MINUTES;
  const hrs = Math.floor(gapMinutes / 60);
  const mins = gapMinutes % 60;
  const durationLabel = hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;

  return {
    gapMinutes,
    isHalfDayGap,
    remarks: isHalfDayGap
      ? `Logged out for ${durationLabel} (> 3.5h) between sessions - Converted to Half Day (HD)`
      : `Re-logged in after ${durationLabel} (<= 3.5h) - First check-in preserved`,
  };
}

/**
 * Evaluates a clock-out / last-logout timestamp.
 * Half-Day is triggered ONLY if the employee had a mid-day logout gap exceeding 3.5 hours (> 210 mins).
 */
export function evaluateShiftClockOut(
  clockOutTimeString: string,
  hasExceededMiddayGap: boolean = false
): {
  isHalfDay: boolean;
  isEarlyDeparture: boolean;
  status: 'PRESENT' | 'HALF_DAY';
  remarks: string;
} {
  try {
    if (hasExceededMiddayGap) {
      return {
        isHalfDay: true,
        isEarlyDeparture: true,
        status: 'HALF_DAY',
        remarks: `Logged out for more than 3.5 hours between sessions - Converted to Half Day (HD)`,
      };
    }

    const regex = /(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)/i;
    const match = clockOutTimeString.match(regex);
    if (!match) {
      return { isHalfDay: false, isEarlyDeparture: false, status: 'PRESENT', remarks: 'Last logout recorded' };
    }

    let h = parseInt(match[1], 10);
    const m = parseInt(match[2], 10);
    const period = match[4].toUpperCase();

    if (period === 'PM' && h < 12) h += 12;
    if (period === 'AM' && h === 12) h = 0;

    const totalMins = h * 60 + m;

    return {
      isHalfDay: false,
      isEarlyDeparture: totalMins < SHIFT_CONFIG.END_MINUTES,
      status: 'PRESENT',
      remarks: `Last logout stamped at ${clockOutTimeString}`,
    };
  } catch {
    return { isHalfDay: false, isEarlyDeparture: false, status: 'PRESENT', remarks: 'Last logout recorded' };
  }
}

/**
 * Calculates work progress percentage and active duration against the 9h 0m workday.
 */
export function calculateShiftProgress(clockInStr?: string | null, clockOutStr?: string | null): {
  activeMinutes: number;
  durationFormatted: string;
  progressPercent: number;
  isCompleted: boolean;
} {
  if (!clockInStr) {
    return { activeMinutes: 0, durationFormatted: '0h 0m', progressPercent: 0, isCompleted: false };
  }

  try {
    const parseMins = (tStr: string): number => {
      const match = tStr.match(/(\d{1,2}):(\d{2})/);
      if (!match) return 0;
      let h = parseInt(match[1], 10);
      const m = parseInt(match[2], 10);
      if (tStr.toUpperCase().includes('PM') && h < 12) h += 12;
      if (tStr.toUpperCase().includes('AM') && h === 12) h = 0;
      return h * 60 + m;
    };

    const inMins = parseMins(clockInStr);
    const endMins = clockOutStr ? parseMins(clockOutStr) : getISTNow().totalMinutes;
    const diff = Math.max(0, endMins - inMins);

    const hrs = Math.floor(diff / 60);
    const mins = diff % 60;
    const progressPercent = Math.min(100, Math.round((diff / SHIFT_CONFIG.TOTAL_SHIFT_MINUTES) * 100));

    return {
      activeMinutes: diff,
      durationFormatted: `${hrs}h ${mins}m`,
      progressPercent,
      isCompleted: Boolean(clockOutStr),
    };
  } catch {
    return { activeMinutes: 0, durationFormatted: '0h 0m', progressPercent: 0, isCompleted: false };
  }
}
