import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { readAllEmployeeRecords, writeAllEmployeeRecords } from '@/app/api/hr/employees/route';
import { requireAuthorizedActor } from '@/lib/serverSessionAuth';

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuthorizedActor(req, {
      allowedDepartments: ['hr', 'admin'],
      allowExecutive: true,
    });
    if (auth.errorResponse) return auth.errorResponse;

    const supabaseAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      {
        auth: { autoRefreshToken: false, persistSession: false },
      }
    );

    const body = await req.json();
    const { id, mode = 'permanent', reason = '' } = body;

    if (!id) {
      return NextResponse.json({ success: false, error: 'Employee ID is required' }, { status: 400 });
    }

    // Get current employee info for confirmation
    const { data: userProf } = await supabaseAdmin
      .from('user_profiles')
      .select('id, full_name, email, department')
      .eq('id', id)
      .maybeSingle();

    // Permanent protection for Root Super Admin
    if (userProf?.department === 'super_admin' || userProf?.email === 'superadmin@archemist.com') {
      return NextResponse.json(
        {
          success: false,
          error: 'Root Super Admin account is permanently protected and cannot be deleted, deactivated, or offboarded.',
        },
        { status: 403 }
      );
    }

    const empName = userProf?.full_name || 'Staff Member';

    if (mode === 'deactivate') {
      // Deactivate & Offboard
      const { error: profError } = await supabaseAdmin
        .from('user_profiles')
        .update({ is_active: false })
        .eq('id', id);

      if (profError) {
        throw profError;
      }

      // Update in cloud employee records
      const all = await readAllEmployeeRecords();
      if (all[id]) {
        all[id].is_active = false;
        all[id].employment_status = 'resigned';
        if (reason) {
          (all[id] as any).offboard_reason = reason;
          (all[id] as any).offboard_date = new Date().toISOString().split('T')[0];
        }
        await writeAllEmployeeRecords(all);
      }

      return NextResponse.json({
        success: true,
        mode: 'deactivate',
        message: `${empName} has been deactivated and marked as offboarded. Historical audit records preserved.`,
      });
    }

    // Permanent Deletion
    // 1. Delete dependent leave requests
    await supabaseAdmin.from('leave_requests').delete().eq('user_id', id);

    // 2. Delete from user_profiles
    const { error: deleteProfError } = await supabaseAdmin
      .from('user_profiles')
      .delete()
      .eq('id', id);

    if (deleteProfError) {
      console.warn('user_profiles delete error:', deleteProfError.message);
    }

    // 3. Delete from Supabase Auth
    try {
      await supabaseAdmin.auth.admin.deleteUser(id);
    } catch (authErr: any) {
      console.warn('Auth admin deleteUser warning:', authErr?.message);
    }

    // 4. Remove from cloud employee records
    const all = await readAllEmployeeRecords();
    if (all[id]) {
      delete all[id];
      await writeAllEmployeeRecords(all);
    }

    return NextResponse.json({
      success: true,
      mode: 'permanent',
      message: `${empName} has been permanently removed from the studio roster and credentials revoked.`,
    });
  } catch (err: unknown) {
    console.error('Error deleting employee:', err);
    const msg = err instanceof Error ? err.message : 'Failed to delete employee';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
