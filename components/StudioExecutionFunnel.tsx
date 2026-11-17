'use client';

import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, GitMerge, IndianRupee } from 'lucide-react';

export interface FunnelProjectInput {
  id: string;
  status?: string | null;
  current_stage?: string | null;
  ticket_size?: number | null;
  budget?: number | null;
}

export type FunnelStageKey = 'ALL' | 'LEAD' | 'DESIGN' | 'PROCUREMENT' | 'HANDOVER';

interface StudioExecutionFunnelProps {
  projects: FunnelProjectInput[];
  activeStage?: FunnelStageKey;
  onSelectStage?: (stage: FunnelStageKey) => void;
  title?: string;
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

export function resolveProjectStageTier(statusRaw?: string | null, stageRaw?: string | null): number {
  const s = `${statusRaw || ''} ${stageRaw || ''}`.toLowerCase();
  if (!s.trim()) return 1;
  if (s.includes('handover') || s.includes('complete') || s.includes('closed') || s.includes('done')) {
    return 4;
  }
  if (
    s.includes('wip') ||
    s.includes('procure') ||
    s.includes('fit') ||
    s.includes('site') ||
    s.includes('exec') ||
    s.includes('active')
  ) {
    return 3;
  }
  if (
    s.includes('design') ||
    s.includes('gfc') ||
    s.includes('arch') ||
    s.includes('draw') ||
    s.includes('proposal')
  ) {
    return 2;
  }
  return 1;
}

export default function StudioExecutionFunnel({
  projects,
  activeStage = 'ALL',
  onSelectStage,
  title = 'Studio Execution Funnel',
}: StudioExecutionFunnelProps) {
  const [isCollapsed, setIsCollapsed] = useState(false);

  const stages = useMemo(() => {
    const totalCount = Math.max(projects.length, 0);
    const getVal = (p: FunnelProjectInput) => Number(p.ticket_size || p.budget || 0);

    const tierCounts = {
      lead: projects,
      design: projects.filter((p) => resolveProjectStageTier(p.status, p.current_stage) >= 2),
      procurement: projects.filter((p) => resolveProjectStageTier(p.status, p.current_stage) >= 3),
      handover: projects.filter((p) => resolveProjectStageTier(p.status, p.current_stage) >= 4),
    };

    const pct = (count: number) => {
      if (totalCount === 0) return 0;
      return Math.round((count / totalCount) * 100);
    };

    return [
      {
        key: 'LEAD' as FunnelStageKey,
        step: '01',
        label: 'Lead / Briefing',
        pct: totalCount > 0 ? 100 : 0,
        count: tierCounts.lead.length,
        value: tierCounts.lead.reduce((sum, p) => sum + getVal(p), 0),
        barGradient: 'from-[#2563eb] to-[#38bdf8]',
        glow: 'shadow-[0_0_16px_rgba(56,189,248,0.35)]',
      },
      {
        key: 'DESIGN' as FunnelStageKey,
        step: '02',
        label: 'Design & GFC',
        pct: pct(tierCounts.design.length),
        count: tierCounts.design.length,
        value: tierCounts.design.reduce((sum, p) => sum + getVal(p), 0),
        barGradient: 'from-[#38bdf8] to-[#22d3ee]',
        glow: 'shadow-[0_0_16px_rgba(34,211,238,0.3)]',
      },
      {
        key: 'PROCUREMENT' as FunnelStageKey,
        step: '03',
        label: 'Procurement & Fit-Out',
        pct: pct(tierCounts.procurement.length),
        count: tierCounts.procurement.length,
        value: tierCounts.procurement.reduce((sum, p) => sum + getVal(p), 0),
        barGradient: 'from-[#0ea5e9] to-[#10b981]',
        glow: 'shadow-[0_0_16px_rgba(16,185,129,0.28)]',
      },
      {
        key: 'HANDOVER' as FunnelStageKey,
        step: '04',
        label: 'Handover',
        pct: pct(tierCounts.handover.length),
        count: tierCounts.handover.length,
        value: tierCounts.handover.reduce((sum, p) => sum + getVal(p), 0),
        barGradient: 'from-[#10b981] to-[#34d399]',
        glow: 'shadow-[0_0_16px_rgba(52,211,153,0.32)]',
      },
    ];
  }, [projects]);

  return (
    <section className="glass-card-static rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-sky-500/15 dark:bg-[#38bdf8]/15 border border-sky-500/30 dark:border-[#38bdf8]/35 flex items-center justify-center text-[#053229] dark:text-[#38bdf8]">
            <GitMerge className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xs sm:text-sm font-black uppercase tracking-wider text-slate-900 dark:text-white">
                Funnels &bull; {title}
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[#38bdf8]/15 text-[#0284c7] dark:text-[#38bdf8] border border-[#38bdf8]/30">
                {projects.length} Commissions
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Cumulative conversion across Briefing, Architectural Design, Procurement &amp; Handover
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsCollapsed((prev) => !prev)}
          className="px-2.5 py-1.5 rounded-xl text-[11px] font-mono font-bold skeuo-well text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white flex items-center gap-1 cursor-pointer"
        >
          <span>{isCollapsed ? 'Expand' : 'Collapse'}</span>
          {isCollapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
        </button>
      </div>

      {!isCollapsed && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          {stages.map((st, idx) => {
            const isSelected = activeStage === st.key;
            const clickable = typeof onSelectStage === 'function';

            return (
              <div key={st.key} className="relative flex items-stretch">
                {/* Glowing horizontal connector line on desktop */}
                {idx < stages.length - 1 && (
                  <div
                    aria-hidden="true"
                    className="hidden lg:block absolute top-1/2 -right-3 w-3 h-[2px] bg-gradient-to-r from-[#38bdf8]/70 to-[#10b981]/70 z-10 shadow-[0_0_8px_rgba(56,189,248,0.5)]"
                  />
                )}

                <button
                  type="button"
                  disabled={!clickable}
                  onClick={() =>
                    clickable && onSelectStage(isSelected ? 'ALL' : st.key)
                  }
                  className={`w-full text-left glass-card rounded-2xl p-3.5 flex flex-col justify-between gap-2.5 transition-all ${
                    clickable ? 'cursor-pointer' : 'cursor-default'
                  } ${
                    isSelected
                      ? 'ring-2 ring-[#38bdf8]/70 shadow-[0_0_22px_rgba(56,189,248,0.28)]'
                      : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-0.5 min-w-0">
                      <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-slate-500 dark:text-[#38bdf8]">
                        Stage {st.step}
                      </span>
                      <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {st.label}
                      </div>
                    </div>

                    <span className="px-2 py-0.5 rounded-lg text-xs font-mono font-black bg-slate-900/5 dark:bg-slate-900/70 text-[#053229] dark:text-[#38bdf8] border border-slate-300/60 dark:border-[#38bdf8]/25 shrink-0">
                      {st.pct}%
                    </span>
                  </div>

                  {/* Proportional Conversion Meter */}
                  <div className="h-2 rounded-full skeuo-well overflow-hidden p-[1px]">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r ${st.barGradient} ${st.glow} transition-all duration-500`}
                      style={{ width: `${Math.max(st.pct, st.count > 0 ? 6 : 0)}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between text-[11px] font-mono text-slate-600 dark:text-slate-300">
                    <span>{st.count} active</span>
                    <span className="inline-flex items-center gap-0.5 font-bold text-emerald-700 dark:text-[#10b981]">
                      <IndianRupee className="w-3 h-3" />
                      {formatINRCompact(st.value).replace('₹', '')}
                    </span>
                  </div>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
