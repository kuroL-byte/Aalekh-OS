'use client';

import { useMemo, useState, useSyncExternalStore } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { formatCurrency } from '@/lib/finance/finance';
import { AlertCircle, CheckCircle2, BarChart3, TrendingUp, Flame } from 'lucide-react';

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

const emptySubscribe = () => () => {};
function useHydrated() {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

// ============================================================================
// RECHARTS COMPOSED BAR + TREND LINE CHART (Cyan-Emerald Gradients)
// ============================================================================
export function ProjectFinancialBarChart({ projects = [] }) {
  const mounted = useHydrated();

  const chartData = useMemo(() => {
    const ranked = [...(projects || [])].sort((a, b) => {
      const aActivity = (Number(a.income) || 0) + (Number(a.expense) || 0);
      const bActivity = (Number(b.income) || 0) + (Number(b.expense) || 0);
      if (bActivity !== aActivity) return bActivity - aActivity;
      return (Number(b.total_sanctioned_budget) || 0) - (Number(a.total_sanctioned_budget) || 0);
    });
    return ranked.slice(0, 8).map((p) => {
      const mat = Number(p.material) || 0;
      const lab = Number(p.labour) || 0;
      const other = Number(p.otherExpense) || 0;
      const inc = Number(p.income) || 0;
      const exp = mat + lab + other || Number(p.expense) || 0;
      const shortName =
        (p.name || p.code || 'Project').length > 14
          ? `${(p.name || p.code || 'Project').slice(0, 12)}…`
          : p.name || p.code || 'Project';
      return {
        name: shortName,
        fullName: p.name || p.code || 'Project',
        Income: inc,
        Expense: exp,
        NetMargin: Math.max(0, inc - exp),
      };
    });
  }, [projects]);

  if (chartData.length === 0) return null;

  return (
    <div className="glass-card rounded-2xl p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-300/60 dark:border-slate-400/15">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#2563eb] via-[#38bdf8] to-[#10b981] text-white flex items-center justify-center skeuo-btn shadow-[0_0_14px_rgba(56,189,248,0.28)]">
            <BarChart3 className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Project Inflow, Burn &amp; Net Margin Trend
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
              Cyan-Emerald Income vs. Spend Bars with Net Margin Trend Overlay
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 text-[11px] font-mono">
          <span className="flex items-center gap-1.5 text-sky-700 dark:text-[#38bdf8] font-bold">
            <span className="w-2.5 h-2.5 rounded-sm bg-gradient-to-b from-[#38bdf8] to-[#10b981]" />
            Income
          </span>
          <span className="flex items-center gap-1.5 text-amber-700 dark:text-amber-400 font-bold">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#f59e0b]" />
            Expense
          </span>
          <span className="flex items-center gap-1.5 text-emerald-700 dark:text-[#10b981] font-bold">
            <span className="w-3 h-0.5 bg-[#38bdf8]" />
            Net Margin
          </span>
        </div>
      </div>

      <div className="w-full h-64">
        {mounted && (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData} margin={{ top: 10, right: 12, left: 4, bottom: 0 }} barGap={6}>
              <defs>
                <linearGradient id="cyanEmeraldBarGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#38bdf8" stopOpacity={0.95} />
                  <stop offset="100%" stopColor="#10b981" stopOpacity={0.38} />
                </linearGradient>
                <linearGradient id="amberBarGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#f59e0b" stopOpacity={0.92} />
                  <stop offset="100%" stopColor="#d97706" stopOpacity={0.32} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.1)" vertical={false} />
              <XAxis
                dataKey="name"
                tick={{ fontSize: 11, fill: '#94a3b8' }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tickFormatter={(v) => (v >= 100000 ? `₹${(v / 100000).toFixed(0)}L` : `₹${v}`)}
                tick={{ fontSize: 10, fill: '#94a3b8' }}
                axisLine={false}
                tickLine={false}
                width={56}
              />
              <Tooltip
                cursor={{ fill: 'rgba(56, 189, 248, 0.08)' }}
                content={<GlassChartTooltip />}
              />
              <Bar
                dataKey="Income"
                name="Income"
                fill="url(#cyanEmeraldBarGrad)"
                radius={[8, 8, 2, 2]}
                maxBarSize={30}
              />
              <Bar
                dataKey="Expense"
                name="Expense"
                fill="url(#amberBarGrad)"
                radius={[8, 8, 2, 2]}
                maxBarSize={30}
              />
              <Line
                type="monotone"
                dataKey="NetMargin"
                name="Net Margin"
                stroke="#38bdf8"
                strokeWidth={2.5}
                dot={{ r: 3.5, fill: '#38bdf8', strokeWidth: 2, stroke: '#040711' }}
                activeDot={{ r: 5, fill: '#10b981' }}
              />
            </ComposedChart>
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
  const mounted = useHydrated();

  const splineData = useMemo(() => {
    const ranked = [...(projectsList || [])].sort((a, b) => {
      const aActivity = (Number(a.income) || 0) + (Number(a.expense) || 0);
      const bActivity = (Number(b.income) || 0) + (Number(b.expense) || 0);
      if (bActivity !== aActivity) return bActivity - aActivity;
      return (Number(b.total_sanctioned_budget) || 0) - (Number(a.total_sanctioned_budget) || 0);
    });
    return ranked.slice(0, 7).map((p, idx) => {
      const inc = Number(p.income) || 0;
      const exp =
        (Number(p.material) || 0) + (Number(p.labour) || 0) + (Number(p.otherExpense) || 0) ||
        Number(p.expense) ||
        0;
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-300/60 dark:border-slate-400/15">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#2563eb] via-[#38bdf8] to-[#10b981] text-white flex items-center justify-center skeuo-btn shadow-[0_0_14px_rgba(56,189,248,0.28)]">
            <TrendingUp className="w-4 h-4 text-white" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Portfolio Cashflow &amp; Burn Telemetry
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
              Multi-project spline trend across active projects
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 text-[11px] font-mono">
          <span className="flex items-center gap-1.5 text-sky-700 dark:text-[#38bdf8] font-bold">
            <span className="w-2.5 h-2.5 rounded-full bg-[#38bdf8]" />
            Income
          </span>
          <span className="flex items-center gap-1.5 text-emerald-700 dark:text-[#10b981] font-bold">
            <span className="w-2.5 h-2.5 rounded-full bg-[#10b981]" />
            Burn
          </span>
        </div>
      </div>

      <div className="w-full h-56">
        {mounted && (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={splineData} margin={{ top: 10, right: 12, left: 4, bottom: 0 }}>
              <defs>
                <linearGradient id="areaCyanGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.5} />
                  <stop offset="95%" stopColor="#38bdf8" stopOpacity={0.02} />
                </linearGradient>
                <linearGradient id="areaEmeraldGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.45} />
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.1)" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: '#94a3b8' }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tickFormatter={(v) => (v >= 100000 ? `₹${(v / 100000).toFixed(0)}L` : `₹${v}`)}
                tick={{ fontSize: 10, fill: '#94a3b8' }}
                axisLine={false}
                tickLine={false}
                width={56}
              />
              <Tooltip content={<GlassChartTooltip />} />
              <Area
                type="monotone"
                dataKey="Income"
                name="Income"
                stroke="#38bdf8"
                strokeWidth={2.5}
                fillOpacity={1}
                fill="url(#areaCyanGrad)"
              />
              <Area
                type="monotone"
                dataKey="Burn"
                name="Burn"
                stroke="#10b981"
                strokeWidth={2.5}
                fillOpacity={1}
                fill="url(#areaEmeraldGrad)"
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// BUDGET ALLOCATION BURN COHORT MATRIX (Translucent Cobalt-Cyan Heatmap Grid)
// ============================================================================
export function BudgetCohortMatrix({
  projectsList = [],
  budgetIncomes = [],
  budgetExpenses = [],
  projectFilter = 'ALL',
}) {
  const rows = useMemo(() => {
    const filteredList = (projectsList || []).filter(
      (p) => projectFilter === 'ALL' || p.name === projectFilter
    );

    const prioritized = [...filteredList].sort((a, b) => {
      const aActivity =
        (Number(a.expense) || 0) +
        (Number(a.income) || 0) +
        (Number(a.total_sanctioned_budget) || 0);
      const bActivity =
        (Number(b.expense) || 0) +
        (Number(b.income) || 0) +
        (Number(b.total_sanctioned_budget) || 0);
      return bActivity - aActivity;
    });

    const projectRows = prioritized.slice(0, 6).map((p) => {
      const inc = Number(p.income) || 0;
      const sanctioned = Number(p.total_sanctioned_budget ?? p.ticket_size ?? 0);
      const mat = Number(p.material) || 0;
      const lab = Number(p.labour) || 0;
      const other = Number(p.otherExpense) || 0;
      const exp = mat + lab + other || Number(p.expense) || 0;
      const base = Math.max(inc, sanctioned, exp, 1);

      const matPct = Math.min(100, Math.round((mat / base) * 100));
      const labPct = Math.min(100, Math.round((lab / base) * 100));
      const otherPct = Math.min(100, Math.round((other / base) * 100));
      const burnPct = Math.min(100, Math.round((exp / base) * 100));
      const reserveRef = inc > 0 ? inc : sanctioned;
      const reservePct =
        reserveRef > 0
          ? Math.max(0, Math.min(100, Math.round(((reserveRef - exp) / reserveRef) * 100)))
          : 0;

      return {
        id: p.id || p.code || p.name,
        label: p.name || p.code || 'Project',
        cells: [
          { key: 'Material', pct: matPct },
          { key: 'Labour', pct: labPct },
          { key: 'Overhead', pct: otherPct },
          { key: 'Total Burn', pct: burnPct },
          { key: 'Margin', pct: reservePct },
        ],
      };
    });

    if (projectRows.length > 0) return projectRows;

    const totalInc = (budgetIncomes || []).reduce((s, r) => s + (Number(r.amount) || 0), 0);
    const totalExp = (budgetExpenses || []).reduce(
      (s, g) => s + (g.items || []).reduce((gs, i) => gs + (Number(i.amount) || 0), 0),
      0
    );
    const denom = Math.max(totalInc, totalExp, 1);
    const burnRatio = Math.min(100, Math.round((totalExp / denom) * 100));
    const marginRatio = Math.max(0, 100 - burnRatio);

    return [
      {
        id: 'studio-budget',
        label: 'Studio Master Budget',
        cells: [
          { key: 'Inflow Share', pct: Math.min(100, Math.round((totalInc / denom) * 100)) },
          { key: 'Outflow Share', pct: burnRatio },
          { key: 'Net Burn', pct: burnRatio },
          { key: 'Retained', pct: marginRatio },
        ],
      },
    ];
  }, [projectsList, budgetIncomes, budgetExpenses, projectFilter]);

  if (rows.length === 0) return null;

  return (
    <div className="glass-card-static rounded-2xl p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-300/60 dark:border-slate-400/15">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[#38bdf8]/15 border border-[#38bdf8]/35 text-[#0284c7] dark:text-[#38bdf8] flex items-center justify-center">
            <Flame className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Budget Allocation Burn Cohort Matrix
            </h3>
            <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              Cell opacity scales dynamically with live utilization &amp; retained margin intensity
            </p>
          </div>
        </div>
        <span className="text-[10px] font-mono uppercase tracking-wider px-2.5 py-1 rounded-full skeuo-well text-slate-600 dark:text-[#38bdf8]">
          {rows.length} Active Cohorts
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-separate border-spacing-1.5 text-xs">
          <thead>
            <tr className="text-[10px] font-mono uppercase text-slate-500 dark:text-slate-400">
              <th className="py-1.5 px-2.5">Project / Cohort</th>
              {rows[0].cells.map((c) => (
                <th key={c.key} className="py-1.5 px-2.5 text-center">
                  {c.key}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="py-2 px-3 rounded-xl skeuo-well font-bold text-slate-800 dark:text-slate-100 truncate max-w-[200px]">
                  {r.label}
                </td>
                {r.cells.map((cell) => {
                  const alpha = Number((0.12 + (cell.pct / 100) * 0.58).toFixed(2));
                  return (
                    <td
                      key={cell.key}
                      className="cohort-cell py-2 px-3 rounded-xl text-center font-mono font-black text-slate-900 dark:text-white border border-[#38bdf8]/20"
                      style={{ '--cohort-alpha': alpha }}
                    >
                      {cell.pct}%
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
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

  // Calculate slice angles and percentages purely without mutating closure state
  const computedSlices = useMemo(() => {
    return slices.reduce(
      (acc, slice, idx) => {
        const val = Number(slice.value) || 0;
        const pct = total > 0 ? (val / total) * 100 : 0;
        const sweep = total > 0 ? (val / total) * 360 : 0;
        const startAngle = acc.nextAngle;
        const endAngle = startAngle + sweep;
        const midAngle = startAngle + sweep / 2;
        const labelPos = polarToCartesian(90, 90, 48, midAngle);

        acc.items.push({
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
        });
        acc.nextAngle = endAngle;
        return acc;
      },
      { nextAngle: 0, items: [] }
    ).items;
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
  const materialAmount = Number(project.material) || 0;
  const labourAmount = Number(project.labour) || 0;
  const otherAmount = Number(project.otherExpense) || 0;
  const totalExpense = materialAmount + labourAmount + otherAmount;

  const incomeAmount = Number(project.income) || 0;
  const isIncomePending = incomeAmount === 0;
  const isLedgerVerified = incomeAmount > 0 && totalExpense > 0;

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

  const expenseSplitSlices = useMemo(() => {
    const slices = [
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
    ];
    if (otherAmount > 0) {
      slices.push({
        key: 'overhead',
        label: 'Overhead',
        value: otherAmount,
        color: '#38bdf8',
      });
    }
    return slices;
  }, [materialAmount, labourAmount, otherAmount]);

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
              {isLedgerVerified && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                  <CheckCircle2 className="w-3 h-3" />
                  Active Ledger
                </span>
              )}
            </h3>
            <p className="text-xs text-[#355E58] dark:text-[#BCDDDC]/75 mt-0.5">
              {isIncomePending ? (
                <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-medium">
                  <AlertCircle className="w-3 h-3" />
                  No client income recorded yet
                </span>
              ) : (
                'Income vs. Expense and Material / Labour / Overhead breakdown'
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
              Total Expense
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
          helperText={isIncomePending ? 'Income sheet or entry pending' : undefined}
        />

        <SinglePieChart
          title="Project Expense"
          badgeText="Expense Split"
          badgeClass="bg-amber-500/15 text-amber-800 dark:text-amber-300"
          slices={expenseSplitSlices}
          helperText={otherAmount > 0 ? 'Material / Labour / Overhead' : 'Material vs Labour'}
        />
      </div>
    </div>
  );
}
