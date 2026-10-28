'use client';

import React, { useState } from 'react';
import { useTheme } from '@/context/ThemeContext';
import { studioToast } from '@/lib/toast';
import {
  ShieldCheck,
  X,
  Copy,
  Check,
  Layers,
  Cpu,
  Database,
  Globe,
  Terminal,
  Sparkles,
  LayoutDashboard,
  Compass,
  HardHat,
  Truck,
  Users2,
  Wallet,
  Landmark,
} from 'lucide-react';

export default function AboutSystemModal() {
  const { isAboutModalOpen, closeAbout, themeMode, colorTheme } = useTheme();
  const [copied, setCopied] = useState(false);

  if (!isAboutModalOpen) return null;

  const systemSpecs = {
    osName: 'Archemist Studio OS',
    version: 'v2.4.0',
    edition: 'Enterprise Architecture & Construction Edition',
    framework: 'Next.js 16.3.6 (Turbopack Engine)',
    runtime: 'React 19 (Server & Client Components)',
    database: 'Supabase PostgreSQL (Realtime WebSocket Broadcast)',
    styling: 'Tailwind CSS v4 & Architectural Tokens',
    buildDate: 'October 2026',
    activeTheme: `${themeMode.toUpperCase()} (${colorTheme})`,
    license: 'Proprietary Studio Commercial License',
  };

  const handleCopyDiagnostics = () => {
    const text = `
=== ARCHEMIST STUDIO OS DIAGNOSTIC INFO ===
System: ${systemSpecs.osName} ${systemSpecs.version}
Edition: ${systemSpecs.edition}
Framework: ${systemSpecs.framework}
Runtime: ${systemSpecs.runtime}
Database: ${systemSpecs.database}
Theme: ${systemSpecs.activeTheme}
Build Date: ${systemSpecs.buildDate}
User Agent: ${typeof navigator !== 'undefined' ? navigator.userAgent : 'Server'}
Timestamp: ${new Date().toISOString()}
===========================================
    `.trim();

    navigator.clipboard.writeText(text);
    setCopied(true);
    studioToast.success('Diagnostics Copied', 'System information copied to clipboard.');
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-[120] bg-[#053229]/70 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-white dark:bg-[#121a18] border border-[#A78D78]/30 dark:border-[#72B0AB]/30 rounded-3xl w-full max-w-xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        
        {/* Modal Header */}
        <div className="px-6 py-5 bg-[#053229] dark:bg-[#091513] text-[#E1D4C2] flex items-center justify-between border-b border-[#72B0AB]/20 shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-[#72B0AB]/20 border border-[#72B0AB]/40 text-[#72B0AB]">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base text-[#E1D4C2]">About System</h3>
                <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-[#72B0AB]/20 text-[#BCDDDC] border border-[#72B0AB]/30 uppercase">
                  v2.4.0 Production
                </span>
              </div>
              <p className="text-xs text-[#BCDDDC] font-mono mt-0.5">
                Archemist Studio OS &bull; Enterprise Operations Architecture
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeAbout}
            className="p-1.5 rounded-xl hover:bg-white/10 text-[#E1D4C2] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-5 text-[#053229] dark:text-[#E1D4C2]">
          
          {/* Main Brand Card */}
          <div className="p-4 rounded-2xl bg-gradient-to-br from-[#053229] to-[#074337] text-[#E1D4C2] border border-[#72B0AB]/30 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-[#72B0AB] flex items-center justify-center text-[#053229] font-black text-sm shadow-xs">
                  A
                </div>
                <div>
                  <h4 className="font-black text-sm tracking-wide text-white">Archemist Studio OS</h4>
                  <span className="text-[10px] text-[#BCDDDC] font-mono">
                    Integrated Design, Fieldwork &amp; Governance Suite
                  </span>
                </div>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 font-bold">
                Healthy &bull; Online
              </span>
            </div>
            <p className="text-xs text-[#BCDDDC] leading-relaxed pt-1">
              Purpose-built for high-velocity architectural commissions, multi-trade contractor management, 
              real-time site engineering, and statutory HR governance.
            </p>
          </div>

          {/* Technical Specifications Grid */}
          <div className="space-y-2">
            <span className="text-[10px] font-mono uppercase font-bold text-[#355E58] dark:text-[#72B0AB] flex items-center gap-1.5">
              <Terminal className="w-3.5 h-3.5 text-[#72B0AB]" />
              <span>Technical Platform Stack</span>
            </span>

            <div className="grid grid-cols-2 gap-2 text-xs font-mono">
              <div className="p-2.5 rounded-xl bg-[#FAF8F5] dark:bg-[#152320] border border-[#A78D78]/20 dark:border-white/10 space-y-0.5">
                <span className="text-[9px] text-[#A78D78] uppercase block">Framework Engine</span>
                <span className="font-bold text-xs text-[#053229] dark:text-[#E1D4C2] block">Next.js 16.3.6</span>
                <span className="text-[9px] text-[#355E58] dark:text-[#BCDDDC]">Turbopack App Router</span>
              </div>

              <div className="p-2.5 rounded-xl bg-[#FAF8F5] dark:bg-[#152320] border border-[#A78D78]/20 dark:border-white/10 space-y-0.5">
                <span className="text-[9px] text-[#A78D78] uppercase block">Database &amp; Sync</span>
                <span className="font-bold text-xs text-[#053229] dark:text-[#E1D4C2] block">Supabase Postgres</span>
                <span className="text-[9px] text-[#355E58] dark:text-[#BCDDDC]">Postgres Realtime WebSocket</span>
              </div>

              <div className="p-2.5 rounded-xl bg-[#FAF8F5] dark:bg-[#152320] border border-[#A78D78]/20 dark:border-white/10 space-y-0.5">
                <span className="text-[9px] text-[#A78D78] uppercase block">Client Runtime</span>
                <span className="font-bold text-xs text-[#053229] dark:text-[#E1D4C2] block">React 19</span>
                <span className="text-[9px] text-[#355E58] dark:text-[#BCDDDC]">Concurrent Server Components</span>
              </div>

              <div className="p-2.5 rounded-xl bg-[#FAF8F5] dark:bg-[#152320] border border-[#A78D78]/20 dark:border-white/10 space-y-0.5">
                <span className="text-[9px] text-[#A78D78] uppercase block">Active Theme</span>
                <span className="font-bold text-xs text-[#053229] dark:text-[#E1D4C2] block capitalize">
                  {themeMode} &bull; {colorTheme}
                </span>
                <span className="text-[9px] text-[#355E58] dark:text-[#BCDDDC]">DOM Data Attributes Synced</span>
              </div>
            </div>
          </div>

          {/* Integrated Modules */}
          <div className="space-y-2">
            <span className="text-[10px] font-mono uppercase font-bold text-[#355E58] dark:text-[#72B0AB] flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-[#72B0AB]" />
              <span>Core Operational Modules</span>
            </span>

            <div className="divide-y divide-[#A78D78]/15 dark:divide-white/10 border border-[#A78D78]/20 dark:border-white/10 rounded-2xl bg-white dark:bg-[#121a18] text-xs">
              <div className="p-2.5 flex items-center justify-between">
                <span className="font-bold text-[#053229] dark:text-[#E1D4C2] flex items-center gap-2">
                  <LayoutDashboard className="w-3.5 h-3.5 text-[#72B0AB]" />
                  <span>Executive Cockpit</span>
                </span>
                <span className="text-[10px] font-mono text-[#A78D78]">Pipeline Matrix &bull; Multi-Sort</span>
              </div>

              <div className="p-2.5 flex items-center justify-between">
                <span className="font-bold text-[#053229] dark:text-[#E1D4C2] flex items-center gap-2">
                  <Compass className="w-3.5 h-3.5 text-[#A78D78]" />
                  <span>Architecture Hub</span>
                </span>
                <span className="text-[10px] font-mono text-[#A78D78]">Drawing Releases &bull; Cross-Notes</span>
              </div>

              <div className="p-2.5 flex items-center justify-between">
                <span className="font-bold text-[#053229] dark:text-[#E1D4C2] flex items-center gap-2">
                  <HardHat className="w-3.5 h-3.5 text-[#B89D47]" />
                  <span>Civil &amp; Site Operations</span>
                </span>
                <span className="text-[10px] font-mono text-[#A78D78]">DSR &bull; Snag Register &bull; BOQ</span>
              </div>

              <div className="p-2.5 flex items-center justify-between">
                <span className="font-bold text-[#053229] dark:text-[#E1D4C2] flex items-center gap-2">
                  <Truck className="w-3.5 h-3.5 text-[#72B0AB]" />
                  <span>Procurement &amp; Logistics</span>
                </span>
                <span className="text-[10px] font-mono text-[#A78D78]">Challans &bull; Vendor Allocations</span>
              </div>

              <div className="p-2.5 flex items-center justify-between">
                <span className="font-bold text-[#053229] dark:text-[#E1D4C2] flex items-center gap-2">
                  <Users2 className="w-3.5 h-3.5 text-[#FE9179]" />
                  <span>People &amp; HR Governance</span>
                </span>
                <span className="text-[10px] font-mono text-[#A78D78]">Staff Dossiers &bull; Attendance Matrix</span>
              </div>

              <div className="p-2.5 flex items-center justify-between">
                <span className="font-bold text-[#053229] dark:text-[#E1D4C2] flex items-center gap-2">
                  <Wallet className="w-3.5 h-3.5 text-[#72B0AB]" />
                  <span>Office Admin &amp; Petty Cash</span>
                </span>
                <span className="text-[10px] font-mono text-[#A78D78]">Admin &rarr; HR &rarr; CEO Dual Approval</span>
              </div>

              <div className="p-2.5 flex items-center justify-between">
                <span className="font-bold text-[#053229] dark:text-[#E1D4C2] flex items-center gap-2">
                  <Landmark className="w-3.5 h-3.5 text-[#BCDDDC]" />
                  <span>Finance &amp; Commercial Hub</span>
                </span>
                <span className="text-[10px] font-mono text-[#A78D78]">Milestones &bull; Challans &bull; Payroll</span>
              </div>
            </div>
          </div>

          {/* Legal / Copyright Footer */}
          <div className="text-center pt-2 border-t border-[#A78D78]/20 dark:border-white/10 text-[10px] font-mono text-[#A78D78]">
            &copy; 2026 Archemist Studio. All rights reserved. &bull; Build 2026.10.27
          </div>

        </div>

        {/* Modal Footer */}
        <div className="px-6 py-4 bg-[#FAF8F5] dark:bg-[#091513] border-t border-[#A78D78]/20 flex items-center justify-between shrink-0">
          <button
            type="button"
            onClick={handleCopyDiagnostics}
            className="px-3.5 py-1.5 rounded-xl border border-[#A78D78]/30 dark:border-white/20 text-xs font-bold text-[#355E58] dark:text-[#BCDDDC] hover:bg-white dark:hover:bg-black/20 transition-all flex items-center gap-1.5 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 text-[#72B0AB]" />}
            <span>{copied ? 'Copied' : 'Copy System Diagnostics'}</span>
          </button>

          <button
            type="button"
            onClick={closeAbout}
            className="px-5 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold transition-all shadow-md cursor-pointer"
          >
            Close
          </button>
        </div>

      </div>
    </div>
  );
}
