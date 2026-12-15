'use client';

import React from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import type { RagDistributionItem, RagStatus } from '@/lib/scrumTypes';

interface PortfolioHealthDonutProps {
  distribution: RagDistributionItem[];
  totalProjects: number;
  activeRagFilter: RagStatus | 'all';
  onSelectRagFilter: (rag: RagStatus | 'all') => void;
}

const RAG_COLORS: Record<RagStatus, string> = {
  green: '#16A34A',
  amber: '#D97706',
  red: '#DC2626',
};

const RAG_LABELS: Record<RagStatus, string> = {
  green: 'On Track',
  amber: 'At Risk',
  red: 'Critical',
};

interface DonutTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<{
    payload?: RagDistributionItem;
  }>;
}

function DonutTooltip({ active, payload }: DonutTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  return (
    <div className="bg-[#FFFFFF] border border-[#E7E2D9] rounded-xl px-3 py-2 shadow-sm text-xs">
      <div className="flex items-center gap-2 font-semibold text-[#0F172A]">
        <span
          className="w-2.5 h-2.5 rounded-full"
          style={{ backgroundColor: RAG_COLORS[item.status] || item.color }}
        />
        <span>{item.label || RAG_LABELS[item.status]}</span>
      </div>
      <p className="mt-1 text-[#475569] tabular-nums">
        {item.count} {item.count === 1 ? 'project' : 'projects'} ({item.percentage}%)
      </p>
    </div>
  );
}

export default function PortfolioHealthDonut({
  distribution,
  totalProjects,
  activeRagFilter,
  onSelectRagFilter,
}: PortfolioHealthDonutProps) {
  const orderedStatuses: RagStatus[] = ['green', 'amber', 'red'];
  const normalizedData: RagDistributionItem[] = orderedStatuses.map((status) => {
    const existing = distribution.find((d) => d.status === status);
    return (
      existing ?? {
        status,
        label: RAG_LABELS[status],
        count: 0,
        percentage: 0,
        color: RAG_COLORS[status],
      }
    );
  });

  const nonZeroData = normalizedData.filter((d) => d.count > 0);
  const chartData =
    nonZeroData.length > 0
      ? nonZeroData
      : [{ status: 'green' as RagStatus, label: 'No Projects', count: 1, percentage: 0, color: '#E7E2D9' }];

  return (
    <div className="bg-[#FFFFFF] border border-[#E7E2D9] rounded-2xl p-5 flex flex-col justify-between">
      <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#E7E2D9]">
        <div>
          <h3 className="text-sm font-bold text-[#0F172A]">Portfolio Health Split</h3>
          <p className="text-xs text-[#475569] mt-0.5">Live RAG distribution across active commissions</p>
        </div>
        {activeRagFilter !== 'all' && (
          <button
            type="button"
            onClick={() => onSelectRagFilter('all')}
            className="text-[11px] font-semibold text-[#C85A32] hover:underline cursor-pointer"
          >
            Reset
          </button>
        )}
      </div>

      <div className="relative w-full h-[230px] min-h-[230px] my-2">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={chartData}
              dataKey="count"
              nameKey="label"
              cx="50%"
              cy="50%"
              innerRadius={62}
              outerRadius={88}
              paddingAngle={nonZeroData.length > 1 ? 3 : 0}
              stroke="#FFFFFF"
              strokeWidth={2}
              isAnimationActive={false}
            >
              {chartData.map((entry) => (
                <Cell
                  key={entry.status}
                  fill={nonZeroData.length > 0 ? RAG_COLORS[entry.status] : '#E7E2D9'}
                  className={nonZeroData.length > 0 ? 'cursor-pointer' : ''}
                  onClick={() => {
                    if (nonZeroData.length === 0) return;
                    onSelectRagFilter(activeRagFilter === entry.status ? 'all' : entry.status);
                  }}
                />
              ))}
            </Pie>
            {nonZeroData.length > 0 && <Tooltip content={<DonutTooltip />} />}
          </PieChart>
        </ResponsiveContainer>

        {/* Center total callout */}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-3xl font-bold text-[#0F172A] tabular-nums leading-none">
            {totalProjects}
          </span>
          <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#475569] mt-1">
            Projects
          </span>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[#E7E2D9]">
        {normalizedData.map((item) => {
          const isSelected = activeRagFilter === item.status;
          return (
            <button
              key={item.status}
              type="button"
              onClick={() => onSelectRagFilter(isSelected ? 'all' : item.status)}
              className={`rounded-xl px-2.5 py-2 border text-left transition-colors cursor-pointer ${
                isSelected
                  ? 'bg-[#FAF8F5] border-[#C85A32]'
                  : 'bg-[#FAF8F5]/60 border-[#E7E2D9] hover:bg-[#FAF8F5]'
              }`}
            >
              <div className="flex items-center gap-1.5">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: RAG_COLORS[item.status] }}
                />
                <span className="text-[11px] font-semibold text-[#475569] truncate">
                  {RAG_LABELS[item.status]}
                </span>
              </div>
              <div className="mt-1 flex items-baseline justify-between gap-1 tabular-nums">
                <span className="text-base font-bold text-[#0F172A]">{item.count}</span>
                <span className="text-[11px] text-[#475569]">{item.percentage}%</span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
