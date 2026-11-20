'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { usePathname } from 'next/navigation';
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
import { CalendarDays, X } from 'lucide-react';
import { DailyTask } from '@/app/api/tasks/daily/route';
import { EmployeeLeaveNotification } from './EmployeeNotificationCenter';
import NotificationPopupTray from './NotificationPopupTray';
import { extractDelegationInfo } from '@/lib/delegationUtils';

interface EnterpriseAppShellProps {
  children: React.ReactNode;
}

export default function EnterpriseAppShell({ children }: EnterpriseAppShellProps) {
  const pathname = usePathname();
  const { user, loading } = useAuth();
  const supabase = createClient();

  // Command palette state
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState<boolean>(false);

  // Modals state
  const [isLeaveModalOpen, setIsLeaveModalOpen] = useState<boolean>(false);
  const [leaveModalTab, setLeaveModalTab] = useState<'apply' | 'history' | 'delegated'>('history');
  const [isDailyTasksOpen, setIsDailyTasksOpen] = useState<boolean>(false);
  const [isSecurityModalOpen, setIsSecurityModalOpen] = useState<boolean>(false);
  const [isPersonalCalendarOpen, setIsPersonalCalendarOpen] = useState<boolean>(false);

  // Overtime state
  const [isOvertimeActive, setIsOvertimeActive] = useState<boolean>(false);

  // Daily Tasks state
  const [dailyTasks, setDailyTasks] = useState<DailyTask[]>([]);

  // Notifications state
  const [notifications, setNotifications] = useState<EmployeeLeaveNotification[]>([]);
  const [dismissedPopupIds, setDismissedPopupIds] = useState<string[]>([]);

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

  // Fetch Notifications (Own Leave Updates + Incoming Task Delegations)
  const fetchUserNotifications = useCallback(async () => {
    if (!user?.id) return;
    try {
      const [ownLeavesRes, delegationsRes] = await Promise.all([
        supabase
          .from('leave_requests')
          .select('id, leave_type, start_date, end_date, days_count, reason, status, created_at, reviewed_by')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false }),
        fetch(`/api/hr/delegation?userId=${encodeURIComponent(user.id)}`)
          .then((r) => r.json())
          .catch(() => ({ success: false, records: [] })),
      ]);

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

      const pendingDelegations = delegationNotifs.filter((d) => d.delegationStatus === 'pending');
      const resolvedDelegations = delegationNotifs.filter((d) => d.delegationStatus !== 'pending');
      setNotifications([...pendingDelegations, ...ownMapped, ...resolvedDelegations]);
    } catch (err) {
      console.error('Failed to load employee leave notifications:', err);
    }
  }, [user?.id, supabase]);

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
            } else if (newRecord.status === 'hr_verified') {
              studioToast.info(
                'Leave Verified by HR',
                `Your ${newRecord.leave_type} for ${newRecord.days_count} ${
                  newRecord.days_count === 1 ? 'day' : 'days'
                } has been verified by HR and escalated to the CEO.`
              );
            } else if (newRecord.status === 'rejected') {
              studioToast.error(
                'Leave Denied',
                `Your ${newRecord.leave_type} request for ${newRecord.days_count} ${
                  newRecord.days_count === 1 ? 'day' : 'days'
                } was denied.`
              );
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
            }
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

  const handleMarkAllAsRead = () => {
    if (!user?.id) return;
    const readKeys = notifications
      .filter((n) => !(n.kind === 'delegation_request' && n.delegationStatus === 'pending'))
      .map((n) => (n.kind === 'delegation_request' ? `del_${n.id}` : n.id));
    try {
      localStorage.setItem(`archemist_read_leaves_${user.id}`, JSON.stringify(readKeys));
    } catch {
      // fallback
    }
    setNotifications((prev) =>
      prev.map((n) =>
        n.kind === 'delegation_request' && n.delegationStatus === 'pending'
          ? n
          : { ...n, isRead: true }
      )
    );
  };

  const handleOpenLeaveModal = (tab: 'apply' | 'history' | 'delegated' = 'history') => {
    setLeaveModalTab(tab);
    setIsLeaveModalOpen(true);
  };

  const handleMarkOneAsRead = useCallback(
    (notifId: string) => {
      if (!user?.id) return;
      try {
        const stored = localStorage.getItem(`archemist_read_leaves_${user.id}`);
        const readIds: string[] = stored ? JSON.parse(stored) : [];
        if (!readIds.includes(notifId)) {
          localStorage.setItem(
            `archemist_read_leaves_${user.id}`,
            JSON.stringify([...readIds, notifId])
          );
        }
      } catch {
        // ignore storage errors
      }
      setNotifications((prev) =>
        prev.map((n) => (n.id === notifId ? { ...n, isRead: true } : n))
      );
    },
    [user?.id]
  );

  const handleNotificationNavigate = useCallback(
    (notif: EmployeeLeaveNotification) => {
      setDismissedPopupIds((prev) => (prev.includes(notif.id) ? prev : [...prev, notif.id]));
      if (notif.kind === 'delegation_request') {
        handleOpenLeaveModal('delegated');
      } else {
        handleMarkOneAsRead(notif.id);
        handleOpenLeaveModal('history');
      }
    },
    [handleMarkOneAsRead]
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
          />

          {/* Floating Pop-Up Notifications (Auto-visible on OS entry & real-time events) */}
          <NotificationPopupTray
            notifications={notifications}
            dismissedIds={dismissedPopupIds}
            onDismiss={(id) =>
              setDismissedPopupIds((prev) => (prev.includes(id) ? prev : [...prev, id]))
            }
            onDismissAll={() =>
              setDismissedPopupIds(notifications.map((n) => n.id))
            }
            onNotificationClick={handleNotificationNavigate}
            onRespondDelegation={handleRespondDelegation}
            onOpenCenter={() => {
              const hasPendingDelegation = notifications.some(
                (n) => n.kind === 'delegation_request' && (n.delegationStatus || 'pending') === 'pending'
              );
              handleOpenLeaveModal(hasPendingDelegation ? 'delegated' : 'history');
            }}
          />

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
    </div>
  );
}
