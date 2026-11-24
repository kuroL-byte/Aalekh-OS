import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import fs from 'fs';
import path from 'path';
import { dispatchMentionNotifications } from '@/lib/mentionNotifications';

export const dynamic = 'force-dynamic';

export type DailyTaskStatus = 'pending' | 'wip' | 'completed';

export interface DailySubtask {
  id: string;
  title: string;
  is_completed: boolean;
  created_at: string;
  completed_at?: string | null;
}

export interface DailyTask {
  id: string;
  user_id: string;
  task_date: string; // YYYY-MM-DD
  title: string;
  priority: 'Normal' | 'High' | 'Urgent' | 'Critical' | string;
  is_completed: boolean;
  status?: DailyTaskStatus;
  start_date?: string | null;
  due_date?: string | null;
  carried_from_date?: string | null;
  completed_at?: string | null;
  created_at?: string;
  subtasks?: DailySubtask[];
  // Compatibility aliases
  task_text?: string;
  date_assigned?: string;
  category?: string;
  created_by?: string;
}

interface DailyTaskMetaRecord {
  status?: DailyTaskStatus;
  start_date?: string | null;
  due_date?: string | null;
  carried_from_date?: string | null;
  subtasks?: DailySubtask[];
}

function normalizeSubtasksInput(raw: unknown): DailySubtask[] {
  if (!Array.isArray(raw)) return [];
  const nowIso = new Date().toISOString();
  const out: DailySubtask[] = [];
  raw.forEach((item, idx) => {
    if (typeof item === 'string') {
      const t = item.trim();
      if (t) {
        out.push({
          id: `sub-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          title: t,
          is_completed: false,
          created_at: nowIso,
          completed_at: null,
        });
      }
      return;
    }
    if (item && typeof item === 'object') {
      const obj = item as Record<string, unknown>;
      const t = String(obj.title || obj.task_text || '').trim();
      if (t) {
        const done = Boolean(obj.is_completed);
        out.push({
          id:
            typeof obj.id === 'string' && obj.id
              ? obj.id
              : `sub-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          title: t,
          is_completed: done,
          created_at: typeof obj.created_at === 'string' ? obj.created_at : nowIso,
          completed_at: done
            ? typeof obj.completed_at === 'string'
              ? obj.completed_at
              : nowIso
            : null,
        });
      }
    }
  });
  return out;
}

const META_FILE = 'daily_tasks_meta.json';
const STORAGE_BUCKET = 'app-data';

const getSupabaseAdmin = () => {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: { autoRefreshToken: false, persistSession: false },
    }
  );
};

function getLocalMetaPath(): string {
  return path.join(process.cwd(), 'data', META_FILE);
}

async function readTaskMetaMap(): Promise<Record<string, DailyTaskMetaRecord>> {
  const merged: Record<string, DailyTaskMetaRecord> = {};

  try {
    const localPath = getLocalMetaPath();
    if (fs.existsSync(localPath)) {
      const raw = fs.readFileSync(localPath, 'utf8');
      const parsed = JSON.parse(raw || '{}');
      if (parsed && typeof parsed === 'object') {
        Object.assign(merged, parsed);
      }
    }
  } catch {
    // ignore local read error
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.storage.from(STORAGE_BUCKET).download(META_FILE);
    if (!error && data) {
      const text = await data.text();
      const cloudParsed = JSON.parse(text || '{}');
      if (cloudParsed && typeof cloudParsed === 'object') {
        for (const [k, v] of Object.entries(cloudParsed)) {
          if (!merged[k]) {
            merged[k] = v as DailyTaskMetaRecord;
          }
        }
      }
    }
  } catch {
    // non-blocking cloud storage fallback
  }

  return merged;
}

