/**
 * Shift Governance & IST Timekeeper for Archemist Studio OS v2
 * 
 * Shift Schedule:
 * - Official Shift Start: 09:30:00 AM IST (570 minutes)
 * - Official Shift End:   06:30:00 PM IST (1110 minutes)
 * - Workday Span:         9 hours (540 minutes)
 * - Late Threshold:       Arrival after 09:30:00 AM IST
 * - Half-Day Departure:   Departure between 02:00:00 PM (840m) and 06:30:00 PM (1110m)
 * - Re-Login Window:      60 minutes buffer after logout/tab-close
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
  RELOGIN_GRACE_MINUTES: 60, // 1 hour buffer
  TIMEZONE: 'Asia/Kolkata',
};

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
    // Parse time string e.g. "09:30 AM" or "09:24:15 AM"
    const regex = /(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)/i;
    const match = clockInTimeString.match(regex);
    if (!match) {
      return { isLate: false, minutesLate: 0, status: 'PRESENT', badgeLabel: 'On Time' };
    }

    let h = parseInt(match[1], 10);
    const m = parseInt(match[2], 10);
    const s = match[3] ? parseInt(match[3], 10) : 0;
    const period = match[4].toUpperCase();

    if (period === 'PM' && h < 12) h += 12;
    if (period === 'AM' && h === 12) h = 0;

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
 * Evaluates a clock-out / logout timestamp against the shift end (06:30 PM)
 * and the Half-Day window (02:00 PM - 06:30 PM).
 */
export function evaluateShiftClockOut(
  clockOutTimeString: string,
  reloggedInWithinOneHour: boolean = false
): {
  isHalfDay: boolean;
  isEarlyDeparture: boolean;
  status: 'PRESENT' | 'HALF_DAY';
  remarks: string;
} {
  try {
    const regex = /(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)/i;
    const match = clockOutTimeString.match(regex);
    if (!match) {
      return { isHalfDay: false, isEarlyDeparture: false, status: 'PRESENT', remarks: 'Normal departure' };
    }

    let h = parseInt(match[1], 10);
    const m = parseInt(match[2], 10);
    const period = match[4].toUpperCase();

    if (period === 'PM' && h < 12) h += 12;
    if (period === 'AM' && h === 12) h = 0;

    const totalMins = h * 60 + m;

    // If logout is between 2:00 PM and 6:30 PM and user did NOT return within 1 hour:
    if (
      totalMins >= SHIFT_CONFIG.HALF_DAY_START_MINUTES &&
      totalMins < SHIFT_CONFIG.HALF_DAY_END_MINUTES &&
      !reloggedInWithinOneHour
    ) {
      return {
        isHalfDay: true,
        isEarlyDeparture: true,
        status: 'HALF_DAY',
        remarks: `Logged out between 02:00 PM and 06:30 PM without re-login within 1 hour - Converted to Half Day (H)`,
      };
    }

    // Departure before 2:00 PM
    if (totalMins < SHIFT_CONFIG.HALF_DAY_START_MINUTES && !reloggedInWithinOneHour) {
      return {
        isHalfDay: true,
        isEarlyDeparture: true,
        status: 'HALF_DAY',
        remarks: `Departed before 02:00 PM - Converted to Half Day (H)`,
      };
    }

    return {
      isHalfDay: false,
      isEarlyDeparture: totalMins < SHIFT_CONFIG.END_MINUTES,
      status: 'PRESENT',
      remarks: totalMins < SHIFT_CONFIG.END_MINUTES
        ? `Early exit before 06:30 PM`
        : `Completed full shift (${clockOutTimeString})`,
    };
  } catch {
    return { isHalfDay: false, isEarlyDeparture: false, status: 'PRESENT', remarks: 'Normal departure' };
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
