'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { createClient } from '@/lib/supabaseClient';
import { studioToast } from '@/lib/toast';
import EnterpriseHeader from './EnterpriseHeader';
import CommandPalette from './CommandPalette';
import ApplyLeaveModal from './ApplyLeaveModal';
import DailyTasksModal from './DailyTasksModal';
import ThemeSettingsModal from './ThemeSettingsModal';
import AboutSystemModal from './AboutSystemModal';
import SecuritySettingsModal from './SecuritySettingsModal';
import EmployeePersonalCalendar from './EmployeePersonalCalendar';
import ProjectChatBox from './ProjectChatBox';
import { BellRing, CalendarDays, MessageSquare, X, Loader2 } from 'lucide-react';
import { DailyTask } from '@/app/api/tasks/daily/route';
import { EmployeeLeaveNotification } from './EmployeeNotificationCenter';
import NotificationPopupTray from './NotificationPopupTray';
import { extractDelegationInfo } from '@/lib/delegationUtils';
import { filterProjectsForUser, isExecutiveRole } from '@/lib/projectAccess';
import {
  getWebNotificationPermission,
  registerStudioServiceWorker,
  requestWebNotificationPermission,
  sendWebNotification,
  subscribeWebNotificationPermissionChange,
  WebNotificationPermissionState,
} from '@/lib/webNotifications';

interface EnterpriseAppShellProps {
  children: React.ReactNode;
}

