import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { StudioNotificationItem } from '@/lib/projectMilestones';

export const dynamic = 'force-dynamic';

const FILE_NAME = 'studio_notifications.json';
const STORAGE_BUCKET = 'app-data';
const MAX_STORED_NOTIFICATIONS = 500;

function getLocalNotificationsPath(): string {
  return path.join(process.cwd(), 'data', FILE_NAME);
}

/**
 * Reads studio notifications directly without stale in-memory TTL caching,
 * merging local disk and Supabase Storage copies while preserving is_read = true.
 */
async function readAllNotifications(): Promise<StudioNotificationItem[]> {
  const byId = new Map<string, StudioNotificationItem>();

  try {
    const localPath = getLocalNotificationsPath();
    if (fs.existsSync(localPath)) {
      const raw = fs.readFileSync(localPath, 'utf8');
      const parsed = JSON.parse(raw || '[]');
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item?.id) byId.set(item.id, item as StudioNotificationItem);
        }
      }
    }
  } catch (err) {
    console.warn('[API notifications] Local disk read failed:', err);
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.storage.from(STORAGE_BUCKET).download(FILE_NAME);
    if (!error && data) {
      const text = await data.text();
      const cloudParsed = JSON.parse(text || '[]');
      if (Array.isArray(cloudParsed)) {
        for (const item of cloudParsed) {
          if (!item?.id) continue;
          const existing = byId.get(item.id);
          if (!existing) {
            byId.set(item.id, item as StudioNotificationItem);
          } else if (item.is_read && !existing.is_read) {
            byId.set(item.id, { ...existing, is_read: true });
          }
        }
      }
    }
  } catch {
    // non-blocking cloud storage fallback
  }

  return Array.from(byId.values()).sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
}

async function writeAllNotifications(items: StudioNotificationItem[]): Promise<void> {
  const trimmed = items.slice(0, MAX_STORED_NOTIFICATIONS);

  try {
    const localPath = getLocalNotificationsPath();
    const dir = path.dirname(localPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(localPath, JSON.stringify(trimmed, null, 2), 'utf8');
  } catch (err) {
    console.warn('[API notifications] Local disk write failed:', err);
  }

  try {
    const supabase = getSupabaseAdmin();
    const buffer = Buffer.from(JSON.stringify(trimmed, null, 2), 'utf8');
    await supabase.storage.from(STORAGE_BUCKET).upload(FILE_NAME, buffer, {
      contentType: 'application/json',
      upsert: true,
    });
  } catch {
    // non-blocking cloud storage write
  }
}

// GET /api/notifications?userId=...
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get('userId')?.trim();

    if (!userId) {
      return NextResponse.json({ success: false, error: 'userId is required' }, { status: 400 });
    }

    const all = await readAllNotifications();
    const notifications = all
      .filter((n) => n.user_id === userId)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    return NextResponse.json({
      success: true,
      notifications,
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

// PATCH /api/notifications - Mark notifications as read
export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const { userId, notificationId, markAll } = body;

    if (!userId && !notificationId) {
      return NextResponse.json(
        { success: false, error: 'userId or notificationId is required.' },
        { status: 400 }
      );
    }

    const all = await readAllNotifications();
    const updated = all.map((n) => {
      if (notificationId && n.id === notificationId) {
        return { ...n, is_read: true };
      }
      if (markAll && userId && n.user_id === userId) {
        return { ...n, is_read: true };
      }
      return n;
    });

    await writeAllNotifications(updated);

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: (err as Error)?.message || 'Failed to update notifications' },
      { status: 500 }
    );
  }
}

