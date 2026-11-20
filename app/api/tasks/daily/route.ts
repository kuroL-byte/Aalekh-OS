import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { dispatchMentionNotifications } from '@/lib/mentionNotifications';

export interface DailyTask {
  id: string;
  user_id: string;
  task_date: string; // YYYY-MM-DD
  title: string;
  priority: 'Normal' | 'High' | 'Urgent' | string;
  is_completed: boolean;
  completed_at?: string | null;
  created_at?: string;
  // Compatibility aliases
  task_text?: string;
  date_assigned?: string;
  category?: string;
  created_by?: string;
}

const getSupabaseAdmin = () => {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: { autoRefreshToken: false, persistSession: false },
    }
  );
};

export function getDefaultDailyTasks(): DailyTask[] {
  return [];
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get('userId');
    const date = searchParams.get('date') || new Date().toISOString().split('T')[0];

    if (!userId) {
      return NextResponse.json({ success: false, error: 'User ID is required' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('daily_tasks')
      .select('*')
      .eq('user_id', userId)
      .eq('task_date', date)
      .order('created_at', { ascending: true });

    if (error) {
      console.warn('Supabase daily_tasks fetch warning:', error);
      return NextResponse.json({
        success: true,
        tasks: [],
        date,
        totalCount: 0,
        completedCount: 0,
      });
    }

    const activeTasks: DailyTask[] = (data || []).map((t: any) => ({
      ...t,
      task_text: t.title || t.task_text,
      date_assigned: t.task_date || t.date_assigned,
    }));

    const completedCount = activeTasks.filter((t) => t.is_completed).length;

    return NextResponse.json({
      success: true,
      tasks: activeTasks,
      date,
      totalCount: activeTasks.length,
      completedCount,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch daily tasks';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      userId,
      title,
      task_text,
      priority = 'Normal',
      date,
      task_date,
      senderId,
      senderName,
      senderEmail,
      linkUrl,
      explicitRecipientIds,
    } = body;
    const finalTitle = (title || task_text || '').trim();

    if (!userId || !finalTitle) {
      return NextResponse.json({ success: false, error: 'User ID and task description are required' }, { status: 400 });
    }

    const targetDate = task_date || date || new Date().toISOString().split('T')[0];
    const supabase = getSupabaseAdmin();

    const formattedPriority =
      priority?.toLowerCase() === 'critical'
        ? 'Critical'
        : priority?.toLowerCase() === 'urgent'
        ? 'Urgent'
        : priority?.toLowerCase() === 'high'
        ? 'High'
        : 'Normal';

    const { data, error } = await supabase
      .from('daily_tasks')
      .insert([
        {
          user_id: userId,
          task_date: targetDate,
          title: finalTitle,
          priority: formattedPriority,
          is_completed: false,
        },
      ])
      .select()
      .single();

    if (error) {
      throw new Error(error.message);
    }

    const mappedTask: DailyTask = {
      ...data,
      task_text: data.title,
      date_assigned: data.task_date,
    };

    // Resolve @mentions & dispatch instant in-app + email notifications (non-blocking)
    let mentionResult = { notifiedCount: 0, notifiedNames: [] as string[], emailSentCount: 0 };
    try {
      let resolvedSenderName = senderName ? String(senderName).trim() : '';
      let resolvedSenderEmail = senderEmail ? String(senderEmail).trim() : '';
      const effectiveSenderId = senderId || userId;

      if (!resolvedSenderName && effectiveSenderId) {
        const { data: senderProf } = await supabase
          .from('user_profiles')
          .select('full_name, email')
          .eq('id', effectiveSenderId)
          .maybeSingle();
        resolvedSenderName = senderProf?.full_name || 'Studio Colleague';
        if (!resolvedSenderEmail) resolvedSenderEmail = senderProf?.email || '';
      }

      mentionResult = await dispatchMentionNotifications({
        supabaseAdmin: supabase,
        text: finalTitle,
        taskTitle: finalTitle,
        dueDate: targetDate,
        priority: formattedPriority,
        senderId: effectiveSenderId,
        senderName: resolvedSenderName || 'Studio Colleague',
        senderEmail: resolvedSenderEmail || undefined,
        linkUrl: linkUrl || '/dashboard',
        explicitRecipientIds: Array.isArray(explicitRecipientIds) ? explicitRecipientIds : [],
      });
    } catch (mentionErr) {
      console.warn('[API tasks/daily POST] Non-blocking mention dispatch notice:', mentionErr);
    }

    return NextResponse.json({ success: true, task: mappedTask, mentionResult });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to create task';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const { taskId, is_completed, title, task_text } = body;

    if (!taskId) {
      return NextResponse.json({ success: false, error: 'Task ID is required' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const updates: Record<string, any> = {};

    if (is_completed !== undefined) {
      updates.is_completed = is_completed;
      updates.completed_at = is_completed ? new Date().toISOString() : null;
    }

    if (title || task_text) {
      updates.title = (title || task_text).trim();
    }

    const { data, error } = await supabase
      .from('daily_tasks')
      .update(updates)
      .eq('id', taskId)
      .select()
      .single();

    if (error) {
      throw new Error(error.message);
    }

    const mappedTask: DailyTask = {
      ...data,
      task_text: data.title,
      date_assigned: data.task_date,
    };

    return NextResponse.json({ success: true, task: mappedTask });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to update task';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const taskId = searchParams.get('taskId');

    if (!taskId) {
      return NextResponse.json({ success: false, error: 'Task ID is required' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const { error } = await supabase.from('daily_tasks').delete().eq('id', taskId);

    if (error) {
      throw new Error(error.message);
    }

    return NextResponse.json({ success: true, message: 'Task deleted successfully' });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to delete task';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
