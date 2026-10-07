import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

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
      phone,
      department,
      designation,
      role_title,
      allocated_leaves_per_year,
      can_approve_budget,
      can_advance_stage,
      can_release_gfc,
      can_log_blocker,
      default_password,
    } = body;

    const temporaryPassword = default_password || 'Archemist@123';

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
      },
    });

    if (authError) {
      return NextResponse.json({ error: authError.message }, { status: 400 });
    }

    const { error: profileError } = await supabaseAdmin
      .from('user_profiles')
      .upsert({
        id: authUser.user.id,
        full_name,
        email: email.toLowerCase().trim(),
        phone,
        department,
        designation,
        role_title,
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

    return NextResponse.json({
      success: true,
      userId: authUser.user.id,
      temporaryPassword,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Internal Server Error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}