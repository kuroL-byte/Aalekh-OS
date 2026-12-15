import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { StudioNotificationItem } from '@/lib/projectMilestones';
import { getAuthenticatedActor } from '@/lib/serverSessionAuth';

export const dynamic = 'force-dynamic';

const FILE_NAME = 'studio_notifications.json';
const READ_STATE_FILE_NAME = 'studio_notification_read_state.json';
const STORAGE_BUCKET = 'app-data';
const MAX_STORED_NOTIFICATIONS = 500;
const MAX_READ_IDS_PER_USER = 1000;

interface UserReadState {
  readIds: string[];
  dismissedPopupIds: string[];
}

type ReadStateMap = Record<string, UserReadState>;

function getLocalFilePath(fileName: string): string {
  return path.join(process.cwd(), 'data', fileName);
}

async function writeJsonStore(fileName: string, payload: unknown): Promise<void> {
  const serialized = JSON.stringify(payload, null, 2);
  try {
    const localPath = getLocalFilePath(fileName);
    const dir = path.dirname(localPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(localPath, serialized, 'utf8');
  } catch (err) {
    console.warn(`[API notifications] Local disk write failed (${fileName}):`, err);
  }

  try {
    const supabase = getSupabaseAdmin();
    const buffer = Buffer.from(serialized, 'utf8');
    await supabase.storage.from(STORAGE_BUCKET).upload(fileName, buffer, {
      contentType: 'application/json',
      upsert: true,
    });
  } catch {
    // non-blocking cloud storage write
  }
}

async function readJsonFromLocalAndCloud<T>(fileName: string, fallback: T): Promise<{ local: T; cloud: T }> {
  let local = fallback;
  let cloud = fallback;

  try {
    const localPath = getLocalFilePath(fileName);
    if (fs.existsSync(localPath)) {
      const raw = fs.readFileSync(localPath, 'utf8');
      if (raw) local = JSON.parse(raw) as T;
    }
  } catch (err) {
    console.warn(`[API notifications] Local disk read failed (${fileName}):`, err);
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.storage.from(STORAGE_BUCKET).download(fileName);
    if (!error && data) {
      const text = await data.text();
      if (text) cloud = JSON.parse(text) as T;
    }
  } catch {
    // non-blocking cloud storage fallback
  }

  return { local, cloud };
}

/**
 * Reads studio notifications directly without stale in-memory TTL caching,
 * merging local disk and Supabase Storage copies while preserving is_read = true.
 */
async function readAllNotifications(): Promise<StudioNotificationItem[]> {
  const byId = new Map<string, StudioNotificationItem>();
  const { local, cloud } = await readJsonFromLocalAndCloud<StudioNotificationItem[]>(FILE_NAME, []);

  for (const item of Array.isArray(local) ? local : []) {
    if (item?.id) byId.set(item.id, item);
  }

  for (const item of Array.isArray(cloud) ? cloud : []) {
    if (!item?.id) continue;
    const existing = byId.get(item.id);
    if (!existing) {
      byId.set(item.id, item);
    } else if (item.is_read && !existing.is_read) {
      byId.set(item.id, { ...existing, is_read: true });
    }
  }

  return Array.from(byId.values()).sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
}

async function writeAllNotifications(items: StudioNotificationItem[]): Promise<void> {
  await writeJsonStore(FILE_NAME, items.slice(0, MAX_STORED_NOTIFICATIONS));
}

async function readAllUserReadStates(): Promise<ReadStateMap> {
  const merged: ReadStateMap = {};
  const { local, cloud } = await readJsonFromLocalAndCloud<ReadStateMap>(READ_STATE_FILE_NAME, {});

  for (const source of [local, cloud]) {
    if (!source || typeof source !== 'object') continue;
    for (const [uid, entry] of Object.entries(source)) {
      if (!uid || !entry || typeof entry !== 'object') continue;
      const prev = merged[uid] || { readIds: [], dismissedPopupIds: [] };
      const readIds = Array.isArray(entry.readIds) ? entry.readIds : [];
      const dismissed = Array.isArray(entry.dismissedPopupIds) ? entry.dismissedPopupIds : [];
      merged[uid] = {
        readIds: Array.from(new Set([...prev.readIds, ...readIds])).slice(-MAX_READ_IDS_PER_USER),
        dismissedPopupIds: Array.from(new Set([...prev.dismissedPopupIds, ...dismissed])).slice(-MAX_READ_IDS_PER_USER),
      };
    }
  }

  return merged;
}

async function mergeUserReadState(
  userId: string,
  addReadIds: string[],
  addDismissedIds: string[]
): Promise<UserReadState> {
  const allStates = await readAllUserReadStates();
  const prev = allStates[userId] || { readIds: [], dismissedPopupIds: [] };
  const nextState: UserReadState = {
    readIds: Array.from(new Set([...prev.readIds, ...addReadIds.filter(Boolean)])).slice(-MAX_READ_IDS_PER_USER),
    dismissedPopupIds: Array.from(new Set([...prev.dismissedPopupIds, ...addDismissedIds.filter(Boolean)])).slice(-MAX_READ_IDS_PER_USER),
  };
  allStates[userId] = nextState;
  await writeJsonStore(READ_STATE_FILE_NAME, allStates);
  return nextState;
}

// GET /api/notifications?userId=...
export async function GET(req: NextRequest) {
  try {
    const actor = await getAuthenticatedActor(req);
    if (!actor) {
      return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const userId = (searchParams.get('userId') || actor.user.id).trim();
    if (userId !== actor.user.id && !actor.isExecutive) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: cannot read another user’s notifications' },
        { status: 403 }
      );
    }

    const [all, allReadStates] = await Promise.all([
      readAllNotifications(),
      readAllUserReadStates(),
    ]);
    const userReadState = allReadStates[userId] || { readIds: [], dismissedPopupIds: [] };
    const readSet = new Set(userReadState.readIds);

    const notifications = all
      .filter((n) => n.user_id === userId)
      .map((n) => (n.is_read || readSet.has(n.id) || readSet.has(`cal_${n.id}`) ? { ...n, is_read: true } : n))
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    return NextResponse.json({
      success: true,
      notifications,
      readIds: userReadState.readIds,
      dismissedPopupIds: userReadState.dismissedPopupIds,
      unreadCount: notifications.filter((n) => !n.is_read).length,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: (err as Error)?.message || 'Failed to load notifications' },
      { status: 500 }
    );
  }
}

