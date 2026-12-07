'use client';

import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabaseClient';
import { cachedQuery, invalidateQueryCache } from '@/lib/queryCache';
import { compressImage } from '@/lib/compressImage';
import {
  EMPTY_COUNTS,
  type LinkableEntityOption,
  type NoteAttachmentRecord,
  type NoteListItem,
  type NotesCountsSummary,
  type ProjectReferenceOption,
  type StudioStaffOption,
} from './types';

export interface FetchNotesListParams {
  q?: string;
  view?: string;
  type?: string;
  projectId?: string;
  ownerId?: string;
  from?: string;
  to?: string;
  offset?: number;
  limit?: number;
}

export interface NotesListResponse {
  notes: NoteListItem[];
  hasMore: boolean;
  counts: NotesCountsSummary;
}

export async function fetchNotesListCached(
  params: FetchNotesListParams
): Promise<NotesListResponse> {
  const qs = new URLSearchParams();
  if (params.q) qs.set('q', params.q);
  if (params.view) qs.set('view', params.view);
  if (params.type) qs.set('type', params.type);
  if (params.projectId) qs.set('projectId', params.projectId);
  if (params.ownerId) qs.set('ownerId', params.ownerId);
  if (params.from) qs.set('from', params.from);
  if (params.to) qs.set('to', params.to);
  qs.set('limit', String(params.limit ?? 50));
  qs.set('offset', String(params.offset ?? 0));

  const queryStr = qs.toString();
  const cacheKey = `notes:list:${queryStr}`;

  return cachedQuery(cacheKey, 15_000, async () => {
    const supabaseClient = createClient();
    const { data: { session } } = await supabaseClient.auth.getSession();
    const headers: Record<string, string> = {};
    if (session?.access_token) {
      headers.Authorization = `Bearer ${session.access_token}`;
    }
    const res = await fetch(`/api/notes?${queryStr}`, { headers, cache: 'no-store' });
    const json = (await res.json()) as {
      success?: boolean;
      notes?: NoteListItem[];
      hasMore?: boolean;
      counts?: NotesCountsSummary;
      error?: string;
    };
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Failed to load notes');
    }
    return {
      notes: json.notes || [],
      hasMore: Boolean(json.hasMore),
      counts: json.counts || EMPTY_COUNTS,
    };
  });
}

export function invalidateNotesCaches(): void {
  invalidateQueryCache('notes:');
}

export interface NotesReferenceData {
  staff: StudioStaffOption[];
  projects: ProjectReferenceOption[];
}

export async function fetchNoteReferencesCached(
  supabase: SupabaseClient
): Promise<NotesReferenceData> {
  return cachedQuery('notes:refs:core', 60_000, async () => {
    const [staffRes, projRes, pipeRes] = await Promise.all([
      supabase
        .from('user_profiles')
        .select('id, full_name, email, department')
        .order('full_name', { ascending: true })
        .limit(200),
      supabase
        .from('projects')
        .select('id, project_code, project_name, name, company_name, status')
        .order('created_at', { ascending: false })
        .limit(150),
      supabase
        .from('ceo_pipeline_projects')
        .select('id, sr_no, project_name, company_name, status')
        .order('created_at', { ascending: false })
        .limit(150),
    ]);

    const staff: StudioStaffOption[] = (staffRes.data || []).map((u) => ({
      id: String(u.id),
      full_name: String(u.full_name || String(u.email || '').split('@')[0] || 'Staff Member'),
      email: String(u.email || ''),
      department: String(u.department || ''),
    }));

    const projectMap = new Map<string, ProjectReferenceOption>();
    (projRes.data || []).forEach((p) => {
      const name = String(p.project_name || p.name || '').trim();
      if (!name) return;
      projectMap.set(String(p.id), {
        id: String(p.id),
        project_code: String(p.project_code || 'PRJ'),
        project_name: name,
        company_name: String(p.company_name || ''),
        status: String(p.status || 'Active'),
      });
    });

    (pipeRes.data || []).forEach((p) => {
      const pid = String(p.id);
      const name = String(p.project_name || p.company_name || '').trim();
      if (!name || projectMap.has(pid)) return;
      projectMap.set(pid, {
        id: pid,
        project_code: String(p.sr_no || 'PRJ'),
        project_name: name,
        company_name: String(p.company_name || ''),
        status: String(p.status || 'WIP'),
      });
    });

    return {
      staff,
      projects: Array.from(projectMap.values()),
    };
  });
}

