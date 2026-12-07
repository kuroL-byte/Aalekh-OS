'use client';

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabaseClient';
import { FEATURE_FLAGS } from '@/lib/featureFlags';
import { toast } from 'sonner';
import {
  ArrowUpRight,
  Bell,
  Camera,
  Check,
  CheckCheck,
  Clock,
  Flame,
  Loader2,
  Sparkles,
  X,
} from 'lucide-react';
import {
  CeoNotificationRecord,
  formatRelativeTime,
  getPriorityVisuals,
  normalizeCeoPriority,
} from '@/lib/ceoNotifications';
import PhotoLightboxModal from '@/components/PhotoLightboxModal';
import { sendWebNotification } from '@/lib/webNotifications';

interface CeoNotificationDrawerProps {
  onSelectProjectId?: (projectId: string) => void;
  theme?: 'light' | 'dark';
}

export default function CeoNotificationDrawer({
  onSelectProjectId,
  theme = 'light',
}: CeoNotificationDrawerProps) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const rawInstanceId = useId();
  const channelIdRef = useRef(`ceo-notifications-drawer-${rawInstanceId.replace(/[^a-zA-Z0-9_-]/g, '')}`);

  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [notifications, setNotifications] = useState<CeoNotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [filterMode, setFilterMode] = useState<'all' | 'unread'>('unread');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Lightbox for notification media_urls
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxPhotos, setLightboxPhotos] = useState<string[]>([]);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  const [lightboxTitle, setLightboxTitle] = useState('Executive Evidence');

  const getLocalReadCeoIds = useCallback((): string[] => {
    try {
      const raw = localStorage.getItem('archemist_ceo_read_notifications');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }, []);

  const saveLocalReadCeoIds = useCallback((ids: string[]) => {
    try {
      const existing = getLocalReadCeoIds();
      const merged = Array.from(new Set([...existing, ...ids])).slice(-500);
      localStorage.setItem('archemist_ceo_read_notifications', JSON.stringify(merged));
    } catch {
      // ignore storage errors
    }
  }, [getLocalReadCeoIds]);

  const fetchNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/ceo-notifications?limit=60', { cache: 'no-store' });
      const data = await res.json();
      if (data?.success) {
        const localReadIds = getLocalReadCeoIds();
        const normalized = (data.notifications || []).map((n: CeoNotificationRecord) => ({
          ...n,
          is_read: Boolean(n.is_read) || localReadIds.includes(n.id),
        }));
        setNotifications(normalized);
        setUnreadCount(normalized.filter((n: CeoNotificationRecord) => !n.is_read).length);
      }
    } catch (err) {
      console.error('Failed fetching CEO notifications:', err);
    } finally {
      setLoading(false);
    }
  }, [getLocalReadCeoIds]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void fetchNotifications();
    }, 0);

    const channel = supabase
      .channel(channelIdRef.current)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'ceo_notifications' },
        (payload) => {
          fetchNotifications();
          if (payload.eventType === 'INSERT' && payload.new) {
            const incoming = payload.new as Partial<CeoNotificationRecord>;
            const prio = normalizeCeoPriority(incoming.priority);
            if (prio === 'Critical' || prio === 'Urgent') {
              toast.warning(`${prio.toUpperCase()}: ${incoming.title || 'Project Update'}`, {
                description: incoming.message || 'New site or studio escalation logged.',
              });
            }
            void sendWebNotification({
              title: `${prio === 'Critical' || prio === 'Urgent' ? `🚨 ${prio}: ` : '🔔 '}${incoming.title || 'CEO Project Update'}`,
              body:
                incoming.message ||
                'New site, snag, or project update posted. Click to open Internal Tool.',
              url: incoming.project_id
                ? FEATURE_FLAGS.ENABLE_SCRUM_MASTER_VIEW
                  ? `/projects/${incoming.project_id}`
                  : `/dashboard?project=${encodeURIComponent(incoming.project_id)}`
                : '/dashboard',
              tag: `ceo-update-${incoming.id || Date.now()}`,
              requireInteraction: prio === 'Critical' || prio === 'Urgent',
              dedupeKey: incoming.id ? `ceo_${incoming.id}` : undefined,
            });
          }
        }
      )
      .subscribe();

    return () => {
      window.clearTimeout(t);
      supabase.removeChannel(channel);
    };
  }, [supabase, fetchNotifications]);

  const hasUrgentUnread = useMemo(() => {
    return notifications.some((n) => {
      if (n.is_read) return false;
      const p = normalizeCeoPriority(n.priority);
      return p === 'Critical' || p === 'Urgent';
    });
  }, [notifications]);

  const visibleNotifications = useMemo(() => {
    if (filterMode === 'unread') {
      return notifications.filter((n) => !n.is_read);
    }
    return notifications;
  }, [notifications, filterMode]);

  const handleMarkRead = async (notificationId: string) => {
    setBusyId(notificationId);
    try {
      saveLocalReadCeoIds([notificationId]);
      setNotifications((prev) =>
        prev.map((n) => (n.id === notificationId ? { ...n, is_read: true } : n))
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
      await fetch('/api/ceo-notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notificationId }),
        keepalive: true,
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAllRead = async () => {
    setBusyId('ALL');
    try {
      saveLocalReadCeoIds(notifications.map((n) => n.id));
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnreadCount(0);
      await fetch('/api/ceo-notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ markAllRead: true }),
        keepalive: true,
      });
      toast.success('All CEO alerts marked as read.');
    } finally {
      setBusyId(null);
    }
  };

  const handleInspectProject = async (notification: CeoNotificationRecord) => {
    if (!notification.is_read) {
      await handleMarkRead(notification.id);
    }
    if (notification.project_id) {
      await fetch('/api/ceo-notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId: notification.project_id, markProjectRead: true }),
      }).catch(() => {});

      setIsOpen(false);
      if (onSelectProjectId) {
        onSelectProjectId(notification.project_id);
      } else {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('archemist-open-project', {
              detail: { projectId: notification.project_id },
            })
          );
        }
        router.push(`/dashboard?projectId=${notification.project_id}`);
      }
    }
  };

  const getProjectName = (n: CeoNotificationRecord) => {
    if (n.project) {
      const title = n.project.project_name || n.project.name || 'Untitled Project';
      return n.project.project_code ? `${n.project.project_code} · ${title}` : title;
    }
    const rawName = (n as CeoNotificationRecord & { project_name?: string | null }).project_name;
    return rawName || 'Studio Project';
  };

  const isDark = theme === 'dark';

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        aria-label="Open CEO Project Updates"
        className={`relative inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl border text-xs font-bold whitespace-nowrap transition-all cursor-pointer shadow-2xs ${
          hasUrgentUnread
            ? 'bg-rose-50 border-rose-400 text-rose-700 ring-2 ring-rose-500/25'
            : isDark
            ? 'bg-[#0D1F1B] border-[#1E3F37] text-[#E1D4C2] hover:border-[#72B0AB]'
            : 'bg-white border-[#A78D78]/30 text-[#053229] hover:bg-[#FAF8F5]'
        }`}
      >
        <div className="relative flex items-center justify-center">
          {hasUrgentUnread && (
            <span className="absolute -inset-1 rounded-full bg-rose-500/40 animate-ping" />
          )}
          <Bell className={`w-3.5 h-3.5 relative ${hasUrgentUnread ? 'text-rose-600' : 'text-[#72B0AB]'}`} />
        </div>

        <span>CEO Updates</span>

        {unreadCount > 0 && (
          <span
            className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono font-extrabold leading-none ${
              hasUrgentUnread ? 'bg-rose-600 text-white' : 'bg-[#053229] text-[#E1D4C2]'
            }`}
          >
            {unreadCount}
          </span>
        )}
      </button>

      {/* Slide-Over Notification Drawer */}
      {isOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[120] flex justify-end">
            <div
              onClick={() => setIsOpen(false)}
              className="fixed inset-0 bg-black/45 backdrop-blur-md transition-opacity"
            />

            <aside className="relative w-full max-w-lg glass-panel text-[#053229] dark:text-[#E1D4C2] h-full shadow-2xl border-l border-white/25 dark:border-white/15 flex flex-col z-10">
            {/* Drawer Header */}
            <div className="p-5 bg-gradient-to-r from-[#053229] via-[#074337] to-[#053229] text-[#E1D4C2] border-b border-white/15 flex items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#10b981]" />
                  <h2 className="text-base font-bold tracking-tight">CEO Project Updates</h2>
                </div>
                <p className="text-[11px] font-mono text-[#72B0AB] mt-0.5">
                  Live DSR, Snag, Architecture, Procurement &amp; Milestone alerts
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-[#E1D4C2] cursor-pointer skeuo-btn"
                aria-label="Close notification center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Filter & Mark All Bar */}
            <div className="px-5 py-3 border-b border-[#053229]/10 dark:border-white/10 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 skeuo-well p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setFilterMode('all')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    filterMode === 'all'
                      ? 'bg-[#053229] text-[#E1D4C2] dark:bg-[#10b981] dark:text-[#031410] skeuo-btn'
                      : 'text-[#355E58] dark:text-[#BCDDDC]/80 hover:text-[#053229] dark:hover:text-white'
                  }`}
                >
                  All ({notifications.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFilterMode('unread')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    filterMode === 'unread'
                      ? 'bg-[#053229] text-[#E1D4C2] dark:bg-[#10b981] dark:text-[#031410] skeuo-btn'
                      : 'text-[#355E58] dark:text-[#BCDDDC]/80 hover:text-[#053229] dark:hover:text-white'
                  }`}
                >
                  Unread ({unreadCount})
                </button>
              </div>

              <button
                type="button"
                onClick={handleMarkAllRead}
                disabled={unreadCount === 0 || busyId === 'ALL'}
                className="px-3 py-1.5 rounded-xl border border-white/60 dark:border-white/15 bg-white/75 dark:bg-white/10 hover:bg-white dark:hover:bg-white/15 disabled:opacity-40 text-xs font-bold text-[#053229] dark:text-[#E1D4C2] flex items-center gap-1.5 cursor-pointer skeuo-btn"
              >
                <CheckCheck className="w-3.5 h-3.5 text-[#10b981]" />
                <span>Mark All Read</span>
              </button>
            </div>

            {/* Notification Stream */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {loading && notifications.length === 0 ? (
                <div className="py-16 flex items-center justify-center gap-2 text-xs font-mono text-[#355E58]">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Syncing realtime telemetry...</span>
                </div>
              ) : visibleNotifications.length === 0 ? (
                <div className="py-16 text-center space-y-2 border border-dashed border-[#A78D78]/35 rounded-2xl bg-white">
                  <Bell className="w-7 h-7 text-[#72B0AB] mx-auto" />
                  <p className="text-sm font-bold text-[#053229]">
                    {filterMode === 'unread' ? 'Zero unread alerts' : 'No CEO notifications logged yet'}
                  </p>
                  <p className="text-xs text-[#355E58]">
                    Submissions from Site DSR, Architecture, Procurement, or Project Notes appear here live.
                  </p>
                </div>
              ) : (
                visibleNotifications.map((n) => {
                  const vis = getPriorityVisuals(n.priority, !n.is_read);
                  const media = (n.media_urls || []).filter(Boolean);
                  const isHighOrUrgent = vis.priority === 'Critical' || vis.priority === 'Urgent';

                  return (
                    <article
                      key={n.id}
                      className={`rounded-2xl border p-4 space-y-2.5 transition-all ${
                        !n.is_read
                          ? vis.cardClass
                          : 'bg-white border-[#A78D78]/20 opacity-85 hover:opacity-100'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {!n.is_read && (
                            <span className={`w-2 h-2 rounded-full inline-block ${vis.dotClass}`} />
                          )}
                          <span
                            className={`text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded-full border inline-flex items-center gap-1 ${vis.badgeClass}`}
                          >
                            {isHighOrUrgent && <Flame className="w-3 h-3" />}
                            {vis.badgeLabel}
                          </span>
                          <span className="text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded-md bg-[#053229]/5 text-[#355E58] border border-[#A78D78]/25">
                            {n.source_module}
                          </span>
                        </div>

                        <span className="text-[10px] font-mono text-[#355E58] flex items-center gap-1 shrink-0">
                          <Clock className="w-3 h-3" />
                          {formatRelativeTime(n.created_at)}
                        </span>
                      </div>

                      <div>
                        <p className="text-[11px] font-mono font-bold text-[#355E58]">
                          {getProjectName(n)}
                        </p>
                        <h3 className="text-sm font-bold text-[#053229] mt-0.5">{n.title}</h3>
                        <p className="text-xs text-[#355E58] mt-1 leading-relaxed">{n.message}</p>
                      </div>

                      {media.length > 0 && (
                        <div className="space-y-1.5 pt-1">
                          <div className="text-[10px] font-mono font-bold text-[#053229] flex items-center gap-1">
                            <Camera className="w-3 h-3 text-[#72B0AB]" />
                            <span>
                              {media.length} Attached Photo{media.length === 1 ? '' : 's'}
                            </span>
                          </div>
                          <div className="grid grid-cols-4 gap-2">
                            {media.slice(0, 4).map((url, idx) => {
                              const extra = media.length - 4;
                              return (
                                <button
                                  key={`${n.id}-media-${idx}`}
                                  type="button"
                                  onClick={() => {
                                    setLightboxPhotos(media);
                                    setLightboxIndex(idx);
                                    setLightboxTitle(`${getProjectName(n)} — ${n.title}`);
                                    setLightboxOpen(true);
                                  }}
                                  className="relative aspect-square rounded-xl overflow-hidden border border-[#A78D78]/30 hover:ring-2 hover:ring-[#053229] cursor-pointer"
                                >
                                  <img
                                    src={url}
                                    alt={`Evidence ${idx + 1}`}
                                    loading="lazy"
                                    decoding="async"
                                    className="w-full h-full object-cover"
                                  />
                                  {idx === 3 && extra > 0 && (
                                    <div className="absolute inset-0 bg-black/65 text-white text-xs font-bold flex items-center justify-center">
                                      +{extra}
                                    </div>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <div className="pt-2 border-t border-[#A78D78]/15 flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-mono text-[#355E58] truncate">
                          By {n.sender?.full_name || 'Studio Team'}
                        </span>

                        <div className="flex items-center gap-2 shrink-0">
                          {!n.is_read && (
                            <button
                              type="button"
                              onClick={() => handleMarkRead(n.id)}
                              disabled={busyId === n.id}
                              className="px-2.5 py-1 rounded-lg bg-white border border-[#A78D78]/30 hover:bg-[#FAF8F5] text-[#053229] font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <Check className="w-3 h-3 text-emerald-600" />
                              <span>Mark Read</span>
                            </button>
                          )}
                          {n.project_id && n.source_module === 'PROJECT_CHAT' && (
                            <button
                              type="button"
                              onClick={() => {
                                if (!n.is_read) {
                                  handleMarkRead(n.id);
                                }
                                setIsOpen(false);
                                if (typeof window !== 'undefined') {
                                  window.dispatchEvent(
                                    new CustomEvent('archemist-open-project-chat', {
                                      detail: {
                                        projectId: n.project_id,
                                        projectName: getProjectName(n),
                                      },
                                    })
                                  );
                                }
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#1FA37A] hover:bg-[#178664] text-white font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <span>Reply</span>
                              <ArrowUpRight className="w-3 h-3" />
                            </button>
                          )}
                          {n.project_id && (
                            <button
                              type="button"
                              onClick={() => handleInspectProject(n)}
                              className="px-2.5 py-1 rounded-lg bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <span>Inspect</span>
                              <ArrowUpRight className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          </aside>
        </div>,
          document.body
        )}

      <PhotoLightboxModal
        photos={lightboxPhotos}
        initialIndex={lightboxIndex}
        title={lightboxTitle}
        isOpen={lightboxOpen}
        onClose={() => setLightboxOpen(false)}
      />
    </>
  );
}
