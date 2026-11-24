'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth, getDepartmentHome } from '@/context/AuthContext';
import { createClient } from '@/lib/supabaseClient';
import { studioToast } from '@/lib/toast';
import { isExecutiveRole, canAccessItCommandDashboard } from '@/lib/projectAccess';
import ApplyLeaveModal from '@/components/ApplyLeaveModal';
import DailyTasksModal from '@/components/DailyTasksModal';
import ThemeSettingsModal from '@/components/ThemeSettingsModal';
import AboutSystemModal from '@/components/AboutSystemModal';
import SecuritySettingsModal from '@/components/SecuritySettingsModal';
import { useTheme } from '@/context/ThemeContext';
import { DailyTask } from '@/app/api/tasks/daily/route';
import EmployeeNotificationCenter, {
  EmployeeLeaveNotification,
} from '@/components/EmployeeNotificationCenter';
import {
  Compass,
  HardHat,
  Truck,
  Users2,
  LayoutDashboard,
  LogOut,
  Menu,
  X,
  CalendarDays,
  Bell,
  FileText,
  ListTodo,
  Palette,
  ShieldCheck,
  ChevronDown,
  Wallet,
  Landmark,
  Lock,
  Terminal,
} from 'lucide-react';

interface NavItem {
  name: string;
  href: string;
  icon: React.ElementType;
  deptKey: string;
}

const ALL_NAV_ITEMS: NavItem[] = [
  { name: 'Executive Cockpit', href: '/dashboard', icon: LayoutDashboard, deptKey: 'ceo' },
  { name: 'IT Hub', href: '/it', icon: Terminal, deptKey: 'it' },
  { name: 'Architecture', href: '/architecture', icon: Compass, deptKey: 'architecture' },
  { name: 'Civil & Site', href: '/site', icon: HardHat, deptKey: 'site_engineering' },
  { name: 'Procurement', href: '/procurement', icon: Truck, deptKey: 'procurement' },
  { name: 'People & HR', href: '/hr', icon: Users2, deptKey: 'hr' },
  { name: 'Admin / Ops', href: '/admin', icon: Wallet, deptKey: 'admin' },
  { name: 'Finance Hub', href: '/finance', icon: Landmark, deptKey: 'finance' },
];

