import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import fs from 'fs';
import path from 'path';

export interface EmployeeExtendedRecord {
  id: string;
  employee_id?: string;
  full_name: string;
  email: string;
  personal_email?: string;
  phone?: string;
  emergency_contact?: string;
  emergency_contact_name?: string;
  father_or_spouse_name?: string;
  department: string;
  designation?: string;
  role_title?: string;
  coa_registration_number?: string;
  date_of_birth?: string;
  joining_date?: string;
  contract_end_date?: string;
  employment_type?: string;
  employment_status?: string;
  work_location?: string;
  blood_group?: string;
  marital_status?: string;
  anniversary_date?: string;
  current_address?: string;
  permanent_address?: string;
  aadhar_number?: string;
  pan_number?: string;
  bank_name?: string;
  bank_account_number?: string;
  bank_ifsc_code?: string;
  uan_pf_number?: string;
  allocated_leaves_per_year?: number;
  leaves_taken?: number;
  is_active?: boolean;
  can_approve_budget?: boolean;
  can_advance_stage?: boolean;
  can_release_gfc?: boolean;
  can_log_blocker?: boolean;
  created_at?: string;
}

const DATA_DIR = path.join(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'employee_records.json');

export function ensureEmployeeDataFile() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify({}, null, 2), 'utf8');
  }
}

export function readAllEmployeeRecords(): Record<string, EmployeeExtendedRecord> {
  ensureEmployeeDataFile();
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    return JSON.parse(raw || '{}');
  } catch (e) {
    console.error('Error reading employee_records.json:', e);
    return {};
  }
}

export function writeAllEmployeeRecords(data: Record<string, EmployeeExtendedRecord>) {
  ensureEmployeeDataFile();
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf8');
}

export async function GET(req: NextRequest) {
  try {
    const supabaseAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      {
        auth: { autoRefreshToken: false, persistSession: false },
      }
    );

    // 1. Fetch live profiles from Supabase
    const { data: profiles, error } = await supabaseAdmin
      .from('user_profiles')
      .select('*')
      .order('created_at', { ascending: true });

    if (error) {
      console.error('Error fetching user_profiles:', error);
      return NextResponse.json({ success: false, error: error.message }, { status: 400 });
    }

    const extendedMap = readAllEmployeeRecords();

    // 2. Merge Supabase live data with extended JSON records
    const mergedList: EmployeeExtendedRecord[] = (profiles || []).map((prof: any, index: number) => {
      const ext = extendedMap[prof.id] || {};
      const fallbackEmpId = `ARC-${String(index + 1).padStart(3, '0')}`;

      return {
        ...ext,
        id: prof.id,
        employee_id: ext.employee_id || prof.employee_id || fallbackEmpId,
        full_name: prof.full_name || ext.full_name || '',
        email: prof.email || ext.email || '',
        phone: prof.phone || ext.phone || '',
        department: prof.department || ext.department || 'architecture',
        designation: prof.designation || ext.designation || '',
        role_title: prof.role_title || ext.role_title || '',
        work_location: prof.work_location || ext.work_location || 'studio',
        employment_type: prof.employment_type || ext.employment_type || 'full_time',
        employment_status: ext.employment_status || (prof.is_active ? 'active' : 'resigned'),
        coa_registration_number: prof.coa_registration_number || ext.coa_registration_number || '',
        joining_date: prof.joining_date || ext.joining_date || '',
        allocated_leaves_per_year: prof.allocated_leaves_per_year ?? ext.allocated_leaves_per_year ?? 18,
        leaves_taken: prof.leaves_taken ?? ext.leaves_taken ?? 0,
        is_active: prof.is_active ?? ext.is_active ?? true,
        can_approve_budget: prof.can_approve_budget ?? ext.can_approve_budget ?? false,
        can_advance_stage: prof.can_advance_stage ?? ext.can_advance_stage ?? false,
        can_release_gfc: prof.can_release_gfc ?? ext.can_release_gfc ?? false,
        can_log_blocker: prof.can_log_blocker ?? ext.can_log_blocker ?? true,
        created_at: prof.created_at || ext.created_at,
      };
    });

    // 3. Compute next employee code
    const existingCount = mergedList.length;
    const nextEmpCode = `ARC-${String(existingCount + 1).padStart(3, '0')}`;

    return NextResponse.json({
      success: true,
      employees: mergedList,
      nextEmpCode,
      totalCount: mergedList.length,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch employees';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const supabaseAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      {
        auth: { autoRefreshToken: false, persistSession: false },
      }
    );

    const body: EmployeeExtendedRecord = await req.json();
    const { id } = body;

    if (!id) {
      return NextResponse.json({ success: false, error: 'Employee ID is required' }, { status: 400 });
    }

    // Update user_profiles in Supabase
    const { error: sbError } = await supabaseAdmin
      .from('user_profiles')
      .update({
        full_name: body.full_name,
        phone: body.phone || null,
        department: body.department,
        designation: body.designation || null,
        role_title: body.role_title || null,
        employment_type: body.employment_type || 'full_time',
        work_location: body.work_location || 'studio',
        coa_registration_number: body.coa_registration_number || null,
        emergency_contact: body.emergency_contact || null,
        joining_date: body.joining_date || null,
        allocated_leaves_per_year: Number(body.allocated_leaves_per_year) || 18,
        is_active: body.is_active !== undefined ? body.is_active : true,
      })
      .eq('id', id);

    if (sbError) {
      console.warn('Supabase profile update warning:', sbError.message);
    }

    // Save extended attributes in employee_records.json
    const all = readAllEmployeeRecords();
    const existing = all[id] || {};
    all[id] = {
      ...existing,
      ...body,
      id,
    };
    writeAllEmployeeRecords(all);

    return NextResponse.json({ success: true, employee: all[id] });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to update employee';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
