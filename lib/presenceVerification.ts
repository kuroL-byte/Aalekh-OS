import { SupabaseClient } from '@supabase/supabase-js';
import { readCloudJson } from './cloudStorage';
import {
  ABSENT_OR_LEAVE_ATTENDANCE_STATUSES,
  ACTIVE_LEAVE_STATUSES,
  PRESENT_ATTENDANCE_STATUSES,
  buildDelegationErrorMessage,
  getStudioTodayDateStr,
} from './leaveWorkflow';

export interface PresenceVerificationParams {
  supabaseAdmin: SupabaseClient;
  delegatedPersonId: string;
  startDate: string;
  endDate: string;
  colleagueName?: string;
}

export interface PresenceVerificationResult {
  valid: boolean;
  delegation_verified: boolean;
  isPresentToday?: boolean;
  colleagueName: string;
  reasonCode?:
    | 'missing_delegate'
    | 'inactive_user'
    | 'absent_today'
    | 'not_clocked_in_today'
    | 'absent_on_selected_dates'
    | 'scheduled_leave_overlap';
  error?: string;
  todayRecord?: {
    work_date: string;
    status: string;
    clock_in: string | null;
    clock_out: string | null;
  } | null;
  conflictingLeavesCount?: number;
}

/**
 * Verifies that a colleague designated to cover duties while an employee is on leave:
 * 1. Is an active studio employee profile.
 * 2. Has no overlapping pending or approved leave requests during [startDate..endDate].
 * 3. Has no Absent records in public.attendance_records during [startDate..endDate].
 * 4. For same-day leaves: is actively clocked in or signed into OS v2 today.
 * 5. For future leaves: is confirmed available on the future schedule.
 */
