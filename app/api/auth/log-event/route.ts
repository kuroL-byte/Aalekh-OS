import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import {
  readAllAttendanceRecords,
  writeAllAttendanceRecords,
  AttendanceRecord,
} from '@/app/api/hr/attendance/route';
import { getStudioTodayDateStr } from '@/lib/leaveWorkflow';

/**
 * Helper to calculate IST hours and minutes
 */
function getIstTimeComponents(d: Date = new Date()) {
  const istParts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    minute: 'numeric',
    hour12: false,
  }).formatToParts(d);

  const hour = parseInt(istParts.find((p) => p.type === 'hour')?.value || '0', 10);
  const minute = parseInt(istParts.find((p) => p.type === 'minute')?.value || '0', 10);
  const totalMinutes = hour * 60 + minute;

  const time12Str = d.toLocaleTimeString('en-US', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

  return { hour, minute, totalMinutes, time12Str };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { user_id, email, full_name, event_type } = body;

    if (!user_id || !email || !event_type) {
      return NextResponse.json(
        { success: false, error: 'user_id, email, and event_type are required' },
        { status: 400 }
      );
    }

    if (!['LOGIN', 'LOGOUT'].includes(event_type)) {
      return NextResponse.json(
        { success: false, error: 'event_type must be either LOGIN or LOGOUT' },
        { status: 400 }
      );
    }

    const supabaseAdmin = getSupabaseAdmin();
    const now = new Date();
    const nowIso = now.toISOString();
    const todayStr = getStudioTodayDateStr();
    const { totalMinutes, time12Str } = getIstTimeComponents(now);

    // 1. Always record in public.user_login_history audit table
    const { data: logData, error: logErr } = await supabaseAdmin
      .from('user_login_history')
      .insert({
        user_id,
        email: String(email).trim().toLowerCase(),
        full_name: full_name ? String(full_name).trim() : null,
        event_type,
        created_at: nowIso,
      })
      .select()
      .maybeSingle();

    if (logErr) {
      console.warn('[API log-event] user_login_history insert warning:', logErr.message);
    }

    // 2. Fetch or update attendance ledgers
    const allCloudRecords = await readAllAttendanceRecords();
    const cloudKey = `${user_id}_${todayStr}`;
    const existingCloud = allCloudRecords[cloudKey];

    const { data: existingDbRow } = await supabaseAdmin
      .from('attendance_records')
      .select('id, status, clock_in, clock_out, system_remarks, is_late, late_count_in_month')
      .eq('user_id', user_id)
      .eq('work_date', todayStr)
      .maybeSingle();

    if (event_type === 'LOGIN') {
      // =========================================================================
      // RULE 1: Instant check-in upon sign-in for EVERY employee
      // =========================================================================
      const isLate = totalMinutes > 615; // 10:15 AM = 615 mins

      if (!existingDbRow) {
        // Query monthly late count
        const [year, month] = todayStr.split('-');
        const startOfMonth = `${year}-${month}-01`;
        const { data: monthLates } = await supabaseAdmin
          .from('attendance_records')
          .select('id')
          .eq('user_id', user_id)
          .eq('is_late', true)
          .gte('work_date', startOfMonth)
          .lte('work_date', todayStr);

        const lateCount = (monthLates?.length || 0) + (isLate ? 1 : 0);
        const initialStatus = isLate && lateCount >= 3 ? 'H' : 'P';
        const remark = isLate
          ? lateCount >= 3
            ? `Converted to Half Day (H): 3rd Late entry (>10:15 AM at ${time12Str})`
            : `Late entry logged at ${time12Str} (>10:15 AM). Late count: ${lateCount}/2 allowed.`
          : 'Instant check-in via Studio OS sign-in (On-Time)';

        await supabaseAdmin.from('attendance_records').insert({
          user_id,
          work_date: todayStr,
          clock_in: nowIso,
          clock_out: null,
          status: initialStatus,
          is_late: isLate,
          late_count_in_month: lateCount,
          system_remarks: remark,
          created_at: nowIso,
          updated_at: nowIso,
        });

        allCloudRecords[cloudKey] = {
          id: cloudKey,
          user_id,
          date: todayStr,
          status: initialStatus === 'H' ? 'half_day' : 'present',
          check_in: time12Str,
          check_out: '06:30 PM',
          location: 'Studio Headquarters',
          notes: remark,
          updated_at: nowIso,
        };
        await writeAllAttendanceRecords(allCloudRecords);
      } else {
        // Record already exists: confirm clock_in and ensure active status
        const currentDbStatus = (existingDbRow.status || '').toUpperCase().trim();
        const shouldReactivate = currentDbStatus === 'A' || currentDbStatus === 'ABSENT';
        const updatedStatus = shouldReactivate ? 'P' : currentDbStatus || 'P';

        await supabaseAdmin
          .from('attendance_records')
          .update({
            clock_in: existingDbRow.clock_in || nowIso,
            status: updatedStatus,
            updated_at: nowIso,
          })
          .eq('id', existingDbRow.id);

        allCloudRecords[cloudKey] = {
          ...existingCloud,
          id: cloudKey,
          user_id,
          date: todayStr,
          status: updatedStatus === 'H' ? 'half_day' : 'present',
          check_in: existingCloud?.check_in || time12Str,
          check_out: existingCloud?.check_out || '06:30 PM',
          location: existingCloud?.location || 'Studio Headquarters',
          notes: existingCloud?.notes || 'Active presence verified via Studio OS sign-in',
          updated_at: nowIso,
        };
        await writeAllAttendanceRecords(allCloudRecords);
      }

      return NextResponse.json({
        success: true,
        event_type: 'LOGIN',
        work_date: todayStr,
        check_in: time12Str,
        status: 'present',
        data: logData,
      });
    }

    if (event_type === 'LOGOUT') {
      // =========================================================================
      // RULE 2: Logout between 2:00 PM and 6:30 PM MUST be considered Half Day (H)
      // 2:00 PM = 14:00 = 840 mins
      // 6:30 PM = 18:30 = 1110 mins
      // =========================================================================
      const isBetween2PmAnd630Pm = totalMinutes >= 840 && totalMinutes < 1110;
      const isBefore2Pm = totalMinutes < 840;

      let targetStatus = 'P';
      let logoutRemark = '';

      if (isBetween2PmAnd630Pm) {
        targetStatus = 'H';
        logoutRemark = `Logged out at ${time12Str} (between 2:00 PM and 6:30 PM) - Converted to Half Day (H)`;
      } else if (isBefore2Pm) {
        targetStatus = 'H';
        logoutRemark = `Early departure logged out at ${time12Str} (before 2:00 PM) - Marked Half Day (H)`;
      } else {
        // Concluded at or after 6:30 PM (standard shift completion or overtime)
        targetStatus = existingDbRow?.status || 'P';
        logoutRemark = `Shift concluded at ${time12Str} (Post-06:30 PM)`;
      }

      const existingRemarks = existingDbRow?.system_remarks || '';
      const combinedRemarks = existingRemarks
        ? `${existingRemarks} | ${logoutRemark}`
        : logoutRemark;

      if (existingDbRow?.id) {
        await supabaseAdmin
          .from('attendance_records')
          .update({
            clock_out: nowIso,
            status: targetStatus,
            system_remarks: combinedRemarks,
            updated_at: nowIso,
          })
          .eq('id', existingDbRow.id);
      } else {
        // Edge case: User never had check-in created earlier today
        await supabaseAdmin.from('attendance_records').insert({
          user_id,
          work_date: todayStr,
          clock_in: nowIso,
          clock_out: nowIso,
          status: targetStatus,
          is_late: false,
          system_remarks: logoutRemark,
          created_at: nowIso,
          updated_at: nowIso,
        });
      }

      // Sync to cloud storage
      allCloudRecords[cloudKey] = {
        ...existingCloud,
        id: cloudKey,
        user_id,
        date: todayStr,
        status: targetStatus === 'H' ? 'half_day' : 'present',
        check_in: existingCloud?.check_in || '09:30 AM',
        check_out: time12Str,
        location: existingCloud?.location || 'Studio Headquarters',
        notes: combinedRemarks,
        updated_at: nowIso,
      };
      await writeAllAttendanceRecords(allCloudRecords);

      return NextResponse.json({
        success: true,
        event_type: 'LOGOUT',
        work_date: todayStr,
        check_out: time12Str,
        status: targetStatus === 'H' ? 'half_day' : 'present',
        is_half_day: targetStatus === 'H',
        remark: logoutRemark,
        data: logData,
      });
    }

    return NextResponse.json({ success: true, data: logData });
  } catch (err: unknown) {
    console.error('[API log-event] Server error:', err);
    return NextResponse.json(
      { success: false, error: (err as Error)?.message || 'Internal server error' },
      { status: 500 }
    );
  }
}
