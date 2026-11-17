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
      { name: 'Portfolio Hub', href: '/projects', icon: FolderKanban, badge: 'CEO', badgeColor: 'bg-emerald-500/20 text-emerald-400', deptKey: 'ceo' },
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
  activeTaskCount = 0,
  unreadNotificationCount = 0,
}: EnterpriseSidebarProps) {
  const pathname = usePathname();
  const { user } = useAuth();
  const isExec = isExecutiveRole(user?.department, user?.role_title, user?.designation);

  // Group accordion state (expanded by default)
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const toggleGroup = (title: string) => {
    if (isCollapsed) return;
    setCollapsedGroups((prev) => ({ ...prev, [title]: !prev[title] }));
  };

  const brandDestination = isExec ? '/dashboard' : getDepartmentHome(user?.department);

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#053229] border-r border-[#A78D78]/25 text-[#E1D4C2] select-none">
      {/* Brand Header */}
      <div className="h-16 flex items-center justify-between px-4 border-b border-[#A78D78]/20 shrink-0">
        <Link href={brandDestination} className="flex items-center gap-2.5 overflow-hidden group">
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

      {/* Navigation Groups List */}
      <div className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4 scrollbar-thin scrollbar-thumb-[#355E58]">
        {ERP_NAV_GROUPS.map((group) => {
          // Filter items based on user role and permissions
          const visibleItems = group.items.filter((item) => {
            // Portfolio Hub & Executive Cockpit & Pipeline Matrix are restricted to CEO & Executive leadership
            if (item.deptKey === 'ceo' || item.href === '/projects' || item.href === '/dashboard') {
              return isExec;
            }
            return true;
          });

          // Skip empty groups
          if (visibleItems.length === 0) return null;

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
                    className={`w-3 h-3 transition-transform duration-150 ${
                      isGroupCollapsed ? '-rotate-90' : ''
                    }`}
                  />
                </button>
              ) : (
                <div className="h-px bg-[#A78D78]/20 my-2 mx-1" title={group.title} />
              )}

              {/* Group Items */}
              {(!isGroupCollapsed || isCollapsed) && (
                <div className="space-y-0.5">
                  {visibleItems.map((item, idx) => {
                    const Icon = item.icon;
                    // Determine if active route
                    const isActive =
                      pathname === item.href ||
                      (item.href !== '/dashboard' && pathname.startsWith(item.href));

                    return (
                      <Link
                        key={`${group.title}-${item.name}-${idx}`}
                        href={item.href}
                        onClick={onCloseMobile}
                        className={`group relative flex items-center gap-3 px-2.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                          isActive
                            ? 'bg-[#355E58] text-[#E1D4C2] border border-[#72B0AB]/40 shadow-xs'
                            : 'text-[#E1D4C2]/75 hover:text-[#E1D4C2] hover:bg-[#355E58]/40 border border-transparent'
                        } ${isCollapsed ? 'justify-center px-0' : ''}`}
                        title={isCollapsed ? `${group.title} • ${item.name}` : undefined}
                      >
                        <div
                          className={`shrink-0 transition-transform group-hover:scale-110 ${
                            isActive ? 'text-[#72B0AB]' : 'text-[#A78D78] group-hover:text-[#BCDDDC]'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </div>

                        {!isCollapsed && (
                          <div className="flex-1 flex items-center justify-between truncate">
                            <span className="truncate">{item.name}</span>
                            {item.badge && (
                              <span
                                className={`text-[9px] font-mono font-bold px-1.5 py-0.2 rounded-md uppercase border border-[#72B0AB]/30 ${
                                  item.badgeColor || 'bg-[#72B0AB]/20 text-[#72B0AB]'
                                }`}
                              >
                                {item.badge}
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
        className={`hidden md:flex flex-col shrink-0 h-screen sticky top-0 z-30 transition-all duration-300 ease-in-out ${
          isCollapsed ? 'w-[68px]' : 'w-64'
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