export default function EnterpriseAppShell({ children }: EnterpriseAppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading } = useAuth();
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

  // Assigned Project Chat Rooms Drawer State (Accessible to All Employees)
  const [isProjectChatOpen, setIsProjectChatOpen] = useState<boolean>(false);
  const [loadingChatProjects, setLoadingChatProjects] = useState<boolean>(false);
  const [chatProjects, setChatProjects] = useState<
    Array<{ id: string; name: string; company?: string; status?: string; team?: string }>
  >([]);
  const [selectedChatProjectId, setSelectedChatProjectId] = useState<string>('');

  const openAssignedProjectChat = useCallback(async () => {
    setIsProjectChatOpen(true);
    if (!user) return;
    setLoadingChatProjects(true);
    try {
      const [projRes, pipeRes, extRes] = await Promise.all([
        supabase
          .from('projects')
          .select('id, project_name, name, company_name, client_name, status, project_owner, project_manager_id, site_lead_id, team')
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

      const combinedRaw: Array<{
        id: string;
        project_name: string;
        name: string;
        company_name: string;
        status: string;
        project_owner: string;
        project_manager_id: string | null;
        site_lead_id: string | null;
        team: string;
      }> = [];
      const seenIds = new Set<string>();
      const seenNames = new Set<string>();

      projRows.forEach((p) => {
        const id = String(p.id || '');
        const pName = String(p.project_name || p.name || '').trim();
        if (!id || seenIds.has(id)) return;
        seenIds.add(id);
        if (pName) seenNames.add(pName.toLowerCase());
        combinedRaw.push({
          id,
          project_name: pName || 'Studio Project',
          name: pName || 'Studio Project',
          company_name: String(p.company_name || p.client_name || ''),
          status: String(p.status || 'Active'),
          project_owner: String(p.project_owner || ''),
          project_manager_id: p.project_manager_id ? String(p.project_manager_id) : null,
          site_lead_id: p.site_lead_id ? String(p.site_lead_id) : null,
          team: String(p.team || ''),
        });
      });

      pipeRows.forEach((cp) => {
        const id = String(cp.id || '');
        const pName = String(cp.project_name || cp.company_name || '').trim();
        if (!id || seenIds.has(id)) return;
        if (pName && seenNames.has(pName.toLowerCase())) return;
        seenIds.add(id);
        if (pName) seenNames.add(pName.toLowerCase());
        combinedRaw.push({
          id,
          project_name: pName || 'Commission',
          name: pName || 'Commission',
          company_name: String(cp.company_name || ''),
          status: String(cp.status || 'Lead'),
          project_owner: String(cp.project_owner || ''),
          project_manager_id: null,
          site_lead_id: null,
          team: String(cp.team || ''),
        });
      });

      const isExec = isExecutiveRole(user.department, user.role_title, user.designation);
      const allowed = isExec
        ? combinedRaw
        : filterProjectsForUser(combinedRaw, user, pipeRows as never[], extMap);

      const mapped = allowed.map((p) => ({
        id: p.id,
        name: p.project_name,
        company: p.company_name,
        status: p.status,
        team: p.team,
      }));
      setChatProjects(mapped);
      setSelectedChatProjectId((prev) =>
        prev && mapped.some((m) => m.id === prev) ? prev : mapped[0]?.id || ''
      );
    } catch (err) {
      console.warn('Failed to load assigned projects for chat:', err);
    } finally {
      setLoadingChatProjects(false);
    }
  }, [user, supabase]);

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
        .select('*')
        .eq('user_id', user.id)
        .eq('task_date', todayStr)
        .order('created_at', { ascending: true });

      if (!error && data) {
        setDailyTasks(data as any);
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
  }, [user?.id, supabase]);

  // Keep header Tasks count synced when tasks are added/updated in My Schedule or Tasks modal
  useEffect(() => {
    const onTasksUpdated = () => {
      fetchDailyTasks();
    };
    window.addEventListener('archemist_tasks_updated', onTasksUpdated);
    return () => window.removeEventListener('archemist_tasks_updated', onTasksUpdated);
  }, [fetchDailyTasks]);

  // Fetch Notifications (Own Leave Updates + Incoming Task Delegations + Studio Calendar Invites + @Mentions)
  const fetchUserNotifications = useCallback(async () => {
    if (!user?.id) return;
    try {
      const mentionFilter = user.email
        ? `recipient_user_id.eq.${user.id},recipient_email.ilike.${user.email}`
        : `recipient_user_id.eq.${user.id}`;

      const [ownLeavesRes, delegationsRes, studioNotifsRes, empMentionsDbRes] = await Promise.all([
        supabase
          .from('leave_requests')
          .select('id, leave_type, start_date, end_date, days_count, reason, status, created_at, reviewed_by')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false }),
        fetch(`/api/hr/delegation?userId=${encodeURIComponent(user.id)}`)
          .then((r) => r.json())
          .catch(() => ({ success: false, records: [] })),
        fetch(`/api/notifications?userId=${encodeURIComponent(user.id)}`)
          .then((r) => r.json())
          .catch(() => ({ success: false, notifications: [] })),
        supabase
          .from('employee_notifications')
          .select('*')
          .or(mentionFilter)
          .order('created_at', { ascending: false })
          .limit(30),
      ]);

      let empMentionRows: any[] =
        !empMentionsDbRes.error && Array.isArray(empMentionsDbRes.data)
          ? empMentionsDbRes.data
          : [];
      if (empMentionsDbRes.error) {
        const fallbackMentions = await fetch(
          `/api/notifications/mention?userId=${encodeURIComponent(user.id)}${
            user.email ? `&email=${encodeURIComponent(user.email)}` : ''
          }`
        )
          .then((r) => r.json())
          .catch(() => ({ success: false, notifications: [] }));
        if (fallbackMentions?.success && Array.isArray(fallbackMentions.notifications)) {
          empMentionRows = fallbackMentions.notifications;
        }
      }

      let readIds: string[] = [];
      try {
        const stored = localStorage.getItem(`archemist_read_leaves_${user.id}`);
        if (stored) {
          readIds = JSON.parse(stored);
        }
      } catch {
        readIds = [];
      }

      const delegationNotifs: EmployeeLeaveNotification[] = (
        delegationsRes?.success && Array.isArray(delegationsRes.records) ? delegationsRes.records : []
      ).map((rec: any) => {
        const delStatus = rec.delegation?.delegation_status || 'pending';
        const isPendingDel = delStatus === 'pending';
        const delReadKey = `del_${rec.id}`;
        return {
          id: rec.id,
          leave_type: rec.leave_type,
          start_date: rec.start_date,
          end_date: rec.end_date,
          days_count: rec.days_count,
          reason: rec.clean_reason || rec.reason || '',
          status: rec.status,
          created_at: rec.created_at,
          kind: 'delegation_request' as const,
          applicantName: rec.user?.full_name || 'Studio Colleague',
          applicantDepartment: rec.user?.department || 'Studio',
          delegationStatus: delStatus,
          delegationNotes: rec.delegation?.delegation_notes || rec.clean_reason || '',
          isRead: isPendingDel ? false : readIds.includes(delReadKey),
        };
      });

      const calendarInviteNotifs: EmployeeLeaveNotification[] = (
        studioNotifsRes?.success && Array.isArray(studioNotifsRes.notifications)
          ? studioNotifsRes.notifications
          : []
      ).map((sn: any) => ({
        id: sn.id,
        leave_type: sn.title || 'Studio Schedule Invite',
        start_date: sn.review_date || String(sn.created_at || '').slice(0, 10),
        end_date: sn.review_date || String(sn.created_at || '').slice(0, 10),
        days_count: 1,
        reason: sn.message || 'You were invited to a scheduled meeting or deadline.',
        status: sn.type || 'meeting_scheduled',
        created_at: sn.created_at || new Date().toISOString(),
        kind: 'calendar_invite' as const,
        applicantName: sn.actor_name || 'Studio Leadership',
        actorName: sn.actor_name || 'Studio Leadership',
        projectName: sn.project_name || 'Studio Calendar',
        actionUrl: '/calendar',
        isRead: Boolean(sn.is_read) || readIds.includes(`cal_${sn.id}`),
      }));

      const ownMapped: EmployeeLeaveNotification[] = (!ownLeavesRes.error && ownLeavesRes.data
        ? ownLeavesRes.data
        : []
      ).map((item) => {
        const isDecided = item.status === 'approved' || item.status === 'rejected';
        const isRead = isDecided ? readIds.includes(item.id) : true;
        return {
          ...item,
          kind: 'own_leave' as const,
          isRead,
        };
      });

      const mentionNotifs: EmployeeLeaveNotification[] = empMentionRows.map((em: any) => ({
        id: em.id,
        leave_type: em.title || 'Task @Mention',
        start_date:
          em.due_date || (em.created_at ? String(em.created_at).slice(0, 10) : ''),
        end_date: em.due_date || '',
        days_count: 1,
        reason: em.message || '',
        status: em.type || 'TASK_MENTION',
        created_at: em.created_at || new Date().toISOString(),
        kind: 'task_mention' as const,
        senderName: em.sender_name || 'Studio Colleague',
        applicantName: em.sender_name || 'Studio Colleague',
        actionUrl: em.link_url || '/dashboard',
        emailSent: Boolean(em.email_sent),
        isRead: Boolean(em.is_read) || readIds.includes(`mnt_${em.id}`),
      }));

      const pendingDelegations = delegationNotifs.filter((d) => d.delegationStatus === 'pending');
      const unreadMentions = mentionNotifs.filter((m) => !m.isRead);
      const readMentions = mentionNotifs.filter((m) => m.isRead);
      const unreadCalInvites = calendarInviteNotifs.filter((c) => !c.isRead);
      const readCalInvites = calendarInviteNotifs.filter((c) => c.isRead);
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
  }, [user?.id, user?.email, supabase]);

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

        await fetchUserNotifications();
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('archemist_delegation_updated', { detail: { leaveId, decision } })
          );
        }
      } catch (err: any) {
        studioToast.error('Delegation Action Failed', err?.message || 'Could not save decision.');
      }
    },
    [user?.id, fetchUserNotifications]
  );

  // Initial load and Realtime sync for employee leave updates & incoming delegations
  useEffect(() => {
    if (!user?.id) return;
    fetchUserNotifications();
    fetchDailyTasks();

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
          fetchUserNotifications();

          if (payload.eventType === 'UPDATE') {
            const newRecord = payload.new as any;
            if (newRecord.status === 'approved') {
              studioToast.success(
                'Leave Approved by CEO!',
                `Your ${newRecord.leave_type} for ${newRecord.days_count} ${
                  newRecord.days_count === 1 ? 'day' : 'days'
                } was approved by the CEO.`
              );
              void sendWebNotification({
                title: 'Leave Approved by CEO — Archemist OS',
                body: `Your ${newRecord.leave_type} (${newRecord.days_count} ${
                  newRecord.days_count === 1 ? 'day' : 'days'
                }) was approved. Click to view in Studio OS.`,
                url: '/dashboard',
                tag: `leave-approved-${newRecord.id}`,
                dedupeKey: `leave_app_${newRecord.id}`,
              });
            } else if (newRecord.status === 'hr_verified') {
              studioToast.info(
                'Leave Verified by HR',
                `Your ${newRecord.leave_type} for ${newRecord.days_count} ${
                  newRecord.days_count === 1 ? 'day' : 'days'
                } has been verified by HR and escalated to the CEO.`
              );
              void sendWebNotification({
                title: 'Leave Verified by HR — Archemist OS',
                body: `Your ${newRecord.leave_type} was verified by HR and forwarded to CEO.`,
                url: '/dashboard',
                tag: `leave-hr-${newRecord.id}`,
                dedupeKey: `leave_hr_${newRecord.id}`,
              });
            } else if (newRecord.status === 'rejected') {
              studioToast.error(
                'Leave Denied',
                `Your ${newRecord.leave_type} request for ${newRecord.days_count} ${
                  newRecord.days_count === 1 ? 'day' : 'days'
                } was denied.`
              );
              void sendWebNotification({
                title: 'Leave Update — Archemist OS',
                body: `Your ${newRecord.leave_type} request was denied. Click to open Studio OS.`,
                url: '/dashboard',
                tag: `leave-rej-${newRecord.id}`,
                dedupeKey: `leave_rej_${newRecord.id}`,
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
          const row = (payload.new || payload.old) as any;
          if (!row || row.user_id === user.id) return;
          const del = extractDelegationInfo(row);
          if (del.delegated_to_id === user.id) {
            if (payload.eventType === 'INSERT' && row.id) {
              setDismissedPopupIds((prev) => prev.filter((id) => id !== row.id));
              void sendWebNotification({
                title: 'New Task Delegation Request — Archemist OS',
                body: `A colleague delegated tasks (${row.leave_type || 'Leave Cover'}) to you. Click to open Studio OS.`,
                url: '/dashboard',
                tag: `delegation-${row.id}`,
                requireInteraction: true,
                dedupeKey: `del_req_${row.id}`,
              });
            }
            fetchUserNotifications();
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
          const rec = payload.new as any;
          if (!rec) return;
          const matchesUser =
            rec.recipient_user_id === user.id ||
            (user.email &&
              String(rec.recipient_email || '').toLowerCase() === user.email.toLowerCase());
          if (matchesUser) {
            if (rec.id) {
              setDismissedPopupIds((prev) => prev.filter((id) => id !== rec.id));
            }
            void sendWebNotification({
              title: rec.title || 'New Alert in Archemist OS',
              body:
                rec.message ||
                'You were mentioned or assigned a task. Click to open Archemist Studio OS.',
              url: rec.link_url || '/dashboard',
              tag: `emp-notif-${rec.id || Date.now()}`,
              requireInteraction: rec.type === 'TASK_ASSIGNED',
              dedupeKey: rec.id ? `emp_${rec.id}` : undefined,
            });
            fetchUserNotifications();
          }
        }
      )
      .subscribe();

    const handleDelegationEvent = () => {
      fetchUserNotifications();
    };
    window.addEventListener('archemist_delegation_updated', handleDelegationEvent);

    return () => {
      supabase.removeChannel(channel);
      window.removeEventListener('archemist_delegation_updated', handleDelegationEvent);
    };
  }, [user?.id, fetchUserNotifications, fetchDailyTasks, supabase]);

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

    fetch('/api/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: user.id, markAll: true }),
    }).catch(() => {});
    fetch('/api/notifications/mention', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: user.id, email: user.email, markAll: true }),
    }).catch(() => {});

    setNotifications((prev) =>
      prev.map((n) =>
        n.kind === 'delegation_request' && n.delegationStatus === 'pending'
          ? n
          : { ...n, isRead: true }
      )
    );
  }, [notifications, persistDismissedPopupIds, user]);

  const handleOpenLeaveModal = (tab: 'apply' | 'history' | 'delegated' = 'history') => {
    setLeaveModalTab(tab);
    setIsLeaveModalOpen(true);
  };

  const handleMarkOneAsRead = useCallback(
    (notifId: string) => {
      if (!user?.id) return;
      const rawId = notifId.replace(/^(mnt_|cal_|del_)/, '');
      try {
        const stored = localStorage.getItem(`archemist_read_leaves_${user.id}`);
        const readIds: string[] = stored ? JSON.parse(stored) : [];
        const nextIds = Array.from(new Set([...readIds, notifId, rawId]));
        localStorage.setItem(`archemist_read_leaves_${user.id}`, JSON.stringify(nextIds));
      } catch {
        // ignore storage errors
      }
      persistDismissedPopupIds((prev) => (prev.includes(rawId) ? prev : [...prev, rawId]));
      setNotifications((prev) =>
        prev.map((n) => (n.id === rawId || n.id === notifId ? { ...n, isRead: true } : n))
      );
    },
    [persistDismissedPopupIds, user]
  );

  const handleDismissPopup = useCallback(
    (id: string) => {
      persistDismissedPopupIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
      const target = notifications.find((n) => n.id === id);
      if (!target) return;
      if (target.kind === 'delegation_request' && (target.delegationStatus || 'pending') === 'pending') {
        return;
      }
      if (target.kind === 'task_mention') {
        handleMarkOneAsRead(`mnt_${target.id}`);
        fetch('/api/notifications/mention', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ notificationId: target.id }),
        }).catch(() => {});
      } else if (target.kind === 'calendar_invite') {
        handleMarkOneAsRead(`cal_${target.id}`);
        if (user?.id) {
          fetch('/api/notifications', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId: user.id, notificationId: target.id }),
          }).catch(() => {});
        }
      } else {
        handleMarkOneAsRead(target.id);
      }
    },
    [handleMarkOneAsRead, notifications, persistDismissedPopupIds, user]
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
        supabase
          .from('employee_notifications')
          .update({ is_read: true })
          .eq('id', notif.id)
          .then(() => {});
        fetch('/api/notifications/mention', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ notificationId: notif.id }),
        }).catch(() => {});
        setNotifications((prev) =>
          prev.map((n) => (n.id === notif.id ? { ...n, isRead: true } : n))
        );
        router.push(notif.actionUrl || '/dashboard');
      } else if (notif.kind === 'calendar_invite') {
        handleMarkOneAsRead(`cal_${notif.id}`);
        if (user?.id) {
          fetch('/api/notifications', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId: user.id, notificationId: notif.id }),
          }).catch(() => {});
        }
        setNotifications((prev) =>
          prev.map((n) => (n.id === notif.id ? { ...n, isRead: true } : n))
        );
        router.push(notif.actionUrl || '/calendar');
      } else if (notif.kind === 'delegation_request') {
        handleOpenLeaveModal('delegated');
      } else {
        handleMarkOneAsRead(notif.id);
        handleOpenLeaveModal('history');
      }
    },
    [handleMarkOneAsRead, persistDismissedPopupIds, router, supabase, user]
  );

  // If on /login or not authenticated, render without enterprise shell
  if (pathname === '/login' || (!loading && !user)) {
    return <>{children}</>;
  }

  const activeDailyTasksCount = dailyTasks.filter((t) => !t.is_completed).length;

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] flex flex-col antialiased relative overflow-x-clip transition-colors duration-350 ease-[cubic-bezier(0.22,1,0.36,1)]">
      {/* Ambient Radial Spotlight & Midnight Cobalt / Emerald Mesh Glow Layer */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0" aria-hidden="true">
        <div
          className="absolute inset-0"
          style={{ background: 'var(--bg-spotlight)' }}
        />
        {/* Royal Blue Spotlight Ambient Glow */}
        <div
          className="ambient-orb absolute -top-36 -left-24 w-[540px] h-[540px] rounded-full opacity-20 dark:opacity-45"
          style={{
            background: 'radial-gradient(circle, rgba(37, 99, 235, 0.38) 0%, transparent 72%)',
            filter: 'blur(120px)',
          }}
        />
        {/* Electric Sky / Cyan Highlight Glow */}
        <div
          className="ambient-orb absolute top-1/4 -right-24 w-[520px] h-[520px] rounded-full opacity-15 dark:opacity-30"
          style={{
            background: 'radial-gradient(circle, rgba(56, 189, 248, 0.30) 0%, transparent 72%)',
            filter: 'blur(120px)',
            animationDelay: '-6s',
          }}
        />
        {/* Studio Emerald Ambient Glow */}
        <div
          className="ambient-orb absolute -bottom-32 left-1/3 w-[500px] h-[500px] rounded-full opacity-15 dark:opacity-25"
          style={{
            background: 'radial-gradient(circle, rgba(16, 185, 129, 0.28) 0%, transparent 72%)',
            filter: 'blur(120px)',
            animationDelay: '-12s',
          }}
        />
      </div>

      <div className="flex flex-1 relative z-10">
        {/* Main Content Area (Full Width — No Left Side Panel) */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Floating Glass Top Bar */}
          <EnterpriseHeader
            onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
            onOpenLeaveModal={(tab) => handleOpenLeaveModal(tab || 'history')}
            onOpenDailyTasks={() => setIsDailyTasksOpen(true)}
            notifications={notifications}
            onMarkAllNotificationsRead={handleMarkAllAsRead}
            onNotificationClick={handleNotificationNavigate}
            onRespondDelegation={handleRespondDelegation}
            activeDailyTasksCount={activeDailyTasksCount}
            isOvertimeActive={isOvertimeActive}
            onOpenSecurityModal={() => setIsSecurityModalOpen(true)}
            onOpenPersonalCalendar={() => setIsPersonalCalendarOpen(true)}
            onOpenProjectChat={openAssignedProjectChat}
          />

          {/* Floating Pop-Up Notifications (Auto-visible on OS entry & real-time events) */}
          <NotificationPopupTray
            notifications={notifications}
            dismissedIds={dismissedPopupIds}
            onDismiss={handleDismissPopup}
            onDismissAll={handleDismissAllPopups}
            onNotificationClick={handleNotificationNavigate}
            onRespondDelegation={handleRespondDelegation}
            onOpenCenter={() => {
              const hasPendingDelegation = notifications.some(
                (n) => n.kind === 'delegation_request' && (n.delegationStatus || 'pending') === 'pending'
              );
              handleOpenLeaveModal(hasPendingDelegation ? 'delegated' : 'history');
            }}
          />

          {/* Chrome / Edge Browser Web Notification Opt-In Strip */}
          {webNotifPerm === 'default' && !isWebNotifBannerDismissed && (
            <div className="mx-3 mt-2.5 px-4 py-2 rounded-xl border border-sky-400/35 bg-sky-500/10 dark:bg-sky-500/15 backdrop-blur-md flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-slate-800 dark:text-sky-100">
                <BellRing className="w-4 h-4 text-sky-600 dark:text-[#38bdf8] shrink-0" />
                <span>
                  <strong className="font-bold">Enable Chrome / Edge Desktop Alerts:</strong> Get instant popups to open Archemist OS for Overtime checks (5-min window), @mentions &amp; CEO updates even when this tab is minimized.
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    void requestWebNotificationPermission();
                  }}
                  className="px-3 py-1 rounded-lg bg-[#053229] dark:bg-[#38bdf8] text-white dark:text-[#04111d] font-bold text-[11px] cursor-pointer hover:opacity-90 transition-opacity"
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
                  className="p-1 rounded-lg text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                  title="Dismiss"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Page Canvas */}
          <main className="flex-1 min-w-0 relative">
            {children}
          </main>
        </div>
      </div>

      {/* Global Command Palette */}
      <CommandPalette
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        onOpenLeaveModal={() => handleOpenLeaveModal('apply')}
        onOpenDailyTasks={() => setIsDailyTasksOpen(true)}
        onOpenSecuritySettings={() => setIsSecurityModalOpen(true)}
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

      {/* Employee Personal Attendance & Schedule Calendar Modal */}
      {isPersonalCalendarOpen && (
        <div className="fixed inset-0 z-[115] bg-black/50 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 animate-in fade-in duration-150">
          <div className="glass-panel rounded-3xl w-full max-w-5xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150">
            <div className="px-6 py-4 bg-gradient-to-r from-[#053229] via-[#074337] to-[#053229] text-[#E1D4C2] flex items-center justify-between shrink-0 border-b border-white/15">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#10b981]/20 border border-[#10b981]/40 text-[#72B0AB] flex items-center justify-center skeuo-btn">
                  <CalendarDays className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-[#E1D4C2]">My Attendance, Schedule &amp; Coverage</h3>
                  <p className="text-xs text-[#BCDDDC] font-mono">Daily check-in / check-out records and delegated duty assignments</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsPersonalCalendarOpen(false)}
                className="p-1.5 rounded-xl hover:bg-white/15 text-[#E1D4C2] transition-colors cursor-pointer skeuo-btn"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 sm:p-6">
              <EmployeePersonalCalendar
                onOpenDailyTasks={() => {
                  setIsPersonalCalendarOpen(false);
                  setIsDailyTasksOpen(true);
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

      {/* Theme Settings & System Info Modals */}
      <ThemeSettingsModal />
      <AboutSystemModal />

      {/* Assigned Project Chat Rooms Drawer (Available across All Employee Portals) */}
      {isProjectChatOpen && (
        <div
          onClick={() => setIsProjectChatOpen(false)}
          className="fixed inset-0 z-[120] bg-black/55 backdrop-blur-xs flex justify-end animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl bg-white dark:bg-[#0c1815] h-full shadow-2xl flex flex-col border-l border-white/20 p-4 sm:p-5 space-y-3 animate-in slide-in-from-right duration-200"
          >
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#053229]/10 dark:border-white/10 shrink-0">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <MessageSquare className="w-4 h-4 text-[#38bdf8] shrink-0" />
                <span className="text-xs font-mono font-bold uppercase tracking-wider text-[#053229] dark:text-white shrink-0">
                  My Project Chat:
                </span>
                {chatProjects.length > 0 && (
                  <select
                    value={selectedChatProjectId}
                    onChange={(e) => setSelectedChatProjectId(e.target.value)}
                    className="flex-1 min-w-0 rounded-xl px-3 py-1.5 text-xs font-bold bg-[#FAF8F5] dark:bg-slate-900 border border-[#A78D78]/30 dark:border-sky-400/30 text-[#053229] dark:text-white focus:outline-none"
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
    </div>
  );
}
