'use client';

import { useMemo, useState } from 'react';
import { formatCurrency } from '@/lib/finance/finance';
import { AlertCircle, CheckCircle2 } from 'lucide-react';

// Helper to convert polar coordinates to cartesian for SVG pie slices
function polarToCartesian(cx, cy, r, angleInDegrees) {
  const angleInRadians = ((angleInDegrees - 90) * Math.PI) / 180.0;
  return {
    x: cx + r * Math.cos(angleInRadians),
    y: cy + r * Math.sin(angleInRadians),
  };
}

// Create SVG path for a pie slice from startAngle to endAngle
function createPieSlicePath(cx, cy, r, startAngle, endAngle) {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1';
  return [
    'M',
    cx,
    cy,
    'L',
    start.x,
    start.y,
    'A',
    r,
    r,
    0,
    largeArcFlag,
    0,
    end.x,
    end.y,
    'Z',
  ].join(' ');
}

// Single Pie Chart sub-component rendered inside a Project Block
export function SinglePieChart({ title, badgeText, badgeClass, slices = [], helperText }) {
  const [hoveredIndex, setHoveredIndex] = useState(null);

  const total = useMemo(
    () => slices.reduce((acc, s) => acc + (Number(s.value) || 0), 0),
    [slices]
  );

  // Calculate slice angles and percentages
  const computedSlices = useMemo(() => {
    let currentAngle = 0;
    return slices.map((slice, idx) => {
      const val = Number(slice.value) || 0;
      const pct = total > 0 ? (val / total) * 100 : 0;
      const sweep = total > 0 ? (val / total) * 360 : 0;
      const startAngle = currentAngle;
      const endAngle = currentAngle + sweep;
      const midAngle = startAngle + sweep / 2;
      currentAngle = endAngle;

      // Label position inside slice
      const labelPos = polarToCartesian(90, 90, 48, midAngle);

      return {
        ...slice,
        index: idx,
        value: val,
        percentage: pct,
        formattedPct: `${pct.toFixed(1)}%`,
        startAngle,
        endAngle,
        sweep,
        midAngle,
        labelPos,
      };
    });
  }, [slices, total]);

  return (
    <div className="flex flex-col justify-between rounded-xl border border-[#A78D78]/20 dark:border-slate-800/80 bg-[#FAF8F5]/70 dark:bg-slate-800/20 p-4 transition-all duration-200">
      {/* Sub-chart header */}
      <div>
        <div className="flex items-center justify-between gap-1.5 mb-1">
          <h4 className="text-sm font-bold text-[#053229] dark:text-white flex items-center gap-1.5">
            {title}
          </h4>
          {badgeText && (
            <span className={`px-2 py-0.5 text-[10px] font-semibold rounded-full ${badgeClass}`}>
              {badgeText}
            </span>
          )}
        </div>
        {helperText && (
          <p className="text-[11px] text-[#355E58] dark:text-slate-500 font-medium mb-1">
            {helperText}
          </p>
        )}
      </div>

      {/* SVG Pie Chart */}
      <div className="py-2 flex items-center justify-center">
        <svg viewBox="0 0 180 180" className="w-40 h-40 sm:w-44 sm:h-44 overflow-visible drop-shadow-sm">
          {total === 0 ? (
            <circle
              cx="90"
              cy="90"
              r="76"
              className="fill-slate-100 dark:fill-slate-800 stroke-slate-200 dark:stroke-slate-700"
              strokeWidth="2"
            />
          ) : (
            computedSlices.map((s) => {
              if (s.sweep <= 0) return null;
              const isFullCircle = s.sweep >= 359.99;
              const isHovered = hoveredIndex === s.index;

              const offsetDist = isHovered && !isFullCircle ? 5 : 0;
              const offset = polarToCartesian(0, 0, offsetDist, s.midAngle);

              return (
                <g
                  key={s.label || s.key}
                  transform={`translate(${offset.x}, ${offset.y})`}
                  className="transition-transform duration-200 cursor-pointer"
                  onMouseEnter={() => setHoveredIndex(s.index)}
                  onMouseLeave={() => setHoveredIndex(null)}
                >
                  {isFullCircle ? (
                    <circle
                      cx="90"
                      cy="90"
                      r="76"
                      fill={s.color}
                      className="stroke-white dark:stroke-slate-900"
                      strokeWidth="2"
                    />
                  ) : (
                    <path
                      d={createPieSlicePath(90, 90, 76, s.startAngle, s.endAngle)}
                      fill={s.color}
                      className="stroke-white dark:stroke-slate-900"
                      strokeWidth="2"
                      strokeLinejoin="round"
                    />
                  )}

                  {s.percentage >= 6 && (
                    <text
                      x={isFullCircle ? 90 : s.labelPos.x}
                      y={isFullCircle ? 90 : s.labelPos.y}
                      textAnchor="middle"
                      dominantBaseline="central"
                      className="fill-white font-mono font-extrabold text-[11px] pointer-events-none select-none drop-shadow"
                    >
                      {s.formattedPct}
                    </text>
                  )}
                </g>
              );
            })
          )}
        </svg>
      </div>

      {/* Breakdown Below the Chart: Names and their Amount */}
      <div className="pt-3 border-t border-[#A78D78]/20 dark:border-slate-800 space-y-2 mt-2">
        <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[#A78D78] dark:text-slate-500">
          <span>Particular</span>
          <span>Amount</span>
        </div>

        <div className="space-y-1.5">
          {computedSlices.map((s) => (
            <div
              key={s.label || s.key}
              onMouseEnter={() => setHoveredIndex(s.index)}
              onMouseLeave={() => setHoveredIndex(null)}
              className={`p-2.5 rounded-xl border transition cursor-pointer ${
                hoveredIndex === s.index
                  ? 'border-[#053229]/40 dark:border-slate-600 bg-white dark:bg-slate-800 shadow-sm'
                  : 'border-[#A78D78]/20 dark:border-slate-800 bg-white/80 dark:bg-slate-900/60'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0 shadow-sm"
                    style={{ backgroundColor: s.color }}
                  ></span>
                  <span className="text-xs font-bold text-[#053229] dark:text-white truncate">
                    {s.label}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[11px] font-mono font-medium text-[#355E58] dark:text-slate-500">
                    {s.formattedPct}
                  </span>
                  <span className="text-xs font-extrabold font-mono" style={{ color: s.color }}>
                    {formatCurrency(s.value)}
                  </span>
                </div>
              </div>

              <div className="mt-1.5 w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{ width: `${s.percentage}%`, backgroundColor: s.color }}
                ></div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// Unified Project Card containing BOTH required Pie Charts:
// 1st: "Project" (Income vs Expense, where Expense = Material + Labour)
// 2nd: "Project Expense" (Expense Split: Material vs Labour)
export default function ProjectBlockCard({ project }) {
  const isCroda = project.name?.toLowerCase().includes('croda') || project.code?.includes('CRODA');

  // Expense strictly equals Total Material + Total Labour
  const materialAmount = Number(project.material) || 0;
  const labourAmount = Number(project.labour) || 0;
  const totalExpense = materialAmount + labourAmount;

  // Income from project data (pending separate Income Excel upload if 0)
  const incomeAmount = Number(project.income) || 0;
  const isIncomePending = incomeAmount === 0;

  // 1st Chart Slices: Income vs Expense
  const incomeExpenseSlices = useMemo(
    () => [
      {
        key: 'income',
        label: 'Income',
        value: incomeAmount,
        color: '#10b981', // Emerald-500
      },
      {
        key: 'expense',
        label: 'Expense',
        value: totalExpense,
        color: '#f43f5e', // Rose-500
      },
    ],
    [incomeAmount, totalExpense]
  );

  // 2nd Chart Slices: Material vs Labour Expense Split
  const expenseSplitSlices = useMemo(
    () => [
      {
        key: 'material',
        label: 'Material',
        value: materialAmount,
        color: '#053229', // Deep Forest Green
      },
      {
        key: 'labour',
        label: 'Labour',
        value: labourAmount,
        color: '#f59e0b', // Amber-500
      },
    ],
    [materialAmount, labourAmount]
  );

  return (
    <div className="rounded-2xl border border-[#A78D78]/25 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-sm flex flex-col justify-between space-y-5">
      {/* Project Block Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-[#A78D78]/20 dark:border-slate-800">
        <div className="flex items-center gap-2.5">
          <span className="px-2.5 py-0.5 text-[11px] font-bold font-mono uppercase tracking-wider rounded bg-[#053229] text-[#E1D4C2] border border-[#72B0AB]/30">
            {project.code || 'PRJ'}
          </span>
          <div>
            <h3 className="text-base sm:text-lg font-bold text-[#053229] dark:text-white tracking-tight flex items-center gap-2">
              <span>{project.name}</span>
              {isCroda && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/60">
                  <CheckCircle2 className="w-3 h-3" />
                  Expenses Verified
                </span>
              )}
            </h3>
            <p className="text-xs text-[#355E58] dark:text-slate-400 mt-0.5">
              {isIncomePending ? (
                <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-medium">
                  <AlertCircle className="w-3 h-3" />
                  Income Excel sheet not uploaded yet (Expense = Material + Labour)
                </span>
              ) : (
                'Income vs. Expense and Material vs. Labour breakdown'
              )}
            </p>
          </div>
        </div>

        {/* Quick KPI badges showing Total Income and Total Expense = Material + Labour */}
        <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
          {incomeAmount > 0 && (
            <div className="px-3 py-1.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/50 text-right">
              <div className="text-[10px] uppercase font-bold text-emerald-700 dark:text-emerald-400">
                Total Income
              </div>
              <div className="text-sm font-extrabold font-mono text-emerald-800 dark:text-emerald-300">
                {formatCurrency(incomeAmount)}
              </div>
            </div>
          )}
          <div className="px-3 py-1.5 rounded-xl bg-[#FAF8F5] dark:bg-slate-800/60 border border-[#A78D78]/25 dark:border-slate-700/60 text-right">
            <div className="text-[10px] uppercase font-bold text-[#A78D78] dark:text-slate-500">
              Total Expense (Mat + Lab)
            </div>
            <div className="text-sm font-extrabold font-mono text-[#053229] dark:text-white">
              {formatCurrency(totalExpense)}
            </div>
          </div>
        </div>
      </div>

      {/* Both Pie Charts Inside This Single Project Block:
          1st: Income vs Expense ("Project")
          2nd: Expense Split ("Project Expense" -> Material, Labour) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* 1st Chart: Income vs Expense */}
        <SinglePieChart
          title="Project"
          badgeText="Income vs Expense"
          badgeClass="bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300"
          slices={incomeExpenseSlices}
          helperText={isIncomePending ? 'Income sheet pending upload' : undefined}
        />

        {/* 2nd Chart: Expense Split (Material vs Labour) */}
        <SinglePieChart
          title="Project Expense"
          badgeText="Expense Split"
          badgeClass="bg-[#053229]/10 text-[#053229] dark:bg-teal-950/80 dark:text-[#72B0AB]"
          slices={expenseSplitSlices}
          helperText="Material vs Labour"
        />
      </div>
    </div>
  );
}
