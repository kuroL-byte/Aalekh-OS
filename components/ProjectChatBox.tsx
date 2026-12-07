'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createClient } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';
import { isExecutiveRole } from '@/lib/projectAccess';
import { FEATURE_FLAGS } from '@/lib/featureFlags';
import { formatISTTime } from '@/lib/shiftGovernance';
import { studioToast } from '@/lib/toast';
import { compressImage } from '@/lib/compressImage';
import MentionSuggestionPopover, {
  MentionProfileOption,
  getActiveMentionToken,
  insertMentionIntoText,
} from '@/components/MentionSuggestionPopover';
import type {
  ProjectChatAttachment,
  ProjectChatMessage,
} from '@/app/api/project-chat/route';
import {
  Calendar,
  Camera,
  Check,
  ClipboardList,
  Crown,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  MessageSquare,
  Palette,
  Paperclip,
  Send,
  Sparkles,
  UserCheck,
  X,
  Zap,
} from 'lucide-react';

export const CHAT_BUBBLE_SWATCHES: Array<{ name: string; hex: string }> = [
  { name: 'Emerald', hex: '#10b981' },
  { name: 'Electric Sky', hex: '#38bdf8' },
  { name: 'Royal Indigo', hex: '#6366f1' },
  { name: 'Warm Amber', hex: '#f59e0b' },
  { name: 'Coral Rose', hex: '#f43f5e' },
  { name: 'Violet', hex: '#a855f7' },
  { name: 'Teal', hex: '#14b8a6' },
  { name: 'Terracotta', hex: '#ea580c' },
];

export const CHAT_ROOM_THEMES: Array<{ name: string; hex: string }> = [
  { name: 'Midnight Obsidian', hex: '#090d16' },
  { name: 'Deep Forest', hex: '#041f1a' },
  { name: 'Cobalt Glass', hex: '#0c1938' },
  { name: 'Warm Studio Stone', hex: '#f4f1ea' },
  { name: 'Frosted Pearl', hex: '#f8fafc' },
  { name: 'Slate Graphite', hex: '#18181b' },
];

export function isHexColorLight(hex: string): boolean {
  const clean = (hex || '').replace('#', '').trim();
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return false;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.58;
}

