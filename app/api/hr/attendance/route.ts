import { NextRequest, NextResponse } from 'next/server';
import { readCloudJson, writeCloudJson } from '@/lib/cloudStorage';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import {
  formatDisplayClockTime,
  formatISTTime,
  getMonthDateBounds,
  normalizeDbAttendanceStatus,
  toIstIsoTimestamp,
} from '@/lib/shiftGovernance';

export interface AttendanceRecord {
  id: string; // `${userId}_${dateStr}`
  user_id: string;
  date: string; // YYYY-MM-DD
  status: 'present' | 'site' | 'wfh' | 'half_day' | 'leave' | 'absent' | 'holiday' | 'ot' | 'late';
  check_in?: string;
  check_out?: string;
  location?: string;
  project_id?: string;
  notes?: string;
  is_late?: boolean;
  system_remarks?: string;
  updated_at?: string;
  updated_by?: string;
}

const STORAGE_KEY = 'member_attendance.json';

const getSupabaseAdmin = () => {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      'placeholder-service-key',
    {
      auth: { autoRefreshToken: false, persistSession: false },
    }
  );
};

export async function readAllAttendanceRecords(): Promise<Record<string, AttendanceRecord>> {
  return readCloudJson<Record<string, AttendanceRecord>>(STORAGE_KEY, {});
}

export async function writeAllAttendanceRecords(data: Record<string, AttendanceRecord>): Promise<void> {
  return writeCloudJson(STORAGE_KEY, data);
}

function isValidPunchTime(val?: string | null): boolean {
  if (!val) return false;
  const trimmed = String(val).trim();
  return Boolean(trimmed && trimmed !== '—' && trimmed !== '-' && trimmed !== 'Pending');
}

function isManualOverrideAuthor(updatedBy?: string | null): boolean {
  if (!updatedBy) return false;
  const clean = updatedBy.trim().toLowerCase();
  return clean !== '' && clean !== 'system' && clean !== 'studio_os_auth';
}

/**
 * Resolves existing attendance from Supabase `attendance_records` + `user_session_logs` + JSON store
 * so automatic background pings never overwrite an employee's first system login or HR/CEO edit.
 */
async function resolveExistingAttendanceForKey(
  supabaseAdmin: SupabaseClient,
  allRecords: Record<string, AttendanceRecord>,
  userId: string,
  dateStr: string
): Promise<Partial<AttendanceRecord> | null> {
  const key = `${userId}_${dateStr}`;
  const localRec = allRecords[key];

  const [dbAttRes, firstSessionRes] = await Promise.all([
    supabaseAdmin
      .from('attendance_records')
      .select('*')
      .eq('user_id', userId)
      .eq('work_date', dateStr)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabaseAdmin
      .from('user_session_logs')
      .select('login_at')
      .eq('user_id', userId)
      .eq('work_date', dateStr)
      .order('login_at', { ascending: true })
      .limit(1)
      .maybeSingle(),
  ]);

  const dbRow = dbAttRes?.data as any;
  const dbCheckInDisplay = formatDisplayClockTime(dbRow?.clock_in);
  const dbCheckOutDisplay = formatDisplayClockTime(dbRow?.clock_out);
  const firstSessionClockIn = firstSessionRes?.data?.login_at
    ? formatISTTime(firstSessionRes.data.login_at, false)
    : undefined;

  if (!localRec && !dbRow && !firstSessionClockIn) return null;

  const localTs = localRec?.updated_at ? new Date(localRec.updated_at).getTime() : 0;
  const dbTs = dbRow?.updated_at ? new Date(dbRow.updated_at).getTime() : 0;
  const localNewer = localTs > dbTs;

  const resolvedCheckIn =
    (localNewer ? localRec?.check_in : dbCheckInDisplay) ||
    localRec?.check_in ||
    dbCheckInDisplay ||
    firstSessionClockIn;

  return {
    status: ((localNewer ? localRec?.status : dbRow?.status) || localRec?.status || dbRow?.status || 'present').toLowerCase() as AttendanceRecord['status'],
    check_in: resolvedCheckIn,
    check_out: (localNewer ? localRec?.check_out : dbCheckOutDisplay) ?? localRec?.check_out ?? dbCheckOutDisplay,
    location: localRec?.location || dbRow?.location,
    notes: localRec?.notes || dbRow?.notes,
    is_late: localRec?.is_late ?? dbRow?.is_late,
    system_remarks: localRec?.system_remarks || dbRow?.system_remarks,
    updated_by: localRec?.updated_by || dbRow?.updated_by,
    updated_at: localRec?.updated_at || dbRow?.updated_at,
  };
}

