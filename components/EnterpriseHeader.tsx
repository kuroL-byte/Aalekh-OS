'use client';

import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { getISTNow } from '@/lib/shiftGovernance';
import { isExecutiveRole } from '@/lib/projectAccess';
import { FEATURE_FLAGS } from '@/lib/featureFlags';
import {
  Menu,
  Bell,
  ListTodo,
  CalendarDays,
  Palette,
  ShieldCheck,
  LogOut,
  ChevronDown,
  Clock,
  Sun,
  Moon,
  MessageSquare,
  StickyNote,
} from 'lucide-react';
import EmployeeNotificationCenter, {
  EmployeeLeaveNotification,
} from './EmployeeNotificationCenter';

interface EnterpriseHeaderProps {
  onToggleMobileMenu?: () => void;
  onOpenCommandPalette?: () => void;
  onOpenLeaveModal: (tab?: 'apply' | 'history' | 'delegated') => void;
  onOpenDailyTasks: () => void;
  notifications: EmployeeLeaveNotification[];
  onMarkAllNotificationsRead: () => void;
  onNotificationClick?: (notif: EmployeeLeaveNotification) => void;
  onRespondDelegation?: (leaveId: string, decision: 'accepted' | 'declined') => Promise<void> | void;
  activeDailyTasksCount: number;
  isOvertimeActive: boolean;
  onOpenSecurityModal: () => void;
  onOpenPersonalCalendar?: () => void;
  onOpenProjectChat?: () => void;
}

