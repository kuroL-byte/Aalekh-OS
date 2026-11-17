'use client';

import { Sparkles, Layers, Landmark, ArrowUpRight, Briefcase, PieChart, FileText } from 'lucide-react';
import { formatCurrency } from '@/lib/finance/finance';

/**
 * @param {{ bankSummary: any, budgetSummary: any, projectsList?: any[], recentActivity?: any[], openTab: (id: string) => void }} props
 */
export default function HomeView({
  bankSummary,
  budgetSummary,
  projectsList = /** @type {any[]} */ ([]),
  recentActivity = /** @type {any[]} */ ([]),
  openTab,
}) {
  const totalProjectIncome = projectsList.reduce((sum, p) => sum + (Number(p.income) || 0), 0);
  const totalProjectExpense = projectsList.reduce((sum, p) => sum + (Number(p.expense) || 0), 0);

  return (
    <div className="space-y-8 block">
      {/* Welcome Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#053229] via-[#09473a] to-[#053229] p-6 sm:p-8 text-[#E1D4C2] shadow-xl shadow-[#053229]/15 border border-[#A78D78]/30">
        <div className="relative z-10 max-w-2xl">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#72B0AB]/20 text-[#BCDDDC] border border-[#72B0AB]/40 text-xs font-mono font-bold mb-4 backdrop-blur-sm">
            <Sparkles className="w-3.5 h-3.5 text-[#72B0AB]" />
            Archemist Studio OS v2 &bull; Finance Command Workspace
          </div>
          <h2 className="text-2xl sm:text-3xl font-black tracking-tight mb-2 text-white">
            Welcome to Financial Operations
          </h2>
          <p className="text-[#BCDDDC] text-sm sm:text-base font-normal leading-relaxed">
            Select a module below to open its dedicated workspace tab. Each section operates as
            its own view for bank balance audits, project burn rates, budget adjustments, and client quotation building.
          </p>
        </div>
        {/* Decorative Glow */}
        <div className="absolute -right-12 -top-12 w-64 h-64 bg-[#72B0AB]/20 rounded-full blur-3xl pointer-events-none"></div>
      </div>

      {/* THE 4 CORE SECTION CARDS */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-base font-bold text-[#053229] dark:text-white">
              Core Modules &amp; Hub
            </h3>
            <p className="text-xs text-[#355E58] dark:text-slate-400">
              Click any card to open its dedicated full-page workspace tab
            </p>
          </div>
          <span className="text-xs font-mono font-bold text-[#053229] dark:text-[#72B0AB] flex items-center gap-1">
            <Layers className="w-3.5 h-3.5 text-[#72B0AB]" /> 4 Sub-systems
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {/* SECTION 1: Current Bank Balance */}
          <div className="group relative rounded-2xl p-5 border border-[#A78D78]/25 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-[#053229] dark:hover:border-[#72B0AB] shadow-sm hover:shadow-md transition duration-200 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-3">
                <div className="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 flex items-center justify-center border border-emerald-200 dark:border-emerald-800/40">
                  <Landmark className="w-5 h-5" />
                </div>
                <span className="inline-flex items-center text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">
                  Active Feed
                </span>
              </div>
              <h4 className="font-bold text-[#053229] dark:text-white text-base">
                Current Bank Balance
              </h4>
              <p className="text-xs text-[#355E58] dark:text-slate-400 mt-1">
                Real-time bank accounts, liquidity positions, cash reserves, and multi-bank ledgers.
              </p>

              {/* Quick teaser metric */}
              <div className="mt-4 pt-4 border-t border-[#A78D78]/20 dark:border-slate-800">
                <div className="text-[11px] text-[#A78D78] dark:text-slate-500 uppercase tracking-wider font-semibold">
                  Total Reserves (CBB)
                </div>
                <div className="text-xl font-bold font-mono text-[#053229] dark:text-white mt-0.5">
                  {formatCurrency(bankSummary.sumCbb)}
                </div>
              </div>
            </div>

            <button
              onClick={() => openTab('bank-balance', 'Current Bank Balance', 'landmark')}
              className="mt-5 w-full py-2.5 px-4 rounded-xl text-xs font-semibold text-[#E1D4C2] bg-[#053229] hover:bg-[#355E58] flex items-center justify-center gap-2 transition shadow-sm cursor-pointer"
            >
              <span>Open Bank Balance Tab</span>
              <ArrowUpRight className="w-4 h-4 text-[#72B0AB]" />
            </button>
          </div>

          {/* SECTION 2: Projects */}
          <div className="group relative rounded-2xl p-5 border border-[#A78D78]/25 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-[#053229] dark:hover:border-[#72B0AB] shadow-sm hover:shadow-md transition duration-200 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-3">
                <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center border border-blue-100 dark:border-blue-800/40">
                  <Briefcase className="w-5 h-5" />
                </div>
                <span className="inline-flex items-center text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300">
                  {projectsList.length} Workbooks
                </span>
              </div>
              <h4 className="font-bold text-[#053229] dark:text-white text-base">Projects Ledger</h4>
              <p className="text-xs text-[#355E58] dark:text-slate-400 mt-1">
                Croda, Keni &amp; Shelly expenditure, Material vs. Labour splits, and live Excel ingestion.
              </p>

              {/* Quick teaser metric */}
              <div className="mt-4 pt-4 border-t border-[#A78D78]/20 dark:border-slate-800 space-y-2">
                <div>
                  <div className="text-[10px] text-[#A78D78] uppercase tracking-wider font-semibold">
                    Combined Income / Expense
                  </div>
                  <div className="text-sm font-bold font-mono text-emerald-700 dark:text-emerald-400 mt-0.5">
                    {formatCurrency(totalProjectIncome)}
                  </div>
                  <div className="text-xs font-bold font-mono text-rose-600 dark:text-rose-400">
                    -{formatCurrency(totalProjectExpense)}
                  </div>
                </div>
              </div>
            </div>

            <button
              onClick={() => openTab('projects', 'Projects', 'briefcase')}
              className="mt-5 w-full py-2.5 px-4 rounded-xl text-xs font-semibold text-[#E1D4C2] bg-[#053229] hover:bg-[#355E58] flex items-center justify-center gap-2 transition shadow-sm cursor-pointer"
            >
              <span>Open Projects Tab</span>
              <ArrowUpRight className="w-4 h-4 text-[#72B0AB]" />
            </button>
          </div>

          {/* SECTION 3: Budget */}
          <div className="group relative rounded-2xl p-5 border border-[#A78D78]/25 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-[#053229] dark:hover:border-[#72B0AB] shadow-sm hover:shadow-md transition duration-200 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-3">
                <div className="w-11 h-11 rounded-xl bg-[#053229]/10 dark:bg-teal-950/60 text-[#053229] dark:text-[#72B0AB] flex items-center justify-center border border-[#053229]/20 dark:border-teal-800/50">
                  <PieChart className="w-5 h-5" />
                </div>
                <span className="inline-flex items-center text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full bg-[#053229]/10 text-[#053229] dark:bg-teal-900/30 dark:text-[#72B0AB]">
                  Active Module
                </span>
              </div>
              <h4 className="font-bold text-[#053229] dark:text-white text-base">
                Budget Tracker
              </h4>
              <p className="text-xs text-[#355E58] dark:text-slate-400 mt-1">
                Track Upcoming Incomes and Upcoming Expenses by priority level and projected amounts.
              </p>

              {/* Quick teaser metric */}
              <div className="mt-4 pt-4 border-t border-[#A78D78]/20 dark:border-slate-800 space-y-2.5">
                <div>
                  <div className="text-[10px] text-[#A78D78] dark:text-slate-500 uppercase tracking-wider font-semibold">
                    Upcoming Incomes Total
                  </div>
                  <div className="text-base font-bold font-mono text-blue-600 dark:text-blue-400 mt-0.5">
                    {formatCurrency(budgetSummary?.totalIncomes ?? 0)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[#A78D78] dark:text-slate-500 uppercase tracking-wider font-semibold">
                    Upcoming Expenses Total
                  </div>
                  <div className="text-base font-bold font-mono text-rose-600 dark:text-rose-400 mt-0.5">
                    {formatCurrency(budgetSummary?.totalExpenses ?? 0)}
                  </div>
                </div>
              </div>
            </div>

            <button
              onClick={() => openTab('budget', 'Budget', 'pie-chart')}
              className="mt-5 w-full py-2.5 px-4 rounded-xl text-xs font-semibold text-[#E1D4C2] bg-[#053229] hover:bg-[#355E58] flex items-center justify-center gap-2 transition shadow-sm cursor-pointer"
            >
              <span>Open Budget Tab</span>
              <ArrowUpRight className="w-4 h-4 text-[#72B0AB]" />
            </button>
          </div>

          {/* SECTION 4: Quotation */}
          <div className="group relative rounded-2xl p-5 border border-[#A78D78]/25 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-[#053229] dark:hover:border-[#72B0AB] shadow-sm hover:shadow-md transition duration-200 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-3">
                <div className="w-11 h-11 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 flex items-center justify-center border border-amber-100 dark:border-amber-800/40">
                  <FileText className="w-5 h-5" />
                </div>
                <span className="inline-flex items-center text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300">
                  Builder Ready
                </span>
              </div>
              <h4 className="font-bold text-[#053229] dark:text-white text-base">
                Quotation &amp; Custom Module
              </h4>
              <p className="text-xs text-[#355E58] dark:text-slate-400 mt-1">
                Create, edit, and print outbound client quotations with execution and service cost breakdowns.
              </p>

              {/* Quick teaser metric */}
              <div className="mt-4 pt-4 border-t border-[#A78D78]/20 dark:border-slate-800">
                <div className="text-[11px] text-[#A78D78] dark:text-slate-500 uppercase tracking-wider font-semibold">
                  Document Builder
                </div>
                <div className="text-sm font-bold font-mono text-[#053229] dark:text-white mt-0.5">
                  A4 Print &amp; PDF Ready
                </div>
              </div>
            </div>

            <button
              onClick={() => openTab('custom-module', 'Quotation', 'sliders')}
              className="mt-5 w-full py-2.5 px-4 rounded-xl text-xs font-semibold text-[#E1D4C2] bg-[#053229] hover:bg-[#355E58] flex items-center justify-center gap-2 transition shadow-sm cursor-pointer"
            >
              <span>Open Quotation Tab</span>
              <ArrowUpRight className="w-4 h-4 text-[#72B0AB]" />
            </button>
          </div>
        </div>
      </div>

      {/* RECENT FINANCE LEDGER / ACTIVITY */}
      <div className="rounded-2xl border border-[#A78D78]/25 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="text-base font-bold text-[#053229] dark:text-white">
              Recent Financial Operations &amp; CEO Stream
            </h3>
            <p className="text-xs text-[#355E58] dark:text-slate-400">
              Audit entries synced in real time with `public.ceo_notifications`
            </p>
          </div>
          <span className="text-xs text-[#72B0AB] font-mono font-bold flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span>Live CEO Synced</span>
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#A78D78]/20 dark:border-slate-800 text-[#A78D78] uppercase tracking-wider text-[10px]">
                <th className="py-3 px-3">Transaction / Event</th>
                <th className="py-3 px-3">Module</th>
                <th className="py-3 px-3">Details / Value</th>
                <th className="py-3 px-3">Timestamp</th>
                <th className="py-3 px-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#A78D78]/15 dark:divide-slate-800/60 font-medium">
              {recentActivity.length > 0 ? (
                recentActivity.map((act, idx) => (
                  <tr key={act.id || idx} className="hover:bg-[#FAF8F5] dark:hover:bg-slate-800/40">
                    <td className="py-3 px-3 font-semibold text-[#053229] dark:text-white flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                      <span>{act.title}</span>
                    </td>
                    <td className="py-3 px-3 text-[#355E58] dark:text-slate-400">{act.module}</td>
                    <td className="py-3 px-3 font-mono text-[#053229] dark:text-emerald-400">
                      {act.detail}
                    </td>
                    <td className="py-3 px-3 text-[#A78D78] font-mono text-[11px]">{act.time}</td>
                    <td className="py-3 px-3">
                      <span className="px-2 py-0.5 rounded text-[10px] bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 font-bold">
                        CEO Notified
                      </span>
                    </td>
                  </tr>
                ))
              ) : (
                <>
                  <tr className="hover:bg-[#FAF8F5] dark:hover:bg-slate-800/40">
                    <td className="py-3 px-3 font-semibold text-[#053229] dark:text-white flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-emerald-500"></span> Consolidated Liquid Position Synced
                    </td>
                    <td className="py-3 px-3 text-[#355E58] dark:text-slate-400">Current Bank Balance</td>
                    <td className="py-3 px-3 font-mono text-emerald-700 dark:text-emerald-400">
                      {formatCurrency(bankSummary.sumCbb)}
                    </td>
                    <td className="py-3 px-3 text-[#A78D78]">Active Session</td>
                    <td className="py-3 px-3">
                      <span className="px-2 py-0.5 rounded text-[10px] bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300">
                        Verified
                      </span>
                    </td>
                  </tr>
                  <tr className="hover:bg-[#FAF8F5] dark:hover:bg-slate-800/40">
                    <td className="py-3 px-3 font-semibold text-[#053229] dark:text-white flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-blue-500"></span> Croda, Keni &amp; Shelly Excel Workbooks
                    </td>
                    <td className="py-3 px-3 text-[#355E58] dark:text-slate-400">Projects Ledger</td>
                    <td className="py-3 px-3 font-mono text-[#053229] dark:text-slate-300">
                      {projectsList.length} Workbooks Loaded
                    </td>
                    <td className="py-3 px-3 text-[#A78D78]">Synced from /data/finance/</td>
                    <td className="py-3 px-3">
                      <span className="px-2 py-0.5 rounded text-[10px] bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300">
                        Live
                      </span>
                    </td>
                  </tr>
                </>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