// POST /api/notifications - Create notifications for tagged colleagues & optionally sync daily_tasks
export async function POST(req: NextRequest) {
  try {
    const actor = await getAuthenticatedActor(req);
    if (!actor) {
      return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
    }

    const body = await req.json();
    const {
      userIds,
      type = 'milestone_tag',
      title,
      message,
      projectId,
      projectName,
      milestoneId,
      reviewDate,
      actorId,
      actorName,
      syncDailyTask,
      taskTitle,
      milestoneTitle,
    } = body;

    const effectiveTaskTitle = String(taskTitle || milestoneTitle || '').trim();
    const shouldSyncTask =
      typeof syncDailyTask === 'boolean' ? syncDailyTask : Boolean(reviewDate && effectiveTaskTitle);

    const targetIds: string[] = Array.isArray(userIds)
      ? Array.from(new Set(userIds.filter((x: unknown) => typeof x === 'string' && x.trim())))
      : [];

    if (targetIds.length === 0 || !title || !message) {
      return NextResponse.json(
        { success: false, error: 'userIds, title, and message are required.' },
        { status: 400 }
      );
    }

    const now = new Date().toISOString();
    const existing = await readAllNotifications();

    const created: StudioNotificationItem[] = targetIds.map((uid) => ({
      id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      user_id: uid,
      type,
      title,
      message,
      project_id: projectId || '',
      project_name: projectName || 'Studio Project',
      milestone_id: milestoneId,
      review_date: reviewDate || null,
      actor_id: actorId || null,
      actor_name: actorName || 'Studio Leadership',
      created_at: now,
      is_read: false,
    }));

    await writeAllNotifications([...created, ...existing]);

    // Sync into daily_tasks for each tagged employee on the scheduled review date
    if (shouldSyncTask && reviewDate && effectiveTaskTitle) {
      try {
        const supabaseAdmin = getSupabaseAdmin();
        const taskLabel = `[Review • ${projectName || 'Project'}] ${effectiveTaskTitle}`;

        for (const uid of targetIds) {
          const { data: existingTask } = await supabaseAdmin
            .from('daily_tasks')
            .select('id')
            .eq('user_id', uid)
            .eq('task_date', reviewDate)
            .eq('title', taskLabel)
            .maybeSingle();

          if (!existingTask?.id) {
            await supabaseAdmin.from('daily_tasks').insert([
              {
                user_id: uid,
                task_date: reviewDate,
                title: taskLabel,
                priority: 'High',
                is_completed: false,
              },
            ]);
          }
        }
      } catch (taskErr) {
        console.warn('[API notifications] Non-blocking daily_tasks sync failed:', taskErr);
      }
    }

    return NextResponse.json({
      success: true,
      createdCount: created.length,
      notifications: created,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: (err as Error)?.message || 'Failed to create notifications' },
      { status: 500 }
    );
  }
}

