'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bell,
  X,
  CheckCircle2,
  XCircle,
  CalendarDays,
  Clock,
  Sparkles,
  ExternalLink,
  Check,
  Loader2,
  UserCheck,
  ArrowUpRight,
  AtSign,
  Mail,
} from 'lucide-react';
import { createClient } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';
import { isApprovedLeaveStatus, isRejectedLeaveStatus } from '@/lib/leaveWorkflow';
import {
  getWebNotificationPermission,
  requestWebNotificationPermission,
  subscribeWebNotificationPermissionChange,
  WebNotificationPermissionState,
} from '@/lib/webNotifications';

export interface EmployeeLeaveNotification {
  id: string;
  leave_type: string;
  start_date: string;
  end_date: string;
  days_count: number;
  reason: string;
  status: 'pending' | 'approved' | 'rejected' | string;
  created_at: string;
  reviewed_by?: string | null;
  isRead?: boolean;
  kind?: 'own_leave' | 'delegation_request' | 'calendar_invite' | 'task_mention';
  applicantName?: string;
  applicantDepartment?: string;
  delegationStatus?: 'pending' | 'accepted' | 'declined' | string;
  delegationNotes?: string;
  actionUrl?: string;
  actorName?: string;
  projectName?: string;
  senderName?: string;
  emailSent?: boolean;
}

interface EmployeeNotificationCenterProps {
  isOpen: boolean;
  onClose: () => void;
  notifications: EmployeeLeaveNotification[];
  onMarkAllAsRead: () => void;
  onNotificationClick?: (notif: EmployeeLeaveNotification) => void;
  onOpenLeavePortal: (tab?: 'apply' | 'history' | 'delegated') => void;
  onRespondDelegation?: (leaveId: string, decision: 'accepted' | 'declined') => Promise<void> | void;
}

