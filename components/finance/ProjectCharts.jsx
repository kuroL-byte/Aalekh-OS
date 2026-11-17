'use client';

import { useMemo, useState, useEffect } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { formatCurrency } from '@/lib/finance/finance';
import { AlertCircle, CheckCircle2, BarChart3, TrendingUp } from 'lucide-react';

// ============================================================================
// TRANSLUCENT GLASS TOOLTIP FOR RECHARTS (V32 / Skeuomorphic Style)
// ============================================================================
function GlassChartTooltip({ active, payload, label }) {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div className="glass-panel rounded-2xl px-3.5 py-2.5 shadow-2xl border border-white/30 dark:border-white/15 text-xs space-y-1.5 min-w-[170px]">
      {label && (
        <div className="font-bold text-[#053229] dark:text-white border-b border-[#053229]/10 dark:border-white/10 pb-1 truncate max-w-[220px]">
          {label}
        </div>
      )}
      <div className="space-y-1">
        {payload.map((entry, idx) => (
          <div key={entry.dataKey || idx} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold text-[#355E58] dark:text-[#BCDDDC]">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: entry.color || '#10b981' }}
              />
              {entry.name}
            </span>
            <span className="font-mono font-bold text-[#053229] dark:text-white">
              {formatCurrency(Number(entry.value) || 0)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ============================================================================
// RECHARTS VERTICAL BAR CHART (Rounded Tops [8,8,2,2] + Emerald/Amber Gradients)
// ============================================================================
export function ProjectFinancialBarChart({ projects = [] }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  const chartData = useMemo(() => {
    return (projects || []).slice(0, 8).map((p) => {
      const mat = Number(p.material) || 0;
      const lab = Number(p.labour) || 0;
      const inc = Number(p.income) || 0;
      const shortName =
        (p.name || p.code || 'Project').length > 14
          ? `${(p.name || p.code || 'Project').slice(0, 12)}…`
          : p.name || p.code || 'Project';
      return {
        name: shortName,
        fullName: p.name || p.code || 'Project',
        Income: inc,
        Expense: mat + lab,
      };
    });
  }, [projects]);

  if (chartData.length === 0) return null;

  return (
    <div className="glass-card rounded-2xl p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#053229]/10 dark:border-white/10">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#053229] to-[#10b981] text-white flex items-center justify-center skeuo-btn">
            <BarChart3 className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-[#053229] dark:text-white">
              Commission Inflow vs. Burn Comparison
            </h3>
            <p className="text-[11px] text-[#355E58] dark:text-[#BCDDDC]/70 font-mono">
              Emerald Income vs. Warm Amber Material &amp; Labour Spend
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 text-[11px] font-mono">
          <span className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-bold">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#10b981]" />
            Income
          </span>
          <span className="flex items-center gap-1.5 text-amber-700 dark:text-amber-400 font-bold">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#f59e0b]" />
            Expense
          </span>
        </div>
      </div>

      <div className="w-full h-64">
        {mounted && (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 10, right: 12, left: 4, bottom: 0 }} barGap={6}>
              <defs>
                <linearGradient id="emeraldBarGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10b981" stopOpacity={0.98} />
                  <stop offset="100%" stopColor="#059669" stopOpacity={0.35} />
                </linearGradient>
                <linearGradient id="amberBarGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#f59e0b" stopOpacity={0.95} />
                  <stop offset="100%" stopColor="#d97706" stopOpacity={0.35} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(114, 176, 171, 0.16)" vertical={false} />
              <XAxis
                dataKey="name"
                tick={{ fontSize: 11, fill: '#72B0AB' }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tickFormatter={(v) => (v >= 100000 ? `₹${(v / 100000).toFixed(0)}L` : `₹${v}`)}
                tick={{ fontSize: 10, fill: '#72B0AB' }}
                axisLine={false}
                tickLine={false}
                width={56}
              />
              <Tooltip
                cursor={{ fill: 'rgba(16, 185, 129, 0.08)' }}
                content={<GlassChartTooltip />}
              />
              <Bar
                dataKey="Income"
                name="Income"
                fill="url(#emeraldBarGrad)"
                radius={[8, 8, 2, 2]}
                maxBarSize={32}
              />
              <Bar
                dataKey="Expense"
                name="Expense"
                fill="url(#amberBarGrad)"
                radius={[8, 8, 2, 2]}
                maxBarSize={32}
              />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// RECHARTS AREA SPLINE CHART (Portfolio Inflow vs Outflow Spline)
// ============================================================================
export function PortfolioCashflowAreaChart({ projectsList = [] }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  const splineData = useMemo(() => {
    return (projectsList || []).slice(0, 7).map((p, idx) => {
      const inc = Number(p.income) || 0;
      const exp = (Number(p.material) || 0) + (Number(p.labour) || 0) || Number(p.expense) || 0;
      return {
        label: p.code || `P-${idx + 1}`,
        Income: inc,
        Burn: exp,
      };
    });
  }, [projectsList]);

  if (splineData.length === 0) return null;

  return (
    <div className="glass-card rounded-2xl p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#053229]/10 dark:border-white/10">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#053229] to-[#0d9488] text-white flex items-center justify-center skeuo-btn">
            <TrendingUp className="w-4 h-4 text-emerald-300" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-[#053229] dark:text-white">
              Portfolio Cashflow &amp; Burn Telemetry
            </h3>
            <p className="text-[11px] text-[#355E58] dark:text-[#BCDDDC]/70 font-mono">
              Multi-project spline trend across active commissions
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 text-[11px] font-mono">
          <span className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-bold">
            <span className="w-2.5 h-2.5 rounded-full bg-[#10b981]" />
            Income
          </span>
          <span className="flex items-center gap-1.5 text-amber-700 dark:text-amber-400 font-bold">
            <span className="w-2.5 h-2.5 rounded-full bg-[#f59e0b]" />
            Burn
          </span>
        </div>
      </div>

      <div className="w-full h-56">
        {mounted && (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={splineData} margin={{ top: 10, right: 12, left: 4, bottom: 0 }}>
              <defs>
                <linearGradient id="areaEmeraldGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.5} />
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                </linearGradient>
                <linearGradient id="areaAmberGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.45} />
                  <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(114, 176, 171, 0.16)" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: '#72B0AB' }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tickFormatter={(v) => (v >= 100000 ? `₹${(v / 100000).toFixed(0)}L` : `₹${v}`)}
                tick={{ fontSize: 10, fill: '#72B0AB' }}
                axisLine={false}
                tickLine={false}
                width={56}
              />
              <Tooltip content={<GlassChartTooltip />} />
              <Area
                type="monotone"
                dataKey="Income"
                name="Income"
                stroke="#10b981"
                strokeWidth={2.5}
                fillOpacity={1}
                fill="url(#areaEmeraldGrad)"
              />
              <Area
                type="monotone"
                dataKey="Burn"
                name="Burn"
                stroke="#f59e0b"
                strokeWidth={2.5}
                fillOpacity={1}
                fill="url(#areaAmberGrad)"
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}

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
    <div className="flex flex-col justify-between rounded-2xl skeuo-well p-4 transition-all duration-200">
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
          <p className="text-[11px] text-[#355E58] dark:text-[#BCDDDC]/70 font-medium mb-1">
            {helperText}
          </p>
        )}
      </div>

      {/* SVG Pie Chart */}
      <div className="py-2 flex items-center justify-center">
        <svg viewBox="0 0 180 180" className="w-40 h-40 sm:w-44 sm:h-44 overflow-visible drop-shadow-md">
          {total === 0 ? (
            <circle
              cx="90"
              cy="90"
              r="76"
              className="fill-slate-100/70 dark:fill-white/5 stroke-slate-200 dark:stroke-white/10"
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
                      className="stroke-white/80 dark:stroke-[#031410]"
                      strokeWidth="2"
                    />
                  ) : (
                    <path
                      d={createPieSlicePath(90, 90, 76, s.startAngle, s.endAngle)}
                      fill={s.color}
                      className="stroke-white/80 dark:stroke-[#031410]"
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

      {/* Breakdown Below the Chart */}
      <div className="pt-3 border-t border-[#053229]/10 dark:border-white/10 space-y-2 mt-2">
        <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[#355E58] dark:text-[#BCDDDC]/60">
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
                  ? 'border-[#10b981]/50 bg-white/90 dark:bg-white/15 shadow-sm'
                  : 'border-white/60 dark:border-white/10 bg-white/60 dark:bg-white/5'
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
                  <span className="text-[11px] font-mono font-medium text-[#355E58] dark:text-[#BCDDDC]/70">
                    {s.formattedPct}
                  </span>
                  <span className="text-xs font-extrabold font-mono" style={{ color: s.color }}>
                    {formatCurrency(s.value)}
                  </span>
                </div>
              </div>

              <div className="mt-1.5 w-full h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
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

// Unified Project Card containing BOTH required Pie Charts
export default function ProjectBlockCard({ project }) {
  const isCroda = project.name?.toLowerCase().includes('croda') || project.code?.includes('CRODA');

  const materialAmount = Number(project.material) || 0;
  const labourAmount = Number(project.labour) || 0;
  const totalExpense = materialAmount + labourAmount;

  const incomeAmount = Number(project.income) || 0;
  const isIncomePending = incomeAmount === 0;

  const incomeExpenseSlices = useMemo(
    () => [
      {
        key: 'income',
        label: 'Income',
        value: incomeAmount,
        color: '#10b981',
      },
      {
        key: 'expense',
        label: 'Expense',
        value: totalExpense,
        color: '#f59e0b',
      },
    ],
    [incomeAmount, totalExpense]
  );

  const expenseSplitSlices = useMemo(
    () => [
      {
        key: 'material',
        label: 'Material',
        value: materialAmount,
        color: '#10b981',
      },
      {
        key: 'labour',
        label: 'Labour',
        value: labourAmount,
        color: '#f59e0b',
      },
    ],
    [materialAmount, labourAmount]
  );

  return (
    <div className="glass-card rounded-2xl p-5 sm:p-6 flex flex-col justify-between space-y-5">
      {/* Project Block Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-[#053229]/10 dark:border-white/10">
        <div className="flex items-center gap-2.5">
          <span className="px-2.5 py-0.5 text-[11px] font-bold font-mono uppercase tracking-wider rounded bg-[#053229] text-[#E1D4C2] border border-[#10b981]/30">
            {project.code || 'PRJ'}
          </span>
          <div>
            <h3 className="text-base sm:text-lg font-bold text-[#053229] dark:text-white tracking-tight flex items-center gap-2">
              <span>{project.name}</span>
              {isCroda && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                  <CheckCircle2 className="w-3 h-3" />
                  Expenses Verified
                </span>
              )}
            </h3>
            <p className="text-xs text-[#355E58] dark:text-[#BCDDDC]/75 mt-0.5">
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

        <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
          {incomeAmount > 0 && (
            <div className="px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-right">
              <div className="text-[10px] uppercase font-bold text-emerald-700 dark:text-emerald-300">
                Total Income
              </div>
              <div className="text-sm font-extrabold font-mono text-emerald-800 dark:text-emerald-200">
                {formatCurrency(incomeAmount)}
              </div>
            </div>
          )}
          <div className="px-3 py-1.5 rounded-xl skeuo-well text-right">
            <div className="text-[10px] uppercase font-bold text-[#355E58] dark:text-[#BCDDDC]/70">
              Total Expense (Mat + Lab)
            </div>
            <div className="text-sm font-extrabold font-mono text-[#053229] dark:text-white">
              {formatCurrency(totalExpense)}
            </div>
          </div>
        </div>
      </div>

      {/* Both Pie Charts */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <SinglePieChart
          title="Project"
          badgeText="Income vs Expense"
          badgeClass="bg-emerald-500/15 text-emerald-800 dark:text-emerald-300"
          slices={incomeExpenseSlices}
          helperText={isIncomePending ? 'Income sheet pending upload' : undefined}
        />

        <SinglePieChart
          title="Project Expense"
          badgeText="Expense Split"
          badgeClass="bg-amber-500/15 text-amber-800 dark:text-amber-300"
          slices={expenseSplitSlices}
          helperText="Material vs Labour"
        />
      </div>
    </div>
  );
}
