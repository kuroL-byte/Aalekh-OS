'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import {
  Compass,
  Palette,
  HardHat,
  GitPullRequest,
  LayoutDashboard,
  Home,
  Users,
  LogOut,
  ShieldCheck,
} from 'lucide-react';

export default function NavigationHeader() {
  const pathname = usePathname();
  const { user, logout } = useAuth();

  if (pathname === '/login' || !user) return null;

  const allNavLinks = [
    { label: 'Executive Home', href: '/', icon: Home, roles: ['ceo'] },
    { label: 'CEO Cockpit', href: '/dashboard', icon: LayoutDashboard, roles: ['ceo'] },
    { label: '16-Stage Pipeline', href: '/pipeline', icon: GitPullRequest, roles: ['ceo', 'architecture', 'design', 'site_engineering', 'procurement'] },
    { label: 'Architecture', href: '/architecture', icon: Compass, roles: ['ceo', 'architecture'] },
    { label: 'Design Studio', href: '/design', icon: Palette, roles: ['ceo', 'design', 'architecture'] },
    { label: 'Site Operations', href: '/site', icon: HardHat, roles: ['ceo', 'site_engineering'] },
    { label: 'HR Administration', href: '/hr', icon: Users, roles: ['ceo', 'hr'] },
  ];

  const visibleLinks = allNavLinks.filter((link) => link.roles.includes(user.department));

  return (
    <header className="sticky top-0 z-50 bg-[#111113] border-b border-zinc-800 px-4 lg:px-6 py-2.5 shadow-lg">
      <div className="w-full flex flex-wrap items-center justify-between gap-3">
        
        
        <div className="flex items-center gap-3 shrink-0">
          <div className="p-2 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-emerald-400">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="flex flex-col">
            <div className="flex items-center gap-2">
              <span className="font-extrabold text-xs lg:text-sm tracking-wide text-white uppercase font-sans">
                Archemist Ops
              </span>
              <span className="text-[10px] font-mono px-2 py-0.2 rounded bg-emerald-950/80 text-emerald-300 border border-emerald-700 font-bold uppercase">
                {user.department.replace('_', ' ')}
              </span>
            </div>
            <p className="text-xs text-zinc-300 font-medium tracking-tight">
              {user.full_name} <span className="text-zinc-500 font-normal">&bull;</span> <span className="text-white font-semibold">{user.designation}</span>
            </p>
          </div>
        </div>

        {/* DYNAMIC NAVIGATION LINKS (NO HORIZONTAL SCROLLBAR) */}
        <div className="flex flex-wrap items-center gap-1.5 justify-end">
          <nav className="flex flex-wrap items-center gap-1">
            {visibleLinks.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href;

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold tracking-tight transition-all ${
                    isActive
                      ? 'bg-white text-zinc-950 font-bold shadow-sm'
                      : 'text-zinc-300 hover:text-white hover:bg-zinc-800/80'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-emerald-600' : 'text-zinc-400'}`} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          
          <button
            onClick={logout}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-red-400 hover:text-red-300 hover:bg-red-950/40 border border-red-900/40 transition-all shrink-0 ml-1"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>

      </div>
    </header>
  );
}