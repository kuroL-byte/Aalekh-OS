import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedNoteClient, extractNoteAttachmentStoragePath } from '@/lib/notes/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';

export const dynamic = 'force-dynamic';

/**
 * Optional server-side audio transcription endpoint for saved voice memos.
 * Supports OPENAI_API_KEY (Whisper) or GEMINI_API_KEY if configured in env.
 * When neither key is configured, returns a graceful NO_SERVER_TRANSCRIBER code
 * so the editor can offer live browser Web Speech transcription instead.
 */
export async function POST(req: NextRequest) {
  try {
    const { user } = await getAuthenticatedNoteClient(req);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const openAiKey = process.env.OPENAI_API_KEY?.trim();
    const geminiKey = process.env.GEMINI_API_KEY?.trim();

    if (!openAiKey && !geminiKey) {
      return NextResponse.json({
        success: false,
        code: 'NO_SERVER_TRANSCRIBER',
        error:
          'Server transcription requires OPENAI_API_KEY or GEMINI_API_KEY. Use live voice transcription when recording or dictate directly in the box.',
      });
    }

    const body = (await req.json()) as { audioUrl?: string; mimeType?: string };
    const rawUrl = String(body.audioUrl || '').trim();
    if (!rawUrl) {
      return NextResponse.json({ success: false, error: 'audioUrl is required' }, { status: 400 });
    }

    const storagePath = extractNoteAttachmentStoragePath(rawUrl);
    let audioBuffer: ArrayBuffer;
    let detectedMime = body.mimeType || 'audio/webm';

    if (storagePath) {
      const admin = getSupabaseAdmin();
      const { data: blob, error: dlErr } = await admin.storage
        .from('note-attachments')
        .download(storagePath);
      if (dlErr || !blob) {
        return NextResponse.json(
          { success: false, error: dlErr?.message || 'Unable to download voice memo' },
          { status: 404 }
        );
      }
      detectedMime = blob.type || detectedMime;
      audioBuffer = await blob.arrayBuffer();
    } else {
      const audioRes = await fetch(rawUrl);
      if (!audioRes.ok) {
        return NextResponse.json(
          { success: false, error: `Failed to fetch audio (${audioRes.status})` },
          { status: 400 }
        );
      }
      detectedMime = audioRes.headers.get('content-type') || detectedMime;
      audioBuffer = await audioRes.arrayBuffer();
    }

    if (openAiKey) {
      const ext = detectedMime.includes('mp4') ? 'm4a' : 'webm';
      const formData = new FormData();
      formData.append(
        'file',
        new Blob([audioBuffer], { type: detectedMime }),
        `voice-memo.${ext}`
      );
      formData.append('model', 'whisper-1');

      const whisperRes = await fetch('https://api.openai.com/v1/audio/transcriptions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${openAiKey}` },
        body: formData,
      });
      const whisperJson = (await whisperRes.json()) as { text?: string; error?: { message?: string } };
      if (!whisperRes.ok || typeof whisperJson.text !== 'string') {
        return NextResponse.json(
          {
            success: false,
            error: whisperJson.error?.message || 'Whisper transcription failed',
          },
          { status: 500 }
        );
      }
      return NextResponse.json({ success: true, transcript: whisperJson.text.trim() });
    }

    // Gemini inlineData audio transcription with automatic model fallback
    const base64Audio = Buffer.from(audioBuffer).toString('base64');
    const cleanMime = detectedMime.split(';')[0] || 'audio/webm';
    const candidateModels = ['gemini-3-flash-preview', 'gemini-3.8-flash'];
    let transcript = '';
    let lastError = 'Gemini transcription failed';

    for (const model of candidateModels) {
      const gemRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': geminiKey!,
          },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  {
                    text: 'Transcribe this architectural studio voice memo accurately in English (or the spoken language). Return only the clean transcript text without extra commentary.',
                  },
                  {
                    inlineData: {
                      mimeType: cleanMime,
                      data: base64Audio,
                    },
                  },
                ],
              },
            ],
          }),
        }
      );
      const gemJson = (await gemRes.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        error?: { message?: string };
      };
      const candidateText = gemJson.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '';
      if (gemRes.ok && candidateText) {
        transcript = candidateText;
        break;
      }
      lastError = gemJson.error?.message || `HTTP ${gemRes.status}`;
    }

    if (!transcript) {
      return NextResponse.json(
        { success: false, error: lastError },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, transcript });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Transcription error' },
      { status: 500 }
    );
  }
}