/**
 * Persists attendance records into Supabase `public.attendance_records` cleanly,
 * automatically falling back if optional columns (`notes`, `location`, `updated_by`, etc.)
 * or status casing constraints differ on the database table.
 */
async function upsertAttendanceRowsSafe(
  supabaseAdmin: SupabaseClient,
  rows: Array<{
    id: string;
    user_id: string;
    work_date: string;
    status: string;
    clock_in?: string | null;
    clock_out?: string | null;
    location?: string | null;
    notes?: string | null;
    is_late?: boolean;
    system_remarks?: string | null;
    updated_by?: string | null;
    updated_at: string;
  }>
) {
  if (rows.length === 0) return { ok: true };

  // Check if rows already exist by (user_id, work_date) with a different primary key ID
  for (const r of rows) {
    const { data: existingByComposite } = await supabaseAdmin
      .from('attendance_records')
      .select('id')
      .eq('user_id', r.user_id)
      .eq('work_date', r.work_date)
      .limit(1)
      .maybeSingle();

    if (existingByComposite?.id) {
      r.id = String(existingByComposite.id);
    }
  }

  const attempts: Array<() => Record<string, unknown>[]> = [
    // 1. Full schema with updated_by, notes, location
    () => rows,
    // 2. Without updated_by
    () =>
      rows.map(({ updated_by: _ub, ...rest }) => rest),
    // 3. Core operational columns (matches log-event schema)
    () =>
      rows.map(({ id, user_id, work_date, status, clock_in, clock_out, is_late, system_remarks, updated_at }) => ({
        id,
        user_id,
        work_date,
        status,
        clock_in,
        clock_out,
        is_late,
        system_remarks,
        updated_at,
      })),
    // 4. Minimal columns with lowercase status
    () =>
      rows.map(({ id, user_id, work_date, status, clock_in, clock_out, updated_at }) => ({
        id,
        user_id,
        work_date,
        status: String(status || 'present').toLowerCase(),
        clock_in,
        clock_out,
        updated_at,
      })),
    // 5. Strict minimal columns (user_id, work_date, clock_in, clock_out, status)
    () =>
      rows.map(({ user_id, work_date, status, clock_in, clock_out }) => ({
        user_id,
        work_date,
        status: String(status || 'present').toLowerCase(),
        clock_in,
        clock_out,
      })),
  ];

  let lastError: string | null = null;
  for (const buildPayload of attempts) {
    const payload = buildPayload();
    const { error } = await supabaseAdmin
      .from('attendance_records')
      .upsert(payload, { onConflict: 'id' });

    if (!error) {
      return { ok: true };
    }

    lastError = error.message;

    // Also try explicit update by (user_id, work_date) if PK conflict or composite unique differs
    if (rows.length === 1) {
      const firstRow = payload[0];
      const { error: updErr, data: updData } = await supabaseAdmin
        .from('attendance_records')
        .update(firstRow)
        .eq('user_id', rows[0].user_id)
        .eq('work_date', rows[0].work_date)
        .select('id');
      if (!updErr && updData && updData.length > 0) {
        return { ok: true };
      }
    }
  }

  console.warn('[attendance API] Supabase upsert warning after fallbacks:', lastError);
  return { ok: false, error: lastError };
}

