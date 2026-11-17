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
  Command,
  Clock,
  Sun,
  Moon,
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
  const { themeMode, toggleThemeMode, openSettings } = useTheme();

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
  const isDarkGlass = themeMode === 'dark';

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
    <header className="sticky top-3 z-40 mx-3 mt-3 h-16 rounded-2xl glass-card-static text-[#053229] dark:text-[#E1D4C2] px-3 sm:px-5 flex items-center justify-between gap-3">
      {/* Left: Mobile hamburger & Global Project Switcher */}
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={onToggleMobileMenu}
          className="md:hidden p-2 rounded-xl skeuo-well text-[#053229] dark:text-[#E1D4C2] hover:opacity-80 cursor-pointer"
          aria-label="Toggle navigation menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        <Suspense fallback={null}>
          <GlobalProjectSwitcher />
        </Suspense>
      </div>

      {/* Center: Recessed Skeuomorphic Ctrl+K Command Palette Trigger */}
      <div className="flex-1 max-w-md mx-2 hidden sm:block">
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="w-full flex items-center justify-between px-3.5 py-1.5 rounded-xl skeuo-well text-[#355E58] dark:text-[#BCDDDC]/75 hover:text-[#053229] dark:hover:text-white transition-all text-xs font-medium cursor-pointer group"
        >
          <div className="flex items-center gap-2.5 truncate">
            <Search className="w-4 h-4 text-[#355E58] dark:text-[#10b981]/80 group-hover:text-[#053229] dark:group-hover:text-[#10b981] transition-colors" />
            <span className="truncate">Search projects, workspaces &amp; actions...</span>
          </div>
          <kbd className="inline-flex items-center gap-0.5 px-2 py-0.5 text-[10px] font-mono font-bold text-[#053229] dark:text-[#E1D4C2] bg-white/85 dark:bg-white/10 border border-[#053229]/10 dark:border-white/15 rounded-md shadow-2xs">
            <Command className="w-2.5 h-2.5" /> K
          </kbd>
        </button>
      </div>

      {/* Live Ticking IST Clock Pill */}
      <div className="hidden xl:flex items-center gap-2 px-3 py-1.5 rounded-xl skeuo-well font-mono text-xs">
        <Clock className="w-3.5 h-3.5 text-[#10b981] animate-pulse" />
        <span className="font-bold text-[#053229] dark:text-[#E1D4C2]">
          {istClock || '09:30:00 AM'} <span className="text-[10px] text-[#10b981]">IST</span>
        </span>
        <span className="text-[10px] text-[#355E58]/70 dark:text-[#BCDDDC]/60 border-l border-[#053229]/15 dark:border-white/15 pl-2">
          09:30 AM – 06:30 PM
        </span>
      </div>

      {/* Right Controls: Theme Switcher, Actions, Notifications & Profile Avatar */}
      <div className="flex items-center gap-1.5 sm:gap-2">
        {/* Mobile Search Icon */}
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="sm:hidden p-2 rounded-xl skeuo-well text-[#053229] dark:text-[#E1D4C2] cursor-pointer"
          title="Search (Ctrl + K)"
        >
          <Search className="w-4 h-4" />
        </button>

        {/* 1-Click Dark Obsidian Glass / Frosted Pearl Theme Switcher */}
        <button
          type="button"
          onClick={() => toggleThemeMode()}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer skeuo-btn border transition-all ${
            isDarkGlass
              ? 'bg-gradient-to-r from-[#053229] to-[#0a4a3c] text-[#E1D4C2] border-[#10b981]/35 shadow-[0_0_16px_rgba(16,185,129,0.22)]'
              : 'bg-white/85 text-[#053229] border-white hover:bg-white'
          }`}
          title={isDarkGlass ? 'Switch to Frosted Studio Pearl Glass' : 'Switch to Dark Obsidian Emerald Glass'}
        >
          {isDarkGlass ? (
            <>
              <Sun className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden lg:inline font-mono text-[11px]">Pearl</span>
            </>
          ) : (
            <>
              <Moon className="w-3.5 h-3.5 text-[#053229]" />
              <span className="hidden lg:inline font-mono text-[11px]">Obsidian</span>
            </>
          )}
        </button>

        {/* Overtime Active Indicator */}
        {isOvertimeActive && (
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-purple-500/15 border border-purple-400/40 text-purple-800 dark:text-purple-200 text-[11px] font-mono font-bold shadow-[0_0_14px_rgba(168,85,247,0.2)]">
            <span className="w-2 h-2 rounded-full bg-purple-500 animate-ping inline-block" />
            <span className="hidden sm:inline">OT Active</span>
          </div>
        )}

        {/* Daily Tasks Launcher */}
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
            <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping inline-block" title="Reminder: Please log daily tasks" />
          ) : null}
        </button>

        {/* My Schedule & Attendance Launcher */}
        {onOpenPersonalCalendar && (
          <button
            type="button"
            onClick={onOpenPersonalCalendar}
            className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl border border-white/80 dark:border-white/15 bg-white/75 dark:bg-white/10 hover:bg-white dark:hover:bg-white/15 text-[#053229] dark:text-[#E1D4C2] transition-all text-xs font-semibold cursor-pointer skeuo-btn"
            title="My Attendance, Check-In/Out & Delegated Duties Calendar"
          >
            <CalendarDays className="w-4 h-4 text-[#053229] dark:text-[#10b981]" />
            <span className="hidden sm:inline">My Schedule</span>
          </button>
        )}

        {/* Glowing Notification Bell */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setIsNotificationOpen(!isNotificationOpen)}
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
            onOpenLeavePortal={onOpenLeaveModal}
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
            <div className="absolute right-0 top-full mt-2 w-64 glass-panel rounded-2xl shadow-2xl z-50 p-2 animate-in fade-in slide-in-from-top-1 duration-150">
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
                    <span>My Schedule &amp; Attendance</span>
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
                  <span>Leave Quota &amp; History</span>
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
                  <span>Appearance &amp; Glass Themes</span>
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
                  <span>Security &amp; Passwords</span>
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
