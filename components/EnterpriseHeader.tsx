'use client';

import React, { useState, useRef, useEffect, Suspense } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { getISTNow } from '@/lib/shiftGovernance';
import {
  Menu,
  Search,
  Bell,
  ListTodo,
  CalendarDays,
  Palette,
  ShieldCheck,
  LogOut,
  ChevronDown,
  User,
  Sparkles,
  Command,
  Clock,
} from 'lucide-react';
import GlobalProjectSwitcher from './GlobalProjectSwitcher';
import EmployeeNotificationCenter, {
  EmployeeLeaveNotification,
} from './EmployeeNotificationCenter';

interface EnterpriseHeaderProps {
  onToggleMobileMenu: () => void;
  onOpenCommandPalette: () => void;
  onOpenLeaveModal: () => void;
  onOpenDailyTasks: () => void;
  notifications: EmployeeLeaveNotification[];
  onMarkAllNotificationsRead: () => void;
  activeDailyTasksCount: number;
  isOvertimeActive: boolean;
  onOpenSecurityModal: () => void;
  onOpenPersonalCalendar?: () => void;
}

export default function EnterpriseHeader({
  onToggleMobileMenu,
  onOpenCommandPalette,
  onOpenLeaveModal,
  onOpenDailyTasks,
  notifications,
  onMarkAllNotificationsRead,
  activeDailyTasksCount,
  isOvertimeActive,
  onOpenSecurityModal,
  onOpenPersonalCalendar,
}: EnterpriseHeaderProps) {
  const { user, signOut } = useAuth();
  const { openSettings } = useTheme();

  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [isNotificationOpen, setIsNotificationOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement>(null);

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

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setIsProfileMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <header className="sticky top-0 z-40 h-16 bg-white/90 dark:bg-[#0c1815]/90 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 text-slate-800 dark:text-slate-100 px-3 sm:px-6 flex items-center justify-between gap-3 shadow-2xs transition-colors">
      {/* Left: Mobile hamburger & Global Project Switcher */}
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={onToggleMobileMenu}
          className="md:hidden p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          aria-label="Toggle navigation menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        <Suspense fallback={null}>
          <GlobalProjectSwitcher />
        </Suspense>
      </div>

      {/* Center: Universal Search Bar with Ctrl+K shortcut */}
      <div className="flex-1 max-w-md mx-2 hidden sm:block">
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="w-full flex items-center justify-between px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-all text-xs font-medium cursor-pointer shadow-2xs group"
        >
          <div className="flex items-center gap-2.5 truncate">
            <Search className="w-4 h-4 text-slate-400 group-hover:text-[#053229] dark:group-hover:text-[#72B0AB] transition-colors" />
            <span className="truncate">Search projects, workspaces & actions...</span>
          </div>
          <kbd className="inline-flex items-center gap-0.5 px-2 py-0.5 text-[10px] font-mono font-bold text-slate-500 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md shadow-2xs">
            <Command className="w-2.5 h-2.5" /> K
          </kbd>
        </button>
      </div>

      {/* Live IST Shift Clock Widget */}
      <div className="hidden xl:flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 shadow-2xs font-mono text-xs">
        <Clock className="w-3.5 h-3.5 text-[#72B0AB] animate-pulse" />
        <span className="font-bold text-[#053229] dark:text-[#E1D4C2]">
          {istClock || '09:30:00 AM'} <span className="text-[10px] text-[#72B0AB]">IST</span>
        </span>
        <span className="text-[10px] text-slate-400 border-l border-slate-200 dark:border-slate-700 pl-2">
          Shift: 09:30 AM – 06:30 PM
        </span>
      </div>

      {/* Right Controls: Actions, Notifications & Profile Avatar */}
      <div className="flex items-center gap-1.5 sm:gap-2">
        {/* Mobile Search Icon */}
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="sm:hidden p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          title="Search (Ctrl + K)"
        >
          <Search className="w-4 h-4" />
        </button>

        {/* Overtime Active Indicator */}
        {isOvertimeActive && (
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-purple-100 dark:bg-purple-950/70 border border-purple-300 dark:border-purple-800 text-purple-800 dark:text-purple-300 text-[11px] font-mono font-bold shadow-2xs">
            <span className="w-2 h-2 rounded-full bg-purple-500 animate-ping inline-block" />
            <span className="hidden sm:inline">OT Active</span>
          </div>
        )}

        {/* Daily Tasks Launcher with Advisory Warning Indicator */}
        <button
          type="button"
          onClick={onOpenDailyTasks}
          className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer shadow-2xs transition-all ${
            activeDailyTasksCount === 0 && new Date().getDay() !== 0
              ? 'border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/40 text-amber-900 dark:text-amber-300 hover:bg-amber-100'
              : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
          }`}
          title={
            activeDailyTasksCount === 0 && new Date().getDay() !== 0
              ? 'Daily Tasks Reminder: 0 tasks logged today. Please fill in your daily tasks to avoid a compliance warning.'
              : 'Daily Focus Tasks'
          }
        >
          <ListTodo className="w-4 h-4 text-[#053229] dark:text-[#72B0AB]" />
          <span className="hidden sm:inline">Tasks</span>
          {activeDailyTasksCount > 0 ? (
            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold bg-[#053229] text-[#E1D4C2] dark:bg-[#72B0AB] dark:text-[#053229]">
              {activeDailyTasksCount}
            </span>
          ) : new Date().getDay() !== 0 ? (
            <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping inline-block" title="Reminder: Please log daily tasks" />
          ) : null}
        </button>

        {/* My Schedule & Attendance Launcher */}
        {onOpenPersonalCalendar && (
          <button
            type="button"
            onClick={onOpenPersonalCalendar}
            className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition-all text-xs font-semibold cursor-pointer shadow-2xs"
            title="My Attendance, Check-In/Out & Delegated Duties Calendar"
          >
            <CalendarDays className="w-4 h-4 text-[#053229] dark:text-[#72B0AB]" />
            <span className="hidden sm:inline">My Schedule</span>
          </button>
        )}

        {/* Notification Bell */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setIsNotificationOpen(!isNotificationOpen)}
            className={`relative p-2 rounded-xl border text-xs font-bold transition-all flex items-center justify-center cursor-pointer shadow-2xs ${
              isNotificationOpen
                ? 'bg-slate-100 dark:bg-slate-800 text-[#053229] dark:text-[#72B0AB] border-slate-300 dark:border-slate-700'
                : unreadCount > 0
                ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-600 border-rose-200 dark:border-rose-900'
                : 'bg-slate-50 dark:bg-slate-900/60 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100'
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
            onOpenLeavePortal={onOpenLeaveModal}
          />
        </div>

        {/* User Profile Avatar & Menu */}
        <div className="relative" ref={profileMenuRef}>
          <button
            type="button"
            onClick={() => setIsProfileMenuOpen(!isProfileMenuOpen)}
            className="flex items-center gap-2 p-1 pl-1.5 sm:pr-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 transition-all cursor-pointer shadow-2xs"
          >
            <div className="w-7 h-7 rounded-lg bg-[#053229] text-[#72B0AB] flex items-center justify-center font-bold text-xs shadow-xs">
              {(user?.full_name || 'U').charAt(0).toUpperCase()}
            </div>
            <div className="text-left hidden lg:block leading-tight">
              <span className="block text-xs font-bold text-slate-800 dark:text-slate-200 truncate max-w-[100px]">
                {user?.full_name || 'Employee'}
              </span>
              <span className="block text-[9px] font-mono uppercase text-slate-400 dark:text-slate-500 truncate">
                {user?.department?.replace('_', ' ') || 'Staff'}
              </span>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 hidden sm:block" />
          </button>

          {/* Profile Menu Dropdown */}
          {isProfileMenuOpen && (
            <div className="absolute right-0 top-full mt-2 w-64 bg-white dark:bg-[#0c1815] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl z-50 p-2 animate-in fade-in slide-in-from-top-1 duration-150">
              <div className="px-3 py-2.5 border-b border-slate-100 dark:border-slate-800">
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                  {user?.full_name || 'Studio Member'}
                </div>
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {user?.email}
                </div>
                <div className="inline-block mt-1 px-2 py-0.5 rounded-md text-[9px] font-mono uppercase font-bold bg-[#053229]/10 text-[#053229] dark:bg-[#72B0AB]/20 dark:text-[#72B0AB]">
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
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <CalendarDays className="w-3.5 h-3.5 text-[#053229] dark:text-[#72B0AB]" />
                    <span>My Schedule &amp; Attendance</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setIsProfileMenuOpen(false);
                    onOpenLeaveModal();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <CalendarDays className="w-3.5 h-3.5 text-[#053229] dark:text-[#72B0AB]" />
                  <span>Leave Quota & History</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsProfileMenuOpen(false);
                    openSettings();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <Palette className="w-3.5 h-3.5 text-[#053229] dark:text-[#72B0AB]" />
                  <span>Appearance & Themes</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsProfileMenuOpen(false);
                    onOpenSecurityModal();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-[#053229] dark:text-[#72B0AB]" />
                  <span>Security & Passwords</span>
                </button>
              </div>

              <div className="pt-1 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setIsProfileMenuOpen(false);
                    signOut();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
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
