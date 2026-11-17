import { NextRequest, NextResponse } from 'next/server';
import { readCloudJson, writeCloudJson } from '@/lib/cloudStorage';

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

    const allRecords = await readAllAttendanceRecords();
    let records = Object.values(allRecords);

    if (month) {
      records = records.filter((r) => r.date.startsWith(month));
    }
    if (date) {
      records = records.filter((r) => r.date === date);
    }
    if (userId) {
      records = records.filter((r) => r.user_id === userId);
    }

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

    if (Array.isArray(body.records)) {
      // Bulk update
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

    // Single record update
    const { user_id, date, status, check_in, check_out, location, notes, project_id, updated_by } = body;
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
      check_in: check_in || allRecords[key]?.check_in || '09:30 AM',
      check_out: check_out || allRecords[key]?.check_out || '06:30 PM',
      location: location || allRecords[key]?.location || 'Studio',
      project_id: project_id || allRecords[key]?.project_id,
      notes: notes !== undefined ? notes : (allRecords[key]?.notes || ''),
      updated_at: now,
      updated_by: updated_by || 'hr_manager',
    };

    allRecords[key] = updated;
    await writeAllAttendanceRecords(allRecords);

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
