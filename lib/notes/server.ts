import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import {
  extractActionItemsFromTipTap,
  extractPlainTextFromTipTap,
  NOTE_COLORS,
  NOTE_TYPES,
  type NoteActionItemRecord,
  type NoteAttachmentRecord,
  type NoteColorKey,
  type NoteLinkRecord,
  type NoteListItem,
  type NoteRecord,
  type NoteType,
  type NoteVersionRecord,
  type NoteVisibility,
  type TipTapNode,
} from './types';

export const NOTE_LIST_COLUMNS =
  'id, org_id, owner_id, owner_name, title, type, visibility, pinned, content_text, created_at, updated_at';

export const NOTE_DETAIL_COLUMNS =
  'id, org_id, owner_id, owner_name, title, type, visibility, pinned, content_json, content_text, created_at, updated_at';

export const NOTE_TAG_COLUMNS = 'note_id, tag';
export const NOTE_LINK_COLUMNS =
  'id, note_id, entity_type, entity_id, entity_label, created_at';
export const NOTE_ACTION_ITEM_COLUMNS =
  'id, note_id, text, assignee_id, due_date, status, task_id, created_at, updated_at';
export const NOTE_ATTACHMENT_COLUMNS =
  'id, note_id, url, kind, file_name, size_bytes, created_at';
export const NOTE_VERSION_COLUMNS =
  'id, note_id, content_json, edited_by, created_at';

export async function getAuthenticatedNoteClient(req?: Request): Promise<{
  supabase: SupabaseClient;
  user: User | null;
  displayName: string;
}> {
  const cookieStore = await cookies();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
  const anonKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key';

  let supabase: SupabaseClient = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Read-only cookie context in some Server Component renders
        }
      },
    },
  });

  const {
    data: { user: cookieUser },
  } = await supabase.auth.getUser();
  let user: User | null = cookieUser || null;

  if (!user && req) {
    const authHeader = req.headers.get('authorization') || '';
    const token = authHeader.toLowerCase().startsWith('bearer ')
      ? authHeader.slice(7).trim()
      : '';
    if (token) {
      const tokenClient = createClient(url, anonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
        global: { headers: { Authorization: `Bearer ${token}` } },
      });
      const { data } = await tokenClient.auth.getUser(token);
      if (data?.user) {
        user = data.user;
        supabase = tokenClient;
      }
    }
  }

  let displayName = user?.email?.split('@')[0] || 'Studio User';
  if (user?.id) {
    const { data: prof } = await supabase
      .from('user_profiles')
      .select('full_name')
      .eq('id', user.id)
      .maybeSingle();
    if (prof?.full_name) {
      displayName = String(prof.full_name);
    }
  }

  return { supabase, user, displayName };
}

export function normalizeNoteType(raw?: unknown): NoteType {
  const val = String(raw || '').trim();
  return NOTE_TYPES.includes(val as NoteType) ? (val as NoteType) : 'Design';
}

export function normalizeVisibility(raw?: unknown): NoteVisibility {
  const val = String(raw || '').trim();
  return val === 'private' || val === 'team' || val === 'project' ? val : 'team';
}

export const NOTE_COLOR_TAG_PREFIX = '__color:';

export function normalizeNoteColor(raw?: unknown): NoteColorKey {
  const val = String(raw || '').trim().toLowerCase();
  return NOTE_COLORS.includes(val as NoteColorKey) ? (val as NoteColorKey) : 'default';
}

export function extractNoteColorAndCleanTags(rawTags: string[]): {
  color: NoteColorKey;
  tags: string[];
} {
  let color: NoteColorKey = 'default';
  const tags: string[] = [];
  rawTags.forEach((raw) => {
    const t = String(raw || '').trim();
    if (!t) return;
    if (t.startsWith(NOTE_COLOR_TAG_PREFIX)) {
      color = normalizeNoteColor(t.slice(NOTE_COLOR_TAG_PREFIX.length));
    } else {
      tags.push(t);
    }
  });
  return { color, tags };
}

export function mapDbNoteToListItem(
  row: Record<string, unknown>,
  rawTags: string[] = [],
  projectLink?: { entity_id?: string | null; entity_label?: string | null } | null
): NoteListItem {
  const { color, tags } = extractNoteColorAndCleanTags(rawTags);
  return {
    id: String(row.id),
    owner_id: String(row.owner_id),
    owner_name: String(row.owner_name || ''),
    title: String(row.title || 'Untitled Note'),
    note_type: normalizeNoteType(row.type),
    visibility: normalizeVisibility(row.visibility),
    is_pinned: Boolean(row.pinned),
    project_id: projectLink?.entity_id ? String(projectLink.entity_id) : null,
    project_name: projectLink?.entity_label ? String(projectLink.entity_label) : null,
    content_text: String(row.content_text || ''),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
    tags,
    color,
  };
}

