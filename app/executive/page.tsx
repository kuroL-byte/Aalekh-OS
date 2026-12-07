// app/(executive)/page.tsx
'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabaseClient';
import { useAuth, getDepartmentHome } from '@/context/AuthContext';
import { FEATURE_FLAGS } from '@/lib/featureFlags';
import {
  ShieldAlert,
  GitPullRequest,
  ArrowRight,
  TrendingUp,
  Building2,
  CheckCircle2,
  Clock,
  Sparkles
} from 'lucide-react';

export default function CEOExecutiveHome() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [stats, setStats] = useState({
    pendingApprovals: 0,
    criticalItems: 0,
    activeProjects: 0,
    vipClientsCount: 0,
  });

  const supabase = createClient();

  useEffect(() => {
    if (!FEATURE_FLAGS.ENABLE_EXECUTIVE_DASHBOARD) {
      if (!authLoading) {
        router.replace(user ? getDepartmentHome(user.department) : '/login');
      }
      return;
    }

    async function fetchHomePulse() {
      const [approvals, projects, clients] = await Promise.all([
        supabase.from('executive_approvals').select('priority', { count: 'exact' }).eq('status', 'pending'),
        supabase.from('projects').select('*', { count: 'exact' }),
        supabase.from('key_clients').select('*', { count: 'exact' }),
      ]);

      const criticals = approvals.data?.filter((a) => a.priority === 'critical').length || 0;

      setStats({
        pendingApprovals: approvals.count || 0,
        criticalItems: criticals,
        activeProjects: projects.count || 0,
        vipClientsCount: clients.count || 0,
      });
    }

    fetchHomePulse();
  }, [authLoading, router, user]);

  if (!FEATURE_FLAGS.ENABLE_EXECUTIVE_DASHBOARD) {
    return null;
  }

  return (
    <div className="w-full p-6 space-y-8">
      
      {/* MORNING BRIEFING BANNER */}
      <div className="relative overflow-hidden bg-linear-to-r from-gray-900 via-gray-800 to-black text-white p-8 rounded-2xl border border-gray-800 shadow-xl">
        <div className="relative z-10 space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-semibold">
            <Sparkles className="w-3.5 h-3.5" /> Executive Pulse Overview
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight">Welcome back, CEO.</h1>
          <p className="text-sm text-gray-300 max-w-2xl leading-relaxed">
            You have <strong className="text-white">{stats.pendingApprovals} pending decisions</strong> ({stats.criticalItems} marked critical) requiring your direct sign-off today. Your portfolio currently spans <strong className="text-white">{stats.activeProjects} active pipeline projects</strong>.
          </p>
        </div>

        {/* Subtle Background Pattern */}
        <div className="absolute -right-10 -bottom-10 opacity-10 pointer-events-none">
          <ShieldAlert className="w-80 h-80 text-white" />
        </div>
      </div>

      {/* DUAL DASHBOARD LAUNCHPAD */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        
        {/* PORTAL 1: PRIORITY COCKPIT */}
        <Link
          href="/dashboard"
          className="group relative bg-white border border-gray-200 rounded-2xl p-7 hover:border-gray-900 transition-all shadow-sm hover:shadow-md flex flex-col justify-between"
        >
          <div className="space-y-4">
            <div className="w-12 h-12 rounded-xl bg-red-50 border border-red-200 text-red-600 flex items-center justify-center font-bold transition-transform group-hover:scale-105">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-red-600">Daily Decision Center</span>
              <h3 className="text-xl font-bold text-gray-900 mt-0.5">CEO Priority & Action Cockpit</h3>
              <p className="text-xs text-gray-500 mt-2 leading-relaxed">
                Review one-click approvals (Leave, Budget, Escalations), high-stake meeting prep notes, and critical executive tasks.
              </p>
            </div>
          </div>

          <div className="mt-8 pt-4 border-t border-gray-100 flex items-center justify-between text-xs font-bold text-gray-900 group-hover:text-red-600 transition-colors">
            <span>Launch Action Cockpit</span>
            <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
          </div>
        </Link>

        {/* PORTAL 2: PROJECT PIPELINE */}
        <Link
          href="/dashboard"
          className="group relative bg-white border border-gray-200 rounded-2xl p-7 hover:border-gray-900 transition-all shadow-sm hover:shadow-md flex flex-col justify-between"
        >
          <div className="space-y-4">
            <div className="w-12 h-12 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center font-bold transition-transform group-hover:scale-105">
              <GitPullRequest className="w-6 h-6" />
            </div>
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-600">Macro Execution View</span>
              <h3 className="text-xl font-bold text-gray-900 mt-0.5">Project Pipeline Dashboard</h3>
              <p className="text-xs text-gray-500 mt-2 leading-relaxed">
                Monitor stage progression, overall execution health, active site blockers, and client milestones across all company operations.
              </p>
            </div>
          </div>

          <div className="mt-8 pt-4 border-t border-gray-100 flex items-center justify-between text-xs font-bold text-gray-900 group-hover:text-emerald-600 transition-colors">
            <span>Launch Pipeline Overview</span>
            <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
          </div>
        </Link>

      </div>

      {/* QUICK STATS METRIC GRID */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white border border-gray-200/80 p-4 rounded-xl">
          <div className="flex items-center gap-2 text-gray-400 text-xs font-semibold mb-1">
            <Clock className="w-4 h-4 text-amber-500" /> Pending Approvals
          </div>
          <p className="text-2xl font-bold text-gray-900">{stats.pendingApprovals}</p>
        </div>

        <div className="bg-white border border-gray-200/80 p-4 rounded-xl">
          <div className="flex items-center gap-2 text-gray-400 text-xs font-semibold mb-1">
            <ShieldAlert className="w-4 h-4 text-red-500" /> Critical Escalations
          </div>
          <p className="text-2xl font-bold text-gray-900">{stats.criticalItems}</p>
        </div>

        <div className="bg-white border border-gray-200/80 p-4 rounded-xl">
          <div className="flex items-center gap-2 text-gray-400 text-xs font-semibold mb-1">
            <TrendingUp className="w-4 h-4 text-emerald-500" /> Active Pipeline
          </div>
          <p className="text-2xl font-bold text-gray-900">{stats.activeProjects} Projects</p>
        </div>

        <div className="bg-white border border-gray-200/80 p-4 rounded-xl">
          <div className="flex items-center gap-2 text-gray-400 text-xs font-semibold mb-1">
            <Building2 className="w-4 h-4 text-blue-500" /> Key Clients
          </div>
          <p className="text-2xl font-bold text-gray-900">{stats.vipClientsCount} Accounts</p>
        </div>
      </div>

    </div>
  );
}