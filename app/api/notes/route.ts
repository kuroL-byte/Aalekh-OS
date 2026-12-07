import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import {
  getAuthenticatedNoteClient,
  mapDbNoteToListItem,
  mapDbNoteToRecord,
  normalizeNoteColor,
  normalizePlainText,
  NOTE_COLOR_TAG_PREFIX,
  NOTE_DETAIL_COLUMNS,
  NOTE_LIST_COLUMNS,
  NOTE_TAG_COLUMNS,
  syncExtractedActionItems,
} from '@/lib/notes/server';
import { getNoteTemplate } from '@/lib/notes/templates';
import {
  EMPTY_COUNTS,
  NOTE_TYPES,
  type NoteColorKey,
  type NoteListItem,
  type NotesCountsSummary,
  type NoteType,
  type NoteVisibility,
  type TipTapNode,
} from '@/lib/notes/types';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const { supabase, user } = await getAuthenticatedNoteClient(req);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const q = (searchParams.get('q') || '').trim();
    const view = (searchParams.get('view') || 'all').toLowerCase();
    const typeFilter = searchParams.get('type')?.trim() || '';
    const projectIdFilter = searchParams.get('projectId')?.trim() || '';
    const ownerIdFilter = searchParams.get('ownerId')?.trim() || '';
    const fromDate = searchParams.get('from')?.trim() || '';
    const toDate = searchParams.get('to')?.trim() || '';
    const limitParam = Math.min(50, Math.max(1, Number(searchParams.get('limit') || 50)));
    const offsetParam = Math.max(0, Number(searchParams.get('offset') || 0));

    let projectFilteredNoteIds: string[] | null = null;
    if (projectIdFilter) {
      const { data: projLinks } = await supabase
        .from('note_links')
        .select('note_id')
        .eq('entity_type', 'project')
        .eq('entity_id', projectIdFilter);
      projectFilteredNoteIds = (projLinks || []).map((r) => String(r.note_id));
      if (projectFilteredNoteIds.length === 0) {
        return NextResponse.json({
          success: true,
          notes: [],
          hasMore: false,
          counts: { ...EMPTY_COUNTS, byType: { ...EMPTY_COUNTS.byType } },
        });
      }
    }

    let query = supabase
      .from('notes')
      .select(NOTE_LIST_COLUMNS)
      .order('pinned', { ascending: false })
      .order('updated_at', { ascending: false })
      .range(offsetParam, offsetParam + limitParam);

    if (view === 'pinned') {
      query = query.eq('pinned', true);
    } else if (view === 'mine') {
      query = query.eq('owner_id', user.id);
    } else if (view === 'shared') {
      query = query.in('visibility', ['team', 'project']);
    }

    if (typeFilter && NOTE_TYPES.includes(typeFilter as NoteType)) {
      query = query.eq('type', typeFilter);
    }
    if (projectFilteredNoteIds) {
      query = query.in('id', projectFilteredNoteIds);
    }
    if (ownerIdFilter) {
      query = query.eq('owner_id', ownerIdFilter);
    }
    if (fromDate && /^\d{4}-\d{2}-\d{2}$/.test(fromDate)) {
      query = query.gte('updated_at', `${fromDate}T00:00:00Z`);
    }
    if (toDate && /^\d{4}-\d{2}-\d{2}$/.test(toDate)) {
      query = query.lte('updated_at', `${toDate}T23:59:59Z`);
    }

    if (q) {
      query = query.textSearch('search_vector', q, {
        type: 'websearch',
        config: 'english',
      });
    }

    const [notesRes, metaRowsRes] = await Promise.all([
      query,
      supabase
        .from('notes')
        .select('id, owner_id, type, visibility, pinned')
        .limit(500),
    ]);

    let rawNotes = (notesRes.data || []) as Array<Record<string, unknown>>;

    // Fallback to ilike if websearch returns syntax failure on special tokens
    if (notesRes.error && q) {
      const safeLike = `%${q.replace(/[%_]/g, '')}%`;
      const fallbackRes = await supabase
        .from('notes')
        .select(NOTE_LIST_COLUMNS)
        .or(`title.ilike.${safeLike},content_text.ilike.${safeLike}`)
        .order('pinned', { ascending: false })
        .order('updated_at', { ascending: false })
        .range(offsetParam, offsetParam + limitParam);
      rawNotes = (fallbackRes.data || []) as Array<Record<string, unknown>>;
    } else if (notesRes.error) {
      return NextResponse.json(
        { success: false, error: notesRes.error.message },
        { status: 500 }
      );
    }

    const hasMore = rawNotes.length > limitParam;
    const sliced = rawNotes.slice(0, limitParam);
    const noteIds = sliced.map((n) => String(n.id));

    const tagsByNote = new Map<string, string[]>();
    const projectLinkByNote = new Map<
      string,
      { entity_id: string; entity_label: string }
    >();

    if (noteIds.length > 0) {
      const [tagRowsRes, linkRowsRes] = await Promise.all([
        supabase
          .from('note_tags')
          .select(NOTE_TAG_COLUMNS)
          .in('note_id', noteIds),
        supabase
          .from('note_links')
          .select('note_id, entity_id, entity_label')
          .in('note_id', noteIds)
          .eq('entity_type', 'project'),
      ]);

      (tagRowsRes.data || []).forEach((row) => {
        const nid = String(row.note_id);
        const list = tagsByNote.get(nid) || [];
        list.push(String(row.tag));
        tagsByNote.set(nid, list);
      });

      (linkRowsRes.data || []).forEach((row) => {
        const nid = String(row.note_id);
        if (!projectLinkByNote.has(nid)) {
          projectLinkByNote.set(nid, {
            entity_id: String(row.entity_id),
            entity_label: String(row.entity_label || ''),
          });
        }
      });
    }

    const notes: NoteListItem[] = sliced.map((row) => {
      const id = String(row.id);
      return mapDbNoteToListItem(
        row,
        tagsByNote.get(id) || [],
        projectLinkByNote.get(id) || null
      );
    });

    const counts: NotesCountsSummary = {
      ...EMPTY_COUNTS,
      byType: { ...EMPTY_COUNTS.byType },
    };

    ((metaRowsRes.data || []) as Array<{
      id: string;
      owner_id: string;
      type: NoteType;
      visibility: NoteVisibility;
      pinned: boolean;
    }>).forEach((m) => {
      counts.all += 1;
      if (m.pinned) counts.pinned += 1;
      if (m.owner_id === user.id) counts.mine += 1;
      if (m.visibility === 'team' || m.visibility === 'project') counts.shared += 1;
      if (m.type && counts.byType[m.type] !== undefined) {
        counts.byType[m.type] += 1;
      }
    });

    return NextResponse.json({
      success: true,
      notes,
      hasMore,
      counts,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to load notes' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const { supabase, user, displayName } = await getAuthenticatedNoteClient(req);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = (await req.json()) as {
      title?: string;
      note_type?: NoteType;
      visibility?: NoteVisibility;
      is_pinned?: boolean;
      project_id?: string | null;
      project_name?: string | null;
      content_json?: TipTapNode;
      content_text?: string;
      tags?: string[];
      color?: NoteColorKey;
      useTemplate?: boolean;
    };

    const noteType: NoteType = NOTE_TYPES.includes(body.note_type as NoteType)
      ? (body.note_type as NoteType)
      : 'Design';
    const visibility: NoteVisibility = ['private', 'team', 'project'].includes(
      String(body.visibility || '')
    )
      ? (body.visibility as NoteVisibility)
      : body.project_id
      ? 'project'
      : 'team';

    // Default new notes to blank unless useTemplate === true is explicitly requested
    const shouldUseTemplate = body.useTemplate === true;
    const template = shouldUseTemplate ? getNoteTemplate(noteType, body.project_name) : null;
    const contentJson: TipTapNode =
      body.content_json ||
      (template ? template.content : { type: 'doc', content: [{ type: 'paragraph' }] });
    const title =
      (body.title || '').trim() || (template ? template.defaultTitle : 'Untitled Note');
    const contentText = normalizePlainText(contentJson, body.content_text);
    const noteColor = normalizeNoteColor(body.color);

    const { data: created, error } = await supabase
      .from('notes')
      .insert({
        org_id: 'archemist-studio',
        owner_id: user.id,
        owner_name: displayName,
        title,
        type: noteType,
        visibility,
        pinned: Boolean(body.is_pinned),
        content_json: contentJson,
        content_text: contentText,
      })
      .select(NOTE_DETAIL_COLUMNS)
      .single();

    if (error || !created) {
      return NextResponse.json(
        { success: false, error: error?.message || 'Failed to create note' },
        { status: 500 }
      );
    }

    const createdRow = created as unknown as Record<string, unknown>;
    const noteId = String(createdRow.id);
    const cleanTags = Array.from(
      new Set(
        (body.tags || [])
          .map((t) => String(t).trim())
          .filter((t) => Boolean(t) && !t.startsWith(NOTE_COLOR_TAG_PREFIX))
      )
    );
    const tagsToInsert =
      noteColor !== 'default'
        ? [...cleanTags, `${NOTE_COLOR_TAG_PREFIX}${noteColor}`]
        : cleanTags;

    if (tagsToInsert.length > 0) {
      await supabase
        .from('note_tags')
        .insert(tagsToInsert.map((tag) => ({ note_id: noteId, tag })));
    }

    let projectLink: { entity_id: string; entity_label: string } | null = null;
    if (body.project_id && body.project_name) {
      await supabase.from('note_links').insert({
        note_id: noteId,
        entity_type: 'project',
        entity_id: body.project_id,
        entity_label: body.project_name,
      });
      projectLink = {
        entity_id: body.project_id,
        entity_label: body.project_name,
      };
    }

    const admin = getSupabaseAdmin();
    const actionItems = await syncExtractedActionItems(admin, noteId, contentJson);

    await admin.from('note_versions').insert({
      note_id: noteId,
      edited_by: user.id,
      content_json: contentJson,
    });

    return NextResponse.json(
      {
        success: true,
        note: mapDbNoteToRecord(createdRow, tagsToInsert, projectLink),
        actionItems,
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to create note' },
      { status: 500 }
    );
  }
}
