'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertOctagon,
  ArrowUpRight,
  Clock,
  Search,
  Zap,
} from 'lucide-react';
import {
  AEC_PHASES,
  type ExecutiveProjectRow,
  type PhaseGate,
  type PhaseGateStatus,
  type RagStatus,
} from '@/lib/scrumTypes';

interface OneGoProjectMatrixProps {
  projects: ExecutiveProjectRow[];
  activeRagFilter: RagStatus | 'all';
  onSelectRagFilter: (rag: RagStatus | 'all') => void;
}

const RAG_META: Record<
  RagStatus,
  { label: string; dotHex: string; pillClass: string; severity: number }
> = {
  red: {
    label: 'Critical',
    dotHex: '#DC2626',
    pillClass: 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]',
    severity: 0,
  },
  amber: {
    label: 'At Risk',
    dotHex: '#D97706',
    pillClass: 'bg-[#FFFBEB] text-[#D97706] border-[#FDE68A]',
    severity: 1,
  },
  green: {
    label: 'On Track',
    dotHex: '#16A34A',
    pillClass: 'bg-[#F0FDF4] text-[#16A34A] border-[#BBF7D0]',
    severity: 2,
  },
};

function getPhaseFillColor(status: PhaseGateStatus, completionPct: number): string {
  if (status === 'blocked') return '#DC2626';
  if (status === 'completed' || completionPct >= 100) return '#16A34A';
  if (status === 'in_progress' || completionPct > 0) return '#C85A32';
  return '#E7E2D9';
}

