'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertOctagon,
  AlertTriangle,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { createClient } from '@/lib/supabaseClient';
import { useAuth, getDepartmentHome } from '@/context/AuthContext';
import { isExecutiveRole } from '@/lib/projectAccess';
import { FEATURE_FLAGS } from '@/lib/featureFlags';
import type { ExecutivePortfolioResponse, RagStatus } from '@/lib/scrumTypes';
import ExecutiveKpiStrip from '@/components/executive/ExecutiveKpiStrip';
import PortfolioHealthDonut from '@/components/executive/PortfolioHealthDonut';
import PhaseCompletionBarChart from '@/components/executive/PhaseCompletionBarChart';
import BottleneckBlockerChart from '@/components/executive/BottleneckBlockerChart';
import OneGoProjectMatrix from '@/components/executive/OneGoProjectMatrix';
import ActiveBlockerFeed from '@/components/executive/ActiveBlockerFeed';

const EMPTY_PORTFOLIO: ExecutivePortfolioResponse = {
  generated_at: new Date(0).toISOString(),
  kpis: {
    portfolio_completion_pct: 0,
    portfolio_completion_delta: 0,
    active_projects_total: 0,
    rag_counts: { green: 0, amber: 0, red: 0 },
    total_blocked_tasks: 0,
    blocked_delta: 0,
    overdue_milestones: 0,
    overdue_delta: 0,
  },
  rag_distribution: [
    { status: 'green', label: 'On Track', count: 0, percentage: 0, color: '#16A34A' },
    { status: 'amber', label: 'At Risk', count: 0, percentage: 0, color: '#D97706' },
    { status: 'red', label: 'Critical', count: 0, percentage: 0, color: '#DC2626' },
  ],
  phase_comparison: [],
  blocker_breakdown: [],
  projects: [],
  blockers: [],
};

function formatSyncTime(isoString: string | null): string {
  if (!isoString) return 'Syncing...';
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return 'Just now';
  return dt.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
}

