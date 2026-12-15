import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { FEATURE_FLAGS } from '@/lib/featureFlags';
import { dispatchMentionNotifications, dispatchDirectEmployeeNotifications } from '@/lib/mentionNotifications';
import { getAuthenticatedActor } from '@/lib/serverSessionAuth';

export const dynamic = 'force-dynamic';

export interface ProjectChatAttachment {
  id: string;
  name: string;
  url: string;
  mimeType: string;
  size: number;
  isImage: boolean;
}

export interface ProjectChatTaskPayload {
  taskId?: string;
  assigneeId?: string;
  assigneeName?: string;
  assigneeEmail?: string;
  assigneeDepartment?: string;
  dueDate?: string;
  priority?: string;
  title?: string;
}

export interface ProjectChatMessage {
  id: string;
  project_id: string;
  project_name?: string | null;
  sender_id?: string | null;
  sender_name: string;
  sender_email?: string | null;
  sender_department?: string | null;
  message_type: 'note' | 'ceo_directive' | 'task_assigned' | string;
  content: string;
  bubble_color: string;
  task_payload?: ProjectChatTaskPayload | null;
  attachments?: ProjectChatAttachment[] | null;
  created_at: string;
}

interface ChatFallbackStore {
  messages: ProjectChatMessage[];
  themes: Record<string, { chat_bubble_color?: string; chat_room_theme?: string }>;
}

const FALLBACK_FILE = 'project_chat_messages.json';
const STORAGE_BUCKET = 'app-data';

function isMissingChatRelationError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as { code?: unknown; message?: unknown };
  const code = String(record.code || '');
  const msg = String(record.message || '').toLowerCase();
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    code === '42703' ||
    code === 'PGRST204' ||
    msg.includes('project_chat_messages') ||
    msg.includes('chat_bubble_color') ||
    msg.includes('chat_room_theme') ||
    msg.includes('attachments') ||
    msg.includes('schema cache')
  );
}

function getLocalFallbackPath(): string {
  return path.join(process.cwd(), 'data', FALLBACK_FILE);
}

/**
 * Reads persistent chat store directly without any stale in-memory TTL cache so
 * newly sent messages are always visible immediately across tabs and workers.
 */
async function readFreshFallbackStore(): Promise<ChatFallbackStore> {
  const localMessagesMap = new Map<string, ProjectChatMessage>();
  let mergedThemes: Record<string, { chat_bubble_color?: string; chat_room_theme?: string }> = {};

  // 1. Read local data file first (always authoritative in local/node environments)
  try {
    const localPath = getLocalFallbackPath();
    if (fs.existsSync(localPath)) {
      const raw = fs.readFileSync(localPath, 'utf8');
      const parsed = JSON.parse(raw || '{}') as Partial<ChatFallbackStore>;
      if (Array.isArray(parsed.messages)) {
        parsed.messages.forEach((m) => {
          if (m?.id) localMessagesMap.set(m.id, m);
        });
      }
      if (parsed.themes && typeof parsed.themes === 'object') {
        mergedThemes = { ...mergedThemes, ...parsed.themes };
      }
    }
  } catch (err) {
    console.warn('[project-chat] Local fallback read notice:', err);
  }

  // 2. Also read Supabase Storage app-data/project_chat_messages.json and union messages
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.storage.from(STORAGE_BUCKET).download(FALLBACK_FILE);
    if (!error && data) {
      const text = await data.text();
      const parsed = JSON.parse(text || '{}') as Partial<ChatFallbackStore>;
      if (Array.isArray(parsed.messages)) {
        parsed.messages.forEach((m) => {
          if (m?.id && !localMessagesMap.has(m.id)) {
            localMessagesMap.set(m.id, m);
          }
        });
      }
      if (parsed.themes && typeof parsed.themes === 'object') {
        mergedThemes = { ...parsed.themes, ...mergedThemes };
      }
    }
  } catch {
    // non-blocking if bucket unavailable locally
  }

  const messages = Array.from(localMessagesMap.values()).sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );

  return { messages, themes: mergedThemes };
}