// GET /api/hr/attendance?month=2026-10 or ?date=2026-10-27
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const month = searchParams.get('month'); // e.g., '2026-11'
    const date = searchParams.get('date'); // e.g., '2026-11-14'
    const userId = searchParams.get('userId');

    const supabaseAdmin = getSupabaseAdmin();
    let dbQuery = supabaseAdmin.from('attendance_records').select('*');

    if (month) {
      const bounds = getMonthDateBounds(month);
      if (bounds) {
        dbQuery = dbQuery.gte('work_date', bounds.start).lte('work_date', bounds.end);
      }
    }
    if (date) {
      dbQuery = dbQuery.eq('work_date', date);
    }
    if (userId) {
      dbQuery = dbQuery.eq('user_id', userId);
    }

    const { data: dbRecords, error: dbError } = await dbQuery.order('work_date', { ascending: true });

    const allLocalRecords = await readAllAttendanceRecords();
    let localRecords = Object.values(allLocalRecords);

    if (month) localRecords = localRecords.filter((r) => r.date.startsWith(month));
    if (date) localRecords = localRecords.filter((r) => r.date === date);
    if (userId) localRecords = localRecords.filter((r) => r.user_id === userId);

    const mergedMap = new Map<string, AttendanceRecord>();

    localRecords.forEach((lr) => {
      mergedMap.set(`${lr.user_id}_${lr.date}`, lr);
    });

    if (!dbError && dbRecords && dbRecords.length > 0) {
      dbRecords.forEach((dbr: any) => {
        const key = `${dbr.user_id}_${dbr.work_date}`;
        const existing = mergedMap.get(key);
        const existingTs = existing?.updated_at ? new Date(existing.updated_at).getTime() : 0;
        const dbTs = dbr?.updated_at ? new Date(dbr.updated_at).getTime() : 0;

        // If local store holds a newer manual HR/CEO adjustment, preserve its edited timestamps
        if (existing && isManualOverrideAuthor(existing.updated_by) && existingTs > dbTs) {
          mergedMap.set(key, existing);
          return;
        }

        const preferExisting = existing && existingTs > dbTs;
        const dbClockInDisplay = formatDisplayClockTime(dbr.clock_in);
        const dbClockOutDisplay = formatDisplayClockTime(dbr.clock_out);
        mergedMap.set(key, {
          id: key,
          user_id: dbr.user_id,
          date: dbr.work_date,
          status: ((preferExisting ? existing?.status : dbr.status) || dbr.status || 'present').toLowerCase(),
          check_in: (preferExisting ? existing?.check_in : dbClockInDisplay) || existing?.check_in || dbClockInDisplay,
          check_out: (preferExisting ? existing?.check_out : dbClockOutDisplay) ?? dbClockOutDisplay ?? existing?.check_out,
          location: dbr.location || existing?.location || 'Studio',
          project_id: dbr.project_id || existing?.project_id,
          is_late: preferExisting ? (existing?.is_late ?? dbr.is_late ?? false) : (dbr.is_late ?? existing?.is_late ?? false),
          system_remarks: (preferExisting ? existing?.system_remarks : dbr.system_remarks) || dbr.system_remarks || existing?.system_remarks || '',
          notes: (preferExisting ? existing?.notes : dbr.notes) || dbr.notes || existing?.notes || '',
          updated_at: preferExisting ? existing?.updated_at : (dbr.updated_at || existing?.updated_at),
          updated_by: (preferExisting ? existing?.updated_by : dbr.updated_by) || dbr.updated_by || existing?.updated_by || 'system',
        });
      });
    }

    const records = Array.from(mergedMap.values());

    return NextResponse.json({
      success: true,
      records,
      count: records.length,
    });
  } catch (err: unknown) {
    console.error('Error fetching attendance records:', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to fetch attendance' },
      { status: 500 }
    );
  }
}

