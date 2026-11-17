'use client';

import React, { useState, useEffect, useCallback } from 'react';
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
import EmployeePersonalCalendar from './EmployeePersonalCalendar';
import { CalendarDays, X } from 'lucide-react';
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
  const [isPersonalCalendarOpen, setIsPersonalCalendarOpen] = useState<boolean>(false);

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
    <div className="min-h-screen bg-[#eef2f0] dark:bg-[#031410] flex flex-col antialiased relative overflow-x-clip transition-colors duration-350 ease-[cubic-bezier(0.22,1,0.36,1)]">
      {/* Ambient Mesh Glow Orbs Behind Workspace */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0" aria-hidden="true">
        {/* Orb 1: Deep Pine / Forest Architectural Wash */}
        <div
          className="ambient-orb absolute -top-32 -left-24 w-[520px] h-[520px] rounded-full opacity-35 dark:opacity-80"
          style={{
            background: 'radial-gradient(circle, #053229 0%, transparent 72%)',
            filter: 'blur(120px)',
          }}
        />
        {/* Orb 2: Vivid Emerald Atmospheric Glow (18% opacity in Dark Obsidian Glass) */}
        <div
          className="ambient-orb absolute top-1/4 -right-24 w-[540px] h-[540px] rounded-full opacity-20 dark:opacity-[0.18]"
          style={{
            background: 'radial-gradient(circle, #10b981 0%, transparent 72%)',
            filter: 'blur(120px)',
            animationDelay: '-6s',
          }}
        />
        {/* Orb 3: Warm Amber Studio Glow (10% opacity) */}
        <div
          className="ambient-orb absolute -bottom-32 left-1/3 w-[500px] h-[500px] rounded-full opacity-15 dark:opacity-[0.10]"
          style={{
            background: 'radial-gradient(circle, #f59e0b 0%, transparent 72%)',
            filter: 'blur(120px)',
            animationDelay: '-12s',
          }}
        />
      </div>

      <div className="flex flex-1 relative z-10">
        {/* Floating Frosted-Glass Dock Sidebar */}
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
          {/* Floating Glass Top Bar */}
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
            onOpenPersonalCalendar={() => setIsPersonalCalendarOpen(true)}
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
