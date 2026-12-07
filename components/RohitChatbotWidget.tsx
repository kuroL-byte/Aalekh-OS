'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import {
  extractSourceDocumentsFromChunks,
  type SourceDocumentLink,
} from '@/lib/chatbot/knowledgeSources';
import { ChatbotActionCard } from '@/components/ChatbotActionCard';
import type { ChatbotActionProposal } from '@/lib/chatbot/actionTypes';

const ACTIVE_SESSION_KEY = 'archemist_hr_active_session_id';
const USER_MEMORY_KEY = 'archemist_hr_user_memory';

const SAMPLE_QUESTIONS = [
  'Show my pending tasks & leave balance',
  'Was I marked late this week?',
  'What are the official shift timings?',
  'How does the leave approval workflow work?',
];

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  chunks?: unknown[];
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
  loaded?: boolean;
}

function makeId(prefix = 'chat'): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function createWelcomeMessage(): ChatMessage {
  return {
    id: makeId('welcome'),
    role: 'assistant',
    content: 'Hello again! How can I help?',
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
    .replace(/\s*\(Section\s*\d+[^)]*\)/gi, '')
    .replace(
      /The current policy document does not specify this\.?/gi,
      "I don't have that specific detail in our current HR & Operations guidelines. Feel free to ask me about something else !"
    );
}

function renderInlineFormatting(line: string) {
  const cleanedLine = stripSectionCitations(line);
  const parts = cleanedLine.split(/(\*\*.*?\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#0F1B3D]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 mx-0.5 rounded bg-slate-100 text-[#3D428B] font-mono text-[12px] border border-slate-200/80"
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
            <div key={i} className="flex items-start gap-2 pl-0.5">
              <span className="text-[#636899] font-bold select-none">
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
  return new Date(timestamp).toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
  });
}