export function mapDbNoteToRecord(
  row: Record<string, unknown>,
  rawTags: string[] = [],
  projectLink?: { entity_id?: string | null; entity_label?: string | null } | null
): NoteRecord {
  const base = mapDbNoteToListItem(row, rawTags, projectLink);
  return {
    ...base,
    is_archived: false,
    content_json: (row.content_json as TipTapNode) || {
      type: 'doc',
      content: [{ type: 'paragraph' }],
    },
  };
}

export async function fetchStaffNamesByIds(
  supabase: SupabaseClient,
  ids: Array<string | null | undefined>
): Promise<Map<string, string>> {
  const cleanIds = Array.from(
    new Set(ids.map((v) => (v ? String(v).trim() : '')).filter(Boolean))
  );
  const nameMap = new Map<string, string>();
  if (cleanIds.length === 0) return nameMap;

  const { data } = await supabase
    .from('user_profiles')
    .select('id, full_name, email')
    .in('id', cleanIds);

  (data || []).forEach((u) => {
    const name = String(u.full_name || String(u.email || '').split('@')[0] || 'Studio User');
    nameMap.set(String(u.id), name);
  });
  return nameMap;
}

export function mapDbActionItemRow(
  row: Record<string, unknown>,
  idx: number,
  staffNameMap: Map<string, string>
): NoteActionItemRecord {
  const assigneeId = row.assignee_id ? String(row.assignee_id) : null;
  return {
    id: String(row.id),
    note_id: String(row.note_id),
    item_key: String(row.id),
    title: String(row.text || ''),
    is_completed: String(row.status || 'open') === 'done',
    assignee_id: assigneeId,
    assignee_name: assigneeId ? staffNameMap.get(assigneeId) || null : null,
    due_date: row.due_date ? String(row.due_date) : null,
    task_id: row.task_id ? String(row.task_id) : null,
    sort_order: idx,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at || row.created_at),
  };
}

export function mapDbLinkRow(row: Record<string, unknown>): NoteLinkRecord {
  return {
    id: String(row.id),
    note_id: String(row.note_id),
    entity_type: String(row.entity_type || 'project') as NoteLinkRecord['entity_type'],
    entity_id: String(row.entity_id || ''),
    entity_label: String(row.entity_label || ''),
    entity_meta: {},
    created_at: String(row.created_at),
  };
}

const NOTE_ATTACHMENT_SIGNED_TTL_SECONDS = 60 * 60 * 24 * 7;

