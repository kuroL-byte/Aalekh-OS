'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabaseClient';
import { useAuth, getDepartmentHome } from '@/context/AuthContext';
import { isExecutiveRole } from '@/lib/projectAccess';
import {
  CeoNotificationRecord,
  formatRelativeTime,
  getPriorityVisuals,
  normalizeCeoPriority,
  sortProjectsClickUpStyle,
} from '@/lib/ceoNotifications';
import StudioExecutionFunnel, {
  FunnelStageKey,
  resolveProjectStageTier,
} from '@/components/StudioExecutionFunnel';
import {
  AlertTriangle,
  ArrowUpRight,
  Bell,
  Building2,
  CalendarClock,
  CheckCircle2,
  Flame,
  IndianRupee,
  Landmark,
  Layers,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  TrendingUp,
} from 'lucide-react';

interface ExecutiveProjectRow {
  id: string;
  project_code?: string | null;
  project_name?: string | null;
  name?: string | null;
  company_name?: string | null;
  status?: string | null;
  ticket_size?: number | null;
  budget?: number | null;
  priority?: string | null;
  has_unread_ceo_update?: boolean | null;
  last_update_priority?: string | null;
  last_updated_at?: string | null;
  updated_at?: string | null;
  created_at?: string | null;
}

const formatINRCompact = (val: number) => {
  if (!val) return '₹0';
  if (val >= 10000000) return `₹${(val / 10000000).toFixed(2)} Cr`;
  if (val >= 100000) return `₹${(val / 100000).toFixed(1)} L`;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(val);
};

