'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Brain,
  FileSearch,
  History,
  Loader2,
  Menu,
  Plus,
  Send,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import {
  extractSourceDocumentsFromChunks,
  resolveSourceDocumentForChunk,
  type SourceDocumentLink,
} from '@/lib/chatbot/knowledgeSources';
import { ChatbotActionCard } from '@/components/ChatbotActionCard';
import type { ChatbotActionProposal } from '@/lib/chatbot/actionTypes';

const ACTIVE_SESSION_KEY = 'archemist_hr_active_session_id';
const MEMORY_STORAGE_KEY = 'archemist_hr_user_memory';

const SAMPLE_QUESTIONS = [
  'Show my pending tasks & leave balance',
  'Was I marked late this week?',
  'What are the official shift timings?',
  'How does the leave approval workflow work?',
];

interface PolicyChunk {
  id: string;
  section?: string;
  score?: number;
  matchPercent?: number;
  text: string;
  sourceFile?: string;
  documentTitle?: string;
  documentUrl?: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  chunks?: PolicyChunk[];
  sourceDocuments?: SourceDocumentLink[];
  actionProposals?: ChatbotActionProposal[];
  rewrittenQuery?: string | null;
  modelUsed?: string | null;
  intent?: string | null;
  isWelcome?: boolean;
  isChitchat?: boolean;
  isStreaming?: boolean;
  isError?: boolean;
}

interface ChatSession {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
}

function makeId(prefix = 'chat'): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function createWelcomeMessage(firstName?: string): ChatMessage {
  return {
    id: makeId('welcome'),
    role: 'assistant',
    content: firstName
      ? `Hello again, ${firstName}! How can I help?`
      : 'Hello again! How can I help?',
    timestamp: Date.now(),
    chunks: undefined,
    rewrittenQuery: null,
    modelUsed: null,
    isWelcome: true,
    isChitchat: true,
  };
}

function stripSectionCitations(text: string): string {
  if (!text) return '';
  return text
    .replace(/\s*\[Document:[^\]]*\]/gi, '')
    .replace(/\s*\[Section\s*\d*[^\]]*\]/gi, '')
    .replace(/\s*\(Section\s*\d+[^)]*\)/gi, '');
}

function renderInlineFormatting(line: string) {
  const cleanedLine = stripSectionCitations(line);
  const parts = cleanedLine.split(/(\*\*.*?\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 mx-0.5 rounded bg-black/5 dark:bg-white/10 font-mono text-[12px] border border-[var(--border)]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}

function renderMessageText(text: string) {
  if (!text) return null;
  const lines = stripSectionCitations(text).split('\n');
  return (
    <div className="space-y-1.5">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;
        if (/^[-*•]\s+/.test(trimmed)) {
          const content = trimmed.replace(/^[-*•]\s+/, '');
          return (
            <div key={i} className="flex items-start gap-2 pl-1">
              <span className="text-[var(--accent)] font-bold select-none">
                &bull;
              </span>
              <span>{renderInlineFormatting(content)}</span>
            </div>
          );
        }
        return <p key={i}>{renderInlineFormatting(line)}</p>;
      })}
    </div>
  );
}

function cleanTitle(prompt: string): string {
  const cleaned = prompt.replace(/\s+/g, ' ').trim();
  return cleaned.length <= 40 ? cleaned : `${cleaned.slice(0, 40).trimEnd()}…`;
}

function formatRelativeTime(timestamp: number, nowMs: number): string {
  const diff = Math.max(0, nowMs - timestamp);
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (diff < minute) return 'Just now';
  if (diff < hour) return `${Math.floor(diff / minute)}m ago`;
  if (diff < day) return `${Math.floor(diff / hour)}h ago`;
  if (diff < 2 * day) return 'Yesterday';
  if (diff < 7 * day) return `${Math.floor(diff / day)}d ago`;
  return new Date(timestamp).toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
  });
}

function getHistoryGroup(timestamp: number, nowMs: number): string {
  const now = new Date(nowMs);
  const startToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();
  const startYesterday = startToday - 24 * 60 * 60 * 1000;
  const startSevenDays = startToday - 7 * 24 * 60 * 60 * 1000;
  if (timestamp >= startToday) return 'Today';
  if (timestamp >= startYesterday) return 'Yesterday';
  if (timestamp >= startSevenDays) return 'Previous 7 Days';
  return 'Older';
}

