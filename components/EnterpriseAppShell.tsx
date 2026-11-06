'use client';

import React, { useState, useEffect, useCallback, useTransition } from 'react';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { createClient } from '@/lib/supabaseClient';
import { studioToast } from '@/lib/toast';
import EnterpriseSidebar from './EnterpriseSidebar';
import EnterpriseHeader from './EnterpriseHeader';
import CommandPalette from './CommandPalette';
import ApplyLeaveModal from './ApplyLeaveModal';
import DailyTasksModal from './DailyTasksModal';
import ThemeSettingsModal from './ThemeSettingsModal';
import AboutSystemModal from './AboutSystemModal';
import SecuritySettingsModal from './SecuritySettingsModal';
import { DailyTask } from '@/app/api/tasks/daily/route';
import { EmployeeLeaveNotification } from './EmployeeNotificationCenter';

interface EnterpriseAppShellProps {
  children: React.ReactNode;
}

const STORAGE_KEY_SIDEBAR_COLLAPSED = 'archemist_sidebar_collapsed';

export default function EnterpriseAppShell({ children }: EnterpriseAppShellProps) {
  const pathname = usePathname();
  const { user, loading } = useAuth();
  const supabase = createClient();

  // Collapsible sidebar state (persisted in localStorage)
  const [isCollapsed, setIsCollapsed] = useState<boolean>(false);
  const [isMobileOpen, setIsMobileOpen] = useState<boolean>(false);

  // Command palette state
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState<boolean>(false);

  // Modals state
  const [isLeaveModalOpen, setIsLeaveModalOpen] = useState<boolean>(false);
  const [leaveModalTab, setLeaveModalTab] = useState<'apply' | 'history'>('history');
  const [isDailyTasksOpen, setIsDailyTasksOpen] = useState<boolean>(false);
  const [isSecurityModalOpen, setIsSecurityModalOpen] = useState<boolean>(false);

  // Overtime state
  const [isOvertimeActive, setIsOvertimeActive] = useState<boolean>(false);

  // Daily Tasks state
  const [dailyTasks, setDailyTasks] = useState<DailyTask[]>([]);

  // Notifications state
  const [notifications, setNotifications] = useState<EmployeeLeaveNotification[]>([]);

  // Initialize sidebar collapsed state from localStorage
  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY_SIDEBAR_COLLAPSED);
      if (stored !== null) {
        setIsCollapsed(stored === 'true');
      }
    } catch {
      // ignore
    }
  }, []);

  const handleToggleCollapse = () => {
    setIsCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_KEY_SIDEBAR_COLLAPSED, String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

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

  // Fetch Notifications
  const fetchUserNotifications = useCallback(async () => {
    if (!user?.id) return;
    try {
      const { data, error } = await supabase
        .from('leave_requests')
        .select('id, leave_type, start_date, end_date, days_count, reason, status, created_at, reviewed_by')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

      if (error) {
        console.error('Error fetching employee leave notifications:', error);
        return;
      }

      if (data) {
        let readIds: string[] = [];
        try {
          const stored = localStorage.getItem(`archemist_read_leaves_${user.id}`);
          if (stored) {
            readIds = JSON.parse(stored);
          }
        } catch {
          readIds = [];
        }

        const mapped: EmployeeLeaveNotification[] = data.map((item) => {
          const isDecided = item.status === 'approved' || item.status === 'rejected';
          const isRead = isDecided ? readIds.includes(item.id) : true;
          return {
            ...item,
            isRead,
          };
        });

        setNotifications(mapped);
      }
    } catch (err) {
      console.error('Failed to load employee leave notifications:', err);
    }
  }, [user?.id, supabase]);

  // Initial load and Realtime sync for employee leave updates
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
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user?.id, fetchUserNotifications, fetchDailyTasks, supabase]);

  const handleMarkAllAsRead = () => {
    if (!user?.id) return;
    const allIds = notifications.map((n) => n.id);
    try {
      localStorage.setItem(`archemist_read_leaves_${user.id}`, JSON.stringify(allIds));
    } catch {
      // fallback
    }
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  };

  const handleOpenLeaveModal = (tab: 'apply' | 'history' = 'history') => {
    setLeaveModalTab(tab);
    setIsLeaveModalOpen(true);
  };

  // If on /login or not authenticated, render without enterprise shell
  if (pathname === '/login' || (!loading && !user)) {
    return <>{children}</>;
  }

  const activeDailyTasksCount = dailyTasks.filter((t) => !t.is_completed).length;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#081210] flex flex-col antialiased">
      <div className="flex flex-1 relative">
        {/* Collapsible Enterprise Sidebar */}
        <EnterpriseSidebar
          isCollapsed={isCollapsed}
          onToggleCollapse={handleToggleCollapse}
          isMobileOpen={isMobileOpen}
          onCloseMobile={() => setIsMobileOpen(false)}
          activeTaskCount={activeDailyTasksCount}
          unreadNotificationCount={notifications.filter((n) => !n.isRead).length}
        />

        {/* Main Content Area */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Top Header Bar */}
          <EnterpriseHeader
            onToggleMobileMenu={() => setIsMobileOpen(true)}
            onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
            onOpenLeaveModal={() => handleOpenLeaveModal('history')}
            onOpenDailyTasks={() => setIsDailyTasksOpen(true)}
            notifications={notifications}
            onMarkAllNotificationsRead={handleMarkAllAsRead}
            activeDailyTasksCount={activeDailyTasksCount}
            isOvertimeActive={isOvertimeActive}
            onOpenSecurityModal={() => setIsSecurityModalOpen(true)}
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

      {/* Theme Settings & System Info Modals */}
      <ThemeSettingsModal />
      <AboutSystemModal />
    </div>
  );
}
