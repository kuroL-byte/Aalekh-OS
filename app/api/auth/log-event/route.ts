import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { readCloudJson, writeCloudJson } from '@/lib/cloudStorage';
import {
  getISTNow,
  formatISTTime,
  formatDisplayClockTime,
  normalizeDbAttendanceStatus,
  toIstIsoTimestamp,
  evaluateShiftClockIn,
  evaluateShiftClockOut,
  evaluateMiddayLogoutGap,
} from '@/lib/shiftGovernance';

const getSupabaseAdmin = () => {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-service-key',
    {
      auth: { autoRefreshToken: false, persistSession: false },
    }
  );
};

const ATTENDANCE_FILE = 'member_attendance.json';

// GET /api/auth/log-event?userId=...&date=... or ?mode=active
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get('userId');
    const date = searchParams.get('date');
    const mode = searchParams.get('mode');

    const supabaseAdmin = getSupabaseAdmin();

    // Mode: return all currently active sessions (Live Online Matrix)
    if (mode === 'active') {
      const ist = getISTNow();
      const todayStr = ist.dateStr;

      const { data: activeSessions, error: activeErr } = await supabaseAdmin
        .from('user_session_logs')
        .select('*')
        .eq('session_status', 'ACTIVE')
        .eq('work_date', todayStr)
        .order('login_at', { ascending: false });

      if (activeErr) {
        // Fallback: query from member_attendance.json
        const ledger = await readCloudJson<Record<string, any>>(ATTENDANCE_FILE, {});
        const activeList = Object.values(ledger).filter(
          (rec) => rec.work_date === todayStr && !rec.check_out && !rec.clock_out
        );
        return NextResponse.json({
          success: true,
          sessions: activeList.map((r) => ({
            user_id: r.user_id,
            login_at: r.updated_at || new Date().toISOString(),
            session_status: 'ACTIVE',
            work_date: todayStr,
          })),
        });
      }

      return NextResponse.json({
        success: true,
        sessions: activeSessions || [],
      });
    }

    // Single User Sessions Log Query
    if (userId) {
      let query = supabaseAdmin
        .from('user_session_logs')
        .select('*')
        .eq('user_id', userId);

      if (date) {
        query = query.eq('work_date', date);
      }

      const { data: sessions, error } = await query.order('login_at', { ascending: false }).limit(50);

      if (error) {
        // Fallback to user_login_history
        const { data: history } = await supabaseAdmin
          .from('user_login_history')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(50);

        return NextResponse.json({
          success: true,
          sessions: (history || []).map((h) => ({
            id: h.id,
            user_id: h.user_id,
            email: h.email,
            full_name: h.full_name,
            login_at: h.created_at,
            logout_at: h.event_type === 'LOGOUT' || h.event_type === 'TAB_CLOSED' ? h.created_at : null,
            session_status: h.event_type,
            work_date: h.created_at ? h.created_at.split('T')[0] : getISTNow().dateStr,
          })),
        });
      }

      return NextResponse.json({
        success: true,
        sessions: sessions || [],
      });
    }

    // Default: return recent session logs
    const { data: recentSessions } = await supabaseAdmin
      .from('user_session_logs')
      .select('*')
      .order('login_at', { ascending: false })
      .limit(100);

    return NextResponse.json({
      success: true,
      sessions: recentSessions || [],
    });
  } catch (err: unknown) {
    console.error('[API log-event GET] Server error:', err);
    return NextResponse.json(
      { success: false, error: (err as Error)?.message || 'Internal server error' },
      { status: 500 }
    );
  }
}

