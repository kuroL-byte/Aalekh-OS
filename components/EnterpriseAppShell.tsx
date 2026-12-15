'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { createClient } from '@/lib/supabaseClient';
import { studioToast } from '@/lib/toast';
import Sidebar from './Sidebar';
import TopBar from './TopBar';
import CommandPalette from './CommandPalette';
import ApplyLeaveModal from './ApplyLeaveModal';
import DailyTasksModal from './DailyTasksModal';
import ThemeSettingsModal from './ThemeSettingsModal';
import SecuritySettingsModal from './SecuritySettingsModal';
import EmployeePersonalCalendar from './EmployeePersonalCalendar';
import ProjectChatBox from './ProjectChatBox';
import RohitChatbotWidget from './RohitChatbotWidget';
import GetStartedModal from './GetStartedModal';
import SectionHelpDrawer from './SectionHelpDrawer';
import CeoTokenModal from './CeoTokenModal';
import { BellRing, CalendarDays, MessageSquare, X, Loader2 } from 'lucide-react';
import { DailyTask } from '@/app/api/tasks/daily/route';
import { EmployeeLeaveNotification } from './EmployeeNotificationCenter';
import NotificationPopupTray from './NotificationPopupTray';
import { extractDelegationInfo } from '@/lib/delegationUtils';
import {
  isApprovedLeaveStatus,
  isHRVerifiedStatus,
  isRejectedLeaveStatus,
} from '@/lib/leaveWorkflow';
import {
  crossReferenceWithCeoMatrix,
  filterProjectsForUser,
  isExecutiveRole,
} from '@/lib/projectAccess';
import {
  getWebNotificationPermission,
  registerStudioServiceWorker,
  requestWebNotificationPermission,
  sendWebNotification,
  subscribeWebNotificationPermissionChange,
  WebNotificationPermissionState,
} from '@/lib/webNotifications';
import { useCalendarReminders } from '@/lib/useCalendarReminders';
import { isBoqPricingAuthorizedRole } from '@/lib/site/boqPricingSecurity';

interface EnterpriseAppShellProps {
  children: React.ReactNode;
}