export default function EmployeeNotificationCenter({
  isOpen,
  onClose,
  notifications,
  onMarkAllAsRead,
  onNotificationClick,
  onOpenLeavePortal,
  onRespondDelegation,
}: EmployeeNotificationCenterProps) {
  const { user } = useAuth();
  const supabase = React.useMemo(() => createClient(), []);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [localMentions, setLocalMentions] = useState<EmployeeLeaveNotification[]>([]);
  const [showReadHistory, setShowReadHistory] = useState(false);
  const [webPerm, setWebPerm] = useState<WebNotificationPermissionState>('default');
  const lastMentionFetchAtRef = useRef<number>(0);

  useEffect(() => {
    const syncPerm = () => setWebPerm(getWebNotificationPermission());
    const id = setTimeout(syncPerm, 0);
    const unsub = subscribeWebNotificationPermissionChange(syncPerm);
    return () => {
      clearTimeout(id);
      unsub();
    };
  }, [isOpen]);

  const readStorageKey = user?.id ? `archemist_read_leaves_${user.id}` : null;

  const persistLocalReadKeys = (keys: string[]) => {
    if (!readStorageKey || keys.length === 0) return;
    try {
      const stored = localStorage.getItem(readStorageKey);
      const existing: string[] = stored ? JSON.parse(stored) : [];
      const merged = Array.from(new Set([...existing, ...keys]));
      localStorage.setItem(readStorageKey, JSON.stringify(merged));
    } catch {
      // ignore storage errors
    }
  };

  // Also query public.employee_notifications via admin API for logged-in user (throttled to 45s to avoid duplicate header polling)
  useEffect(() => {
    if (!isOpen || !user?.id) return;
    const now = Date.now();
    if (lastMentionFetchAtRef.current > 0 && now - lastMentionFetchAtRef.current < 45_000) {
      return;
    }
    lastMentionFetchAtRef.current = now;
    let ignore = false;
    const loadEmployeeMentions = async () => {
      try {
        let localReadIds: string[] = [];
        try {
          const stored = localStorage.getItem(`archemist_read_leaves_${user.id}`);
          localReadIds = stored ? JSON.parse(stored) : [];
        } catch {
          localReadIds = [];
        }

        let rows: Record<string, unknown>[] = [];
        let loadedFromApi = false;
        try {
          const res = await fetch(
            `/api/notifications/mention?userId=${encodeURIComponent(user.id)}${
              user.email ? `&email=${encodeURIComponent(user.email)}` : ''
            }`,
            { cache: 'no-store' }
          );
          const json = await res.json();
          if (res.ok && json?.success && Array.isArray(json.notifications)) {
            rows = json.notifications as Record<string, unknown>[];
            loadedFromApi = true;
          }
        } catch {
          // fallback to supabase browser client
        }

        if (!loadedFromApi) {
          const filterExpr = user.email
            ? `recipient_user_id.eq.${user.id},recipient_email.ilike.${user.email}`
            : `recipient_user_id.eq.${user.id}`;
          const { data, error } = await supabase
            .from('employee_notifications')
            .select(
              'id, title, message, type, due_date, created_at, sender_name, link_url, email_sent, is_read, recipient_user_id, recipient_email'
            )
            .or(filterExpr)
            .order('created_at', { ascending: false })
            .limit(30);
          if (!error && Array.isArray(data)) {
            rows = data as Record<string, unknown>[];
          }
        }

        if (!ignore) {
          setLocalMentions(
            rows.map((row) => {
              const rowId = String(row.id || '');
              const createdAt = row.created_at ? String(row.created_at) : new Date().toISOString();
              return {
                id: rowId,
                leave_type: String(row.title || 'Task @Mention'),
                start_date: String(row.due_date || createdAt.slice(0, 10)),
                end_date: String(row.due_date || ''),
                days_count: 1,
                reason: String(row.message || ''),
                status: String(row.type || 'TASK_MENTION'),
                created_at: createdAt,
                kind: 'task_mention' as const,
                senderName: String(row.sender_name || 'Studio Colleague'),
                applicantName: String(row.sender_name || 'Studio Colleague'),
                actionUrl: String(row.link_url || '/dashboard'),
                emailSent: Boolean(row.email_sent),
                isRead:
                  Boolean(row.is_read) ||
                  localReadIds.includes(`mnt_${rowId}`) ||
                  localReadIds.includes(rowId),
              };
            })
          );
        }
      } catch {
        // non-blocking
      }
    };
    loadEmployeeMentions();
    return () => {
      ignore = true;
    };
  }, [isOpen, user?.id, user?.email, supabase]);

  // Close on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (target?.closest?.('[data-notification-bell="true"]')) return;
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen, onClose]);

  // Close on Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const mergedNotifications = React.useMemo(() => {
    const existingIds = new Set(notifications.map((n) => n.id));
    const existingSignatures = new Set(
      notifications.map(
        (n) =>
          `${n.kind || 'own'}::${(n.start_date || '').slice(0, 10)}::${(n.leave_type || '').toLowerCase()}::${(n.reason || '').toLowerCase().slice(0, 60)}`
      )
    );
    const uniqueLocal = localMentions.filter((m) => {
      if (existingIds.has(m.id)) return false;
      const sig = `${m.kind || 'own'}::${(m.start_date || '').slice(0, 10)}::${(m.leave_type || '').toLowerCase()}::${(m.reason || '').toLowerCase().slice(0, 60)}`;
      return !existingSignatures.has(sig);
    });
    return [...uniqueLocal, ...notifications];
  }, [notifications, localMentions]);

  const unreadNotifications = React.useMemo(
    () => mergedNotifications.filter((n) => !n.isRead),
    [mergedNotifications]
  );

  const visibleNotifications = showReadHistory ? mergedNotifications : unreadNotifications;
  const unreadCount = unreadNotifications.length;
  const readCount = mergedNotifications.length - unreadCount;

  if (!isOpen || typeof document === 'undefined') return null;

  const handleCardClick = async (notif: EmployeeLeaveNotification) => {
    if (notif.kind === 'task_mention' && !notif.isRead) {
      const keys = [`mnt_${notif.id}`, notif.id];
      persistLocalReadKeys(keys);
      setLocalMentions((prev) =>
        prev.map((m) => (m.id === notif.id ? { ...m, isRead: true } : m))
      );
      fetch('/api/notifications/mention', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notificationId: notif.id }),
        keepalive: true,
      }).catch(() => {});
      if (user?.id) {
        fetch('/api/notifications', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId: user.id, readKeys: keys, dismissedPopupIds: [notif.id] }),
          keepalive: true,
        }).catch(() => {});
      }
    }

    if (onNotificationClick) {
      onNotificationClick(notif);
    } else {
      onOpenLeavePortal(notif.kind === 'delegation_request' ? 'delegated' : 'history');
    }
    onClose();
  };

  return createPortal(
    <div className="fixed inset-0 z-[120] pointer-events-none">
      <div
        className="fixed inset-0 pointer-events-auto"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        onClick={(e) => e.stopPropagation()}
        className="fixed top-[4.75rem] right-3 sm:right-6 w-[calc(100vw-1.5rem)] max-w-[25rem] pointer-events-auto glass-panel border border-white/85 dark:border-sky-400/25 rounded-2xl shadow-[0_24px_60px_-12px_rgba(15,23,42,0.28)] dark:shadow-[0_28px_64px_-12px_rgba(0,0,0,0.88),0_0_32px_rgba(56,189,248,0.14)] p-4 text-slate-900 dark:text-slate-100 space-y-3 font-sans overflow-hidden"
      >
      {/* Top Ambient Accent Bar */}
      <div className="absolute top-0 inset-x-0 h-[2.5px] bg-gradient-to-r from-sky-400 via-emerald-400 to-cyan-400" />

      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-900/10 dark:border-white/10 pb-2.5">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-gradient-to-br from-sky-500/20 to-emerald-500/20 border border-sky-400/30 text-sky-700 dark:text-sky-300 shadow-xs">
            <Bell className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h4 className="font-extrabold text-xs tracking-tight text-slate-900 dark:text-white">
                Studio Notifications
              </h4>
              {unreadCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full text-[9px] font-mono font-black bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-400/30">
                  {unreadCount} new
                </span>
              )}
            </div>
            <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
              Delegation Requests &amp; Leave Decisions
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => {
                const mentionKeys = localMentions.flatMap((m) => [`mnt_${m.id}`, m.id]);
                persistLocalReadKeys(mentionKeys);
                setLocalMentions((prev) => prev.map((m) => ({ ...m, isRead: true })));
                onMarkAllAsRead();
              }}
              className="px-2 py-1 rounded-lg text-[10px] font-mono font-bold text-sky-700 dark:text-sky-300 hover:bg-sky-500/10 cursor-pointer flex items-center gap-1 transition-colors"
            >
              <Check className="w-3 h-3" /> Mark read
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Browser / OS Web Notifications Bar (Chrome, Edge, Safari, Firefox) */}
      {webPerm === 'default' && (
        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-sky-500/10 dark:bg-sky-500/15 border border-sky-400/35 text-[11px]">
          <span className="text-slate-700 dark:text-sky-100 font-medium leading-tight">
            Enable Chrome/Edge popups for Overtime &amp; @mentions
          </span>
          <button
            type="button"
            onClick={() => {
              void requestWebNotificationPermission().then((res) => setWebPerm(res));
            }}
            className="px-2.5 py-1 rounded-lg bg-[#053229] dark:bg-sky-500 text-white text-[10px] font-bold shrink-0 cursor-pointer hover:opacity-90 transition-opacity"
          >
            Enable
          </button>
        </div>
      )}
      {webPerm === 'granted' && (
        <div className="flex items-center justify-between px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-400/25 text-[10px] font-mono text-emerald-700 dark:text-emerald-300">
          <span>✓ Chrome/Edge desktop alerts active (5-min OT guard)</span>
        </div>
      )}
      {webPerm === 'denied' && (
        <div className="px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-400/25 text-[10px] text-amber-800 dark:text-amber-300 leading-snug">
          Browser alerts are blocked. Allow Notifications in Chrome/Edge site lock icon to receive desktop popups.
        </div>
      )}

      {/* Notification Items List */}
      <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
        {visibleNotifications.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-300 dark:border-white/15 rounded-xl p-4 bg-white/40 dark:bg-white/5">
            <Bell className="w-6 h-6 mx-auto mb-2 text-slate-400 dark:text-slate-500" />
            <p className="font-bold text-slate-700 dark:text-slate-200">All caught up</p>
            <p className="text-[10px] mt-0.5 font-mono">
              @Mentions, delegated leave tasks, and CEO/HR decisions will appear here.
            </p>
          </div>
        ) : (
          visibleNotifications.map((notif) => {
            if (notif.kind === 'task_mention') {
              return (
                <div
                  key={`mention-${notif.id}`}
                  onClick={() => handleCardClick(notif)}
                  className={`group p-3 rounded-xl border transition-all cursor-pointer space-y-1.5 ${
                    !notif.isRead
                      ? 'bg-violet-500/12 dark:bg-violet-500/15 border-violet-400/50 shadow-xs hover:border-violet-400'
                      : 'bg-white/55 dark:bg-white/5 border-slate-200/80 dark:border-white/10 hover:bg-white/80 dark:hover:bg-white/10'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <div className="mt-0.5 shrink-0">
                      <div className="p-1.5 rounded-xl bg-violet-500/20 text-violet-700 dark:text-violet-300 border border-violet-400/40">
                        <AtSign className="w-3.5 h-3.5" />
                      </div>
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="font-extrabold text-xs text-slate-900 dark:text-white flex items-center gap-1.5 truncate">
                          <span className="truncate">{notif.leave_type || 'Task @Mention'}</span>
                          <ArrowUpRight className="w-3 h-3 opacity-0 group-hover:opacity-100 text-violet-500 transition-opacity shrink-0" />
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <span className="px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-400/30 text-[9px] font-mono font-bold uppercase">
                            {notif.status === 'PROJECT_CHAT'
                              ? 'Project Chat'
                              : notif.status === 'LEAVE_APPLIED' || notif.status === 'LEAVE_APPROVAL'
                              ? 'Leave'
                              : notif.status === 'TASK_DELEGATION' || notif.status === 'DELEGATION_RESPONSE'
                              ? 'Delegation'
                              : notif.status === 'TASK_ASSIGNED'
                              ? 'Task'
                              : '@Mention'}
                          </span>
                          {!notif.isRead && (
                            <span className="w-2 h-2 rounded-full bg-violet-500 shrink-0 animate-pulse" />
                          )}
                        </div>
                      </div>
                      <p className="text-[11px] text-slate-700 dark:text-slate-200 mt-0.5 leading-snug">
                        {notif.reason}
                      </p>
                      <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 dark:text-slate-400 mt-1.5 gap-2">
                        <span className="truncate">{notif.senderName || 'Studio Colleague'}</span>
                        <div className="flex items-center gap-2 shrink-0">
                          {notif.emailSent && (
                            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                              <Mail className="w-2.5 h-2.5" /> Email sent
                            </span>
                          )}
                          {(notif.status === 'PROJECT_CHAT' ||
                            /project\s*chat|msg\s*sent\s*by/i.test(
                              `${notif.leave_type || ''} ${notif.reason || ''}`
                            )) && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleCardClick(notif);
                              }}
                              className="px-2 py-0.5 rounded-md bg-[#1FA37A] hover:bg-[#178664] text-white font-sans font-semibold text-[11px] inline-flex items-center gap-1 cursor-pointer transition-colors"
                            >
                              <span>Reply</span>
                              <ArrowUpRight className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            }
            if (notif.kind === 'calendar_invite') {
              return (
                <div
                  key={`cal-${notif.id}`}
                  onClick={() => handleCardClick(notif)}
                  className={`group p-3 rounded-xl border transition-all cursor-pointer space-y-1.5 ${
                    !notif.isRead
                      ? 'bg-sky-500/10 dark:bg-sky-500/15 border-sky-400/50 shadow-xs hover:border-sky-400'
                      : 'bg-white/55 dark:bg-white/5 border-slate-200/80 dark:border-white/10 hover:bg-white/80 dark:hover:bg-white/10'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <div className="mt-0.5 shrink-0">
                      <div className="p-1.5 rounded-xl bg-sky-500/20 text-sky-700 dark:text-sky-300 border border-sky-400/40">
                        <CalendarDays className="w-3.5 h-3.5" />
                      </div>
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-extrabold text-xs text-slate-900 dark:text-white flex items-center gap-1 truncate">
                          {notif.leave_type || 'Calendar & Meeting Invite'}
                          <ArrowUpRight className="w-3 h-3 opacity-0 group-hover:opacity-100 text-sky-500 transition-opacity shrink-0" />
                        </span>
                        {!notif.isRead && (
                          <span className="w-2 h-2 rounded-full bg-sky-500 shrink-0 animate-pulse" />
                        )}
                      </div>
                      <p className="text-[11px] text-slate-700 dark:text-slate-200 mt-0.5 leading-snug">
                        {notif.reason}
                      </p>
                      <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 dark:text-slate-400 mt-1">
                        <span>{notif.start_date}</span>
                        {notif.projectName && (
                          <span className="truncate max-w-[140px] text-sky-700 dark:text-sky-300">
                            {notif.projectName}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            }

            if (notif.kind === 'delegation_request') {
              const delStatus = notif.delegationStatus || 'pending';
              const isDelPending = delStatus === 'pending';
              const isDelAccepted = delStatus === 'accepted';
              const isBusy = processingId === notif.id;

              return (
                <div
                  key={`del-${notif.id}`}
                  onClick={() => handleCardClick(notif)}
                  className={`group p-3 rounded-xl border transition-all cursor-pointer space-y-2 ${
                    isDelPending
                      ? 'bg-sky-500/10 dark:bg-sky-500/15 border-sky-400/50 shadow-xs hover:border-sky-400'
                      : 'bg-white/55 dark:bg-white/5 border-slate-200/80 dark:border-white/10 hover:bg-white/80 dark:hover:bg-white/10'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <div className="mt-0.5 shrink-0">
                      <div
                        className={`p-1.5 rounded-xl border ${
                          isDelPending
                            ? 'bg-sky-500/20 text-sky-700 dark:text-sky-300 border-sky-400/40'
                            : isDelAccepted
                            ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-400/35'
                            : 'bg-rose-500/20 text-rose-700 dark:text-rose-300 border-rose-400/35'
                        }`}
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                      </div>
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-extrabold text-xs text-slate-900 dark:text-white flex items-center gap-1">
                          {isDelPending
                            ? 'Leave Task Delegation'
                            : isDelAccepted
                            ? 'Delegation Approved'
                            : 'Delegation Declined'}
                          <ArrowUpRight className="w-3 h-3 opacity-0 group-hover:opacity-100 text-sky-500 transition-opacity" />
                        </span>
                        {isDelPending && (
                          <span className="w-2 h-2 rounded-full bg-sky-500 shrink-0 animate-pulse" />
                        )}
                      </div>

                      <p className="text-[11px] text-slate-700 dark:text-slate-200 mt-0.5 leading-snug">
                        <strong className="text-slate-950 dark:text-white">
                          {notif.applicantName || 'A colleague'}
                        </strong>{' '}
                        delegated tasks to you for their{' '}
                        <span className="font-semibold text-sky-700 dark:text-sky-300">
                          {notif.leave_type}
                        </span>
                        .
                      </p>

                      <div className="flex items-center gap-1 text-[10px] font-mono text-slate-500 dark:text-slate-400 mt-1">
                        <CalendarDays className="w-3 h-3 text-sky-500 dark:text-sky-400" />
                        <span>
                          {notif.start_date} &rarr; {notif.end_date} ({notif.days_count}d)
                        </span>
                      </div>

                      {notif.delegationNotes && (
                        <p className="text-[11px] text-slate-700 dark:text-slate-300 mt-1.5 p-2 rounded-lg bg-slate-900/5 dark:bg-black/25 border border-slate-900/10 dark:border-white/10 line-clamp-2">
                          {notif.delegationNotes}
                        </p>
                      )}
                    </div>
                  </div>

                  {isDelPending && onRespondDelegation && (
                    <div
                      className="flex items-center justify-end gap-2 pt-1.5 border-t border-slate-900/10 dark:border-white/10"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          setProcessingId(notif.id);
                          try {
                            await onRespondDelegation(notif.id, 'declined');
                          } finally {
                            setProcessingId(null);
                          }
                        }}
                        className="px-2.5 py-1 rounded-lg border border-rose-400/40 bg-rose-500/10 hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-50"
                      >
                        Decline
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          setProcessingId(notif.id);
                          try {
                            await onRespondDelegation(notif.id, 'accepted');
                          } finally {
                            setProcessingId(null);
                          }
                        }}
                        className="px-3 py-1 rounded-lg bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer disabled:opacity-50"
                      >
                        {isBusy ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Check className="w-3 h-3" />
                        )}
                        <span>Approve Delegation</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            }

            const isApproved = isApprovedLeaveStatus(notif.status);
            const isRejected = isRejectedLeaveStatus(notif.status);

            return (
              <div
                key={notif.id}
                onClick={() => handleCardClick(notif)}
                className={`group p-3 rounded-xl border transition-all cursor-pointer ${
                  !notif.isRead
                    ? 'bg-emerald-500/10 dark:bg-emerald-500/12 border-emerald-400/45 shadow-xs hover:border-emerald-400'
                    : 'bg-white/55 dark:bg-white/5 border-slate-200/80 dark:border-white/10 hover:bg-white/80 dark:hover:bg-white/10'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <div className="mt-0.5 shrink-0">
                    {isApproved ? (
                      <div className="p-1.5 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-400/35">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      </div>
                    ) : isRejected ? (
                      <div className="p-1.5 rounded-xl bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-400/35">
                        <XCircle className="w-3.5 h-3.5" />
                      </div>
                    ) : (
                      <div className="p-1.5 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-400/35">
                        <Clock className="w-3.5 h-3.5" />
                      </div>
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-1">
                        {isApproved
                          ? 'Leave Approved (CEO / HR)'
                          : isRejected
                          ? 'Leave Denied (CEO / HR)'
                          : 'Leave Application Submitted'}
                        <ArrowUpRight className="w-3 h-3 opacity-0 group-hover:opacity-100 text-sky-500 transition-opacity" />
                      </span>
                      {!notif.isRead && (
                        <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0 animate-pulse" />
                      )}
                    </div>

                    <p className="text-[11px] text-slate-700 dark:text-slate-300 mt-0.5 font-medium truncate">
                      {notif.leave_type} &bull; {notif.days_count} {notif.days_count === 1 ? 'Day' : 'Days'}
                    </p>

                    <div className="flex items-center gap-1 text-[10px] font-mono text-slate-500 dark:text-slate-400 mt-1">
                      <CalendarDays className="w-3 h-3 text-sky-500 dark:text-sky-400" />
                      <span>
                        {notif.start_date} &rarr; {notif.end_date}
                      </span>
                    </div>

                    <div className="mt-1.5 flex items-center justify-between text-[10px]">
                      <span
                        className={`inline-flex items-center gap-1 font-mono font-bold ${
                          isApproved
                            ? 'text-emerald-700 dark:text-emerald-300'
                            : isRejected
                            ? 'text-rose-700 dark:text-rose-300'
                            : 'text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>{isApproved ? 'Approved' : isRejected ? 'Denied' : notif.status}</span>
                      </span>
                      <span className="text-[9px] text-slate-400 font-mono">
                        {new Date(notif.created_at).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                        })}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Footer link to Ledger */}
      <div className="pt-2 border-t border-slate-900/10 dark:border-white/10 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {readCount > 0 && (
            <button
              type="button"
              onClick={() => setShowReadHistory((prev) => !prev)}
              className="text-[10px] font-mono font-bold text-slate-500 hover:text-sky-600 dark:text-slate-400 dark:hover:text-sky-300 cursor-pointer transition-colors"
            >
              {showReadHistory ? 'Hide read' : `History (${readCount})`}
            </button>
          )}
          {readCount === 0 && (
            <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
              Click any item to open
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => {
            onOpenLeavePortal('history');
            onClose();
          }}
          className="text-xs font-bold text-sky-700 dark:text-sky-300 hover:underline flex items-center gap-1 transition-colors cursor-pointer"
        >
          <span>Leave &amp; Delegation Hub</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </button>
      </div>
      </div>
    </div>,
    document.body
  );
}