// POST /api/hr/attendance
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const allRecords = await readAllAttendanceRecords();
    const now = new Date().toISOString();
    const supabaseAdmin = getSupabaseAdmin();

    if (Array.isArray(body.records)) {
      const dbPayloads: any[] = [];
      const savedRecords: AttendanceRecord[] = [];
      for (const rec of body.records) {
        if (!rec.user_id || !rec.date) continue;
        const key = `${rec.user_id}_${rec.date}`;
        const existing = await resolveExistingAttendanceForKey(
          supabaseAdmin,
          allRecords,
          rec.user_id,
          rec.date
        );

        const updatedByVal = rec.updated_by || body.updated_by || 'hr_manager';
        const isManual = rec.is_manual_override === true || isManualOverrideAuthor(updatedByVal);
        const preserveExistingIn =
          rec.preserve_existing_check_in === true ||
          (!isManual && isValidPunchTime(existing?.check_in));

        const resolvedCheckIn = preserveExistingIn && isValidPunchTime(existing?.check_in)
          ? existing!.check_in!
          : rec.check_in !== undefined
          ? rec.check_in
          : existing?.check_in || '09:30 AM';

        const updatedRec: AttendanceRecord = {
          ...(allRecords[key] || {}),
          ...(existing || {}),
          ...rec,
          id: key,
          status: rec.status || existing?.status || 'present',
          check_in: resolvedCheckIn,
          check_out:
            rec.check_out !== undefined
              ? rec.check_out
              : existing?.check_out || '06:30 PM',
          location: rec.location || existing?.location || 'Studio',
          notes: rec.notes !== undefined ? rec.notes : existing?.notes || '',
          is_late: rec.is_late ?? existing?.is_late ?? false,
          system_remarks: rec.system_remarks || existing?.system_remarks || '',
          updated_by: updatedByVal,
          updated_at: now,
        };
        allRecords[key] = updatedRec;
        savedRecords.push(updatedRec);
        dbPayloads.push({
          id: key,
          user_id: rec.user_id,
          work_date: rec.date,
          status: normalizeDbAttendanceStatus(updatedRec.status),
          clock_in: toIstIsoTimestamp(rec.date, updatedRec.check_in),
          clock_out: toIstIsoTimestamp(rec.date, updatedRec.check_out),
          location: updatedRec.location,
          notes: updatedRec.notes,
          is_late: updatedRec.is_late,
          system_remarks: updatedRec.system_remarks,
          updated_by: updatedRec.updated_by,
          updated_at: now,
        });
      }

      await writeAllAttendanceRecords(allRecords);
      await upsertAttendanceRowsSafe(supabaseAdmin, dbPayloads);

      return NextResponse.json({ success: true, count: savedRecords.length, records: savedRecords });
    }

    // Single record update
    const {
      user_id,
      date,
      status,
      check_in,
      check_out,
      location,
      notes,
      project_id,
      updated_by,
      is_late,
      system_remarks,
      is_manual_override,
      preserve_existing_check_in,
    } = body;

    if (!user_id || !date) {
      return NextResponse.json(
        { success: false, error: 'user_id and date are required' },
        { status: 400 }
      );
    }

    const key = `${user_id}_${date}`;
    const existing = await resolveExistingAttendanceForKey(supabaseAdmin, allRecords, user_id, date);

    const updatedByVal = updated_by || 'hr_manager';
    const isManual = is_manual_override === true || isManualOverrideAuthor(updatedByVal);

    // If this comes from an auto-client login/presence guard (NOT an HR/CEO manual edit),
    // preserve both manual HR/CEO edits and the employee's first device login check-in.
    if (!isManual && existing && isManualOverrideAuthor(existing.updated_by)) {
      return NextResponse.json({
        success: true,
        preservedManualOverride: true,
        record: { id: key, user_id, date, ...existing },
      });
    }

    const shouldPreserveFirstCheckIn =
      !isManual &&
      (preserve_existing_check_in === true || isValidPunchTime(existing?.check_in));

    const resolvedCheckIn =
      shouldPreserveFirstCheckIn && isValidPunchTime(existing?.check_in)
        ? existing!.check_in!
        : check_in !== undefined
        ? check_in
        : existing?.check_in || '09:30 AM';

    const updated: AttendanceRecord = {
      id: key,
      user_id,
      date,
      status: status || existing?.status || 'present',
      check_in: resolvedCheckIn,
      check_out:
        check_out !== undefined ? check_out : existing?.check_out || '06:30 PM',
      location: location || existing?.location || 'Studio',
      project_id: project_id || existing?.project_id,
      notes: notes !== undefined ? notes : existing?.notes || '',
      is_late:
        shouldPreserveFirstCheckIn && existing?.is_late !== undefined
          ? existing.is_late
          : is_late ?? existing?.is_late ?? false,
      system_remarks: system_remarks || existing?.system_remarks || '',
      updated_at: now,
      updated_by: updatedByVal,
    };

    allRecords[key] = updated;
    await writeAllAttendanceRecords(allRecords);

    await upsertAttendanceRowsSafe(supabaseAdmin, [
      {
        id: key,
        user_id,
        work_date: date,
        status: normalizeDbAttendanceStatus(updated.status),
        clock_in: toIstIsoTimestamp(date, updated.check_in),
        clock_out: toIstIsoTimestamp(date, updated.check_out),
        location: updated.location,
        notes: updated.notes,
        is_late: updated.is_late,
        system_remarks: updated.system_remarks,
        updated_by: updated.updated_by,
        updated_at: now,
      },
    ]);

    return NextResponse.json({
      success: true,
      record: updated,
    });
  } catch (err: unknown) {
    console.error('Error saving attendance:', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to save attendance' },
      { status: 500 }
    );
  }
}
