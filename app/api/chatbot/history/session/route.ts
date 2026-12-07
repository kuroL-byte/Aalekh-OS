import { NextResponse } from 'next/server';
import { requireChatbotEmployee } from '@/lib/chatbot/supabaseServer';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  let bodyEmail: string | null = null;
  try {
    const cloned = request.clone();
    const body = await cloned.json().catch(() => ({}));
    if (typeof body?.email === 'string') bodyEmail = body.email;
  } catch {
    // ignore body parse errors here
  }

  const { employee, supabase, errorResponse } = await requireChatbotEmployee(
    request,
    bodyEmail
  );
  if (errorResponse || !employee || !supabase) return errorResponse!;

  try {
    const now = new Date().toISOString();
    const { data, error } = await supabase
      .from('chatbot_sessions')
      .insert({
        user_id: employee.id,
        title: 'New Conversation',
        created_at: now,
        updated_at: now,
      })
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    return NextResponse.json({ session: data, employee });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Could not create chat.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
