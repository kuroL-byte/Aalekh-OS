'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth, getDepartmentHome } from '@/context/AuthContext';
import ApplyLeaveModal from '@/components/ApplyLeaveModal';
import {
  Compass,
  HardHat,
  Truck,
  Users2,
  LayoutDashboard,
  LogOut,
  Menu,
  X,
  CalendarDays
} from 'lucide-react';

interface NavItem {
  name: string;
  href: string;
  icon: React.ElementType;
  deptKey: string;
}

const ALL_NAV_ITEMS: NavItem[] = [
  { name: 'Executive Cockpit', href: '/dashboard', icon: LayoutDashboard, deptKey: 'ceo' },
  { name: 'Architecture', href: '/architecture', icon: Compass, deptKey: 'architecture' },
  { name: 'Civil & Site', href: '/site', icon: HardHat, deptKey: 'site_engineering' },
  { name: 'Procurement', href: '/procurement', icon: Truck, deptKey: 'procurement' },
  { name: 'People & HR', href: '/hr', icon: Users2, deptKey: 'hr' },
];

export default function StudioNav() {
  const pathname = usePathname();
  const { user, loading, signOut } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isLeaveModalOpen, setIsLeaveModalOpen] = useState(false);

  // SUPPRESS top navbar completely on /dashboard (CEO Cockpit has its own dynamic left dropdown)
  if (loading || !user || pathname === '/login' || pathname === '/dashboard') {
    return null;
  }

  const userDept = (user.department || '').toLowerCase().trim();
  const isCEO = userDept === 'ceo';

  const visibleNavItems = ALL_NAV_ITEMS.filter((item) => {
    if (isCEO) return true;
    return item.deptKey === userDept;
  });

  const defaultLanding = getDepartmentHome(userDept);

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
          <div className="hidden md:flex items-center gap-3">
            {!isCEO && (
              <button
                type="button"
                onClick={() => setIsLeaveModalOpen(true)}
                className="px-3 py-1.5 bg-[#355E58] hover:bg-[#72B0AB] hover:text-[#053229] text-[#E1D4C2] border border-[#A78D78]/40 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shadow-2xs cursor-pointer"
              >
                <CalendarDays className="w-3.5 h-3.5" />
                <span>Apply Leave</span>
              </button>
            )}

            <div className="flex items-center gap-2.5 pl-3 border-l border-[#A78D78]/30">
              <div className="text-right">
                <div className="text-xs font-extrabold text-[#E1D4C2] truncate max-w-[140px]">
                  {user.full_name}
                </div>
                <div className="text-[10px] font-mono uppercase tracking-wider text-[#BCDDDC]">
                  {isCEO ? 'Executive CEO' : userDept.replace('_', ' ')}
                </div>
              </div>

              <div className="w-8 h-8 rounded-full bg-[#A78D78] text-[#053229] font-black text-xs flex items-center justify-center border border-[#E1D4C2]/30 shadow-xs">
                {user.full_name?.charAt(0)?.toUpperCase() || 'U'}
              </div>

              <button
                type="button"
                onClick={() => signOut()}
                className="px-2.5 py-1.5 rounded-xl text-xs font-bold text-[#E1D4C2]/80 hover:text-[#FE9179] hover:bg-[#355E58]/50 transition-all flex items-center gap-1.5 ml-1 border border-transparent hover:border-[#FE9179]/30 cursor-pointer"
                title="Sign out"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>

          {/* Mobile Toggle */}
          <div className="flex md:hidden items-center gap-2">
            {!isCEO && (
              <button
                type="button"
                onClick={() => setIsLeaveModalOpen(true)}
                className="p-2 rounded-xl bg-[#355E58] text-[#E1D4C2] text-xs font-bold flex items-center gap-1"
              >
                <CalendarDays className="w-4 h-4" />
              </button>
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
                  {userDept.replace('_', ' ')}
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
          </div>
        )}
      </header>

      <ApplyLeaveModal
        isOpen={isLeaveModalOpen}
        onClose={() => setIsLeaveModalOpen(false)}
      />
    </>
  );
}