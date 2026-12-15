import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { getAuthenticatedActor } from '@/lib/serverSessionAuth';

export const dynamic = 'force-dynamic';

const CHAT_BUCKET = 'project-chat-files';
const FALLBACK_BUCKETS = ['site-logs', 'quotation-files', 'app-data'];
const MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB

export async function POST(req: NextRequest) {
  try {
    const actor = await getAuthenticatedActor(req);
    if (!actor) {
      return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    }

    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const projectId = String(formData.get('projectId') || 'general').trim() || 'general';

    if (!file) {
      return NextResponse.json({ success: false, error: 'No file provided.' }, { status: 400 });
    }

    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        { success: false, error: 'File size exceeds 25 MB limit.' },
        { status: 400 }
      );
    }

    const originalName = file.name || 'attachment';
    const sanitized = originalName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const mimeType = file.type || 'application/octet-stream';
    const isImage = mimeType.startsWith('image/');
    const storagePath = `chat/${projectId}/${Date.now()}_${crypto.randomUUID().slice(0, 8)}_${sanitized}`;
    const bytes = Buffer.from(await file.arrayBuffer());

    const supabaseAdmin = getSupabaseAdmin();
    let uploadedUrl = '';

    // 1. Try dedicated public bucket (auto-creating if missing)
    try {
      const { data: existingBucket } = await supabaseAdmin.storage.getBucket(CHAT_BUCKET);
      if (!existingBucket) {
        await supabaseAdmin.storage.createBucket(CHAT_BUCKET, {
          public: true,
          fileSizeLimit: MAX_FILE_BYTES,
        });
      }

      const { error: uploadErr } = await supabaseAdmin.storage
        .from(CHAT_BUCKET)
        .upload(storagePath, bytes, {
          contentType: mimeType,
          upsert: true,
        });

      if (!uploadErr) {
        const { data: pub } = supabaseAdmin.storage.from(CHAT_BUCKET).getPublicUrl(storagePath);
        if (pub?.publicUrl) uploadedUrl = pub.publicUrl;
      }
    } catch {
      // Fall through to existing public buckets
    }

    // 2. Fallback to existing studio public buckets if needed
    if (!uploadedUrl) {
      for (const bucketName of FALLBACK_BUCKETS) {
        try {
          const { error: fbErr } = await supabaseAdmin.storage
            .from(bucketName)
            .upload(storagePath, bytes, {
              contentType: mimeType,
              upsert: true,
            });
          if (!fbErr) {
            const { data: pub } = supabaseAdmin.storage.from(bucketName).getPublicUrl(storagePath);
            if (pub?.publicUrl) {
              uploadedUrl = pub.publicUrl;
              break;
            }
          }
        } catch {
          // try next bucket
        }
      }
    }

    // 3. Final local public filesystem fallback (for local/offline dev environments)
    if (!uploadedUrl) {
      const localRelDir = path.join('uploads', 'project-chat', projectId.replace(/[^a-zA-Z0-9_-]/g, '_'));
      const absDir = path.join(process.cwd(), 'public', localRelDir);
      fs.mkdirSync(absDir, { recursive: true });
      const fileName = `${Date.now()}_${sanitized}`;
      fs.writeFileSync(path.join(absDir, fileName), bytes);
      uploadedUrl = `/${localRelDir.replace(/\\/g, '/')}/${encodeURIComponent(fileName)}`;
    }

    return NextResponse.json({
      success: true,
      attachment: {
        id: crypto.randomUUID(),
        name: originalName,
        url: uploadedUrl,
        mimeType,
        size: file.size,
        isImage,
      },
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Failed to upload attachment',
      },
      { status: 500 }
    );
  }
}
