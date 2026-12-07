import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import {
  getAuthenticatedNoteClient,
  mapDbNoteToRecord,
  normalizePlainText,
  NOTE_DETAIL_COLUMNS,
  NOTE_TAG_COLUMNS,
  NOTE_VERSION_COLUMNS,
  syncExtractedActionItems,
} from '@/lib/notes/server';
import type { TipTapNode } from '@/lib/notes/types';

export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string; versionId: string }> }
) {
  try {
    const { id, versionId } = await context.params;
    const { supabase, user } = await getAuthenticatedNoteClient(req);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { data: versionRow, error: verErr } = await supabase
      .from('note_versions')
      .select(NOTE_VERSION_COLUMNS)
      .eq('id', versionId)
      .eq('note_id', id)
      .maybeSingle();

    if (verErr || !versionRow) {
      return NextResponse.json(
        { success: false, error: verErr?.message || 'Version snapshot not found' },
        { status: 404 }
      );
    }

    const restoredDoc = versionRow.content_json as TipTapNode;
    const contentText = normalizePlainText(restoredDoc);
    const { data: restoredNote, error: updateErr } = await supabase
      .from('notes')
      .update({
        content_json: restoredDoc,
        content_text: contentText,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select(NOTE_DETAIL_COLUMNS)
      .single();

    if (updateErr || !restoredNote) {
      return NextResponse.json(
        { success: false, error: updateErr?.message || 'Failed to restore note version' },
        { status: 500 }
      );
    }

    const admin = getSupabaseAdmin();
    const [actionItems, tagsRes, projLinkRes] = await Promise.all([
      syncExtractedActionItems(admin, id, restoredDoc),
      admin.from('note_tags').select(NOTE_TAG_COLUMNS).eq('note_id', id),
      admin
        .from('note_links')
        .select('entity_id, entity_label')
        .eq('note_id', id)
        .eq('entity_type', 'project')
        .maybeSingle(),
    ]);

    await admin.from('note_versions').insert({
      note_id: id,
      edited_by: user.id,
      content_json: restoredDoc,
    });

    return NextResponse.json({
      success: true,
      note: mapDbNoteToRecord(
        restoredNote as unknown as Record<string, unknown>,
        (tagsRes.data || []).map((t) => String(t.tag)),
        projLinkRes.data
          ? {
              entity_id: String(projLinkRes.data.entity_id),
              entity_label: String(projLinkRes.data.entity_label || ''),
            }
          : null
      ),
      actionItems,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Restore failed' },
      { status: 500 }
    );
  }
}
