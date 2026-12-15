'use client';

import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AEC_PHASES, type PhaseComparisonItem, type PhaseKey, type RagStatus } from '@/lib/scrumTypes';

interface PhaseCompletionBarChartProps {
  items: PhaseComparisonItem[];
}

type MetricView = 'overall' | PhaseKey;

const RAG_BAR_COLORS: Record<RagStatus, string> = {
  green: '#16A34A',
  amber: '#D97706',
  red: '#DC2626',
};

interface ChartRow {
  project_id: string;
  shortName: string;
  project_name: string;
  project_code: string;
  value: number;
  rag_status: RagStatus;
  concept: number;
  design: number;
  gfc: number;
  execution: number;
  handover: number;
  completion_pct: number;
}

interface PhaseTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<{
    payload?: ChartRow;
  }>;
}

function PhaseTooltip({ active, payload }: PhaseTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  return (
    <div className="bg-[#FFFFFF] border border-[#E7E2D9] rounded-xl p-3 shadow-sm text-xs min-w-[190px]">
      <div className="font-bold text-[#0F172A] truncate max-w-[220px]">{row.project_name}</div>
      <div className="text-[11px] font-mono text-[#475569] mb-2">
        {row.project_code} · Overall {row.completion_pct}%
      </div>
      <div className="space-y-1 border-t border-[#E7E2D9] pt-2 tabular-nums">
        {AEC_PHASES.map((phase) => (
          <div key={phase.key} className="flex items-center justify-between gap-4">
            <span className="text-[#475569]">{phase.label}</span>
            <span className="font-semibold text-[#0F172A]">{row[phase.key]}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function PhaseCompletionBarChart({ items }: PhaseCompletionBarChartProps) {
  const [selectedMetric, setSelectedMetric] = useState<MetricView>('overall');

  const chartData = useMemo<ChartRow[]>(() => {
    return items.slice(0, 7).map((item) => {
      const value =
        selectedMetric === 'overall' ? item.completion_pct : item[selectedMetric];
      const shortName =
        item.project_name.length > 16
          ? `${item.project_name.slice(0, 15)}…`
          : item.project_name;
      return {
        project_id: item.project_id,
        shortName,
        project_name: item.project_name,
        project_code: item.project_code,
        value: Math.max(0, Math.min(100, Math.round(value))),
        rag_status: item.rag_status,
        concept: Math.round(item.concept),
        design: Math.round(item.design),
        gfc: Math.round(item.gfc),
        execution: Math.round(item.execution),
        handover: Math.round(item.handover),
        completion_pct: Math.round(item.completion_pct),
      };
    });
  }, [items, selectedMetric]);

  return (
    <div className="bg-[#FFFFFF] border border-[#E7E2D9] rounded-2xl p-5 flex flex-col justify-between">
      <div className="space-y-2.5 pb-3 border-b border-[#E7E2D9]">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#0F172A]">Phase Completion Comparison</h3>
            <p className="text-xs text-[#475569] mt-0.5">
              Side-by-side % completion across active projects
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 flex-wrap">
          <button
            type="button"
            onClick={() => setSelectedMetric('overall')}
            className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
              selectedMetric === 'overall'
                ? 'bg-[#C85A32] text-[#FFFFFF]'
                : 'bg-[#FAF8F5] text-[#475569] border border-[#E7E2D9] hover:text-[#0F172A]'
            }`}
          >
            Overall
          </button>
          {AEC_PHASES.map((phase) => (
            <button
              key={phase.key}
              type="button"
              onClick={() => setSelectedMetric(phase.key)}
              className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                selectedMetric === phase.key
                  ? 'bg-[#C85A32] text-[#FFFFFF]'
                  : 'bg-[#FAF8F5] text-[#475569] border border-[#E7E2D9] hover:text-[#0F172A]'
              }`}
            >
              {phase.shortLabel}
            </button>
          ))}
        </div>
      </div>

      {chartData.length === 0 ? (
        <div className="h-[260px] min-h-[260px] flex items-center justify-center text-xs text-[#475569]">
          No active project phase data available yet.
        </div>
      ) : (
        <div className="w-full h-[260px] min-h-[260px] pt-3">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={chartData}
              layout="vertical"
              margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
              barCategoryGap={10}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#E7E2D9" horizontal={false} />
              <XAxis
                type="number"
                domain={[0, 100]}
                tickFormatter={(v: number) => `${v}%`}
                tick={{ fontSize: 11, fill: '#475569' }}
                axisLine={{ stroke: '#E7E2D9' }}
                tickLine={false}
              />
              <YAxis
                type="category"
                dataKey="shortName"
                width={106}
                tick={{ fontSize: 11, fill: '#0F172A', fontWeight: 500 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip content={<PhaseTooltip />} cursor={{ fill: '#FAF8F5' }} />
              <Bar dataKey="value" radius={[0, 6, 6, 0]} maxBarSize={20} isAnimationActive={false}>
                {chartData.map((entry) => (
                  <Cell
                    key={entry.project_id}
                    fill={
                      selectedMetric === 'overall'
                        ? RAG_BAR_COLORS[entry.rag_status]
                        : '#C85A32'
                    }
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