function PhaseHealthBar({ gates }: { gates: PhaseGate[] }) {
  const gateByKey = new Map(gates.map((g) => [g.phase_key, g]));

  return (
    <div className="min-w-[230px] max-w-[300px]">
      <div className="grid grid-cols-5 gap-1">
        {AEC_PHASES.map((phase) => {
          const gate = gateByKey.get(phase.key);
          const pct = Math.max(0, Math.min(100, Math.round(gate?.completion_pct ?? 0)));
          const status: PhaseGateStatus = gate?.status ?? 'not_started';
          const fillHex = getPhaseFillColor(status, pct);
          const effectiveWidth =
            status === 'completed'
              ? 100
              : status === 'blocked'
              ? Math.max(pct, 35)
              : status === 'in_progress'
              ? Math.max(pct, 18)
              : pct;

          return (
            <div
              key={phase.key}
              title={`${phase.label}: ${pct}% (${status.replace('_', ' ')})`}
              className="space-y-1"
            >
              <div className="h-2 w-full rounded-full bg-[#FAF8F5] border border-[#E7E2D9] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${effectiveWidth}%`,
                    backgroundColor: fillHex,
                  }}
                />
              </div>
              <div className="text-[9px] font-medium text-[#475569] text-center truncate">
                {phase.shortLabel}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

type SortKey = 'severity' | 'completion' | 'name';

export default function OneGoProjectMatrix({
  projects,
  activeRagFilter,
  onSelectRagFilter,
}: OneGoProjectMatrixProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('severity');

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return projects
      .filter((project) => {
        if (activeRagFilter !== 'all' && project.rag_status !== activeRagFilter) {
          return false;
        }
        if (!q) return true;
        return (
          project.project_name.toLowerCase().includes(q) ||
          project.project_code.toLowerCase().includes(q) ||
          (project.client_name || '').toLowerCase().includes(q) ||
          (project.project_owner || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'severity') {
          const sevDiff = RAG_META[a.rag_status].severity - RAG_META[b.rag_status].severity;
          if (sevDiff !== 0) return sevDiff;
          if (b.blocked_count !== a.blocked_count) return b.blocked_count - a.blocked_count;
          return a.completion_pct - b.completion_pct;
        }
        if (sortBy === 'completion') {
          return b.completion_pct - a.completion_pct;
        }
        return a.project_name.localeCompare(b.project_name);
      });
  }, [projects, activeRagFilter, searchQuery, sortBy]);

  const ragFilters: Array<{ key: RagStatus | 'all'; label: string }> = [
    { key: 'all', label: `All (${projects.length})` },
    {
      key: 'red',
      label: `Red (${projects.filter((p) => p.rag_status === 'red').length})`,
    },
    {
      key: 'amber',
      label: `Amber (${projects.filter((p) => p.rag_status === 'amber').length})`,
    },
    {
      key: 'green',
      label: `Green (${projects.filter((p) => p.rag_status === 'green').length})`,
    },
  ];

  return (
    <section
      aria-label="One-Go Project Matrix"
      className="bg-[#FFFFFF] border border-[#E7E2D9] rounded-2xl overflow-hidden"
    >
      <div className="p-5 border-b border-[#E7E2D9] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#0F172A]">One-Go Project Matrix</h2>
          <p className="text-xs text-[#475569] mt-0.5">
            5-stage AEC phase health (`Concept → Design → GFC → Execution → Handover`) with 1-click drill-down
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#475569] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search project, code, client..."
              className="pl-8 pr-3 py-1.5 w-56 rounded-xl bg-[#FAF8F5] border border-[#E7E2D9] text-xs text-[#0F172A] placeholder:text-[#475569]/70 focus:outline-none focus:border-[#C85A32]"
            />
          </div>

          <div className="inline-flex items-center gap-1 bg-[#FAF8F5] p-1 rounded-xl border border-[#E7E2D9]">
            {ragFilters.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => onSelectRagFilter(tab.key)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                  activeRagFilter === tab.key
                    ? 'bg-[#C85A32] text-[#FFFFFF]'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Sort projects"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            className="px-2.5 py-1.5 rounded-xl bg-[#FAF8F5] border border-[#E7E2D9] text-xs font-medium text-[#0F172A] focus:outline-none focus:border-[#C85A32] cursor-pointer"
          >
            <option value="severity">Sort: Risk Priority</option>
            <option value="completion">Sort: Completion %</option>
            <option value="name">Sort: Project Name</option>
          </select>
        </div>
      </div>

      {filteredProjects.length === 0 ? (
        <div className="py-12 px-6 text-center text-xs text-[#475569]">
          No projects match the current filter.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E7E2D9] bg-[#FAF8F5]/80 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#475569]">
                <th className="py-3 px-5">Project / Code</th>
                <th className="py-3 px-4">RAG Status</th>
                <th className="py-3 px-4">5-Stage Phase Health</th>
                <th className="py-3 px-4 text-right">Completion</th>
                <th className="py-3 px-4 text-center">Blockers</th>
                <th className="py-3 px-4 text-right">7d Velocity</th>
                <th className="py-3 px-5 text-right">Scrum Board</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7E2D9] text-xs">
              {filteredProjects.map((project) => {
                const rag = RAG_META[project.rag_status];
                const pct = Math.max(0, Math.min(100, Math.round(project.completion_pct)));

                return (
                  <tr
                    key={project.project_id}
                    className="hover:bg-[#FAF8F5]/70 transition-colors"
                  >
                    <td className="py-3.5 px-5">
                      <div className="flex flex-col gap-0.5 min-w-[180px]">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-[#0F172A] text-sm">
                            {project.project_name}
                          </span>
                          <span className="px-1.5 py-0.5 rounded-md bg-[#FAF8F5] border border-[#E7E2D9] text-[10px] font-mono font-semibold text-[#475569]">
                            {project.project_code}
                          </span>
                        </div>
                        <span className="text-[11px] text-[#475569]">
                          {project.client_name || project.project_owner || 'Active Commission'}
                          {' · '}
                          <span className="font-medium text-[#0F172A]">
                            {project.active_phase_label}
                          </span>
                        </span>
                      </div>
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${rag.pillClass}`}
                      >
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: rag.dotHex }}
                        />
                        {rag.label}
                      </span>
                    </td>

                    <td className="py-3.5 px-4">
                      <PhaseHealthBar gates={project.phase_gates} />
                    </td>

                    <td className="py-3.5 px-4 text-right whitespace-nowrap tabular-nums">
                      <div className="font-bold text-sm text-[#0F172A]">{pct}%</div>
                      <div className="text-[11px] text-[#475569]">
                        {project.completed_tasks}/{project.total_tasks} tasks
                      </div>
                    </td>

                    <td className="py-3.5 px-4 text-center whitespace-nowrap tabular-nums">
                      <div className="inline-flex items-center gap-1.5">
                        {project.blocked_count > 0 ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA]">
                            <AlertOctagon className="w-3 h-3" />
                            {project.blocked_count}
                          </span>
                        ) : (
                          <span className="text-[#475569] font-medium">0</span>
                        )}
                        {project.overdue_count > 0 && (
                          <span
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-[#FFFBEB] text-[#D97706] border border-[#FDE68A]"
                            title={`${project.overdue_count} overdue tasks`}
                          >
                            <Clock className="w-2.5 h-2.5" />
                            {project.overdue_count}
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 text-right whitespace-nowrap tabular-nums">
                      <span className="inline-flex items-center gap-1 font-semibold text-[#0F172A]">
                        <Zap className="w-3.5 h-3.5 text-[#C85A32]" />
                        +{project.velocity_7d}
                      </span>
                      <div className="text-[10px] text-[#475569]">done / 7d</div>
                    </td>

                    <td className="py-3.5 px-5 text-right whitespace-nowrap">
                      <Link
                        href={`/projects/${encodeURIComponent(project.project_id)}/scrum`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#C85A32] hover:bg-[#B04C27] text-[#FFFFFF] text-xs font-semibold transition-colors"
                      >
                        <span>Open Scrum</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
