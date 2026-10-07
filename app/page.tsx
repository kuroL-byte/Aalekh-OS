

'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';
import {
  TrendingUp,
  ShieldAlert,
  GitPullRequest,
  Building2,
  ArrowRight,
  Clock,
  Sparkles,
  Layers,
  AlertTriangle,
  Compass,
  HardHat,
  Users
} from 'lucide-react';

interface MetricState {
  totalPipelineValue: number;
  activeProjectsCount: number;
  pendingApprovalsCount: number;
  criticalBlockersCount: number;
  vipClientsAtRisk: number;
  vipClientsCount: number;
}

interface QuickBlocker {
  id: string;
  title: string;
  priority: string;
  project_id?: string;
  created_at: string;
}

interface AtRiskClient {
  id: string;
  client_name: string;
  company_name?: string;
  health_status: 'happy' | 'needs_attention' | 'at_risk';
  total_project_value: number;
}

export default function CEOExecutiveHome() {
  const { user } = useAuth();
  const supabase = createClient();

  const [metrics, setMetrics] = useState<MetricState>({
    totalPipelineValue: 0,
    activeProjectsCount: 0,
    pendingApprovalsCount: 0,
    criticalBlockersCount: 0,
    vipClientsAtRisk: 0,
    vipClientsCount: 0,
  });

  const [urgentBlockers, setUrgentBlockers] = useState<QuickBlocker[]>([]);
  const [watchlistClients, setWatchlistClients] = useState<AtRiskClient[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadExecutiveIntelligence() {
      setLoading(true);

      const [projectsRes, approvalsRes, blockersRes, clientsRes] = await Promise.all([
        supabase.from('projects').select('total_budget'),
        supabase.from('executive_approvals').select('id, priority').eq('status', 'pending'),
        supabase.from('blocker_alerts').select('id, title, priority, project_id, created_at').order('created_at', { ascending: false }).limit(4),
        supabase.from('key_clients').select('id, client_name, company_name, health_status, total_project_value').order('total_project_value', { ascending: false }).limit(4),
      ]);

      const projectsData = projectsRes.data || [];
      const totalValue = projectsData.reduce((sum, p) => sum + (Number(p.total_budget) || 0), 0);

      const approvalsData = approvalsRes.data || [];
      const blockersData = blockersRes.data || [];
      const clientsData = (clientsRes.data as AtRiskClient[]) || [];

      const criticalCount = blockersData.filter((b) => b.priority?.toLowerCase() === 'critical').length;
      const atRiskClients = clientsData.filter((c) => c.health_status === 'at_risk' || c.health_status === 'needs_attention').length;

      setMetrics({
        totalPipelineValue: totalValue,
        activeProjectsCount: projectsData.length,
        pendingApprovalsCount: approvalsData.length,
        criticalBlockersCount: criticalCount,
        vipClientsAtRisk: atRiskClients,
        vipClientsCount: clientsData.length,
      });

      setUrgentBlockers(blockersData);
      setWatchlistClients(clientsData);
      setLoading(false);
    }

    loadExecutiveIntelligence();
  }, [supabase]);

  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(val || 0);
  };

  const todayFormatted = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date());

  return (
    <div className="min-h-screen bg-[#F7F6F2] p-4 md:p-8 space-y-8">
      
      {/* =========================================================
          EXECUTIVE MORNING BRIEFING BANNER
      ========================================================= */}
      <div className="relative overflow-hidden bg-gradient-to-br from-[#121214] via-[#1A1A1E] to-[#0A0A0C] border border-zinc-800 rounded-3xl p-6 md:p-10 shadow-xl text-white">
        <div className="relative z-10 space-y-4 max-w-3xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold">
            <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
            Executive Morning Briefing &bull; {todayFormatted}
          </div>

          <h1 className="text-2xl md:text-4xl font-extrabold tracking-tight text-white">
            Welcome, {user?.full_name || 'Chief Executive'}.
          </h1>

          <p className="text-sm md:text-base text-zinc-300 leading-relaxed font-normal">
            Your operations currently govern <strong className="text-white font-bold">{metrics.activeProjectsCount} active projects</strong> with an aggregate portfolio value of <strong className="text-emerald-400 font-mono font-bold">{formatCurrency(metrics.totalPipelineValue)}</strong>. There are <strong className="text-white font-bold">{metrics.pendingApprovalsCount} pending approvals</strong> and <strong className="text-red-400 font-bold">{metrics.criticalBlockersCount} critical site halts</strong> requiring your review today.
          </p>
        </div>

        {/* Ambient Badge Background Accent */}
        <div className="absolute -right-6 -bottom-10 opacity-10 pointer-events-none">
          <ShieldAlert className="w-72 h-72 text-white" />
        </div>
      </div>

      {/* =========================================================
          MACRO EXECUTIVE METRICS GRID
      ========================================================= */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 md:gap-5">
        
        {/* KPI 1: Total Contract Value */}
        <div className="bg-white border border-zinc-200/90 rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between text-zinc-500 mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Pipeline Value</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-xl md:text-2xl font-mono font-extrabold text-zinc-950">
            {formatCurrency(metrics.totalPipelineValue)}
          </div>
          <p className="text-[11px] text-zinc-500 mt-1">Across all execution phases</p>
        </div>

        {/* KPI 2: Active Pipeline Projects */}
        <div className="bg-white border border-zinc-200/90 rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between text-zinc-500 mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Active Workloads</span>
            <Layers className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-xl md:text-2xl font-extrabold text-zinc-950">
            {metrics.activeProjectsCount} <span className="text-xs text-zinc-500 font-medium">Projects</span>
          </div>
          <p className="text-[11px] text-zinc-500 mt-1">16-stage pipeline allocation</p>
        </div>

        {/* KPI 3: Pending Decisions */}
        <div className="bg-white border border-zinc-200/90 rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between text-zinc-500 mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Pending Actions</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-xl md:text-2xl font-extrabold text-zinc-950">
            {metrics.pendingApprovalsCount} <span className="text-xs text-zinc-500 font-medium">Decisions</span>
          </div>
          <p className="text-[11px] text-zinc-500 mt-1">Awaiting executive sign-off</p>
        </div>

        {/* KPI 4: VIP Client Health */}
        <div className="bg-white border border-zinc-200/90 rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between text-zinc-500 mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Accounts Flagged</span>
            <Building2 className="w-4 h-4 text-red-600" />
          </div>
          <div className="text-xl md:text-2xl font-extrabold text-zinc-950">
            {metrics.vipClientsAtRisk} <span className="text-xs text-zinc-500 font-medium">of {metrics.vipClientsCount} VIPs</span>
          </div>
          <p className="text-[11px] text-zinc-500 mt-1">Needs immediate touchpoint</p>
        </div>

      </div>

      {/* =========================================================
          PRIMARY DUAL LAUNCHPADS
      ========================================================= */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">

        {/* PORTAL 1: CEO PRIORITY COCKPIT */}
        <Link
          href="/dashboard"
          className="group relative bg-white border border-zinc-200 rounded-3xl p-7 shadow-xs hover:border-zinc-900 transition-all flex flex-col justify-between"
        >
          <div className="space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-red-50 border border-red-200 text-red-600 flex items-center justify-center font-bold transition-transform group-hover:scale-105">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-red-600">Decision & Action Engine</span>
              <h3 className="text-xl font-bold text-zinc-950 mt-1">Launch CEO Priority Cockpit</h3>
              <p className="text-xs text-zinc-600 mt-2 leading-relaxed">
                Approve or reject budget overrides, resolve site stops, review high-stake meeting agendas, and clear strategic executive tasks.
              </p>
            </div>
          </div>

          <div className="mt-8 pt-4 border-t border-zinc-100 flex items-center justify-between text-xs font-bold text-zinc-950 group-hover:text-red-600 transition-colors">
            <span>Open Decision Hub</span>
            <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
          </div>
        </Link>

        {/* PORTAL 2: 16-STAGE KANBAN PIPELINE */}
        <Link
          href="/pipeline"
          className="group relative bg-white border border-zinc-200 rounded-3xl p-7 shadow-xs hover:border-zinc-900 transition-all flex flex-col justify-between"
        >
          <div className="space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center font-bold transition-transform group-hover:scale-105">
              <GitPullRequest className="w-6 h-6" />
            </div>
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-600">Operational Delivery</span>
              <h3 className="text-xl font-bold text-zinc-950 mt-1">Launch 16-Stage Pipeline</h3>
              <p className="text-xs text-zinc-600 mt-2 leading-relaxed">
                Track full lifecycle progression from Lead Intake and GFC Drawing release to Procurement, Quality Audits, and Final Handover.
              </p>
            </div>
          </div>

          <div className="mt-8 pt-4 border-t border-zinc-100 flex items-center justify-between text-xs font-bold text-zinc-950 group-hover:text-emerald-600 transition-colors">
            <span>Open Kanban Overview</span>
            <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
          </div>
        </Link>

      </div>

      {/* =========================================================
          SITUATIONAL PULSE: RECENT BLOCKERS & KEY CLIENTS
      ========================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">

        {/* RECENT CRITICAL SITE BLOCKERS (SPAN 7) */}
        <div className="lg:col-span-7 bg-white border border-zinc-200 rounded-2xl p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-zinc-100">
            <div className="flex items-center gap-2 font-bold text-zinc-950 text-sm">
              <AlertTriangle className="w-4 h-4 text-red-600" />
              Active Site Alerts & Bottlenecks
            </div>
            <Link href="/dashboard" className="text-xs font-semibold text-zinc-500 hover:text-zinc-950 transition-colors">
              Manage in Cockpit &rarr;
            </Link>
          </div>

          {urgentBlockers.length === 0 ? (
            <div className="py-8 text-center text-xs text-zinc-400 border border-dashed border-zinc-200 rounded-xl">
              No site halts or critical blockers currently logged.
            </div>
          ) : (
            <div className="space-y-2.5">
              {urgentBlockers.map((b) => (
                <div key={b.id} className="p-3 bg-zinc-50/70 border border-zinc-200/80 rounded-xl flex items-center justify-between gap-3 text-xs">
                  <div className="truncate">
                    <span className="font-bold text-zinc-950 block truncate">{b.title}</span>
                    <span className="text-[11px] text-zinc-500">Reported via site execution channel</span>
                  </div>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase shrink-0 ${
                    b.priority?.toLowerCase() === 'critical'
                      ? 'bg-red-50 text-red-700 border border-red-200'
                      : 'bg-orange-50 text-orange-700 border border-orange-200'
                  }`}>
                    {b.priority || 'Urgent'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* VIP CLIENT HEALTH RADAR (SPAN 5) */}
        <div className="lg:col-span-5 bg-white border border-zinc-200 rounded-2xl p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-zinc-100">
            <div className="flex items-center gap-2 font-bold text-zinc-950 text-sm">
              <Building2 className="w-4 h-4 text-zinc-700" />
              VIP Relationship Radar
            </div>
            <Link href="/dashboard" className="text-xs font-semibold text-zinc-500 hover:text-zinc-950 transition-colors">
              View All VIPs &rarr;
            </Link>
          </div>

          {watchlistClients.length === 0 ? (
            <div className="py-8 text-center text-xs text-zinc-400 border border-dashed border-zinc-200 rounded-xl">
              No VIP accounts logged in registry.
            </div>
          ) : (
            <div className="space-y-2.5">
              {watchlistClients.map((c) => (
                <div key={c.id} className="p-3 bg-zinc-50/70 border border-zinc-200/80 rounded-xl flex items-center justify-between gap-3 text-xs">
                  <div className="truncate">
                    <div className="font-bold text-zinc-950 truncate">{c.client_name}</div>
                    <div className="text-[11px] font-mono text-zinc-500">{formatCurrency(c.total_project_value)}</div>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase shrink-0 ${
                    c.health_status === 'happy'
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : c.health_status === 'needs_attention'
                      ? 'bg-amber-50 text-amber-700 border border-amber-200'
                      : 'bg-red-50 text-red-700 border border-red-200'
                  }`}>
                    {c.health_status.replace('_', ' ')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

      </div>

      {/* =========================================================
          DEPARTMENT WORKSPACE QUICK SWITCHER
      ========================================================= */}
      <div className="pt-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-3">
          Direct Department Audits
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Link
            href="/architecture"
            className="p-4 bg-white border border-zinc-200 rounded-2xl flex items-center gap-3 hover:border-zinc-900 transition-all text-xs font-bold text-zinc-900 shadow-xs"
          >
            <Compass className="w-5 h-5 text-zinc-700" />
            <span>Architecture & GFC Drawings</span>
          </Link>
          <Link
            href="/design"
            className="p-4 bg-white border border-zinc-200 rounded-2xl flex items-center gap-3 hover:border-zinc-900 transition-all text-xs font-bold text-zinc-900 shadow-xs"
          >
            <Sparkles className="w-5 h-5 text-zinc-700" />
            <span>Design Studio & 3D Visuals</span>
          </Link>
          <Link
            href="/site"
            className="p-4 bg-white border border-zinc-200 rounded-2xl flex items-center gap-3 hover:border-zinc-900 transition-all text-xs font-bold text-zinc-900 shadow-xs"
          >
            <HardHat className="w-5 h-5 text-zinc-700" />
            <span>Site Execution & DPR Logs</span>
          </Link>
        </div>
      </div>

    </div>
  );
}