export function extractNoteAttachmentStoragePath(rawUrl?: string | null): string | null {
  const val = String(rawUrl || '').trim();
  if (!val || val.startsWith('blob:') || val.startsWith('data:')) return null;
  const match = val.match(
    /\/storage\/v1\/object\/(?:public|sign|authenticated)\/note-attachments\/([^?#]+)/i
  );
  if (match?.[1]) {
    try {
      return decodeURIComponent(match[1]);
    } catch {
      return match[1];
    }
  }
  if (!/^https?:\/\//i.test(val) && !val.startsWith('/')) {
    return val.replace(/^note-attachments\//, '');
  }
  return null;
}

export async function signNoteAttachmentUrl(
  admin: SupabaseClient,
  rawUrl?: string | null
): Promise<string | null> {
  const val = String(rawUrl || '').trim();
  if (!val) return null;
  const storagePath = extractNoteAttachmentStoragePath(val);
  if (!storagePath) return val;
  const { data, error } = await admin.storage
    .from('note-attachments')
    .createSignedUrl(storagePath, NOTE_ATTACHMENT_SIGNED_TTL_SECONDS);
  if (error || !data?.signedUrl) {
    return val;
  }
  return data.signedUrl;
}

export async function refreshSignedMediaInTipTapDoc(
  admin: SupabaseClient,
  doc: TipTapNode | null | undefined
): Promise<TipTapNode> {
  if (!doc || typeof doc !== 'object') {
    return { type: 'doc', content: [{ type: 'paragraph' }] };
  }
  const cache = new Map<string, string>();
  const resolveUrl = async (src: unknown): Promise<string> => {
    const raw = String(src || '').trim();
    if (!raw) return '';
    if (cache.has(raw)) return cache.get(raw)!;
    const signed = (await signNoteAttachmentUrl(admin, raw)) || raw;
    cache.set(raw, signed);
    return signed;
  };

  const walkNode = async (node: TipTapNode): Promise<TipTapNode> => {
    const cloned: TipTapNode = { ...node };
    if (cloned.attrs && typeof cloned.attrs === 'object') {
      if (
        (cloned.type === 'image' || cloned.type === 'audioAttachment') &&
        typeof cloned.attrs.src === 'string'
      ) {
        const nextSrc = await resolveUrl(cloned.attrs.src);
        cloned.attrs = { ...cloned.attrs, src: nextSrc };
      }
    }
    if (Array.isArray(cloned.content)) {
      cloned.content = await Promise.all(cloned.content.map(walkNode));
    }
    return cloned;
  };

  return walkNode(doc);
}

export function mapDbAttachmentRow(row: Record<string, unknown>): NoteAttachmentRecord {
  const url = row.url ? String(row.url) : '';
  const storagePath = extractNoteAttachmentStoragePath(url) || url;
  return {
    id: String(row.id),
    note_id: String(row.note_id),
    uploaded_by: '',
    kind: (String(row.kind || 'file') as NoteAttachmentRecord['kind']),
    file_name: String(row.file_name || 'Attachment'),
    mime_type: 'application/octet-stream',
    byte_size: Number(row.size_bytes || 0),
    storage_path: storagePath,
    public_url: url || null,
    created_at: String(row.created_at),
  };
}

export function mapDbVersionRow(
  row: Record<string, unknown>,
  staffNameMap: Map<string, string>,
  fallbackTitle: string
): NoteVersionRecord {
  const editorId = row.edited_by ? String(row.edited_by) : '';
  const contentJson = (row.content_json as TipTapNode) || {
    type: 'doc',
    content: [{ type: 'paragraph' }],
  };
  return {
    id: String(row.id),
    note_id: String(row.note_id),
    editor_id: editorId,
    editor_name: (editorId && staffNameMap.get(editorId)) || 'Studio User',
    title: fallbackTitle,
    content_json: contentJson,
    content_text: extractPlainTextFromTipTap(contentJson),
    created_at: String(row.created_at),
  };
}

/**
 * Synchronizes checklists inside a TipTap document with live `public.note_action_items`
 * (`id, note_id, text, assignee_id, due_date, status, task_id, created_at, updated_at`).
 */
export async function syncExtractedActionItems(
  supabase: SupabaseClient,
  noteId: string,
  contentJson: TipTapNode
): Promise<NoteActionItemRecord[]> {
  const extracted = extractActionItemsFromTipTap(contentJson);

  const { data: existingRows } = await supabase
    .from('note_action_items')
    .select(NOTE_ACTION_ITEM_COLUMNS)
    .eq('note_id', noteId)
    .order('created_at', { ascending: true });

  const existingList = (existingRows || []) as Array<Record<string, unknown>>;
  const existingByNormText = new Map<string, Record<string, unknown>>();
  existingList.forEach((row) => {
    const key = String(row.text || '').trim().toLowerCase();
    if (key && !existingByNormText.has(key)) {
      existingByNormText.set(key, row);
    }
  });

  const extractedByNormText = new Map<string, { title: string; is_completed: boolean }>();
  extracted.forEach((item) => {
    const key = item.title.trim().toLowerCase();
    if (key && !extractedByNormText.has(key)) {
      extractedByNormText.set(key, { title: item.title, is_completed: item.is_completed });
    }
  });

  const idsToDelete = existingList
    .filter((row) => !extractedByNormText.has(String(row.text || '').trim().toLowerCase()))
    .map((row) => String(row.id));

  if (idsToDelete.length > 0) {
    await supabase
      .from('note_action_items')
      .delete()
      .eq('note_id', noteId)
      .in('id', idsToDelete);
  }

  const nowIso = new Date().toISOString();
  const toInsert: Array<{ note_id: string; text: string; status: string }> = [];

  for (const [normKey, item] of extractedByNormText.entries()) {
    const existing = existingByNormText.get(normKey);
    const nextStatus = item.is_completed ? 'done' : 'open';
    if (!existing) {
      toInsert.push({
        note_id: noteId,
        text: item.title,
        status: nextStatus,
      });
    } else if (String(existing.status || 'open') !== nextStatus) {
      await supabase
        .from('note_action_items')
        .update({ status: nextStatus, updated_at: nowIso })
        .eq('id', String(existing.id));
    }
  }

  if (toInsert.length > 0) {
    await supabase.from('note_action_items').insert(toInsert);
  }

  const { data: updatedRows } = await supabase
    .from('note_action_items')
    .select(NOTE_ACTION_ITEM_COLUMNS)
    .eq('note_id', noteId)
    .order('created_at', { ascending: true });

  const finalRows = (updatedRows || []) as Array<Record<string, unknown>>;
  const staffMap = await fetchStaffNamesByIds(
    supabase,
    finalRows.map((r) => (r.assignee_id ? String(r.assignee_id) : null))
  );

  return finalRows.map((row, idx) => mapDbActionItemRow(row, idx, staffMap));
}

export function normalizePlainText(contentJson?: TipTapNode | null, fallbackText?: string): string {
  if (typeof fallbackText === 'string' && fallbackText.trim()) {
    return fallbackText.trim();
  }
  return extractPlainTextFromTipTap(contentJson);
}

export async function logNoteActivity(): Promise<void> {
  // Live Supabase schema does not include `note_activity_logs`; no-op safely.
  return;
}