// PATCH /api/notifications - Mark notifications as read and persist read/dismissed IDs per user
export async function PATCH(req: NextRequest) {
  try {
    const actor = await getAuthenticatedActor(req);
    if (!actor) {
      return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
    }

    const body = await req.json();
    const { userId: requestedUserId, notificationId, markAll, readKeys, dismissedPopupIds } = body || {};
    const userId = requestedUserId ? String(requestedUserId).trim() : actor.user.id;
    if (userId !== actor.user.id && !actor.isExecutive) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: cannot modify another user’s notification state' },
        { status: 403 }
      );
    }

    if (!userId && !notificationId) {
      return NextResponse.json(
        { success: false, error: 'userId or notificationId is required.' },
        { status: 400 }
      );
    }

    const cleanNotifId = notificationId ? String(notificationId).replace(/^(mnt_|cal_|del_)/, '') : '';
    const all = await readAllNotifications();
    const affectedUserIds = new Set<string>();
    if (userId) affectedUserIds.add(String(userId));

    const updated = all.map((n) => {
      if (cleanNotifId && (n.id === cleanNotifId || n.id === notificationId)) {
        affectedUserIds.add(n.user_id);
        return { ...n, is_read: true };
      }
      if (markAll && userId && n.user_id === userId) {
        return { ...n, is_read: true };
      }
      return n;
    });

    await writeAllNotifications(updated);

    const extraReadKeys = Array.isArray(readKeys)
      ? readKeys.filter((k: unknown): k is string => typeof k === 'string' && Boolean(k.trim()))
      : [];
    const extraDismissed = Array.isArray(dismissedPopupIds)
      ? dismissedPopupIds.filter((k: unknown): k is string => typeof k === 'string' && Boolean(k.trim()))
      : [];

    if (cleanNotifId) {
      extraReadKeys.push(cleanNotifId, `cal_${cleanNotifId}`);
      extraDismissed.push(cleanNotifId);
    }
    if (markAll && userId) {
      for (const n of all) {
        if (n.user_id === userId) {
          extraReadKeys.push(n.id, `cal_${n.id}`);
          extraDismissed.push(n.id);
        }
      }
    }

    let persistedState: UserReadState | null = null;
    if (userId && (extraReadKeys.length > 0 || extraDismissed.length > 0)) {
      persistedState = await mergeUserReadState(String(userId), extraReadKeys, extraDismissed);
    }

    return NextResponse.json({
      success: true,
      readIds: persistedState?.readIds,
      dismissedPopupIds: persistedState?.dismissedPopupIds,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: (err as Error)?.message || 'Failed to update notifications' },
      { status: 500 }
    );
  }
}

