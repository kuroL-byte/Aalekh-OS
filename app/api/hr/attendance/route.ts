import { NextRequest, NextResponse } from 'next/server';
import { readCloudJson, writeCloudJson } from '@/lib/cloudStorage';
import { createClient } from '@supabase/supabase-js';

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
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-service-key',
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

// GET /api/hr/attendance?month=2026-10 or ?date=2026-10-27
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const month = searchParams.get('month'); // e.g., '2026-11'
    const date = searchParams.get('date');   // e.g., '2026-11-14'
    const userId = searchParams.get('userId');

    // 1. Fetch from database first for real-time live attendance
    const supabaseAdmin = getSupabaseAdmin();
    let dbQuery = supabaseAdmin.from('attendance_records').select('*');

    if (month) {
      dbQuery = dbQuery.gte('work_date', `${month}-01`).lte('work_date', `${month}-31`);
    }
    if (date) {
      dbQuery = dbQuery.eq('work_date', date);
    }
    if (userId) {
      dbQuery = dbQuery.eq('user_id', userId);
    }

    const { data: dbRecords, error: dbError } = await dbQuery.order('work_date', { ascending: true });

    // 2. Read local fallback store
    const allLocalRecords = await readAllAttendanceRecords();
    let localRecords = Object.values(allLocalRecords);

    if (month) localRecords = localRecords.filter((r) => r.date.startsWith(month));
    if (date) localRecords = localRecords.filter((r) => r.date === date);
    if (userId) localRecords = localRecords.filter((r) => r.user_id === userId);

    // Merge database records with local records (database takes priority for real-time accuracy)
    const mergedMap = new Map<string, AttendanceRecord>();

    localRecords.forEach((lr) => {
      mergedMap.set(`${lr.user_id}_${lr.date}`, lr);
    });

    if (!dbError && dbRecords && dbRecords.length > 0) {
      dbRecords.forEach((dbr: any) => {
        const key = `${dbr.user_id}_${dbr.work_date}`;
        const existing = mergedMap.get(key);
        mergedMap.set(key, {
          id: key,
          user_id: dbr.user_id,
          date: dbr.work_date,
          status: (dbr.status || 'present').toLowerCase(),
          check_in: dbr.clock_in || existing?.check_in,
          check_out: dbr.clock_out || existing?.check_out,
          location: dbr.location || existing?.location || 'Studio',
          project_id: dbr.project_id || existing?.project_id,
          is_late: dbr.is_late ?? existing?.is_late ?? false,
          system_remarks: dbr.system_remarks || existing?.system_remarks || '',
          notes: dbr.notes || existing?.notes || '',
          updated_at: dbr.updated_at || existing?.updated_at,
          updated_by: dbr.updated_by || existing?.updated_by || 'system',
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
      // Bulk update (HR adjusting multiple/all staff punches)
      const dbPayloads: any[] = [];
      for (const rec of body.records) {
        if (!rec.user_id || !rec.date) continue;
        const key = `${rec.user_id}_${rec.date}`;
        const updatedRec: AttendanceRecord = {
          ...allRecords[key],
          ...rec,
          id: key,
          status: rec.status || 'present',
          check_in: rec.check_in !== undefined ? rec.check_in : (allRecords[key]?.check_in || '09:30 AM'),
          check_out: rec.check_out !== undefined ? rec.check_out : (allRecords[key]?.check_out || '06:30 PM'),
          location: rec.location || allRecords[key]?.location || 'Studio',
          notes: rec.notes !== undefined ? rec.notes : (allRecords[key]?.notes || ''),
          is_late: rec.is_late ?? allRecords[key]?.is_late ?? false,
          system_remarks: rec.system_remarks || allRecords[key]?.system_remarks || '',
          updated_by: rec.updated_by || body.updated_by || 'hr_manager',
          updated_at: now,
        };
        allRecords[key] = updatedRec;
        dbPayloads.push({
          id: key,
          user_id: rec.user_id,
          work_date: rec.date,
          status: (updatedRec.status || 'present').toUpperCase(),
          clock_in: updatedRec.check_in,
          clock_out: updatedRec.check_out,
          location: updatedRec.location,
          notes: updatedRec.notes,
          is_late: updatedRec.is_late,
          system_remarks: updatedRec.system_remarks,
          updated_at: now,
        });
      }
      await writeAllAttendanceRecords(allRecords);

      if (dbPayloads.length > 0) {
        try {
          await supabaseAdmin.from('attendance_records').upsert(dbPayloads, { onConflict: 'id' });
        } catch (dbErr) {
          console.warn('[attendance API] Bulk DB upsert notice:', dbErr);
        }
      }

      return NextResponse.json({ success: true, count: dbPayloads.length, records: dbPayloads });
    }

    // Single record update
    const { user_id, date, status, check_in, check_out, location, notes, project_id, updated_by, is_late, system_remarks } = body;
    if (!user_id || !date) {
      return NextResponse.json(
        { success: false, error: 'user_id and date are required' },
        { status: 400 }
      );
    }

    const key = `${user_id}_${date}`;
    const updated: AttendanceRecord = {
      id: key,
      user_id,
      date,
      status: status || 'present',
      check_in: check_in !== undefined ? check_in : (allRecords[key]?.check_in || '09:30 AM'),
      check_out: check_out !== undefined ? check_out : (allRecords[key]?.check_out || '06:30 PM'),
      location: location || allRecords[key]?.location || 'Studio',
      project_id: project_id || allRecords[key]?.project_id,
      notes: notes !== undefined ? notes : (allRecords[key]?.notes || ''),
      is_late: is_late ?? allRecords[key]?.is_late ?? false,
      system_remarks: system_remarks || allRecords[key]?.system_remarks || '',
      updated_at: now,
      updated_by: updated_by || 'hr_manager',
    };

    allRecords[key] = updated;
    await writeAllAttendanceRecords(allRecords);

    // Upsert into Supabase attendance_records to trigger Realtime CDC
    try {
      await supabaseAdmin.from('attendance_records').upsert(
        {
          id: key,
          user_id,
          work_date: date,
          status: (status || 'present').toUpperCase(),
          clock_in: updated.check_in,
          clock_out: updated.check_out,
          location: updated.location,
          notes: updated.notes,
          is_late: updated.is_late,
          system_remarks: updated.system_remarks,
          updated_at: now,
        },
        { onConflict: 'id' }
      );
    } catch (dbErr) {
      console.warn('[attendance API] DB upsert notice:', dbErr);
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