export default function ChatbotWorkspace() {
  const { user } = useAuth();
  const firstName = user?.full_name?.split(' ')[0];

  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);
  const [isStreaming, setIsStreaming] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [ragOpen, setRagOpen] = useState(false);
  const [latestChunks, setLatestChunks] = useState<PolicyChunk[]>([]);
  const [latestQuestion, setLatestQuestion] = useState('');
  const [rewrittenQuery, setRewrittenQuery] = useState('');
  const [latestIntent, setLatestIntent] = useState('');
  const [questionInput, setQuestionInput] = useState('');
  const [longTermMemory, setLongTermMemory] = useState<string[]>([]);
  const [isMemoryOpen, setIsMemoryOpen] = useState(false);
  const [memoryToast, setMemoryToast] = useState('');
  const [statusError, setStatusError] = useState('');
  const [indexChunksCount, setIndexChunksCount] = useState<number | null>(null);
  const [referenceNow, setReferenceNow] = useState<number>(0);
  const [activeController, setActiveController] =
    useState<AbortController | null>(null);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const questionInputRef = useRef<HTMLInputElement | null>(null);

  const activeSession = useMemo(
    () =>
      sessions.find((session) => session.id === activeSessionId) ||
      sessions[0] ||
      null,
    [sessions, activeSessionId]
  );
  const messages = activeSession?.messages || [];

  const applyLatestAssistantMeta = useCallback((msgs: ChatMessage[]) => {
    const lastAssistant = [...msgs]
      .reverse()
      .find((message) => message.role === 'assistant');
    setLatestChunks(lastAssistant?.chunks || []);
    setRewrittenQuery(lastAssistant?.rewrittenQuery || '');
    setLatestIntent(lastAssistant?.isChitchat ? 'CHITCHAT' : 'POLICY');
  }, []);

  const loadSession = useCallback(
    async (sessionId: string) => {
      if (!sessionId) return;
      try {
        const response = await fetch(
          `/api/chatbot/history/session/${encodeURIComponent(sessionId)}`
        );
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error || 'Could not load chat.');
        }

        const hydratedMessages: ChatMessage[] = (data.messages || []).map(
          (message: {
            id: string;
            role: string;
            content?: string;
            created_at?: string;
            cited_chunks?: PolicyChunk[];
            actionProposals?: ChatbotActionProposal[];
            rewritten_query?: string | null;
            model_used?: string | null;
            is_chitchat?: boolean;
          }) => ({
            id: message.id,
            role: message.role === 'assistant' ? 'assistant' : 'user',
            content: message.content || '',
            timestamp: message.created_at
              ? new Date(message.created_at).getTime()
              : Date.now(),
            chunks: Array.isArray(message.cited_chunks)
              ? message.cited_chunks
              : undefined,
            sourceDocuments: extractSourceDocumentsFromChunks(
              message.cited_chunks
            ),
            actionProposals: Array.isArray(message.actionProposals)
              ? message.actionProposals
              : undefined,
            rewrittenQuery: message.rewritten_query || null,
            modelUsed: message.model_used || null,
            isWelcome: false,
            isChitchat: Boolean(message.is_chitchat),
          })
        );

        setSessions((previous) =>
          previous.map((session) =>
            session.id === sessionId
              ? {
                  ...session,
                  title: data.session?.title || session.title,
                  createdAt: data.session?.created_at
                    ? new Date(data.session.created_at).getTime()
                    : session.createdAt,
                  updatedAt: data.session?.updated_at
                    ? new Date(data.session.updated_at).getTime()
                    : session.updatedAt,
                  messages:
                    hydratedMessages.length > 0
                      ? hydratedMessages
                      : [createWelcomeMessage(firstName)],
                }
              : session
          )
        );
        applyLatestAssistantMeta(hydratedMessages);
      } catch (error) {
        setStatusError(
          error instanceof Error ? error.message : 'Could not load chat.'
        );
      }
    },
    [applyLatestAssistantMeta, firstName]
  );

  const createServerSession = useCallback(async () => {
    setStatusError('');
    try {
      const response = await fetch('/api/chatbot/history/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Could not create chat session.');
      }

      const session: ChatSession = {
        id: data.session.id,
        title: data.session.title || 'New Conversation',
        createdAt: data.session.created_at
          ? new Date(data.session.created_at).getTime()
          : Date.now(),
        updatedAt: data.session.updated_at
          ? new Date(data.session.updated_at).getTime()
          : Date.now(),
        messages: [createWelcomeMessage(firstName)],
      };

      setSessions((previous) => [session, ...previous]);
      setActiveSessionId(session.id);
      window.localStorage.setItem(ACTIVE_SESSION_KEY, session.id);
      setLatestChunks([]);
      setLatestQuestion('');
      setRewrittenQuery('');
      setLatestIntent('');
      return session.id;
    } catch (error) {
      setStatusError(
        error instanceof Error ? error.message : 'Could not create chat.'
      );
      return null;
    }
  }, [firstName]);

  useEffect(() => {
    queueMicrotask(() => {
      setReferenceNow(Date.now());
      try {
        const savedMemory = JSON.parse(
          window.localStorage.getItem(MEMORY_STORAGE_KEY) || '[]'
        );
        if (Array.isArray(savedMemory)) {
          setLongTermMemory(
            savedMemory.filter(
              (fact): fact is string => typeof fact === 'string'
            )
          );
        }
      } catch {
        setLongTermMemory([]);
      }
    });
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        MEMORY_STORAGE_KEY,
        JSON.stringify(longTermMemory)
      );
    } catch {
      // ignore storage errors
    }
  }, [longTermMemory]);

  useEffect(() => {
    let active = true;

    async function bootstrap() {
      setIsLoadingHistory(true);
      setStatusError('');
      try {
        const [ingestRes, historyRes] = await Promise.all([
          fetch('/api/chatbot/ingest'),
          fetch('/api/chatbot/history'),
        ]);

        if (ingestRes.ok) {
          const ingestData = await ingestRes.json();
          if (active) {
            setIndexChunksCount(
              ingestData.chunkCount ?? ingestData.totalChunks ?? null
            );
          }
        }

        const historyData = await historyRes.json();
        if (!historyRes.ok) {
          throw new Error(historyData.error || 'Failed to load chat history.');
        }

        if (!active) return;

        const normalizedSessions: ChatSession[] = (
          historyData.sessions || []
        ).map(
          (session: {
            id: string;
            title?: string;
            created_at?: string;
            updated_at?: string;
          }) => ({
            id: session.id,
            title: session.title || 'New Conversation',
            createdAt: session.created_at
              ? new Date(session.created_at).getTime()
              : Date.now(),
            updatedAt: session.updated_at
              ? new Date(session.updated_at).getTime()
              : Date.now(),
            messages: [createWelcomeMessage(firstName)],
          })
        );

        if (normalizedSessions.length > 0) {
          setSessions(normalizedSessions);
          const savedActiveId = window.localStorage.getItem(ACTIVE_SESSION_KEY);
          const activeTarget =
            normalizedSessions.find((s) => s.id === savedActiveId) ||
            normalizedSessions[0];
          setActiveSessionId(activeTarget.id);
          await loadSession(activeTarget.id);
        } else {
          await createServerSession();
        }
      } catch (error) {
        if (active) {
          setStatusError(
            error instanceof Error
              ? error.message
              : 'Unable to initialize assistant.'
          );
        }
      } finally {
        if (active) setIsLoadingHistory(false);
      }
    }

    if (user?.id) {
      void bootstrap();
    }
    return () => {
      active = false;
    };
  }, [user?.id, firstName, loadSession, createServerSession]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isStreaming]);

  const stopActiveStream = useCallback(() => {
    if (activeController) {
      activeController.abort();
      setActiveController(null);
    }
    setIsStreaming(false);
  }, [activeController]);

  const handleNewChat = useCallback(() => {
    stopActiveStream();
    void createServerSession();
    setQuestionInput('');
  }, [stopActiveStream, createServerSession]);

  const switchSession = useCallback(
    (sessionId: string) => {
      if (isStreaming) stopActiveStream();
      const session = sessions.find((item) => item.id === sessionId);
      if (!session) return;
      setActiveSessionId(sessionId);
      window.localStorage.setItem(ACTIVE_SESSION_KEY, sessionId);
      void loadSession(sessionId);
      applyLatestAssistantMeta(session.messages);
      setLatestQuestion('');
      setQuestionInput('');
    },
    [
      isStreaming,
      stopActiveStream,
      sessions,
      loadSession,
      applyLatestAssistantMeta,
    ]
  );

  const deleteSession = useCallback(
    (sessionId: string) => {
      fetch(`/api/chatbot/history/session/${encodeURIComponent(sessionId)}`, {
        method: 'DELETE',
      }).catch(() => {});

      setSessions((previous) => {
        const remaining = previous.filter(
          (session) => session.id !== sessionId
        );
        if (sessionId !== activeSessionId) return remaining;

        if (remaining.length > 0) {
          const next = [...remaining].sort(
            (a, b) => b.updatedAt - a.updatedAt
          )[0];
          setActiveSessionId(next.id);
          window.localStorage.setItem(ACTIVE_SESSION_KEY, next.id);
          void loadSession(next.id);
          applyLatestAssistantMeta(next.messages);
          return remaining;
        }

        setActiveSessionId(null);
        void createServerSession();
        return [];
      });
    },
    [
      activeSessionId,
      loadSession,
      applyLatestAssistantMeta,
      createServerSession,
    ]
  );

  const clearAllHistory = useCallback(async () => {
    if (!window.confirm('Delete all your saved policy chat conversations?')) {
      return;
    }
    stopActiveStream();
    await Promise.all(
      sessions.map((s) =>
        fetch(`/api/chatbot/history/session/${encodeURIComponent(s.id)}`, {
          method: 'DELETE',
        }).catch(() => {})
      )
    );
    setSessions([]);
    setActiveSessionId(null);
    await createServerSession();
  }, [stopActiveStream, sessions, createServerSession]);

  const handlePauseSearch = useCallback(() => {
    stopActiveStream();
    setSessions((previous) =>
      previous.map((session) => {
        if (session.id !== activeSessionId) return session;
        const updatedMessages = [...session.messages];
        const last = updatedMessages[updatedMessages.length - 1];
        if (last?.role === 'assistant') {
          updatedMessages[updatedMessages.length - 1] = {
            ...last,
            content: last.content
              ? `${last.content}\n\n[Generation paused — feel free to ask a different question.]`
              : 'Response paused. Feel free to ask a different HR policy question.',
            timestamp: Date.now(),
            isStreaming: false,
          };
        }
        return { ...session, messages: updatedMessages, updatedAt: Date.now() };
      })
    );
    setTimeout(() => questionInputRef.current?.focus(), 50);
  }, [stopActiveStream, activeSessionId]);

  const submitQuestion = useCallback(
    async (rawQuestion: string) => {
      const trimmed = rawQuestion.trim();
      if (!trimmed) return;

      let targetSessionId = activeSessionId;
      if (!targetSessionId) {
        targetSessionId = await createServerSession();
        if (!targetSessionId) return;
      }

      stopActiveStream();

      const controller = new AbortController();
      setActiveController(controller);
      const timestamp = Date.now();
      setReferenceNow(timestamp);
      const userMessage: ChatMessage = {
        id: makeId('user'),
        role: 'user',
        content: trimmed,
        timestamp,
      };
      const assistantMessageId = makeId('assistant');
      const placeholderAssistant: ChatMessage = {
        id: assistantMessageId,
        role: 'assistant',
        content: '',
        timestamp,
        chunks: undefined,
        rewrittenQuery: null,
        modelUsed: null,
        isStreaming: true,
      };

      setSessions((previous) =>
        previous.map((session) =>
          session.id === targetSessionId
            ? {
                ...session,
                messages: [
                  ...session.messages,
                  userMessage,
                  placeholderAssistant,
                ],
                updatedAt: Date.now(),
              }
            : session
        )
      );
      setQuestionInput('');
      setIsStreaming(true);
      setLatestQuestion(trimmed);
      setLatestChunks([]);
      setStatusError('');

      const processNdjsonLine = (line: string) => {
        const cleanLine = line.trim();
        if (!cleanLine) return;
        let event: Record<string, unknown>;
        try {
          event = JSON.parse(cleanLine);
        } catch {
          return;
        }

        if (event.type === 'sources') {
          const chunks = Array.isArray(event.chunks)
            ? (event.chunks as PolicyChunk[])
            : [];
          const sourceDocuments = Array.isArray(event.sourceDocuments)
            ? (event.sourceDocuments as SourceDocumentLink[])
            : extractSourceDocumentsFromChunks(chunks);
          const rewritten =
            typeof event.rewrittenQuery === 'string' &&
            event.rewrittenQuery !== trimmed
              ? event.rewrittenQuery
              : null;
          setLatestChunks(chunks);
          setLatestIntent(typeof event.intent === 'string' ? event.intent : '');
          setRewrittenQuery(rewritten || '');

          if (
            typeof event.newMemoryFact === 'string' &&
            event.newMemoryFact.trim()
          ) {
            const fact = event.newMemoryFact.trim();
            setLongTermMemory((previous) =>
              previous.some((item) => item.toLowerCase() === fact.toLowerCase())
                ? previous
                : [...previous, fact]
            );
            setMemoryToast('Memory updated');
            window.setTimeout(() => setMemoryToast(''), 2200);
          }

          setSessions((previous) =>
            previous.map((session) => {
              if (session.id !== targetSessionId) return session;
              const shouldTitle =
                event.intent === 'POLICY' &&
                session.title === 'New Conversation';
              return {
                ...session,
                title: shouldTitle ? cleanTitle(trimmed) : session.title,
                updatedAt: Date.now(),
                messages: session.messages.map((message) =>
                  message.id === assistantMessageId
                    ? {
                        ...message,
                        chunks,
                        sourceDocuments,
                        rewrittenQuery: rewritten,
                        modelUsed:
                          typeof event.modelUsed === 'string'
                            ? event.modelUsed
                            : null,
                        intent:
                          typeof event.intent === 'string'
                            ? event.intent
                            : 'POLICY',
                        isChitchat: event.intent === 'CHITCHAT',
                      }
                    : message
                ),
              };
            })
          );
        } else if (event.type === 'text') {
          const token = typeof event.content === 'string' ? event.content : '';
          if (!token) return;
          setSessions((previous) =>
            previous.map((session) =>
              session.id === targetSessionId
                ? {
                    ...session,
                    updatedAt: Date.now(),
                    messages: session.messages.map((message) =>
                      message.id === assistantMessageId
                        ? { ...message, content: message.content + token }
                        : message
                    ),
                  }
                : session
            )
          );
        } else if (event.type === 'action_proposal' && event.proposal) {
          const proposal = event.proposal as ChatbotActionProposal;
          setSessions((previous) =>
            previous.map((session) =>
              session.id === targetSessionId
                ? {
                    ...session,
                    updatedAt: Date.now(),
                    messages: session.messages.map((message) =>
                      message.id === assistantMessageId
                        ? {
                            ...message,
                            actionProposals: [
                              ...(message.actionProposals || []).filter(
                                (item) => item.id !== proposal.id
                              ),
                              proposal,
                            ],
                          }
                        : message
                    ),
                  }
                : session
            )
          );
        } else if (event.type === 'error') {
          const errContent =
            typeof event.content === 'string'
              ? event.content
              : 'Something went wrong while searching the policy.';
          setSessions((previous) =>
            previous.map((session) =>
              session.id === targetSessionId
                ? {
                    ...session,
                    updatedAt: Date.now(),
                    messages: session.messages.map((message) =>
                      message.id === assistantMessageId
                        ? {
                            ...message,
                            content: errContent,
                            isStreaming: false,
                            isError: true,
                          }
                        : message
                    ),
                  }
                : session
            )
          );
        }
      };

      try {
        const history = (activeSession?.messages || [])
          .filter((message) => message.content && !message.isStreaming)
          .slice(-12)
          .map((message) => ({
            id: message.id,
            role: message.role,
            content: message.content,
            matchedChunks: message.chunks ?? null,
            intent:
              message.intent || (message.isChitchat ? 'CHITCHAT' : 'POLICY'),
          }));

        const res = await fetch('/api/chatbot/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            question: trimmed,
            messages: [...history, { role: 'user', content: trimmed }],
            history,
            longTermMemory,
            sessionId: targetSessionId,
          }),
          signal: controller.signal,
        });

        if (!res.ok) {
          let errorMsg = 'Failed to get answer from policy assistant.';
          try {
            const errorData = await res.json();
            if (errorData?.error) errorMsg = errorData.error;
          } catch {
            // ignore
          }
          throw new Error(errorMsg);
        }
        if (!res.body) {
          throw new Error('ReadableStream is not available in this response.');
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';
          for (const line of lines) processNdjsonLine(line);
        }
        buffer += decoder.decode();
        if (buffer.trim()) processNdjsonLine(buffer);

        setSessions((previous) =>
          previous.map((session) =>
            session.id === targetSessionId
              ? {
                  ...session,
                  updatedAt: Date.now(),
                  messages: session.messages.map((message) =>
                    message.id === assistantMessageId
                      ? {
                          ...message,
                          isStreaming: false,
                          content:
                            message.content ||
                            "I don't have that specific detail in our current HR & Operations guidelines. Feel free to ask me about something else !",
                        }
                      : message
                  ),
                }
              : session
          )
        );
      } catch (err) {
        if (
          (err instanceof Error && err.name === 'AbortError') ||
          controller.signal.aborted
        ) {
          return;
        }
        const message =
          err instanceof Error
            ? err.message
            : 'Something went wrong while searching the policy.';
        setSessions((previous) =>
          previous.map((session) =>
            session.id === targetSessionId
              ? {
                  ...session,
                  updatedAt: Date.now(),
                  messages: session.messages.map((msg) =>
                    msg.id === assistantMessageId
                      ? {
                          ...msg,
                          isError: true,
                          isStreaming: false,
                          content: message,
                        }
                      : msg
                  ),
                }
              : session
          )
        );
      } finally {
        setActiveController((current) =>
          current === controller ? null : current
        );
        if (!controller.signal.aborted) {
          setIsStreaming(false);
        }
      }
    },
    [
      activeSessionId,
      activeSession,
      createServerSession,
      stopActiveStream,
      longTermMemory,
    ]
  );

  function inspectTurn(messageIndex: number) {
    const message = messages[messageIndex];
    if (!message) return;
    const previousUser = [...messages.slice(0, messageIndex)]
      .reverse()
      .find((item) => item.role === 'user');
    setLatestQuestion(previousUser?.content || '');
    setLatestChunks(Array.isArray(message.chunks) ? message.chunks : []);
    setRewrittenQuery(message.rewrittenQuery || '');
    setLatestIntent(message.isChitchat ? 'CHITCHAT' : 'POLICY');
    setRagOpen(true);
  }

  const groupedSessions = useMemo(() => {
    const sorted = [...sessions].sort((a, b) => b.updatedAt - a.updatedAt);
    const baseNow = referenceNow || 0;
    return sorted.reduce<Record<string, ChatSession[]>>((groups, session) => {
      const group = baseNow
        ? getHistoryGroup(session.updatedAt, baseNow)
        : 'Today';
      if (!groups[group]) groups[group] = [];
      groups[group].push(session);
      return groups;
    }, {});
  }, [sessions, referenceNow]);

  return (
    <div className="h-[calc(100dvh-56px)] w-full flex flex-col overflow-hidden bg-[var(--app-bg-base)] text-[var(--text)]">
      {/* Assistant Sub-Header */}
      <div className="shrink-0 px-4 py-2.5 border-b border-[var(--border)] bg-[var(--card)] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setSidebarOpen((open) => !open)}
            className="h-8 w-8 shrink-0 rounded-lg border border-[var(--border)] bg-[var(--app-bg-base)] flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            aria-label="Toggle chat history"
          >
            <Menu className="w-4 h-4" />
          </button>
          <div className="h-8 w-8 shrink-0 rounded-lg bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/30 flex items-center justify-center">
            <Bot className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-semibold truncate">
                HR Policy &amp; Studio OS Assistant
              </h1>
              {indexChunksCount !== null && (
                <span className="hidden sm:inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-mono bg-[var(--accent)]/10 text-[var(--accent)] border border-[var(--accent)]/25">
                  {indexChunksCount} policy chunks
                </span>
              )}
            </div>
            <p className="text-[11px] text-[var(--muted)] truncate">
              Persona: {user?.full_name || 'Employee'} &bull;{' '}
              {(user?.department || 'studio').replace(/_/g, ' ')}
            </p>
          </div>
        </div>

        <div className="relative flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsMemoryOpen((open) => !open)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--app-bg-base)] px-2.5 py-1.5 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <Brain className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>Memory ({longTermMemory.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setRagOpen((open) => !open)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--app-bg-base)] px-2.5 py-1.5 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <FileSearch className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span className="hidden sm:inline">Inspect Sources</span>
          </button>

          {isMemoryOpen && (
            <div className="absolute right-0 top-10 z-50 w-80 rounded-xl border border-[var(--border)] bg-[var(--card)] p-3 shadow-xl">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-xs font-semibold">Saved Memory</h3>
                {longTermMemory.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setLongTermMemory([])}
                    className="text-xs font-medium text-red-500 hover:underline cursor-pointer"
                  >
                    Clear all
                  </button>
                )}
              </div>
              {longTermMemory.length === 0 ? (
                <p className="text-xs text-[var(--muted)]">
                  No saved user facts yet.
                </p>
              ) : (
                <div className="max-h-60 space-y-1.5 overflow-y-auto">
                  {longTermMemory.map((fact) => (
                    <div
                      key={fact}
                      className="flex items-start gap-2 rounded-lg bg-[var(--app-bg-base)] px-2.5 py-2 border border-[var(--border)]"
                    >
                      <span className="flex-1 text-xs leading-relaxed">
                        {fact}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setLongTermMemory((prev) =>
                            prev.filter((item) => item !== fact)
                          )
                        }
                        className="text-xs text-[var(--muted)] hover:text-red-500 cursor-pointer"
                        aria-label={`Remove ${fact}`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {memoryToast && (
            <div className="absolute right-0 top-10 z-40 rounded-full bg-emerald-600 px-3 py-1 text-xs font-semibold text-white shadow-lg">
              {memoryToast}
            </div>
          )}
        </div>
      </div>

      {statusError && (
        <div className="shrink-0 px-4 py-2 bg-red-500/10 border-b border-red-500/20 text-xs text-red-600 dark:text-red-400 flex items-center justify-between">
          <span>{statusError}</span>
          <button
            type="button"
            onClick={() => setStatusError('')}
            className="p-0.5 hover:opacity-75 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        {sidebarOpen && (
          <aside className="w-64 shrink-0 border-r border-[var(--border)] bg-[var(--card)] flex flex-col">
            <div className="p-3 border-b border-[var(--border)]">
              <button
                type="button"
                onClick={handleNewChat}
                className="w-full rounded-xl bg-[var(--accent)] text-white px-3 py-2 text-xs font-semibold hover:opacity-90 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>New Chat</span>
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto px-2 py-3">
              {isLoadingHistory ? (
                <div className="flex items-center justify-center gap-2 py-8 text-xs text-[var(--muted)]">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Loading history...</span>
                </div>
              ) : (
                ['Today', 'Yesterday', 'Previous 7 Days', 'Older'].map(
                  (group) =>
                    (groupedSessions[group] || []).length > 0 ? (
                      <div key={group} className="mb-4">
                        <p className="px-2 mb-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--muted)] flex items-center gap-1">
                          <History className="w-3 h-3" />
                          <span>{group}</span>
                        </p>
                        <div className="space-y-1">
                          {groupedSessions[group].map((session) => {
                            const isActive = session.id === activeSessionId;
                            return (
                              <div
                                key={session.id}
                                role="button"
                                tabIndex={0}
                                onClick={() => switchSession(session.id)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    switchSession(session.id);
                                  }
                                }}
                                className={`group w-full rounded-xl px-2.5 py-2 text-left flex items-center gap-2 cursor-pointer transition-colors ${
                                  isActive
                                    ? 'bg-[var(--accent)]/12 text-[var(--accent)] border border-[var(--accent)]/25'
                                    : 'hover:bg-black/5 dark:hover:bg-white/5'
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <p className="truncate text-xs font-medium">
                                    {session.title}
                                  </p>
                                  <p className="mt-0.5 text-[10px] text-[var(--muted)]">
                                    {referenceNow
                                      ? formatRelativeTime(
                                          session.updatedAt,
                                          referenceNow
                                        )
                                      : ''}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    deleteSession(session.id);
                                  }}
                                  className="opacity-0 group-hover:opacity-100 shrink-0 p-1 text-[var(--muted)] hover:text-red-500 cursor-pointer"
                                  aria-label={`Delete ${session.title}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : null
                )
              )}
            </div>

            {sessions.length > 0 && (
              <div className="border-t border-[var(--border)] p-2.5">
                <button
                  type="button"
                  onClick={() => void clearAllHistory()}
                  className="w-full rounded-lg px-3 py-1.5 text-xs font-medium text-[var(--muted)] hover:text-red-500 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                >
                  Clear All History
                </button>
              </div>
            )}
          </aside>
        )}

        {/* Chat Stream */}
        <section className="flex-1 min-w-0 h-full flex flex-col">
          <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-4">
            {messages.map((msg, messageIndex) => {
              const isUser = msg.role === 'user';
              if (!isUser && msg.isStreaming && !msg.content) return null;
              return (
                <div
                  key={msg.id}
                  className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-xs ${
                      isUser
                        ? 'bg-[var(--accent)] text-white rounded-br-sm'
                        : msg.isError
                          ? 'bg-red-500/10 text-red-600 dark:text-red-300 border border-red-500/25 rounded-bl-sm'
                          : 'bg-[var(--card)] border border-[var(--border)] rounded-bl-sm'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-4 mb-1">
                      <span
                        className={`text-[10px] font-semibold uppercase tracking-wider ${
                          isUser
                            ? 'text-white/80'
                            : msg.isError
                              ? 'text-red-500'
                              : 'text-[var(--accent)]'
                        }`}
                      >
                        {isUser ? 'You' : 'Policy Bot'}
                      </span>
                      {!isUser && Array.isArray(msg.chunks) && (
                        <button
                          type="button"
                          onClick={() => inspectTurn(messageIndex)}
                          className="text-[11px] font-medium text-[var(--accent)] hover:underline cursor-pointer"
                        >
                          {msg.chunks.length} chunk
                          {msg.chunks.length === 1 ? '' : 's'} cited
                        </button>
                      )}
                    </div>
                    {isUser ? (
                      <div className="whitespace-pre-wrap">{msg.content}</div>
                    ) : (
                      <>
                        {renderMessageText(msg.content)}
                        {!msg.isError &&
                          Array.isArray(msg.actionProposals) &&
                          msg.actionProposals.length > 0 &&
                          msg.actionProposals.map((proposal) => (
                            <ChatbotActionCard
                              key={proposal.id}
                              proposal={proposal}
                              sessionId={activeSessionId || ''}
                              onResolved={(updated) =>
                                setSessions((previous) =>
                                  previous.map((session) =>
                                    session.id === activeSessionId
                                      ? {
                                          ...session,
                                          messages: session.messages.map((m) =>
                                            m.id === msg.id
                                              ? {
                                                  ...m,
                                                  actionProposals: (
                                                    m.actionProposals || []
                                                  ).map((item) =>
                                                    item.id === updated.id
                                                      ? updated
                                                      : item
                                                  ),
                                                }
                                              : m
                                          ),
                                        }
                                      : session
                                  )
                                )
                              }
                            />
                          ))}
                        {!msg.isError &&
                          !msg.isWelcome &&
                          !msg.isChitchat &&
                          !msg.isStreaming &&
                          (() => {
                            const docs =
                              msg.sourceDocuments &&
                              msg.sourceDocuments.length > 0
                                ? msg.sourceDocuments
                                : extractSourceDocumentsFromChunks(msg.chunks);
                            if (docs.length === 0) return null;
                            return (
                              <div className="mt-2.5 pt-2 border-t border-[var(--border)] flex flex-wrap items-center gap-1.5">
                                <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)] mr-0.5">
                                  Verify source:
                                </span>
                                {docs.map((doc) => (
                                  <a
                                    key={doc.fileName}
                                    href={doc.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title={`Verify in ${doc.fileName}`}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[var(--app-bg-base)] hover:border-[var(--accent)] border border-[var(--border)] text-[11px] font-medium text-[var(--accent)] transition-colors"
                                  >
                                    <span>{doc.title}</span>
                                    <span className="text-[9px] uppercase text-[var(--muted)] font-semibold">
                                      {doc.extension}
                                    </span>
                                    <span aria-hidden="true">&#8599;</span>
                                  </a>
                                ))}
                              </div>
                            );
                          })()}
                      </>
                    )}
                  </div>
                </div>
              );
            })}

            {isStreaming && (
              <div className="flex justify-start">
                <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl rounded-bl-sm px-4 py-2.5 shadow-xs flex items-center gap-3 text-xs">
                  <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
                  <span className="font-medium">Searching HR policy...</span>
                  <button
                    type="button"
                    onClick={handlePauseSearch}
                    className="ml-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/25 cursor-pointer"
                  >
                    Pause
                  </button>
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          <div className="shrink-0 p-3.5 bg-[var(--card)] border-t border-[var(--border)] space-y-2.5">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)] mr-1">
                Quick Ask:
              </span>
              {SAMPLE_QUESTIONS.map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => void submitQuestion(sample)}
                  className="text-xs px-2.5 py-1 rounded-full bg-[var(--app-bg-base)] hover:border-[var(--accent)]/40 border border-[var(--border)] cursor-pointer transition-colors"
                >
                  {sample}
                </button>
              ))}
            </div>

            <form
              onSubmit={(event) => {
                event.preventDefault();
                void submitQuestion(questionInput);
              }}
              className="flex items-center gap-2"
            >
              <input
                ref={questionInputRef}
                type="text"
                value={questionInput}
                onChange={(event) => setQuestionInput(event.target.value)}
                placeholder="Ask about shift timings, leave approval, onboarding, or Studio OS rules..."
                className="flex-1 min-w-0 rounded-xl border border-[var(--border)] bg-[var(--app-bg-base)] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
              />
              {isStreaming && (
                <button
                  type="button"
                  onClick={handlePauseSearch}
                  className="px-3 py-2.5 rounded-xl bg-amber-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5" />
                  <span>Pause</span>
                </button>
              )}
              <button
                type="submit"
                disabled={!questionInput.trim() || isLoadingHistory}
                className="px-4 py-2.5 rounded-xl bg-[var(--accent)] text-white font-semibold text-xs inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Ask</span>
              </button>
            </form>
          </div>
        </section>

        {/* RAG Inspector Panel */}
        {ragOpen && (
          <aside className="w-80 lg:w-96 shrink-0 border-l border-[var(--border)] bg-[var(--card)] p-4 flex flex-col">
            <div className="shrink-0 flex items-center justify-between mb-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
                Retrieved Policy Chunks
              </h2>
              <button
                type="button"
                onClick={() => setRagOpen(false)}
                className="p-1 text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
                aria-label="Close RAG Inspector"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {latestQuestion && (
              <div className="shrink-0 mb-2 space-y-0.5 text-xs">
                <p className="text-[var(--muted)] truncate">
                  Query:{' '}
                  <span className="font-medium text-[var(--text)]">
                    &ldquo;{latestQuestion}&rdquo;
                  </span>
                </p>
                {rewrittenQuery && (
                  <p className="text-[var(--accent)] truncate">
                    Rewritten: &ldquo;{rewrittenQuery}&rdquo;
                  </p>
                )}
              </div>
            )}
            <div className="flex-1 min-h-0 overflow-y-auto space-y-2.5 pr-1">
              {latestChunks.length === 0 ? (
                <div className="h-32 flex items-center justify-center text-center rounded-xl bg-[var(--app-bg-base)] border border-dashed border-[var(--border)] px-4">
                  <p className="text-xs text-[var(--muted)]">
                    {latestIntent === 'CHITCHAT'
                      ? 'Conversational mode — no policy retrieval performed.'
                      : 'No saved policy chunks for this turn.'}
                  </p>
                </div>
              ) : (
                latestChunks.map((chunk, index) => {
                  const similarityPercent =
                    chunk.matchPercent !== undefined
                      ? Number(chunk.matchPercent).toFixed(1)
                      : chunk.score !== undefined
                        ? (Number(chunk.score) * 100).toFixed(1)
                        : null;
                  return (
                    <div
                      key={chunk.id || index}
                      className="rounded-xl border border-[var(--border)] bg-[var(--app-bg-base)] p-3"
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-xs font-semibold text-[var(--accent)]">
                          #{index + 1} {chunk.id}
                        </span>
                        {similarityPercent && (
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-400">
                            {similarityPercent}% match
                          </span>
                        )}
                      </div>
                      {chunk.section && (
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <p className="text-[11px] font-medium text-[var(--muted)] truncate">
                            {chunk.section}
                          </p>
                          {(() => {
                            const sourceDoc = resolveSourceDocumentForChunk(chunk);
                            if (!sourceDoc) return null;
                            return (
                              <a
                                href={sourceDoc.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="shrink-0 text-[10px] font-semibold text-[var(--accent)] hover:underline"
                              >
                                Open {sourceDoc.extension.toUpperCase()} &#8599;
                              </a>
                            );
                          })()}
                        </div>
                      )}
                      <p className="text-xs leading-relaxed whitespace-pre-wrap">
                        {chunk.text}
                      </p>
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
