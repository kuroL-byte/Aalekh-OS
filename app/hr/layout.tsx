'use client';

import React from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { ArrowLeft } from 'lucide-react';

export default function HRLayout({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const isCEO = user?.department === 'ceo';

  return (
    <div className="min-h-screen bg-[#E1D4C2] text-[#053229] flex flex-col font-sans selection:bg-[#A78D78] selection:text-white">
      <header className="bg-[#053229] text-[#E1D4C2] border-b border-[#A78D78]/30 sticky top-0 z-40 shadow-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-4">
              <Link
                href={isCEO ? '/' : '/pipeline'}
                className="p-1.5 rounded-xl bg-[#355E58]/50 hover:bg-[#A78D78]/40 text-[#E1D4C2] border border-[#A78D78]/30 transition-colors"
                title="Return to operational app"
              >
                <ArrowLeft className="w-4 h-4" />
              </Link>
              <div>
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#A78D78]" />
                  <span className="text-xs font-mono font-bold tracking-widest uppercase text-[#BCDDDC]">
                    Archemist Studio
                  </span>
                </div>
                <h1 className="text-sm md:text-base font-extrabold tracking-tight text-[#E1D4C2]">
                  People, Culture & Resource Command
                </h1>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <span className="hidden sm:inline-flex px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-[#355E58]/50 border border-[#A78D78]/40 text-[#E1D4C2]">
                Access: {user?.department.toUpperCase()}
              </span>
              <div className="w-8 h-8 rounded-full bg-[#A78D78] text-[#053229] font-extrabold text-xs flex items-center justify-center shadow-xs border border-[#E1D4C2]/30">
                {user?.full_name?.charAt(0) || 'H'}
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8">
        {children}
      </main>
    </div>
  );
}