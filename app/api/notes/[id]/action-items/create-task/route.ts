import { NextRequest, NextResponse } from 'next/server';
import {
  fetchStaffNamesByIds,
  getAuthenticatedNoteClient,
  mapDbActionItemRow,
  NOTE_ACTION_ITEM_COLUMNS,
  NOTE_LIST_COLUMNS,
} from '@/lib/notes/server';
import { readCloudJson, writeCloudJson } from '@/lib/cloudStorage';
import { dispatchMentionNotifications } from '@/lib/mentionNotifications';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';

export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { supabase, user, displayName } = await getAuthenticatedNoteClient(req);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = (await req.json()) as {
      actionItemId?: string;
      assigneeId?: string | null;
      dueDate?: string | null;
      priority?: string;
    };

    if (!body.actionItemId) {
      return NextResponse.json(
        { success: false, error: 'actionItemId is required' },
        { status: 400 }
      );
    }

    const [noteRes, itemRes, projLinkRes] = await Promise.all([
      supabase.from('notes').select(NOTE_LIST_COLUMNS).eq('id', id).maybeSingle(),
      supabase
        .from('note_action_items')
        .select(NOTE_ACTION_ITEM_COLUMNS)
        .eq('id', body.actionItemId)
        .eq('note_id', id)
        .maybeSingle(),
      supabase
        .from('note_links')
        .select('entity_id, entity_label')
        .eq('note_id', id)
        .eq('entity_type', 'project')
        .maybeSingle(),
    ]);

    if (noteRes.error || !noteRes.data) {
      return NextResponse.json({ success: false, error: 'Note not found' }, { status: 404 });
    }
    if (itemRes.error || !itemRes.data) {
      return NextResponse.json(
        { success: false, error: 'Action item not found' },
        { status: 404 }
      );
    }

    const targetUserId = body.assigneeId || (itemRes.data.assignee_id ? String(itemRes.data.assignee_id) : '') || user.id;
    const targetDate =
      (body.dueDate || (itemRes.data.due_date ? String(itemRes.data.due_date) : '') || new Date().toISOString().slice(0, 10)).slice(
        0,
        10
      );
    const projectPrefix = projLinkRes.data?.entity_label
      ? `[${String(projLinkRes.data.entity_label)}] `
      : '';
    const taskTitle = `${projectPrefix}${String(itemRes.data.text || 'Action Item')}`;
    const priority = body.priority || 'High';

    const linkedProjId = projLinkRes.data?.entity_id ? String(projLinkRes.data.entity_id) : null;
    const linkedProjName = projLinkRes.data?.entity_label ? String(projLinkRes.data.entity_label) : null;

    // Use admin client ONLY for daily_tasks creation on the chosen assignee, strictly scoped to verified note access
    const admin = getSupabaseAdmin();
    const corePayload = {
      user_id: targetUserId,
      task_date: targetDate,
      title: taskTitle,
      priority,
      is_completed: false,
    };
    let { data: createdTask, error: taskErr } = await admin
      .from('daily_tasks')
      .insert({
        ...corePayload,
        ...(linkedProjId ? { project_id: linkedProjId } : {}),
        ...(linkedProjName ? { project_name: linkedProjName } : {}),
      })
      .select('id, user_id, task_date, title, priority, is_completed, created_at')
      .single();

    if (taskErr && linkedProjId) {
      const retry = await admin
        .from('daily_tasks')
        .insert(corePayload)
        .select('id, user_id, task_date, title, priority, is_completed, created_at')
        .single();
      createdTask = retry.data;
      taskErr = retry.error;
    }

    if (taskErr || !createdTask) {
      return NextResponse.json(
        { success: false, error: taskErr?.message || 'Failed to create daily task' },
        { status: 500 }
      );
    }

    // Sync due_date & project_id metadata cleanly with daily_tasks_meta.json
    try {
      const metaMap = await readCloudJson<Record<string, Record<string, unknown>>>(
        'daily_tasks_meta.json',
        {}
      );
      metaMap[String(createdTask.id)] = {
        status: 'pending',
        start_date: targetDate,
        due_date: targetDate,
        project_id: linkedProjId,
        project_name: linkedProjName,
      };
      await writeCloudJson('daily_tasks_meta.json', metaMap);
    } catch {
      // non-blocking metadata sync
    }

    const { data: updatedItem, error: itemUpdateErr } = await supabase
      .from('note_action_items')
      .update({
        task_id: String(createdTask.id),
        assignee_id: targetUserId,
        due_date: targetDate,
        updated_at: new Date().toISOString(),
      })
      .eq('id', body.actionItemId)
      .eq('note_id', id)
      .select(NOTE_ACTION_ITEM_COLUMNS)
      .single();

    if (itemUpdateErr) {
      return NextResponse.json(
        { success: false, error: itemUpdateErr.message },
        { status: 500 }
      );
    }

    // Notify assignee if different from current actor
    if (targetUserId !== user.id) {
      await dispatchMentionNotifications({
        supabaseAdmin: admin,
        text: taskTitle,
        taskTitle,
        dueDate: targetDate,
        priority,
        senderId: user.id,
        senderName: displayName,
        senderEmail: user.email,
        linkUrl: `/notes?note=${encodeURIComponent(id)}`,
        projectId: projLinkRes.data?.entity_id ? String(projLinkRes.data.entity_id) : null,
        explicitRecipientIds: [targetUserId],
      }).catch(() => {});
    }

    const staffMap = await fetchStaffNamesByIds(supabase, [targetUserId]);

    return NextResponse.json({
      success: true,
      task: createdTask,
      actionItem: mapDbActionItemRow(
        updatedItem as unknown as Record<string, unknown>,
        0,
        staffMap
      ),
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to create task' },
      { status: 500 }
    );
  }
}