async function writeFreshFallbackStore(store: ChatFallbackStore): Promise<void> {
  const serialized = JSON.stringify(store, null, 2);

  // 1. Write locally synchronously so consecutive requests see it immediately
  try {
    const dataDir = path.join(process.cwd(), 'data');
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    fs.writeFileSync(getLocalFallbackPath(), serialized, 'utf8');
  } catch {
    // ignore on read-only serverless filesystems
  }

  // 2. Sync to Supabase Storage app-data bucket
  try {
    const supabase = getSupabaseAdmin();
    await supabase.storage.from(STORAGE_BUCKET).upload(FALLBACK_FILE, Buffer.from(serialized, 'utf8'), {
      contentType: 'application/json',
      upsert: true,
    });
  } catch {
    // non-blocking if bucket not provisioned
  }
}

function matchesProjectFilter(
  msg: ProjectChatMessage,
  projectId: string,
  projectName: string
): boolean {
  if (!projectId) return true;
  if (msg.project_id === projectId) return true;
  if (projectName && msg.project_name) {
    return msg.project_name.toLowerCase().trim() === projectName.toLowerCase().trim();
  }
  return false;
}

// GET /api/project-chat?projectId=...&projectName=...&limit=50&before=...&offset=0&userId=...
export async function GET(req: NextRequest) {
  try {
    const actor = await getAuthenticatedActor(req);
    if (!actor) {
      return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const projectId = searchParams.get('projectId')?.trim() || '';
    const projectName = searchParams.get('projectName')?.trim() || '';
    const userId = searchParams.get('userId')?.trim() || actor.user.id;
    const before = searchParams.get('before')?.trim() || '';
    const offset = Math.max(Number(searchParams.get('offset') || 0), 0);
    const limit = Math.min(Math.max(Number(searchParams.get('limit') || 50), 1), 200);

    const supabaseAdmin = getSupabaseAdmin();
    const byId = new Map<string, ProjectChatMessage>();
    let tableAvailable = true;

    const buildChatQuery = (columns: string) => {
      let q = supabaseAdmin
        .from('project_chat_messages')
        .select(columns)
        .order('created_at', { ascending: false })
        .limit(limit + 1);
      if (projectId) {
        q = q.eq('project_id', projectId);
      }
      if (before) {
        q = q.lt('created_at', before);
      } else if (offset > 0) {
        q = q.range(offset, offset + limit);
      }
      return q;
    };

    let { data, error } = await buildChatQuery(
      'id, project_id, sender_id, sender_name, sender_email, sender_department, message_type, content, bubble_color, attachments, task_payload, created_at'
    );

    if (error && isMissingChatRelationError(error)) {
      const baseRetry = await buildChatQuery(
        'id, project_id, sender_id, sender_name, sender_department, message_type, content, bubble_color, created_at'
      );
      data = baseRetry.data;
      error = baseRetry.error;
    }

    if (error) {
      if (isMissingChatRelationError(error)) {
        tableAvailable = false;
      } else {
        throw new Error(error.message);
      }
    } else if (Array.isArray(data)) {
      (data as unknown as ProjectChatMessage[]).forEach((m) => {
        if (m?.id && matchesProjectFilter(m, projectId, projectName)) {
          byId.set(m.id, m);
        }
      });
    }

    // Always also merge persistent fallback store so messages and attachments never vanish across environments
    const store = await readFreshFallbackStore();
    store.messages.forEach((m) => {
      if (m?.id && matchesProjectFilter(m, projectId, projectName)) {
        if (before && new Date(m.created_at).getTime() >= new Date(before).getTime()) {
          return;
        }
        const existing = byId.get(m.id);
        if (!existing) {
          byId.set(m.id, m);
        } else if (
          (!existing.attachments || existing.attachments.length === 0) &&
          m.attachments &&
          m.attachments.length > 0
        ) {
          byId.set(m.id, { ...existing, attachments: m.attachments });
        }
      }
    });

    const descSorted = Array.from(byId.values()).sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
    const pagedDesc = before ? descSorted.slice(0, limit) : descSorted.slice(offset, offset + limit);
    const hasMore = before ? descSorted.length > limit : descSorted.length > offset + limit;
    const messages = projectId ? [...pagedDesc].reverse() : pagedDesc;

    let userTheme: { chat_bubble_color: string; chat_room_theme: string } | null = null;
    if (userId) {
      const { data: prof, error: profErr } = await supabaseAdmin
        .from('user_profiles')
        .select('chat_bubble_color, chat_room_theme')
        .eq('id', userId)
        .maybeSingle();

      if (!profErr && prof) {
        userTheme = {
          chat_bubble_color: prof.chat_bubble_color || store.themes[userId]?.chat_bubble_color || '#10b981',
          chat_room_theme: prof.chat_room_theme || store.themes[userId]?.chat_room_theme || '#0c1938',
        };
      } else if (store.themes[userId]) {
        userTheme = {
          chat_bubble_color: store.themes[userId].chat_bubble_color || '#10b981',
          chat_room_theme: store.themes[userId].chat_room_theme || '#0c1938',
        };
      }
    }

    return NextResponse.json({
      success: true,
      messages,
      hasMore,
      totalCount: descSorted.length,
      userTheme,
      tableAvailable,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Failed to load project chat messages',
      },
      { status: 500 }
    );
  }
}

// POST /api/project-chat - Create a persistent chat note / CEO directive / assigned task card (with optional photos & files)
export async function POST(req: NextRequest) {
  try {
    const actor = await getAuthenticatedActor(req);
    if (!actor) {
      return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
    }

    const body = await req.json();
    const {
      projectId,
      projectName,
      messageType = 'note',
      content = '',
      bubbleColor = '#10b981',
      taskPayload = {},
      attachments = [],
      notifyMentions = true,
    } = body || {};
    const senderId = actor.user.id;
    const senderName = actor.profile.full_name || String(body?.senderName || 'Studio Member');
    const senderEmail = actor.profile.email || String(body?.senderEmail || '');
    const senderDepartment = actor.profile.department || String(body?.senderDepartment || 'Studio');

    const cleanAttachments: ProjectChatAttachment[] = Array.isArray(attachments)
      ? attachments.filter((a): a is ProjectChatAttachment => Boolean(a && a.url && a.name))
      : [];

    const cleanContent = String(content || '').trim();

    if (!projectId || (!cleanContent && cleanAttachments.length === 0)) {
      return NextResponse.json(
        { success: false, error: 'projectId and message text or attachment are required.' },
        { status: 400 }
      );
    }

    const nowIso = new Date().toISOString();
    const record: ProjectChatMessage = {
      id: crypto.randomUUID(),
      project_id: String(projectId),
      project_name: projectName ? String(projectName) : null,
      sender_id: senderId ? String(senderId) : null,
      sender_name: String(senderName || senderEmail || 'Studio Member'),
      sender_email: senderEmail ? String(senderEmail) : null,
      sender_department: String(senderDepartment || 'Studio'),
      message_type: String(messageType || 'note'),
      content: cleanContent,
      bubble_color: String(bubbleColor || '#10b981'),
      task_payload: taskPayload && typeof taskPayload === 'object' ? taskPayload : {},
      attachments: cleanAttachments,
      created_at: nowIso,
    };

    const supabaseAdmin = getSupabaseAdmin();
    let savedMessage: ProjectChatMessage = record;

    // 1. Always persist cleanly in the fallback store so messages never disappear
    const store = await readFreshFallbackStore();
    store.messages.push(record);
    await writeFreshFallbackStore(store);

    // 2. Also insert into public.project_chat_messages (omit optional project_name for Postgres compatibility)
    const dbRecord = {
      id: record.id,
      project_id: record.project_id,
      sender_id: record.sender_id,
      sender_name: record.sender_name,
      sender_email: record.sender_email,
      sender_department: record.sender_department,
      message_type: record.message_type,
      content: record.content,
      bubble_color: record.bubble_color,
      task_payload: record.task_payload,
      attachments: record.attachments,
      created_at: record.created_at,
    };
    let { data: inserted, error } = await supabaseAdmin
      .from('project_chat_messages')
      .insert([dbRecord])
      .select(
        'id, project_id, sender_id, sender_name, sender_email, sender_department, message_type, content, bubble_color, attachments, task_payload, created_at'
      )
      .maybeSingle();

    if (error && isMissingChatRelationError(error)) {
      const baseInsert = {
        id: record.id,
        project_id: record.project_id,
        sender_id: record.sender_id,
        sender_name: record.sender_name,
        sender_department: record.sender_department,
        message_type: record.message_type,
        content: record.content,
        bubble_color: record.bubble_color,
        created_at: record.created_at,
      };
      const baseRetry = await supabaseAdmin
        .from('project_chat_messages')
        .insert([baseInsert])
        .select(
          'id, project_id, sender_id, sender_name, sender_department, message_type, content, bubble_color, created_at'
        )
        .maybeSingle();
      inserted = baseRetry.data as typeof inserted;
      error = baseRetry.error;
    }

    if (error) {
      if (!isMissingChatRelationError(error)) {
        console.warn('[API project-chat POST] DB insert warning (saved in store):', error.message);
      }
    } else if (inserted) {
      savedMessage = {
        ...record,
        ...(inserted as Partial<ProjectChatMessage>),
      };
    }

    // 3. Trigger @mention / explicit assignee email & in-app notifications (non-blocking)
    let mentionResult = { notifiedCount: 0, notifiedNames: [] as string[], emailSentCount: 0 };
    if (notifyMentions && (cleanContent.includes('@') || taskPayload?.assigneeId)) {
      try {
        mentionResult = await dispatchMentionNotifications({
          supabaseAdmin,
          text: cleanContent,
          taskTitle:
            messageType === 'task_assigned' && taskPayload?.title
              ? `Task Assigned (${projectName || 'Project'}): ${taskPayload.title}`
              : `Project Chat (${projectName || 'Studio Project'}): ${(
                  cleanContent || `${cleanAttachments.length} attachment(s)`
                ).slice(0, 80)}`,
          dueDate: taskPayload?.dueDate || undefined,
          priority: taskPayload?.priority || (messageType === 'ceo_directive' ? 'High' : 'Normal'),
          senderId: senderId ? String(senderId) : null,
          senderName: String(senderName || 'Studio Colleague'),
          senderEmail: senderEmail ? String(senderEmail) : undefined,
          linkUrl: FEATURE_FLAGS.ENABLE_SCRUM_MASTER_VIEW
            ? `/projects/${encodeURIComponent(String(projectId))}`
            : `/?chat=${encodeURIComponent(String(projectId))}`,
          projectId: String(projectId),
          explicitRecipientIds: taskPayload?.assigneeId ? [String(taskPayload.assigneeId)] : [],
        });
      } catch (mentionErr) {
        console.warn('[API project-chat POST] Mention dispatch warning:', mentionErr);
      }
    }

    // 4. Notify assigned project team members & CEO leadership about the new project chat message
    try {
      const [{ data: projRow }, { data: pipeRow }, { data: allProfiles }] = await Promise.all([
        supabaseAdmin
          .from('projects')
          .select('id, project_name, name, project_owner, project_manager_id, site_lead_id')
          .eq('id', String(projectId))
          .maybeSingle(),
        supabaseAdmin
          .from('ceo_pipeline_projects')
          .select('id, project_name, team, project_owner')
          .eq('id', String(projectId))
          .maybeSingle(),
        supabaseAdmin
          .from('user_profiles')
          .select('id, full_name, email, department'),
      ]);

      const profilesList = (allProfiles || []) as Array<{
        id: string;
        full_name?: string | null;
        email?: string | null;
        department?: string | null;
      }>;
      const alreadyMentionedNames = new Set(
        (mentionResult.notifiedNames || []).map((n) => n.trim().toLowerCase())
      );

      const teamText = [
        projRow?.project_owner,
        pipeRow?.team,
        pipeRow?.project_owner,
      ]
        .filter(Boolean)
        .join(',')
        .toLowerCase();

      const recipientIds = new Set<string>();
      if (projRow?.project_manager_id) recipientIds.add(String(projRow.project_manager_id));
      if (projRow?.site_lead_id) recipientIds.add(String(projRow.site_lead_id));

      for (const prof of profilesList) {
        if (!prof?.id) continue;
        if (senderId && prof.id === String(senderId)) continue;
        if (senderEmail && prof.email && prof.email.toLowerCase() === String(senderEmail).toLowerCase()) {
          continue;
        }
        const pNameLower = (prof.full_name || '').trim().toLowerCase();
        if (pNameLower && alreadyMentionedNames.has(pNameLower)) continue;

        const deptLower = (prof.department || '').toLowerCase().trim();
        const isExec = deptLower === 'ceo' || deptLower === 'super_admin';
        const isOnTeam = Boolean(pNameLower && teamText.includes(pNameLower));
        if (isExec || isOnTeam) {
          recipientIds.add(prof.id);
        }
      }

      if (recipientIds.size > 0) {
        const displayProject =
          projectName || projRow?.project_name || projRow?.name || pipeRow?.project_name || 'Project Chat';
        const snippet = cleanContent
          ? cleanContent.slice(0, 140)
          : `Shared ${cleanAttachments.length} attachment(s)`;

        await dispatchDirectEmployeeNotifications({
          supabaseAdmin,
          recipientIds: Array.from(recipientIds),
          type: 'PROJECT_CHAT',
          title: `💬 ${String(senderName || 'Teammate')} • ${displayProject}`,
          message: snippet,
          senderName: String(senderName || 'Studio Member'),
          senderId: senderId ? String(senderId) : null,
          linkUrl: FEATURE_FLAGS.ENABLE_SCRUM_MASTER_VIEW
            ? `/projects/${encodeURIComponent(String(projectId))}`
            : `/?chat=${encodeURIComponent(String(projectId))}`,
          priority: messageType === 'ceo_directive' ? 'High' : 'Normal',
          projectId: String(projectId),
          alsoNotifyCeoDrawer: true,
        });
      }
    } catch (chatNotifErr) {
      console.warn('[API project-chat POST] Team chat notification warning:', chatNotifErr);
    }

    return NextResponse.json({
      success: true,
      message: savedMessage,
      mentionResult,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Failed to send project chat message',
      },
      { status: 500 }
    );
  }
}

// PATCH /api/project-chat - Save user's chat_bubble_color and/or chat_room_theme
export async function PATCH(req: NextRequest) {
  try {
    const actor = await getAuthenticatedActor(req);
    if (!actor) {
      return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
    }

    const body = await req.json();
    const { chatBubbleColor, chatRoomTheme } = body || {};
    const userId = actor.user.id;

    const updates: Record<string, string> = {};
    if (chatBubbleColor) updates.chat_bubble_color = String(chatBubbleColor);
    if (chatRoomTheme) updates.chat_room_theme = String(chatRoomTheme);

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ success: true });
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { error } = await supabaseAdmin
      .from('user_profiles')
      .update(updates)
      .eq('id', userId);

    const store = await readFreshFallbackStore();
    store.themes[String(userId)] = {
      ...(store.themes[String(userId)] || {}),
      ...updates,
    };
    await writeFreshFallbackStore(store);

    if (error && !isMissingChatRelationError(error)) {
      console.warn('[API project-chat PATCH] Profile theme update notice:', error.message);
    }

    return NextResponse.json({
      success: true,
      theme: store.themes[String(userId)],
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Failed to update chat theme',
      },
      { status: 500 }
    );
  }
}
