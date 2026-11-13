'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { isRouteAllowed, getUserAccessList } from '@/lib/rolePermissions';
import { getStudioTodayDateStr } from '@/lib/leaveWorkflow';
import { ProjectExtendedDetails } from '@/app/api/project-details/route';
import { ProjectMeetingItem, ProjectMilestoneItem } from '@/lib/projectMilestones';
import {
  LayoutDashboard,
  FolderKanban,
  Landmark,
  Truck,
  Compass,
  BarChart3,
  FileText,
  Wallet,
  HardHat,
  ClipboardCheck,
  CheckCircle2,
  Users2,
  CalendarDays,
  Shield,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Sparkles,
  Layers,
  X,
} from 'lucide-react';

export interface NavGroup {
  title: string;
  items: {
    name: string;
    href: string;
    icon: React.ElementType;
    badge?: string;
    badgeColor?: string;
    deptKey?: string;
  }[];
}

interface EnterpriseSidebarProps {
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
  activeTaskCount?: number;
  unreadNotificationCount?: number;
}

export const ERP_NAV_GROUPS: NavGroup[] = [
  {
    title: 'Overview',
    items: [
      { name: 'Executive Cockpit', href: '/dashboard', icon: LayoutDashboard, badge: 'CEO', deptKey: 'ceo' },
      { name: 'Portfolio Hub', href: '/projects', icon: FolderKanban, badge: 'v2.0', badgeColor: 'bg-emerald-500/20 text-emerald-400' },
      { name: 'Studio Calendar', href: '/calendar', icon: CalendarDays },
    ],
  },
  {
    title: 'Estimating',
    items: [
      { name: 'Finance & Estimation', href: '/finance', icon: Landmark, deptKey: 'finance' },
      { name: 'Procurement & BOQ', href: '/procurement', icon: Truck, deptKey: 'procurement' },
    ],
  },
  {
    title: 'Planning',
    items: [
      { name: 'Architectural Design', href: '/architecture', icon: Compass, deptKey: 'architecture' },
      { name: 'Pipeline Matrix', href: '/dashboard', icon: BarChart3, deptKey: 'ceo' },
    ],
  },
  {
    title: 'Commercial',
    items: [
      { name: 'Rate Contracts & ARC', href: '/finance', icon: FileText, deptKey: 'finance' },
      { name: 'Operations & Ledger', href: '/admin', icon: Wallet, deptKey: 'admin' },
    ],
  },
  {
    title: 'Field Operations',
    items: [
      { name: 'Civil & Site Eng.', href: '/site', icon: HardHat, deptKey: 'site_engineering' },
      { name: 'Quick Field DSR', href: '/dsr', icon: ClipboardCheck, deptKey: 'site_engineering' },
    ],
  },
  {
    title: 'Quality',
    items: [
      { name: 'Specs & Drawings', href: '/architecture', icon: CheckCircle2, deptKey: 'architecture' },
      { name: 'Staff Verification', href: '/hr', icon: Users2, deptKey: 'hr' },
    ],
  },
  {
    title: 'Settings',
    items: [
      { name: 'Policies & Leaves', href: '/hr', icon: CalendarDays, deptKey: 'hr' },
      { name: 'Access & Security', href: '/admin', icon: Shield, deptKey: 'admin' },
    ],
  },
];

