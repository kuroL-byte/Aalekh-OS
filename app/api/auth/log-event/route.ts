import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { readCloudJson, writeCloudJson } from '@/lib/cloudStorage';
import { getAuthenticatedActor } from '@/lib/serverSessionAuth';
import {
  SHIFT_CONFIG,
  getISTNow,
  formatISTTime,
  formatDisplayClockTime,
  isOvertimeConfirmedRemark,
  normalizeDbAttendanceStatus,
  toIstIsoTimestamp,
  evaluateShiftClockIn,
  evaluateShiftClockOut,
  evaluateMiddayLogoutGap,
  calculateShiftProgress,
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
const SESSION_STALE_MS = 10 * 60 * 1000; // 10 minutes

interface AttendanceLedgerEntry {
  id: string;
  user_id: string;
  date: string;
  work_date?: string;
  status?: string;
  check_in?: string | null;
  clock_in?: string | null;
  check_out?: string | null;
  clock_out?: string | null;
  is_late?: boolean;
  has_half_day_gap?: boolean;
  max_logout_gap_minutes?: number | null;
  system_remarks?: string | null;
  notes?: string | null;
  location?: string | null;
  logout_reason?: string | null;
  last_logout_at?: string | null;
  last_seen_at?: string | null;
  updated_at?: string | null;
  updated_by?: string | null;
}

interface ActiveSessionSummary {
  id?: string;
  user_id: string;
  email?: string;
  full_name?: string;
  login_at?: string;
  logout_at?: string | null;
  last_heartbeat_at?: string | null;
  tab_id?: string | null;
  session_status?: string;
  work_date?: string;
}

interface DbSessionRow extends ActiveSessionSummary {
  id?: string;
}

interface DbAttendanceRow {
  id?: string;
  user_id?: string;
  work_date?: string;
  status?: string;
  clock_in?: string | null;
  clock_out?: string | null;
  is_late?: boolean;
  system_remarks?: string | null;
  notes?: string | null;
  location?: string | null;
  logout_reason?: string | null;
  last_seen_at?: string | null;
  updated_at?: string | null;
  updated_by?: string | null;
}

interface LoginHistoryRow {
  id?: string;
  user_id?: string;
  email?: string;
  full_name?: string;
  event_type?: string;
  created_at?: string;
}

interface LogEventRequestBody {
  user_id?: string;
  email?: string;
  full_name?: string;
  event_type?: string;
  is_stale_cleanup?: boolean;
  tab_id?: string | null;
}

async function insertActiveSessionSafe(
  supabaseAdmin: SupabaseClient,
  params: { user_id: string; todayStr: string; nowIso: string; tab_id?: string | null }
) {
  const fullPayload = {
    user_id: params.user_id,
    login_at: params.nowIso,
    session_status: 'ONLINE',
    work_date: params.todayStr,
    ...(params.tab_id ? { tab_id: params.tab_id } : {}),
    last_heartbeat_at: params.nowIso,
  };
  const { error } = await supabaseAdmin.from('user_session_logs').insert(fullPayload);
  if (!error) return;

  // Fallback if tab_id / last_heartbeat_at columns are not migrated yet
  const { error: fallbackErr } = await supabaseAdmin.from('user_session_logs').insert({
    user_id: params.user_id,
    login_at: params.nowIso,
    session_status: 'ONLINE',
    work_date: params.todayStr,
  });
  if (fallbackErr) {
    console.warn('[log-event API] DB session log insert notice:', fallbackErr.message);
  }
}

async function touchHeartbeatSafe(
  supabaseAdmin: SupabaseClient,
  params: { user_id: string; todayStr: string; nowIso: string; tab_id?: string | null }
) {
  let updatedCount = 0;
  try {
    let q = supabaseAdmin
      .from('user_session_logs')
      .update({ last_heartbeat_at: params.nowIso, session_status: 'ONLINE' })
      .eq('user_id', params.user_id)
      .eq('work_date', params.todayStr)
      .in('session_status', ['ONLINE', 'ACTIVE']);
    if (params.tab_id) {
      q = q.eq('tab_id', params.tab_id);
    }
    const { data, error } = await q.select('id');
    if (!error && Array.isArray(data)) {
      updatedCount = data.length;
    } else if (error) {
      // Schema without last_heartbeat_at or tab_id: check if any ONLINE session exists today
      const { data: existing } = await supabaseAdmin
        .from('user_session_logs')
        .select('id')
        .eq('user_id', params.user_id)
        .eq('work_date', params.todayStr)
        .in('session_status', ['ONLINE', 'ACTIVE'])
        .limit(1);
      updatedCount = (existing || []).length;
    }
  } catch {
    updatedCount = 0;
  }

  if (updatedCount === 0) {
    await insertActiveSessionSafe(supabaseAdmin, params);
  }
}

// GET /api/auth/log-event?userId=...&date=... or ?mode=active
export async function GET(req: NextRequest) {
  try {
    const actor = await getAuthenticatedActor(req);
    if (!actor) {
      return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const userId = searchParams.get('userId');
    const date = searchParams.get('date');
    const mode = searchParams.get('mode');
    const actorDept = (actor.profile.department || '').toLowerCase().trim();
    const canViewOtherAudit =
      actor.isExecutive || actorDept === 'hr' || actorDept === 'admin' || actorDept === 'office_admin';

    if (userId && userId !== actor.user.id && !canViewOtherAudit) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: cannot inspect another employee’s session audit' },
        { status: 403 }
      );
    }
    if (!mode && !userId && !canViewOtherAudit) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: HR or Executive permissions required for global session logs' },
        { status: 403 }
      );
    }

    const supabaseAdmin = getSupabaseAdmin();

    // Mode: return all currently active sessions (Live Online Matrix)
    if (mode === 'active') {
      const ist = getISTNow();
      const todayStr = ist.dateStr;
      const nowMs = Date.now();

      const [activeSessRes, activeAttRes, ledger] = await Promise.all([
        supabaseAdmin
          .from('user_session_logs')
          .select('*')
          .in('session_status', ['ONLINE', 'ACTIVE'])
          .eq('work_date', todayStr)
          .order('login_at', { ascending: false }),
        supabaseAdmin
          .from('attendance_records')
          .select('user_id, work_date, clock_in, clock_out, last_seen_at, updated_at')
          .eq('work_date', todayStr)
          .is('clock_out', null),
        readCloudJson<Record<string, Partial<AttendanceLedgerEntry> | null>>(ATTENDANCE_FILE, {}),
      ]);

      const mergedByUser = new Map<string, ActiveSessionSummary>();

      if (!activeSessRes.error && Array.isArray(activeSessRes.data)) {
        for (const s of activeSessRes.data) {
          if (!s?.user_id) continue;
          const refIso = s.last_heartbeat_at || s.login_at;
          const refMs = refIso ? new Date(refIso).getTime() : 0;
          // If last_heartbeat_at is present and older than 10 minutes, skip stale tab row;
          // if no last_heartbeat_at column, keep today's ONLINE/ACTIVE session.
          if (s.last_heartbeat_at && refMs && nowMs - refMs > SESSION_STALE_MS) {
            continue;
          }
          if (!mergedByUser.has(s.user_id)) {
            mergedByUser.set(s.user_id, s);
          }
        }
      }

      // Also include users whose attendance record today has an active session (clock_in set, clock_out null, recent last_seen_at)
      if (!activeAttRes.error && Array.isArray(activeAttRes.data)) {
        for (const att of activeAttRes.data) {
          if (!att?.user_id || !att.clock_in || mergedByUser.has(att.user_id)) continue;
          const seenMs = att.last_seen_at ? new Date(att.last_seen_at).getTime() : 0;
          if (seenMs && nowMs - seenMs <= SESSION_STALE_MS) {
            mergedByUser.set(att.user_id, {
              user_id: att.user_id,
              login_at: att.clock_in,
              last_heartbeat_at: att.last_seen_at,
              session_status: 'ONLINE',
              work_date: todayStr,
            });
          }
        }
      }

      // Fallback merge with ledger when DB session logs are unavailable
      if (activeSessRes.error) {
        Object.values(ledger).forEach((rec) => {
          if (
            rec?.user_id &&
            (rec.work_date === todayStr || rec.date === todayStr) &&
            (rec.check_in || rec.clock_in) &&
            !rec.check_out &&
            !rec.clock_out &&
            !mergedByUser.has(rec.user_id)
          ) {
            mergedByUser.set(rec.user_id, {
              user_id: rec.user_id,
              login_at: rec.updated_at || new Date().toISOString(),
              session_status: 'ONLINE',
              work_date: todayStr,
            });
          }
        });
      }

      return NextResponse.json({
        success: true,
        sessions: Array.from(mergedByUser.values()),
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

      if (!error && Array.isArray(sessions) && sessions.length > 0) {
        return NextResponse.json({
          success: true,
          sessions,
        });
      }

      // Fallback to user_login_history when user_session_logs is empty or unavailable
      const { data: history } = await supabaseAdmin
        .from('user_login_history')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: true })
        .limit(400);

      const filtered = ((history || []) as LoginHistoryRow[]).filter((h) => {
        if (!date || !h?.created_at) return true;
        const istDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(
          new Date(h.created_at)
        );
        return istDate === date;
      });

      const pairedSessions: ActiveSessionSummary[] = [];
      let currentLogin: ActiveSessionSummary | null = null;
      for (const h of filtered) {
        if (!h.user_id) continue;
        const istDate = h.created_at
          ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(
              new Date(h.created_at)
            )
          : getISTNow().dateStr;

        if (h.event_type === 'LOGIN') {
          if (currentLogin) {
            pairedSessions.push(currentLogin);
          }
          currentLogin = {
            id: h.id,
            user_id: h.user_id,
            email: h.email,
            full_name: h.full_name,
            login_at: h.created_at,
            logout_at: null,
            session_status: 'ONLINE',
            work_date: istDate,
          };
        } else if (h.event_type === 'LOGOUT' || h.event_type === 'TAB_CLOSED') {
          if (currentLogin) {
            currentLogin.logout_at = h.created_at;
            currentLogin.session_status = h.event_type;
            pairedSessions.push(currentLogin);
            currentLogin = null;
          } else {
            pairedSessions.push({
              id: h.id,
              user_id: h.user_id,
              email: h.email,
              full_name: h.full_name,
              login_at: h.created_at,
              logout_at: h.created_at,
              session_status: h.event_type,
              work_date: istDate,
            });
          }
        }
      }
      if (currentLogin) {
        pairedSessions.push(currentLogin);
      }

      return NextResponse.json({
        success: true,
        sessions: pairedSessions.reverse().slice(0, 50),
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
    const actor = await getAuthenticatedActor(req);
    if (!actor) {
      return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
    }

    let body: LogEventRequestBody;
    try {
      body = (await req.json()) as LogEventRequestBody;
    } catch {
      const text = await req.text();
      body = JSON.parse(text) as LogEventRequestBody;
    }

    const { user_id, email, full_name, event_type, is_stale_cleanup, tab_id } = body;
    const actorDept = (actor.profile.department || '').toLowerCase().trim();
    const canActForOthers = actor.isExecutive || actorDept === 'hr';
    if (user_id && user_id !== actor.user.id && !canActForOthers) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: cannot log auth events for another user' },
        { status: 403 }
      );
    }

    if (!user_id || !email || !event_type) {
      return NextResponse.json(
        { success: false, error: 'user_id, email, and event_type are required' },
        { status: 400 }
      );
    }

    const validEvents = ['LOGIN', 'LOGOUT', 'TAB_CLOSED', 'SESSION_RESUME', 'HEARTBEAT'];
    if (!validEvents.includes(event_type)) {
      return NextResponse.json(
        { success: false, error: `event_type must be one of: ${validEvents.join(', ')}` },
        { status: 400 }
      );
    }

    const supabaseAdmin = getSupabaseAdmin();
    const ist = getISTNow();
    const todayStr = ist.dateStr;
    const todayIstStartIso = new Date(`${todayStr}T00:00:00+05:30`).toISOString();
    const nowIso = new Date().toISOString();
    const compositeKey = `${user_id}_${todayStr}`;

    const attendanceLedger = await readCloudJson<Record<string, Partial<AttendanceLedgerEntry>>>(
      ATTENDANCE_FILE,
      {}
    );
    const rawExistingRec = attendanceLedger[compositeKey];
    let existingRec: AttendanceLedgerEntry | undefined = rawExistingRec
      ? {
          ...(rawExistingRec as AttendanceLedgerEntry),
          id: compositeKey,
          user_id,
          date: rawExistingRec.date || rawExistingRec.work_date || todayStr,
          work_date: rawExistingRec.work_date || rawExistingRec.date || todayStr,
        }
      : undefined;

    const [dbExistingRes, firstSessionRes, firstLoginHistRes, activeSessionsRes] = await Promise.all([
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
        .from('user_login_history')
        .select('created_at')
        .eq('user_id', user_id)
        .eq('event_type', 'LOGIN')
        .gte('created_at', todayIstStartIso)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle(),
      supabaseAdmin
        .from('user_session_logs')
        .select('*')
        .eq('user_id', user_id)
        .eq('work_date', todayStr)
        .in('session_status', ['ONLINE', 'ACTIVE']),
    ]);

    const dbExisting = (dbExistingRes?.data as DbAttendanceRow | null) || null;
    const dbRowId = dbExisting?.id ? String(dbExisting.id) : randomUUID();
    const dbCheckInDisplay = formatDisplayClockTime(dbExisting?.clock_in) || null;
    const dbCheckOutDisplay = formatDisplayClockTime(dbExisting?.clock_out) || null;
    const firstSessionIn = firstSessionRes?.data?.login_at
      ? formatISTTime(firstSessionRes.data.login_at, false)
      : firstLoginHistRes?.data?.created_at
      ? formatISTTime(firstLoginHistRes.data.created_at, false)
      : null;
    const activeSessionsList = (activeSessionsRes?.data || []) as DbSessionRow[];
    const hasOtherActiveSession = tab_id
      ? activeSessionsList.some((s) => !s.tab_id || s.tab_id !== tab_id)
      : activeSessionsList.length > 0;

    if (!existingRec && dbExisting) {
      existingRec = {
        ...dbExisting,
        id: compositeKey,
        user_id,
        date: dbExisting.work_date || todayStr,
        work_date: dbExisting.work_date || todayStr,
        check_in: dbCheckInDisplay,
        clock_in: dbCheckInDisplay,
        check_out: dbCheckOutDisplay,
        clock_out: dbCheckOutDisplay,
        has_half_day_gap:
          String(dbExisting.status || '').toLowerCase() === 'h' ||
          String(dbExisting.status || '').toLowerCase() === 'half_day',
      };
    }

    const isManualHrOverride = Boolean(
      (existingRec?.updated_by &&
        existingRec.updated_by !== 'studio_os_auth' &&
        existingRec.updated_by !== 'studio_os_overtime' &&
        existingRec.updated_by !== 'system') ||
        (dbExisting?.updated_by &&
          dbExisting.updated_by !== 'studio_os_auth' &&
          dbExisting.updated_by !== 'studio_os_overtime' &&
          dbExisting.updated_by !== 'system')
    );

    const hasConfirmedOvertime = Boolean(
      String(existingRec?.status || '').toLowerCase() === 'ot' ||
        String(dbExisting?.status || '').toUpperCase() === 'OT' ||
        isOvertimeConfirmedRemark(existingRec?.notes) ||
        isOvertimeConfirmedRemark(existingRec?.system_remarks) ||
        isOvertimeConfirmedRemark(dbExisting?.system_remarks)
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
    // 0A. HANDLE HEARTBEAT (Keep tab ONLINE & ensure today's exact check-in)
    // =========================================================================
    if (event_type === 'HEARTBEAT') {
      await touchHeartbeatSafe(supabaseAdmin, { user_id, todayStr, nowIso, tab_id });

      const existingIn = resolveValidTime(
        existingRec?.check_in,
        existingRec?.clock_in,
        dbCheckInDisplay,
        firstSessionIn
      );

      if (!existingIn && !isManualHrOverride) {
        const shiftEval = evaluateShiftClockIn(ist.timeShortStr);
        const createdRecord = {
          id: compositeKey,
          user_id,
          date: todayStr,
          work_date: todayStr,
          status: shiftEval.status.toLowerCase(),
          check_in: ist.timeShortStr,
          clock_in: ist.timeShortStr,
          check_out: null,
          clock_out: null,
          is_late: shiftEval.isLate,
          system_remarks: shiftEval.badgeLabel,
          location: 'Studio',
          last_seen_at: nowIso,
          updated_at: nowIso,
          updated_by: 'studio_os_auth',
        };
        attendanceLedger[compositeKey] = createdRecord;
        await writeCloudJson(ATTENDANCE_FILE, attendanceLedger);

        await supabaseAdmin.from('attendance_records').upsert(
          {
            id: dbRowId,
            user_id,
            work_date: todayStr,
            clock_in: toIstIsoTimestamp(todayStr, ist.timeShortStr) || nowIso,
            clock_out: null,
            status: normalizeDbAttendanceStatus(shiftEval.status),
            is_late: shiftEval.isLate,
            system_remarks: shiftEval.badgeLabel,
            last_seen_at: nowIso,
            updated_at: nowIso,
          },
          { onConflict: 'id' }
        );
      } else {
        if (existingRec) {
          attendanceLedger[compositeKey] = {
            ...existingRec,
            id: compositeKey,
            user_id,
            date: existingRec.date || existingRec.work_date || todayStr,
            work_date: existingRec.work_date || existingRec.date || todayStr,
            last_seen_at: nowIso,
          };
          await writeCloudJson(ATTENDANCE_FILE, attendanceLedger);
        }
        if (dbExisting?.id) {
          await supabaseAdmin
            .from('attendance_records')
            .update({ last_seen_at: nowIso })
            .eq('id', dbExisting.id);
        }
      }

      return NextResponse.json({
        success: true,
        event_type: 'HEARTBEAT',
        work_date: todayStr,
        time: ist.timeShortStr,
      });
    }

    // =========================================================================
    // 0B. HANDLE SESSION_RESUME (Page Refresh / F5 / New Tab Recovery)
    // =========================================================================
    if (event_type === 'SESSION_RESUME') {
      await touchHeartbeatSafe(supabaseAdmin, { user_id, todayStr, nowIso, tab_id });

      const lastOutIso =
        existingRec?.last_logout_at ||
        dbExisting?.last_seen_at ||
        dbExisting?.clock_out ||
        null;
      const lastOutMs = lastOutIso ? new Date(lastOutIso).getTime() : 0;
      const elapsedSinceUnloadMs = lastOutMs ? Date.now() - lastOutMs : Infinity;
      const wasShortRefreshUnload =
        (existingRec?.logout_reason === 'TAB_CLOSED' ||
          dbExisting?.logout_reason === 'TAB_CLOSED') &&
        elapsedSinceUnloadMs >= 0 &&
        elapsedSinceUnloadMs <= 90_000;

      const existingIn = resolveValidTime(
        existingRec?.check_in,
        existingRec?.clock_in,
        dbCheckInDisplay,
        firstSessionIn
      );

      if ((!existingIn || wasShortRefreshUnload) && !isManualHrOverride) {
        const preservedIn = existingIn || ist.timeShortStr;
        const shiftEval = evaluateShiftClockIn(preservedIn);
        const restoredStatus = hasConfirmedOvertime
          ? 'OT'
          : existingRec?.has_half_day_gap
          ? 'HALF_DAY'
          : existingRec?.is_late ?? shiftEval.isLate
          ? 'LATE'
          : 'PRESENT';

        attendanceLedger[compositeKey] = {
          ...(existingRec || {}),
          id: compositeKey,
          user_id,
          date: todayStr,
          work_date: todayStr,
          check_in: preservedIn,
          clock_in: preservedIn,
          check_out: null,
          clock_out: null,
          logout_reason: null,
          is_late: existingRec?.is_late ?? shiftEval.isLate,
          status: restoredStatus.toLowerCase(),
          system_remarks: existingRec?.system_remarks || shiftEval.badgeLabel,
          last_seen_at: nowIso,
          updated_at: nowIso,
          updated_by: existingRec?.updated_by || 'studio_os_auth',
        };
        await writeCloudJson(ATTENDANCE_FILE, attendanceLedger);

        await supabaseAdmin.from('attendance_records').upsert(
          {
            id: dbRowId,
            user_id,
            work_date: todayStr,
            clock_in: toIstIsoTimestamp(todayStr, preservedIn) || nowIso,
            clock_out: null,
            logout_reason: null,
            status: normalizeDbAttendanceStatus(restoredStatus),
            is_late: existingRec?.is_late ?? shiftEval.isLate,
            system_remarks: existingRec?.system_remarks || shiftEval.badgeLabel,
            last_seen_at: nowIso,
            updated_at: nowIso,
          },
          { onConflict: 'id' }
        );

        const { data: recentClosedSess } = await supabaseAdmin
          .from('user_session_logs')
          .select('id, logout_at')
          .eq('user_id', user_id)
          .eq('work_date', todayStr)
          .eq('session_status', 'TAB_CLOSED')
          .order('login_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (recentClosedSess?.id) {
          const closedAtMs = recentClosedSess.logout_at
            ? new Date(recentClosedSess.logout_at).getTime()
            : 0;
          if (closedAtMs && Date.now() - closedAtMs <= 90_000) {
            await supabaseAdmin
              .from('user_session_logs')
              .update({ logout_at: null, session_status: 'ONLINE', last_heartbeat_at: nowIso })
              .eq('id', recentClosedSess.id);
          }
        }
      }

      return NextResponse.json({
        success: true,
        event_type: 'SESSION_RESUME',
        resumedFromRefresh: wasShortRefreshUnload,
        work_date: todayStr,
      });
    }

    // =========================================================================
    // 1. HANDLE LOGIN (First System Login = Exact IST Check-In across ALL devices)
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
        recordStatus = String(existingRec?.status || dbExisting?.status || recordStatus).toUpperCase();
        isLate = Boolean(existingRec?.is_late ?? dbExisting?.is_late ?? isLate);
        systemRemarks = existingRec?.system_remarks || dbExisting?.system_remarks || systemRemarks;
      } else if (existingRec || earliestKnownCheckIn) {
        isLate = existingRec?.is_late ?? isLate;

        const prevLogoutRef = existingRec?.last_logout_at || dbExisting?.clock_out;
        if (!hasOtherActiveSession && prevLogoutRef) {
          const gapEval = evaluateMiddayLogoutGap(prevLogoutRef, Date.now());
          maxLogoutGapMinutes = Math.max(maxLogoutGapMinutes, gapEval.gapMinutes);
          if (gapEval.isHalfDayGap) {
            hasHalfDayGap = true;
          }
          systemRemarks = gapEval.remarks;
        } else if (hasOtherActiveSession) {
          systemRemarks = `Multi-device login active - First check-in (${preservedClockIn}) preserved`;
        }

        if (hasConfirmedOvertime) {
          recordStatus = 'OT';
          systemRemarks =
            existingRec?.system_remarks ||
            dbExisting?.system_remarks ||
            `Overtime Presence Preserved (${preservedClockIn})`;
        } else {
          recordStatus = hasHalfDayGap ? 'HALF_DAY' : isLate ? 'LATE' : 'PRESENT';
        }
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
          clock_out: null,
          check_out: null,
          is_late: isLate,
          has_half_day_gap: hasHalfDayGap,
          max_logout_gap_minutes: maxLogoutGapMinutes,
          system_remarks: systemRemarks,
          location: existingRec?.location || 'Studio',
          last_seen_at: nowIso,
          updated_at: nowIso,
          updated_by: hasConfirmedOvertime ? 'studio_os_overtime' : 'studio_os_auth',
        };

        attendanceLedger[compositeKey] = updatedRecord;
        await writeCloudJson(ATTENDANCE_FILE, attendanceLedger);

        try {
          const { error: dbLoginErr } = await supabaseAdmin.from('attendance_records').upsert(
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
          if (dbLoginErr) {
            console.warn('[log-event API] DB login attendance upsert error:', dbLoginErr.message);
          }
        } catch (dbErr) {
          console.warn('[log-event API] DB attendance upsert notice:', dbErr);
        }
      }

      await insertActiveSessionSafe(supabaseAdmin, { user_id, todayStr, nowIso, tab_id });
    }

    // =========================================================================
    // 2. HANDLE LOGOUT / TAB_CLOSED (Tab-scoped close; Last Logout = Check-Out)
    // =========================================================================
    if (event_type === 'LOGOUT' || event_type === 'TAB_CLOSED') {
      const hasAnyLoginToday = Boolean(
        resolveValidTime(
          existingRec?.check_in,
          existingRec?.clock_in,
          dbCheckInDisplay,
          firstSessionIn
        )
      );

      if (is_stale_cleanup && !hasAnyLoginToday) {
        await supabaseAdmin
          .from('user_session_logs')
          .update({ logout_at: nowIso, session_status: 'TAB_CLOSED' })
          .eq('user_id', user_id)
          .in('session_status', ['ONLINE', 'ACTIVE']);

        return NextResponse.json({
          success: true,
          event_type,
          staleCleanupOnly: true,
          work_date: todayStr,
        });
      }

      // Close matching tab session (for TAB_CLOSED) or all active sessions (for explicit LOGOUT)
      try {
        let closeQuery = supabaseAdmin
          .from('user_session_logs')
          .update({
            logout_at: nowIso,
            session_status: event_type === 'TAB_CLOSED' ? 'TAB_CLOSED' : 'OFFLINE',
          })
          .eq('user_id', user_id)
          .in('session_status', ['ONLINE', 'ACTIVE']);

        if (event_type === 'TAB_CLOSED' && tab_id) {
          closeQuery = closeQuery.eq('tab_id', tab_id);
        }

        const { error: sessCloseErr } = await closeQuery;
        if (sessCloseErr && event_type === 'TAB_CLOSED' && tab_id) {
          // Fallback if tab_id column does not exist yet
          await supabaseAdmin
            .from('user_session_logs')
            .update({ logout_at: nowIso, session_status: 'TAB_CLOSED' })
            .eq('user_id', user_id)
            .in('session_status', ['ONLINE', 'ACTIVE']);
        }
      } catch (dbErr) {
        console.warn('[log-event API] DB session log close notice:', dbErr);
      }

      // If this was TAB_CLOSED and the user STILL has another active tab open, keep them ONLINE!
      if (event_type === 'TAB_CLOSED' && tab_id) {
        const { data: remainingTabs } = await supabaseAdmin
          .from('user_session_logs')
          .select('id, tab_id, last_heartbeat_at, login_at')
          .eq('user_id', user_id)
          .eq('work_date', todayStr)
          .in('session_status', ['ONLINE', 'ACTIVE']);

        const nowMs = Date.now();
        const stillHasLiveTab = ((remainingTabs || []) as DbSessionRow[]).some((s) => {
          if (s.tab_id === tab_id) return false;
          const refIso = s.last_heartbeat_at || s.login_at;
          const refMs = refIso ? new Date(refIso).getTime() : nowMs;
          return !s.last_heartbeat_at || nowMs - refMs <= SESSION_STALE_MS;
        });

        if (stillHasLiveTab) {
          return NextResponse.json({
            success: true,
            event_type,
            otherTabsActive: true,
            work_date: todayStr,
          });
        }
      }

      const clockOutTime = ist.timeShortStr;
      const hadMiddayHalfDayGap = Boolean(
        existingRec?.has_half_day_gap ||
          String(existingRec?.status || '').toLowerCase() === 'half_day' ||
          String(dbExisting?.status || '').toUpperCase() === 'H'
      );
      const shiftOutEval = evaluateShiftClockOut(clockOutTime, hadMiddayHalfDayGap);

      const preservedIn =
        resolveValidTime(
          existingRec?.check_in,
          existingRec?.clock_in,
          dbCheckInDisplay,
          firstSessionIn
        ) || clockOutTime;

      const workedMinutes = calculateShiftProgress(preservedIn, clockOutTime).activeMinutes;
      const isPostGraceOvertimeLogout =
        ist.totalMinutes > SHIFT_CONFIG.END_MINUTES + 5 &&
        !hadMiddayHalfDayGap &&
        workedMinutes >= 480;
      const isOvertimeLogout =
        hasConfirmedOvertime || (!isManualHrOverride && isPostGraceOvertimeLogout);

      const finalStatus = hadMiddayHalfDayGap
        ? 'HALF_DAY'
        : isOvertimeLogout
        ? 'OT'
        : existingRec?.is_late
        ? 'LATE'
        : 'PRESENT';

      const baseOtRemark =
        (isOvertimeConfirmedRemark(existingRec?.notes) && existingRec?.notes) ||
        (isOvertimeConfirmedRemark(existingRec?.system_remarks) && existingRec?.system_remarks) ||
        (isOvertimeConfirmedRemark(dbExisting?.system_remarks) && dbExisting?.system_remarks) ||
        `Post-06:30 PM Overtime Logged (${clockOutTime})`;

      const remarks = hadMiddayHalfDayGap
        ? `Last logout at ${clockOutTime} (${event_type}) - Marked Half Day due to > 3.5h gap between sessions`
        : isOvertimeLogout
        ? `${baseOtRemark} | Shift concluded at ${clockOutTime} (Post-06:30 PM)`
        : `Last logout at ${clockOutTime} (${event_type}) - ${shiftOutEval.remarks}`;

      if (!isManualHrOverride || isOvertimeLogout) {
        const existingManualStatus = String(existingRec?.status || dbExisting?.status || '').toLowerCase();
        const resolvedLocalStatus =
          isManualHrOverride && existingManualStatus
            ? existingManualStatus
            : finalStatus.toLowerCase();
        const updatedRecord = {
          ...(existingRec || {
            check_in: preservedIn,
            clock_in: preservedIn,
          }),
          id: compositeKey,
          user_id,
          date: existingRec?.date || existingRec?.work_date || todayStr,
          work_date: existingRec?.work_date || existingRec?.date || todayStr,
          check_in: preservedIn,
          clock_in: preservedIn,
          check_out: clockOutTime,
          clock_out: clockOutTime,
          last_logout_at: nowIso,
          last_seen_at: nowIso,
          logout_reason: event_type,
          has_half_day_gap: hadMiddayHalfDayGap,
          status: resolvedLocalStatus,
          system_remarks: remarks,
          ...(isOvertimeLogout ? { notes: remarks, updated_by: existingRec?.updated_by || 'studio_os_overtime' } : {}),
          updated_at: nowIso,
        };

        attendanceLedger[compositeKey] = updatedRecord;
        await writeCloudJson(ATTENDANCE_FILE, attendanceLedger);

        try {
          const { error: dbLogoutErr } = await supabaseAdmin.from('attendance_records').upsert(
            {
              id: dbRowId,
              user_id,
              work_date: todayStr,
              clock_in: toIstIsoTimestamp(todayStr, preservedIn) || nowIso,
              clock_out: toIstIsoTimestamp(todayStr, clockOutTime) || nowIso,
              is_late: Boolean(existingRec?.is_late),
              last_seen_at: nowIso,
              logout_reason: event_type,
              status: normalizeDbAttendanceStatus(resolvedLocalStatus),
              system_remarks: remarks,
              updated_at: nowIso,
            },
            { onConflict: 'id' }
          );
          if (dbLogoutErr) {
            console.warn('[log-event API] DB logout attendance upsert error:', dbLogoutErr.message);
          }
        } catch (dbErr) {
          console.warn('[log-event API] DB attendance logout notice:', dbErr);
        }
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
