'use client';

import React from 'react';
import {
  AEC_PHASES,
  PhaseGate,
  PhaseGateStatus,
  PhaseKey,
  ScrumTaskRecord,
} from '@/lib/scrumTypes';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Circle,
  Clock,
  Layers,
} from 'lucide-react';

export interface PhaseGateStepperProps {
  phaseGates: ReadonlyArray<PhaseGate>;
  tasks: ReadonlyArray<ScrumTaskRecord>;
  selectedPhase: PhaseKey | 'all';
  onSelectPhase: (phase: PhaseKey | 'all') => void;
}

const GATE_STATUS_META: Record<
  PhaseGateStatus,
  {
    label: string;
    pillClass: string;
    barColor: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  completed: {
    label: 'Gate Cleared',
    pillClass: 'bg-[#ECFDF5] text-[#15803D] border-[#BBF7D0]',
    barColor: '#16A34A',
    icon: CheckCircle2,
  },
  blocked: {
    label: 'Blocked',
    pillClass: 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]',
    barColor: '#DC2626',
    icon: AlertTriangle,
  },
  in_progress: {
    label: 'In Progress',
    pillClass: 'bg-[#FDF2EE] text-[#C85A32] border-[#F3CFC2]',
    barColor: '#C85A32',
    icon: Clock,
  },
  not_started: {
    label: 'Not Started',
    pillClass: 'bg-[#F8FAFC] text-[#64748B] border-[#E2E8F0]',
    barColor: '#CBD5E1',
    icon: Circle,
  },
};

function computePhaseMetrics(
  phaseKey: PhaseKey,
  gate: PhaseGate | undefined,
  phaseTasks: ReadonlyArray<ScrumTaskRecord>
): {
  total: number;
  done: number;
  blocked: number;
  pct: number;
  status: PhaseGateStatus;
} {
  const total = phaseTasks.length;
  const done = phaseTasks.filter((t) => t.status === 'done').length;
  const blocked = phaseTasks.filter((t) => t.status === 'blocked').length;
  const inFlight = phaseTasks.filter(
    (t) => t.status === 'in_progress' || t.status === 'in_review'
  ).length;

  if (total === 0) {
    return {
      total: gate?.total_tasks ?? 0,
      done: gate?.completed_tasks ?? 0,
      blocked: gate?.blocked_tasks ?? 0,
      pct: Math.round(gate?.completion_pct ?? 0),
      status: gate?.status ?? 'not_started',
    };
  }

  const pct = Math.round((done / total) * 100);
  let status: PhaseGateStatus = 'not_started';
  if (done === total) {
    status = 'completed';
  } else if (blocked > 0) {
    status = 'blocked';
  } else if (done > 0 || inFlight > 0) {
    status = 'in_progress';
  }

  return { total, done, blocked, pct, status };
}

export default function PhaseGateStepper({
  phaseGates,
  tasks,
  selectedPhase,
  onSelectPhase,
}: PhaseGateStepperProps) {
  const gateByPhase = new Map<PhaseKey, PhaseGate>();
  for (const gate of phaseGates) {
    gateByPhase.set(gate.phase_key, gate);
  }

  const totalTasks = tasks.length;
  const totalDone = tasks.filter((t) => t.status === 'done').length;
  const overallPct = totalTasks > 0 ? Math.round((totalDone / totalTasks) * 100) : 0;

  return (
    <section
      aria-label="AEC Phase Gate Stepper"
      className="rounded-xl border border-[#E7E2D9] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#FDF2EE] text-[#C85A32] border border-[#F3CFC2]">
            <Layers className="h-3.5 w-3.5" />
          </div>
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-[#0F172A]">
              AEC Phase Gate Progression
            </h2>
            <p className="text-[11px] text-[#475569]">
              Click any gate to isolate its deliverables, or view the entire project flow.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onSelectPhase('all')}
          className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
            selectedPhase === 'all'
              ? 'border-[#C85A32] bg-[#C85A32] text-white'
              : 'border-[#E7E2D9] bg-[#FAF8F5] text-[#0F172A] hover:border-[#C85A32]/50 hover:text-[#C85A32]'
          }`}
        >
          <span>All Phases</span>
          <span
            className={`rounded-md px-1.5 py-0.5 text-[11px] font-mono tabular-nums ${
              selectedPhase === 'all'
                ? 'bg-white/20 text-white'
                : 'bg-white text-[#475569] border border-[#E7E2D9]'
            }`}
          >
            {totalDone}/{totalTasks} · {overallPct}%
          </span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {AEC_PHASES.map((phase, idx) => {
          const phaseTasks = tasks.filter((t) => t.phase_key === phase.key);
          const metrics = computePhaseMetrics(
            phase.key,
            gateByPhase.get(phase.key),
            phaseTasks
          );
          const statusMeta = GATE_STATUS_META[metrics.status];
          const StatusIcon = statusMeta.icon;
          const isSelected = selectedPhase === phase.key;

          return (
            <div key={phase.key} className="relative flex items-stretch">
              <button
                type="button"
                onClick={() =>
                  onSelectPhase(isSelected ? 'all' : phase.key)
                }
                aria-pressed={isSelected}
                className={`group flex w-full flex-col justify-between rounded-xl border p-3 text-left transition-all ${
                  isSelected
                    ? 'border-[#C85A32] bg-[#FDF8F5] ring-1 ring-[#C85A32]/30'
                    : 'border-[#E7E2D9] bg-[#FAF8F5]/60 hover:border-[#C85A32]/50 hover:bg-white'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md font-mono text-[10px] font-bold ${
                          isSelected
                            ? 'bg-[#C85A32] text-white'
                            : 'bg-white text-[#475569] border border-[#E7E2D9]'
                        }`}
                      >
                        0{phase.order}
                      </span>
                      <span className="truncate text-sm font-semibold text-[#0F172A]">
                        {phase.label}
                      </span>
                    </div>
                  </div>
                  <span className="shrink-0 font-mono text-sm font-bold tabular-nums text-[#0F172A]">
                    {metrics.pct}%
                  </span>
                </div>

                <div className="mt-2.5">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EAE4DA]">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.min(100, Math.max(0, metrics.pct))}%`,
                        backgroundColor: statusMeta.barColor,
                      }}
                    />
                  </div>
                </div>

                <div className="mt-2.5 flex items-center justify-between gap-1.5">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusMeta.pillClass}`}
                  >
                    <StatusIcon className="h-2.5 w-2.5 shrink-0" />
                    {statusMeta.label}
                  </span>

                  <span className="font-mono text-[11px] tabular-nums text-[#475569]">
                    {metrics.done}/{metrics.total}
                    {metrics.blocked > 0 && (
                      <span className="ml-1 font-semibold text-[#DC2626]">
                        · {metrics.blocked} blk
                      </span>
                    )}
                  </span>
                </div>
              </button>

              {idx < AEC_PHASES.length - 1 && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none hidden lg:flex items-center justify-center -mr-2.5 z-10 pl-0.5 text-[#C7BFAF]"
                >
                  <ChevronRight className="h-4 w-4" />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