export default function EnterpriseSidebar({
  isCollapsed,
  onToggleCollapse,
  isMobileOpen,
  onCloseMobile,
  activeTaskCount = 0,
  unreadNotificationCount = 0,
}: EnterpriseSidebarProps) {
  const pathname = usePathname();
  const { user } = useAuth();
  const userDept = (user?.department || '').toLowerCase().trim();
  const isCEO = userDept === 'ceo' || userDept === 'super_admin';

  // Group accordion state (expanded by default)
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [reviewsTodayCount, setReviewsTodayCount] = useState(0);

  useEffect(() => {
    let active = true;
    const loadTodayReviews = async () => {
      try {
        const res = await fetch('/api/project-details');
        const json = await res.json();
        if (!active || !json?.success || !json?.allDetails) return;
        const today = getStudioTodayDateStr();
        let count = 0;
        Object.values(json.allDetails as Record<string, ProjectExtendedDetails>).forEach((proj) => {
          (proj.milestones || []).forEach((m: ProjectMilestoneItem) => {
            if (!m.is_completed && m.review_date === today) count += 1;
          });
          (proj.scheduled_meetings || []).forEach((mtg: ProjectMeetingItem) => {
            if (mtg.meeting_date === today) count += 1;
          });
        });
        setReviewsTodayCount(count);
      } catch {
        // non-fatal sidebar badge fetch
      }
    };
    if (user?.id) {
      loadTodayReviews();
    }
    return () => {
      active = false;
    };
  }, [user?.id, pathname]);

  const filteredNavGroups = useMemo(() => {
    return ERP_NAV_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter((item) => isRouteAllowed(item.href, userDept)),
    })).filter((group) => group.items.length > 0);
  }, [userDept]);

  const accessSummary = useMemo(
    () =>
      getUserAccessList(userDept, {
        can_approve_budget: user?.can_approve_budget,
        can_advance_stage: user?.can_advance_stage,
        can_release_gfc: user?.can_release_gfc,
        can_log_blocker: user?.can_log_blocker,
      }),
    [userDept, user?.can_approve_budget, user?.can_advance_stage, user?.can_release_gfc, user?.can_log_blocker]
  );

  const toggleGroup = (title: string) => {
    if (isCollapsed) return;
    setCollapsedGroups((prev) => ({ ...prev, [title]: !prev[title] }));
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#053229] border-r border-[#A78D78]/25 text-[#E1D4C2] select-none">
      {/* Brand Header */}
      <div className="h-16 flex items-center justify-between px-4 border-b border-[#A78D78]/20 shrink-0">
        <Link href={isCEO ? '/dashboard' : '/projects'} className="flex items-center gap-2.5 overflow-hidden group">
          <div className="w-8 h-8 rounded-xl bg-[#72B0AB] flex items-center justify-center text-[#053229] font-black text-sm shrink-0 shadow-xs transition-transform group-hover:scale-105">
            A
          </div>
          {!isCollapsed && (
            <div className="flex flex-col truncate animate-in fade-in duration-200">
              <span className="font-extrabold text-sm tracking-wider uppercase text-[#E1D4C2] leading-tight">
                Archemist
              </span>
              <span className="text-[9px] font-mono tracking-widest uppercase text-[#BCDDDC] leading-tight">
                Studio OS 2.0
              </span>
            </div>
          )}
        </Link>

        {/* Mobile close button */}
        <button
          type="button"
          onClick={onCloseMobile}
          className="md:hidden p-1.5 rounded-lg text-[#E1D4C2]/70 hover:text-white hover:bg-[#355E58] transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation Groups List (Scoped strictly to accessible views) */}
      <div className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4 scrollbar-thin scrollbar-thumb-[#355E58]">
        {filteredNavGroups.map((group) => {
          const isGroupCollapsed = !!collapsedGroups[group.title];

          return (
            <div key={group.title} className="space-y-1">
              {/* Group Title Header */}
              {!isCollapsed ? (
                <button
                  type="button"
                  onClick={() => toggleGroup(group.title)}
                  className="w-full flex items-center justify-between px-2 py-1 text-[10px] font-mono font-bold uppercase tracking-wider text-[#BCDDDC]/70 hover:text-[#BCDDDC] transition-colors cursor-pointer"
                >
                  <span>{group.title}</span>
                  <ChevronDown
                    className={`w-3 h-3 transition-transform duration-150 ${isGroupCollapsed ? '-rotate-90' : ''
                      }`}
                  />
                </button>
              ) : (
                <div className="h-px bg-[#A78D78]/20 my-2 mx-1" title={group.title} />
              )}

              {/* Group Items */}
              {(!isGroupCollapsed || isCollapsed) && (
                <div className="space-y-0.5">
                  {group.items.map((item, idx) => {
                    const Icon = item.icon;
                    const isCalendarItem = item.href === '/calendar';
                    const dynamicBadge =
                      isCalendarItem && reviewsTodayCount > 0
                        ? `${reviewsTodayCount} Today`
                        : item.badge;
                    const dynamicBadgeColor =
                      isCalendarItem && reviewsTodayCount > 0
                        ? 'bg-amber-400/20 text-amber-300 border-amber-400/40'
                        : item.badgeColor;

                    // Determine if active route
                    const isActive =
                      pathname === item.href ||
                      (item.href !== '/dashboard' && pathname.startsWith(item.href));

                    return (
                      <Link
                        key={`${group.title}-${item.name}-${idx}`}
                        href={item.href}
                        onClick={onCloseMobile}
                        className={`group relative flex items-center gap-3 px-2.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${isActive
                            ? 'bg-[#355E58] text-[#E1D4C2] border border-[#72B0AB]/40 shadow-xs'
                            : 'text-[#E1D4C2]/75 hover:text-[#E1D4C2] hover:bg-[#355E58]/40 border border-transparent'
                          } ${isCollapsed ? 'justify-center px-0' : ''}`}
                        title={isCollapsed ? `${group.title} • ${item.name}` : undefined}
                      >
                        <div
                          className={`shrink-0 transition-transform group-hover:scale-110 ${isActive ? 'text-[#72B0AB]' : 'text-[#A78D78] group-hover:text-[#BCDDDC]'
                            }`}
                        >
                          <Icon className="w-4 h-4" />
                        </div>

                        {!isCollapsed && (
                          <div className="flex-1 flex items-center justify-between truncate">
                            <span className="truncate">{item.name}</span>
                            {dynamicBadge && (
                              <span
                                className={`text-[9px] font-mono font-bold px-1.5 py-0.2 rounded-md uppercase border border-[#72B0AB]/30 ${dynamicBadgeColor || 'bg-[#72B0AB]/20 text-[#72B0AB]'
                                  }`}
                              >
                                {dynamicBadge}
                              </span>
                            )}
                          </div>
                        )}

                        {/* Collapsed Tooltip Pill */}
                        {isCollapsed && (
                          <div className="absolute left-full ml-3 px-2.5 py-1 bg-[#091f1a] text-[#E1D4C2] border border-[#A78D78]/40 rounded-lg text-xs font-bold whitespace-nowrap opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity shadow-xl z-50">
                            <div className="text-[9px] font-mono uppercase text-[#72B0AB]">{group.title}</div>
                            <div>{item.name}</div>
                          </div>
                        )}

                        {/* Active Indicator Bar */}
                        {isActive && (
                          <span className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-full bg-[#72B0AB]" />
                        )}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

        {/* Explicit Access Scope Card */}
        {!isCollapsed && (
          <div className="mt-4 p-3 rounded-xl bg-[#04241d] border border-[#A78D78]/20 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#BCDDDC] flex items-center gap-1.5">
                <Shield className="w-3 h-3 text-[#72B0AB]" />
                Your Access
              </span>
              <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-[#355E58]/70 text-[#72B0AB]">
                {userDept ? userDept.replace('_', ' ') : 'studio'}
              </span>
            </div>

            <div className="space-y-1">
              <div className="text-[9px] font-mono uppercase text-[#A78D78] tracking-wider">
                Accessible Views ({accessSummary.views.length})
              </div>
              <ul className="space-y-1 list-none m-0 p-0">
                {accessSummary.views.map((view) => (
                  <li key={view.href} className="text-[11px] flex items-start gap-1.5 text-[#E1D4C2]/90">
                    <span className="mt-1.5 w-1 h-1 rounded-full bg-emerald-400 shrink-0" />
                    <Link
                      href={view.href}
                      onClick={onCloseMobile}
                      className="hover:text-[#72B0AB] transition-colors truncate"
                      title={view.scope}
                    >
                      {view.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            {accessSummary.capabilities.length > 0 && (
              <div className="pt-2 border-t border-[#A78D78]/15 space-y-1">
                <div className="text-[9px] font-mono uppercase text-[#A78D78] tracking-wider">
                  Permissions
                </div>
                <ul className="space-y-1 list-none m-0 p-0">
                  {accessSummary.capabilities.map((cap) => (
                    <li key={cap} className="text-[10px] flex items-start gap-1.5 text-[#BCDDDC]/85 leading-snug">
                      <CheckCircle2 className="w-2.5 h-2.5 text-emerald-400 mt-0.5 shrink-0" />
                      <span>{cap}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Controls / Collapse Toggle */}
      <div className="p-3 border-t border-[#A78D78]/20 bg-[#04241d] shrink-0">
        <button
          type="button"
          onClick={onToggleCollapse}
          className="hidden md:flex w-full items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-bold text-[#E1D4C2]/80 hover:text-white hover:bg-[#355E58] border border-[#A78D78]/20 transition-all cursor-pointer"
          title={isCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar to Icon Rail'}
        >
          {isCollapsed ? (
            <ChevronRight className="w-4 h-4 text-[#72B0AB]" />
          ) : (
            <>
              <ChevronLeft className="w-4 h-4 text-[#72B0AB]" />
              <span className="font-mono text-[11px] uppercase tracking-wider">Collapse Rail</span>
            </>
          )}
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Persistent Sidebar */}
      <aside
        className={`hidden md:flex flex-col shrink-0 h-screen sticky top-0 z-30 transition-all duration-300 ease-in-out ${isCollapsed ? 'w-[68px]' : 'w-64'
          }`}
      >
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Backdrop & Sidebar */}
      {isMobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden bg-black/60 backdrop-blur-xs animate-in fade-in">
          <div className="fixed inset-y-0 left-0 w-72 max-w-[85vw] shadow-2xl animate-in slide-in-from-left duration-200">
            {sidebarContent}
          </div>
        </div>
      )}
    </>
  );
}

