import { NextResponse } from 'next/server';
import { loadVectorStore } from '@/lib/chatbot/ragEngine';
import { requireChatbotEmployee } from '@/lib/chatbot/supabaseServer';
import { resolveSourceDocumentForChunk } from '@/lib/chatbot/knowledgeSources';
import { getProposalsByIds } from '@/lib/chatbot/actionProposals';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const email = new URL(request.url).searchParams.get('email');
  const { employee, supabase, errorResponse } = await requireChatbotEmployee(
    request,
    email
  );
  if (errorResponse || !employee || !supabase) return errorResponse!;

  try {
    const { id } = await context.params;
    const { data: session, error: sessionError } = await supabase
      .from('chatbot_sessions')
      .select('*')
      .eq('id', id)
      .eq('user_id', employee.id)
      .maybeSingle();

    if (sessionError) throw new Error(sessionError.message);
    if (!session) {
      return NextResponse.json(
        { error: 'Unauthorized: chat session not found.' },
        { status: 403 }
      );
    }

    const { data: messages, error: messagesError } = await supabase
      .from('chatbot_messages')
      .select('*')
      .eq('session_id', id)
      .eq('user_id', employee.id)
      .order('created_at', { ascending: true });

    if (messagesError) throw new Error(messagesError.message);

    const vectorStore = loadVectorStore(false);
    const chunksById = new Map(vectorStore.map((chunk) => [chunk.id, chunk]));

    const proposalIds: string[] = [];
    for (const message of messages || []) {
      const rawItems = Array.isArray(message.cited_chunks)
        ? message.cited_chunks
        : [];
      for (const item of rawItems) {
        if (
          item &&
          typeof item === 'object' &&
          item.kind === 'action_proposal' &&
          typeof item.proposalId === 'string'
        ) {
          proposalIds.push(item.proposalId);
        }
      }
    }
    const proposalMap = await getProposalsByIds(proposalIds);

    const hydratedMessages = (messages || []).map((message) => {
      const lightweightItems = Array.isArray(message.cited_chunks)
        ? message.cited_chunks
        : [];
      const chunkItems = lightweightItems.filter(
        (item: { id?: string; kind?: string }) =>
          item && item.kind !== 'action_proposal' && typeof item.id === 'string'
      );
      const messageProposals = lightweightItems
        .filter(
          (item: { kind?: string; proposalId?: string }) =>
            item &&
            item.kind === 'action_proposal' &&
            typeof item.proposalId === 'string'
        )
        .map((item: { proposalId: string }) => proposalMap[item.proposalId])
        .filter(Boolean);

      return {
        ...message,
        actionProposals: messageProposals,
        cited_chunks: chunkItems.map(
          (item: { id: string; score?: number }) => {
            const chunk = chunksById.get(item.id);
            const sourceDoc = resolveSourceDocumentForChunk({
              id: item.id,
              section: chunk?.section,
              metadata: chunk?.metadata,
            });
            return chunk
              ? {
                  ...chunk,
                  score: item.score,
                  sourceFile: sourceDoc?.fileName,
                  documentTitle: sourceDoc?.title,
                  documentUrl: sourceDoc?.url,
                }
              : item;
          }
        ),
      };
    });

    return NextResponse.json({ session, messages: hydratedMessages });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Could not load chat.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const email = new URL(request.url).searchParams.get('email');
  const { employee, supabase, errorResponse } = await requireChatbotEmployee(
    request,
    email
  );
  if (errorResponse || !employee || !supabase) return errorResponse!;

  try {
    const { id } = await context.params;
    const { error } = await supabase
      .from('chatbot_sessions')
      .delete()
      .eq('id', id)
      .eq('user_id', employee.id);

    if (error) throw new Error(error.message);
    return NextResponse.json({ success: true });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Could not delete chat.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
