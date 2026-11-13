import { NextRequest, NextResponse } from 'next/server';
import { readCloudJson, writeCloudJson } from '@/lib/cloudStorage';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import {
  formatAttendanceTime,
  normalizeAttendanceStatusCode,
} from '@/lib/leaveWorkflow';

export interface AttendanceRecord {
  id: string; // `${userId}_${dateStr}`
  user_id: string;
  date: string; // YYYY-MM-DD
  status: 'present' | 'site' | 'wfh' | 'half_day' | 'leave' | 'absent' | 'holiday' | 'ot';
  check_in?: string;
  check_out?: string;
  location?: string;
  project_id?: string;
  notes?: string;
  updated_at?: string;
  updated_by?: string;
}

const STORAGE_KEY = 'member_attendance.json';

function toDbStatusCode(status?: string): string {
  switch ((status || '').toLowerCase()) {
    case 'ot':
      return 'OT';
    case 'half_day':
      return 'H';
    case 'absent':
      return 'A';
    case 'leave':
      return 'L';
    default:
      return 'P';
  }
}

export async function readAllAttendanceRecords(): Promise<Record<string, AttendanceRecord>> {
  return readCloudJson<Record<string, AttendanceRecord>>(STORAGE_KEY, {});
}

export async function writeAllAttendanceRecords(data: Record<string, AttendanceRecord>): Promise<void> {
  return writeCloudJson(STORAGE_KEY, data);
}

// GET /api/hr/attendance?month=2026-10 or ?date=2026-10-27
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const month = searchParams.get('month'); // e.g., '2026-10'
    const date = searchParams.get('date');   // e.g., '2026-10-27'
    const userId = searchParams.get('userId');

    const supabaseAdmin = getSupabaseAdmin();
    let dbQuery = supabaseAdmin
      .from('attendance_records')
      .select('id, user_id, work_date, clock_in, clock_out, status, is_late, system_remarks, updated_at');

    if (month && /^\d{4}-\d{2}$/.test(month)) {
      const [y, m] = month.split('-').map(Number);
      const lastDay = new Date(y, m, 0).getDate();
      dbQuery = dbQuery
        .gte('work_date', `${month}-01`)
        .lte('work_date', `${month}-${String(lastDay).padStart(2, '0')}`);
    }
    if (date) {
      dbQuery = dbQuery.eq('work_date', date);
    }
    if (userId) {
      dbQuery = dbQuery.eq('user_id', userId);
    }

    const [allCloudRecords, dbRes] = await Promise.all([
      readAllAttendanceRecords(),
      dbQuery,
    ]);

    // Merge Supabase public.attendance_records as base, overlaid with manual cloudStorage adjustments
    const mergedMap: Record<string, AttendanceRecord> = {};

    (dbRes.data || []).forEach((row: any) => {
      const key = `${row.user_id}_${row.work_date}`;
      mergedMap[key] = {
        id: key,
        user_id: row.user_id,
        date: row.work_date,
        status: normalizeAttendanceStatusCode(row.status),
        check_in: formatAttendanceTime(row.clock_in) || undefined,
        check_out: formatAttendanceTime(row.clock_out) || undefined,
        location: 'Studio Headquarters',
        notes: row.system_remarks || (row.is_late ? 'Late check-in recorded' : 'Verified via System Login Activity'),
        updated_at: row.updated_at,
      };
    });

    Object.values(allCloudRecords).forEach((r) => {
      if (month && !r.date.startsWith(month)) return;
      if (date && r.date !== date) return;
      if (userId && r.user_id !== userId) return;
      const key = `${r.user_id}_${r.date}`;
      mergedMap[key] = {
        ...mergedMap[key],
        ...r,
        id: key,
      };
    });

    const records = Object.values(mergedMap);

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
// Body: single record { user_id, date, status, check_in, check_out, location, notes }
// or batch { records: AttendanceRecord[] }
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const allRecords = await readAllAttendanceRecords();
    const now = new Date().toISOString();
    const supabaseAdmin = getSupabaseAdmin();

    if (Array.isArray(body.records)) {
      for (const rec of body.records) {
        if (!rec.user_id || !rec.date) continue;
        const key = `${rec.user_id}_${rec.date}`;
        allRecords[key] = {
          ...allRecords[key],
          ...rec,
          id: key,
          status: rec.status || 'present',
          updated_at: now,
        };
      }
      await writeAllAttendanceRecords(allRecords);
      return NextResponse.json({ success: true, count: body.records.length });
    }

    const { user_id, date, status, check_in, check_out, location, notes, project_id, updated_by } = body;
    if (!user_id || !date) {
      return NextResponse.json(
        { success: false, error: 'user_id and date are required' },
        { status: 400 }
      );
    }

    const key = `${user_id}_${date}`;
    const existing = allRecords[key];
    const resolvedStatus = (status || existing?.status || 'present') as AttendanceRecord['status'];
    const isOff = resolvedStatus === 'absent' || resolvedStatus === 'leave' || resolvedStatus === 'holiday';

    const updated: AttendanceRecord = {
      id: key,
      user_id,
      date,
      status: resolvedStatus,
      check_in: isOff ? '—' : (check_in || existing?.check_in || '09:30 AM'),
      check_out: isOff ? '—' : (check_out || existing?.check_out || '06:30 PM'),
      location: location || existing?.location || 'Studio',
      project_id: project_id || existing?.project_id,
      notes: notes !== undefined ? notes : (existing?.notes || ''),
      updated_at: now,
      updated_by: updated_by || 'hr_manager',
    };

    allRecords[key] = updated;
    await writeAllAttendanceRecords(allRecords);

    // Sync status & remarks to public.attendance_records cleanly (non-blocking if DB row schema differs)
    try {
      const { data: existingDbRow } = await supabaseAdmin
        .from('attendance_records')
        .select('id')
        .eq('user_id', user_id)
        .eq('work_date', date)
        .maybeSingle();

      const dbStatus = toDbStatusCode(resolvedStatus);
      if (existingDbRow?.id) {
        await supabaseAdmin
          .from('attendance_records')
          .update({
            status: dbStatus,
            system_remarks: updated.notes || null,
            updated_at: now,
          })
          .eq('id', existingDbRow.id);
      } else {
        await supabaseAdmin.from('attendance_records').insert({
          user_id,
          work_date: date,
          status: dbStatus,
          clock_in: isOff ? null : now,
          clock_out: null,
          system_remarks: updated.notes || null,
          updated_at: now,
        });
      }
    } catch (syncErr) {
      console.warn('[API hr/attendance POST] DB sync notice:', syncErr);
    }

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
