'use client';

import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CheckCircle2 } from 'lucide-react';
import {
  AEC_PHASES,
  type BlockerBreakdownItem,
  type ExecutiveBlockerItem,
} from '@/lib/scrumTypes';

interface BottleneckBlockerChartProps {
  breakdown: BlockerBreakdownItem[];
  blockers: ExecutiveBlockerItem[];
}

type GroupMode = 'project' | 'phase';

interface BottleneckRow {
  key: string;
  shortLabel: string;
  fullLabel: string;
  blocked_count: number;
  overdue_count: number;
  total_issues: number;
}

interface BottleneckTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<{
    payload?: BottleneckRow;
  }>;
}

function BottleneckTooltip({ active, payload }: BottleneckTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  return (
    <div className="bg-[#FFFFFF] border border-[#E7E2D9] rounded-xl p-3 shadow-sm text-xs min-w-[170px]">
      <div className="font-bold text-[#0F172A] truncate max-w-[200px]">{row.fullLabel}</div>
      <div className="mt-2 space-y-1 tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-[#475569]">
            <span className="w-2 h-2 rounded-full bg-[#DC2626]" />
            Blocked
          </span>
          <span className="font-bold text-[#DC2626]">{row.blocked_count}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-[#475569]">
            <span className="w-2 h-2 rounded-full bg-[#D97706]" />
            Overdue
          </span>
          <span className="font-bold text-[#D97706]">{row.overdue_count}</span>
        </div>
      </div>
    </div>
  );
}

export default function BottleneckBlockerChart({
  breakdown,
  blockers,
}: BottleneckBlockerChartProps) {
  const [groupMode, setGroupMode] = useState<GroupMode>('project');

  const chartData = useMemo<BottleneckRow[]>(() => {
    if (groupMode === 'phase') {
      return AEC_PHASES.map((phase) => {
        const phaseItems = blockers.filter((b) => b.phase_key === phase.key);
        const blocked_count = phaseItems.filter((b) => b.status === 'blocked').length;
        const overdue_count = phaseItems.filter((b) => b.is_overdue).length;
        return {
          key: phase.key,
          shortLabel: phase.shortLabel,
          fullLabel: phase.label,
          blocked_count,
          overdue_count,
          total_issues: blocked_count + overdue_count,
        };
      });
    }

    return breakdown
      .filter((item) => item.blocked_count > 0 || item.overdue_count > 0)
      .slice(0, 6)
      .map((item) => ({
        key: item.key,
        shortLabel: item.label.length > 12 ? `${item.label.slice(0, 11)}…` : item.label,
        fullLabel: `${item.label} (${item.project_code})`,
        blocked_count: item.blocked_count,
        overdue_count: item.overdue_count,
        total_issues: item.total_issues,
      }));
  }, [breakdown, blockers, groupMode]);

  const hasAnyIssues = chartData.some((d) => d.blocked_count > 0 || d.overdue_count > 0);

  return (
    <div className="bg-[#FFFFFF] border border-[#E7E2D9] rounded-2xl p-5 flex flex-col justify-between">
      <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#E7E2D9]">
        <div>
          <h3 className="text-sm font-bold text-[#0F172A]">Bottleneck &amp; Blocker Breakdown</h3>
          <p className="text-xs text-[#475569] mt-0.5">
            Blocked &amp; overdue concentration by {groupMode}
          </p>
        </div>

        <div className="inline-flex items-center gap-1 bg-[#FAF8F5] p-0.5 rounded-lg border border-[#E7E2D9] shrink-0">
          <button
            type="button"
            onClick={() => setGroupMode('project')}
            className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
              groupMode === 'project'
                ? 'bg-[#C85A32] text-[#FFFFFF]'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            Project
          </button>
          <button
            type="button"
            onClick={() => setGroupMode('phase')}
            className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
              groupMode === 'phase'
                ? 'bg-[#C85A32] text-[#FFFFFF]'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            Phase
          </button>
        </div>
      </div>

      {!hasAnyIssues ? (
        <div className="h-[230px] min-h-[230px] flex flex-col items-center justify-center text-center gap-2 px-4">
          <div className="w-10 h-10 rounded-full bg-[#F0FDF4] border border-[#BBF7D0] text-[#16A34A] flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <p className="text-sm font-semibold text-[#0F172A]">Zero Active Bottlenecks</p>
          <p className="text-xs text-[#475569] max-w-[240px]">
            No blocked tasks or overdue milestones across the current portfolio.
          </p>
        </div>
      ) : (
        <div className="w-full h-[230px] min-h-[230px] pt-3">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={chartData}
              margin={{ top: 8, right: 8, left: -16, bottom: 4 }}
              barGap={4}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#E7E2D9" vertical={false} />
              <XAxis
                dataKey="shortLabel"
                tick={{ fontSize: 11, fill: '#0F172A' }}
                axisLine={{ stroke: '#E7E2D9' }}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fontSize: 11, fill: '#475569' }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip content={<BottleneckTooltip />} cursor={{ fill: '#FAF8F5' }} />
              <Bar
                dataKey="blocked_count"
                name="Blocked"
                fill="#DC2626"
                radius={[4, 4, 0, 0]}
                maxBarSize={22}
                isAnimationActive={false}
              />
              <Bar
                dataKey="overdue_count"
                name="Overdue"
                fill="#D97706"
                radius={[4, 4, 0, 0]}
                maxBarSize={22}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      <div className="flex items-center justify-between gap-4 pt-3 border-t border-[#E7E2D9] text-[11px] text-[#475569]">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#DC2626]" />
            Blocked Tasks
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#D97706]" />
            Overdue Milestones
          </span>
        </div>
        <span className="font-mono tabular-nums text-[#0F172A] font-semibold">
          {blockers.length} flagged
        </span>
      </div>
    </div>
  );
}
