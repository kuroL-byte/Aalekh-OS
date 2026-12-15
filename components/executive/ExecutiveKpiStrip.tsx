'use client';

import React from 'react';
import {
  AlertOctagon,
  ArrowDownRight,
  ArrowUpRight,
  Clock,
  Layers,
  Minus,
  TrendingUp,
} from 'lucide-react';
import type { ExecutiveKpis, RagStatus } from '@/lib/scrumTypes';

interface ExecutiveKpiStripProps {
  kpis: ExecutiveKpis;
  activeRagFilter: RagStatus | 'all';
  onSelectRagFilter: (rag: RagStatus | 'all') => void;
  onFocusBlockers: () => void;
}

function DeltaBadge({
  delta,
  suffix = '',
  invertSentiment = false,
  contextLabel = '7d',
}: {
  delta: number;
  suffix?: string;
  invertSentiment?: boolean;
  contextLabel?: string;
}) {
  if (delta === 0) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#FAF8F5] text-[#475569] border border-[#E7E2D9]">
        <Minus className="w-3 h-3" />
        <span>0{suffix} {contextLabel}</span>
      </span>
    );
  }

  const isPositiveNumber = delta > 0;
  const isGood = invertSentiment ? !isPositiveNumber : isPositiveNumber;
  const toneClass = isGood
    ? 'bg-[#F0FDF4] text-[#16A34A] border-[#BBF7D0]'
    : 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]';

  return (
    <span
      className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] font-semibold border tabular-nums ${toneClass}`}
    >
      {isPositiveNumber ? (
        <ArrowUpRight className="w-3 h-3" />
      ) : (
        <ArrowDownRight className="w-3 h-3" />
      )}
      <span>
        {isPositiveNumber ? `+${delta}` : delta}
        {suffix} {contextLabel}
      </span>
    </span>
  );
}

export default function ExecutiveKpiStrip({
  kpis,
  activeRagFilter,
  onSelectRagFilter,
  onFocusBlockers,
}: ExecutiveKpiStripProps) {
  const completionPct = Math.max(0, Math.min(100, Math.round(kpis.portfolio_completion_pct)));

  const ragPills: Array<{
    key: RagStatus;
    label: string;
    count: number;
    dotHex: string;
    activeClass: string;
  }> = [
    {
      key: 'green',
      label: 'G',
      count: kpis.rag_counts.green,
      dotHex: '#16A34A',
      activeClass: 'bg-[#F0FDF4] border-[#16A34A] text-[#16A34A]',
    },
    {
      key: 'amber',
      label: 'A',
      count: kpis.rag_counts.amber,
      dotHex: '#D97706',
      activeClass: 'bg-[#FFFBEB] border-[#D97706] text-[#D97706]',
    },
    {
      key: 'red',
      label: 'R',
      count: kpis.rag_counts.red,
      dotHex: '#DC2626',
      activeClass: 'bg-[#FEF2F2] border-[#DC2626] text-[#DC2626]',
    },
  ];

  return (
    <section
      aria-label="Executive portfolio KPIs"
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
    >
      {/* 1. Portfolio Completion % */}
      <div className="bg-[#FFFFFF] border border-[#E7E2D9] rounded-2xl p-5 flex flex-col justify-between gap-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#475569]">
              Portfolio Completion
            </p>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="text-3xl font-bold tracking-tight text-[#0F172A] tabular-nums">
                {completionPct}%
              </span>
            </div>
          </div>
          <div className="w-9 h-9 rounded-xl bg-[#FDF3EF] border border-[#F5D5C8] text-[#C85A32] flex items-center justify-center shrink-0">
            <TrendingUp className="w-4 h-4" />
          </div>
        </div>

        <div className="space-y-2.5">
          <div className="h-1.5 w-full rounded-full bg-[#FAF8F5] border border-[#E7E2D9] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#C85A32] transition-all duration-300"
              style={{ width: `${completionPct}%` }}
            />
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-[#475569]">Across active gates</span>
            <DeltaBadge delta={kpis.portfolio_completion_delta} suffix="%" />
          </div>
        </div>
      </div>

      {/* 2. Active Projects RAG Split */}
      <div className="bg-[#FFFFFF] border border-[#E7E2D9] rounded-2xl p-5 flex flex-col justify-between gap-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#475569]">
              Active Projects RAG
            </p>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-3xl font-bold tracking-tight text-[#0F172A] tabular-nums">
                {kpis.active_projects_total}
              </span>
              <span className="text-xs font-medium text-[#475569]">commissions</span>
            </div>
          </div>
          <div className="w-9 h-9 rounded-xl bg-[#FAF8F5] border border-[#E7E2D9] text-[#0F172A] flex items-center justify-center shrink-0">
            <Layers className="w-4 h-4" />
          </div>
        </div>

        <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-[#E7E2D9]">
          {ragPills.map((pill) => {
            const isSelected = activeRagFilter === pill.key;
            return (
              <button
                key={pill.key}
                type="button"
                onClick={() => onSelectRagFilter(isSelected ? 'all' : pill.key)}
                className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg border text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                  isSelected
                    ? pill.activeClass
                    : 'bg-[#FAF8F5] border-[#E7E2D9] text-[#0F172A] hover:bg-[#FFFFFF]'
                }`}
                title={`Filter matrix by ${pill.key.toUpperCase()} status`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: pill.dotHex }}
                />
                <span>{pill.label}</span>
                <span>{pill.count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. Total Blocked Tasks */}
      <button
        type="button"
        onClick={onFocusBlockers}
        className="text-left bg-[#FFFFFF] border border-[#E7E2D9] hover:border-[#C85A32] rounded-2xl p-5 flex flex-col justify-between gap-4 transition-colors cursor-pointer"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#475569]">
              Total Blocked Tasks
            </p>
            <div className="mt-2 flex items-baseline gap-2">
              <span
                className={`text-3xl font-bold tracking-tight tabular-nums ${
                  kpis.total_blocked_tasks > 0 ? 'text-[#DC2626]' : 'text-[#0F172A]'
                }`}
              >
                {kpis.total_blocked_tasks}
              </span>
              <span className="text-xs font-medium text-[#475569]">open blockers</span>
            </div>
          </div>
          <div
            className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
              kpis.total_blocked_tasks > 0
                ? 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'
                : 'bg-[#F0FDF4] border-[#BBF7D0] text-[#16A34A]'
            }`}
          >
            <AlertOctagon className="w-4 h-4" />
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E7E2D9]">
          <span className="text-[11px] font-medium text-[#C85A32]">Inspect blocker feed</span>
          <DeltaBadge delta={kpis.blocked_delta} invertSentiment />
        </div>
      </button>

      {/* 4. Overdue Milestones */}
      <button
        type="button"
        onClick={onFocusBlockers}
        className="text-left bg-[#FFFFFF] border border-[#E7E2D9] hover:border-[#C85A32] rounded-2xl p-5 flex flex-col justify-between gap-4 transition-colors cursor-pointer"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#475569]">
              Overdue Milestones
            </p>
            <div className="mt-2 flex items-baseline gap-2">
              <span
                className={`text-3xl font-bold tracking-tight tabular-nums ${
                  kpis.overdue_milestones > 0 ? 'text-[#D97706]' : 'text-[#0F172A]'
                }`}
              >
                {kpis.overdue_milestones}
              </span>
              <span className="text-xs font-medium text-[#475569]">past target</span>
            </div>
          </div>
          <div
            className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
              kpis.overdue_milestones > 0
                ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#D97706]'
                : 'bg-[#F0FDF4] border-[#BBF7D0] text-[#16A34A]'
            }`}
          >
            <Clock className="w-4 h-4" />
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E7E2D9]">
          <span className="text-[11px] text-[#475569]">Schedule slippage</span>
          <DeltaBadge delta={kpis.overdue_delta} invertSentiment />
        </div>
      </button>
    </section>
  );
}