// POST /api/auth/log-event
export async function POST(req: NextRequest) {
  try {
    let body: any;
    try {
      body = await req.json();
    } catch {
      // In case navigator.sendBeacon sends text/plain
      const text = await req.text();
      body = JSON.parse(text);
    }

    const { user_id, email, full_name, event_type } = body;

    if (!user_id || !email || !event_type) {
      return NextResponse.json(
        { success: false, error: 'user_id, email, and event_type are required' },
        { status: 400 }
      );
    }

    const validEvents = ['LOGIN', 'LOGOUT', 'TAB_CLOSED'];
    if (!validEvents.includes(event_type)) {
      return NextResponse.json(
        { success: false, error: `event_type must be one of: ${validEvents.join(', ')}` },
        { status: 400 }
      );
    }

    const supabaseAdmin = getSupabaseAdmin();
    const ist = getISTNow();
    const todayStr = ist.dateStr;
    const nowIso = new Date().toISOString();
    const compositeKey = `${user_id}_${todayStr}`;

    // Read attendance store from cloud/local storage + Supabase DB + earliest session today
    const attendanceLedger = await readCloudJson<Record<string, any>>(ATTENDANCE_FILE, {});
    let existingRec = attendanceLedger[compositeKey];

    const [dbExistingRes, firstSessionRes, activeSessionsRes] = await Promise.all([
      supabaseAdmin
        .from('attendance_records')
        .select('*')
        .eq('user_id', user_id)
        .eq('work_date', todayStr)
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabaseAdmin
        .from('user_session_logs')
        .select('login_at')
        .eq('user_id', user_id)
        .eq('work_date', todayStr)
        .order('login_at', { ascending: true })
        .limit(1)
        .maybeSingle(),
      supabaseAdmin
        .from('user_session_logs')
        .select('id')
        .eq('user_id', user_id)
        .eq('work_date', todayStr)
        .eq('session_status', 'ACTIVE')
        .limit(1),
    ]);

    const dbExisting = dbExistingRes?.data as any;
    const dbRowId = dbExisting?.id ? String(dbExisting.id) : compositeKey;
    const dbCheckInDisplay = formatDisplayClockTime(dbExisting?.clock_in) || null;
    const dbCheckOutDisplay = formatDisplayClockTime(dbExisting?.clock_out) || null;
    const firstSessionIn = firstSessionRes?.data?.login_at
      ? formatISTTime(firstSessionRes.data.login_at, false)
      : null;
    const hasOtherActiveSession = (activeSessionsRes?.data || []).length > 0;

    if (!existingRec && dbExisting) {
      existingRec = {
        ...dbExisting,
        check_in: dbCheckInDisplay,
        clock_in: dbCheckInDisplay,
        check_out: dbCheckOutDisplay,
        clock_out: dbCheckOutDisplay,
        has_half_day_gap: String(dbExisting.status || '').toLowerCase() === 'half_day',
      };
    }

    const isManualHrOverride = Boolean(
      (existingRec?.updated_by &&
        existingRec.updated_by !== 'studio_os_auth' &&
        existingRec.updated_by !== 'system') ||
        (dbExisting?.updated_by &&
          dbExisting.updated_by !== 'studio_os_auth' &&
          dbExisting.updated_by !== 'system')
    );

    const resolveValidTime = (...candidates: Array<string | null | undefined>): string | null => {
      for (const c of candidates) {
        if (c && c.trim() && c.trim() !== '—' && c.trim() !== '-') {
          return c.trim();
        }
      }
      return null;
    };

    // =========================================================================
    // 1. HANDLE LOGIN (First System Login = Check-In across ALL devices)
    // =========================================================================
    if (event_type === 'LOGIN') {
      const clockInTime = ist.timeShortStr;
      const earliestKnownCheckIn = resolveValidTime(
        existingRec?.check_in,
        existingRec?.clock_in,
        dbCheckInDisplay,
        firstSessionIn
      );

      const shiftEvaluation = evaluateShiftClockIn(earliestKnownCheckIn || clockInTime);

      let recordStatus: string = shiftEvaluation.status;
      let isLate = shiftEvaluation.isLate;
      let systemRemarks = shiftEvaluation.badgeLabel;
      const preservedClockIn = earliestKnownCheckIn || clockInTime;
      let hasHalfDayGap = Boolean(
        existingRec?.has_half_day_gap ||
          String(existingRec?.status || '').toLowerCase() === 'half_day'
      );
      let maxLogoutGapMinutes = Number(existingRec?.max_logout_gap_minutes || 0);

      if (isManualHrOverride) {
        // Preserve HR / CEO manual timestamp edits even when user logs in on another device
        recordStatus = String(existingRec?.status || dbExisting?.status || recordStatus).toUpperCase();
        isLate = Boolean(existingRec?.is_late ?? dbExisting?.is_late ?? isLate);
        systemRemarks = existingRec?.system_remarks || dbExisting?.system_remarks || systemRemarks;
      } else if (existingRec || earliestKnownCheckIn) {
        isLate = existingRec?.is_late ?? isLate;

        // Evaluate mid-day logout gap only if user was actually offline (no active laptop/other session)
        if (!hasOtherActiveSession && existingRec?.last_logout_at) {
          const gapEval = evaluateMiddayLogoutGap(existingRec.last_logout_at, Date.now());
          maxLogoutGapMinutes = Math.max(maxLogoutGapMinutes, gapEval.gapMinutes);
          if (gapEval.isHalfDayGap) {
            hasHalfDayGap = true;
          }
          systemRemarks = gapEval.remarks;
        } else if (hasOtherActiveSession) {
          systemRemarks = `Multi-device login active - First check-in (${preservedClockIn}) preserved`;
        }

        recordStatus = hasHalfDayGap ? 'HALF_DAY' : isLate ? 'LATE' : 'PRESENT';
      }

      if (!isManualHrOverride) {
        const updatedRecord = {
          id: compositeKey,
          user_id,
          date: todayStr,
          work_date: todayStr,
          status: recordStatus.toLowerCase(),
          check_in: preservedClockIn,
          clock_in: preservedClockIn,
          clock_out: null, // Active session in progress
          check_out: null,
          is_late: isLate,
          has_half_day_gap: hasHalfDayGap,
          max_logout_gap_minutes: maxLogoutGapMinutes,
          system_remarks: systemRemarks,
          location: existingRec?.location || 'Studio',
          last_seen_at: nowIso,
          updated_at: nowIso,
          updated_by: 'studio_os_auth',
        };

        // 1. Update attendance JSON ledger
        attendanceLedger[compositeKey] = updatedRecord;
        await writeCloudJson(ATTENDANCE_FILE, attendanceLedger);

        // 2. Upsert into Supabase attendance_records table
        try {
          await supabaseAdmin.from('attendance_records').upsert(
            {
              id: dbRowId,
              user_id,
              work_date: todayStr,
              clock_in: toIstIsoTimestamp(todayStr, preservedClockIn) || nowIso,
              clock_out: null,
              status: normalizeDbAttendanceStatus(recordStatus),
              is_late: isLate,
              system_remarks: systemRemarks,
              last_seen_at: nowIso,
              updated_at: nowIso,
            },
            { onConflict: 'id' }
          );
        } catch (dbErr) {
          console.warn('[log-event API] DB attendance upsert notice:', dbErr);
        }
      }

      // 3. Always insert active row into public.user_session_logs for this device login
      try {
        await supabaseAdmin.from('user_session_logs').insert({
          user_id,
          email: String(email).trim().toLowerCase(),
          full_name: full_name ? String(full_name).trim() : null,
          login_at: nowIso,
          session_status: 'ACTIVE',
          work_date: todayStr,
        });
      } catch (dbErr) {
        console.warn('[log-event API] DB session log insert notice:', dbErr);
      }
    }

    // =========================================================================
    // 2. HANDLE LOGOUT / TAB_CLOSED (Last Logout = Check-Out)
    // =========================================================================
    if (event_type === 'LOGOUT' || event_type === 'TAB_CLOSED') {
      const clockOutTime = ist.timeShortStr;
      const hadMiddayHalfDayGap = Boolean(
        existingRec?.has_half_day_gap ||
          String(existingRec?.status || '').toLowerCase() === 'half_day'
      );
      const shiftOutEval = evaluateShiftClockOut(clockOutTime, hadMiddayHalfDayGap);

      const finalStatus = shiftOutEval.isHalfDay
        ? 'HALF_DAY'
        : existingRec?.is_late
        ? 'LATE'
        : 'PRESENT';
      const remarks = hadMiddayHalfDayGap
        ? `Last logout at ${clockOutTime} (${event_type}) - Marked Half Day due to > 3.5h gap between sessions`
        : `Last logout at ${clockOutTime} (${event_type}) - ${shiftOutEval.remarks}`;

      const preservedIn =
        resolveValidTime(
          existingRec?.check_in,
          existingRec?.clock_in,
          dbCheckInDisplay,
          firstSessionIn
        ) || clockOutTime;

      if (!isManualHrOverride) {
        const updatedRecord = {
          ...(existingRec || {
            id: compositeKey,
            user_id,
            date: todayStr,
            work_date: todayStr,
            check_in: preservedIn,
            clock_in: preservedIn,
          }),
          check_in: preservedIn,
          clock_in: preservedIn,
          check_out: clockOutTime,
          clock_out: clockOutTime,
          last_logout_at: nowIso,
          last_seen_at: nowIso,
          logout_reason: event_type,
          has_half_day_gap: hadMiddayHalfDayGap,
          status: finalStatus.toLowerCase(),
          system_remarks: remarks,
          updated_at: nowIso,
        };

        // 1. Update attendance JSON ledger
        attendanceLedger[compositeKey] = updatedRecord;
        await writeCloudJson(ATTENDANCE_FILE, attendanceLedger);

        // 2. Update Supabase attendance_records
        try {
          await supabaseAdmin.from('attendance_records').upsert(
            {
              id: dbRowId,
              user_id,
              work_date: todayStr,
              clock_in: toIstIsoTimestamp(todayStr, preservedIn) || nowIso,
              clock_out: toIstIsoTimestamp(todayStr, clockOutTime) || nowIso,
              is_late: Boolean(existingRec?.is_late),
              last_logout_at: nowIso,
              last_seen_at: nowIso,
              logout_reason: event_type,
              status: normalizeDbAttendanceStatus(finalStatus),
              system_remarks: remarks,
              updated_at: nowIso,
            },
            { onConflict: 'id' }
          );
        } catch (dbErr) {
          console.warn('[log-event API] DB attendance logout notice:', dbErr);
        }
      }

      // 3. Close active session in public.user_session_logs
      try {
        await supabaseAdmin
          .from('user_session_logs')
          .update({
            logout_at: nowIso,
            session_status: event_type,
          })
          .eq('user_id', user_id)
          .eq('session_status', 'ACTIVE');
      } catch (dbErr) {
        console.warn('[log-event API] DB session log close notice:', dbErr);
      }
    }

    // =========================================================================
    // 3. RECORD AUDIT IN public.user_login_history
    // =========================================================================
    try {
      await supabaseAdmin.from('user_login_history').insert({
        user_id,
        email: String(email).trim().toLowerCase(),
        full_name: full_name ? String(full_name).trim() : null,
        event_type,
        created_at: nowIso,
      });
    } catch (auditErr) {
      console.warn('[log-event API] Audit insert notice:', auditErr);
    }

    return NextResponse.json({
      success: true,
      event_type,
      work_date: todayStr,
      time: ist.timeStr,
      compositeKey,
    });
  } catch (err: unknown) {
    console.error('[API log-event] Server exception:', err);
    return NextResponse.json(
      { success: false, error: (err as Error)?.message || 'Internal server error' },
      { status: 500 }
    );
  }
}