export async function fetchLinkableEntitiesByType(
  supabase: SupabaseClient,
  entityType: 'project' | 'vendor' | 'client' | 'task' | 'gfc_revision' | 'note'
): Promise<LinkableEntityOption[]> {
  return cachedQuery(`notes:linkables:${entityType}`, 45_000, async () => {
    if (entityType === 'project') {
      const refs = await fetchNoteReferencesCached(supabase);
      return refs.projects.map((p) => ({
        entity_type: 'project',
        entity_id: p.id,
        entity_label: p.project_name,
        sublabel: `${p.project_code}${p.company_name ? ` · ${p.company_name}` : ''}`,
      }));
    }

    if (entityType === 'vendor') {
      const { data } = await supabase
        .from('contractors')
        .select('id, name, phone, email')
        .order('created_at', { ascending: false })
        .limit(80);
      return (data || []).map((c) => ({
        entity_type: 'vendor',
        entity_id: String(c.id),
        entity_label: String(c.name || 'Vendor'),
        sublabel: [c.phone, c.email].filter(Boolean).join(' · ') || 'Vendor / Contractor',
      }));
    }

    if (entityType === 'client') {
      const refs = await fetchNoteReferencesCached(supabase);
      const uniqueClients = new Map<string, LinkableEntityOption>();
      refs.projects.forEach((p) => {
        const company = p.company_name.trim();
        if (!company) return;
        const key = company.toLowerCase();
        if (!uniqueClients.has(key)) {
          uniqueClients.set(key, {
            entity_type: 'client',
            entity_id: p.id,
            entity_label: company,
            sublabel: p.project_name,
          });
        }
      });
      return Array.from(uniqueClients.values());
    }

    if (entityType === 'task') {
      const { data } = await supabase
        .from('daily_tasks')
        .select('id, title, task_date, priority')
        .order('created_at', { ascending: false })
        .limit(50);
      return (data || []).map((t) => ({
        entity_type: 'task',
        entity_id: String(t.id),
        entity_label: String(t.title || 'Task'),
        sublabel: `${t.task_date || ''} · ${t.priority || 'Normal'}`,
      }));
    }

    if (entityType === 'gfc_revision') {
      const { data } = await supabase
        .from('architectural_drawings')
        .select('id, drawing_code, drawing_title, version, status')
        .order('created_at', { ascending: false })
        .limit(50);
      return (data || []).map((d) => ({
        entity_type: 'gfc_revision',
        entity_id: String(d.id),
        entity_label: `${d.drawing_code || 'DWG'} · ${d.drawing_title || 'Sheet'}`,
        sublabel: `${d.version || 'R0'} · ${d.status || ''}`,
      }));
    }

    // note backlinks
    const res = await fetchNotesListCached({ limit: 50, offset: 0 });
    return res.notes.map((n) => ({
      entity_type: 'note',
      entity_id: n.id,
      entity_label: n.title,
      sublabel: n.project_name || n.note_type,
    }));
  });
}

export async function uploadNoteAttachmentFile(
  supabase: SupabaseClient,
  noteId: string,
  file: File,
  kind: 'photo' | 'voice' | 'file'
): Promise<NoteAttachmentRecord> {
  const preparedFile = kind === 'photo' ? await compressImage(file) : file;

  const { data: { session } } = await supabase.auth.getSession();
  const authHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
  if (session?.access_token) {
    authHeaders.Authorization = `Bearer ${session.access_token}`;
  }

  const signRes = await fetch(`/api/notes/${encodeURIComponent(noteId)}/attachments`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      action: 'sign_upload',
      fileName: preparedFile.name,
      mimeType: preparedFile.type || 'application/octet-stream',
      kind,
    }),
  });
  const signJson = (await signRes.json()) as {
    success?: boolean;
    storagePath?: string;
    token?: string;
    publicUrl?: string;
    error?: string;
  };

  if (!signRes.ok || !signJson.success || !signJson.storagePath || !signJson.token) {
    throw new Error(signJson.error || 'Could not initialize file upload');
  }

  const { error: uploadErr } = await supabase.storage
    .from('note-attachments')
    .uploadToSignedUrl(signJson.storagePath, signJson.token, preparedFile, {
      contentType: preparedFile.type || 'application/octet-stream',
      upsert: true,
    });

  if (uploadErr) {
    throw new Error(uploadErr.message || 'Storage upload failed');
  }

  const recordRes = await fetch(`/api/notes/${encodeURIComponent(noteId)}/attachments`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      action: 'create_record',
      fileName: preparedFile.name,
      mimeType: preparedFile.type || 'application/octet-stream',
      kind,
      byteSize: preparedFile.size,
      storagePath: signJson.storagePath,
      publicUrl: signJson.publicUrl || '',
    }),
  });
  const recordJson = (await recordRes.json()) as {
    success?: boolean;
    attachment?: NoteAttachmentRecord;
    error?: string;
  };

  if (!recordRes.ok || !recordJson.success || !recordJson.attachment) {
    throw new Error(recordJson.error || 'Could not save attachment record');
  }

  invalidateNotesCaches();
  return recordJson.attachment;
}

export function formatRelativeMonoTime(iso?: string | null): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  const diffSec = Math.floor((Date.now() - dt.getTime()) / 1000);
  if (diffSec < 45) return 'now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d`;
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}
