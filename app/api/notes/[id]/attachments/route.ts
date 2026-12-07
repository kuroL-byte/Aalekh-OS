import { NextRequest, NextResponse } from 'next/server';
import {
  getAuthenticatedNoteClient,
  mapDbAttachmentRow,
  NOTE_ATTACHMENT_COLUMNS,
  NOTE_LIST_COLUMNS,
  signNoteAttachmentUrl,
} from '@/lib/notes/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';

export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { supabase, user } = await getAuthenticatedNoteClient(req);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    // Verify user has RLS read/write access to this note
    const { data: noteCheck } = await supabase
      .from('notes')
      .select(NOTE_LIST_COLUMNS)
      .eq('id', id)
      .maybeSingle();

    if (!noteCheck) {
      return NextResponse.json({ success: false, error: 'Note not found' }, { status: 404 });
    }

    const admin = getSupabaseAdmin();
    const body = (await req.json()) as {
      action?: 'sign_upload' | 'create_record';
      fileName?: string;
      mimeType?: string;
      kind?: 'photo' | 'voice' | 'file';
      byteSize?: number;
      storagePath?: string;
      publicUrl?: string;
    };

    if (body.action === 'sign_upload') {
      const safeName = (body.fileName || `attachment-${Date.now()}`).replace(
        /[^a-zA-Z0-9._-]/g,
        '_'
      );
      const storagePath = `${user.id}/${id}/${Date.now()}_${safeName}`;
      const { data: signed, error: signErr } = await admin.storage
        .from('note-attachments')
        .createSignedUploadUrl(storagePath);

      if (signErr || !signed) {
        return NextResponse.json(
          { success: false, error: signErr?.message || 'Failed to prepare upload URL' },
          { status: 500 }
        );
      }

      const signedReadUrl = await signNoteAttachmentUrl(admin, storagePath);

      return NextResponse.json({
        success: true,
        storagePath,
        signedUrl: signed.signedUrl,
        token: signed.token,
        publicUrl: signedReadUrl || '',
      });
    }

    if (!body.storagePath || !body.fileName) {
      return NextResponse.json(
        { success: false, error: 'storagePath and fileName are required' },
        { status: 400 }
      );
    }

    const kind = ['photo', 'voice', 'file'].includes(String(body.kind))
      ? (body.kind as 'photo' | 'voice' | 'file')
      : 'file';

    // Store canonical storagePath in `note_attachments.url` using admin client after RLS verification
    const { data: attachment, error: insertErr } = await admin
      .from('note_attachments')
      .insert({
        note_id: id,
        url: body.storagePath,
        kind,
        file_name: body.fileName,
        size_bytes: Number(body.byteSize || 0),
      })
      .select(NOTE_ATTACHMENT_COLUMNS)
      .single();

    if (insertErr || !attachment) {
      return NextResponse.json(
        { success: false, error: insertErr?.message || 'Failed to record attachment' },
        { status: 500 }
      );
    }

    const mapped = mapDbAttachmentRow(attachment as unknown as Record<string, unknown>);
    mapped.public_url = await signNoteAttachmentUrl(admin, body.storagePath);

    return NextResponse.json(
      {
        success: true,
        attachment: mapped,
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Attachment error' },
      { status: 500 }
    );
  }
}