export async function verifyDelegatePresence({
  supabaseAdmin,
  delegatedPersonId,
  startDate,
  endDate,
  colleagueName,
}: PresenceVerificationParams): Promise<PresenceVerificationResult> {
  if (!delegatedPersonId) {
    return {
      valid: false,
      delegation_verified: false,
      colleagueName: colleagueName || 'Selected colleague',
      reasonCode: 'missing_delegate',
      error: 'Please select a colleague for work delegation.',
    };
  }

  // 1. Resolve colleague profile
  const { data: profile } = await supabaseAdmin
    .from('user_profiles')
    .select('id, full_name, is_active')
    .eq('id', delegatedPersonId)
    .maybeSingle();

  const resolvedName =
    colleagueName?.trim() || profile?.full_name?.trim() || 'Selected colleague';

  if (profile && profile.is_active === false) {
    return {
      valid: false,
      delegation_verified: false,
      colleagueName: resolvedName,
      reasonCode: 'inactive_user',
      error: `Delegation Error: ${resolvedName} is marked inactive in the studio roster.`,
    };
  }

  const todayStr = getStudioTodayDateStr();
  const effectiveEnd = endDate || startDate;

  // 2. Check overlapping active/pending/approved leave requests for delegated colleague
  if (startDate && effectiveEnd) {
    const { data: overlapLeaves } = await supabaseAdmin
      .from('leave_requests')
      .select('id, status, start_date, end_date')
      .eq('user_id', delegatedPersonId)
      .in('status', [...ACTIVE_LEAVE_STATUSES])
      .lte('start_date', effectiveEnd)
      .gte('end_date', startDate);

    if ((overlapLeaves || []).length > 0) {
      return {
        valid: false,
        delegation_verified: false,
        colleagueName: resolvedName,
        reasonCode: 'scheduled_leave_overlap',
        error: buildDelegationErrorMessage(resolvedName),
        conflictingLeavesCount: overlapLeaves?.length || 0,
      };
    }
  }

  // 3. Check attendance_records across the requested leave dates [startDate..effectiveEnd]
  if (startDate && effectiveEnd) {
    const { data: rangeRows } = await supabaseAdmin
      .from('attendance_records')
      .select('work_date, status')
      .eq('user_id', delegatedPersonId)
      .gte('work_date', startDate)
      .lte('work_date', effectiveEnd);

    const hasAbsentOnDates = (rangeRows || []).some((row) =>
      ABSENT_OR_LEAVE_ATTENDANCE_STATUSES.has((row.status || '').toLowerCase().trim())
    );

    if (hasAbsentOnDates) {
      return {
        valid: false,
        delegation_verified: false,
        colleagueName: resolvedName,
        reasonCode: 'absent_on_selected_dates',
        error: buildDelegationErrorMessage(resolvedName),
      };
    }
  }

  // 4. Live Login & Today Presence Check across attendance_records, user_session_logs, ledger JSON & login history
  const includesToday = startDate <= todayStr && effectiveEnd >= todayStr;
  let presentTodayRow: {
    work_date: string;
    status: string;
    clock_in: string | null;
    clock_out: string | null;
  } | null = null;

  const todayIstStartIso = new Date(`${todayStr}T00:00:00+05:30`).toISOString();

  const [todayAttRes, sessionLogsRes, loginHistoryRes, attendanceLedger] = await Promise.all([
    supabaseAdmin
      .from('attendance_records')
      .select('work_date, status, clock_in, clock_out')
      .eq('user_id', delegatedPersonId)
      .eq('work_date', todayStr),
    supabaseAdmin
      .from('user_session_logs')
      .select('id, session_status, login_at, logout_at')
      .eq('user_id', delegatedPersonId)
      .eq('work_date', todayStr)
      .order('login_at', { ascending: false }),
    supabaseAdmin
      .from('user_login_history')
      .select('id, created_at')
      .eq('user_id', delegatedPersonId)
      .gte('created_at', todayIstStartIso)
      .limit(1),
    readCloudJson<Record<string, any>>('member_attendance.json', {}),
  ]);

  const todayRecords = todayAttRes.data || [];
  const ledgerKey = `${delegatedPersonId}_${todayStr}`;
  const ledgerRec = attendanceLedger?.[ledgerKey];
  const ledgerStatus = String(ledgerRec?.status || '').toLowerCase().trim();

  const hasExplicitAbsentToday =
    todayRecords.some((row) =>
      ABSENT_OR_LEAVE_ATTENDANCE_STATUSES.has((row.status || '').toLowerCase().trim())
    ) || ABSENT_OR_LEAVE_ATTENDANCE_STATUSES.has(ledgerStatus);

  presentTodayRow =
    todayRecords.find((row) => {
      const code = (row.status || '').toLowerCase().trim();
      if (ABSENT_OR_LEAVE_ATTENDANCE_STATUSES.has(code)) return false;
      const hasClockOut = Boolean(row.clock_out && row.clock_out !== '—');
      return (PRESENT_ATTENDANCE_STATUSES.has(code) || Boolean(row.clock_in)) && !hasClockOut;
    }) || null;

  const sessionRows = sessionLogsRes.data || [];
  const hasActiveSessionToday = sessionRows.some((s) => {
    const st = String(s.session_status || '').toUpperCase();
    return st === 'ACTIVE' || st === 'ONLINE';
  });

  const ledgerClockIn = ledgerRec?.clock_in || ledgerRec?.check_in;
  const ledgerClockOut = ledgerRec?.clock_out || ledgerRec?.check_out;
  const ledgerHasClockOut = Boolean(ledgerClockOut && ledgerClockOut !== '—');
  const ledgerIsPresent = Boolean(
    ledgerRec &&
      !ABSENT_OR_LEAVE_ATTENDANCE_STATUSES.has(ledgerStatus) &&
      (PRESENT_ATTENDANCE_STATUSES.has(ledgerStatus) ||
        Boolean(ledgerClockIn && ledgerClockIn !== '—')) &&
      !ledgerHasClockOut
  );

  const anyDbClockOut = todayRecords.some((row) => Boolean(row.clock_out && row.clock_out !== '—'));
  const latestSessionStatus = String(sessionRows[0]?.session_status || '').toUpperCase();
  const latestSessionClosed =
    sessionRows.length > 0 &&
    latestSessionStatus !== 'ACTIVE' &&
    latestSessionStatus !== 'ONLINE';
  const hasLoginHistoryToday = (loginHistoryRes.data || []).length > 0;

  const isPresentToday =
    !hasExplicitAbsentToday &&
    (hasActiveSessionToday ||
      Boolean(presentTodayRow) ||
      ledgerIsPresent ||
      (hasLoginHistoryToday && !anyDbClockOut && !ledgerHasClockOut && !latestSessionClosed));

  if (includesToday) {
    if (hasExplicitAbsentToday) {
      return {
        valid: false,
        delegation_verified: false,
        isPresentToday: false,
        colleagueName: resolvedName,
        reasonCode: 'absent_today',
        error: `Can't delegate to ${resolvedName} as they are not present (marked absent or on leave today).`,
        todayRecord: todayRecords[0] || null,
      };
    }

    if (!isPresentToday) {
      return {
        valid: false,
        delegation_verified: false,
        isPresentToday: false,
        colleagueName: resolvedName,
        reasonCode: 'not_clocked_in_today',
        error: `Can't delegate to ${resolvedName} as they are not present (not logged in today).`,
        todayRecord: todayRecords[0] || null,
      };
    }
  }

  return {
    valid: true,
    delegation_verified: true,
    isPresentToday,
    colleagueName: resolvedName,
    todayRecord: presentTodayRow,
    conflictingLeavesCount: 0,
  };
}