function formatDepartmentLabel(dept?: string | null): string {
  const raw = (dept || '').toLowerCase().trim();
  if (!raw) return 'Studio';
  if (raw === 'ceo' || raw === 'super_admin' || raw === 'superadmin') return 'CEO';
  if (raw === 'site_engineering' || raw === 'site' || raw === 'civil') return 'Site';
  if (raw === 'architecture' || raw === 'arch') return 'Architecture';
  if (raw === 'finance' || raw === 'accounts') return 'Finance';
  if (raw === 'procurement') return 'Procurement';
  if (raw === 'hr') return 'HR';
  if (raw === 'admin' || raw === 'office_admin') return 'Admin';
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

function formatFileSize(bytes: number): string {
  if (!bytes || bytes < 1024) return `${Math.max(1, bytes || 1)} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export interface ProjectChatBoxProps {
  projectId: string;
  projectName?: string;
  assignedMemberNames?: string[];
  heightClass?: string;
  compact?: boolean;
  onTaskAssigned?: () => void;
}

export default function ProjectChatBox({
  projectId,
  projectName = 'Studio Project',
  assignedMemberNames = [],
  heightClass = 'h-[540px]',
  compact = false,
  onTaskAssigned,
}: ProjectChatBoxProps) {
  const { user } = useAuth();
  const supabase = useMemo(() => createClient(), []);

  const isCeoCommandEnabled = isExecutiveRole(
    user?.department,
    user?.role_title,
    user?.designation,
    user?.email,
    user?.full_name
  );

  // Messages & loading
  const [messages, setMessages] = useState<ProjectChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState<boolean>(true);
  const [loadingOlder, setLoadingOlder] = useState<boolean>(false);
  const [hasMoreMessages, setHasMoreMessages] = useState<boolean>(false);
  const [sending, setSending] = useState<boolean>(false);

  // Photos & Files upload state
  const [pendingAttachments, setPendingAttachments] = useState<ProjectChatAttachment[]>([]);
  const [uploadingCount, setUploadingCount] = useState<number>(0);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; name: string } | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Profiles for @mentions & CEO task assignment
  const [profiles, setProfiles] = useState<MentionProfileOption[]>([]);

  // Per-user persisted Bubble Color & Room Theme
  const [bubbleColor, setBubbleColor] = useState<string>('#10b981');
  const [roomTheme, setRoomTheme] = useState<string>('#0c1938');
  const [isThemeOpen, setIsThemeOpen] = useState<boolean>(false);
  const [savingTheme, setSavingTheme] = useState<boolean>(false);
  const themePopoverRef = useRef<HTMLDivElement | null>(null);

  // Composer state & @mention autocomplete
  const [composerText, setComposerText] = useState<string>('');
  const [mentionToken, setMentionToken] = useState<{
    start: number;
    end: number;
    query: string;
  } | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const scrollBottomRef = useRef<HTMLDivElement | null>(null);
  const shouldScrollToBottomRef = useRef<boolean>(true);

  // CEO Command Mode state
  const [composerMode, setComposerMode] = useState<'directive' | 'task'>('directive');
  const [selectedAssigneeId, setSelectedAssigneeId] = useState<string>('');
  const [taskDueDate, setTaskDueDate] = useState<string>(() =>
    new Date().toISOString().split('T')[0]
  );
  const [taskPriority, setTaskPriority] = useState<'Critical' | 'Urgent' | 'High' | 'Normal'>(
    'High'
  );

  const isLightRoom = isHexColorLight(roomTheme);

  // Close theme customizer popover on outside click
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (themePopoverRef.current && !themePopoverRef.current.contains(e.target as Node)) {
        setIsThemeOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // Load studio profiles for @mentions & task assignment
  useEffect(() => {
    let cancelled = false;
    async function loadProfiles() {
      try {
        const res = await fetch('/api/hr/employees', { cache: 'no-store' });
        const json = await res.json().catch(() => null);
        if (!cancelled && json?.success && Array.isArray(json.employees)) {
          const list: MentionProfileOption[] = (json.employees as Array<Record<string, unknown>>)
            .filter((e) => e.is_active !== false && (e.full_name || e.email))
            .map((e) => ({
              id: String(e.id || ''),
              full_name:
                String(e.full_name || '') ||
                String(e.email || '').split('@')[0] ||
                'Studio Member',
              email: String(e.email || ''),
              department: String(e.department || 'Studio'),
            }));
          setProfiles(list);
          return;
        }
      } catch {
        // fallback below
      }

      try {
        const { data } = await supabase
          .from('user_profiles')
          .select('id, full_name, email, department')
          .order('full_name', { ascending: true });
        if (!cancelled && Array.isArray(data)) {
          setProfiles(
            (data as Array<Record<string, unknown>>).map((p) => ({
              id: String(p.id || ''),
              full_name:
                String(p.full_name || '') ||
                String(p.email || '').split('@')[0] ||
                'Studio Member',
              email: String(p.email || ''),
              department: String(p.department || 'Studio'),
            }))
          );
        }
      } catch {
        // ignore fallback error
      }
    }
    loadProfiles();
    return () => {
      cancelled = true;
    };
  }, [supabase]);

  // Prioritize assigned team members first in Task Assignee dropdown
  const orderedAssignees = useMemo(() => {
    const assignedLower = assignedMemberNames.map((n) => n.toLowerCase().trim()).filter(Boolean);
    const matchesProject = (p: MentionProfileOption) => {
      if (assignedLower.length === 0) return false;
      const fn = (p.full_name || '').toLowerCase().trim();
      const first = fn.split(/\s+/)[0] || '';
      return assignedLower.some((a) => fn.includes(a) || a.includes(fn) || (first && a.includes(first)));
    };
    const priorityList = profiles.filter(matchesProject);
    const otherList = profiles.filter((p) => !matchesProject(p));
    return { priorityList, otherList };
  }, [profiles, assignedMemberNames]);

  const effectiveAssigneeId =
    selectedAssigneeId || orderedAssignees.priorityList[0]?.id || profiles[0]?.id || '';

  const currentUserId = user?.id || '';

  // Fetch project messages & user's persisted theme colors
  const fetchMessages = useCallback(async () => {
    if (!projectId) {
      setLoadingMessages(false);
      return;
    }
    try {
      if (currentUserId && typeof window !== 'undefined') {
        try {
          const cachedBubble = localStorage.getItem(`archemist_chat_bubble_${currentUserId}`);
          const cachedRoom = localStorage.getItem(`archemist_chat_room_${currentUserId}`);
          if (cachedBubble) setBubbleColor(cachedBubble);
          if (cachedRoom) setRoomTheme(cachedRoom);
        } catch {
          // ignore storage errors
        }
      }

      const qs = new URLSearchParams({
        projectId,
        limit: '50',
        ...(projectName ? { projectName } : {}),
        ...(currentUserId ? { userId: currentUserId } : {}),
      });
      const res = await fetch(`/api/project-chat?${qs.toString()}`, { cache: 'no-store' });
      const json = await res.json().catch(() => null);
      if (json?.success && Array.isArray(json.messages)) {
        setMessages(json.messages);
        setHasMoreMessages(Boolean(json.hasMore));
        if (json.userTheme) {
          if (json.userTheme.chat_bubble_color) {
            setBubbleColor(json.userTheme.chat_bubble_color);
          }
          if (json.userTheme.chat_room_theme) {
            setRoomTheme(json.userTheme.chat_room_theme);
          }
        }
      }
    } catch (err) {
      console.warn('Project chat sync warning:', err);
    } finally {
      setLoadingMessages(false);
    }
  }, [projectId, projectName, currentUserId]);

  const handleLoadOlderMessages = useCallback(async () => {
    if (!projectId || loadingOlder || messages.length === 0) return;
    const oldestCreatedAt = messages[0]?.created_at;
    if (!oldestCreatedAt) return;
    setLoadingOlder(true);
    shouldScrollToBottomRef.current = false;
    try {
      const qs = new URLSearchParams({
        projectId,
        limit: '50',
        before: oldestCreatedAt,
        ...(projectName ? { projectName } : {}),
      });
      const res = await fetch(`/api/project-chat?${qs.toString()}`, { cache: 'no-store' });
      const json = await res.json().catch(() => null);
      if (json?.success && Array.isArray(json.messages)) {
        const older = json.messages as ProjectChatMessage[];
        setMessages((prev) => {
          const seen = new Set(prev.map((m) => m.id));
          return [...older.filter((m) => !seen.has(m.id)), ...prev];
        });
        setHasMoreMessages(Boolean(json.hasMore));
      }
    } catch {
      // ignore load older error
    } finally {
      setLoadingOlder(false);
    }
  }, [projectId, projectName, loadingOlder, messages]);

  useEffect(() => {
    shouldScrollToBottomRef.current = true;
    void Promise.resolve().then(() => fetchMessages());

    if (!projectId) return;
    const channel = supabase
      .channel(`project_chat_room_${projectId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'project_chat_messages',
          filter: `project_id=eq.${projectId}`,
        },
        (payload) => {
          const incoming = payload.new as ProjectChatMessage;
          if (!incoming?.id) return;
          setMessages((prev) => {
            if (prev.some((m) => m.id === incoming.id)) return prev;
            return [...prev, incoming];
          });
        }
      )
      .subscribe();

    const onLocalChatEvent = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (!detail?.projectId || detail.projectId === projectId) {
        void fetchMessages();
      }
    };
    window.addEventListener('archemist_project_chat_updated', onLocalChatEvent);

    return () => {
      supabase.removeChannel(channel);
      window.removeEventListener('archemist_project_chat_updated', onLocalChatEvent);
    };
  }, [projectId, supabase, fetchMessages]);

  // Track if user is near bottom so scrolling up to read history isn't interrupted
  const handleFeedScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    shouldScrollToBottomRef.current = distanceFromBottom < 80;
  };

  useEffect(() => {
    if (shouldScrollToBottomRef.current) {
      scrollBottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages.length]);

  const persistThemePreference = async (nextBubble?: string, nextRoom?: string) => {
    const finalBubble = nextBubble || bubbleColor;
    const finalRoom = nextRoom || roomTheme;
    if (!user?.id) return;

    try {
      localStorage.setItem(`archemist_chat_bubble_${user.id}`, finalBubble);
      localStorage.setItem(`archemist_chat_room_${user.id}`, finalRoom);
    } catch {
      // ignore storage errors
    }

    setSavingTheme(true);
    try {
      await fetch('/api/project-chat', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user.id,
          chatBubbleColor: finalBubble,
          chatRoomTheme: finalRoom,
        }),
      });
    } catch {
      // non-blocking
    } finally {
      setSavingTheme(false);
    }
  };

  const handleSelectBubbleColor = (hex: string) => {
    setBubbleColor(hex);
    persistThemePreference(hex, undefined);
  };

  const handleSelectRoomTheme = (hex: string) => {
    setRoomTheme(hex);
    persistThemePreference(undefined, hex);
  };

  const handleUploadSelectedFiles = async (fileList: FileList | File[] | null) => {
    if (!fileList || fileList.length === 0 || !projectId) return;
    const files = Array.from(fileList);
    setUploadingCount((c) => c + files.length);

    try {
      const results = await Promise.all(
        files.map(async (rawFile) => {
          const file = await compressImage(rawFile);
          const fd = new FormData();
          fd.append('file', file);
          fd.append('projectId', projectId);

          const res = await fetch('/api/project-chat/upload', {
            method: 'POST',
            body: fd,
          });
          const json = await res.json().catch(() => null);
          if (!res.ok || !json?.success || !json.attachment) {
            throw new Error(json?.error || `Failed to upload ${file.name}`);
          }
          return json.attachment as ProjectChatAttachment;
        })
      );

      setPendingAttachments((prev) => [...prev, ...results]);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to upload attachment.';
      studioToast.error('Upload Failed', msg);
    } finally {
      setUploadingCount((c) => Math.max(0, c - files.length));
    }
  };

  const handleRemovePendingAttachment = (attId: string) => {
    setPendingAttachments((prev) => prev.filter((a) => a.id !== attId));
  };

  const handleComposerPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const pastedFiles: File[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.kind === 'file') {
        const f = item.getAsFile();
        if (f) pastedFiles.push(f);
      }
    }
    if (pastedFiles.length > 0) {
      e.preventDefault();
      void handleUploadSelectedFiles(pastedFiles);
    }
  };

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = composerText.trim();
    const attachedSnapshot = [...pendingAttachments];

    if ((!trimmed && attachedSnapshot.length === 0) || !projectId || sending || uploadingCount > 0) {
      return;
    }

    const senderName = user?.full_name || user?.email || 'Studio Member';
    const senderDept = formatDepartmentLabel(user?.department);
    const isTaskMode = isCeoCommandEnabled && composerMode === 'task';
    const assignee = isTaskMode
      ? profiles.find((p) => p.id === effectiveAssigneeId) || null
      : null;

    if (isTaskMode && !assignee) {
      studioToast.error('Assignee Required', 'Select an employee to assign this task.');
      return;
    }

    const effectiveType = isTaskMode
      ? 'task_assigned'
      : isCeoCommandEnabled
      ? 'ceo_directive'
      : 'note';

    const optimisticId = `opt-${Date.now()}`;
    const taskPayload =
      isTaskMode && assignee
        ? {
            title: trimmed,
            assigneeId: assignee.id,
            assigneeName: assignee.full_name,
            assigneeEmail: assignee.email,
            assigneeDepartment: formatDepartmentLabel(assignee.department),
            dueDate: taskDueDate,
            priority: taskPriority,
          }
        : {};

    const optimisticMsg: ProjectChatMessage = {
      id: optimisticId,
      project_id: projectId,
      project_name: projectName,
      sender_id: user?.id || null,
      sender_name: senderName,
      sender_email: user?.email || null,
      sender_department: senderDept,
      message_type: effectiveType,
      content: trimmed,
      bubble_color: bubbleColor,
      task_payload: taskPayload,
      attachments: attachedSnapshot,
      created_at: new Date().toISOString(),
    };

    shouldScrollToBottomRef.current = true;
    setMessages((prev) => [...prev, optimisticMsg]);
    setComposerText('');
    setPendingAttachments([]);
    setMentionToken(null);
    setSending(true);

    try {
      let createdTaskId: string | undefined;
      let taskDispatchedNotification = false;

      // 1. If CEO Task Mode, create row in public.daily_tasks & dispatch alert
      if (isTaskMode && assignee) {
        const taskRes = await fetch('/api/tasks/daily', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId: assignee.id,
            title: `[${projectName}] ${trimmed || 'Project Task'}`,
            task_date: taskDueDate,
            priority: taskPriority,
            senderId: user?.id || null,
            senderName,
            senderEmail: user?.email || undefined,
            linkUrl: FEATURE_FLAGS.ENABLE_SCRUM_MASTER_VIEW
              ? `/projects/${encodeURIComponent(projectId)}`
              : '/tasks',
            explicitRecipientIds: [assignee.id],
          }),
        });
        const taskJson = await taskRes.json().catch(() => null);
        if (!taskRes.ok || !taskJson?.success) {
          throw new Error(taskJson?.error || 'Failed to insert task into daily_tasks');
        }
        createdTaskId = taskJson.task?.id;
        taskDispatchedNotification = true;
        onTaskAssigned?.();
      }

      // 2. Persist interactive chat note/directive/task card + attachments
      const chatRes = await fetch('/api/project-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          projectName,
          senderId: user?.id || null,
          senderName,
          senderEmail: user?.email || null,
          senderDepartment: senderDept,
          messageType: effectiveType,
          content: trimmed,
          bubbleColor,
          attachments: attachedSnapshot,
          taskPayload: createdTaskId ? { ...taskPayload, taskId: createdTaskId } : taskPayload,
          notifyMentions: !taskDispatchedNotification || trimmed.includes('@'),
        }),
      });
      const chatJson = await chatRes.json().catch(() => null);
      if (!chatRes.ok || !chatJson?.success) {
        throw new Error(chatJson?.error || 'Failed to save message');
      }

      const savedMsg: ProjectChatMessage = chatJson.message;
      setMessages((prev) => {
        const withoutOpt = prev.filter((m) => m.id !== optimisticId);
        if (withoutOpt.some((m) => m.id === savedMsg.id)) return withoutOpt;
        return [...withoutOpt, savedMsg];
      });

      window.dispatchEvent(
        new CustomEvent('archemist_project_chat_updated', { detail: { projectId } })
      );

      if (isTaskMode && assignee) {
        studioToast.success(
          'Task Assigned & Broadcast',
          `Assigned to ${assignee.full_name} (due ${taskDueDate}) and posted to project chat.`
        );
      } else if (chatJson.mentionResult?.notifiedCount > 0) {
        studioToast.success(
          'Mentioned & Notified',
          `Alerted ${chatJson.mentionResult.notifiedNames.join(', ')}`
        );
      }
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : 'Unable to post to project chat.';
      setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
      setComposerText(trimmed);
      setPendingAttachments(attachedSnapshot);
      studioToast.error('Send Failed', errMsg);
    } finally {
      setSending(false);
    }
  };

  const renderMessageContentWithMentions = (text: string) => {
    const parts = text.split(/(@[A-Za-z0-9._-]+(?:\s+[A-Za-z0-9._-]+)?)/g);
    return parts.map((part, idx) => {
      if (part.startsWith('@') && part.length > 1) {
        return (
          <span
            key={idx}
            className="font-bold underline decoration-dotted underline-offset-2 text-sky-400"
          >
            {part}
          </span>
        );
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
  };

  return (
    <div
      className={`rounded-2xl overflow-hidden flex flex-col border transition-colors shadow-xl ${heightClass} ${
        isLightRoom
          ? 'border-slate-300/80 text-slate-900'
          : 'border-sky-400/25 text-slate-100'
      }`}
      style={{
        backgroundColor: roomTheme,
        backgroundImage: isLightRoom
          ? 'linear-gradient(145deg, rgba(255,255,255,0.65), rgba(255,255,255,0.2))'
          : 'radial-gradient(circle at top right, rgba(56,189,248,0.12), transparent 55%), linear-gradient(180deg, rgba(255,255,255,0.03), rgba(0,0,0,0.22))',
      }}
    >
      {/* CHAT HEADER */}
      <div
        className={`px-4 py-3 flex items-center justify-between gap-3 border-b shrink-0 backdrop-blur-md relative z-20 ${
          isLightRoom
            ? 'bg-white/75 border-slate-300/60 text-slate-900'
            : 'bg-slate-950/55 border-white/10 text-white'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border shadow-xs"
            style={{
              backgroundColor: `${bubbleColor}26`,
              borderColor: `${bubbleColor}88`,
              color: bubbleColor,
            }}
          >
            <MessageSquare className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="text-xs sm:text-sm font-extrabold truncate">
                {compact ? projectName : `Project Chat · ${projectName}`}
              </h3>
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-mono font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-400/35 shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                LIVE
              </span>
            </div>
            <p
              className={`text-[10px] font-mono truncate ${
                isLightRoom ? 'text-slate-500' : 'text-slate-300/75'
              }`}
            >
              {messages.length} {messages.length === 1 ? 'note' : 'notes'} · Saved History &amp; Attachments
            </p>
          </div>
        </div>

        {/* DUAL COLOR CUSTOMIZER POPOVER TRIGGER */}
        <div className="relative shrink-0" ref={themePopoverRef}>
          <button
            type="button"
            onClick={() => setIsThemeOpen((p) => !p)}
            className={`px-3 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 border transition-all cursor-pointer ${
              isLightRoom
                ? 'bg-white hover:bg-slate-50 border-slate-300 text-slate-800 shadow-2xs'
                : 'bg-white/10 hover:bg-white/15 border-white/20 text-white'
            }`}
          >
            <Palette className="w-3.5 h-3.5" style={{ color: bubbleColor }} />
            <span className="hidden sm:inline">🎨 Theme &amp; Note Color</span>
            <span className="sm:hidden">🎨 Theme</span>
            <span
              className="w-2.5 h-2.5 rounded-full border border-white/60 shrink-0"
              style={{ backgroundColor: bubbleColor }}
            />
          </button>

          {isThemeOpen && (
            <div className="absolute right-0 mt-2 w-80 max-w-[92vw] rounded-2xl bg-white dark:bg-[#0f172a] border border-slate-200 dark:border-sky-400/30 shadow-2xl p-4 space-y-4 z-50 text-slate-900 dark:text-slate-100 animate-in fade-in zoom-in-95 duration-100">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-2">
                <span className="text-xs font-extrabold flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-sky-500" />
                  Chat Appearance Studio
                </span>
                {savingTheme && (
                  <span className="text-[10px] font-mono text-emerald-500">Saving...</span>
                )}
              </div>

              {/* 1. My Note Bubble Color */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-mono uppercase font-bold tracking-wider text-slate-500 dark:text-sky-300">
                    1. My Note Bubble Color
                  </label>
                  <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                    {bubbleColor.toUpperCase()}
                  </span>
                </div>

                <div className="grid grid-cols-9 gap-1.5 items-center">
                  {CHAT_BUBBLE_SWATCHES.map((sw) => {
                    const active = bubbleColor.toLowerCase() === sw.hex.toLowerCase();
                    return (
                      <button
                        key={sw.hex}
                        type="button"
                        onClick={() => handleSelectBubbleColor(sw.hex)}
                        title={sw.name}
                        className={`w-6 h-6 rounded-full cursor-pointer transition-transform flex items-center justify-center border-2 ${
                          active
                            ? 'scale-110 border-slate-900 dark:border-white shadow-md'
                            : 'border-white/40 hover:scale-105'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      >
                        {active && <Check className="w-3 h-3 text-white drop-shadow" />}
                      </button>
                    );
                  })}

                  <label
                    title="Full Spectrum Color Wheel"
                    className="w-6 h-6 rounded-full cursor-pointer overflow-hidden border-2 border-dashed border-slate-400 dark:border-sky-300 flex items-center justify-center relative"
                    style={{
                      background:
                        'conic-gradient(red, yellow, lime, aqua, blue, magenta, red)',
                    }}
                  >
                    <input
                      type="color"
                      value={bubbleColor}
                      onChange={(e) => handleSelectBubbleColor(e.target.value)}
                      className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                    />
                  </label>
                </div>
              </div>

              {/* 2. Chat Room Backdrop Theme */}
              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-white/10">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-mono uppercase font-bold tracking-wider text-slate-500 dark:text-sky-300">
                    2. Chat Room Backdrop
                  </label>
                  <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                    {roomTheme.toUpperCase()}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  {CHAT_ROOM_THEMES.map((rt) => {
                    const active = roomTheme.toLowerCase() === rt.hex.toLowerCase();
                    return (
                      <button
                        key={rt.hex}
                        type="button"
                        onClick={() => handleSelectRoomTheme(rt.hex)}
                        className={`px-2 py-1.5 rounded-lg text-[10px] font-bold flex items-center gap-1.5 border cursor-pointer transition-all ${
                          active
                            ? 'border-sky-500 ring-1 ring-sky-500 bg-sky-50/40 dark:bg-sky-900/30'
                            : 'border-slate-200 dark:border-white/10 hover:border-slate-400'
                        }`}
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-slate-400/50 shrink-0"
                          style={{ backgroundColor: rt.hex }}
                        />
                        <span className="truncate">{rt.name}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400">
                    Custom Room Wheel:
                  </span>
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-white/20 text-[10px] font-mono font-bold cursor-pointer hover:bg-slate-50 dark:hover:bg-white/5">
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-white/40"
                      style={{ backgroundColor: roomTheme }}
                    />
                    <span>Pick Custom</span>
                    <input
                      type="color"
                      value={roomTheme}
                      onChange={(e) => handleSelectRoomTheme(e.target.value)}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* MESSAGE THREAD FEED */}
      <div
        ref={scrollContainerRef}
        onScroll={handleFeedScroll}
        className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-3"
      >
        {loadingMessages ? (
          <div className="h-full flex items-center justify-center gap-2 text-xs font-mono opacity-75">
            <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
            <span>Syncing live project thread...</span>
          </div>
        ) : messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-6 space-y-2 opacity-75">
            <MessageSquare className="w-8 h-8 opacity-40" />
            <p className="text-xs font-bold">No team chat updates posted for this project yet.</p>
            <p className="text-[11px] font-mono opacity-75">
              Start a conversation, attach site photos or CAD/PDF files, or @mention teammates below.
            </p>
          </div>
        ) : (
          <>
          {hasMoreMessages && (
            <div className="flex justify-center pb-1">
              <button
                type="button"
                onClick={handleLoadOlderMessages}
                disabled={loadingOlder}
                className={`px-3 py-1 rounded-full text-[11px] font-mono font-bold border transition-colors cursor-pointer disabled:opacity-50 ${
                  isLightRoom
                    ? 'bg-white/80 text-slate-700 border-slate-300 hover:bg-white'
                    : 'bg-slate-900/70 text-sky-300 border-sky-400/30 hover:bg-slate-900'
                }`}
              >
                {loadingOlder ? 'Loading older...' : 'Load older'}
              </button>
            </div>
          )}
          {messages.map((msg) => {
            const msgColor = msg.bubble_color || '#10b981';
            const isDirective = msg.message_type === 'ceo_directive';
            const isTaskCard = msg.message_type === 'task_assigned';
            const isSelf =
              (user?.id && msg.sender_id === user.id) ||
              (user?.email && msg.sender_email?.toLowerCase() === user.email.toLowerCase());
            const msgAttachments = Array.isArray(msg.attachments) ? msg.attachments : [];
            const imageAtts = msgAttachments.filter((a) => a.isImage);
            const fileAtts = msgAttachments.filter((a) => !a.isImage);

            return (
              <div
                key={msg.id}
                className={`rounded-2xl p-3.5 backdrop-blur-md transition-all shadow-sm border ${
                  isSelf ? 'ml-4 sm:ml-10' : 'mr-4 sm:mr-10'
                }`}
                style={{
                  backgroundColor: `${msgColor}22`,
                  borderColor: `${msgColor}55`,
                  borderLeftWidth: '4px',
                  borderLeftColor: msgColor,
                }}
              >
                {/* Sender Row */}
                <div className="flex items-center justify-between gap-2 flex-wrap mb-1.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className="px-2 py-0.5 rounded-full text-[10px] font-extrabold text-white shadow-2xs"
                      style={{ backgroundColor: msgColor }}
                    >
                      {msg.sender_name}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[9px] font-mono font-bold uppercase border ${
                        isLightRoom
                          ? 'bg-white/75 text-slate-700 border-slate-300'
                          : 'bg-black/30 text-slate-200 border-white/15'
                      }`}
                    >
                      {msg.sender_department || 'Studio'}
                    </span>

                    {isDirective && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-mono font-black uppercase bg-gradient-to-r from-amber-500 to-emerald-600 text-white shadow-xs">
                        <Crown className="w-2.5 h-2.5" />
                        CEO Directive
                      </span>
                    )}

                    {isTaskCard && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-mono font-black uppercase bg-sky-500 text-white shadow-xs">
                        <Zap className="w-2.5 h-2.5" />
                        Task Assigned
                      </span>
                    )}
                  </div>

                  <span
                    className={`text-[10px] font-mono ${
                      isLightRoom ? 'text-slate-600' : 'text-slate-300/75'
                    }`}
                  >
                    {formatISTTime(msg.created_at, false)}
                  </span>
                </div>

                {/* Body or Interactive Task Assigned Card */}
                {isTaskCard ? (
                  <div
                    className={`rounded-xl p-3 mt-1 border space-y-2 ${
                      isLightRoom
                        ? 'bg-white/85 border-slate-200 text-slate-900'
                        : 'bg-slate-950/60 border-white/15 text-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-extrabold">
                        <ClipboardList className="w-4 h-4 text-sky-400 shrink-0" />
                        <span>{msg.content}</span>
                      </div>
                      {msg.task_payload?.priority && (
                        <span
                          className={`px-2 py-0.5 rounded text-[9px] font-mono font-bold uppercase shrink-0 ${
                            msg.task_payload.priority === 'Critical'
                              ? 'bg-rose-600 text-white'
                              : msg.task_payload.priority === 'Urgent'
                              ? 'bg-amber-500 text-white'
                              : msg.task_payload.priority === 'High'
                              ? 'bg-sky-500 text-white'
                              : 'bg-emerald-600 text-white'
                          }`}
                        >
                          {msg.task_payload.priority}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-3 flex-wrap text-[10px] font-mono opacity-85">
                      {msg.task_payload?.assigneeName && (
                        <span className="inline-flex items-center gap-1 font-bold text-emerald-400">
                          <UserCheck className="w-3 h-3" />
                          Assigned to: {msg.task_payload.assigneeName}
                          {msg.task_payload.assigneeDepartment
                            ? ` (${msg.task_payload.assigneeDepartment})`
                            : ''}
                        </span>
                      )}
                      {msg.task_payload?.dueDate && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-sky-400" />
                          Due: {msg.task_payload.dueDate}
                        </span>
                      )}
                    </div>
                  </div>
                ) : (
                  msg.content && (
                    <p className="text-xs leading-relaxed whitespace-pre-wrap">
                      {renderMessageContentWithMentions(msg.content)}
                    </p>
                  )
                )}

                {/* ATTACHED PHOTOS GALLERY */}
                {imageAtts.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
                    {imageAtts.map((img) => (
                      <button
                        key={img.id}
                        type="button"
                        onClick={() => setLightboxImage({ url: img.url, name: img.name })}
                        className="group/img relative rounded-xl overflow-hidden border border-white/25 bg-black/20 aspect-video cursor-pointer focus:outline-none"
                        title={`Click to enlarge ${img.name}`}
                      >
                        <img
                          src={img.url}
                          alt={img.name}
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover transition-transform duration-200 group-hover/img:scale-105"
                        />
                        <span className="absolute inset-x-0 bottom-0 px-2 py-1 text-[9px] font-mono truncate bg-black/65 text-white opacity-0 group-hover/img:opacity-100 transition-opacity">
                          {img.name}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {/* ATTACHED DOCUMENTS / CAD / PDF FILES */}
                {fileAtts.length > 0 && (
                  <div className="flex flex-wrap gap-2 mt-2">
                    {fileAtts.map((file) => (
                      <a
                        key={file.id}
                        href={file.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        download={file.name}
                        className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold transition-all ${
                          isLightRoom
                            ? 'bg-white/90 hover:bg-white border-slate-300 text-slate-900'
                            : 'bg-slate-950/60 hover:bg-slate-950/90 border-white/20 text-white'
                        }`}
                      >
                        <FileText className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                        <div className="min-w-0 max-w-[180px]">
                          <div className="truncate text-[11px] font-bold">{file.name}</div>
                          <div className="text-[9px] font-mono opacity-70">
                            {formatFileSize(file.size)}
                          </div>
                        </div>
                        <Download className="w-3 h-3 opacity-75 shrink-0" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          </>
        )}
        <div ref={scrollBottomRef} />
      </div>

      {/* COMPOSER & CEO COMMAND CONTROLS */}
      <form
        onSubmit={handleSend}
        className={`p-3 border-t shrink-0 space-y-2.5 backdrop-blur-md relative ${
          isLightRoom
            ? 'bg-white/85 border-slate-300/70 text-slate-900'
            : 'bg-slate-950/65 border-white/10 text-white'
        }`}
      >
        {/* Hidden File Inputs */}
        <input
          ref={photoInputRef}
          type="file"
          multiple
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            void handleUploadSelectedFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.dwg,.dxf,.zip,.rar,.txt,image/*"
          className="hidden"
          onChange={(e) => {
            void handleUploadSelectedFiles(e.target.files);
            e.target.value = '';
          }}
        />

        {/* CEO Mode Toggle */}
        {isCeoCommandEnabled && (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="inline-flex p-0.5 rounded-xl bg-black/15 dark:bg-white/10 border border-white/10 gap-1">
                <button
                  type="button"
                  onClick={() => setComposerMode('directive')}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 transition-all cursor-pointer ${
                    composerMode === 'directive'
                      ? 'bg-gradient-to-r from-amber-500 to-emerald-600 text-white shadow-xs'
                      : isLightRoom
                      ? 'text-slate-600 hover:text-slate-900'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Crown className="w-3 h-3" />
                  <span>💬 Send Note / Directive</span>
                </button>
                <button
                  type="button"
                  onClick={() => setComposerMode('task')}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 transition-all cursor-pointer ${
                    composerMode === 'task'
                      ? 'bg-sky-500 text-white shadow-xs'
                      : isLightRoom
                      ? 'text-slate-600 hover:text-slate-900'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Zap className="w-3 h-3" />
                  <span>⚡ Assign Task to Employee</span>
                </button>
              </div>
              <span className="text-[10px] font-mono opacity-65">
                {composerMode === 'task'
                  ? 'Creates task in daily_tasks + emails assignee'
                  : 'Broadcasts highlighted CEO Directive'}
              </span>
            </div>

            {composerMode === 'task' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-2.5 rounded-xl bg-sky-500/10 border border-sky-400/30">
                <div>
                  <label className="text-[9px] font-mono uppercase font-bold opacity-80 block mb-0.5">
                    Assignee
                  </label>
                  <select
                    value={effectiveAssigneeId}
                    onChange={(e) => setSelectedAssigneeId(e.target.value)}
                    className={`w-full rounded-lg px-2 py-1.5 text-[11px] font-bold border focus:outline-none ${
                      isLightRoom
                        ? 'bg-white border-slate-300 text-slate-900'
                        : 'bg-slate-900 border-sky-400/35 text-white'
                    }`}
                  >
                    {orderedAssignees.priorityList.length > 0 && (
                      <optgroup label="Assigned to Project">
                        {orderedAssignees.priorityList.map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            {emp.full_name} ({formatDepartmentLabel(emp.department)})
                          </option>
                        ))}
                      </optgroup>
                    )}
                    <optgroup label="All Studio Staff">
                      {orderedAssignees.otherList.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.full_name} ({formatDepartmentLabel(emp.department)})
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>

                <div>
                  <label className="text-[9px] font-mono uppercase font-bold opacity-80 block mb-0.5">
                    Due Date
                  </label>
                  <input
                    type="date"
                    value={taskDueDate}
                    onChange={(e) => setTaskDueDate(e.target.value)}
                    className={`w-full rounded-lg px-2 py-1 text-[11px] font-mono font-bold border focus:outline-none ${
                      isLightRoom
                        ? 'bg-white border-slate-300 text-slate-900'
                        : 'bg-slate-900 border-sky-400/35 text-white'
                    }`}
                  />
                </div>

                <div>
                  <label className="text-[9px] font-mono uppercase font-bold opacity-80 block mb-0.5">
                    Priority
                  </label>
                  <select
                    value={taskPriority}
                    onChange={(e) =>
                      setTaskPriority(
                        e.target.value as 'Critical' | 'Urgent' | 'High' | 'Normal'
                      )
                    }
                    className={`w-full rounded-lg px-2 py-1.5 text-[11px] font-bold border focus:outline-none ${
                      isLightRoom
                        ? 'bg-white border-slate-300 text-slate-900'
                        : 'bg-slate-900 border-sky-400/35 text-white'
                    }`}
                  >
                    <option value="Critical">Critical</option>
                    <option value="Urgent">Urgent</option>
                    <option value="High">High</option>
                    <option value="Normal">Normal</option>
                  </select>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Queued Photo & File Preview Strip */}
        {(pendingAttachments.length > 0 || uploadingCount > 0) && (
          <div className="flex flex-wrap items-center gap-2 p-2 rounded-xl border border-dashed border-sky-400/40 bg-sky-500/5">
            {pendingAttachments.map((att) => (
              <div
                key={att.id}
                className={`relative flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[10px] font-semibold ${
                  isLightRoom
                    ? 'bg-white border-slate-300 text-slate-800'
                    : 'bg-slate-900 border-white/20 text-white'
                }`}
              >
                {att.isImage ? (
                  <img
                    src={att.url}
                    alt={att.name}
                    className="w-7 h-7 rounded object-cover border border-white/20"
                  />
                ) : (
                  <FileText className="w-4 h-4 text-sky-400 shrink-0" />
                )}
                <div className="max-w-[120px] truncate">
                  <div className="truncate">{att.name}</div>
                  <div className="text-[9px] font-mono opacity-65">
                    {formatFileSize(att.size)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleRemovePendingAttachment(att.id)}
                  className="p-0.5 rounded-full hover:bg-rose-500/20 text-rose-500 cursor-pointer"
                  title="Remove attachment"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}

            {uploadingCount > 0 && (
              <span className="inline-flex items-center gap-1.5 px-2 py-1 text-[10px] font-mono text-sky-400">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Uploading {uploadingCount} file{uploadingCount > 1 ? 's' : ''}...
              </span>
            )}
          </div>
        )}

        {/* @Mention Popover + Input */}
        <div className="relative">
          <MentionSuggestionPopover
            query={mentionToken ? mentionToken.query : null}
            profiles={profiles}
            onSelect={(profile) => {
              if (!mentionToken) return;
              const { nextValue, nextCursor } = insertMentionIntoText(
                composerText,
                mentionToken,
                profile
              );
              setComposerText(nextValue);
              setMentionToken(null);
              window.setTimeout(() => {
                inputRef.current?.focus();
                inputRef.current?.setSelectionRange(nextCursor, nextCursor);
              }, 0);
            }}
          />

          <div className="flex items-end gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => photoInputRef.current?.click()}
              disabled={uploadingCount > 0}
              title="Add Photos (or paste screenshot)"
              className={`p-2.5 rounded-xl border transition-colors cursor-pointer shrink-0 disabled:opacity-45 ${
                isLightRoom
                  ? 'bg-white hover:bg-slate-100 border-slate-300 text-slate-700'
                  : 'bg-white/10 hover:bg-white/15 border-white/15 text-sky-300'
              }`}
            >
              <Camera className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadingCount > 0}
              title="Attach Files (PDF, DWG, Excel, Docs)"
              className={`p-2.5 rounded-xl border transition-colors cursor-pointer shrink-0 disabled:opacity-45 ${
                isLightRoom
                  ? 'bg-white hover:bg-slate-100 border-slate-300 text-slate-700'
                  : 'bg-white/10 hover:bg-white/15 border-white/15 text-emerald-300'
              }`}
            >
              <Paperclip className="w-4 h-4" />
            </button>

            <textarea
              ref={inputRef}
              rows={2}
              value={composerText}
              onPaste={handleComposerPaste}
              onChange={(e) => {
                const val = e.target.value;
                setComposerText(val);
                setMentionToken(getActiveMentionToken(val, e.target.selectionStart));
              }}
              onClick={(e) =>
                setMentionToken(
                  getActiveMentionToken(e.currentTarget.value, e.currentTarget.selectionStart)
                )
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              placeholder={
                isCeoCommandEnabled && composerMode === 'task'
                  ? 'Describe actionable task for selected assignee...'
                  : 'Message team, paste screenshot, attach photos/files, or type @Name...'
              }
              className={`flex-1 rounded-xl px-3 py-2 text-xs resize-none border focus:outline-none focus:ring-1 ${
                isLightRoom
                  ? 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 focus:ring-sky-500'
                  : 'bg-black/35 border-white/15 text-white placeholder:text-slate-400 focus:ring-sky-400'
              }`}
            />

            <button
              type="submit"
              disabled={
                sending ||
                uploadingCount > 0 ||
                (!composerText.trim() && pendingAttachments.length === 0)
              }
              className="px-4 py-2.5 rounded-xl text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-45 shrink-0 shadow-md transition-transform active:scale-95"
              style={{
                background:
                  isCeoCommandEnabled && composerMode === 'task'
                    ? 'linear-gradient(135deg, #0ea5e9, #2563eb)'
                    : `linear-gradient(135deg, ${bubbleColor}, #0f172a)`,
              }}
            >
              {sending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : isCeoCommandEnabled && composerMode === 'task' ? (
                <Zap className="w-3.5 h-3.5" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              <span>
                {isCeoCommandEnabled && composerMode === 'task' ? 'Assign' : 'Send'}
              </span>
            </button>
          </div>
        </div>
      </form>

      {/* IMAGE LIGHTBOX MODAL */}
      {lightboxImage && (
        <div
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-[200] bg-black/85 backdrop-blur-md flex flex-col items-center justify-center p-4 animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-4xl max-h-[88vh] flex flex-col items-center gap-3"
          >
            <div className="w-full flex items-center justify-between gap-4 text-white text-xs">
              <span className="font-mono font-bold truncate">{lightboxImage.name}</span>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={lightboxImage.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  download={lightboxImage.name}
                  className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 font-bold flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open / Download</span>
                </a>
                <button
                  type="button"
                  onClick={() => setLightboxImage(null)}
                  className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <img
              src={lightboxImage.url}
              alt={lightboxImage.name}
              className="max-w-full max-h-[78vh] rounded-2xl border border-white/20 shadow-2xl object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
