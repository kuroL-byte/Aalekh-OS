'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth, getDepartmentHome } from '@/context/AuthContext';
import { isExecutiveRole } from '@/lib/projectAccess';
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
  X,
  StickyNote,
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
      { name: 'Portfolio Hub', href: '/projects', icon: FolderKanban, badge: 'CEO', badgeColor: 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-300', deptKey: 'ceo' },
      { name: 'Notes', href: '/notes', icon: StickyNote, deptKey: 'all' },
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
      { name: 'Site Progress & DSR', href: '/site', icon: ClipboardCheck, deptKey: 'site_engineering' },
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
}: EnterpriseSidebarProps) {
  const pathname = usePathname();
  const { user } = useAuth();
  const userDept = (user?.department || '').toLowerCase().trim();
  const isFinanceDept = userDept === 'finance';
  const isExec = isExecutiveRole(user?.department, user?.role_title, user?.designation);

  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const toggleGroup = (title: string) => {
    if (isCollapsed) return;
    setCollapsedGroups((prev) => ({ ...prev, [title]: !prev[title] }));
  };

  const brandDestination = isExec ? '/dashboard' : getDepartmentHome(user?.department);

  const sidebarContent = (
    <div className="flex flex-col h-full glass-card-static rounded-2xl overflow-hidden text-[#0f172a] dark:text-[#e2e8f0] select-none">
      {/* Brand Header */}
      <div className="h-16 flex items-center justify-between px-4 border-b border-slate-300/60 dark:border-slate-400/15 shrink-0">
        <Link href={brandDestination} className="flex items-center gap-2.5 overflow-hidden group">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#053229] via-[#0ea5e9] to-[#10b981] dark:from-[#2563eb] dark:via-[#38bdf8] dark:to-[#10b981] flex items-center justify-center text-white font-black text-xs shrink-0 skeuo-btn shadow-[0_0_16px_rgba(56,189,248,0.28)] transition-transform group-hover:scale-105">
            IT
          </div>
          {!isCollapsed && (
            <div className="flex flex-col truncate animate-in fade-in duration-200">
              <span className="font-extrabold text-sm tracking-wider uppercase text-[#053229] dark:text-white leading-tight">
                Internal Tool
              </span>
              <span className="text-[9px] font-mono tracking-widest uppercase text-slate-500 dark:text-[#38bdf8]/85 leading-tight">
                Operations 2.0
              </span>
            </div>
          )}
        </Link>

        {/* Mobile close button */}
        <button
          type="button"
          onClick={onCloseMobile}
          className="md:hidden min-h-[44px] min-w-[44px] p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer flex items-center justify-center"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation Groups List */}
      <div className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4">
        {ERP_NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter((item) => {
            if (item.deptKey === 'finance' || item.href === '/finance') {
              return isFinanceDept || isExec;
            }
            if (item.deptKey === 'ceo' || item.href === '/projects' || item.href === '/dashboard') {
              return isExec;
            }
            return true;
          });

          if (visibleItems.length === 0) return null;

          const isGroupCollapsed = !!collapsedGroups[group.title];

          return (
            <div key={group.title} className="space-y-1">
              {!isCollapsed ? (
                <button
                  type="button"
                  onClick={() => toggleGroup(group.title)}
                  className="w-full flex items-center justify-between px-2 py-1 text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 hover:text-[#053229] dark:hover:text-[#38bdf8] transition-colors cursor-pointer"
                >
                  <span>{group.title}</span>
                  <ChevronDown
                    className={`w-3 h-3 transition-transform duration-150 ${
                      isGroupCollapsed ? '-rotate-90' : ''
                    }`}
                  />
                </button>
              ) : (
                <div className="h-px bg-slate-300/60 dark:bg-slate-400/15 my-2 mx-1" title={group.title} />
              )}

              {(!isGroupCollapsed || isCollapsed) && (
                <div className="space-y-1">
                  {visibleItems.map((item, idx) => {
                    const Icon = item.icon;
                    const isActive =
                      pathname === item.href ||
                      (item.href !== '/dashboard' && pathname.startsWith(item.href));

                    return (
                      <Link
                        key={`${group.title}-${item.name}-${idx}`}
                        href={item.href}
                        onClick={onCloseMobile}
                        className={`group relative flex items-center gap-3 px-2.5 py-2 min-h-[44px] md:min-h-0 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                          isActive
                            ? 'bg-white/95 text-[#053229] skeuo-btn border border-white shadow-[0_6px_16px_-4px_rgba(15,23,42,0.12)] dark:bg-[#38bdf8]/15 dark:text-white dark:border-[#38bdf8]/40 dark:shadow-[0_0_16px_rgba(56,189,248,0.3)]'
                            : 'text-slate-600 dark:text-slate-300/80 hover:text-slate-900 dark:hover:text-white hover:bg-white/60 dark:hover:bg-slate-800/45 border border-transparent'
                        } ${isCollapsed ? 'justify-center px-0' : ''}`}
                        title={isCollapsed ? `${group.title} • ${item.name}` : undefined}
                      >
                        <div
                          className={`shrink-0 transition-all group-hover:scale-110 ${
                            isCollapsed ? 'p-1.5 rounded-lg' : ''
                          } ${
                            isActive
                              ? 'text-[#053229] dark:text-[#38bdf8]'
                              : 'text-slate-500 dark:text-slate-400 group-hover:text-[#053229] dark:group-hover:text-[#38bdf8]'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </div>

                        {!isCollapsed && (
                          <div className="flex-1 flex items-center justify-between truncate">
                            <span className="truncate">{item.name}</span>
                            {item.badge && (
                              <span
                                className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded-md uppercase border ${
                                  isActive
                                    ? 'bg-[#053229]/10 text-[#053229] border-[#053229]/20 dark:bg-[#38bdf8]/20 dark:text-[#38bdf8] dark:border-[#38bdf8]/40'
                                    : item.badgeColor ||
                                      'bg-slate-900/5 text-slate-700 border-slate-900/10 dark:bg-[#10b981]/15 dark:text-[#10b981] dark:border-[#10b981]/30'
                                }`}
                              >
                                {item.badge}
                              </span>
                            )}
                          </div>
                        )}

                        {isCollapsed && (
                          <div className="absolute left-full ml-3 px-2.5 py-1.5 glass-panel rounded-xl text-xs font-bold whitespace-nowrap opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity shadow-xl z-50 text-slate-900 dark:text-white">
                            <div className="text-[9px] font-mono uppercase text-[#053229] dark:text-[#38bdf8]">
                              {group.title}
                            </div>
                            <div>{item.name}</div>
                          </div>
                        )}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Bottom Controls / Collapse Toggle */}
      <div className="p-2.5 border-t border-slate-300/60 dark:border-slate-400/15 shrink-0">
        <button
          type="button"
          onClick={onToggleCollapse}
          className="hidden md:flex w-full items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 skeuo-well hover:bg-white/75 dark:hover:bg-slate-800/60 transition-all cursor-pointer"
          title={isCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar to Icon Rail'}
        >
          {isCollapsed ? (
            <ChevronRight className="w-4 h-4 text-[#053229] dark:text-[#38bdf8]" />
          ) : (
            <>
              <ChevronLeft className="w-4 h-4 text-[#053229] dark:text-[#38bdf8]" />
              <span className="font-mono text-[11px] uppercase tracking-wider">Collapse Dock</span>
            </>
          )}
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Persistent Floating Glass Dock */}
      <aside
        className={`print:hidden hidden md:flex flex-col shrink-0 h-[calc(100dvh-1.5rem)] sticky top-3 m-3 mr-0 z-30 transition-all duration-350 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isCollapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Backdrop & Sidebar */}
      {isMobileOpen && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 z-50 md:hidden bg-black/55 backdrop-blur-sm animate-in fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="fixed left-3 top-[max(0.75rem,env(safe-area-inset-top))] bottom-[max(0.75rem,env(safe-area-inset-bottom))] w-72 max-w-[85vw] animate-in slide-in-from-left duration-200"
          >
            {sidebarContent}
          </div>
        </div>
      )}
    </>
  );
}
