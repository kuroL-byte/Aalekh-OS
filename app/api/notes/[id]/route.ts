import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import {
  fetchStaffNamesByIds,
  getAuthenticatedNoteClient,
  mapDbActionItemRow,
  mapDbAttachmentRow,
  mapDbLinkRow,
  mapDbNoteToListItem,
  mapDbNoteToRecord,
  mapDbVersionRow,
  normalizeNoteColor,
  normalizePlainText,
  NOTE_ACTION_ITEM_COLUMNS,
  NOTE_ATTACHMENT_COLUMNS,
  NOTE_COLOR_TAG_PREFIX,
  NOTE_DETAIL_COLUMNS,
  NOTE_LINK_COLUMNS,
  NOTE_LIST_COLUMNS,
  NOTE_TAG_COLUMNS,
  NOTE_VERSION_COLUMNS,
  refreshSignedMediaInTipTapDoc,
  signNoteAttachmentUrl,
  syncExtractedActionItems,
} from '@/lib/notes/server';
import {
  NOTE_TYPES,
  type NoteColorKey,
  type NoteLinkEntityType,
  type NoteType,
  type NoteVisibility,
  type TipTapNode,
} from '@/lib/notes/types';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { supabase, user } = await getAuthenticatedNoteClient(req);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { data: noteRow, error } = await supabase
      .from('notes')
      .select(NOTE_DETAIL_COLUMNS)
      .eq('id', id)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }
    if (!noteRow) {
      return NextResponse.json({ success: false, error: 'Note not found' }, { status: 404 });
    }

    const [tagsRes, linksRes, actionsRes, attachmentsRes, versionsRes, directBacklinksRes] =
      await Promise.all([
        supabase.from('note_tags').select(NOTE_TAG_COLUMNS).eq('note_id', id),
        supabase
          .from('note_links')
          .select(NOTE_LINK_COLUMNS)
          .eq('note_id', id)
          .order('created_at', { ascending: false }),
        supabase
          .from('note_action_items')
          .select(NOTE_ACTION_ITEM_COLUMNS)
          .eq('note_id', id)
          .order('created_at', { ascending: true }),
        supabase
          .from('note_attachments')
          .select(NOTE_ATTACHMENT_COLUMNS)
          .eq('note_id', id)
          .order('created_at', { ascending: false }),
        supabase
          .from('note_versions')
          .select(NOTE_VERSION_COLUMNS)
          .eq('note_id', id)
          .order('created_at', { ascending: false })
          .limit(25),
        supabase
          .from('note_links')
          .select('note_id')
          .eq('entity_type', 'note')
          .eq('entity_id', id),
      ]);

    const rawLinks = (linksRes.data || []) as Array<Record<string, unknown>>;
    const projectLinkRow = rawLinks.find((l) => String(l.entity_type) === 'project') || null;
    const projectLink = projectLinkRow
      ? {
          entity_id: String(projectLinkRow.entity_id),
          entity_label: String(projectLinkRow.entity_label || ''),
        }
      : null;

    const rawActions = (actionsRes.data || []) as Array<Record<string, unknown>>;
    const rawVersions = (versionsRes.data || []) as Array<Record<string, unknown>>;
    const staffMap = await fetchStaffNamesByIds(supabase, [
      ...rawActions.map((a) => (a.assignee_id ? String(a.assignee_id) : null)),
      ...rawVersions.map((v) => (v.edited_by ? String(v.edited_by) : null)),
    ]);

    // Find related notes via explicit backlinks or shared project link
    const relatedIds = new Set<string>(
      (directBacklinksRes.data || []).map((r) => String(r.note_id))
    );
    if (projectLink?.entity_id) {
      const { data: sharedProjNotes } = await supabase
        .from('note_links')
        .select('note_id')
        .eq('entity_type', 'project')
        .eq('entity_id', projectLink.entity_id);
      (sharedProjNotes || []).forEach((r) => relatedIds.add(String(r.note_id)));
    }
    relatedIds.delete(id);

    let backlinks: ReturnType<typeof mapDbNoteToListItem>[] = [];
    if (relatedIds.size > 0) {
      const { data: blRows } = await supabase
        .from('notes')
        .select(NOTE_LIST_COLUMNS)
        .in('id', Array.from(relatedIds).slice(0, 12))
        .order('updated_at', { ascending: false });
      backlinks = ((blRows || []) as Array<Record<string, unknown>>).map((r) =>
        mapDbNoteToListItem(r, [], null)
      );
    }

    const admin = getSupabaseAdmin();
    const noteTitle = String((noteRow as Record<string, unknown>).title || 'Untitled Note');
    const note = mapDbNoteToRecord(
      noteRow as unknown as Record<string, unknown>,
      (tagsRes.data || []).map((t) => String(t.tag)),
      projectLink
    );
    note.content_json = await refreshSignedMediaInTipTapDoc(admin, note.content_json);

    const attachments = await Promise.all(
      ((attachmentsRes.data || []) as Array<Record<string, unknown>>).map(async (row) => {
        const mapped = mapDbAttachmentRow(row);
        mapped.public_url = await signNoteAttachmentUrl(admin, mapped.public_url || mapped.storage_path);
        return mapped;
      })
    );

    return NextResponse.json({
      success: true,
      note,
      links: rawLinks.map(mapDbLinkRow),
      actionItems: rawActions.map((a, idx) => mapDbActionItemRow(a, idx, staffMap)),
      attachments,
      versions: rawVersions.map((v) => mapDbVersionRow(v, staffMap, noteTitle)),
      activityLogs: [],
      backlinks,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to load note' },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { supabase, user } = await getAuthenticatedNoteClient(req);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = (await req.json()) as {
      title?: string;
      note_type?: NoteType;
      visibility?: NoteVisibility;
      is_pinned?: boolean;
      is_archived?: boolean;
      project_id?: string | null;
      project_name?: string | null;
      content_json?: TipTapNode;
      content_text?: string;
      tags?: string[];
      color?: NoteColorKey;
      createSnapshot?: boolean;
      addLink?: {
        entity_type: NoteLinkEntityType;
        entity_id: string;
        entity_label: string;
        entity_meta?: Record<string, unknown>;
      };
      removeLinkId?: string;
      updateActionItem?: {
        id: string;
        assignee_id?: string | null;
        assignee_name?: string | null;
        due_date?: string | null;
        is_completed?: boolean;
      };
    };

    const { data: existing, error: existingErr } = await supabase
      .from('notes')
      .select(NOTE_DETAIL_COLUMNS)
      .eq('id', id)
      .maybeSingle();

    if (existingErr || !existing) {
      return NextResponse.json(
        { success: false, error: existingErr?.message || 'Note not found' },
        { status: 404 }
      );
    }

    // Verified note access via RLS above; use admin client for child-table bookkeeping
    const admin = getSupabaseAdmin();

    // Handle project link updates cleanly via note_links (since live `notes` stores project links in `note_links`)
    if (body.project_id !== undefined) {
      await admin
        .from('note_links')
        .delete()
        .eq('note_id', id)
        .eq('entity_type', 'project');
      if (body.project_id) {
        await admin.from('note_links').insert({
          note_id: id,
          entity_type: 'project',
          entity_id: body.project_id,
          entity_label: body.project_name || 'Linked Project',
        });
      }
    }

    // Handle Entity Link addition / removal
    if (body.addLink) {
      await admin
        .from('note_links')
        .delete()
        .eq('note_id', id)
        .eq('entity_type', body.addLink.entity_type)
        .eq('entity_id', body.addLink.entity_id);
      await admin.from('note_links').insert({
        note_id: id,
        entity_type: body.addLink.entity_type,
        entity_id: body.addLink.entity_id,
        entity_label: body.addLink.entity_label,
      });
    }

    if (body.removeLinkId) {
      await admin
        .from('note_links')
        .delete()
        .eq('id', body.removeLinkId)
        .eq('note_id', id);
    }

    // Handle Action Item metadata edit (`assignee_id`, `due_date`, `status`)
    if (body.updateActionItem?.id) {
      const actionUpdates: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };
      if (body.updateActionItem.assignee_id !== undefined) {
        actionUpdates.assignee_id = body.updateActionItem.assignee_id || null;
      }
      if (body.updateActionItem.due_date !== undefined) {
        actionUpdates.due_date = body.updateActionItem.due_date || null;
      }
      if (body.updateActionItem.is_completed !== undefined) {
        actionUpdates.status = body.updateActionItem.is_completed ? 'done' : 'open';
      }
      await admin
        .from('note_action_items')
        .update(actionUpdates)
        .eq('id', body.updateActionItem.id)
        .eq('note_id', id);
    }

    // Handle Tags replacement (preserving __color:* tag)
    if (Array.isArray(body.tags)) {
      const cleanTags = Array.from(
        new Set(
          body.tags
            .map((t) => String(t).trim())
            .filter((t) => Boolean(t) && !t.startsWith(NOTE_COLOR_TAG_PREFIX))
        )
      );
      await admin
        .from('note_tags')
        .delete()
        .eq('note_id', id)
        .not('tag', 'like', `${NOTE_COLOR_TAG_PREFIX}%`);
      if (cleanTags.length > 0) {
        await admin
          .from('note_tags')
          .upsert(
            cleanTags.map((tag) => ({ note_id: id, tag })),
            { onConflict: 'note_id,tag' }
          );
      }
    }

    // Handle Google Keep background color swatch update
    if (body.color !== undefined) {
      const nextColor = normalizeNoteColor(body.color);
      await admin
        .from('note_tags')
        .delete()
        .eq('note_id', id)
        .like('tag', `${NOTE_COLOR_TAG_PREFIX}%`);
      if (nextColor !== 'default') {
        await admin
          .from('note_tags')
          .upsert(
            { note_id: id, tag: `${NOTE_COLOR_TAG_PREFIX}${nextColor}` },
            { onConflict: 'note_id,tag' }
          );
      }
    }

    const updates: Record<string, unknown> = {};
    if (body.title !== undefined) updates.title = body.title.trim() || 'Untitled Note';
    if (body.note_type && NOTE_TYPES.includes(body.note_type)) updates.type = body.note_type;
    if (body.visibility && ['private', 'team', 'project'].includes(body.visibility)) {
      updates.visibility = body.visibility;
    }
    if (typeof body.is_pinned === 'boolean') updates.pinned = body.is_pinned;
    if (body.content_json) {
      updates.content_json = body.content_json;
      updates.content_text = normalizePlainText(body.content_json, body.content_text);
    } else if (body.content_text !== undefined) {
      updates.content_text = body.content_text;
    }

    let updatedRow = existing as unknown as Record<string, unknown>;
    if (Object.keys(updates).length > 0) {
      updates.updated_at = new Date().toISOString();
      const { data: patched, error: patchErr } = await supabase
        .from('notes')
        .update(updates)
        .eq('id', id)
        .select(NOTE_DETAIL_COLUMNS)
        .single();

      if (patchErr || !patched) {
        return NextResponse.json(
          { success: false, error: patchErr?.message || 'Failed to update note' },
          { status: 500 }
        );
      }
      updatedRow = patched as unknown as Record<string, unknown>;
    }

    let actionItems = undefined;
    if (body.content_json) {
      actionItems = await syncExtractedActionItems(admin, id, body.content_json);

      // Periodic snapshot (at most every 2 minutes unless explicitly requested)
      const { data: latestVersion } = await admin
        .from('note_versions')
        .select('created_at')
        .eq('note_id', id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      const elapsedMs = latestVersion?.created_at
        ? Date.now() - new Date(String(latestVersion.created_at)).getTime()
        : Infinity;

      if (body.createSnapshot || elapsedMs > 120_000) {
        await admin.from('note_versions').insert({
          note_id: id,
          edited_by: user.id,
          content_json: body.content_json,
        });
      }
    }

    const [linksRes, actionsRes, tagsRes, versionsRes] = await Promise.all([
      supabase
        .from('note_links')
        .select(NOTE_LINK_COLUMNS)
        .eq('note_id', id)
        .order('created_at', { ascending: false }),
      actionItems
        ? Promise.resolve({ data: null })
        : supabase
            .from('note_action_items')
            .select(NOTE_ACTION_ITEM_COLUMNS)
            .eq('note_id', id)
            .order('created_at', { ascending: true }),
      supabase.from('note_tags').select(NOTE_TAG_COLUMNS).eq('note_id', id),
      supabase
        .from('note_versions')
        .select(NOTE_VERSION_COLUMNS)
        .eq('note_id', id)
        .order('created_at', { ascending: false })
        .limit(25),
    ]);

    const rawLinks = (linksRes.data || []) as Array<Record<string, unknown>>;
    const projectLinkRow = rawLinks.find((l) => String(l.entity_type) === 'project') || null;
    const projectLink = projectLinkRow
      ? {
          entity_id: String(projectLinkRow.entity_id),
          entity_label: String(projectLinkRow.entity_label || ''),
        }
      : null;

    const rawActions = (actionsRes.data || []) as Array<Record<string, unknown>>;
    const rawVersions = (versionsRes.data || []) as Array<Record<string, unknown>>;
    const staffMap = await fetchStaffNamesByIds(supabase, [
      ...rawActions.map((a) => (a.assignee_id ? String(a.assignee_id) : null)),
      ...rawVersions.map((v) => (v.edited_by ? String(v.edited_by) : null)),
    ]);

    const noteTitle = String(updatedRow.title || 'Untitled Note');
    const note = mapDbNoteToRecord(
      updatedRow,
      (tagsRes.data || []).map((t) => String(t.tag)),
      projectLink
    );
    note.content_json = await refreshSignedMediaInTipTapDoc(admin, note.content_json);

    return NextResponse.json({
      success: true,
      note,
      links: rawLinks.map(mapDbLinkRow),
      actionItems: actionItems ?? rawActions.map((a, idx) => mapDbActionItemRow(a, idx, staffMap)),
      versions: rawVersions.map((v) => mapDbVersionRow(v, staffMap, noteTitle)),
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to update note' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { supabase, user } = await getAuthenticatedNoteClient(req);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { error } = await supabase
      .from('notes')
      .delete()
      .eq('id', id)
      .eq('owner_id', user.id);

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to delete note' },
      { status: 500 }
    );
  }
}
