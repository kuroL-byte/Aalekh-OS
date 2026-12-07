'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabaseClient';
import { useAuth, getDepartmentHome } from '@/context/AuthContext';
import { isExecutiveRole } from '@/lib/projectAccess';
import { FEATURE_FLAGS } from '@/lib/featureFlags';
import {
  normalizeCeoPriority,
  sortProjectsClickUpStyle,
} from '@/lib/ceoNotifications';
import StudioExecutionFunnel, {
  FunnelStageKey,
  resolveProjectStageTier,
} from '@/components/StudioExecutionFunnel';
import {
  ArrowUpRight,
  Building2,
  IndianRupee,
  Layers,
  Loader2,
  RefreshCw,
  Search,
  TrendingUp,
} from 'lucide-react';

interface PipelineRow {
  id: string;
  project_name?: string | null;
  name?: string | null;
  company_name?: string | null;
  status?: string | null;
  current_stage?: string | null;
  ticket_size?: number | null;
  budget?: number | null;
  priority?: string | null;
  last_update_priority?: string | null;
  has_unread_ceo_update?: boolean | null;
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

export default function PipelinePage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const supabase = useMemo(() => createClient(), []);
  const isExec = isExecutiveRole(user?.department, user?.role_title, user?.designation);

  const [rows, setRows] = useState<PipelineRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [stageFilter, setStageFilter] = useState<FunnelStageKey>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (!FEATURE_FLAGS.ENABLE_EXECUTIVE_DASHBOARD) {
      if (!authLoading) {
        router.replace(user ? getDepartmentHome(user.department) : '/login');
      }
      return;
    }
    if (!authLoading && user && !isExec) {
      router.replace(getDepartmentHome(user.department));
    }
  }, [authLoading, user, isExec, router]);

  const loadPipeline = useCallback(async () => {
    if (!FEATURE_FLAGS.ENABLE_EXECUTIVE_DASHBOARD) return;
    setLoading(true);
    try {
      const [projRes, pipeRes] = await Promise.all([
        supabase.from('projects').select('*').order('created_at', { ascending: false }),
        supabase.from('ceo_pipeline_projects').select('*').order('created_at', { ascending: false }),
      ]);

      const merged: PipelineRow[] = [];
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
          project_name: cp.project_name || cp.company_name || 'Commission',
          company_name: cp.company_name || null,
          status: cp.status || 'Lead',
          current_stage: cp.current_stage || null,
          ticket_size: Number(cp.ticket_size || 0),
          priority: cp.priority || 'Normal',
          last_update_priority: cp.last_update_priority || cp.priority || 'Normal',
          has_unread_ceo_update: Boolean(cp.has_unread_ceo_update),
          updated_at: cp.updated_at,
          created_at: cp.created_at,
        });
      });

      setRows(sortProjectsClickUpStyle(merged));
    } catch (err) {
      console.warn('Pipeline funnel sync warning:', err);
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    loadPipeline();
  }, [loadPipeline]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((r) => {
      if (stageFilter !== 'ALL') {
        const tier = resolveProjectStageTier(r.status, r.current_stage);
        if (stageFilter === 'LEAD' && tier < 1) return false;
        if (stageFilter === 'DESIGN' && tier < 2) return false;
        if (stageFilter === 'PROCUREMENT' && tier < 3) return false;
        if (stageFilter === 'HANDOVER' && tier < 4) return false;
      }
      if (!q) return true;
      return (
        (r.project_name || r.name || '').toLowerCase().includes(q) ||
        (r.company_name || '').toLowerCase().includes(q) ||
        (r.status || '').toLowerCase().includes(q)
      );
    });
  }, [rows, stageFilter, searchQuery]);

  if (!FEATURE_FLAGS.ENABLE_EXECUTIVE_DASHBOARD) {
    return null;
  }

  return (
    <div className="w-full p-4 sm:p-6 lg:p-8 space-y-6">
      <div className="glass-card rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider bg-[#053229] text-white dark:bg-[#38bdf8]/15 dark:text-[#38bdf8] border border-[#38bdf8]/30">
              Executive Funnel
            </span>
            <span className="text-[11px] font-mono text-emerald-700 dark:text-[#10b981] flex items-center gap-1">
              <TrendingUp className="w-3.5 h-3.5" /> Live Stage Telemetry
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 dark:text-white">
            Project Pipeline &amp; Stage Funnel
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Click any funnel stage to inspect active commissions across Design, Procurement &amp; Handover
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={loadPipeline}
            disabled={loading}
            className="px-3.5 py-2 rounded-xl text-xs font-bold skeuo-btn bg-white/80 dark:bg-slate-800/70 border border-white/80 dark:border-slate-400/20 text-slate-800 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#10b981] ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <Link
            href="/dashboard"
            className="px-4 py-2 rounded-xl text-xs font-bold skeuo-btn bg-gradient-to-r from-[#053229] via-[#0ea5e9] to-[#10b981] dark:from-[#2563eb] dark:via-[#0ea5e9] dark:to-[#10b981] text-white border border-[#38bdf8]/40 flex items-center gap-1.5"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Master Matrix</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      <StudioExecutionFunnel
        projects={rows}
        activeStage={stageFilter}
        onSelectStage={setStageFilter}
      />

      <div className="glass-card-static rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-300/60 dark:border-slate-400/15">
          <div className="inline-flex flex-wrap p-1 rounded-full glass-pill-nav text-[11px] font-bold gap-1">
            {(
              [
                { key: 'ALL', label: 'All Stages' },
                { key: 'LEAD', label: 'Lead / Briefing' },
                { key: 'DESIGN', label: 'Design & GFC' },
                { key: 'PROCUREMENT', label: 'Procurement & Fit-Out' },
                { key: 'HANDOVER', label: 'Handover' },
              ] as const
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setStageFilter(item.key)}
                className={`px-3 py-1 rounded-full transition-all cursor-pointer ${
                  stageFilter === item.key
                    ? 'bg-white text-[#053229] shadow-xs dark:bg-[#38bdf8]/20 dark:text-white dark:border dark:border-[#38bdf8]/40'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter project or company..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl skeuo-well text-xs text-slate-800 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#38bdf8]/50"
            />
          </div>
        </div>

        {loading ? (
          <div className="py-14 flex items-center justify-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-300">
            <Loader2 className="w-4 h-4 animate-spin text-[#38bdf8]" />
            <span>Loading Studio Pipeline Funnel...</span>
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
            No commissions match the selected funnel stage.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredRows.map((proj) => {
              const prio = normalizeCeoPriority(proj.last_update_priority || proj.priority);
              const tier = resolveProjectStageTier(proj.status, proj.current_stage);
              const val = Number(proj.ticket_size || proj.budget || 0);
              const name = proj.project_name || proj.name || 'Untitled Commission';

              return (
                <div
                  key={proj.id}
                  className="glass-card rounded-2xl p-4 flex flex-col justify-between gap-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase ${
                            prio === 'Critical'
                              ? 'bg-rose-500/20 text-rose-600 dark:text-rose-300 border border-rose-500/40'
                              : prio === 'Urgent'
                              ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/40'
                              : 'bg-[#38bdf8]/15 text-[#0284c7] dark:text-[#38bdf8] border border-[#38bdf8]/30'
                          }`}
                        >
                          {prio}
                        </span>
                        <span className="text-[10px] font-mono uppercase text-slate-500 dark:text-slate-400">
                          {proj.status || 'Lead'}
                        </span>
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {name}
                      </h3>
                      {proj.company_name && (
                        <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-0.5 truncate">
                          <Building2 className="w-3 h-3 text-[#38bdf8]" />
                          {proj.company_name}
                        </p>
                      )}
                    </div>

                    <span className="text-xs font-mono font-black text-emerald-700 dark:text-[#10b981] shrink-0">
                      {formatINRCompact(val)}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 dark:text-slate-400">
                      <span>Execution Progress</span>
                      <span className="font-bold text-[#053229] dark:text-[#38bdf8]">{tier * 25}%</span>
                    </div>
                    <div className="h-1.5 rounded-full skeuo-well overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#38bdf8] to-[#10b981]"
                        style={{ width: `${tier * 25}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1 border-t border-slate-300/50 dark:border-slate-400/10">
                    <Link
                      href={`/finance?projectId=${encodeURIComponent(proj.id)}&tab=projects`}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-bold skeuo-btn bg-white/80 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 border border-white/80 dark:border-slate-400/20 flex items-center gap-1"
                    >
                      <IndianRupee className="w-3 h-3 text-[#10b981]" />
                      <span>Finance</span>
                    </Link>
                    <Link
                      href={`/projects/${encodeURIComponent(proj.id)}`}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-bold skeuo-btn bg-[#053229] text-white dark:bg-[#38bdf8]/20 dark:border dark:border-[#38bdf8]/40 flex items-center gap-1"
                    >
                      <span>Inspect</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