export default function CeoCommandCenter() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const supabase = useMemo(() => createClient(), []);

  const isExec = isExecutiveRole(
    user?.department,
    user?.role_title,
    user?.designation,
    user?.email,
    user?.full_name
  );

  const [portfolio, setPortfolio] = useState<ExecutivePortfolioResponse>(EMPTY_PORTFOLIO);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [realtimeConnected, setRealtimeConnected] = useState<boolean>(false);
  const [activeRagFilter, setActiveRagFilter] = useState<RagStatus | 'all'>('all');
  const [isBlockerDrawerOpen, setIsBlockerDrawerOpen] = useState<boolean>(false);

  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedRef = useRef<boolean>(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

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

  const fetchPortfolio = useCallback(async (mode: 'refresh' | 'silent' = 'silent') => {
    if (!FEATURE_FLAGS.ENABLE_EXECUTIVE_DASHBOARD) return;
    if (mode === 'refresh') setRefreshing(true);

    try {
      const response = await fetch('/api/executive/portfolio', {
        method: 'GET',
        cache: 'no-store',
        credentials: 'same-origin',
      });

      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload?.error || `Failed to load executive portfolio (${response.status})`);
      }

      if (isMountedRef.current) {
        setPortfolio(payload as ExecutivePortfolioResponse);
        setLastSyncedAt(payload?.generated_at || new Date().toISOString());
        setErrorMsg(null);
      }
    } catch (err: unknown) {
      if (isMountedRef.current) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to sync portfolio telemetry.');
      }
    } finally {
      if (isMountedRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  const scheduleRealtimeSync = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = setTimeout(() => {
      void fetchPortfolio('silent');
    }, 350);
  }, [fetchPortfolio]);

  useEffect(() => {
    if (!FEATURE_FLAGS.ENABLE_EXECUTIVE_DASHBOARD || authLoading || !user || !isExec) {
      return;
    }

    const initTimer = setTimeout(() => {
      void fetchPortfolio('silent');
    }, 0);

    const channel = supabase
      .channel('ceo-command-center-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'scrum_tasks' },
        () => {
          scheduleRealtimeSync();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'project_phase_gates' },
        () => {
          scheduleRealtimeSync();
        }
      )
      .subscribe((status) => {
        if (!isMountedRef.current) return;
        setRealtimeConnected(status === 'SUBSCRIBED');
      });

    return () => {
      clearTimeout(initTimer);
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      void supabase.removeChannel(channel);
    };
  }, [authLoading, user, isExec, supabase, fetchPortfolio, scheduleRealtimeSync]);

  if (!FEATURE_FLAGS.ENABLE_EXECUTIVE_DASHBOARD) {
    return null;
  }

  return (
    <div className="w-full px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Executive Command Header */}
      <div className="bg-[#FFFFFF] border border-[#E7E2D9] rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#FAF8F5] border border-[#E7E2D9] text-[#0F172A]">
              <span
                className={`w-2 h-2 rounded-full ${
                  realtimeConnected
                    ? 'bg-[#16A34A] animate-pulse'
                    : 'bg-[#D97706]'
                }`}
              />
              <span>{realtimeConnected ? 'Live Realtime Sync' : 'Connecting Realtime'}</span>
            </span>
            <span className="text-[11px] font-mono text-[#475569]">
              Last synced {formatSyncTime(lastSyncedAt)}
            </span>
          </div>

          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0F172A]">
            Portfolio Analytical Command Center
          </h1>
          <p className="text-xs text-[#475569]">
            Live AEC phase completion, RAG health distribution, bottleneck telemetry, and one-click Scrum oversight
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={() => setIsBlockerDrawerOpen(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#FAF8F5] hover:bg-[#FEF2F2] border border-[#E7E2D9] hover:border-[#FECACA] text-xs font-semibold text-[#0F172A] transition-colors cursor-pointer"
          >
            <AlertOctagon
              className={`w-3.5 h-3.5 ${
                portfolio.blockers.length > 0 ? 'text-[#DC2626]' : 'text-[#16A34A]'
              }`}
            />
            <span>Blocker Drawer</span>
            <span className="px-1.5 py-0.5 rounded-full bg-[#FFFFFF] border border-[#E7E2D9] text-[10px] font-mono font-bold tabular-nums">
              {portfolio.blockers.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void fetchPortfolio('refresh')}
            disabled={refreshing || loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#C85A32] hover:bg-[#B04C27] disabled:opacity-60 text-[#FFFFFF] text-xs font-semibold transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Refresh Telemetry</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] rounded-2xl px-4 py-3 flex items-center justify-between gap-3 text-xs"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span className="font-medium">{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => void fetchPortfolio('refresh')}
            className="font-semibold underline cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="bg-[#FFFFFF] border border-[#E7E2D9] rounded-2xl py-20 flex flex-col items-center justify-center gap-3 text-xs text-[#475569]">
          <Loader2 className="w-6 h-6 animate-spin text-[#C85A32]" />
          <span className="font-medium">Loading live portfolio analytics...</span>
        </div>
      ) : (
        <>
          {/* 1. Top Executive KPI Strip */}
          <ExecutiveKpiStrip
            kpis={portfolio.kpis}
            activeRagFilter={activeRagFilter}
            onSelectRagFilter={setActiveRagFilter}
            onFocusBlockers={() => setIsBlockerDrawerOpen(true)}
          />

          {/* 2. Recharts Analytical Visuals */}
          <section
            aria-label="Portfolio infographics"
            className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-12 gap-5"
          >
            <div className="xl:col-span-4">
              <PortfolioHealthDonut
                distribution={portfolio.rag_distribution}
                totalProjects={portfolio.kpis.active_projects_total}
                activeRagFilter={activeRagFilter}
                onSelectRagFilter={setActiveRagFilter}
              />
            </div>

            <div className="xl:col-span-4">
              <PhaseCompletionBarChart items={portfolio.phase_comparison} />
            </div>

            <div className="lg:col-span-2 xl:col-span-4">
              <BottleneckBlockerChart
                breakdown={portfolio.blocker_breakdown}
                blockers={portfolio.blockers}
              />
            </div>
          </section>

          {/* 3. One-Go Project Matrix */}
          <OneGoProjectMatrix
            projects={portfolio.projects}
            activeRagFilter={activeRagFilter}
            onSelectRagFilter={setActiveRagFilter}
          />

          {/* 4. Compact Active Blocker Feed Strip */}
          <ActiveBlockerFeed blockers={portfolio.blockers} variant="strip" />
        </>
      )}

      {isBlockerDrawerOpen && (
        <ActiveBlockerFeed
          blockers={portfolio.blockers}
          variant="drawer"
          onClose={() => setIsBlockerDrawerOpen(false)}
        />
      )}
    </div>
  );
}
