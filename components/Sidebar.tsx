'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth, getDepartmentHome } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { Department, isRouteAllowed } from '@/lib/rolePermissions';
import { isExecutiveRole, canAccessItCommandDashboard } from '@/lib/projectAccess';
import { FEATURE_FLAGS } from '@/lib/featureFlags';
import { createClient } from '@/lib/supabaseClient';
import { cachedQuery } from '@/lib/queryCache';
import {
  EMPTY_COUNTS,
  NOTE_TYPE_CONFIG,
  NOTE_TYPES,
  type NotesCountsSummary,
  type NoteSmartView,
  type NoteType,
} from '@/lib/notes/types';
import {
  Bot,
  Building2,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  Crown,
  FolderKanban,
  HardHat,
  Home,
  Inbox,
  Landmark,
  Layers,
  LayoutGrid,
  ListTodo,
  LogOut,
  Monitor,
  Moon,
  NotebookPen,
  Pin,
  Plus,
  Share2,
  Sun,
  Truck,
  User,
  Users2,
  Wallet,
  X,
} from 'lucide-react';

interface SidebarProjectItem {
  id: string;
  project_name: string;
  status?: string | null;
}

interface FlyoutLinkItem {
  label: string;
  href: string;
}

interface SpaceNavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  matchPrefixes: string[];
  subLinks?: FlyoutLinkItem[];
}

interface HoverFlyoutState {
  title: string;
  items: FlyoutLinkItem[];
  top: number;
  left: number;
}

export interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  unreadCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onOpenInbox: () => void;
  onOpenCalendar?: () => void;
  onOpenCeoTokens?: () => void;
}