export default function StudioNav() {
  const pathname = usePathname();
  const { user, loading, signOut } = useAuth();
  const { openSettings, openAbout, themeMode, colorTheme } = useTheme();
  const supabase = createClient();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isLeaveModalOpen, setIsLeaveModalOpen] = useState(false);
  const [leaveModalTab, setLeaveModalTab] = useState<'apply' | 'history'>('history');
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [isSecurityModalOpen, setIsSecurityModalOpen] = useState(false);
  const profileMenuRef = React.useRef<HTMLDivElement>(null);
  const [isOvertimeActive, setIsOvertimeActive] = useState(false);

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

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setIsProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Daily Tasks State
  const [isDailyTasksOpen, setIsDailyTasksOpen] = useState(false);
  const [dailyTasks, setDailyTasks] = useState<DailyTask[]>([]);

  const fetchDailyTasks = useCallback(async () => {
    if (!user?.id) return;
    try {
      const todayStr = new Intl.DateTimeFormat('en-CA').format(new Date());
      const { data, error } = await supabase
        .from('daily_tasks')
        .select('id, user_id, task_date, title, priority, is_completed, subtasks, created_at, updated_at')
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

  // Employee Notification State
  const [notifications, setNotifications] = useState<EmployeeLeaveNotification[]>([]);
  const [isNotificationOpen, setIsNotificationOpen] = useState(false);

  const fetchUserNotifications = useCallback(async () => {
    if (!user?.id) return;
    try {
      const [leavesRes, studioNotifsRes] = await Promise.all([
        supabase
          .from('leave_requests')
          .select('id, leave_type, start_date, end_date, days_count, reason, status, created_at, reviewed_by')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false }),
        fetch(`/api/notifications?userId=${encodeURIComponent(user.id)}`, { cache: 'no-store' })
          .then((r) => r.json())
          .catch(() => ({ success: false, readIds: [] })),
      ]);

      const { data, error } = leavesRes;

      if (error) {
        console.error('Error fetching employee leave notifications:', error);
        return;
      }

      if (data) {
        const serverReadIds: string[] = Array.isArray(studioNotifsRes?.readIds)
          ? studioNotifsRes.readIds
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

        const mapped: EmployeeLeaveNotification[] = data.map((item) => {
          // If pending, it's not an unread decision yet; if approved/rejected, it's unread unless in readIds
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
  }, [user, supabase]);

  // Initial load and Realtime sync for employee leave updates
  useEffect(() => {
    if (!user?.id) return;
    const initTimer = window.setTimeout(() => {
      void fetchUserNotifications();
      void fetchDailyTasks();
    }, 0);

    const channel = supabase
      .channel(`employee_leaves_nav_${user.id}`)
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
            if (newRecord.status === 'approved') {
              studioToast.success(
                'Leave Approved by CEO!',
                `Your ${leaveType} for ${daysCount} ${
                  daysCount === 1 ? 'day' : 'days'
                } was approved by the CEO. Quota recorded in your ledger.`
              );
            } else if (newRecord.status === 'hr_verified') {
              studioToast.info(
                'Leave Verified by HR',
                `Your ${leaveType} for ${daysCount} ${
                  daysCount === 1 ? 'day' : 'days'
                } has been verified by HR and escalated to the CEO for final approval.`
              );
            } else if (newRecord.status === 'rejected') {
              studioToast.error(
                'Leave Denied',
                `Your ${leaveType} request for ${daysCount} ${
                  daysCount === 1 ? 'day' : 'days'
                } was denied.`
              );
            }
          }
        }
      )
      .subscribe();

    return () => {
      window.clearTimeout(initTimer);
      supabase.removeChannel(channel);
    };
  }, [user, fetchUserNotifications, fetchDailyTasks, supabase]);

  const handleMarkAllAsRead = () => {
    if (!user?.id) return;
    const allIds = notifications.map((n) => n.id);
    try {
      const stored = localStorage.getItem(`archemist_read_leaves_${user.id}`);
      const existing: string[] = stored ? JSON.parse(stored) : [];
      const merged = Array.from(new Set([...existing, ...allIds]));
      localStorage.setItem(`archemist_read_leaves_${user.id}`, JSON.stringify(merged));
    } catch {
      // fallback
    }
    fetch('/api/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: user.id,
        markAll: true,
        readKeys: allIds,
        dismissedPopupIds: allIds,
      }),
      keepalive: true,
    }).catch(() => {});
    fetch('/api/notifications/mention', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: user.id, email: user.email, markAll: true }),
      keepalive: true,
    }).catch(() => {});
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  };

  const handleOpenLedger = () => {
    setLeaveModalTab('history');
    setIsLeaveModalOpen(true);
  };

  const handleOpenApply = () => {
    setLeaveModalTab('apply');
    setIsLeaveModalOpen(true);
  };

  // SUPPRESS top navbar completely on /dashboard and /it (Executive / IT Command Matrix have their own studio header)
  if (loading || !user || pathname === '/login' || pathname === '/dashboard' || pathname === '/it') {
    return null;
  }

  const userDept = (user.department || '').toLowerCase().trim();
  const isSuperAdmin = userDept === 'super_admin';
  const isCEO = isExecutiveRole(user.department, user.role_title, user.designation, user.email, user.full_name);

  const visibleNavItems = ALL_NAV_ITEMS.filter((item) => {
    if (item.deptKey === 'it') return canAccessItCommandDashboard(user);
    if (isSuperAdmin || isCEO) return true;
    if (item.deptKey === userDept) return true;
    if (userDept === 'hr' && item.deptKey === 'admin') return true;
    return false;
  });

  const defaultLanding = getDepartmentHome(userDept);
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <>
      <header className="sticky top-0 z-50 h-16 bg-[#053229] border-b border-[#A78D78]/30 text-[#E1D4C2]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-full flex items-center justify-between">
          
          {/* Logo & Identity */}
          <div className="flex items-center gap-6">
            <Link href={defaultLanding} className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-[#72B0AB] flex items-center justify-center text-[#053229] font-black text-sm shadow-sm">
                A
              </div>
              <div className="flex flex-col">
                <span className="font-extrabold text-sm tracking-wider uppercase text-[#E1D4C2]">
                  Archemist
                </span>
                <span className="text-[9px] font-mono tracking-widest uppercase text-[#BCDDDC]">
                  Studio OS
                </span>
              </div>
            </Link>

            {/* Desktop Navigation */}
            <nav className="hidden md:flex items-center gap-1.5 ml-2">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const isActive = pathname === item.href || (item.href !== '/dashboard' && pathname.startsWith(item.href));

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
                      isActive
                        ? 'bg-[#355E58] text-[#E1D4C2] border border-[#A78D78]/40 shadow-xs'
                        : 'text-[#E1D4C2]/70 hover:text-[#E1D4C2] hover:bg-[#355E58]/40'
                    }`}
                  >
                    <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-[#72B0AB]' : 'text-[#A78D78]'}`} />
                    <span>{item.name}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Profile & Controls */}
          <div className="hidden md:flex items-center gap-2.5">
            {isOvertimeActive && (
              <div className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-purple-900/60 border border-purple-400/40 text-purple-200 text-xs font-mono font-bold shadow-xs">
                <span className="w-2 h-2 rounded-full bg-purple-400 animate-ping inline-block" />
                <span>OT Active</span>
              </div>
            )}
            {!isCEO && (
              <>
                {/* Employee Leave Notification Center */}
                <div className="relative">
                  <button
                    id="employee-notifications-bell"
                    data-notification-bell="true"
                    type="button"
                    onClick={() => setIsNotificationOpen((prev) => !prev)}
                    className={`relative p-2 rounded-xl border text-xs font-bold transition-all flex items-center justify-center cursor-pointer ${
                      isNotificationOpen
                        ? 'bg-[#355E58] text-[#E1D4C2] border-[#72B0AB]/60 shadow-xs ring-2 ring-[#72B0AB]/20'
                        : unreadCount > 0
                        ? 'bg-[#355E58] text-[#FE9179] border-[#FE9179]/50 hover:bg-[#355E58]/80'
                        : 'bg-[#355E58]/50 text-[#E1D4C2]/80 border-[#A78D78]/30 hover:text-[#E1D4C2] hover:bg-[#355E58]'
                    }`}
                    title="Leave Decisions & Governance Notifications"
                  >
                    <Bell className={`w-4 h-4 ${unreadCount > 0 ? 'text-[#FE9179] animate-bounce' : 'text-[#72B0AB]'}`} />
                    {unreadCount > 0 && (
                      <span className="absolute -top-1 -right-1 px-1.5 py-0.2 rounded-full text-[9px] font-mono font-black bg-[#FE9179] text-[#053229] shadow-xs animate-pulse">
                        {unreadCount}
                      </span>
                    )}
                  </button>
                </div>

                {/* My Leaves & Ledger Button */}
                <button
                  id="my-leaves-ledger-button"
                  type="button"
                  onClick={handleOpenLedger}
                  className="px-3 py-1.5 bg-[#355E58]/60 hover:bg-[#355E58] text-[#E1D4C2] border border-[#A78D78]/40 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shadow-2xs cursor-pointer"
                  title="View personal leave records, status & annual balance"
                >
                  <FileText className="w-3.5 h-3.5 text-[#72B0AB]" />
                  <span>My Leaves &amp; Ledger</span>
                </button>

                {/* Quick Apply Leave Button */}
                <button
                  type="button"
                  onClick={handleOpenApply}
                  className="px-3 py-1.5 bg-[#72B0AB] hover:bg-[#BCDDDC] text-[#053229] rounded-xl text-xs font-black transition-all flex items-center gap-1.5 shadow-xs cursor-pointer"
                  title="Submit leave application to CEO"
                >
                  <CalendarDays className="w-3.5 h-3.5" />
                  <span>Apply Leave</span>
                </button>
              </>
            )}

            {/* Daily Tasks Button for every user & login */}
            <button
              id="studio-daily-tasks-button"
              type="button"
              onClick={() => setIsDailyTasksOpen(true)}
              className="px-3 py-1.5 bg-[#355E58]/60 hover:bg-[#355E58] text-[#E1D4C2] border border-[#A78D78]/40 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shadow-2xs cursor-pointer"
              title="View and check off today's execution tasks"
            >
              <ListTodo className="w-3.5 h-3.5 text-[#72B0AB]" />
              <span>Daily Tasks</span>
              {dailyTasks.length > 0 && (
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[9px] font-mono font-black ${
                    dailyTasks.filter((t) => t.is_completed).length === dailyTasks.length
                      ? 'bg-emerald-500 text-white'
                      : 'bg-[#72B0AB]/30 text-[#BCDDDC]'
                  }`}
                >
                  {dailyTasks.filter((t) => t.is_completed).length}/{dailyTasks.length}
                </span>
              )}
            </button>

            {/* User Profile Dropdown Menu Trigger */}
            <div className="relative pl-3 border-l border-[#A78D78]/30" ref={profileMenuRef}>
              <button
                id="studio-user-profile-button"
                type="button"
                onClick={() => setIsProfileMenuOpen(!isProfileMenuOpen)}
                className="flex items-center gap-2.5 p-1 rounded-2xl hover:bg-[#355E58]/50 transition-all border border-transparent hover:border-[#A78D78]/30 cursor-pointer group"
                aria-expanded={isProfileMenuOpen}
                aria-haspopup="true"
                title="Account, Profile & Appearance Settings"
              >
                <div className="text-right hidden sm:block">
                  <div className="text-xs font-extrabold text-[#E1D4C2] truncate max-w-[140px] group-hover:text-white transition-colors">
                    {user.full_name}
                  </div>
                  <div className="text-[10px] font-mono uppercase tracking-wider text-[#BCDDDC]">
                    {isSuperAdmin ? (
                      <span className="px-1.5 py-0.2 rounded-md bg-[#72B0AB]/20 text-[#72B0AB] border border-[#72B0AB]/40 font-bold">
                        Super Admin
                      </span>
                    ) : isCEO ? (
                      'Executive CEO'
                    ) : (
                      userDept.replace('_', ' ')
                    )}
                  </div>
                </div>

                {/* Avatar with Status Pulse */}
                <div className="relative">
                  <div className={`w-8 h-8 rounded-full ${isSuperAdmin ? 'bg-[#72B0AB] text-[#053229]' : 'bg-[#A78D78] text-[#053229]'} font-black text-xs flex items-center justify-center border border-[#E1D4C2]/30 shadow-xs group-hover:scale-105 transition-transform`}>
                    {isSuperAdmin ? 'SA' : (user.full_name?.charAt(0)?.toUpperCase() || 'U')}
                  </div>
                  <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-[#053229]" />
                </div>

                <ChevronDown className={`w-3.5 h-3.5 text-[#BCDDDC] transition-transform duration-200 ${isProfileMenuOpen ? 'rotate-180 text-white' : ''}`} />
              </button>

              {/* User Profile Dropdown Menu */}
              {isProfileMenuOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-2xl bg-[#053229] border border-[#72B0AB]/30 shadow-2xl overflow-hidden z-[100] animate-in fade-in zoom-in-95 duration-150">
                  {/* Dropdown User Info Header */}
                  <div className="p-4 bg-[#091513] border-b border-[#72B0AB]/20">
                    <div className="flex items-center gap-3">
                      <div className={`w-10 h-10 rounded-xl ${isSuperAdmin ? 'bg-[#72B0AB] text-[#053229]' : 'bg-[#A78D78] text-[#053229]'} font-black text-sm flex items-center justify-center border border-[#E1D4C2]/30 shrink-0 shadow-inner`}>
                        {isSuperAdmin ? 'SA' : (user.full_name?.charAt(0)?.toUpperCase() || 'U')}
                      </div>
                      <div className="overflow-hidden">
                        <div className="text-xs font-black text-[#E1D4C2] truncate">
                          {user.full_name}
                        </div>
                        <div className="text-[10px] text-[#BCDDDC] font-mono truncate">
                          {user.email || 'employee@archemist.in'}
                        </div>
                        <div className="mt-1 flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                          <span className="text-[9px] font-mono text-emerald-300 font-bold uppercase tracking-wider">
                            Active Pulse &bull; {isSuperAdmin ? 'Root Admin' : isCEO ? 'Executive CEO' : userDept.replace('_', ' ')}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Menu Options Group 1: Appearance & Diagnostics */}
                  <div className="p-2 space-y-1">
                    <button
                      id="profile-dropdown-settings-button"
                      type="button"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        openSettings();
                      }}
                      className="w-full px-3 py-2 rounded-xl text-xs font-bold text-[#E1D4C2] hover:bg-[#355E58]/60 transition-all flex items-center justify-between group cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5">
                        <div className="p-1.5 rounded-lg bg-[#72B0AB]/20 text-[#72B0AB] group-hover:scale-105 transition-transform">
                          <Palette className="w-3.5 h-3.5" />
                        </div>
                        <span>Settings &amp; Appearance</span>
                      </div>
                      <span className="text-[9px] font-mono px-2 py-0.5 rounded-md bg-[#355E58] text-[#BCDDDC] border border-[#72B0AB]/20 capitalize">
                        {themeMode} &bull; {colorTheme}
                      </span>
                    </button>

                    <button
                      id="profile-dropdown-security-button"
                      type="button"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        setIsSecurityModalOpen(true);
                      }}
                      className="w-full px-3 py-2 rounded-xl text-xs font-bold text-[#E1D4C2] hover:bg-[#355E58]/60 transition-all flex items-center justify-between group cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5">
                        <div className="p-1.5 rounded-lg bg-[#72B0AB]/20 text-[#72B0AB] group-hover:scale-105 transition-transform">
                          <Lock className="w-3.5 h-3.5" />
                        </div>
                        <span>Security &amp; Privacy</span>
                      </div>
                      <span className="text-[9px] font-mono px-2 py-0.5 rounded-md bg-[#355E58] text-[#BCDDDC] border border-[#72B0AB]/20">
                        Password &bull; 2FA
                      </span>
                    </button>

                    <button
                      id="profile-dropdown-about-button"
                      type="button"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        openAbout();
                      }}
                      className="w-full px-3 py-2 rounded-xl text-xs font-bold text-[#E1D4C2] hover:bg-[#355E58]/60 transition-all flex items-center justify-between group cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5">
                        <div className="p-1.5 rounded-lg bg-[#72B0AB]/20 text-[#72B0AB] group-hover:scale-105 transition-transform">
                          <ShieldCheck className="w-3.5 h-3.5" />
                        </div>
                        <span>About System</span>
                      </div>
                      <span className="text-[9px] font-mono text-[#BCDDDC]">v2.4.0</span>
                    </button>
                  </div>

                  {/* Divider */}
                  <div className="border-t border-[#72B0AB]/15 mx-2 my-1" />

                  {/* Menu Options Group 2: Employee Fast Links */}
                  <div className="p-2 space-y-1">
                    {!isCEO && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsProfileMenuOpen(false);
                          handleOpenLedger();
                        }}
                        className="w-full px-3 py-2 rounded-xl text-xs font-bold text-[#E1D4C2] hover:bg-[#355E58]/60 transition-all flex items-center justify-between group cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5">
                          <div className="p-1.5 rounded-lg bg-[#72B0AB]/20 text-[#72B0AB] group-hover:scale-105 transition-transform">
                            <FileText className="w-3.5 h-3.5" />
                          </div>
                          <span>My Leave Ledger</span>
                        </div>
                        <span className="text-[9px] font-mono text-[#BCDDDC]">Records</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        setIsDailyTasksOpen(true);
                      }}
                      className="w-full px-3 py-2 rounded-xl text-xs font-bold text-[#E1D4C2] hover:bg-[#355E58]/60 transition-all flex items-center justify-between group cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5">
                        <div className="p-1.5 rounded-lg bg-[#72B0AB]/20 text-[#72B0AB] group-hover:scale-105 transition-transform">
                          <ListTodo className="w-3.5 h-3.5" />
                        </div>
                        <span>Daily Tasks Checklist</span>
                      </div>
                      {dailyTasks.length > 0 && (
                        <span className="text-[9px] font-mono px-1.5 py-0.2 rounded-md bg-[#72B0AB]/20 text-[#72B0AB] font-bold">
                          {dailyTasks.filter((t) => t.is_completed).length}/{dailyTasks.length}
                        </span>
                      )}
                    </button>
                  </div>

                  {/* Divider */}
                  <div className="border-t border-[#72B0AB]/15 mx-2 my-1" />

                  {/* Sign Out */}
                  <div className="p-2">
                    <button
                      id="profile-dropdown-signout-button"
                      type="button"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        signOut();
                      }}
                      className="w-full px-3 py-2 rounded-xl text-xs font-bold text-[#FE9179] hover:bg-[#FE9179]/15 border border-transparent hover:border-[#FE9179]/30 transition-all flex items-center gap-2.5 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out of Studio OS</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Mobile Toggle */}
          <div className="flex md:hidden items-center gap-2">
            <button
              type="button"
              onClick={() => setIsDailyTasksOpen(true)}
              className="relative p-2 rounded-xl bg-[#355E58] text-[#E1D4C2] text-xs font-bold flex items-center gap-1 cursor-pointer"
              title="Daily Tasks"
            >
              <ListTodo className="w-4 h-4 text-[#72B0AB]" />
              {dailyTasks.length > 0 && (
                <span className="absolute -top-1 -right-1 px-1 py-0.2 rounded-full text-[8px] font-mono font-black bg-[#72B0AB] text-[#053229]">
                  {dailyTasks.filter((t) => t.is_completed).length}/{dailyTasks.length}
                </span>
              )}
            </button>

            {!isCEO && (
              <>
                <button
                  type="button"
                  data-notification-bell="true"
                  onClick={() => setIsNotificationOpen((prev) => !prev)}
                  className="relative p-2 rounded-xl bg-[#355E58] text-[#E1D4C2] text-xs font-bold flex items-center gap-1 cursor-pointer"
                  title="Notifications"
                >
                  <Bell className="w-4 h-4 text-[#72B0AB]" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 px-1 py-0.2 rounded-full text-[8px] font-mono font-black bg-[#FE9179] text-[#053229]">
                      {unreadCount}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleOpenLedger}
                  className="p-2 rounded-xl bg-[#355E58] text-[#E1D4C2] text-xs font-bold flex items-center gap-1"
                  title="My Leaves"
                >
                  <CalendarDays className="w-4 h-4" />
                </button>
              </>
            )}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 rounded-xl text-[#E1D4C2] hover:bg-[#355E58]/50 cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5 text-[#72B0AB]" />}
            </button>
          </div>

        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-[#A78D78]/30 bg-[#053229] px-4 pt-3 pb-5 space-y-2">
            <div className="p-2.5 rounded-xl bg-[#355E58]/30 border border-[#A78D78]/20 flex items-center justify-between mb-3">
              <div>
                <div className="text-xs font-bold text-[#E1D4C2]">{user.full_name}</div>
                <div className="text-[10px] font-mono text-[#BCDDDC] uppercase">
                  {isSuperAdmin ? 'Root Super Admin' : isCEO ? 'Executive CEO' : userDept.replace('_', ' ')}
                </div>
              </div>
              <button
                type="button"
                onClick={() => signOut()}
                className="text-xs font-bold text-[#FE9179] flex items-center gap-1 hover:underline cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" /> Sign Out
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 mb-3">
              <button
                type="button"
                onClick={() => {
                  setIsDailyTasksOpen(true);
                  setMobileMenuOpen(false);
                }}
                className="col-span-2 p-2 rounded-xl bg-[#355E58]/60 border border-[#A78D78]/30 text-xs font-bold text-[#E1D4C2] flex items-center justify-center gap-2"
              >
                <ListTodo className="w-4 h-4 text-[#72B0AB]" />
                <span>My Daily Tasks &amp; Checklist</span>
                {dailyTasks.length > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full text-[9px] font-mono bg-[#72B0AB] text-[#053229] font-bold">
                    {dailyTasks.filter((t) => t.is_completed).length}/{dailyTasks.length}
                  </span>
                )}
              </button>

              {!isCEO && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      handleOpenLedger();
                      setMobileMenuOpen(false);
                    }}
                    className="p-2 rounded-xl bg-[#355E58]/50 border border-[#A78D78]/30 text-xs font-bold text-[#E1D4C2] flex items-center justify-center gap-1.5"
                  >
                    <FileText className="w-3.5 h-3.5 text-[#72B0AB]" />
                    <span>My Leave Ledger</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleOpenApply();
                      setMobileMenuOpen(false);
                    }}
                    className="p-2 rounded-xl bg-[#72B0AB] text-[#053229] text-xs font-black flex items-center justify-center gap-1.5"
                  >
                    <CalendarDays className="w-3.5 h-3.5" />
                    <span>Apply Leave</span>
                  </button>
                </>
              )}
            </div>

            <nav className="space-y-1">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const isActive = pathname === item.href;

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`w-full px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-2.5 transition-all ${
                      isActive
                        ? 'bg-[#355E58] text-[#E1D4C2] border border-[#A78D78]/40'
                        : 'text-[#E1D4C2]/70 hover:bg-[#355E58]/30 hover:text-[#E1D4C2]'
                    }`}
                  >
                    <Icon className={`w-4 h-4 ${isActive ? 'text-[#72B0AB]' : 'text-[#A78D78]'}`} />
                    <span>{item.name}</span>
                  </Link>
                );
              })}
            </nav>

            {/* Mobile Drawer Settings & About Actions */}
            <div className="pt-2 border-t border-[#A78D78]/20 grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  openSettings();
                }}
                className="p-2 rounded-xl bg-[#355E58]/40 border border-[#A78D78]/30 text-xs font-bold text-[#E1D4C2] flex items-center justify-center gap-1.5 hover:bg-[#355E58] transition-colors"
              >
                <Palette className="w-3.5 h-3.5 text-[#72B0AB]" />
                <span>Theme</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setIsSecurityModalOpen(true);
                }}
                className="p-2 rounded-xl bg-[#355E58]/40 border border-[#A78D78]/30 text-xs font-bold text-[#E1D4C2] flex items-center justify-center gap-1.5 hover:bg-[#355E58] transition-colors"
              >
                <Lock className="w-3.5 h-3.5 text-[#72B0AB]" />
                <span>Security</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  openAbout();
                }}
                className="p-2 rounded-xl bg-[#355E58]/40 border border-[#A78D78]/30 text-xs font-bold text-[#E1D4C2] flex items-center justify-center gap-1.5 hover:bg-[#355E58] transition-colors"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#72B0AB]" />
                <span>About</span>
              </button>
            </div>
          </div>
        )}
      </header>

      {!isCEO && (
        <EmployeeNotificationCenter
          isOpen={isNotificationOpen}
          onClose={() => setIsNotificationOpen(false)}
          notifications={notifications}
          onMarkAllAsRead={handleMarkAllAsRead}
          onOpenLeavePortal={handleOpenLedger}
        />
      )}

      <ApplyLeaveModal
        isOpen={isLeaveModalOpen}
        onClose={() => setIsLeaveModalOpen(false)}
        initialTab={leaveModalTab}
        onSubmitted={() => {
          fetchUserNotifications();
        }}
      />

      <DailyTasksModal
        isOpen={isDailyTasksOpen}
        onClose={() => setIsDailyTasksOpen(false)}
        tasks={dailyTasks}
        userName={user?.full_name || 'Staff Member'}
        department={user?.department || 'studio'}
        userId={user?.id || ''}
        onTasksUpdated={fetchDailyTasks}
      />

      <ThemeSettingsModal />
      <AboutSystemModal />
      <SecuritySettingsModal
        isOpen={isSecurityModalOpen}
        onClose={() => setIsSecurityModalOpen(false)}
      />
    </>
  );
}