export default function EnterpriseAppShell({ children }: EnterpriseAppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading } = useAuth();
  const { openSettings } = useTheme();
  const supabase = useMemo(() => createClient(), []);

  // Browser Web Notification (Chrome / Edge OS Popups) state
  const [webNotifPerm, setWebNotifPerm] = useState<WebNotificationPermissionState>('default');
  const [isWebNotifBannerDismissed, setIsWebNotifBannerDismissed] = useState<boolean>(true);

  useEffect(() => {
    void registerStudioServiceWorker();
    const syncPerm = () => {
      setWebNotifPerm(getWebNotificationPermission());
      try {
        setIsWebNotifBannerDismissed(
          localStorage.getItem('archemist_web_notif_banner_dismissed') === 'true'
        );
      } catch {
        setIsWebNotifBannerDismissed(false);
      }
    };
    const t = setTimeout(syncPerm, 0);
    const unsub = subscribeWebNotificationPermissionChange(syncPerm);
    return () => {
      clearTimeout(t);
      unsub();
    };
  }, []);

  // Command palette state
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState<boolean>(false);

  // Modals state
  const [isLeaveModalOpen, setIsLeaveModalOpen] = useState<boolean>(false);
  const [leaveModalTab, setLeaveModalTab] = useState<'apply' | 'history' | 'delegated'>('history');
  const [isDailyTasksOpen, setIsDailyTasksOpen] = useState<boolean>(false);
  const [isSecurityModalOpen, setIsSecurityModalOpen] = useState<boolean>(false);
  const [isPersonalCalendarOpen, setIsPersonalCalendarOpen] = useState<boolean>(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState<boolean>(false);
  const [isNotificationDrawerOpen, setIsNotificationDrawerOpen] = useState<boolean>(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);
  const [isSectionHelpOpen, setIsSectionHelpOpen] = useState<boolean>(false);
  const [isGetStartedReplayOpen, setIsGetStartedReplayOpen] = useState<boolean>(false);
  const [isCeoTokenModalOpen, setIsCeoTokenModalOpen] = useState<boolean>(false);
  const [ceoTokenModalTab, setCeoTokenModalTab] = useState<'my_token' | 'queue' | undefined>(
    undefined
  );
  const [ceoActiveTokenCode, setCeoActiveTokenCode] = useState<string | null>(null);
  const [ceoPendingQueueCount, setCeoPendingQueueCount] = useState<number>(0);

  const loadCeoTokenSummary = useCallback(async () => {
    if (!user?.id) return;
    try {
      const res = await fetch('/api/ceo-tokens', { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data?.success) {
        setCeoActiveTokenCode(data.activeToken?.token_code || null);
        setCeoPendingQueueCount(
          data.isCeoManager ? Number(data.pendingCount || 0) : 0
        );
      }
    } catch {
      // non-blocking
    }
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    fetch('/api/ceo-tokens', { cache: 'no-store' })
      .then((r) => r.json())
      .then((data) => {
        if (!active || !data?.success) return;
        setCeoActiveTokenCode(data.activeToken?.token_code || null);
        setCeoPendingQueueCount(data.isCeoManager ? Number(data.pendingCount || 0) : 0);
      })
      .catch(() => {});

    const onOpenTokenEvt = (evt: Event) => {
      const detail = (evt as CustomEvent<{ tab?: 'my_token' | 'queue' }>).detail;
      setCeoTokenModalTab(detail?.tab);
      setIsCeoTokenModalOpen(true);
    };
    const onTokensUpdated = () => {
      void loadCeoTokenSummary();
    };
    window.addEventListener('archemist-open-ceo-tokens', onOpenTokenEvt);
    window.addEventListener('archemist_ceo_tokens_updated', onTokensUpdated);

    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('ceoToken') === '1') {
        queueMicrotask(() => setIsCeoTokenModalOpen(true));
      }
    }

    return () => {
      active = false;
      window.removeEventListener('archemist-open-ceo-tokens', onOpenTokenEvt);
      window.removeEventListener('archemist_ceo_tokens_updated', onTokensUpdated);
    };
  }, [user?.id, loadCeoTokenSummary]);

  // Restore sidebar state cleanly after mount + support Cmd+B / Ctrl+B shortcut
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        if (localStorage.getItem('internal_tool_sidebar_collapsed') === 'true') {
          setIsSidebarCollapsed(true);
        }
      } catch {
        // ignore storage errors
      }
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setIsSidebarCollapsed((prev) => {
          const next = !prev;
          try {
            localStorage.setItem('internal_tool_sidebar_collapsed', String(next));
          } catch {
            // ignore
          }
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      active = false;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const handleToggleSidebarCollapsed = useCallback(() => {
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('internal_tool_sidebar_collapsed', String(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  // Assigned Project Chat Rooms Drawer State (Accessible to All Employees)
  const [isProjectChatOpen, setIsProjectChatOpen] = useState<boolean>(false);
  const [loadingChatProjects, setLoadingChatProjects] = useState<boolean>(false);
  const [chatProjects, setChatProjects] = useState<
    Array<{ id: string; name: string; company?: string; status?: string; team?: string }>
  >([]);
  const [selectedChatProjectId, setSelectedChatProjectId] = useState<string>('');

  const openAssignedProjectChat = useCallback(
    async (targetProjectId?: string, targetProjectName?: string) => {
      const cleanTargetId = typeof targetProjectId === 'string' ? targetProjectId.trim() : '';
      if (cleanTargetId) {
        setSelectedChatProjectId(cleanTargetId);
      }
      setIsProjectChatOpen(true);
      if (!user) return;
      setLoadingChatProjects(true);
      try {
        const [projRes, pipeRes, extRes] = await Promise.all([
          supabase
            .from('projects')
            .select(
              'id, project_name, name, company_name, client_name, status, project_owner, project_manager_id, site_lead_id'
            )
            .order('created_at', { ascending: false }),
          supabase
            .from('ceo_pipeline_projects')
            .select('id, project_name, company_name, status, project_owner, team')
            .order('created_at', { ascending: false }),
          fetch('/api/project-details', { cache: 'no-store' })
            .then((r) => r.json())
            .catch(() => ({ allDetails: {} })),
        ]);

        const extMap = extRes?.allDetails || {};
        const pipeRows = (pipeRes.data || []) as Array<Record<string, unknown>>;
        const projRows = (projRes.data || []) as Array<Record<string, unknown>>;

        const combinedRaw = crossReferenceWithCeoMatrix(projRows, pipeRows);

        const isExec = isExecutiveRole(
          user.department,
          user.role_title,
          user.designation,
          user.email,
          user.full_name
        );
        const allowed = isExec
          ? combinedRaw
          : filterProjectsForUser(combinedRaw, user, pipeRows as never[], extMap);

        const mapped = allowed.map((p) => ({
          id: p.id,
          name: p.project_name,
          company: p.company_name,
          status: p.status,
          team: p.team || undefined,
        }));

        if (cleanTargetId && !mapped.some((m) => m.id === cleanTargetId)) {
          const fromCombined = combinedRaw.find((p) => p.id === cleanTargetId);
          mapped.unshift({
            id: cleanTargetId,
            name: fromCombined?.project_name || targetProjectName || 'Project Chat',
            company: fromCombined?.company_name || '',
            status: fromCombined?.status || '',
            team: fromCombined?.team || undefined,
          });
        }

        setChatProjects(mapped);
        setSelectedChatProjectId((prev) => {
          if (cleanTargetId && mapped.some((m) => m.id === cleanTargetId)) return cleanTargetId;
          if (prev && mapped.some((m) => m.id === prev)) return prev;
          return mapped[0]?.id || cleanTargetId || '';
        });
      } catch (err) {
        console.warn('Failed to load assigned projects for chat:', err);
      } finally {
        setLoadingChatProjects(false);
      }
    },
    [user, supabase]
  );

  // Listen for direct project-chat reply triggers (notifications / drawers / query param)
  useEffect(() => {
    const onOpenChatEvent = (evt: Event) => {
      const detail = (evt as CustomEvent<{ projectId?: string; projectName?: string }>).detail;
      if (detail?.projectId) {
        void openAssignedProjectChat(detail.projectId, detail.projectName);
      } else {
        void openAssignedProjectChat();
      }
    };
    window.addEventListener('archemist-open-project-chat', onOpenChatEvent);

    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const chatParam = params.get('chat');
      if (chatParam && user?.id) {
        queueMicrotask(() => {
          void openAssignedProjectChat(chatParam);
        });
      }
    }

    return () => window.removeEventListener('archemist-open-project-chat', onOpenChatEvent);
  }, [openAssignedProjectChat, user?.id]);

  // Overtime state
  const [isOvertimeActive, setIsOvertimeActive] = useState<boolean>(false);

  // Daily Tasks state
  const [dailyTasks, setDailyTasks] = useState<DailyTask[]>([]);

  // Notifications state
  const [notifications, setNotifications] = useState<EmployeeLeaveNotification[]>([]);
  const [dismissedPopupIds, setDismissedPopupIds] = useState<string[]>([]);

  // Restore persisted popup dismissals across reloads for the signed-in user
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      if (!user?.id) {
        setDismissedPopupIds([]);
        return;
      }
      try {
        const stored = localStorage.getItem(`archemist_dismissed_popups_${user.id}`);
        const parsed = stored ? JSON.parse(stored) : [];
        setDismissedPopupIds(Array.isArray(parsed) ? parsed : []);
      } catch {
        setDismissedPopupIds([]);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  // Global Ctrl + K / Cmd + K keyboard shortcut
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Check Overtime status
  useEffect(() => {
    const checkOtStatus = () => {
      if (typeof window !== 'undefined') {
        const otData = sessionStorage.getItem('archemist_active_overtime');
        setIsOvertimeActive(!!otData);
      }
    };
    checkOtStatus();
    window.addEventListener('archemist_overtime_status_changed', checkOtStatus);
    const interval = setInterval(checkOtStatus, 30000);
    return () => {
      window.removeEventListener('archemist_overtime_status_changed', checkOtStatus);
      clearInterval(interval);
    };
  }, []);

  // Fetch Daily Tasks
  const fetchDailyTasks = useCallback(async () => {
    if (!user?.id) return;
    try {
      const todayStr = new Intl.DateTimeFormat('en-CA').format(new Date());
      const { data, error } = await supabase
        .from('daily_tasks')
        .select('id, user_id, task_date, title, priority, is_completed, created_at')
        .eq('user_id', user.id)
        .eq('task_date', todayStr)
        .order('created_at', { ascending: true });

      if (!error && data) {
        setDailyTasks(data as DailyTask[]);
      } else {
        const res = await fetch(`/api/tasks/daily?userId=${user.id}&date=${todayStr}`);
        const apiData = await res.json();
        if (apiData.success && apiData.tasks) {
          setDailyTasks(apiData.tasks);
        }
      }
    } catch (err) {
      console.warn('Failed to fetch daily tasks:', err);
    }
  }, [user, supabase]);

  // Keep header Tasks count synced when tasks are added/updated in My Schedule or Tasks modal
  useEffect(() => {
    const onTasksUpdated = () => {
      fetchDailyTasks();
    };
    window.addEventListener('archemist_tasks_updated', onTasksUpdated);
    return () => window.removeEventListener('archemist_tasks_updated', onTasksUpdated);
  }, [fetchDailyTasks]);

  // Global 60s calendar & task reminder poller
  useCalendarReminders(user?.id);

  const NOTIFICATION_POLL_INTERVAL_MS = 45_000;
  const lastNotifFetchAtRef = useRef<number>(0);
  const inFlightNotifFetchRef = useRef<Promise<void> | null>(null);

  // Fetch Notifications (Own Leave Updates + Incoming Task Delegations + Studio Calendar Invites + @Mentions)
  // Deduplicated & throttled so unread counts fetch at most once every 45s alongside the single Realtime channel.
  const fetchUserNotifications = useCallback(
    async (force = false) => {
      if (!user?.id) return;
      if (inFlightNotifFetchRef.current) {
        return inFlightNotifFetchRef.current;
      }
      const now = Date.now();
      if (!force && lastNotifFetchAtRef.current > 0 && now - lastNotifFetchAtRef.current < NOTIFICATION_POLL_INTERVAL_MS) {
        return;
      }
      lastNotifFetchAtRef.current = now;

      const task = (async () => {
        try {
      const mentionFilter = user.email
        ? `recipient_user_id.eq.${user.id},recipient_email.ilike.${user.email}`
        : `recipient_user_id.eq.${user.id}`;

      const [ownLeavesRes, delegationsRes, studioNotifsRes, empMentionsApiRes] = await Promise.all([
        supabase
          .from('leave_requests')
          .select('id, leave_type, start_date, end_date, days_count, reason, status, created_at, reviewed_by')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false }),
        fetch(`/api/hr/delegation?userId=${encodeURIComponent(user.id)}`, { cache: 'no-store' })
          .then((r) => r.json())
          .catch(() => ({ success: false, records: [] })),
        fetch(`/api/notifications?userId=${encodeURIComponent(user.id)}`, { cache: 'no-store' })
          .then((r) => r.json())
          .catch(() => ({ success: false, notifications: [] })),
        fetch(
          `/api/notifications/mention?userId=${encodeURIComponent(user.id)}${
            user.email ? `&email=${encodeURIComponent(user.email)}` : ''
          }`,
          { cache: 'no-store' }
        )
          .then((r) => r.json())
          .catch(() => ({ success: false, notifications: [] })),
      ]);

      let empMentionRows: Record<string, unknown>[] =
        empMentionsApiRes?.success && Array.isArray(empMentionsApiRes.notifications)
          ? (empMentionsApiRes.notifications as Record<string, unknown>[])
          : [];
      if (!empMentionsApiRes?.success) {
        const empMentionsDbRes = await supabase
          .from('employee_notifications')
          .select(
            'id, title, message, type, due_date, created_at, sender_name, link_url, email_sent, is_read, recipient_user_id, recipient_email'
          )
          .or(mentionFilter)
          .order('created_at', { ascending: false })
          .limit(30);
        if (!empMentionsDbRes.error && Array.isArray(empMentionsDbRes.data)) {
          empMentionRows = empMentionsDbRes.data as Record<string, unknown>[];
        }
      }

      const serverReadIds: string[] = Array.isArray(studioNotifsRes?.readIds)
        ? studioNotifsRes.readIds
        : [];
      const serverDismissedIds: string[] = Array.isArray(studioNotifsRes?.dismissedPopupIds)
        ? studioNotifsRes.dismissedPopupIds
        : [];

      let localReadIds: string[] = [];
      try {
        const stored = localStorage.getItem(`archemist_read_leaves_${user.id}`);
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) localReadIds = parsed;
        }
      } catch {
        localReadIds = [];
      }

      const readIds = Array.from(new Set([...localReadIds, ...serverReadIds]));
      if (readIds.length > localReadIds.length) {
        try {
          localStorage.setItem(`archemist_read_leaves_${user.id}`, JSON.stringify(readIds));
        } catch {
          // ignore storage errors
        }
      }

      if (serverDismissedIds.length > 0) {
        setDismissedPopupIds((prev) => {
          const merged = Array.from(new Set([...prev, ...serverDismissedIds])).slice(-400);
          try {
            localStorage.setItem(`archemist_dismissed_popups_${user.id}`, JSON.stringify(merged));
          } catch {
            // ignore storage errors
          }
          return merged;
        });
      }

      const delegationNotifs: EmployeeLeaveNotification[] = (
        delegationsRes?.success && Array.isArray(delegationsRes.records)
          ? (delegationsRes.records as Record<string, unknown>[])
          : []
      ).map((rec) => {
        const recId = String(rec.id || '');
        const delObj = (rec.delegation || {}) as Record<string, unknown>;
        const recUser = (rec.user || {}) as Record<string, unknown>;
        const delStatus = String(delObj.delegation_status || 'pending');
        const isPendingDel = delStatus === 'pending';
        const delReadKey = `del_${recId}`;
        return {
          id: recId,
          leave_type: String(rec.leave_type || ''),
          start_date: String(rec.start_date || ''),
          end_date: String(rec.end_date || ''),
          days_count: Number(rec.days_count || 0),
          reason: String(rec.clean_reason || rec.reason || ''),
          status: String(rec.status || 'pending'),
          created_at: String(rec.created_at || new Date().toISOString()),
          kind: 'delegation_request' as const,
          applicantName: String(recUser.full_name || 'Studio Colleague'),
          applicantDepartment: String(recUser.department || 'Studio'),
          delegationStatus: delStatus,
          delegationNotes: String(delObj.delegation_notes || rec.clean_reason || ''),
          isRead: isPendingDel ? false : readIds.includes(delReadKey) || readIds.includes(recId),
        };
      });

      const calendarInviteNotifs: EmployeeLeaveNotification[] = (
        studioNotifsRes?.success && Array.isArray(studioNotifsRes.notifications)
          ? (studioNotifsRes.notifications as Record<string, unknown>[])
          : []
      ).map((sn) => {
        const snId = String(sn.id || '');
        const createdAt = String(sn.created_at || new Date().toISOString());
        return {
          id: snId,
          leave_type: String(sn.title || 'Studio Schedule Invite'),
          start_date: String(sn.review_date || createdAt.slice(0, 10)),
          end_date: String(sn.review_date || createdAt.slice(0, 10)),
          days_count: 1,
          reason: String(sn.message || 'You were invited to a scheduled meeting or deadline.'),
          status: String(sn.type || 'meeting_scheduled'),
          created_at: createdAt,
          kind: 'calendar_invite' as const,
          applicantName: String(sn.actor_name || 'Studio Leadership'),
          actorName: String(sn.actor_name || 'Studio Leadership'),
          projectName: String(sn.project_name || 'Studio Calendar'),
          actionUrl: '/calendar',
          isRead: Boolean(sn.is_read) || readIds.includes(`cal_${snId}`) || readIds.includes(snId),
        };
      });

      const ownMapped: EmployeeLeaveNotification[] = (!ownLeavesRes.error && ownLeavesRes.data
        ? ownLeavesRes.data
        : []
      ).map((item) => {
        const isDecided = isApprovedLeaveStatus(item.status) || isRejectedLeaveStatus(item.status);
        const isRead = isDecided ? readIds.includes(item.id) : true;
        return {
          ...item,
          kind: 'own_leave' as const,
          isRead,
        };
      });

      const mentionNotifs: EmployeeLeaveNotification[] = empMentionRows.map((em) => {
        const emId = String(em.id || '');
        const createdAt = String(em.created_at || new Date().toISOString());
        return {
          id: emId,
          leave_type: String(em.title || 'Task @Mention'),
          start_date: String(em.due_date || createdAt.slice(0, 10)),
          end_date: String(em.due_date || ''),
          days_count: 1,
          reason: String(em.message || ''),
          status: String(em.type || 'TASK_MENTION'),
          created_at: createdAt,
          kind: 'task_mention' as const,
          senderName: String(em.sender_name || 'Studio Colleague'),
          applicantName: String(em.sender_name || 'Studio Colleague'),
          actionUrl: String(em.link_url || '/dashboard'),
          emailSent: Boolean(em.email_sent),
          isRead: Boolean(em.is_read) || readIds.includes(`mnt_${emId}`) || readIds.includes(emId),
        };
      });

      const pendingDelegations = delegationNotifs.filter((d) => d.delegationStatus === 'pending');
      const unreadMentions = mentionNotifs.filter((m) => !m.isRead);
      const readMentions = mentionNotifs.filter((m) => m.isRead);
      const mentionSignatures = new Set(
        mentionNotifs.map(
          (m) => `${(m.start_date || '').slice(0, 10)}::${(m.reason || '').toLowerCase().slice(0, 60)}`
        )
      );
      const dedupedCalInvites = calendarInviteNotifs.filter(
        (c) =>
          !mentionSignatures.has(
            `${(c.start_date || '').slice(0, 10)}::${(c.reason || '').toLowerCase().slice(0, 60)}`
          )
      );
      const unreadCalInvites = dedupedCalInvites.filter((c) => !c.isRead);
      const readCalInvites = dedupedCalInvites.filter((c) => c.isRead);
      const resolvedDelegations = delegationNotifs.filter((d) => d.delegationStatus !== 'pending');
      setNotifications([
        ...pendingDelegations,
        ...unreadMentions,
        ...unreadCalInvites,
        ...ownMapped,
        ...resolvedDelegations,
        ...readMentions,
        ...readCalInvites,
      ]);
        } catch (err) {
          console.error('Failed to load employee leave notifications:', err);
        }
      })();

      inFlightNotifFetchRef.current = task.finally(() => {
        inFlightNotifFetchRef.current = null;
      });
      return inFlightNotifFetchRef.current;
    },
    [user, supabase]
  );

  // Approve / Decline Incoming Leave Task Delegation directly from Notifications
  const handleRespondDelegation = useCallback(
    async (leaveId: string, decision: 'accepted' | 'declined') => {
      if (!user?.id) return;
      try {
        const res = await fetch('/api/hr/delegation', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ leaveId, decision, userId: user.id }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.error || 'Could not update delegation decision.');
        }

        studioToast.success(
          decision === 'accepted' ? 'Delegation Approved' : 'Delegation Declined',
          decision === 'accepted'
            ? 'You approved covering these leave tasks. Your coverage calendar is updated.'
            : 'You declined the leave task delegation request.'
        );

        await fetchUserNotifications(true);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('archemist_delegation_updated', { detail: { leaveId, decision } })
          );
        }
      } catch (err: unknown) {
        studioToast.error(
          'Delegation Action Failed',
          err instanceof Error ? err.message : 'Could not save decision.'
        );
      }
    },
    [user, fetchUserNotifications]
  );

  // Initial load and single Realtime + 45s safety sync for employee leave updates & incoming delegations
  useEffect(() => {
    if (!user?.id) return;
    const initTimer = window.setTimeout(() => {
      void fetchUserNotifications(true);
      void fetchDailyTasks();
      if (isBoqPricingAuthorizedRole(user)) {
        void fetch('/api/site/boq/passkey', { cache: 'no-store' })
          .then((res) => (res.ok ? res.json() : null))
          .then((data) => {
            if (data?.authorized) {
              void fetchUserNotifications(true);
            }
          })
          .catch(() => {});
      }
    }, 0);

    const pollInterval = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void fetchUserNotifications(false);
    }, NOTIFICATION_POLL_INTERVAL_MS);

    const channel = supabase
      .channel(`employee_leaves_shell_${user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'leave_requests',
          filter: `user_id=eq.${user.id}`,
        },
        (payload) => {
          void fetchUserNotifications();

          if (payload.eventType === 'UPDATE') {
            const newRecord = payload.new as Record<string, unknown>;
            const leaveType = String(newRecord.leave_type || 'Leave');
            const daysCount = Number(newRecord.days_count || 0);
            const recordId = String(newRecord.id || '');
            const newStatus = String(newRecord.status || '');
            if (isApprovedLeaveStatus(newStatus)) {
              studioToast.success(
                'Leave Approved by CEO!',
                `Your ${leaveType} for ${daysCount} ${
                  daysCount === 1 ? 'day' : 'days'
                } was approved by the CEO.`
              );
              void sendWebNotification({
                title: 'Leave Approved by CEO — Internal Tool',
                body: `Your ${leaveType} (${daysCount} ${
                  daysCount === 1 ? 'day' : 'days'
                }) was approved. Click to view in Internal Tool.`,
                url: '/dashboard',
                tag: `leave-approved-${recordId}`,
                dedupeKey: `leave_app_${recordId}`,
              });
            } else if (isHRVerifiedStatus(newStatus)) {
              studioToast.info(
                'Leave Verified by HR',
                `Your ${leaveType} for ${daysCount} ${
                  daysCount === 1 ? 'day' : 'days'
                } has been verified by HR and escalated to the CEO.`
              );
              void sendWebNotification({
                title: 'Leave Verified by HR — Internal Tool',
                body: `Your ${leaveType} was verified by HR and forwarded to CEO.`,
                url: '/dashboard',
                tag: `leave-hr-${recordId}`,
                dedupeKey: `leave_hr_${recordId}`,
              });
            } else if (isRejectedLeaveStatus(newStatus)) {
              studioToast.error(
                'Leave Denied',
                `Your ${leaveType} request for ${daysCount} ${
                  daysCount === 1 ? 'day' : 'days'
                } was denied.`
              );
              void sendWebNotification({
                title: 'Leave Update — Internal Tool',
                body: `Your ${leaveType} request was denied. Click to open Internal Tool.`,
                url: '/dashboard',
                tag: `leave-rej-${recordId}`,
                dedupeKey: `leave_rej_${recordId}`,
              });
            }
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'leave_requests',
        },
        (payload) => {
          const row = (payload.new || payload.old) as Record<string, unknown> | null;
          if (!row || row.user_id === user.id) return;
          const del = extractDelegationInfo(row);
          if (del.delegated_to_id === user.id) {
            const rowId = String(row.id || '');
            if (payload.eventType === 'INSERT' && rowId) {
              setDismissedPopupIds((prev) => prev.filter((id) => id !== rowId));
              void sendWebNotification({
                title: 'New Task Delegation Request — Internal Tool',
                body: `A colleague delegated tasks (${String(row.leave_type || 'Leave Cover')}) to you. Click to open Internal Tool.`,
                url: '/dashboard',
                tag: `delegation-${rowId}`,
                requireInteraction: true,
                dedupeKey: `del_req_${rowId}`,
              });
            }
            void fetchUserNotifications();
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'employee_notifications',
        },
        (payload) => {
          const rec = payload.new as Record<string, unknown> | null;
          if (!rec) return;
          const matchesUser =
            rec.recipient_user_id === user.id ||
            (user.email &&
              String(rec.recipient_email || '').toLowerCase() === user.email.toLowerCase());
          if (matchesUser) {
            const recId = String(rec.id || '');
            if (recId) {
              setDismissedPopupIds((prev) => prev.filter((id) => id !== recId));
            }
            void sendWebNotification({
              title: String(rec.title || 'New Alert in Internal Tool'),
              body: String(
                rec.message ||
                  'You were mentioned or assigned a task. Click to open Internal Tool.'
              ),
              url: String(rec.link_url || '/dashboard'),
              tag: `emp-notif-${recId || Date.now()}`,
              requireInteraction: rec.type === 'TASK_ASSIGNED',
              dedupeKey: recId ? `emp_${recId}` : undefined,
            });
            void fetchUserNotifications();
          }
        }
      )
      .subscribe();

    const handleDelegationEvent = () => {
      void fetchUserNotifications(true);
    };
    window.addEventListener('archemist_delegation_updated', handleDelegationEvent);

    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(pollInterval);
      supabase.removeChannel(channel);
      window.removeEventListener('archemist_delegation_updated', handleDelegationEvent);
    };
  }, [user, fetchUserNotifications, fetchDailyTasks, supabase]);

  const persistDismissedPopupIds = useCallback(
    (updater: string[] | ((prev: string[]) => string[])) => {
      setDismissedPopupIds((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        const unique = Array.from(new Set(next)).slice(-400);
        if (user?.id) {
          try {
            localStorage.setItem(`archemist_dismissed_popups_${user.id}`, JSON.stringify(unique));
          } catch {
            // ignore storage errors
          }
        }
        return unique;
      });
    },
    [user]
  );

  const syncReadStateToServer = useCallback(
    (payload: {
      notificationId?: string;
      markAll?: boolean;
      readKeys?: string[];
      dismissedPopupIds?: string[];
    }) => {
      if (!user?.id) return;
      fetch('/api/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: user.id, ...payload }),
        keepalive: true,
      }).catch(() => {});
    },
    [user]
  );

  const handleMarkAllAsRead = useCallback(() => {
    if (!user?.id) return;
    const newReadKeys = notifications
      .filter((n) => !(n.kind === 'delegation_request' && n.delegationStatus === 'pending'))
      .flatMap((n) => {
        if (n.kind === 'delegation_request') return [`del_${n.id}`, n.id];
        if (n.kind === 'calendar_invite') return [`cal_${n.id}`, n.id];
        if (n.kind === 'task_mention') return [`mnt_${n.id}`, n.id];
        return [n.id];
      });
    const newDismissIds = notifications
      .filter((n) => !(n.kind === 'delegation_request' && n.delegationStatus === 'pending'))
      .map((n) => n.id);

    try {
      const stored = localStorage.getItem(`archemist_read_leaves_${user.id}`);
      const existingKeys: string[] = stored ? JSON.parse(stored) : [];
      const mergedKeys = Array.from(new Set([...existingKeys, ...newReadKeys]));
      localStorage.setItem(`archemist_read_leaves_${user.id}`, JSON.stringify(mergedKeys));
    } catch {
      // fallback
    }

    persistDismissedPopupIds((prev) => [...prev, ...newDismissIds]);

    syncReadStateToServer({
      markAll: true,
      readKeys: newReadKeys,
      dismissedPopupIds: newDismissIds,
    });
    fetch('/api/notifications/mention', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: user.id, email: user.email, markAll: true }),
      keepalive: true,
    }).catch(() => {});

    setNotifications((prev) =>
      prev.map((n) =>
        n.kind === 'delegation_request' && n.delegationStatus === 'pending'
          ? n
          : { ...n, isRead: true }
      )
    );
  }, [notifications, persistDismissedPopupIds, syncReadStateToServer, user]);

  const handleOpenLeaveModal = (tab: 'apply' | 'history' | 'delegated' = 'history') => {
    setLeaveModalTab(tab);
    setIsLeaveModalOpen(true);
  };

  const handleMarkOneAsRead = useCallback(
    (notifId: string) => {
      if (!user?.id) return;
      const rawId = notifId.replace(/^(mnt_|cal_|del_)/, '');
      const keysToPersist = Array.from(new Set([notifId, rawId]));
      try {
        const stored = localStorage.getItem(`archemist_read_leaves_${user.id}`);
        const readIds: string[] = stored ? JSON.parse(stored) : [];
        const nextIds = Array.from(new Set([...readIds, ...keysToPersist]));
        localStorage.setItem(`archemist_read_leaves_${user.id}`, JSON.stringify(nextIds));
      } catch {
        // ignore storage errors
      }
      persistDismissedPopupIds((prev) => (prev.includes(rawId) ? prev : [...prev, rawId]));
      syncReadStateToServer({
        readKeys: keysToPersist,
        dismissedPopupIds: [rawId],
      });
      setNotifications((prev) =>
        prev.map((n) => (n.id === rawId || n.id === notifId ? { ...n, isRead: true } : n))
      );
    },
    [persistDismissedPopupIds, syncReadStateToServer, user]
  );

  const handleDismissPopup = useCallback(
    (id: string) => {
      persistDismissedPopupIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
      const target = notifications.find((n) => n.id === id);
      if (!target) {
        syncReadStateToServer({ dismissedPopupIds: [id] });
        return;
      }
      if (target.kind === 'delegation_request' && (target.delegationStatus || 'pending') === 'pending') {
        syncReadStateToServer({ dismissedPopupIds: [id] });
        return;
      }
      if (target.kind === 'task_mention') {
        handleMarkOneAsRead(`mnt_${target.id}`);
        fetch('/api/notifications/mention', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ notificationId: target.id }),
          keepalive: true,
        }).catch(() => {});
      } else if (target.kind === 'calendar_invite') {
        handleMarkOneAsRead(`cal_${target.id}`);
        syncReadStateToServer({ notificationId: target.id });
      } else {
        handleMarkOneAsRead(target.id);
      }
    },
    [handleMarkOneAsRead, notifications, persistDismissedPopupIds, syncReadStateToServer]
  );

  const handleDismissAllPopups = useCallback(() => {
    persistDismissedPopupIds((prev) => [...prev, ...notifications.map((n) => n.id)]);
    handleMarkAllAsRead();
  }, [handleMarkAllAsRead, notifications, persistDismissedPopupIds]);

  const handleNotificationNavigate = useCallback(
    (notif: EmployeeLeaveNotification) => {
      persistDismissedPopupIds((prev) => (prev.includes(notif.id) ? prev : [...prev, notif.id]));
      if (notif.kind === 'task_mention') {
        handleMarkOneAsRead(`mnt_${notif.id}`);
        fetch('/api/notifications/mention', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ notificationId: notif.id }),
          keepalive: true,
        }).catch(() => {});
        setNotifications((prev) =>
          prev.map((n) => (n.id === notif.id ? { ...n, isRead: true } : n))
        );

        const isChatNotification =
          notif.status === 'PROJECT_CHAT' ||
          /project\s*chat|msg\s*sent\s*by/i.test(`${notif.leave_type || ''} ${notif.reason || ''}`);
        const urlStr = notif.actionUrl || '';
        if (urlStr.includes('ceoToken=1') || /ceo\s*token/i.test(notif.leave_type || '')) {
          setIsNotificationDrawerOpen(false);
          setCeoTokenModalTab(undefined);
          setIsCeoTokenModalOpen(true);
          return;
        }
        if (urlStr.includes('boqPasskey=1') || /boq\s*(?:rate\s*)?passkey/i.test(notif.leave_type || '')) {
          setIsNotificationDrawerOpen(false);
          const isProc = (user?.department || '').toLowerCase().trim() === 'procurement';
          if (isProc && pathname === '/procurement') {
            window.dispatchEvent(new CustomEvent('archemist_open_procurement_boq'));
          } else if (!isProc && pathname === '/site') {
            window.dispatchEvent(new CustomEvent('archemist_open_site_boq'));
          }
          router.push(isProc ? '/procurement?tab=boq&boqPasskey=1' : '/site?tab=boq&boqPasskey=1');
          return;
        }
        const projectMatch =
          urlStr.match(/\/projects\/([^/?#]+)/i)?.[1] ||
          urlStr.match(/[?&]chat=([^&]+)/i)?.[1];

        if (isChatNotification && projectMatch) {
          setIsNotificationDrawerOpen(false);
          void openAssignedProjectChat(decodeURIComponent(projectMatch), notif.projectName);
          return;
        }

        router.push(notif.actionUrl || '/dashboard');
      } else if (notif.kind === 'calendar_invite') {
        handleMarkOneAsRead(`cal_${notif.id}`);
        syncReadStateToServer({ notificationId: notif.id });
        setNotifications((prev) =>
          prev.map((n) => (n.id === notif.id ? { ...n, isRead: true } : n))
        );
        router.push(notif.actionUrl || '/calendar');
      } else if (notif.kind === 'delegation_request') {
        handleMarkOneAsRead(`del_${notif.id}`);
        handleOpenLeaveModal('delegated');
      } else {
        handleMarkOneAsRead(notif.id);
        handleOpenLeaveModal('history');
      }
    },
    [
      handleMarkOneAsRead,
      openAssignedProjectChat,
      pathname,
      persistDismissedPopupIds,
      router,
      syncReadStateToServer,
      user,
    ]
  );

  // If on /login or not authenticated, render without enterprise shell
  if (pathname === '/login' || (!loading && !user)) {
    return <>{children}</>;
  }

  const unreadNotificationsCount = notifications.filter((n) => !n.isRead).length;

  return (
    <div
      style={{ '--sidebar-w': isSidebarCollapsed ? '72px' : '248px' } as React.CSSProperties}
      className="min-h-[100dvh] lg:h-[100dvh] w-full flex text-[var(--text)] antialiased relative transition-colors duration-350 ease-[cubic-bezier(0.22,1,0.36,1)]"
    >
      {/* Dedicated fixed background mesh layer (never background-attachment: fixed for iOS Safari) */}
      <div className="app-bg fixed inset-0 -z-10 pointer-events-none" aria-hidden="true" />

      {/* Left Floating Glass Navigation Rail (Desktop >= 1024px) & Slide-over Drawer (< 1024px) */}
      <Sidebar
        collapsed={isSidebarCollapsed}
        onToggleCollapse={handleToggleSidebarCollapsed}
        unreadCount={unreadNotificationsCount}
        mobileOpen={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        onOpenInbox={() => setIsNotificationDrawerOpen(true)}
        onOpenCalendar={() => setIsPersonalCalendarOpen(true)}
        onOpenCeoTokens={() => {
          setCeoTokenModalTab(undefined);
          setIsCeoTokenModalOpen(true);
        }}
      />

      {/* Right Main Column (offset only at >= 1024px via .shell-main-column) */}
      <div className="shell-main-column flex-1 flex flex-col min-w-0 min-h-[100dvh] lg:h-[100dvh] lg:overflow-hidden p-2.5 sm:p-3 gap-2.5 relative z-10">
        {/* 48px Slim Workspace TopBar */}
        <TopBar
          onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
          onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
          onOpenProjectChat={() => {
            void openAssignedProjectChat();
          }}
          onOpenDailyTasks={() => setIsDailyTasksOpen(true)}
          onOpenLeaveModal={(tab) => handleOpenLeaveModal(tab || 'history')}
          onOpenCalendar={() => setIsPersonalCalendarOpen(true)}
          onOpenCeoTokenModal={() => {
            setCeoTokenModalTab(undefined);
            setIsCeoTokenModalOpen(true);
          }}
          ceoTokenBadgeText={ceoActiveTokenCode}
          ceoPendingQueueCount={ceoPendingQueueCount}
          onOpenChangePassword={() => setIsSecurityModalOpen(true)}
          onStartTour={() => setIsGetStartedReplayOpen(true)}
          onOpenSectionHelp={() => setIsSectionHelpOpen((prev) => !prev)}
          isSectionHelpOpen={isSectionHelpOpen}
          notifications={notifications}
          unreadNotificationsCount={unreadNotificationsCount}
          isNotificationOpen={isNotificationDrawerOpen}
          setIsNotificationOpen={setIsNotificationDrawerOpen}
          onMarkAllNotificationsRead={handleMarkAllAsRead}
          onSelectNotification={handleNotificationNavigate}
          onRespondDelegation={handleRespondDelegation}
        />

        {/* Floating Pop-Up Notifications (Auto-visible on OS entry & real-time events) */}
        <NotificationPopupTray
          notifications={notifications}
          dismissedIds={dismissedPopupIds}
          onDismiss={handleDismissPopup}
          onDismissAll={handleDismissAllPopups}
          onNotificationClick={handleNotificationNavigate}
          onRespondDelegation={handleRespondDelegation}
          onOpenCenter={() => setIsNotificationDrawerOpen(true)}
        />

        {/* Chrome / Edge Browser Web Notification Opt-In Strip */}
        {webNotifPerm === 'default' && !isWebNotifBannerDismissed && (
          <div className="mx-3 mt-2 px-3.5 py-2 rounded-lg border border-[var(--border)] bg-[var(--card)] flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
            <div className="flex items-center gap-2 text-[var(--text)]">
              <BellRing className="w-4 h-4 text-[var(--accent)] shrink-0" />
              <span>
                <strong className="font-semibold">Enable Desktop Alerts:</strong> Get instant popups for Overtime checks, chat replies &amp; @mentions even when minimized.
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  void requestWebNotificationPermission();
                }}
                className="px-3 py-1 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-strong)] text-white font-semibold text-xs cursor-pointer transition-colors"
              >
                Enable Web Alerts
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsWebNotifBannerDismissed(true);
                  try {
                    localStorage.setItem('archemist_web_notif_banner_dismissed', 'true');
                  } catch {
                    // ignore storage errors
                  }
                }}
                className="p-1 rounded-md text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
                title="Dismiss"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Scrollable Workspace Content */}
        <main className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden safe-bottom">
          {children}
        </main>
      </div>

      {/* Global Command Palette */}
      <CommandPalette
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        onOpenLeaveModal={() => handleOpenLeaveModal('apply')}
        onOpenDailyTasks={() => setIsDailyTasksOpen(true)}
        onOpenThemeSettings={() => openSettings()}
        onOpenSecuritySettings={() => setIsSecurityModalOpen(true)}
        onOpenCeoTokens={() => {
          setCeoTokenModalTab(undefined);
          setIsCeoTokenModalOpen(true);
        }}
      />

      {/* CEO Meeting Token Modal (Jayesh Sir Only + HR Coordinator) */}
      <CeoTokenModal
        isOpen={isCeoTokenModalOpen}
        onClose={() => setIsCeoTokenModalOpen(false)}
        initialTab={ceoTokenModalTab}
        onUpdated={() => {
          void loadCeoTokenSummary();
          fetchUserNotifications();
        }}
      />

      {/* Employee Leave Quota & Application Modal */}
      <ApplyLeaveModal
        isOpen={isLeaveModalOpen}
        onClose={() => setIsLeaveModalOpen(false)}
        initialTab={leaveModalTab}
        onSubmitted={() => {
          fetchUserNotifications();
        }}
      />

      {/* Daily Tasks Modal */}
      <DailyTasksModal
        isOpen={isDailyTasksOpen}
        onClose={() => setIsDailyTasksOpen(false)}
        tasks={dailyTasks}
        userName={user?.full_name || 'Staff Member'}
        department={user?.department || 'studio'}
        userId={user?.id || ''}
        onTasksUpdated={fetchDailyTasks}
      />

      {/* Security & Password Modal */}
      <SecuritySettingsModal
        isOpen={isSecurityModalOpen}
        onClose={() => setIsSecurityModalOpen(false)}
      />

      {/* Employee Personal Attendance & Schedule Calendar Modal (Full Screen) */}
      {isPersonalCalendarOpen && (
        <div className="fixed inset-0 z-[115] bg-slate-950/75 backdrop-blur-md flex items-center justify-center animate-in fade-in duration-150">
          <div className="glass-panel w-full h-full max-w-none max-h-none rounded-none flex flex-col shadow-2xl overflow-hidden">
            <div className="px-6 py-3.5 bg-slate-900 text-white flex items-center justify-between shrink-0 border-b border-slate-800">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-sky-500/20 border border-sky-400/35 text-sky-300 flex items-center justify-center">
                  <CalendarDays className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-white">My Attendance, Schedule &amp; Coverage</h3>
                  <p className="text-xs text-slate-300 font-mono">Full-screen personal calendar, shift telemetry &amp; scheduled meetings</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsPersonalCalendarOpen(false);
                    router.push('/calendar?mode=personal');
                  }}
                  className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-sky-300 border border-slate-700 cursor-pointer"
                >
                  Open Studio Calendar
                </button>
                <button
                  type="button"
                  onClick={() => setIsPersonalCalendarOpen(false)}
                  className="p-1.5 rounded-xl hover:bg-slate-800 text-white transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-4 sm:p-5">
              <EmployeePersonalCalendar
                onOpenDailyTasks={() => {
                  setIsPersonalCalendarOpen(false);
                  router.push('/tasks');
                }}
                onOpenLeaveModal={() => {
                  setIsPersonalCalendarOpen(false);
                  setIsLeaveModalOpen(true);
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Theme Settings Modal */}
      <ThemeSettingsModal />

      {/* Assigned Project Chat Rooms Drawer (Available across All Employee Portals) */}
      {isProjectChatOpen && (
        <div
          onClick={() => setIsProjectChatOpen(false)}
          className="fixed inset-0 z-[120] bg-black/55 backdrop-blur-xs flex justify-end animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl bg-white dark:bg-[#0c1815] h-[100dvh] max-h-[100dvh] pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl flex flex-col border-l border-white/20 px-4 sm:p-5 space-y-3 animate-in slide-in-from-right duration-200"
          >
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-[var(--row-divider)] shrink-0">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <MessageSquare className="w-4 h-4 text-[var(--accent)] shrink-0" />
                <span className="text-xs font-mono font-bold uppercase tracking-wider text-[var(--ink)] shrink-0">
                  My Project Chat:
                </span>
                {chatProjects.length > 0 && (
                  <select
                    value={selectedChatProjectId}
                    onChange={(e) => setSelectedChatProjectId(e.target.value)}
                    className="flex-1 min-w-0 rounded-xl px-3 py-1.5 text-xs font-bold bg-[var(--surface)] border border-[var(--border)] text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
                  >
                    {chatProjects.map((proj) => (
                      <option key={proj.id} value={proj.id}>
                        {proj.name}
                        {proj.company ? ` (${proj.company})` : ''}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <button
                type="button"
                onClick={() => setIsProjectChatOpen(false)}
                className="p-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-slate-500 cursor-pointer shrink-0"
                title="Close Chat Room"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {loadingChatProjects ? (
              <div className="flex-1 flex items-center justify-center gap-2 text-xs font-mono text-[#355E58] dark:text-[#BCDDDC]">
                <Loader2 className="w-4 h-4 animate-spin text-[#38bdf8]" />
                <span>Loading your assigned projects...</span>
              </div>
            ) : chatProjects.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center px-6 space-y-2 text-xs text-slate-500 dark:text-slate-300 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl">
                <MessageSquare className="w-8 h-8 opacity-40" />
                <p className="font-bold text-slate-700 dark:text-white">
                  No assigned project chat rooms yet
                </p>
                <p className="text-[11px] font-mono max-w-sm">
                  Whichever project you are added to by CEO / HR / Project Lead will appear here automatically so you can chat with your teammates.
                </p>
              </div>
            ) : (() => {
              const activeProj =
                chatProjects.find((p) => p.id === selectedChatProjectId) || chatProjects[0];
              if (!activeProj) return null;
              return (
                <div className="flex-1 min-h-0">
                  <ProjectChatBox
                    projectId={activeProj.id}
                    projectName={activeProj.name}
                    assignedMemberNames={(activeProj.team || '')
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean)}
                    heightClass="h-full"
                  />
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* Role-Aware First-Time Onboarding & Contextual Help Drawer (Authenticated Users Only) */}
      {user && (
        <>
          <GetStartedModal
            forceOpen={isGetStartedReplayOpen}
            onCloseForceOpen={() => setIsGetStartedReplayOpen(false)}
          />
          <SectionHelpDrawer
            isOpen={isSectionHelpOpen}
            onClose={() => setIsSectionHelpOpen(false)}
            onReplayTour={() => setIsGetStartedReplayOpen(true)}
          />
        </>
      )}

      {/* Floating Rohit Personal Assistant Widget */}
      <RohitChatbotWidget />
    </div>
  );
}
