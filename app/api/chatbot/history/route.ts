import { NextResponse } from 'next/server';
import { requireChatbotEmployee } from '@/lib/chatbot/supabaseServer';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const email = new URL(request.url).searchParams.get('email');
  const { employee, supabase, errorResponse } = await requireChatbotEmployee(
    request,
    email
  );
  if (errorResponse || !employee || !supabase) return errorResponse!;

  try {
    const { data, error } = await supabase
      .from('chatbot_sessions')
      .select('*')
      .eq('user_id', employee.id)
      .order('updated_at', { ascending: false });

    if (error) throw new Error(error.message);
    return NextResponse.json({ sessions: data || [], employee });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'History unavailable.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
