import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { readCloudJson, writeCloudJson } from '@/lib/cloudStorage';
import { TargetModule } from '@/lib/csvParser';
import { syncCeoRowToProjects } from '@/lib/projectSync';
import { normalizeDbAttendanceStatus, toIstIsoTimestamp } from '@/lib/shiftGovernance';
import { requireAuthorizedActor } from '@/lib/serverSessionAuth';

const getSupabaseAdmin = () => {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      auth: { autoRefreshToken: false, persistSession: false },
    }
  );
};

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthorizedActor(req, {
      allowedDepartments: ['hr', 'admin', 'finance'],
      allowExecutive: true,
    });
    if (auth.errorResponse) return auth.errorResponse;

    const fs = await import('fs');
    const path = await import('path');
    const filePath = path.join(process.cwd(), 'data', 'studio_master_pipeline.csv');
    if (fs.existsSync(filePath)) {
      const csvText = fs.readFileSync(filePath, 'utf8');
      return new NextResponse(csvText, {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="studio_master_pipeline.csv"',
        },
      });
    }
    return NextResponse.json({ success: false, error: 'Master pipeline CSV file not found on server.' }, { status: 404 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuthorizedActor(req, {
      allowedDepartments: ['hr', 'admin', 'finance'],
      allowExecutive: true,
    });
    if (auth.errorResponse) return auth.errorResponse;

    const body = await req.json();
    const { target, rows, importedBy, mode } = body as {
      target: TargetModule;
      rows: any[];
      importedBy?: string;
      mode?: 'upsert' | 'insert_only';
    };

    if (!target) {
      return NextResponse.json({ success: false, error: 'Target module is required.' }, { status: 400 });
    }

    if (!Array.isArray(rows) || rows.length === 0) {
      return NextResponse.json({ success: false, error: 'No data rows provided for import.' }, { status: 400 });
    }

    const supabaseAdmin = getSupabaseAdmin();

    // -------------------------------------------------------------------------
    // 1. Projects Matrix (ceo_pipeline_projects + project_details.json)
    // -------------------------------------------------------------------------
    if (target === 'ceo_pipeline_projects') {
      const { data: existingData, error: fetchErr } = await supabaseAdmin
        .from('ceo_pipeline_projects')
        .select('id, sr_no, project_name, company_name');

      if (fetchErr) {
        console.error('[CSV Import] Error fetching existing projects:', fetchErr);
      }

      const existingProjects = existingData || [];
      const srNoMap = new Map<string, any>();
      const nameMap = new Map<string, any>();

      existingProjects.forEach((p) => {
        if (p.sr_no) {
          srNoMap.set(p.sr_no.toLowerCase().trim(), p);
        }
        if (p.project_name) {
          nameMap.set(p.project_name.toLowerCase().trim(), p);
        }
      });

      let insertedCount = 0;
      let updatedCount = 0;
      const assignedIdMap = new Map<any, string>();
      const payloads: any[] = [];

      for (const row of rows) {
        if (!row.project_name) continue;

        const cleanSrNo = (row.sr_no || '').toLowerCase().trim();
        const cleanName = row.project_name.toLowerCase().trim();

        let matched = null;
        if (cleanSrNo && srNoMap.has(cleanSrNo)) {
          matched = srNoMap.get(cleanSrNo);
        } else if (nameMap.has(cleanName)) {
          matched = nameMap.get(cleanName);
        } else {
          // Check substring / fuzzy matching
          for (const [existingName, p] of nameMap.entries()) {
            if (cleanName.includes(existingName) || existingName.includes(cleanName)) {
              matched = p;
              break;
            }
          }
        }

        let projectId: string;
        if (matched && mode !== 'insert_only') {
          projectId = matched.id;
          updatedCount++;
        } else {
          projectId = crypto.randomUUID();
          insertedCount++;
        }

        assignedIdMap.set(row, projectId);

        payloads.push({
          id: projectId,
          sr_no: row.sr_no || '',
          project_name: row.project_name,
          company_name: row.company_name || 'Archemist Studio',
          referred_by: row.referred_by || '',
          probability: row.probability || 'Medium',
          priority: row.priority || 'Important',
          status: row.status || 'ENQ',
          typology: row.typology || 'Turnkey',
          ticket_size: typeof row.ticket_size === 'number' ? row.ticket_size : 0,
          project_owner: row.project_owner || 'Unassigned',
          team: row.team || row.project_owner || '',
          team_value: typeof row.team_value === 'number' ? row.team_value : 0,
          updated_at: new Date().toISOString(),
        });
      }

      // Upsert into Supabase in batches of 50
      const BATCH_SIZE = 50;
      for (let i = 0; i < payloads.length; i += BATCH_SIZE) {
        const batch = payloads.slice(i, i + BATCH_SIZE);
        const { error: upsertErr } = await supabaseAdmin
          .from('ceo_pipeline_projects')
          .upsert(batch, { onConflict: 'id' });

        if (upsertErr) {
          console.error('[CSV Import] Batch upsert error:', upsertErr);
          return NextResponse.json({ success: false, error: upsertErr.message }, { status: 500 });
        }
      }

      // Mirror all imported CEO matrix commissions into public.projects
      for (const pRow of payloads) {
        await syncCeoRowToProjects(supabaseAdmin, pRow);
      }

      // Synchronize extended metadata to project_details.json in cloud storage
      try {
        const detailsMap = await readCloudJson<Record<string, any>>('project_details.json', {});
        let detailsChanged = false;

        for (const row of rows) {
          const pId = assignedIdMap.get(row);
          if (!pId) continue;

          if (row.notes || row.next_move || row.notes_blocker || row.team || row.md_intervention || row.cash_requirement) {
            const existing = detailsMap[pId] || { id: pId };
            detailsMap[pId] = {
              ...existing,
              id: pId,
              notes: row.notes || existing.notes || '',
              next_steps: row.next_move || existing.next_steps || '',
              principal_architect: row.project_owner || existing.principal_architect || '',
              team_members: row.team
                ? row.team.split(',').map((s: string) => s.trim()).filter(Boolean)
                : existing.team_members || [],
              meeting_notes: row.notes_blocker
                ? `Blocker: ${row.notes_blocker}`
                : existing.meeting_notes || '',
              updated_at: new Date().toISOString(),
              updated_by: importedBy || 'csv_sync_engine',
            };
            detailsChanged = true;
          }
        }

        if (detailsChanged) {
          await writeCloudJson('project_details.json', detailsMap);
        }
      } catch (extErr) {
        console.warn('[CSV Import] Extended metadata sync warning:', extErr);
      }

      return NextResponse.json({
        success: true,
        target,
        total: payloads.length,
        inserted: insertedCount,
        updated: updatedCount,
        message: `Successfully processed ${payloads.length} projects (${insertedCount} inserted, ${updatedCount} updated).`,
      });
    }

    // -------------------------------------------------------------------------
    // 2. Staff Profiles (user_profiles + employee_records.json)
    // -------------------------------------------------------------------------
    if (target === 'user_profiles') {
      const { data: existingProfiles } = await supabaseAdmin
        .from('user_profiles')
        .select('id, email, full_name');

      const emailMap = new Map<string, any>();
      (existingProfiles || []).forEach((u) => {
        if (u.email) emailMap.set(u.email.toLowerCase().trim(), u);
      });

      let insertedCount = 0;
      let updatedCount = 0;
      const assignedUserMap = new Map<any, string>();
      const payloads: any[] = [];

      for (const row of rows) {
        if (!row.email && !row.full_name) continue;
        const cleanEmail = (row.email || '').toLowerCase().trim();
        const matched = emailMap.get(cleanEmail);

        let userId: string;
        if (matched) {
          userId = matched.id;
          updatedCount++;
        } else {
          userId = crypto.randomUUID();
          insertedCount++;
        }

        assignedUserMap.set(row, userId);

        payloads.push({
          id: userId,
          full_name: row.full_name,
          email: row.email,
          phone: row.phone || null,
          department: row.department || 'architecture',
          designation: row.designation || 'Architect',
          employment_type: row.employment_type || 'full_time',
          work_location: row.work_location || 'studio',
          base_monthly_salary: typeof row.base_monthly_salary === 'number' ? row.base_monthly_salary : 0,
          hourly_ot_rate: typeof row.hourly_ot_rate === 'number' ? row.hourly_ot_rate : 0,
          allocated_leaves_per_year: typeof row.allocated_leaves_per_year === 'number' ? row.allocated_leaves_per_year : 18,
          joining_date: row.joining_date || new Date().toISOString().split('T')[0],
          is_active: row.is_active ?? true,
          updated_at: new Date().toISOString(),
        });
      }

      const { error: upsertErr } = await supabaseAdmin
        .from('user_profiles')
        .upsert(payloads, { onConflict: 'email' });

      if (upsertErr) {
        console.error('[CSV Import] Staff upsert error:', upsertErr);
        return NextResponse.json({ success: false, error: upsertErr.message }, { status: 500 });
      }

      // Sync extended employee records to employee_records.json
      try {
        const empRecords = await readCloudJson<Record<string, any>>('employee_records.json', {});
        rows.forEach((row) => {
          const uId = assignedUserMap.get(row);
          if (!uId) return;
          const existing = empRecords[uId] || { id: uId };
          empRecords[uId] = {
            ...existing,
            id: uId,
            employee_id: row.employee_id || existing.employee_id,
            full_name: row.full_name || existing.full_name,
            email: row.email || existing.email,
            phone: row.phone || existing.phone,
            emergency_contact: row.emergency_contact || existing.emergency_contact,
            bank_name: row.bank_name || existing.bank_name,
            bank_account_number: row.bank_account_number || existing.bank_account_number,
            bank_ifsc_code: row.bank_ifsc_code || existing.bank_ifsc_code,
            pan_number: row.pan_number || existing.pan_number,
            aadhar_number: row.aadhar_number || existing.aadhar_number,
            updated_at: new Date().toISOString(),
          };
        });
        await writeCloudJson('employee_records.json', empRecords);
      } catch (err) {
        console.warn('[CSV Import] Extended staff sync warning:', err);
      }

      return NextResponse.json({
        success: true,
        target,
        total: payloads.length,
        inserted: insertedCount,
        updated: updatedCount,
        message: `Successfully synchronized ${payloads.length} staff profiles (${insertedCount} new, ${updatedCount} updated).`,
      });
    }

    // -------------------------------------------------------------------------
    // 3. Attendance Records (attendance_records + member_attendance.json)
    // -------------------------------------------------------------------------
    if (target === 'attendance_records') {
      const { data: users } = await supabaseAdmin
        .from('user_profiles')
        .select('id, email, full_name');

      const userLookup = new Map<string, string>();
      (users || []).forEach((u) => {
        if (u.id) userLookup.set(u.id, u.id);
        if (u.email) userLookup.set(u.email.toLowerCase().trim(), u.id);
        if (u.full_name) userLookup.set(u.full_name.toLowerCase().trim(), u.id);
      });

      const attendanceCloud = await readCloudJson<Record<string, any>>('member_attendance.json', {});
      const tablePayloads: any[] = [];
      let processed = 0;

      for (const row of rows) {
        let uId = row.user_id;
        if (!uId && row.email) uId = userLookup.get(row.email.toLowerCase().trim());
        if (!uId && row.full_name) uId = userLookup.get(row.full_name.toLowerCase().trim());

        if (!uId) continue; // skip unresolvable user

        const workDate = row.work_date || row.date || new Date().toISOString().split('T')[0];
        const compositeKey = `${uId}_${workDate}`;

        attendanceCloud[compositeKey] = {
          id: compositeKey,
          user_id: uId,
          date: workDate,
          status: row.status || 'present',
          check_in: row.clock_in || row.check_in || '09:30',
          check_out: row.clock_out || row.check_out || '18:30',
          location: row.location || 'Studio',
          notes: row.system_remarks || row.notes || '',
          updated_at: new Date().toISOString(),
          updated_by: importedBy || 'csv_sync_engine',
        };

        tablePayloads.push({
          id: compositeKey,
          user_id: uId,
          work_date: workDate,
          clock_in: toIstIsoTimestamp(workDate, row.clock_in || row.check_in || '09:30'),
          clock_out: toIstIsoTimestamp(workDate, row.clock_out || row.check_out || '18:30'),
          status: normalizeDbAttendanceStatus(row.status),
          is_late: false,
          system_remarks: row.system_remarks || row.notes || '',
          updated_at: new Date().toISOString(),
        });

        processed++;
      }

      await writeCloudJson('member_attendance.json', attendanceCloud);

      // Upsert into Supabase attendance_records table
      if (tablePayloads.length > 0) {
        try {
          const { error: attErr } = await supabaseAdmin
            .from('attendance_records')
            .upsert(tablePayloads, { onConflict: 'id' });
          if (attErr) {
            console.warn('[CSV Import] Attendance DB upsert notice:', attErr.message);
          }
        } catch (dbErr) {
          console.warn('[CSV Import] Attendance DB table error:', dbErr);
        }
      }

      return NextResponse.json({
        success: true,
        target,
        total: processed,
        message: `Successfully recorded ${processed} attendance entries.`,
      });
    }

    // -------------------------------------------------------------------------
    // 4. Payroll Records (payroll_records + payroll_records.json)
    // -------------------------------------------------------------------------
    if (target === 'payroll_records') {
      const { data: users } = await supabaseAdmin
        .from('user_profiles')
        .select('id, email, full_name');

      const userLookup = new Map<string, string>();
      (users || []).forEach((u) => {
        if (u.id) userLookup.set(u.id, u.id);
        if (u.email) userLookup.set(u.email.toLowerCase().trim(), u.id);
        if (u.full_name) userLookup.set(u.full_name.toLowerCase().trim(), u.id);
      });

      const payrollCloud = await readCloudJson<Record<string, any>>('payroll_records.json', {});
      const tablePayloads: any[] = [];
      let processed = 0;

      for (const row of rows) {
        let uId = row.user_id;
        if (!uId && row.email) uId = userLookup.get(row.email.toLowerCase().trim());
        if (!uId && row.full_name) uId = userLookup.get(row.full_name.toLowerCase().trim());

        if (!uId) continue;

        const pMonth = row.payroll_month || (new Date().getMonth() + 1);
        const pYear = row.payroll_year || new Date().getFullYear();
        const compositeKey = `${uId}_${pYear}_${pMonth}`;

        const record = {
          id: compositeKey,
          user_id: uId,
          payroll_month: pMonth,
          payroll_year: pYear,
          present_days: typeof row.present_days === 'number' ? row.present_days : 25,
          half_days: typeof row.half_days === 'number' ? row.half_days : 0,
          absent_days: typeof row.absent_days === 'number' ? row.absent_days : 0,
          paid_leaves: typeof row.paid_leaves === 'number' ? row.paid_leaves : 0,
          overtime_hours: typeof row.overtime_hours === 'number' ? row.overtime_hours : 0,
          late_penalties_count: 0,
          base_salary: typeof row.base_salary === 'number' ? row.base_salary : 0,
          ot_bonus_amount: typeof row.ot_bonus_amount === 'number' ? row.ot_bonus_amount : 0,
          deductions_amount: typeof row.deductions_amount === 'number' ? row.deductions_amount : 0,
          net_payable: typeof row.net_payable === 'number' ? row.net_payable : 0,
          status: row.status || 'DRAFT',
          updated_at: new Date().toISOString(),
        };

        payrollCloud[compositeKey] = record;
        tablePayloads.push(record);
        processed++;
      }

      await writeCloudJson('payroll_records.json', payrollCloud);

      if (tablePayloads.length > 0) {
        try {
          const { error: payErr } = await supabaseAdmin
            .from('payroll_records')
            .upsert(tablePayloads, { onConflict: 'id' });
          if (payErr) {
            console.warn('[CSV Import] Payroll DB upsert notice:', payErr.message);
          }
        } catch (dbErr) {
          console.warn('[CSV Import] Payroll DB error:', dbErr);
        }
      }

      return NextResponse.json({
        success: true,
        target,
        total: processed,
        message: `Successfully synchronized ${processed} payroll ledger records.`,
      });
    }

    return NextResponse.json({ success: false, error: `Unsupported target module: ${target}` }, { status: 400 });
  } catch (error: any) {
    console.error('[CSV Import API] Unexpected server error:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Internal server error during CSV synchronization.' },
      { status: 500 }
    );
  }
}
