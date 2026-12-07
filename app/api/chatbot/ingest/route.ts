import { NextResponse } from 'next/server';
import { loadVectorStore } from '@/lib/chatbot/ragEngine';
import { requireChatbotEmployee } from '@/lib/chatbot/supabaseServer';

export const dynamic = 'force-dynamic';

async function buildIngestStatus(request: Request) {
  const { errorResponse } = await requireChatbotEmployee(request);
  if (errorResponse) return errorResponse;

  try {
    const records = loadVectorStore(false);
    const chunkCount = records.length;

    return NextResponse.json(
      {
        status: 'ready',
        chunkCount,
        totalChunks: chunkCount,
        totalPages: records[0]?.totalPages || 7,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('Error in /api/chatbot/ingest:', error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Failed to load vector store from data/vector-store.json.',
      },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  return buildIngestStatus(request);
}

export async function POST(request: Request) {
  return buildIngestStatus(request);
}
