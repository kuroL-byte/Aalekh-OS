'use client';

import React, { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  IndianRupee,
  Loader2,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';

export interface IncomeEntrySummary {
  id: string;
  project_id: string;
  entry_date: string;
  title: string;
  amount: number;
  payment_mode: string;
  reference_no?: string;
  remarks?: string;
  recorded_by_name?: string;
}

export interface ProjectSummaryData {
  projectId: string;
  projectName: string;
  recordedIncomeTotal: number;
  committedExpensesTotal: number;
  materialTotal: number;
  labourTotal: number;
  otherTotal: number;
  pendingVerificationTotal: number;
  pendingBatchesCount: number;
  netPosition: number;
  incomeEntries: IncomeEntrySummary[];
}

export interface ProjectFinancialSnapshotProps {
  projectId?: string | null;
  projectName?: string;
  refreshTrigger?: number;
}

function formatINR(val: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(val || 0);
}

export default function ProjectFinancialSnapshot({
  projectId,
  projectName,
  refreshTrigger = 0,
}: ProjectFinancialSnapshotProps) {
  const [snapshotState, setSnapshotState] = useState<{
    projectId: string;
    loading: boolean;
    data: ProjectSummaryData | null;
  }>({
    projectId: '',
    loading: false,
    data: null,
  });
  const [showIncomeList, setShowIncomeList] = useState(false);

  useEffect(() => {
    if (!projectId) {
      return;
    }

    let active = true;
    const loadSummary = async () => {
      await Promise.resolve();
      if (!active) return;
      setSnapshotState((prev) => ({
        projectId,
        loading: true,
        data: prev.projectId === projectId ? prev.data : null,
      }));
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        const headers: Record<string, string> = {};
        if (session?.access_token) {
          headers.Authorization = `Bearer ${session.access_token}`;
        }

        const res = await fetch(
          `/api/finance/project-summary?projectId=${encodeURIComponent(projectId)}`,
          { headers, cache: 'no-store' }
        );
        const json = await res.json().catch(() => null);
        if (active && res.ok && json?.success && json.summary) {
          setSnapshotState({
            projectId,
            loading: false,
            data: json.summary as ProjectSummaryData,
          });
          return;
        }
      } catch {
        // fail gracefully
      }
      if (active) {
        setSnapshotState((prev) => ({
          projectId,
          loading: false,
          data: prev.projectId === projectId ? prev.data : null,
        }));
      }
    };

    void loadSummary();
    return () => {
      active = false;
    };
  }, [projectId, refreshTrigger]);

  if (!projectId) return null;

  const loading = snapshotState.projectId === projectId ? snapshotState.loading : false;
  const summary = snapshotState.projectId === projectId ? snapshotState.data : null;

  const net = summary?.netPosition ?? 0;
  const isPositive = net >= 0;

  return (
    <div className="rounded-[20px] glass-strong p-4 space-y-3 border border-[var(--glass-strong-border)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-[#053229] text-white flex items-center justify-center shrink-0">
            <IndianRupee className="w-4 h-4 text-[#1FA37A]" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--muted)]">
              Live Project Financial Snapshot
            </div>
            <h3 className="text-sm font-bold text-[var(--text)] truncate">
              {projectName || summary?.projectName || 'Selected Project'}
            </h3>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {loading && <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />}
          {summary && summary.incomeEntries.length > 0 && (
            <button
              type="button"
              onClick={() => setShowIncomeList((p) => !p)}
              className="h-8 px-3 rounded-xl border border-[var(--glass-border)] bg-white/50 dark:bg-white/5 hover:bg-white/80 dark:hover:bg-white/10 text-xs font-medium text-[var(--text)] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>
                {summary.incomeEntries.length} Recorded Receipt
                {summary.incomeEntries.length === 1 ? '' : 's'}
              </span>
              {showIncomeList ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* 4 Summary Tiles */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {/* 1. Recorded Income */}
        <div className="p-3 rounded-xl border border-emerald-500/25 bg-emerald-500/8">
          <div className="flex items-center justify-between text-[11px] font-medium text-[var(--muted)]">
            <span>Recorded Income</span>
            <TrendingUp className="w-3.5 h-3.5 text-[#1FA37A]" />
          </div>
          <div className="mt-1 text-lg font-mono font-bold text-[#1FA37A]">
            {formatINR(summary?.recordedIncomeTotal ?? 0)}
          </div>
          <div className="text-[11px] text-[var(--muted)] mt-0.5">
            {summary?.incomeEntries.length ?? 0} manual receipt(s)
          </div>
        </div>

        {/* 2. Committed Expenses (Verified Only) */}
        <div className="p-3 rounded-xl border border-[var(--glass-border)] bg-white/45 dark:bg-white/5">
          <div className="flex items-center justify-between text-[11px] font-medium text-[var(--muted)]">
            <span>Committed Expenses</span>
            <ShieldCheck className="w-3.5 h-3.5 text-[#1FA37A]" />
          </div>
          <div className="mt-1 text-lg font-mono font-bold text-[var(--text)]">
            {formatINR(summary?.committedExpensesTotal ?? 0)}
          </div>
          <div className="text-[11px] font-mono text-[var(--muted)] mt-0.5 truncate">
            Mat: {formatINR(summary?.materialTotal ?? 0)} · Lab:{' '}
            {formatINR(summary?.labourTotal ?? 0)}
          </div>
        </div>

        {/* 3. Pending Verification */}
        <div className="p-3 rounded-xl border border-amber-500/25 bg-amber-500/8">
          <div className="flex items-center justify-between text-[11px] font-medium text-[var(--muted)]">
            <span>Pending Verification</span>
            <Clock className="w-3.5 h-3.5 text-amber-500" />
          </div>
          <div className="mt-1 text-lg font-mono font-bold text-amber-600 dark:text-amber-400">
            {formatINR(summary?.pendingVerificationTotal ?? 0)}
          </div>
          <div className="text-[11px] text-[var(--muted)] mt-0.5">
            {summary?.pendingBatchesCount ?? 0} staged sheet(s) (excluded from total)
          </div>
        </div>

        {/* 4. Net Position */}
        <div
          className={`p-3 rounded-xl border ${
            isPositive
              ? 'border-emerald-500/30 bg-emerald-500/10'
              : 'border-rose-500/30 bg-rose-500/10'
          }`}
        >
          <div className="flex items-center justify-between text-[11px] font-medium text-[var(--muted)]">
            <span>Net Position</span>
            {isPositive ? (
              <TrendingUp className="w-3.5 h-3.5 text-[#1FA37A]" />
            ) : (
              <TrendingDown className="w-3.5 h-3.5 text-[#D64545]" />
            )}
          </div>
          <div
            className={`mt-1 text-lg font-mono font-bold ${
              isPositive ? 'text-[#1FA37A]' : 'text-[#D64545]'
            }`}
          >
            {formatINR(net)}
          </div>
          <div className="text-[11px] text-[var(--muted)] mt-0.5">
            Recorded Income − Committed Expenses
          </div>
        </div>
      </div>

      {/* Expandable Inline List of Recorded Income Receipts */}
      {showIncomeList && summary && summary.incomeEntries.length > 0 && (
        <div className="pt-2 border-t border-[var(--glass-border)] space-y-1.5">
          <div className="text-xs font-semibold text-[var(--text)]">
            Recorded Income Entries ({summary.incomeEntries.length})
          </div>
          <div className="max-h-48 overflow-y-auto divide-y divide-[var(--glass-border)] rounded-xl border border-[var(--glass-border)] bg-white/40 dark:bg-black/20">
            {summary.incomeEntries.map((entry) => (
              <div
                key={entry.id}
                className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-[var(--text)] truncate">{entry.title}</div>
                  <div className="text-[11px] font-mono text-[var(--muted)]">
                    {entry.entry_date} · {entry.payment_mode}
                    {entry.reference_no ? ` · Ref: ${entry.reference_no}` : ''}
                  </div>
                </div>
                <span className="font-mono font-bold text-[#1FA37A] shrink-0">
                  {formatINR(entry.amount)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
