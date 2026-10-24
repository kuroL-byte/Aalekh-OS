import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { readAllEmployeeRecords, writeAllEmployeeRecords } from '@/app/api/hr/employees/route';
import { getDefaultDailyTasks, readAllDailyTasks, writeAllDailyTasks } from '@/app/api/tasks/daily/route';

export async function POST(req: Request) {
  try {
    const supabaseAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );

    const body = await req.json();
    const {
      full_name,
      email,
      personal_email,
      phone,
      department,
      designation,
      role_title,
      employee_id,
      employment_type,
      employment_status,
      work_location,
      coa_registration_number,
      emergency_contact,
      emergency_contact_name,
      father_or_spouse_name,
      date_of_birth,
      joining_date,
      blood_group,
      marital_status,
      anniversary_date,
      current_address,
      permanent_address,
      aadhar_number,
      pan_number,
      bank_name,
      bank_account_number,
      bank_ifsc_code,
      uan_pf_number,
      allocated_leaves_per_year,
      can_approve_budget,
      can_advance_stage,
      can_release_gfc,
      can_log_blocker,
      default_password,
    } = body;

    const temporaryPassword = default_password || 'Archemist@123';

    // 1. Create auth user in Supabase (or link existing if email already registered)
    let userId: string;
    const { data: authUser, error: authError } = await supabaseAdmin.auth.admin.createUser({
      email: email.toLowerCase().trim(),
      password: temporaryPassword,
      email_confirm: true,
      user_metadata: {
        full_name,
        department,
        designation,
        role_title,
        phone,
        employment_type: employment_type || 'full_time',
        work_location: work_location || 'studio',
      },
    });

    if (authError) {
      const isAlreadyRegistered =
        authError.message.toLowerCase().includes('already been registered') ||
        authError.message.toLowerCase().includes('already registered') ||
        authError.message.toLowerCase().includes('already in use');

      if (isAlreadyRegistered) {
        // Fetch existing auth users to find the matching user ID
        const { data: listData, error: listError } = await supabaseAdmin.auth.admin.listUsers();
        if (listError) {
          return NextResponse.json({ error: `User exists but lookup failed: ${listError.message}` }, { status: 400 });
        }

        const existingUser = listData?.users?.find(
          (u) => u.email?.toLowerCase().trim() === email.toLowerCase().trim()
        );

        if (!existingUser) {
          return NextResponse.json({ error: authError.message }, { status: 400 });
        }

        userId = existingUser.id;

        // Update existing user credentials and metadata
        await supabaseAdmin.auth.admin.updateUserById(userId, {
          password: temporaryPassword,
          user_metadata: {
            full_name,
            department,
            designation,
            role_title,
            phone,
            employment_type: employment_type || 'full_time',
            work_location: work_location || 'studio',
          },
        });
      } else {
        return NextResponse.json({ error: authError.message }, { status: 400 });
      }
    } else {
      userId = authUser.user.id;
    }

    // 2. Upsert into user_profiles in Supabase
    const { error: profileError } = await supabaseAdmin
      .from('user_profiles')
      .upsert({
        id: userId,
        full_name,
        email: email.toLowerCase().trim(),
        phone: phone || null,
        department,
        designation: designation || null,
        role_title: role_title || null,
        employment_type: employment_type || 'full_time',
        work_location: work_location || 'studio',
        coa_registration_number: coa_registration_number || null,
        emergency_contact: emergency_contact || null,
        joining_date: joining_date || new Date().toISOString().split('T')[0],
        allocated_leaves_per_year: Number(allocated_leaves_per_year) || 18,
        leaves_taken: 0,
        can_approve_budget: !!can_approve_budget,
        can_advance_stage: !!can_advance_stage,
        can_release_gfc: !!can_release_gfc,
        can_log_blocker: can_log_blocker !== undefined ? can_log_blocker : true,
        is_active: true,
      });

    if (profileError) {
      return NextResponse.json({ error: profileError.message }, { status: 400 });
    }

    // 3. Persist all 30+ extended fields into cloud employee records
    const all = await readAllEmployeeRecords();
    const existingCount = Object.keys(all).length;
    const computedEmpId = employee_id || `ARC-${String(existingCount + 1).padStart(3, '0')}`;

    all[userId] = {
      id: userId,
      employee_id: computedEmpId,
      full_name,
      email: email.toLowerCase().trim(),
      personal_email: personal_email || '',
      phone: phone || '',
      emergency_contact: emergency_contact || '',
      emergency_contact_name: emergency_contact_name || '',
      father_or_spouse_name: father_or_spouse_name || '',
      department,
      designation: designation || '',
      role_title: role_title || '',
      coa_registration_number: coa_registration_number || '',
      date_of_birth: date_of_birth || '',
      joining_date: joining_date || new Date().toISOString().split('T')[0],
      employment_type: employment_type || 'full_time',
      employment_status: employment_status || 'active',
      work_location: work_location || 'studio',
      blood_group: blood_group || 'O+',
      marital_status: marital_status || 'single',
      anniversary_date: anniversary_date || '',
      current_address: current_address || '',
      permanent_address: permanent_address || '',
      aadhar_number: aadhar_number || '',
      pan_number: pan_number || '',
      bank_name: bank_name || '',
      bank_account_number: bank_account_number || '',
      bank_ifsc_code: bank_ifsc_code || '',
      uan_pf_number: uan_pf_number || '',
      allocated_leaves_per_year: Number(allocated_leaves_per_year) || 18,
      leaves_taken: 0,
      is_active: true,
      can_approve_budget: !!can_approve_budget,
      can_advance_stage: !!can_advance_stage,
      can_release_gfc: !!can_release_gfc,
      can_log_blocker: can_log_blocker !== undefined ? can_log_blocker : true,
      created_at: new Date().toISOString(),
    };

    await writeAllEmployeeRecords(all);

    // Auto-provision initial daily tasks for new personnel
    try {
      const todayStr = new Date().toISOString().split('T')[0];
      const allTasks = await readAllDailyTasks();
      const defaultTasks = getDefaultDailyTasks(userId, department, todayStr);
      allTasks[userId] = defaultTasks;
      await writeAllDailyTasks(allTasks);
    } catch (taskErr) {
      console.warn('Daily tasks auto-provision warning for new employee:', taskErr);
    }

    return NextResponse.json({
      success: true,
      userId,
      employee_id: computedEmpId,
      temporaryPassword,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Internal Server Error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}