'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { studioToast } from '@/lib/toast';
import {
  Compass,
  Building,
  HardHat,
  Truck,
  Users2,
  LayoutDashboard,
  LogOut,
  Menu,
  X,
  ChevronDown,
  ShieldCheck
} from 'lucide-react';

interface NavItem {
  name: string;
  href: string;
  icon: React.ElementType;
  allowedDepts: string[];
}

const NAVIGATION_ITEMS: NavItem[] = [
  {
    name: 'Executive Cockpit',
    href: '/dashboard',
    icon: LayoutDashboard,
    allowedDepts: ['ceo'],
  },
  {
    name: 'Architecture',
    href: '/architecture',
    icon: Compass,
    allowedDepts: ['ceo', 'architecture', 'design'],
  },
  {
    name: 'Civil & Site',
    href: '/site',
    icon: HardHat,
    allowedDepts: ['ceo', 'site_engineering', 'architecture'],
  },
  {
    name: 'Procurement',
    href: '/procurement',
    icon: Truck,
    allowedDepts: ['ceo', 'procurement', 'site_engineering'],
  },
  {
    name: 'People & HR',
    href: '/hr',
    icon: Users2,
    allowedDepts: ['ceo', 'hr'],
  },
];

export default function StudioNav() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Hide on login screen
  if (!user || pathname === '/login') {
    return null;
  }

  const isCEO = user.department === 'ceo';

  // Filter items: CEO sees all 5; other departments see authorized hubs only
  const visibleNavItems = NAVIGATION_ITEMS.filter((item) =>
    isCEO || item.allowedDepts.includes(user.department)
  );

  const handleSignOut = async () => {
    try {
      await logout();
      studioToast.info('Signed Out', 'Your studio session has ended securely.');
      router.push('/login');
    } catch {
      studioToast.error('Sign Out Failed', 'Please try again.');
    }
  };

  return (
    <header className="bg-[#053229] border-b border-[#A78D78]/30 sticky top-0 z-50 text-[#E1D4C2]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          
          {/* Logo & Brand Identity */}
          <div className="flex items-center gap-6">
            <Link href={isCEO ? '/dashboard' : visibleNavItems[0]?.href || '/'} className="flex items-center gap-2.5">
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

            {/* Desktop Navigation Links */}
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

          {/* User Profile & Actions */}
          <div className="hidden md:flex items-center gap-3">
            <div className="flex items-center gap-2.5 pl-3 border-l border-[#A78D78]/30">
              <div className="text-right">
                <div className="text-xs font-extrabold text-[#E1D4C2] truncate max-w-[140px]">
                  {user.full_name}
                </div>
                <div className="text-[10px] font-mono uppercase tracking-wider text-[#BCDDDC]">
                  {user.department.replace('_', ' ')}
                </div>
              </div>

              <div className="w-8 h-8 rounded-full bg-[#A78D78] text-[#053229] font-black text-xs flex items-center justify-center border border-[#E1D4C2]/30 shadow-xs">
                {user.full_name?.charAt(0) || 'U'}
              </div>

              <button
                onClick={handleSignOut}
                className="p-1.5 rounded-xl text-[#E1D4C2]/70 hover:text-[#FE9179] hover:bg-[#355E58]/40 transition-colors ml-1 cursor-pointer"
                title="Sign out"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Mobile Hamburger Toggle */}
          <div className="flex md:hidden items-center gap-2">
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 rounded-xl text-[#E1D4C2] hover:bg-[#355E58]/50 cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5 text-[#72B0AB]" />}
            </button>
          </div>

        </div>
      </div>

      {/* Mobile Drawer Menu */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-[#A78D78]/30 bg-[#053229] px-4 pt-3 pb-5 space-y-2">
          <div className="p-2 rounded-xl bg-[#355E58]/30 border border-[#A78D78]/20 flex items-center justify-between mb-3">
            <div>
              <div className="text-xs font-bold text-[#E1D4C2]">{user.full_name}</div>
              <div className="text-[10px] font-mono text-[#BCDDDC] uppercase">
                {user.department.replace('_', ' ')}
              </div>
            </div>
            <button
              onClick={handleSignOut}
              className="text-xs font-bold text-[#FE9179] flex items-center gap-1 hover:underline cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign out
            </button>
          </div>

          <nav className="space-y-1">
            {visibleNavItems.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href || (item.href !== '/dashboard' && pathname.startsWith(item.href));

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
  );
}