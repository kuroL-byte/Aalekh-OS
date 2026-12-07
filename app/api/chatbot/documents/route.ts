import fs from 'node:fs';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { getKnowledgeDocumentByFileName } from '@/lib/chatbot/knowledgeSources';
import { requireChatbotEmployee } from '@/lib/chatbot/supabaseServer';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { errorResponse } = await requireChatbotEmployee(request);
  if (errorResponse) return errorResponse;

  const { searchParams } = new URL(request.url);
  const requestedFile = searchParams.get('file')?.trim() || '';
  const doc = getKnowledgeDocumentByFileName(requestedFile);

  if (!doc) {
    return NextResponse.json(
      { error: 'Requested policy document was not found.' },
      { status: 404 }
    );
  }

  const absolutePath =
    doc.extension === 'pdf'
      ? path.join(process.cwd(), 'data', doc.fileName)
      : path.join(process.cwd(), 'data', 'knowledge-docs', doc.fileName);
  if (!fs.existsSync(absolutePath)) {
    return NextResponse.json(
      { error: 'Policy document file is unavailable on server.' },
      { status: 404 }
    );
  }

  const buffer = fs.readFileSync(absolutePath);
  const disposition =
    doc.extension === 'pdf'
      ? `inline; filename="${doc.fileName}"`
      : `attachment; filename="${doc.fileName}"`;

  return new Response(buffer, {
    status: 200,
    headers: {
      'Content-Type': doc.mimeType,
      'Content-Disposition': disposition,
      'Content-Length': String(buffer.byteLength),
      'Cache-Control': 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