async function writeTaskMetaMap(metaMap: Record<string, DailyTaskMetaRecord>): Promise<void> {
  try {
    const localPath = getLocalMetaPath();
    const dir = path.dirname(localPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(localPath, JSON.stringify(metaMap, null, 2), 'utf8');
  } catch {
    // non-blocking local write failure
  }

  try {
    const supabase = getSupabaseAdmin();
    const buffer = Buffer.from(JSON.stringify(metaMap, null, 2), 'utf8');
    await supabase.storage.from(STORAGE_BUCKET).upload(META_FILE, buffer, {
      contentType: 'application/json',
      upsert: true,
    });
  } catch {
    // non-blocking cloud write
  }
}

function formatPriority(priority?: string): string {
  switch ((priority || '').toLowerCase().trim()) {
    case 'critical':
      return 'Critical';
    case 'urgent':
      return 'Urgent';
    case 'high':
      return 'High';
    default:
      return 'Normal';
  }
}

function hydrateTask(row: Record<string, unknown>, metaMap: Record<string, DailyTaskMetaRecord>): DailyTask {
  const id = String(row.id || '');
  const meta = metaMap[id] || {};
  const isCompleted = Boolean(row.is_completed);
  const rawStatus = (meta.status || (row.status as DailyTaskStatus | undefined) || 'pending') as DailyTaskStatus;
  const effectiveStatus: DailyTaskStatus = isCompleted ? 'completed' : rawStatus === 'wip' ? 'wip' : 'pending';

  return {
    id,
    user_id: String(row.user_id || ''),
    task_date: String(row.task_date || row.date_assigned || ''),
    title: String(row.title || row.task_text || ''),
    priority: String(row.priority || 'Normal'),
    is_completed: isCompleted,
    status: effectiveStatus,
    start_date: (meta.start_date ?? (row.start_date as string | null) ?? null) || String(row.task_date || ''),
    due_date: (meta.due_date ?? (row.due_date as string | null) ?? null),
    carried_from_date: (meta.carried_from_date ?? (row.carried_from_date as string | null) ?? null),
    completed_at: (row.completed_at as string | null) ?? null,
    created_at: (row.created_at as string | undefined),
    subtasks: Array.isArray(meta.subtasks) ? meta.subtasks : [],
    task_text: String(row.title || row.task_text || ''),
    date_assigned: String(row.task_date || row.date_assigned || ''),
  };
}

export function getDefaultDailyTasks(): DailyTask[] {
  return [];
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get('userId');
    const date = searchParams.get('date') || new Date().toISOString().split('T')[0];
    const includePriorIncomplete = searchParams.get('includePriorIncomplete') === 'true';

    if (!userId) {
      return NextResponse.json({ success: false, error: 'User ID is required' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const [{ data, error }, metaMap] = await Promise.all([
      supabase
        .from('daily_tasks')
        .select('*')
        .eq('user_id', userId)
        .eq('task_date', date)
        .order('created_at', { ascending: true }),
      readTaskMetaMap(),
    ]);

    if (error) {
      console.warn('Supabase daily_tasks fetch warning:', error);
      return NextResponse.json({
        success: true,
        tasks: [],
        priorIncompleteTasks: [],
        date,
        totalCount: 0,
        completedCount: 0,
      });
    }

    const activeTasks: DailyTask[] = (data || []).map((t) =>
      hydrateTask(t as Record<string, unknown>, metaMap)
    );
    const completedCount = activeTasks.filter((t) => t.is_completed).length;

    let priorIncompleteTasks: DailyTask[] = [];
    if (includePriorIncomplete) {
      const targetAnchor = new Date(`${date}T00:00:00`);
      const lookbackAnchor = new Date(targetAnchor.getTime() - 14 * 86400000);
      const lookbackStr = lookbackAnchor.toISOString().split('T')[0];

      const { data: priorRows } = await supabase
        .from('daily_tasks')
        .select('*')
        .eq('user_id', userId)
        .eq('is_completed', false)
        .lt('task_date', date)
        .gte('task_date', lookbackStr)
        .order('task_date', { ascending: false });

      const existingTitlesOnDate = new Set(
        activeTasks.map((t) => t.title.trim().toLowerCase())
      );

      priorIncompleteTasks = (priorRows || [])
        .map((r) => hydrateTask(r as Record<string, unknown>, metaMap))
        .filter((t) => !existingTitlesOnDate.has(t.title.trim().toLowerCase()));
    }

    return NextResponse.json({
      success: true,
      tasks: activeTasks,
      priorIncompleteTasks,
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
    const supabase = getSupabaseAdmin();

    // Special Batch / Single Action: Carry forward uncompleted task(s) to targetDate
    if (body?.action === 'carry_forward') {
      const { userId, taskIds, targetDate, markWip } = body as {
        userId?: string;
        taskIds?: string[];
        targetDate?: string;
        markWip?: boolean;
      };

      if (!userId || !Array.isArray(taskIds) || taskIds.length === 0 || !targetDate) {
        return NextResponse.json(
          { success: false, error: 'userId, taskIds[], and targetDate are required.' },
          { status: 400 }
        );
      }

      const [{ data: sourceRows, error: srcErr }, { data: destRows }, metaMap] = await Promise.all([
        supabase.from('daily_tasks').select('*').eq('user_id', userId).in('id', taskIds),
        supabase.from('daily_tasks').select('id, title').eq('user_id', userId).eq('task_date', targetDate),
        readTaskMetaMap(),
      ]);

      if (srcErr) throw new Error(srcErr.message);

      const destTitles = new Set(
        (destRows || []).map((r: { title?: string }) => String(r.title || '').trim().toLowerCase())
      );

      const createdTasks: DailyTask[] = [];
      let skippedDuplicates = 0;

      for (const rawRow of sourceRows || []) {
        const src = hydrateTask(rawRow as Record<string, unknown>, metaMap);
        if (src.is_completed) continue;

        const normTitle = src.title.trim().toLowerCase();
        if (destTitles.has(normTitle)) {
          skippedDuplicates += 1;
          continue;
        }
        destTitles.add(normTitle);

        const nextStatus: DailyTaskStatus =
          markWip || src.status === 'wip' ? 'wip' : 'pending';

        const { data: inserted, error: insErr } = await supabase
          .from('daily_tasks')
          .insert([
            {
              user_id: userId,
              task_date: targetDate,
              title: src.title,
              priority: formatPriority(src.priority),
              is_completed: false,
            },
          ])
          .select()
          .single();

        if (!insErr && inserted) {
          metaMap[String(inserted.id)] = {
            status: nextStatus,
            start_date: src.start_date || src.task_date,
            due_date: src.due_date || null,
            carried_from_date: src.task_date,
            subtasks: Array.isArray(src.subtasks) ? src.subtasks.filter((s) => !s.is_completed) : [],
          };
          createdTasks.push(hydrateTask(inserted as Record<string, unknown>, metaMap));
        }
      }

      await writeTaskMetaMap(metaMap);

      return NextResponse.json({
        success: true,
        carriedCount: createdTasks.length,
        skippedDuplicates,
        tasks: createdTasks,
        targetDate,
      });
    }

    const {
      userId,
      title,
      task_text,
      priority = 'Normal',
      date,
      task_date,
      start_date,
      due_date,
      status = 'pending',
      carried_from_date,
      subtasks,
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

    const targetDate = start_date || task_date || date || new Date().toISOString().split('T')[0];
    const formattedPriority = formatPriority(priority);
    const effectiveStatus: DailyTaskStatus = status === 'wip' ? 'wip' : 'pending';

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

    const metaMap = await readTaskMetaMap();
    metaMap[String(data.id)] = {
      status: effectiveStatus,
      start_date: start_date || targetDate,
      due_date: due_date || null,
      carried_from_date: carried_from_date || null,
      subtasks: normalizeSubtasksInput(subtasks),
    };
    await writeTaskMetaMap(metaMap);

    const mappedTask: DailyTask = hydrateTask(data as Record<string, unknown>, metaMap);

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
        dueDate: due_date || targetDate,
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
    const {
      taskId,
      is_completed,
      status,
      title,
      task_text,
      priority,
      start_date,
      due_date,
      task_date,
      subtasks,
      subtaskAction,
      subtaskId,
      subtaskTitle,
    } = body;

    if (!taskId) {
      return NextResponse.json({ success: false, error: 'Task ID is required' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const updates: Record<string, unknown> = {};

    const nextCompleted =
      status === 'completed'
        ? true
        : status === 'wip' || status === 'pending'
        ? false
        : is_completed;

    if (nextCompleted !== undefined) {
      updates.is_completed = nextCompleted;
      updates.completed_at = nextCompleted ? new Date().toISOString() : null;
    }

    if (title || task_text) {
      updates.title = String(title || task_text).trim();
    }

    if (priority) {
      updates.priority = formatPriority(String(priority));
    }

    if (task_date) {
      updates.task_date = String(task_date);
    }

    let data: Record<string, unknown> | null = null;
    if (Object.keys(updates).length > 0) {
      const res = await supabase
        .from('daily_tasks')
        .update(updates)
        .eq('id', taskId)
        .select()
        .single();
      if (res.error) throw new Error(res.error.message);
      data = res.data as Record<string, unknown>;
    } else {
      const res = await supabase
        .from('daily_tasks')
        .select('*')
        .eq('id', taskId)
        .single();
      if (res.error) throw new Error(res.error.message);
      data = res.data as Record<string, unknown>;
    }

    const metaMap = await readTaskMetaMap();
    const prevMeta = metaMap[String(taskId)] || {};
    const nextMeta: DailyTaskMetaRecord = { ...prevMeta };

    if (status === 'wip' || status === 'pending' || status === 'completed') {
      nextMeta.status = status;
    } else if (nextCompleted === true) {
      nextMeta.status = 'completed';
    } else if (nextCompleted === false && prevMeta.status === 'completed') {
      nextMeta.status = 'pending';
    }

    if (start_date !== undefined) nextMeta.start_date = start_date;
    if (due_date !== undefined) nextMeta.due_date = due_date;

    const existingSubtasks = Array.isArray(prevMeta.subtasks) ? [...prevMeta.subtasks] : [];
    if (Array.isArray(subtasks)) {
      nextMeta.subtasks = normalizeSubtasksInput(subtasks);
    } else if (subtaskAction === 'add' && String(subtaskTitle || '').trim()) {
      nextMeta.subtasks = [
        ...existingSubtasks,
        {
          id: `sub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          title: String(subtaskTitle).trim(),
          is_completed: false,
          created_at: new Date().toISOString(),
          completed_at: null,
        },
      ];
    } else if (subtaskAction === 'toggle' && subtaskId) {
      nextMeta.subtasks = existingSubtasks.map((s) =>
        s.id === subtaskId
          ? {
              ...s,
              is_completed: !s.is_completed,
              completed_at: !s.is_completed ? new Date().toISOString() : null,
            }
          : s
      );
    } else if (subtaskAction === 'edit' && subtaskId && String(subtaskTitle || '').trim()) {
      nextMeta.subtasks = existingSubtasks.map((s) =>
        s.id === subtaskId ? { ...s, title: String(subtaskTitle).trim() } : s
      );
    } else if (subtaskAction === 'delete' && subtaskId) {
      nextMeta.subtasks = existingSubtasks.filter((s) => s.id !== subtaskId);
    }

    metaMap[String(taskId)] = nextMeta;
    await writeTaskMetaMap(metaMap);

    const mappedTask: DailyTask = hydrateTask(data, metaMap);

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

    const metaMap = await readTaskMetaMap();
    if (metaMap[taskId]) {
      delete metaMap[taskId];
      await writeTaskMetaMap(metaMap);
    }

    return NextResponse.json({ success: true, message: 'Task deleted successfully' });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to delete task';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