export default function EnterpriseHeader({
  onToggleMobileMenu,
  onOpenLeaveModal,
  onOpenDailyTasks,
  notifications,
  onMarkAllNotificationsRead,
  onNotificationClick,
  onRespondDelegation,
  activeDailyTasksCount,
  isOvertimeActive,
  onOpenSecurityModal,
  onOpenPersonalCalendar,
  onOpenProjectChat,
}: EnterpriseHeaderProps) {
  const { user, signOut } = useAuth();
  const { themeMode, toggleThemeMode, openSettings } = useTheme();
  const pathname = usePathname();

  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [isNotificationOpen, setIsNotificationOpen] = useState(false);
  const [isCompactNavOpen, setIsCompactNavOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement>(null);
  const compactNavRef = useRef<HTMLDivElement>(null);

  const userDept = (user?.department || '').toLowerCase().trim();
  const isFinanceDept = userDept === 'finance';
  const isExec = isExecutiveRole(user?.department, user?.role_title, user?.designation, user?.email, user?.full_name);

  const headerNavPills = isExec
    ? [
        ...(FEATURE_FLAGS.ENABLE_EXECUTIVE_DASHBOARD
          ? [{ label: 'Overview', href: '/executive/dashboard' }]
          : []),
        { label: 'Matrix', href: '/dashboard' },
        { label: 'IT Hub', href: '/it' },
        { label: 'Site', href: '/site' },
        { label: 'Arch', href: '/architecture' },
        { label: 'Proc', href: '/procurement' },
        { label: 'HR', href: '/hr' },
        { label: 'Finance', href: '/finance' },
        { label: 'Notes', href: '/notes' },
      ]
    : [];

  // Live 1-second ticking clock in Indian Standard Time (Asia/Kolkata)
  const [istClock, setIstClock] = useState<string>('');

  useEffect(() => {
    const updateClock = () => {
      setIstClock(getISTNow().timeStr);
    };
    updateClock();
    const interval = setInterval(updateClock, 1000);
    return () => clearInterval(interval);
  }, []);

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const isDarkGlass = themeMode === 'midnight-glass';

  const themeToggleButton = (
    <button
      type="button"
      onClick={() => toggleThemeMode()}
      className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer skeuo-btn border transition-all ${
        isDarkGlass
          ? 'bg-gradient-to-r from-[#0f172a] via-[#172554]/80 to-[#064e3b]/70 text-slate-100 border-[#38bdf8]/35 shadow-[0_0_16px_rgba(56,189,248,0.22)]'
          : 'bg-white/90 text-[#053229] border-white hover:bg-white shadow-xs'
      }`}
      title={
        isDarkGlass
          ? 'Switch to Frosted Studio Pearl Light'
          : 'Switch to Midnight Cobalt & Emerald Glass'
      }
    >
      {isDarkGlass ? (
        <>
          <Moon className="w-3.5 h-3.5 text-[#38bdf8]" />
          <span className="hidden lg:inline font-mono text-[11px]">Midnight Glass</span>
        </>
      ) : (
        <>
          <Sun className="w-3.5 h-3.5 text-amber-500" />
          <span className="hidden lg:inline font-mono text-[11px]">Frosted Light</span>
        </>
      )}
    </button>
  );

  const dailyTasksButton = (
    <button
      type="button"
      onClick={onOpenDailyTasks}
      className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer skeuo-btn transition-all ${
        activeDailyTasksCount === 0 && new Date().getDay() !== 0
          ? 'border-amber-400/50 bg-amber-50/85 dark:bg-amber-500/15 text-amber-900 dark:text-amber-300'
          : 'border-white/80 dark:border-white/15 bg-white/75 dark:bg-white/10 text-[#053229] dark:text-[#E1D4C2] hover:bg-white dark:hover:bg-white/15'
      }`}
      title={
        activeDailyTasksCount === 0 && new Date().getDay() !== 0
          ? 'Daily Tasks Reminder: 0 tasks logged today.'
          : 'Daily Focus Tasks'
      }
    >
      <ListTodo className="w-4 h-4 text-[#053229] dark:text-[#10b981]" />
      <span className="hidden sm:inline">Tasks</span>
      {activeDailyTasksCount > 0 ? (
        <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold bg-[#053229] text-[#E1D4C2] dark:bg-[#10b981] dark:text-[#031410]">
          {activeDailyTasksCount}
        </span>
      ) : new Date().getDay() !== 0 ? (
        <span
          className="w-2 h-2 rounded-full bg-amber-500 animate-ping inline-block"
          title="Reminder: Please log daily tasks"
        />
      ) : null}
    </button>
  );

  const myScheduleButton = onOpenPersonalCalendar ? (
    <button
      type="button"
      onClick={onOpenPersonalCalendar}
      className="hidden sm:flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl border border-white/80 dark:border-white/15 bg-white/75 dark:bg-white/10 hover:bg-white dark:hover:bg-white/15 text-[#053229] dark:text-[#E1D4C2] transition-all text-xs font-semibold cursor-pointer skeuo-btn"
      title="My Attendance, Check-In/Out & Delegated Duties Calendar"
    >
      <CalendarDays className="w-4 h-4 text-[#053229] dark:text-[#10b981]" />
      <span className="hidden md:inline">My Schedule</span>
    </button>
  ) : null;

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setIsProfileMenuOpen(false);
      }
      if (compactNavRef.current && !compactNavRef.current.contains(e.target as Node)) {
        setIsCompactNavOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <header className="print:hidden sticky top-[max(0.5rem,env(safe-area-inset-top))] sm:top-3 z-40 mx-2 sm:mx-3 mt-2 sm:mt-3 pt-[env(safe-area-inset-top)] sm:pt-2 min-h-13 sm:min-h-14 py-1.5 sm:py-2 rounded-2xl glass-card-static text-slate-900 dark:text-slate-100 px-2.5 sm:px-5 flex items-center justify-between gap-1.5 sm:gap-3">
      {/* Left: Blank space for staff, Department Switcher Navbar strictly for CEO / Executive */}
      <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 flex-1">
        {(isExec || onOpenPersonalCalendar || onOpenProjectChat) && (
          <div className={`relative ${isExec ? 'lg:hidden' : 'sm:hidden'}`} ref={compactNavRef}>
            <button
              type="button"
              onClick={() => setIsCompactNavOpen((prev) => !prev)}
              className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 p-2 rounded-xl skeuo-well text-slate-700 dark:text-slate-200 hover:opacity-80 cursor-pointer flex items-center justify-center"
              aria-label="Toggle workspace navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            {isCompactNavOpen && (
              <div className="absolute left-0 top-full mt-2 w-64 max-w-[calc(100vw-1.5rem)] max-h-[calc(100dvh-5.5rem)] overflow-y-auto rounded-2xl bg-white/95 dark:bg-[#0b1329]/95 backdrop-blur-2xl border border-slate-200/90 dark:border-sky-400/25 shadow-2xl z-[120] p-2 space-y-1">
                <div className="px-3 py-1.5 mb-1 border-b border-slate-200/70 dark:border-white/10 flex items-center justify-between text-[11px] font-mono">
                  <span className="flex items-center gap-1.5 font-bold text-slate-700 dark:text-slate-200">
                    <Clock className="w-3.5 h-3.5 text-[#10b981]" />
                    {istClock || '09:30:00 AM'} IST
                  </span>
                </div>

                {isExec &&
                  headerNavPills.map((pill) => {
                    const active =
                      pathname === pill.href ||
                      (pill.href !== '/dashboard' && pathname.startsWith(pill.href));
                    return (
                      <Link
                        key={pill.href}
                        href={pill.href}
                        onClick={() => setIsCompactNavOpen(false)}
                        className={`block px-3 py-2 rounded-xl text-xs font-bold transition-colors ${
                          active
                            ? 'bg-[#053229] text-white dark:bg-[#38bdf8]/20 dark:text-white'
                            : 'text-slate-700 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10'
                        }`}
                      >
                        {pill.label}
                      </Link>
                    );
                  })}

                <div className={`${isExec ? 'pt-1.5 mt-1.5 border-t border-slate-200/70 dark:border-white/10' : ''} space-y-1 sm:hidden`}>
                  <Link
                    href="/notes"
                    onClick={() => setIsCompactNavOpen(false)}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold text-[#053229] dark:text-[#2DBE8C] hover:bg-black/5 dark:hover:bg-white/10"
                  >
                    <StickyNote className="w-3.5 h-3.5" />
                    <span>Notes</span>
                  </Link>
                  {onOpenPersonalCalendar && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsCompactNavOpen(false);
                        onOpenPersonalCalendar();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                    >
                      <CalendarDays className="w-3.5 h-3.5 text-[#10b981]" />
                      <span>My Schedule</span>
                    </button>
                  )}
                  {onOpenProjectChat && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsCompactNavOpen(false);
                        onOpenProjectChat();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold text-sky-700 dark:text-sky-300 hover:bg-sky-500/10 cursor-pointer"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Project Chat Rooms</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Horizontal Glass Pill Nav for Executives; Theme + Tasks + Schedule on Left for Employees */}
        {isExec ? (
          <nav
            aria-label="Workspace Switcher"
            className="hidden lg:flex items-center gap-1 p-1 rounded-full glass-pill-nav"
          >
            {headerNavPills.map((pill) => {
              const active =
                pathname === pill.href ||
                (pill.href !== '/dashboard' && pathname.startsWith(pill.href));
              return (
                <Link
                  key={pill.href}
                  href={pill.href}
                  className={`px-3 py-1 rounded-full text-[11px] font-bold tracking-wide transition-all cursor-pointer ${
                    active
                      ? 'bg-white text-[#053229] shadow-sm dark:bg-[#38bdf8]/20 dark:text-white dark:border dark:border-[#38bdf8]/40 dark:shadow-[0_0_14px_rgba(56,189,248,0.28)]'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {pill.label}
                </Link>
              );
            })}
          </nav>
        ) : (
          <div className="flex items-center gap-1.5 sm:gap-2">
            {themeToggleButton}
            {dailyTasksButton}
            {myScheduleButton}
            <Link
              href="/notes"
              className={`hidden sm:flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer skeuo-btn transition-all ${
                pathname === '/notes'
                  ? 'bg-[#053229] text-white border-[#1FA37A]/50'
                  : 'border-white/80 dark:border-white/15 bg-white/75 dark:bg-white/10 hover:bg-white dark:hover:bg-white/15 text-[#053229] dark:text-[#E1D4C2]'
              }`}
              title="Studio Notes & Documentation"
            >
              <StickyNote className="w-4 h-4 text-[#1FA37A]" />
              <span className="hidden md:inline">Notes</span>
            </Link>
          </div>
        )}
      </div>

      {/* Center: Live Ticking Time Only Pill */}
      <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-xl skeuo-well font-mono text-xs shrink-0">
        <Clock className="w-3.5 h-3.5 text-[#10b981] animate-pulse" />
        <span className="font-bold text-slate-800 dark:text-slate-100">
          {istClock || '09:30:00 AM'} <span className="text-[10px] text-[#38bdf8]">IST</span>
        </span>
      </div>

      {/* Right Controls: Executive actions (for CEO), Chat, Notifications & Profile Avatar */}
      <div className="flex items-center gap-1.5 sm:gap-2 flex-1 justify-end">

        {/* Executive-only right-side placement (for Employees these sit on the Left) */}
        {isExec && themeToggleButton}

        {/* Overtime Active Indicator */}
        {isOvertimeActive && (
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-purple-500/15 border border-purple-400/40 text-purple-800 dark:text-purple-200 text-[11px] font-mono font-bold shadow-[0_0_14px_rgba(168,85,247,0.2)]">
            <span className="w-2 h-2 rounded-full bg-purple-500 animate-ping inline-block" />
            <span className="hidden sm:inline">OT Active</span>
          </div>
        )}

        {isExec && dailyTasksButton}
        {isExec && myScheduleButton}

        {/* Assigned Project Chat Rooms Launcher */}
        {onOpenProjectChat && (
          <button
            type="button"
            onClick={onOpenProjectChat}
            className="hidden sm:flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl border border-sky-400/40 bg-gradient-to-r from-[#0f172a] via-[#1e3a8a] to-[#0d9488] text-white hover:brightness-110 transition-all text-xs font-bold cursor-pointer skeuo-btn shadow-xs"
            title="Open Team Chat Room for your assigned projects"
          >
            <MessageSquare className="w-3.5 h-3.5 text-[#38bdf8]" />
            <span className="hidden md:inline">💬 Chat</span>
          </button>
        )}

        {/* Glowing Notification Bell */}
        <div className="relative">
          <button
            type="button"
            data-notification-bell="true"
            onClick={() => setIsNotificationOpen((prev) => !prev)}
            className={`relative p-2 rounded-xl border text-xs font-bold transition-all flex items-center justify-center cursor-pointer skeuo-btn ${
              unreadCount > 0
                ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-400/50 shadow-[0_0_16px_rgba(244,63,94,0.3)]'
                : isNotificationOpen
                ? 'bg-[#053229] text-[#E1D4C2] border-[#10b981]/50 shadow-[0_0_16px_rgba(16,185,129,0.25)]'
                : 'bg-white/75 dark:bg-white/10 text-[#053229] dark:text-[#10b981] border-white/80 dark:border-white/15 hover:bg-white dark:hover:bg-white/15'
            }`}
            title="Leave Decisions & Governance Notifications"
          >
            <Bell className={`w-4 h-4 ${unreadCount > 0 ? 'text-rose-500 animate-bounce' : ''}`} />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 px-1.5 py-0.2 rounded-full text-[9px] font-mono font-black bg-rose-500 text-white shadow-xs">
                {unreadCount}
              </span>
            )}
          </button>

          <EmployeeNotificationCenter
            isOpen={isNotificationOpen}
            onClose={() => setIsNotificationOpen(false)}
            notifications={notifications}
            onMarkAllAsRead={onMarkAllNotificationsRead}
            onNotificationClick={onNotificationClick}
            onOpenLeavePortal={onOpenLeaveModal}
            onRespondDelegation={onRespondDelegation}
          />
        </div>

        {/* User Profile Avatar & Menu */}
        <div className="relative" ref={profileMenuRef}>
          <button
            type="button"
            onClick={() => setIsProfileMenuOpen(!isProfileMenuOpen)}
            className="flex items-center gap-2 p-1 pl-1.5 sm:pr-2.5 rounded-xl border border-white/80 dark:border-white/15 bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/15 transition-all cursor-pointer skeuo-btn"
          >
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#053229] to-[#10b981] text-white flex items-center justify-center font-bold text-xs shadow-xs">
              {(user?.full_name || 'U').charAt(0).toUpperCase()}
            </div>
            <div className="text-left hidden lg:block leading-tight">
              <span className="block text-xs font-bold text-[#053229] dark:text-white truncate max-w-[100px]">
                {user?.full_name || 'Employee'}
              </span>
              <span className="block text-[9px] font-mono uppercase text-[#355E58] dark:text-[#10b981] truncate">
                {user?.department?.replace('_', ' ') || 'Staff'}
              </span>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-[#355E58] dark:text-[#BCDDDC] hidden sm:block" />
          </button>

          {/* Profile Menu Dropdown */}
          {isProfileMenuOpen && (
            <div className="absolute right-0 top-full mt-2 w-64 rounded-2xl bg-white/95 dark:bg-[#0b1329]/95 backdrop-blur-2xl border border-slate-200/90 dark:border-sky-400/25 shadow-2xl z-[120] p-2">
              <div className="px-3 py-2.5 border-b border-[#053229]/10 dark:border-white/10">
                <div className="text-xs font-bold text-[#053229] dark:text-white truncate">
                  {user?.full_name || 'Studio Member'}
                </div>
                <div className="text-[11px] font-mono text-[#355E58] dark:text-[#BCDDDC]/70 truncate mt-0.5">
                  {user?.email}
                </div>
                <div className="inline-block mt-1 px-2 py-0.5 rounded-md text-[9px] font-mono uppercase font-bold bg-[#053229]/10 text-[#053229] dark:bg-[#10b981]/20 dark:text-[#10b981]">
                  {user?.department?.replace('_', ' ') || 'Team'} • {user?.designation || 'Staff'}
                </div>
              </div>

              <div className="py-1 space-y-0.5">
                {onOpenPersonalCalendar && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsProfileMenuOpen(false);
                      onOpenPersonalCalendar();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-[#053229] dark:text-[#E1D4C2] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <CalendarDays className="w-3.5 h-3.5 text-[#053229] dark:text-[#10b981]" />
                    <span>My Schedule</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setIsProfileMenuOpen(false);
                    onOpenLeaveModal();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-[#053229] dark:text-[#E1D4C2] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <CalendarDays className="w-3.5 h-3.5 text-[#053229] dark:text-[#10b981]" />
                  <span>Leave Application</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsProfileMenuOpen(false);
                    openSettings();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-[#053229] dark:text-[#E1D4C2] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <Palette className="w-3.5 h-3.5 text-[#053229] dark:text-[#10b981]" />
                  <span>Appearance</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsProfileMenuOpen(false);
                    onOpenSecurityModal();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-[#053229] dark:text-[#E1D4C2] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-[#053229] dark:text-[#10b981]" />
                  <span>Security</span>
                </button>
              </div>

              <div className="pt-1 border-t border-[#053229]/10 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    setIsProfileMenuOpen(false);
                    signOut();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out Session</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
