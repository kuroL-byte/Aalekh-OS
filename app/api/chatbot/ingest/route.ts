import { NextResponse } from 'next/server';
import { loadVectorStore } from '@/lib/chatbot/ragEngine';
import { requireChatbotEmployee } from '@/lib/chatbot/supabaseServer';
import { isExecutiveRole } from '@/lib/projectAccess';

export const dynamic = 'force-dynamic';

async function buildIngestStatus(request: Request, requirePrivilegedRole = false) {
  const { employee, errorResponse } = await requireChatbotEmployee(request);
  if (errorResponse) return errorResponse;

  if (requirePrivilegedRole) {
    const dept = String(employee.department || '').toLowerCase().trim();
    const isAllowed =
      dept === 'hr' ||
      dept === 'it' ||
      dept === 'admin' ||
      isExecutiveRole(
        employee.department,
        employee.role_title,
        employee.designation,
        employee.email,
        employee.full_name
      );
    if (!isAllowed) {
      return NextResponse.json(
        { error: 'Forbidden: only HR, IT, or Executive roles can trigger ingestion.' },
        { status: 403 }
      );
    }
  }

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
  return buildIngestStatus(request, false);
}

export async function POST(request: Request) {
  return buildIngestStatus(request, true);
}
