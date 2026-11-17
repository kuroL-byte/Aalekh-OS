'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Compass, Home, LogIn, ShieldAlert } from 'lucide-react';

export default function NotFound() {
  const router = useRouter();

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-slate-900 dark:text-slate-100 relative overflow-hidden flex items-center justify-center p-4 sm:p-6">
      {/* Ambient Midnight Cobalt & Emerald Spotlight */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0" aria-hidden="true">
        <div className="absolute inset-0" style={{ background: 'var(--bg-spotlight)' }} />
        <div
          className="ambient-orb absolute -top-28 -left-24 w-[480px] h-[480px] rounded-full opacity-25 dark:opacity-45"
          style={{
            background: 'radial-gradient(circle, rgba(37, 99, 235, 0.38) 0%, transparent 72%)',
            filter: 'blur(120px)',
          }}
        />
        <div
          className="ambient-orb absolute -bottom-28 -right-24 w-[460px] h-[460px] rounded-full opacity-20 dark:opacity-30"
          style={{
            background: 'radial-gradient(circle, rgba(16, 185, 129, 0.30) 0%, transparent 72%)',
            filter: 'blur(120px)',
            animationDelay: '-6s',
          }}
        />
        {/* Subtle Architectural Drafting Grid */}
        <div
          className="absolute inset-0 opacity-[0.06] dark:opacity-[0.08]"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(56,189,248,0.45) 1px, transparent 1px), linear-gradient(to bottom, rgba(56,189,248,0.45) 1px, transparent 1px)',
            backgroundSize: '42px 42px',
          }}
        />
      </div>

      <main className="relative z-10 w-full max-w-xl glass-panel rounded-3xl p-7 sm:p-10 text-center space-y-6">
        {/* Diagnostic Error Marker */}
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-500/12 border border-rose-400/35 text-rose-600 dark:text-rose-300 text-[11px] font-mono font-bold uppercase tracking-widest">
          <ShieldAlert className="w-3.5 h-3.5" />
          <span>ERR_BLUEPRINT_404 &bull; Coordinate Not Mapped</span>
        </div>

        {/* Display 404 Typography */}
        <div className="space-y-2">
          <div className="relative inline-flex items-center justify-center">
            <span className="text-7xl sm:text-8xl font-black tracking-tighter bg-gradient-to-br from-[#2563eb] via-[#38bdf8] to-[#10b981] bg-clip-text text-transparent select-none drop-shadow-sm">
              404
            </span>
            <Compass className="w-7 h-7 text-[#38bdf8] absolute -top-1 -right-8 animate-spin" style={{ animationDuration: '14s' }} />
          </div>

          <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 dark:text-white">
            Architectural Drawing Not Found
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300/80 max-w-md mx-auto leading-relaxed">
            The workspace route or commission coordinate you requested has been moved, archived, or does not exist in Archemist Studio OS v2.
          </p>
        </div>

        {/* Quick Recovery Telemetry Card */}
        <div className="rounded-2xl skeuo-well p-4 text-left space-y-1.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
          <div className="flex items-center justify-between">
            <span className="text-slate-400">SYSTEM STATUS</span>
            <span className="text-[#10b981] font-bold">ONLINE &bull; IST SYNCED</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-400">RECOMMENDED ACTION</span>
            <span className="text-[#38bdf8] font-bold">Return to Active Hub</span>
          </div>
        </div>

        {/* Navigation Actions */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
          <button
            type="button"
            onClick={() => router.back()}
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-bold skeuo-btn bg-white/85 dark:bg-slate-800/80 text-slate-800 dark:text-slate-200 border border-slate-300/60 dark:border-slate-400/20 flex items-center justify-center gap-2 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-[#38bdf8]" />
            <span>Go Back</span>
          </button>

          <Link
            href="/"
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl text-xs font-bold skeuo-btn bg-gradient-to-r from-[#2563eb] via-[#0ea5e9] to-[#10b981] text-white border border-white/25 shadow-[0_8px_24px_-4px_rgba(56,189,248,0.45)] flex items-center justify-center gap-2"
          >
            <Home className="w-3.5 h-3.5" />
            <span>Studio Home</span>
          </Link>

          <Link
            href="/login"
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-bold skeuo-btn bg-white/85 dark:bg-slate-800/80 text-slate-800 dark:text-slate-200 border border-slate-300/60 dark:border-slate-400/20 flex items-center justify-center gap-2"
          >
            <LogIn className="w-3.5 h-3.5 text-[#10b981]" />
            <span>Studio Login</span>
          </Link>
        </div>
      </main>
    </div>
  );
}
