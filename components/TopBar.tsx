'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { isExecutiveRole } from '@/lib/projectAccess';
import EmployeeNotificationCenter, {
  EmployeeLeaveNotification,
} from '@/components/EmployeeNotificationCenter';
import CeoNotificationDrawer from '@/components/CeoNotificationDrawer';
import {
  Bell,
  CalendarDays,
  CheckSquare,
  ChevronRight,
  Crown,
  HelpCircle,
  KeyRound,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Search,
  Settings,
  Sparkles,
  Sun,
} from 'lucide-react';

export interface TopBarProps {
  onOpenMobileSidebar: () => void;
  onOpenCommandPalette: () => void;
  onOpenProjectChat: () => void;
  onOpenDailyTasks?: () => void;
  onOpenLeaveModal: (tab?: 'apply' | 'history' | 'delegated') => void;
  onOpenCalendar?: () => void;
  onOpenCeoTokenModal?: () => void;
  ceoTokenBadgeText?: string | null;
  ceoPendingQueueCount?: number;
  onOpenChangePassword: () => void;
  onStartTour?: () => void;
  onOpenSectionHelp?: () => void;
  isSectionHelpOpen?: boolean;
  notifications: EmployeeLeaveNotification[];
  unreadNotificationsCount: number;
  isNotificationOpen: boolean;
  setIsNotificationOpen: React.Dispatch<React.SetStateAction<boolean>>;
  onMarkAllNotificationsRead: () => void;
  onSelectNotification: (notif: EmployeeLeaveNotification) => void;
  onRespondDelegation: (requestId: string, decision: 'accepted' | 'declined') => Promise<void>;
}

const ROUTE_SEGMENT_LABELS: Record<string, string> = {
  dashboard: 'Pipeline Matrix',
  executive: 'Executive',
  pipeline: 'Pipeline Funnel',
  architecture: 'Architecture',
  design: 'Design Studio',
  site: 'Site & Civil',
  dsr: 'Daily Site Reports',
  procurement: 'Procurement',
  finance: 'Finance & Treasury',
  hr: 'HR & People',
  admin: 'Admin & Petty Cash',
  it: 'IT Command',
  notes: 'Notes',
  projects: 'Projects',
  calendar: 'Calendar',
  tasks: 'Daily Tasks',
  assistant: 'Policy Assistant',
};