export default function ExecutiveDashboardPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const supabase = useMemo(() => createClient(), []);

  const isExec = isExecutiveRole(user?.department, user?.role_title, user?.designation);

  const [projects, setProjects] = useState<ExecutiveProjectRow[]>([]);
  const [notifications, setNotifications] = useState<CeoNotificationRecord[]>([]);
  const [pendingLeavesCount, setPendingLeavesCount] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [filterPriority, setFilterPriority] = useState<'ALL' | 'Critical' | 'Urgent' | 'UNREAD'>('ALL');
  const [funnelStageFilter, setFunnelStageFilter] = useState<FunnelStageKey>('ALL');

  useEffect(() => {
    if (!authLoading && user && !isExec) {
      router.replace(getDepartmentHome(user.department));
    }
  }, [authLoading, user, isExec, router]);

  const fetchCockpitData = useCallback(async () => {
    setLoading(true);
    try {
      const [projRes, pipeRes, notifRes, leavesRes] = await Promise.all([
        supabase.from('projects').select('*').order('created_at', { ascending: false }),
        supabase.from('ceo_pipeline_projects').select('*').order('created_at', { ascending: false }),
        fetch('/api/ceo-notifications?limit=40', { cache: 'no-store' })
          .then((r) => r.json())
          .catch(() => null),
        supabase
          .from('leave_requests')
          .select('id', { count: 'exact', head: true })
          .in('status', ['pending', 'hr_verified']),
      ]);

      const merged: ExecutiveProjectRow[] = [];
      const seen = new Set<string>();

      (projRes.data || []).forEach((p: any) => {
        if (!p?.id || seen.has(p.id)) return;
        seen.add(p.id);
        merged.push({
          ...p,
          last_update_priority: p.last_update_priority || p.priority || 'Normal',
        });
      });

      (pipeRes.data || []).forEach((cp: any) => {
        if (!cp?.id || seen.has(cp.id)) return;
        seen.add(cp.id);
        merged.push({
          id: cp.id,
          project_code: cp.sr_no || null,
          project_name: cp.project_name || cp.company_name || 'Commission',
          company_name: cp.company_name || null,
          status: cp.status || 'Lead',
          ticket_size: Number(cp.ticket_size || 0),
          priority: cp.priority || 'Normal',
          has_unread_ceo_update: Boolean(cp.has_unread_ceo_update),
          last_update_priority: cp.last_update_priority || cp.priority || 'Normal',
          last_updated_at: cp.last_updated_at || cp.updated_at || cp.created_at,
          updated_at: cp.updated_at,
          created_at: cp.created_at,
        });
      });

      setProjects(sortProjectsClickUpStyle(merged));

      if (notifRes?.success && Array.isArray(notifRes.notifications)) {
        setNotifications(notifRes.notifications);
      }

      if (typeof leavesRes.count === 'number') {
        setPendingLeavesCount(leavesRes.count);
      }
    } catch (err) {
      console.warn('Executive dashboard sync warning:', err);
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    fetchCockpitData();

    const channel = supabase
      .channel('executive-dashboard-cockpit-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ceo_notifications' }, () => {
        fetchCockpitData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'projects' }, () => {
        fetchCockpitData();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, fetchCockpitData]);

  const unreadAlerts = useMemo(() => notifications.filter((n) => !n.is_read), [notifications]);
  const criticalCount = useMemo(
    () =>
      projects.filter(
        (p) => normalizeCeoPriority(p.last_update_priority || p.priority) === 'Critical'
      ).length +
      unreadAlerts.filter((n) => normalizeCeoPriority(n.priority) === 'Critical').length,
    [projects, unreadAlerts]
  );

  const totalPipelineValue = useMemo(
    () => projects.reduce((sum, p) => sum + (Number(p.ticket_size || p.budget) || 0), 0),
    [projects]
  );

  const visibleProjects = useMemo(() => {
    return projects.filter((p) => {
      const prio = normalizeCeoPriority(p.last_update_priority || p.priority);
      if (filterPriority === 'Critical' && prio !== 'Critical') return false;
      if (filterPriority === 'Urgent' && prio !== 'Urgent' && prio !== 'Critical') return false;
      if (filterPriority === 'UNREAD' && !p.has_unread_ceo_update) return false;

      if (funnelStageFilter !== 'ALL') {
        const tier = resolveProjectStageTier(p.status);
        if (funnelStageFilter === 'DESIGN' && tier < 2) return false;
        if (funnelStageFilter === 'PROCUREMENT' && tier < 3) return false;
        if (funnelStageFilter === 'HANDOVER' && tier < 4) return false;
      }
      return true;
    });
  }, [projects, filterPriority, funnelStageFilter]);

  return (
    <div className="w-full p-4 sm:p-6 lg:p-8 space-y-6">
      {/* Header Banner */}
      <div className="glass-card rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider bg-[#053229] text-[#E1D4C2] dark:bg-[#38bdf8]/15 dark:text-[#38bdf8] border border-[#38bdf8]/30">
              CEO Priority Cockpit
            </span>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-emerald-700 dark:text-[#10b981]">
              <span className="w-2 h-2 rounded-full bg-[#10b981] animate-pulse" />
              ClickUp-Sorted Live Telemetry
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 dark:text-white">
            Executive Command &amp; Priority Hub
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Real-time escalations, unread project updates, pipeline valuations, and financial links
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <Link
            href="/executive/pipeline"
            className="px-3.5 py-2 rounded-xl text-xs font-bold skeuo-btn bg-white/80 dark:bg-slate-800/70 border border-white/80 dark:border-slate-400/20 text-slate-800 dark:text-slate-200 flex items-center gap-1.5"
          >
            <TrendingUp className="w-3.5 h-3.5 text-[#38bdf8]" />
            <span>Pipeline Funnel</span>
          </Link>

          <button
            type="button"
            onClick={fetchCockpitData}
            disabled={loading}
            className="px-3.5 py-2 rounded-xl text-xs font-bold skeuo-btn bg-white/80 dark:bg-slate-800/70 border border-white/80 dark:border-slate-400/20 text-slate-800 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#10b981] ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Feed</span>
          </button>

          <Link
            href="/dashboard"
            className="px-4 py-2 rounded-xl text-xs font-bold skeuo-btn bg-gradient-to-r from-[#053229] via-[#0ea5e9] to-[#10b981] dark:from-[#2563eb] dark:via-[#0ea5e9] dark:to-[#10b981] text-white border border-[#38bdf8]/40 shadow-[0_0_18px_rgba(56,189,248,0.28)] flex items-center gap-1.5"
          >
            <Layers className="w-3.5 h-3.5 text-white" />
            <span>Open Master Matrix</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* Collapsible Cumulative Studio Execution Funnel */}
      <StudioExecutionFunnel
        projects={projects}
        activeStage={funnelStageFilter}
        onSelectStage={setFunnelStageFilter}
      />

      {/* BENTO KPI ROW: Midnight Cobalt Spotlight Card + Glass Bento Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Primary KPI Card: Critical / Unread Updates */}
        <div
          onClick={() => setFilterPriority(filterPriority === 'UNREAD' ? 'ALL' : 'UNREAD')}
          className="relative overflow-hidden rounded-2xl p-5 bg-gradient-to-br from-[#053229] via-[#0f172a] to-[#1e3a8a] dark:from-[#0f172a] dark:via-[#172554] dark:to-[#064e3b] text-slate-100 shadow-xl border border-[#38bdf8]/35 cursor-pointer transition-all hover:-translate-y-0.5 flex flex-col justify-between"
          style={{
            boxShadow:
              'inset 0 1px 1px rgba(255,255,255,0.22), 0 18px 40px -12px rgba(37,99,235,0.45)',
          }}
        >
          <div className="flex items-start justify-between relative z-10">
            <div>
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#38bdf8]">
                Critical / Unread Updates
              </span>
              <div className="text-3xl font-black font-mono text-white mt-1.5">
                {unreadAlerts.length}
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-white/10 border border-[#38bdf8]/35 flex items-center justify-center text-[#38bdf8] skeuo-btn shadow-[0_0_14px_rgba(56,189,248,0.25)]">
              <Bell className="w-5 h-5" />
            </div>
          </div>
          <div className="pt-3 mt-3 border-t border-white/15 flex items-center justify-between text-[11px] font-mono relative z-10">
            <span className="text-slate-300">Unread Executive Queue</span>
            <span className="px-2 py-0.5 rounded-full bg-[#10b981]/20 text-emerald-200 border border-[#10b981]/35 font-bold">
              {criticalCount} Critical
            </span>
          </div>
          <div className="absolute -right-8 -bottom-8 w-32 h-32 rounded-full bg-[#38bdf8]/20 blur-2xl pointer-events-none" />
        </div>

        {/* Secondary KPI 2: Critical Escalations */}
        <div
          onClick={() => setFilterPriority(filterPriority === 'Critical' ? 'ALL' : 'Critical')}
          className={`glass-card rounded-2xl p-5 cursor-pointer flex flex-col justify-between ${
            filterPriority === 'Critical'
              ? 'ring-2 ring-rose-500/60 shadow-[0_0_20px_rgba(239,68,68,0.28)]'
              : ''
          }`}
        >
          <div className="flex items-start justify-between">
            <div>
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#355E58] dark:text-[#BCDDDC]/75">
                Critical Escalations
              </span>
              <div className="text-3xl font-black font-mono text-rose-600 dark:text-rose-400 mt-1.5">
                {criticalCount}
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-400/35 text-rose-600 dark:text-rose-400 flex items-center justify-center">
              <Flame className="w-5 h-5" />
            </div>
          </div>
          <div className="pt-3 mt-3 border-t border-[#053229]/10 dark:border-white/10 flex items-center justify-between text-[11px] font-mono text-[#355E58] dark:text-[#BCDDDC]/70">
            <span>Requires Immediate Action</span>
            <span className="font-bold text-rose-600 dark:text-rose-400">Filter</span>
          </div>
        </div>

        {/* Secondary KPI 3: Active Portfolio Valuation */}
        <div className="glass-card rounded-2xl p-5 flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div>
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#355E58] dark:text-[#BCDDDC]/75">
                Portfolio Valuation
              </span>
              <div className="text-2xl sm:text-3xl font-black font-mono text-[#053229] dark:text-white mt-1.5">
                {formatINRCompact(totalPipelineValue)}
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-700 dark:text-emerald-400 flex items-center justify-center">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>
          <div className="pt-3 mt-3 border-t border-[#053229]/10 dark:border-white/10 flex items-center justify-between text-[11px] font-mono text-[#355E58] dark:text-[#BCDDDC]/70">
            <span>{projects.length} Tracked Commissions</span>
            <Link href="/finance" className="font-bold text-emerald-700 dark:text-emerald-400 hover:underline">
              Finance OS &rarr;
            </Link>
          </div>
        </div>

        {/* Secondary KPI 4: Pending Leave Approvals */}
        <div className="glass-card rounded-2xl p-5 flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div>
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#355E58] dark:text-[#BCDDDC]/75">
                Leave Sign-Off Queue
              </span>
              <div className="text-3xl font-black font-mono text-amber-600 dark:text-amber-400 mt-1.5">
                {pendingLeavesCount}
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/35 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <CalendarClock className="w-5 h-5" />
            </div>
          </div>
          <div className="pt-3 mt-3 border-t border-[#053229]/10 dark:border-white/10 flex items-center justify-between text-[11px] font-mono text-[#355E58] dark:text-[#BCDDDC]/70">
            <span>Staff Governance</span>
            <Link href="/hr" className="font-bold text-[#053229] dark:text-[#10b981] hover:underline">
              Open HR Hub &rarr;
            </Link>
          </div>
        </div>
      </div>

      {/* MAIN TWO-COLUMN BENTO SPLIT */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT: CLICKUP-STYLE PRIORITY PROJECTS */}
        <div className="xl:col-span-7 glass-card-static rounded-2xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#053229]/10 dark:border-white/10">
            <div>
              <h2 className="text-sm font-black uppercase tracking-wider text-[#053229] dark:text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#10b981]" />
                <span>Priority Project Matrix Queue</span>
              </h2>
              <p className="text-[11px] text-[#355E58] dark:text-[#BCDDDC]/70 mt-0.5">
                Critical &amp; Urgent projects bubble automatically to the top
              </p>
            </div>

            {/* Recessed Skeuomorphic Filter Switcher */}
            <div className="inline-flex p-1 rounded-xl skeuo-well text-[11px] font-bold gap-1">
              {(['ALL', 'UNREAD', 'Critical', 'Urgent'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilterPriority(tab)}
                  className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                    filterPriority === tab
                      ? 'bg-[#053229] text-[#E1D4C2] dark:bg-[#10b981] dark:text-[#031410] skeuo-btn'
                      : 'text-[#355E58] dark:text-[#BCDDDC]/70 hover:text-[#053229] dark:hover:text-white'
                  }`}
                >
                  {tab === 'ALL' ? 'All' : tab === 'UNREAD' ? 'Unread' : tab}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs font-mono text-[#355E58] dark:text-[#BCDDDC]">
              <Loader2 className="w-4 h-4 animate-spin text-[#10b981]" />
              <span>Loading Executive Priority Feed...</span>
            </div>
          ) : visibleProjects.length === 0 ? (
            <div className="py-12 text-center text-xs text-[#355E58] dark:text-[#BCDDDC]/70">
              No projects match this priority filter.
            </div>
          ) : (
            <div className="space-y-3 max-h-[640px] overflow-y-auto pr-1">
              {visibleProjects.slice(0, 24).map((proj) => {
                const prio = normalizeCeoPriority(proj.last_update_priority || proj.priority);
                const isCritical = prio === 'Critical';
                const isUrgent = prio === 'Urgent';
                const name = proj.project_name || proj.name || 'Untitled Project';
                const ticket = Number(proj.ticket_size || proj.budget || 0);

                return (
                  <div
                    key={proj.id}
                    className={`rounded-2xl p-4 border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      isCritical
                        ? 'glass-card border-rose-500/60 bg-rose-50/45 dark:bg-rose-950/30 shadow-[0_0_20px_rgba(239,68,68,0.28)]'
                        : isUrgent
                        ? 'glass-card border-amber-400/60 bg-gradient-to-r from-rose-50/30 to-amber-50/45 dark:from-rose-950/20 dark:to-amber-950/25 shadow-[0_0_16px_rgba(245,158,11,0.22)]'
                        : 'glass-card'
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        {isCritical && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-rose-600 text-white shadow-xs">
                            <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
                            CRITICAL
                          </span>
                        )}
                        {isUrgent && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-gradient-to-r from-rose-500 to-amber-500 text-white shadow-xs">
                            <AlertTriangle className="w-2.5 h-2.5" />
                            URGENT
                          </span>
                        )}
                        {proj.has_unread_ceo_update && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[#10b981]/20 text-emerald-800 dark:text-emerald-300 border border-[#10b981]/35">
                            NEW UPDATE
                          </span>
                        )}
                        <span className="text-[10px] font-mono text-[#355E58] dark:text-[#BCDDDC]/70 uppercase">
                          {proj.status || 'Active'}
                        </span>
                      </div>

                      <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {name}
                      </h3>
                      <div className="flex items-center gap-3 text-[11px] font-mono text-slate-500 dark:text-slate-300">
                        {proj.company_name && (
                          <span className="flex items-center gap-1 truncate">
                            <Building2 className="w-3 h-3 text-[#38bdf8]" />
                            {proj.company_name}
                          </span>
                        )}
                        {ticket > 0 && (
                          <span className="font-bold text-[#053229] dark:text-[#10b981]">
                            {formatINRCompact(ticket)}
                          </span>
                        )}
                      </div>
                      {/* Stage Progress Bar */}
                      <div className="flex items-center gap-2 pt-1 max-w-xs">
                        <div className="flex-1 h-1.5 rounded-full skeuo-well overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#38bdf8] to-[#10b981]"
                            style={{
                              width: `${resolveProjectStageTier(proj.status) * 25}%`,
                            }}
                          />
                        </div>
                        <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                          {resolveProjectStageTier(proj.status) * 25}%
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <Link
                        href={`/finance?projectId=${encodeURIComponent(proj.id)}&tab=projects`}
                        className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold skeuo-btn bg-white/80 dark:bg-slate-800/80 text-slate-800 dark:text-slate-200 border border-white/80 dark:border-slate-400/20 flex items-center gap-1"
                        title="Open in Finance OS"
                      >
                        <IndianRupee className="w-3 h-3 text-[#10b981]" />
                        <span>Finance</span>
                      </Link>
                      <Link
                        href={`/projects/${encodeURIComponent(proj.id)}`}
                        className="px-3 py-1.5 rounded-xl text-[11px] font-bold skeuo-btn bg-[#053229] text-white dark:bg-[#38bdf8]/20 dark:text-white dark:border dark:border-[#38bdf8]/40 dark:shadow-[0_0_12px_rgba(56,189,248,0.25)] flex items-center gap-1"
                      >
                        <span>Scrum</span>
                        <ArrowUpRight className="w-3 h-3" />
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* RIGHT: REAL-TIME CEO NOTIFICATION TELEMETRY */}
        <div className="xl:col-span-5 glass-card-static rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#053229]/10 dark:border-white/10">
            <div>
              <h2 className="text-sm font-black uppercase tracking-wider text-[#053229] dark:text-white flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-rose-500" />
                <span>Live Executive Stream</span>
              </h2>
              <p className="text-[11px] text-[#355E58] dark:text-[#BCDDDC]/70 mt-0.5">
                Finance, DSR, Snag &amp; Architecture broadcasts
              </p>
            </div>
            <span className="text-[11px] font-mono font-bold text-[#10b981]">
              {notifications.length} Events
            </span>
          </div>

          <div className="space-y-3 max-h-[640px] overflow-y-auto pr-1">
            {notifications.length === 0 ? (
              <div className="py-12 text-center space-y-2 text-xs text-[#355E58] dark:text-[#BCDDDC]/70">
                <CheckCircle2 className="w-6 h-6 mx-auto text-[#10b981]" />
                <p>No notifications recorded yet.</p>
              </div>
            ) : (
              notifications.slice(0, 20).map((n) => {
                const vis = getPriorityVisuals(n.priority, !n.is_read);
                return (
                  <article
                    key={n.id}
                    className={`rounded-2xl p-4 border space-y-2 transition-all ${
                      !n.is_read
                        ? vis.cardClass
                        : 'glass-card opacity-85 hover:opacity-100'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded-full border ${vis.badgeClass}`}
                      >
                        {vis.badgeLabel}
                      </span>
                      <span className="text-[10px] font-mono text-[#355E58] dark:text-[#BCDDDC]/70">
                        {formatRelativeTime(n.created_at)}
                      </span>
                    </div>
                    <h4 className="text-xs font-bold text-[#053229] dark:text-white">{n.title}</h4>
                    <p className="text-[11px] text-[#355E58] dark:text-[#BCDDDC]/80 leading-relaxed">
                      {n.message}
                    </p>
                    <div className="flex items-center justify-between pt-1 text-[10px] font-mono text-[#355E58] dark:text-[#BCDDDC]/60">
                      <span>{n.source_module}</span>
                      {n.project_id && (
                        <Link
                          href={`/projects/${encodeURIComponent(n.project_id)}`}
                          className="font-bold text-[#053229] dark:text-[#10b981] hover:underline flex items-center gap-0.5"
                        >
                          <span>Inspect</span>
                          <ArrowUpRight className="w-3 h-3" />
                        </Link>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