export default function Sidebar({
  collapsed,
  onToggleCollapse,
  unreadCount,
  mobileOpen,
  onCloseMobile,
  onOpenInbox,
  onOpenCeoTokens,
}: SidebarProps) {
  const pathname = usePathname() || '/dashboard';
  const router = useRouter();
  const { user, signOut } = useAuth();
  const { themeMode, toggleThemeMode } = useTheme();
  const supabase = useMemo(() => createClient(), []);

  const [spacesOpen, setSpacesOpen] = useState(true);
  const [projectsOpen, setProjectsOpen] = useState(true);
  const [notesMenuOpen, setNotesMenuOpen] = useState(() => pathname.startsWith('/notes'));
  const [activeNoteView, setActiveNoteView] = useState<NoteSmartView>('all');
  const [activeNoteType, setActiveNoteType] = useState<NoteType | ''>('');
  const [notesCounts, setNotesCounts] = useState<NotesCountsSummary>(EMPTY_COUNTS);
  const [recentProjects, setRecentProjects] = useState<SidebarProjectItem[]>([]);

  useEffect(() => {
    const syncFromUrlAndEvents = () => {
      if (typeof window === 'undefined') return;
      if (pathname.startsWith('/notes')) {
        setNotesMenuOpen(true);
        const params = new URLSearchParams(window.location.search);
        const v = params.get('view');
        const t = params.get('type');
        setActiveNoteView(
          v === 'pinned' || v === 'mine' || v === 'shared' ? v : 'all'
        );
        setActiveNoteType(
          t && NOTE_TYPES.includes(t as NoteType) ? (t as NoteType) : ''
        );
      }
    };
    const t = window.setTimeout(syncFromUrlAndEvents, 0);

    const onCounts = (evt: Event) => {
      const detail = (evt as CustomEvent<NotesCountsSummary>).detail;
      if (detail) setNotesCounts(detail);
    };
    const onNavState = (evt: Event) => {
      const detail = (evt as CustomEvent<{ view?: NoteSmartView; type?: NoteType | '' }>).detail;
      if (!detail) return;
      if (detail.view) setActiveNoteView(detail.view);
      if (detail.type !== undefined) setActiveNoteType(detail.type);
    };

    window.addEventListener('archemist_notes_counts', onCounts);
    window.addEventListener('archemist_notes_nav', onNavState);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('archemist_notes_counts', onCounts);
      window.removeEventListener('archemist_notes_nav', onNavState);
    };
  }, [pathname]);

  // Fixed-position React Portal hover flyout for collapsed (72px) rail
  const [flyout, setFlyout] = useState<HoverFlyoutState | null>(null);
  const closeFlyoutTimerRef = useRef<number | null>(null);

  const cancelCloseFlyout = () => {
    if (closeFlyoutTimerRef.current !== null) {
      window.clearTimeout(closeFlyoutTimerRef.current);
      closeFlyoutTimerRef.current = null;
    }
  };

  const scheduleCloseFlyout = () => {
    cancelCloseFlyout();
    closeFlyoutTimerRef.current = window.setTimeout(() => {
      setFlyout(null);
    }, 150);
  };

  useEffect(() => {
    return () => {
      if (closeFlyoutTimerRef.current !== null) {
        window.clearTimeout(closeFlyoutTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!user?.id) return;
    let active = true;

    const loadRecentProjects = async () => {
      try {
        const list = await cachedQuery<SidebarProjectItem[]>(
          `sidebar_projects_${user.id}`,
          60_000,
          async () => {
            const { data } = await supabase
              .from('ceo_pipeline_projects')
              .select('id, project_name, status')
              .order('updated_at', { ascending: false })
              .limit(15);

            if (Array.isArray(data) && data.length > 0) {
              return data
                .filter((p) => (p.project_name || '').trim().length > 0)
                .map((p) => ({
                  id: String(p.id),
                  project_name: String(p.project_name || 'Untitled Project'),
                  status: p.status ? String(p.status) : null,
                }));
            }

            const { data: fallbackProjs } = await supabase
              .from('projects')
              .select('id, project_name, name, status')
              .limit(6);

            return (fallbackProjs || []).map(
              (p: {
                id: string;
                project_name?: string | null;
                name?: string | null;
                status?: string | null;
              }) => ({
                id: String(p.id),
                project_name: String(p.project_name || p.name || 'Untitled Project'),
                status: p.status ? String(p.status) : null,
              })
            );
          }
        );

        if (active) {
          setRecentProjects(list.slice(0, 6));
        }
      } catch {
        // fail gracefully
      }
    };

    void loadRecentProjects();
    return () => {
      active = false;
    };
  }, [user?.id, supabase]);

  const isExec = isExecutiveRole(
    user?.department,
    user?.role_title,
    user?.designation,
    user?.email,
    user?.full_name
  );
  const canIt = canAccessItCommandDashboard(user);
  const homeHref = isExec ? '/dashboard' : getDepartmentHome(user?.department || '');

  const spaces: SpaceNavItem[] = useMemo(() => {
    const allSpaces: SpaceNavItem[] = [
      {
        label: 'Pipeline Matrix',
        href: '/dashboard',
        icon: Layers,
        matchPrefixes: ['/dashboard'],
        ...(FEATURE_FLAGS.ENABLE_EXECUTIVE_DASHBOARD
          ? {
              subLinks: [
                { label: 'Master Table', href: '/dashboard' },
                { label: 'Executive Funnel', href: '/executive/pipeline' },
                { label: 'Executive Cockpit', href: '/executive/dashboard' },
              ],
            }
          : {}),
      },
      ...(FEATURE_FLAGS.ENABLE_EXECUTIVE_DASHBOARD
        ? [
            {
              label: 'Executive',
              href: '/executive/dashboard',
              icon: LayoutGrid,
              matchPrefixes: ['/executive'],
              subLinks: [
                { label: 'Executive Cockpit', href: '/executive/dashboard' },
                { label: 'Pipeline Funnel', href: '/executive/pipeline' },
                { label: 'Master Matrix', href: '/dashboard' },
              ],
            },
          ]
        : []),
      {
        label: 'Architecture',
        href: '/architecture',
        icon: Compass,
        matchPrefixes: ['/architecture'],
      },
      {
        label: 'Site & DSR',
        href: '/site',
        icon: HardHat,
        matchPrefixes: ['/site', '/dsr'],
        subLinks: [
          { label: 'Site Operations', href: '/site' },
          { label: 'Daily Site Reports', href: '/dsr' },
        ],
      },
      {
        label: 'Procurement',
        href: '/procurement',
        icon: Truck,
        matchPrefixes: ['/procurement'],
      },
      {
        label: 'Finance',
        href: '/finance',
        icon: Landmark,
        matchPrefixes: ['/finance'],
      },
      {
        label: 'HR & People',
        href: '/hr',
        icon: Users2,
        matchPrefixes: ['/hr'],
      },
      {
        label: 'Admin',
        href: '/admin',
        icon: Wallet,
        matchPrefixes: ['/admin'],
      },
      {
        label: 'IT Command',
        href: '/it',
        icon: Monitor,
        matchPrefixes: ['/it'],
      },
    ];

    return allSpaces.filter((sp) => {
      if (sp.href === '/it') return canIt || isExec;
      if (sp.href === '/dashboard' || sp.href === '/executive/dashboard') return isExec;
      return isRouteAllowed(sp.href, (user?.department || '') as Department, user);
    });
  }, [user, isExec, canIt]);

  const userInitials = useMemo(() => {
    const name = (user?.full_name || user?.email || 'U').trim();
    const parts = name.split(/\s+/);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return name.slice(0, 2).toUpperCase();
  }, [user?.full_name, user?.email]);

  const isNavActive = (href: string, prefixes?: string[]) => {
    if (prefixes && prefixes.length > 0) {
      return prefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`));
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const openFlyoutFromEl = (
    el: HTMLElement,
    title: string,
    items: FlyoutLinkItem[]
  ) => {
    cancelCloseFlyout();
    const rect = el.getBoundingClientRect();
    const maxTop = typeof window !== 'undefined' ? window.innerHeight - 240 : rect.top;
    setFlyout({
      title,
      items,
      top: Math.max(12, Math.min(rect.top, maxTop)),
      left: rect.right + 12,
    });
  };

  const renderNavBody = (isMobileDrawer: boolean) => {
    const isRail = !isMobileDrawer && collapsed;

    return (
      <div className="flex flex-col h-full w-full select-none text-[#F2F7F5]">
        {/* 1. Workspace Header */}
        <div
          className={`h-14 shrink-0 flex items-center ${
            isRail ? 'justify-center px-2' : 'justify-between px-3.5'
          } border-b border-white/15`}
        >
          {!isRail ? (
            <Link
              href={homeHref}
              onClick={onCloseMobile}
              className="flex items-center gap-2.5 min-w-0"
            >
              <div className="w-8 h-8 rounded-xl bg-[#BAE6FD] text-[#0F2742] flex items-center justify-center font-bold text-xs shrink-0 shadow-xs">
                IT
              </div>
              <div className="min-w-0">
                <div className="text-[13px] font-semibold tracking-tight text-white truncate">
                  Internal Tool
                </div>
                <div className="text-[11px] font-mono text-white/70 truncate">
                  Studio Workspace
                </div>
              </div>
            </Link>
          ) : (
            <button
              type="button"
              onClick={onToggleCollapse}
              title="Expand sidebar (Ctrl+B)"
              className="w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer transition-colors"
              aria-label="Expand sidebar"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          )}

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={onCloseMobile}
              className="p-2 rounded-xl text-white/80 hover:text-white hover:bg-white/15 min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer"
              aria-label="Close navigation menu"
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            !isRail && (
              <button
                type="button"
                onClick={onToggleCollapse}
                title="Collapse sidebar (Ctrl+B)"
                className="p-1.5 rounded-lg text-white/75 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
                aria-label="Collapse sidebar"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            )
          )}
        </div>

        {/* Scrollable Navigation Sections */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden py-3 space-y-5">
          {/* 2. Primary Nav */}
          <div className="px-2 space-y-1">
            <Link
              href={homeHref}
              onClick={onCloseMobile}
              title={isRail ? 'Home' : undefined}
              className={`relative flex items-center gap-2.5 rounded-xl px-2.5 min-h-[40px] text-[13px] font-medium transition-colors ${
                isNavActive(homeHref)
                  ? 'bg-white/16 text-white font-semibold'
                  : 'text-white/85 hover:text-white hover:bg-white/10'
              } ${isRail ? 'justify-center px-0' : ''}`}
            >
              {isNavActive(homeHref) && (
                <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r bg-[#BAE6FD]" />
              )}
              <Home className="w-4 h-4 shrink-0 text-[#BAE6FD]" />
              {!isRail && <span className="truncate">Home</span>}
            </Link>

            <button
              type="button"
              onClick={() => {
                onOpenInbox();
                onCloseMobile();
              }}
              title={isRail ? `Inbox (${unreadCount})` : undefined}
              className={`relative w-full flex items-center gap-2.5 rounded-xl px-2.5 min-h-[40px] text-[13px] font-medium text-white/85 hover:text-white hover:bg-white/10 transition-colors cursor-pointer ${
                isRail ? 'justify-center px-0' : 'justify-between'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Inbox className="w-4 h-4 shrink-0 text-white/80" />
                {!isRail && <span className="truncate">Inbox</span>}
              </div>
              {unreadCount > 0 && !isRail && (
                <span className="px-1.5 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-[#BAE6FD] text-[#0F2742]">
                  {unreadCount}
                </span>
              )}
              {unreadCount > 0 && isRail && (
                <span className="absolute top-2.5 right-3 w-2 h-2 rounded-full bg-[#BAE6FD] ring-2 ring-[#3B82C4]" />
              )}
            </button>

            <div>
              {isRail ? (
                <Link
                  href="/notes"
                  onClick={() => {
                    setFlyout(null);
                    onCloseMobile();
                  }}
                  onMouseEnter={(e) => {
                    const items: FlyoutLinkItem[] = [
                      { label: '+ New Note', href: '/notes?action=new' },
                      { label: 'All Notes', href: '/notes?view=all' },
                      { label: 'Pinned', href: '/notes?view=pinned' },
                      { label: 'Mine', href: '/notes?view=mine' },
                      { label: 'Shared', href: '/notes?view=shared' },
                      ...NOTE_TYPES.map((t) => ({
                        label: `${NOTE_TYPE_CONFIG[t].label} Notes`,
                        href: `/notes?type=${encodeURIComponent(t)}`,
                      })),
                    ];
                    openFlyoutFromEl(e.currentTarget, 'Notes Menu', items);
                  }}
                  onMouseLeave={scheduleCloseFlyout}
                  title="Notes"
                  className={`relative flex items-center justify-center rounded-xl min-h-[40px] text-[13px] font-medium transition-colors ${
                    isNavActive('/notes', ['/notes'])
                      ? 'bg-white/16 text-white font-semibold'
                      : 'text-white/85 hover:text-white hover:bg-white/10'
                  }`}
                >
                  {isNavActive('/notes', ['/notes']) && (
                    <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r bg-[var(--accent)]" />
                  )}
                  <NotebookPen className="w-4 h-4 shrink-0 text-white/80" />
                </Link>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      if (!pathname.startsWith('/notes')) {
                        setNotesMenuOpen(true);
                        onCloseMobile();
                        router.push('/notes');
                      } else {
                        setNotesMenuOpen((prev) => !prev);
                      }
                    }}
                    className={`relative w-full flex items-center justify-between gap-2.5 rounded-xl px-2.5 min-h-[40px] text-[13px] font-medium transition-colors cursor-pointer ${
                      isNavActive('/notes', ['/notes'])
                        ? 'bg-white/16 text-white font-semibold'
                        : 'text-white/85 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    {isNavActive('/notes', ['/notes']) && (
                      <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r bg-[var(--accent)]" />
                    )}
                    <span className="flex items-center gap-2.5 min-w-0">
                      <NotebookPen className="w-4 h-4 shrink-0 text-[#BAE6FD]" />
                      <span className="truncate">Notes</span>
                    </span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 text-white/75 transition-transform shrink-0 ${
                        notesMenuOpen ? 'rotate-0' : '-rotate-90'
                      }`}
                    />
                  </button>

                  {notesMenuOpen && (
                    <div className="mt-1 ml-3 pl-2.5 border-l border-white/20 space-y-0.5">
                      {/* + New Note */}
                      <Link
                        href="/notes?action=new"
                        onClick={(e) => {
                          onCloseMobile();
                          if (pathname.startsWith('/notes')) {
                            e.preventDefault();
                            window.dispatchEvent(
                              new CustomEvent('archemist_notes_action', {
                                detail: {
                                  action: 'new',
                                  type: activeNoteType || 'Design',
                                  useTemplate: false,
                                },
                              })
                            );
                          }
                        }}
                        className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold bg-[#BAE6FD]/20 hover:bg-[#BAE6FD]/35 text-[#E0F2FE] border border-[#BAE6FD]/40 transition-colors mb-1"
                      >
                        <Plus className="w-3.5 h-3.5 shrink-0" />
                        <span>New Note</span>
                      </Link>

                      {/* Smart Views (stacked one under another) */}
                      {(
                        [
                          { id: 'all', label: 'All Notes', icon: Inbox, count: notesCounts.all },
                          { id: 'pinned', label: 'Pinned', icon: Pin, count: notesCounts.pinned },
                          { id: 'mine', label: 'Mine', icon: User, count: notesCounts.mine },
                          { id: 'shared', label: 'Shared', icon: Share2, count: notesCounts.shared },
                        ] as const
                      ).map((viewItem) => {
                        const VIcon = viewItem.icon;
                        const active =
                          pathname.startsWith('/notes') &&
                          activeNoteView === viewItem.id &&
                          !activeNoteType;
                        return (
                          <Link
                            key={viewItem.id}
                            href={`/notes?view=${viewItem.id}`}
                            onClick={(e) => {
                              onCloseMobile();
                              setActiveNoteType('');
                              setActiveNoteView(viewItem.id);
                              if (pathname.startsWith('/notes')) {
                                e.preventDefault();
                                window.dispatchEvent(
                                  new CustomEvent('archemist_notes_filter', {
                                    detail: { view: viewItem.id, type: '' },
                                  })
                                );
                              }
                            }}
                            className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs transition-colors ${
                              active
                                ? 'bg-white/15 text-white font-semibold'
                                : 'text-white/80 hover:text-white hover:bg-white/10'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <VIcon
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  active ? 'text-[#BAE6FD]' : 'text-white/70'
                                }`}
                              />
                              <span className="truncate">{viewItem.label}</span>
                            </span>
                            {viewItem.count > 0 && (
                              <span className="font-mono text-[10px] text-white/65 tabular-nums">
                                {viewItem.count}
                              </span>
                            )}
                          </Link>
                        );
                      })}

                      <div className="pt-1 pb-0.5 px-2.5 text-[10px] font-mono uppercase tracking-wider text-white/45">
                        Categories
                      </div>

                      {/* Note Types (stacked one under another) */}
                      {NOTE_TYPES.map((typeKey) => {
                        const cfg = NOTE_TYPE_CONFIG[typeKey];
                        const active =
                          pathname.startsWith('/notes') && activeNoteType === typeKey;
                        return (
                          <Link
                            key={typeKey}
                            href={`/notes?type=${encodeURIComponent(typeKey)}`}
                            onClick={(e) => {
                              onCloseMobile();
                              const nextType = active ? '' : typeKey;
                              setActiveNoteType(nextType);
                              if (pathname.startsWith('/notes')) {
                                e.preventDefault();
                                window.dispatchEvent(
                                  new CustomEvent('archemist_notes_filter', {
                                    detail: { type: nextType },
                                  })
                                );
                              }
                            }}
                            className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs transition-colors ${
                              active
                                ? 'bg-white/15 text-white font-semibold'
                                : 'text-white/80 hover:text-white hover:bg-white/10'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: cfg.color }}
                              />
                              <span className="truncate">{cfg.label}</span>
                            </span>
                            {(notesCounts.byType?.[typeKey] ?? 0) > 0 && (
                              <span className="font-mono text-[10px] text-white/65 tabular-nums">
                                {notesCounts.byType[typeKey]}
                              </span>
                            )}
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>

            <Link
              href="/tasks"
              onClick={onCloseMobile}
              title={isRail ? 'Daily Tasks' : undefined}
              className={`relative w-full flex items-center gap-2.5 rounded-xl px-2.5 min-h-[40px] text-[13px] font-medium transition-colors ${
                pathname.startsWith('/tasks')
                  ? 'bg-white/16 text-white font-semibold'
                  : 'text-white/85 hover:text-white hover:bg-white/10'
              } ${isRail ? 'justify-center px-0' : ''}`}
            >
              {pathname.startsWith('/tasks') && (
                <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r bg-[#BAE6FD]" />
              )}
              <ListTodo className="w-4 h-4 shrink-0 text-[#BAE6FD]" />
              {!isRail && <span className="truncate">Daily Tasks</span>}
            </Link>

            <Link
              href="/calendar"
              onClick={onCloseMobile}
              title={isRail ? 'Calendar' : undefined}
              className={`relative w-full flex items-center gap-2.5 rounded-xl px-2.5 min-h-[40px] text-[13px] font-medium transition-colors ${
                pathname.startsWith('/calendar')
                  ? 'bg-white/16 text-white font-semibold'
                  : 'text-white/85 hover:text-white hover:bg-white/10'
              } ${isRail ? 'justify-center px-0' : ''}`}
            >
              {pathname.startsWith('/calendar') && (
                <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r bg-[#BAE6FD]" />
              )}
              <CalendarDays className="w-4 h-4 shrink-0 text-[#BAE6FD]" />
              {!isRail && <span className="truncate">Calendar</span>}
            </Link>

            {onOpenCeoTokens && (
              <button
                type="button"
                onClick={() => {
                  onOpenCeoTokens();
                  onCloseMobile();
                }}
                title={isRail ? 'CEO Meeting Token (Jayesh Sir)' : undefined}
                className={`relative w-full flex items-center gap-2.5 rounded-xl px-2.5 min-h-[40px] text-[13px] font-medium text-amber-200 hover:text-white hover:bg-white/10 transition-colors cursor-pointer ${
                  isRail ? 'justify-center px-0' : ''
                }`}
              >
                <Crown className="w-4 h-4 shrink-0 text-amber-300" />
                {!isRail && <span className="truncate">CEO Meeting Token</span>}
              </button>
            )}

            <Link
              href="/assistant"
              onClick={onCloseMobile}
              title={isRail ? 'Policy Assistant' : undefined}
              className={`relative w-full flex items-center gap-2.5 rounded-xl px-2.5 min-h-[40px] text-[13px] font-medium transition-colors ${
                pathname.startsWith('/assistant')
                  ? 'bg-white/16 text-white font-semibold'
                  : 'text-white/85 hover:text-white hover:bg-white/10'
              } ${isRail ? 'justify-center px-0' : ''}`}
            >
              {pathname.startsWith('/assistant') && (
                <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r bg-[var(--accent)]" />
              )}
              <Bot className="w-4 h-4 shrink-0 text-[#BAE6FD]" />
              {!isRail && <span className="truncate">Policy Assistant</span>}
            </Link>
          </div>

          {/* 3. SPACES (Collapsible, RBAC-Filtered + Fixed Portal Flyouts when Collapsed) */}
          <div className="px-2">
            {!isRail ? (
              <button
                type="button"
                onClick={() => setSpacesOpen((p) => !p)}
                className="w-full flex items-center justify-between px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-white/65 hover:text-white cursor-pointer"
              >
                <span>Spaces</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${
                    spacesOpen ? 'rotate-0' : '-rotate-90'
                  }`}
                />
              </button>
            ) : (
              <div className="text-center text-xs tracking-widest text-white/55 py-1 font-mono">
                •••
              </div>
            )}

            {(spacesOpen || isRail) && (
              <div className="mt-1 space-y-0.5">
                {spaces.map((space) => {
                  const Icon = space.icon;
                  const active = isNavActive(space.href, space.matchPrefixes);
                  return (
                    <Link
                      key={space.href}
                      href={space.href}
                      onClick={() => {
                        setFlyout(null);
                        onCloseMobile();
                      }}
                      onMouseEnter={(e) => {
                        if (!isRail) return;
                        const items: FlyoutLinkItem[] =
                          space.subLinks && space.subLinks.length > 0
                            ? space.subLinks
                            : [{ label: `Open ${space.label}`, href: space.href }];
                        openFlyoutFromEl(e.currentTarget, space.label, items);
                      }}
                      onMouseLeave={() => {
                        if (isRail) scheduleCloseFlyout();
                      }}
                      title={isRail && !space.subLinks ? space.label : undefined}
                      className={`relative flex items-center gap-2.5 rounded-xl px-2.5 min-h-[38px] text-[13px] transition-colors ${
                        active
                          ? 'bg-white/16 text-white font-semibold'
                          : 'text-white/85 hover:text-white hover:bg-white/10'
                      } ${isRail ? 'justify-center px-0' : ''}`}
                    >
                      {active && (
                        <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r bg-[var(--accent)]" />
                      )}
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          active ? 'text-[#BAE6FD]' : 'text-white/80'
                        }`}
                      />
                      {!isRail && <span className="truncate">{space.label}</span>}
                    </Link>
                  );
                })}
              </div>
            )}
          </div>

          {/* 4. PROJECTS (Quick Access / Hover Flyout when Collapsed) */}
          {recentProjects.length > 0 && (
            <div className="px-2">
              {!isRail ? (
                <>
                  <button
                    type="button"
                    onClick={() => setProjectsOpen((p) => !p)}
                    className="w-full flex items-center justify-between px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-white/65 hover:text-white cursor-pointer"
                  >
                    <span>Projects</span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform ${
                        projectsOpen ? 'rotate-0' : '-rotate-90'
                      }`}
                    />
                  </button>

                  {projectsOpen && (
                    <div className="mt-1 space-y-0.5">
                      {recentProjects.map((proj) => {
                        const targetHref = isExec
                          ? `/dashboard?project=${encodeURIComponent(proj.id)}`
                          : FEATURE_FLAGS.ENABLE_SCRUM_MASTER_VIEW
                          ? `/projects/${encodeURIComponent(proj.id)}`
                          : `${homeHref}?project=${encodeURIComponent(proj.id)}`;
                        return (
                          <Link
                            key={proj.id}
                            href={targetHref}
                            onClick={onCloseMobile}
                            className="flex items-center gap-2 rounded-xl px-2.5 min-h-[34px] text-xs text-white/80 hover:text-white hover:bg-white/10 transition-colors"
                          >
                            <FolderKanban className="w-3.5 h-3.5 shrink-0 text-[#BAE6FD]" />
                            <span className="truncate flex-1">{proj.project_name}</span>
                          </Link>
                        );
                      })}
                      <Link
                        href={
                          isExec
                            ? '/dashboard'
                            : FEATURE_FLAGS.ENABLE_SCRUM_MASTER_VIEW
                            ? '/projects'
                            : homeHref
                        }
                        onClick={onCloseMobile}
                        className="flex items-center gap-2 rounded-xl px-2.5 min-h-[34px] text-xs text-[#BAE6FD] hover:bg-white/10 font-medium"
                      >
                        <Building2 className="w-3.5 h-3.5 shrink-0" />
                        <span>View all projects</span>
                      </Link>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="text-center text-xs tracking-widest text-white/55 py-1 font-mono">
                    •••
                  </div>
                  <button
                    type="button"
                    onMouseEnter={(e) => {
                      const items: FlyoutLinkItem[] = recentProjects.map((proj) => ({
                        label: proj.project_name,
                        href: isExec
                          ? `/dashboard?project=${encodeURIComponent(proj.id)}`
                          : FEATURE_FLAGS.ENABLE_SCRUM_MASTER_VIEW
                          ? `/projects/${encodeURIComponent(proj.id)}`
                          : `${homeHref}?project=${encodeURIComponent(proj.id)}`,
                      }));
                      items.push({
                        label: 'View all projects',
                        href: isExec
                          ? '/dashboard'
                          : FEATURE_FLAGS.ENABLE_SCRUM_MASTER_VIEW
                          ? '/projects'
                          : homeHref,
                      });
                      openFlyoutFromEl(e.currentTarget, 'Recent Projects', items);
                    }}
                    onMouseLeave={scheduleCloseFlyout}
                    className="w-full flex items-center justify-center rounded-xl min-h-[38px] text-white/85 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                    aria-label="Recent projects"
                  >
                    <FolderKanban className="w-4 h-4 text-[#BAE6FD]" />
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {/* 5. Bottom User Footer */}
        <div className="shrink-0 p-2 border-t border-white/15">
          <div
            className={`flex items-center gap-2.5 rounded-xl p-1.5 ${
              isRail ? 'justify-center' : 'justify-between'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-white/15 border border-white/25 text-white font-semibold text-xs flex items-center justify-center shrink-0">
                {userInitials}
              </div>
              {!isRail && (
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white truncate">
                    {user?.full_name || 'Studio User'}
                  </div>
                  <div className="text-[11px] text-white/70 truncate capitalize">
                    {(user?.department || 'Member').replace('_', ' ')}
                  </div>
                </div>
              )}
            </div>

            {!isRail && (
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={toggleThemeMode}
                  title={
                    themeMode === 'midnight-glass'
                      ? 'Switch to Light Mode'
                      : 'Switch to Dark Mode'
                  }
                  className="p-1.5 rounded-lg text-white/75 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
                >
                  {themeMode === 'midnight-glass' ? (
                    <Sun className="w-3.5 h-3.5" />
                  ) : (
                    <Moon className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => signOut()}
                  title="Sign Out"
                  className="p-1.5 rounded-lg text-white/75 hover:text-rose-200 hover:bg-white/15 transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {isRail && (
            <div className="flex flex-col items-center gap-1 pt-1">
              <button
                type="button"
                onClick={toggleThemeMode}
                title="Toggle Theme"
                className="p-1.5 rounded-lg text-white/75 hover:text-white hover:bg-white/15 cursor-pointer"
              >
                {themeMode === 'midnight-glass' ? (
                  <Sun className="w-3.5 h-3.5" />
                ) : (
                  <Moon className="w-3.5 h-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => signOut()}
                title="Sign Out"
                className="p-1.5 rounded-lg text-white/75 hover:text-rose-200 hover:bg-white/15 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop Floating Glass Sidebar (>= 1024px) */}
      <aside
        style={{ width: 'var(--sidebar-w, 248px)' }}
        className="hidden lg:flex fixed top-3 bottom-3 left-3 z-40 rounded-[22px] glass-sidebar overflow-hidden transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
      >
        {renderNavBody(false)}
      </aside>

      {/* Portal-anchored Hover Flyout Panel when Collapsed (Zero overflow clipping) */}
      {collapsed &&
        flyout &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onMouseEnter={cancelCloseFlyout}
            onMouseLeave={scheduleCloseFlyout}
            style={{
              position: 'fixed',
              top: `${flyout.top}px`,
              left: `${flyout.left}px`,
              minWidth: '210px',
            }}
            className="hidden lg:block z-[9995] glass p-2 text-xs text-[var(--text)]"
          >
            <div className="px-2.5 py-1.5 font-semibold text-[var(--text)] border-b border-[var(--glass-border)] mb-1">
              {flyout.title}
            </div>
            <div className="space-y-0.5 max-h-64 overflow-y-auto">
              {flyout.items.map((item) => (
                <Link
                  key={`${item.href}-${item.label}`}
                  href={item.href}
                  onClick={() => setFlyout(null)}
                  className="block px-2.5 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 font-medium text-[var(--text)] transition-colors"
                >
                  {item.label}
                </Link>
              ))}
            </div>
          </div>,
          document.body
        )}

      {/* Mobile & Tablet Slide-Over Overlay Drawer (< 1024px) */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex h-[100dvh]">
          <div
            onClick={onCloseMobile}
            className="fixed inset-0 bg-black/55 backdrop-blur-xs"
          />
          <aside className="relative z-10 w-[268px] max-w-[84vw] h-[calc(100dvh-24px)] m-3 rounded-[22px] glass-sidebar overflow-hidden shadow-2xl">
            {renderNavBody(true)}
          </aside>
        </div>
      )}
    </>
  );
}
