import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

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

    const supabaseAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        auth: { autoRefreshToken: false, persistSession: false },
      }
    );

    const { data, error } = await supabaseAdmin
      .from('user_login_history')
      .insert({
        user_id,
        email: String(email).trim().toLowerCase(),
        full_name: full_name ? String(full_name).trim() : null,
        event_type,
        created_at: new Date().toISOString(),
      })
      .select()
      .maybeSingle();

    if (error) {
      console.error('[API log-event] Insert error:', error);
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, data });
  } catch (err: unknown) {
    console.error('[API log-event] Server error:', err);
    return NextResponse.json(
      { success: false, error: (err as Error)?.message || 'Internal server error' },
      { status: 500 }
    );
  }
}