function AgentAvatar({ className = 'w-11 h-11' }: { className?: string }) {
  return (
    <div
      className={`${className} relative rounded-full overflow-hidden bg-gradient-to-b from-slate-200 to-slate-300 flex items-center justify-center shrink-0 select-none`}
    >
      <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden="true">
        <defs>
          <linearGradient id="rohitBgGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#E2E8F0" />
            <stop offset="100%" stopColor="#CBD5E1" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" fill="url(#rohitBgGrad)" />
        <path d="M10 64 C12 47, 52 47, 54 64 Z" fill="#1E293B" />
        <polygon points="27,48 37,48 32,60" fill="#FFFFFF" />
        <polygon points="31,51 33,51 33.5,62 30.5,62" fill="#3B82F6" />
        <rect x="28" y="38" width="8" height="11" rx="3" fill="#E0AC8B" />
        <ellipse cx="32" cy="28" rx="11" ry="13" fill="#ECC0A1" />
        <path
          d="M21 25 C20 14, 44 13, 43 25 C41 19, 36 17, 29 18 C24 18, 22 21, 21 25 Z"
          fill="#3B281E"
        />
        <path
          d="M23 31 C24 40, 40 40, 41 31 C40 36, 36 39, 32 39 C28 39, 24 36, 23 31 Z"
          fill="#4A3427"
          opacity="0.7"
        />
        <path
          d="M28.5 34 Q32 36.8 35.5 34"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <circle cx="28" cy="27" r="1.4" fill="#1E293B" />
        <circle cx="36" cy="27" r="1.4" fill="#1E293B" />
      </svg>
    </div>
  );
}

export default function RohitChatbotWidget() {
  const { user } = useAuth();
  const pathname = usePathname() || '';

  const [isPopoverOpen, setIsPopoverOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'chat' | 'history'>('chat');
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [questionInput, setQuestionInput] = useState('');
  const [longTermMemory, setLongTermMemory] = useState<string[]>([]);
  const [activeController, setActiveController] =
    useState<AbortController | null>(null);
  const [referenceNow, setReferenceNow] = useState<number>(0);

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

  const stopActiveStream = useCallback(() => {
    if (activeController) {
      activeController.abort();
      setActiveController(null);
    }
    setIsStreaming(false);
  }, [activeController]);

  const loadSession = useCallback(async (sessionId: string) => {
    if (!sessionId) return;
    try {
      const response = await fetch(
        `/api/chatbot/history/session/${encodeURIComponent(sessionId)}`
      );
      const data = await response.json();
      if (!response.ok) return;

      const hydratedMessages: ChatMessage[] = (data.messages || []).map(
        (message: {
          id: string;
          role: string;
          content?: string;
          created_at?: string;
          cited_chunks?: unknown[];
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
                loaded: true,
                messages:
                  hydratedMessages.length > 0
                    ? hydratedMessages
                    : [createWelcomeMessage()],
              }
            : session
        )
      );
    } catch {
      // ignore network fetch failure
    }
  }, []);

  const createServerSession = useCallback(async () => {
    try {
      const response = await fetch('/api/chatbot/history/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await response.json();
      if (!response.ok || !data?.session?.id) return null;

      const session: ChatSession = {
        id: data.session.id,
        title: data.session.title || 'New Conversation',
        createdAt: data.session.created_at
          ? new Date(data.session.created_at).getTime()
          : Date.now(),
        updatedAt: data.session.updated_at
          ? new Date(data.session.updated_at).getTime()
          : Date.now(),
        messages: [createWelcomeMessage()],
        loaded: true,
      };
      setSessions((previous) => [session, ...previous]);
      setActiveSessionId(session.id);
      window.localStorage.setItem(ACTIVE_SESSION_KEY, session.id);
      return session.id;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      setReferenceNow(Date.now());
      try {
        const savedMemory = JSON.parse(
          window.localStorage.getItem(USER_MEMORY_KEY) || '[]'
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
        USER_MEMORY_KEY,
        JSON.stringify(longTermMemory)
      );
    } catch {
      // ignore
    }
  }, [longTermMemory]);

  useEffect(() => {
    if (!user?.id) return;
    let active = true;

    async function bootstrap() {
      try {
        void fetch('/api/chatbot/ingest').catch(() => {});
        const historyRes = await fetch('/api/chatbot/history');
        if (!historyRes.ok || !active) return;
        const historyData = await historyRes.json();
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
            messages: [createWelcomeMessage()],
            loaded: false,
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
      } catch {
        // ignore bootstrap error
      }
    }

    void bootstrap();
    return () => {
      active = false;
    };
  }, [user?.id, loadSession, createServerSession]);

  useEffect(() => {
    if (activeTab === 'chat' && isPopoverOpen) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, isStreaming, activeTab, isPopoverOpen]);

  const handleNewChat = useCallback(async () => {
    stopActiveStream();
    await createServerSession();
    setQuestionInput('');
    setActiveTab('chat');
  }, [stopActiveStream, createServerSession]);

  const handleOpenChatbot = useCallback(() => {
    setIsPopoverOpen(true);
    setActiveTab('chat');
    setTimeout(() => questionInputRef.current?.focus(), 50);
  }, []);

  const switchSession = useCallback(
    (sessionId: string) => {
      if (isStreaming) stopActiveStream();
      const session = sessions.find((item) => item.id === sessionId);
      if (!session) return;
      setActiveSessionId(sessionId);
      window.localStorage.setItem(ACTIVE_SESSION_KEY, sessionId);
      if (!session.loaded) {
        void loadSession(sessionId);
      }
      setQuestionInput('');
      setActiveTab('chat');
    },
    [isStreaming, stopActiveStream, sessions, loadSession]
  );

  const deleteSession = useCallback(
    (sessionId: string) => {
      if (sessionId === activeSessionId && isStreaming) {
        stopActiveStream();
      }
      fetch(`/api/chatbot/history/session/${encodeURIComponent(sessionId)}`, {
        method: 'DELETE',
      }).catch(() => {});

      setSessions((previous) => {
        const remaining = previous.filter(
          (session) => session.id !== sessionId
        );
        if (remaining.length === 0) {
          setActiveSessionId(null);
          void createServerSession();
          return [];
        }
        if (sessionId === activeSessionId) {
          const next = [...remaining].sort(
            (a, b) => b.updatedAt - a.updatedAt
          )[0];
          setActiveSessionId(next.id);
          window.localStorage.setItem(ACTIVE_SESSION_KEY, next.id);
          if (!next.loaded) void loadSession(next.id);
        }
        return remaining;
      });
    },
    [
      activeSessionId,
      isStreaming,
      stopActiveStream,
      createServerSession,
      loadSession,
    ]
  );

  const clearAllHistory = useCallback(async () => {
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
            content: 'paused',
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
      setActiveTab('chat');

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
          const chunks = Array.isArray(event.chunks) ? event.chunks : [];
          const sourceDocuments = Array.isArray(event.sourceDocuments)
            ? (event.sourceDocuments as SourceDocumentLink[])
            : extractSourceDocumentsFromChunks(chunks);
          const rewritten =
            typeof event.rewrittenQuery === 'string' &&
            event.rewrittenQuery !== trimmed
              ? event.rewrittenQuery
              : null;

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
          let errorMsg = 'Failed to get answer from HR assistant.';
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
                            "I don't have that specific detail in our current HR & Operations guidelines. How else can I help?",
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

  const sortedSessions = useMemo(
    () => [...sessions].sort((a, b) => b.updatedAt - a.updatedAt),
    [sessions]
  );

  if (!user || pathname.startsWith('/assistant') || pathname === '/login') {
    return null;
  }

  return (
    <>
      {!isPopoverOpen && (
        <button
          type="button"
          onClick={handleOpenChatbot}
          aria-label="Open Rohit AI Assistant"
          title="Ask Rohit (HR & Studio OS Assistant)"
          className="fixed bottom-5 right-5 z-[95] w-14 h-14 rounded-full ring-4 ring-white shadow-[0_10px_30px_rgba(15,23,42,0.24)] hover:scale-105 active:scale-95 transition-transform cursor-pointer overflow-hidden"
        >
          <AgentAvatar className="w-full h-full" />
        </button>
      )}

      {isPopoverOpen && (
        <section
          aria-label="Personal Assistant Chatbot"
          className="fixed bottom-4 right-4 sm:bottom-5 sm:right-6 z-[95] w-[360px] sm:w-[390px] h-[575px] max-h-[calc(100dvh-32px)] max-w-[calc(100vw-24px)] rounded-[24px] bg-white shadow-[0_16px_48px_rgba(15,23,42,0.2)] border border-slate-200/80 flex flex-col overflow-hidden"
        >
          {/* Slate-Indigo Top Header */}
          <div className="relative shrink-0 bg-[#64699A] text-white px-4 pt-3.5 pb-6 flex items-center justify-between">
            <div className="flex items-center gap-3 min-w-0">
              <AgentAvatar className="w-11 h-11 ring-2 ring-white/25" />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-[15px] leading-tight truncate">
                    Rohit
                  </span>
                  <span className="inline-flex items-center justify-center rounded bg-white px-1.5 py-0.5 text-[10px] font-extrabold text-[#555A8B] leading-none">
                    AI
                  </span>
                </div>
                <p className="text-xs text-indigo-100/90 mt-0.5 truncate">
                  Personal Assistant &bull; {user.full_name}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsPopoverOpen(false)}
                aria-label="Close chatbot"
                className="w-7 h-7 rounded-lg bg-white text-[#1E293B] hover:bg-slate-100 flex items-center justify-center shadow-xs cursor-pointer"
              >
                <svg
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>
          </div>

          {/* Curved White Inner Body */}
          <div className="relative -mt-3.5 flex-1 min-h-0 rounded-t-[20px] bg-white flex flex-col overflow-hidden">
            {activeTab === 'chat' ? (
              <>
                <div className="flex-1 min-h-0 overflow-y-auto px-4 pt-4 pb-2 space-y-3.5">
                  {messages.map((msg) => {
                    const isUser = msg.role === 'user';
                    if (!isUser && msg.isStreaming && !msg.content) {
                      return null;
                    }
                    return (
                      <div
                        key={msg.id}
                        className={`flex ${
                          isUser ? 'justify-end' : 'justify-start'
                        }`}
                      >
                        {isUser ? (
                          <div className="max-w-[82%] rounded-2xl bg-[#F3F2FA] text-[#1C233B] px-3.5 py-2 text-sm leading-relaxed">
                            <div className="whitespace-pre-wrap">
                              {msg.content}
                            </div>
                          </div>
                        ) : (
                          <div
                            className={`max-w-[92%] text-sm leading-relaxed ${
                              msg.isError
                                ? 'rounded-xl bg-red-50 text-red-700 px-3 py-2 border border-red-200'
                                : 'text-[#142149]'
                            }`}
                          >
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
                                    : extractSourceDocumentsFromChunks(
                                        msg.chunks
                                      );
                                if (docs.length === 0) return null;
                                return (
                                  <div className="mt-2 pt-2 border-t border-slate-200/80 flex flex-wrap items-center gap-1.5">
                                    <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 mr-0.5">
                                      Source:
                                    </span>
                                    {docs.map((doc) => (
                                      <a
                                        key={doc.fileName}
                                        href={doc.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        title={`Verify in ${doc.fileName}`}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#F3F4F9] hover:bg-[#E7E9F5] border border-slate-200/90 text-[11px] font-medium text-[#3D428B] transition-colors"
                                      >
                                        <span>{doc.title}</span>
                                        <span className="text-[9px] uppercase text-slate-400 font-semibold">
                                          {doc.extension}
                                        </span>
                                        <span aria-hidden="true">&#8599;</span>
                                      </a>
                                    ))}
                                  </div>
                                );
                              })()}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {messages.length <= 1 && !isStreaming && (
                    <div className="pt-2 flex flex-wrap gap-1.5">
                      {SAMPLE_QUESTIONS.map((sample) => (
                        <button
                          key={sample}
                          type="button"
                          onClick={() => void submitQuestion(sample)}
                          className="text-left text-[11px] px-2.5 py-1.5 rounded-xl bg-[#F3F4F9] hover:bg-[#E7E9F5] text-[#2B3D70] transition-colors cursor-pointer"
                        >
                          {sample}
                        </button>
                      ))}
                    </div>
                  )}

                  {isStreaming && (
                    <div className="flex items-center gap-2.5 text-xs text-[#555A8B] py-1">
                      <span className="h-3.5 w-3.5 border-2 border-[#64699A] border-t-transparent rounded-full animate-spin" />
                      <span>Thinking...</span>
                      <button
                        type="button"
                        onClick={handlePauseSearch}
                        className="px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 text-[#1E2B58] font-medium cursor-pointer"
                      >
                        Pause
                      </button>
                    </div>
                  )}

                  <div ref={chatEndRef} />
                </div>

                {/* Pill Input Bar */}
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    void submitQuestion(questionInput);
                  }}
                  className="shrink-0 mx-3 mb-3 px-3.5 py-1.5 rounded-full bg-[#E3E6F0] flex items-center gap-2"
                >
                  <input
                    ref={questionInputRef}
                    type="text"
                    value={questionInput}
                    onChange={(event) => setQuestionInput(event.target.value)}
                    placeholder="Type here"
                    className="flex-1 min-w-0 bg-transparent text-sm text-[#142149] placeholder:text-[#7883A5] focus:outline-none py-1"
                  />

                  {isStreaming ? (
                    <button
                      type="button"
                      onClick={handlePauseSearch}
                      title="Pause response"
                      className="w-8 h-8 rounded-full bg-[#D07A1E] hover:bg-[#b86917] text-white flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <svg
                        className="w-3.5 h-3.5"
                        fill="currentColor"
                        viewBox="0 0 20 20"
                      >
                        <path d="M5.5 3.5A1.5 1.5 0 017 5v10a1.5 1.5 0 01-3 0V5a1.5 1.5 0 011.5-1.5zm9 0A1.5 1.5 0 0116 5v10a1.5 1.5 0 01-3 0V5a1.5 1.5 0 011.5-1.5z" />
                      </svg>
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={!questionInput.trim()}
                      aria-label="Send message"
                      className="w-8 h-8 rounded-full bg-[#0066CC] hover:bg-[#0055B3] disabled:opacity-50 text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                    >
                      <svg
                        className="w-4 h-4"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M5 12h14M13 5l7 7-7 7"
                        />
                      </svg>
                    </button>
                  )}
                </form>
              </>
            ) : (
              <div className="flex-1 min-h-0 overflow-y-auto px-3.5 pt-3.5 pb-3 space-y-2.5">
                <div className="flex items-center justify-between px-1 mb-1">
                  <span className="text-xs font-semibold text-[#555A8B]">
                    Conversations ({sortedSessions.length})
                  </span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => void handleNewChat()}
                      className="text-xs font-semibold text-[#0066CC] hover:underline cursor-pointer"
                    >
                      + New Chat
                    </button>
                    <button
                      type="button"
                      onClick={() => void clearAllHistory()}
                      className="text-xs font-semibold text-red-600 hover:underline cursor-pointer"
                    >
                      Clear All
                    </button>
                  </div>
                </div>

                {sortedSessions.map((session) => {
                  const isCurrent = session.id === activeSessionId;
                  const lastMsg =
                    session.messages[session.messages.length - 1] ||
                    createWelcomeMessage();
                  const previewText = stripSectionCitations(
                    session.title !== 'New Conversation'
                      ? session.title
                      : lastMsg.content || 'Hello again! How can I help?'
                  );

                  return (
                    <div
                      key={session.id}
                      onClick={() => switchSession(session.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          switchSession(session.id);
                        }
                      }}
                      className="group rounded-2xl bg-[#ECEDF5] hover:bg-[#E2E4F0] p-3.5 flex items-start gap-3 transition-colors cursor-pointer"
                    >
                      <div className="w-9 h-9 rounded-full bg-[#878CB4] text-white flex items-center justify-center shrink-0 mt-0.5">
                        <svg
                          className="w-4 h-4"
                          fill="currentColor"
                          viewBox="0 0 20 20"
                        >
                          <path d="M2 5a2 2 0 012-2h12a2 2 0 012 2v7a2 2 0 01-2 2H6l-4 4V5z" />
                        </svg>
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-bold text-[#142149] truncate">
                            Rohit:
                          </p>
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              deleteSession(session.id);
                            }}
                            title="Delete this chat"
                            aria-label="Delete conversation"
                            className="p-1 rounded-md text-[#6D7797] hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer shrink-0"
                          >
                            <svg
                              className="w-3.5 h-3.5"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              viewBox="0 0 24 24"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                d="M3 6h18M8 6V4h8v2m-9 0l1 14h8l1-14M10 10v6m4-6v6"
                              />
                            </svg>
                          </button>
                        </div>
                        <p className="text-xs text-[#1E2B58] truncate mt-0.5">
                          {previewText}
                        </p>
                        <div className="mt-1.5 flex items-center gap-1.5 text-[11px] font-medium text-[#47537B]">
                          {isCurrent ? (
                            <>
                              <span className="h-2 w-2 rounded-full bg-[#1C2D5E]" />
                              <span>Current</span>
                            </>
                          ) : (
                            <span>
                              {referenceNow
                                ? formatRelativeTime(
                                    session.updatedAt,
                                    referenceNow
                                  )
                                : ''}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Bottom Navigation Bar (ONLY 2 Tabs: Chat & History) */}
            <div className="shrink-0 grid grid-cols-2 border-t border-slate-200/80 bg-white">
              <button
                type="button"
                onClick={() => setActiveTab('chat')}
                className={`py-2.5 flex flex-col items-center justify-center gap-1 text-xs transition-colors cursor-pointer ${
                  activeTab === 'chat'
                    ? 'border-t-2 border-[#16234D] text-[#16234D] font-semibold'
                    : 'text-[#6D7797] hover:text-[#16234D]'
                }`}
              >
                <svg
                  className="w-4 h-4"
                  fill="currentColor"
                  viewBox="0 0 20 20"
                >
                  <path d="M2 5a2 2 0 012-2h12a2 2 0 012 2v7a2 2 0 01-2 2H6l-4 4V5z" />
                </svg>
                <span>Chat</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('history')}
                className={`py-2.5 flex flex-col items-center justify-center gap-1 text-xs transition-colors cursor-pointer ${
                  activeTab === 'history'
                    ? 'border-t-2 border-[#16234D] text-[#16234D] font-semibold'
                    : 'text-[#6D7797] hover:text-[#16234D]'
                }`}
              >
                <svg
                  className="w-4 h-4"
                  fill="currentColor"
                  viewBox="0 0 20 20"
                >
                  <path
                    fillRule="evenodd"
                    d="M10 18a8 8 0 100-16 8 8 0 000 16zm.75-12.25a.75.75 0 00-1.5 0v4.5c0 .414.336.75.75.75h3a.75.75 0 000-1.5h-2.25V5.75z"
                    clipRule="evenodd"
                  />
                </svg>
                <span>History</span>
              </button>
            </div>
          </div>
        </section>
      )}
    </>
  );
}