export default function TopBar({
  onOpenMobileSidebar,
  onOpenCommandPalette,
  onOpenProjectChat,
  onOpenLeaveModal,
  onOpenCeoTokenModal,
  ceoTokenBadgeText,
  ceoPendingQueueCount = 0,
  onOpenChangePassword,
  onStartTour,
  onOpenSectionHelp,
  isSectionHelpOpen = false,
  notifications,
  unreadNotificationsCount,
  isNotificationOpen,
  setIsNotificationOpen,
  onMarkAllNotificationsRead,
  onSelectNotification,
  onRespondDelegation,
}: TopBarProps) {
  const pathname = usePathname() || '/dashboard';
  const router = useRouter();
  const { user, signOut } = useAuth();
  const { themeMode, toggleThemeMode, openSettings } = useTheme();

  const [isAvatarMenuOpen, setIsAvatarMenuOpen] = useState(false);
  const avatarRef = useRef<HTMLDivElement | null>(null);

  const isExec = isExecutiveRole(
    user?.department,
    user?.role_title,
    user?.designation,
    user?.email,
    user?.full_name
  );

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (avatarRef.current && !avatarRef.current.contains(e.target as Node)) {
        setIsAvatarMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const breadcrumbs = useMemo(() => {
    const clean = pathname.split('?')[0].split('/').filter(Boolean);
    if (clean.length === 0) return ['Home'];
    return clean.map((seg, idx) => {
      if (idx === clean.length - 1 && seg.length > 20) return 'Project Space';
      return ROUTE_SEGMENT_LABELS[seg.toLowerCase()] || seg.charAt(0).toUpperCase() + seg.slice(1);
    });
  }, [pathname]);

  const initials = useMemo(() => {
    const name = (user?.full_name || user?.email || 'U').trim();
    const parts = name.split(/\s+/);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return name.slice(0, 2).toUpperCase();
  }, [user?.full_name, user?.email]);

  return (
    <header className="sticky top-0 h-12 shrink-0 w-full glass px-3 md:px-4 flex items-center justify-between gap-3 z-30">
      {/* Left: Mobile/Tablet (<1024px) Hamburger + Breadcrumb */}
      <div className="flex items-center gap-2 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileSidebar}
          className="lg:hidden p-2 -ml-1 rounded-xl text-[var(--text)] hover:bg-black/5 dark:hover:bg-white/10 min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer"
          aria-label="Open navigation menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-1.5 text-xs md:text-[13px] min-w-0 truncate"
        >
          <span className="hidden sm:inline text-[var(--muted)] font-medium">
            Internal Tool
          </span>
          {breadcrumbs.map((crumb, idx) => (
            <React.Fragment key={`${crumb}-${idx}`}>
              <ChevronRight className="hidden sm:inline w-3.5 h-3.5 text-[var(--muted)] shrink-0" />
              <span
                className={`truncate ${
                  idx === breadcrumbs.length - 1
                    ? 'font-semibold text-[var(--text)]'
                    : 'text-[var(--muted)] hidden sm:inline'
                }`}
              >
                {crumb}
              </span>
            </React.Fragment>
          ))}
        </nav>
      </div>

      {/* Right: Search + Chat + Notifications + Avatar (NO clock widget) */}
      <div className="flex items-center gap-1.5 md:gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="h-8 px-2.5 md:px-3 rounded-xl border border-[var(--glass-border)] bg-white/45 dark:bg-white/5 hover:bg-white/75 dark:hover:bg-white/10 text-xs text-[var(--text)] flex items-center gap-2 transition-colors cursor-pointer"
          title="Search workspace (Ctrl+K)"
        >
          <Search className="w-3.5 h-3.5 shrink-0 text-[var(--muted)]" />
          <span className="hidden sm:inline text-[var(--muted)]">Search...</span>
          <kbd className="hidden md:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono rounded border border-[var(--glass-border)] bg-white/60 dark:bg-black/20 text-[var(--muted)]">
            ⌘K
          </kbd>
        </button>

        {onOpenCeoTokenModal && (
          <button
            type="button"
            onClick={onOpenCeoTokenModal}
            className="h-8 px-2.5 rounded-xl border border-amber-400/45 bg-amber-500/12 hover:bg-amber-500/20 text-xs font-bold text-[#053229] dark:text-amber-200 flex items-center gap-1.5 transition-colors cursor-pointer"
            title="Raise or manage Jayesh Sir (CEO) Meeting Tokens (1 active token at a time)"
          >
            <Crown className="w-3.5 h-3.5 text-amber-600 dark:text-amber-300 shrink-0" />
            <span className="hidden md:inline">
              {ceoPendingQueueCount > 0 ? 'CEO Queue' : 'CEO Token'}
            </span>
            {ceoPendingQueueCount > 0 ? (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono font-extrabold bg-amber-500 text-slate-950">
                {ceoPendingQueueCount}
              </span>
            ) : ceoTokenBadgeText ? (
              <span className="px-1.5 py-0.2 rounded-md text-[10px] font-mono font-bold bg-[#053229] text-amber-300">
                {ceoTokenBadgeText}
              </span>
            ) : null}
          </button>
        )}

        <button
          type="button"
          onClick={onOpenProjectChat}
          className="h-8 px-2.5 rounded-xl border border-[var(--glass-border)] bg-white/45 dark:bg-white/5 hover:bg-white/75 dark:hover:bg-white/10 text-xs font-medium text-[var(--text)] flex items-center gap-1.5 transition-colors cursor-pointer"
          title="Open Project Chat Room"
        >
          <MessageSquare className="w-3.5 h-3.5 text-[var(--accent)]" />
          <span className="hidden lg:inline">Chat</span>
        </button>

        {isExec && (
          <CeoNotificationDrawer
            theme={themeMode === 'midnight-glass' ? 'dark' : 'light'}
            onSelectProjectId={(projectId) => {
              router.push(`/dashboard?project=${encodeURIComponent(projectId)}`);
            }}
          />
        )}

        <div className="relative">
          <button
            type="button"
            onClick={() => setIsNotificationOpen((prev) => !prev)}
            className={`relative h-8 min-h-[44px] sm:min-h-[36px] min-w-[44px] sm:min-w-[36px] w-auto px-2.5 rounded-xl border flex items-center justify-center gap-1.5 text-xs font-medium transition-colors cursor-pointer ${
              isNotificationOpen
                ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                : 'border-[var(--glass-border)] bg-white/45 dark:bg-white/5 text-[var(--text)] hover:bg-white/75 dark:hover:bg-white/10'
            }`}
            aria-label="Open notifications"
            title="Inbox & Notifications"
          >
            <Bell className="w-3.5 h-3.5" />
            {unreadNotificationsCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono font-semibold bg-[var(--accent)] text-white">
                {unreadNotificationsCount}
              </span>
            )}
          </button>

          <EmployeeNotificationCenter
            isOpen={isNotificationOpen}
            onClose={() => setIsNotificationOpen(false)}
            notifications={notifications}
            onMarkAllAsRead={onMarkAllNotificationsRead}
            onNotificationClick={onSelectNotification}
            onOpenLeavePortal={(tab) => {
              setIsNotificationOpen(false);
              onOpenLeaveModal(tab || 'history');
            }}
            onRespondDelegation={onRespondDelegation}
          />
        </div>

        {onOpenSectionHelp && (
          <button
            type="button"
            onClick={onOpenSectionHelp}
            className={`min-w-[44px] min-h-[44px] sm:min-h-[36px] sm:h-8 px-2.5 rounded-xl border flex items-center justify-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              isSectionHelpOpen
                ? 'bg-[#053229] text-white border-[#053229] dark:bg-[#1FA37A] dark:text-[#042119] dark:border-[#1FA37A]'
                : 'border-[var(--glass-border)] bg-white/45 dark:bg-white/5 text-[var(--text)] hover:bg-white/75 dark:hover:bg-white/10 hover:border-[#1FA37A]'
            }`}
            aria-label="Open section help guide"
            title="Section Help Guide (?)"
          >
            <HelpCircle className={`w-4 h-4 ${isSectionHelpOpen ? '' : 'text-[#1FA37A]'}`} />
            <span className="hidden xl:inline">Help</span>
          </button>
        )}

        <div className="relative" ref={avatarRef}>
          <button
            type="button"
            onClick={() => setIsAvatarMenuOpen((prev) => !prev)}
            className="h-8 pl-1 pr-2 rounded-xl border border-[var(--glass-border)] bg-white/45 dark:bg-white/5 hover:bg-white/75 dark:hover:bg-white/10 flex items-center gap-2 transition-colors cursor-pointer"
            aria-label="Open user menu"
          >
            <span className="w-6 h-6 rounded-lg bg-[var(--accent)] text-white text-[11px] font-semibold flex items-center justify-center">
              {initials}
            </span>
            <span className="hidden xl:inline text-xs font-medium text-[var(--text)] max-w-[110px] truncate">
              {user?.full_name?.split(' ')[0] || 'Profile'}
            </span>
          </button>

          {isAvatarMenuOpen && (
            <div className="absolute right-0 mt-1.5 w-60 rounded-2xl glass-strong z-50 overflow-hidden text-xs">
              <div className="px-3 py-2.5 border-b border-[var(--glass-border)]">
                <div className="font-semibold text-[var(--text)] truncate">
                  {user?.full_name || 'Studio Member'}
                </div>
                <div className="text-[11px] font-mono text-[var(--muted)] truncate">
                  {user?.email || ''}
                </div>
              </div>

              <div className="p-1.5 space-y-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setIsAvatarMenuOpen(false);
                    router.push('/tasks');
                  }}
                  className="w-full px-2.5 py-2 rounded-xl text-left hover:bg-black/5 dark:hover:bg-white/10 text-[var(--text)] flex items-center gap-2 cursor-pointer"
                >
                  <CheckSquare className="w-3.5 h-3.5 text-[var(--accent)]" />
                  <span>Daily Tasks</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsAvatarMenuOpen(false);
                    router.push('/calendar?mode=personal');
                  }}
                  className="w-full px-2.5 py-2 rounded-xl text-left hover:bg-black/5 dark:hover:bg-white/10 text-[var(--text)] flex items-center gap-2 cursor-pointer"
                >
                  <CalendarDays className="w-3.5 h-3.5 text-[var(--muted)]" />
                  <span>My Schedule</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsAvatarMenuOpen(false);
                    onOpenLeaveModal('apply');
                  }}
                  className="w-full px-2.5 py-2 rounded-xl text-left hover:bg-black/5 dark:hover:bg-white/10 text-[var(--text)] flex items-center gap-2 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[var(--muted)]" />
                  <span>Apply Leave</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsAvatarMenuOpen(false);
                    toggleThemeMode();
                  }}
                  className="w-full px-2.5 py-2 rounded-xl text-left hover:bg-black/5 dark:hover:bg-white/10 text-[var(--text)] flex items-center gap-2 cursor-pointer"
                >
                  {themeMode === 'midnight-glass' ? (
                    <Sun className="w-3.5 h-3.5 text-[var(--muted)]" />
                  ) : (
                    <Moon className="w-3.5 h-3.5 text-[var(--muted)]" />
                  )}
                  <span>
                    {themeMode === 'midnight-glass' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsAvatarMenuOpen(false);
                    openSettings();
                  }}
                  className="w-full px-2.5 py-2 rounded-xl text-left hover:bg-black/5 dark:hover:bg-white/10 text-[var(--text)] flex items-center gap-2 cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5 text-[var(--muted)]" />
                  <span>Display &amp; Accent</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsAvatarMenuOpen(false);
                    onOpenChangePassword();
                  }}
                  className="w-full px-2.5 py-2 rounded-xl text-left hover:bg-black/5 dark:hover:bg-white/10 text-[var(--text)] flex items-center gap-2 cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5 text-[var(--muted)]" />
                  <span>Security &amp; Password</span>
                </button>
                {onStartTour && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsAvatarMenuOpen(false);
                      onStartTour();
                    }}
                    className="w-full px-2.5 py-2 rounded-xl text-left hover:bg-black/5 dark:hover:bg-white/10 text-[var(--text)] flex items-center gap-2 cursor-pointer"
                  >
                    <HelpCircle className="w-3.5 h-3.5 text-[var(--muted)]" />
                    <span>Workspace Tour</span>
                  </button>
                )}
              </div>

              <div className="p-1.5 border-t border-[var(--glass-border)]">
                <button
                  type="button"
                  onClick={() => {
                    setIsAvatarMenuOpen(false);
                    signOut();
                  }}
                  className="w-full px-2.5 py-2 rounded-xl text-left text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 font-medium flex items-center gap-2 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
