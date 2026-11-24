'use client';

import { useState } from 'react';
import {
  Download,
  Home,
  ShieldCheck,
  Wallet,
  Layers,
  ArrowDownLeft,
  TrendingUp,
  ArrowUpRight,
  TrendingDown,
  Search,
  Plus,
  RotateCcw,
  FileQuestion,
  History,
  Check,
  Receipt,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import { formatCurrency, getBankBadge } from '@/lib/finance/finance';
import { ALLOWED_BANKS } from '@/lib/finance/financeData';

export default function BankBalanceView({
  exportTableToExcel,
  switchTab,
  bankSummary,
  bankSearchQuery,
  setBankSearchQuery,
  selectedBankFilter,
  setSelectedBankFilter,
  openBankModal,
  resetBankDataToDefaults,
  filteredBankRecords,
  onUpdateBankOpeningBalance,
  onDeleteBankTransaction,
  setHistoryTypeFilter,
  historyTypeFilter,
  historyBankFilter,
  setHistoryBankFilter,
  groupedHistory,
}) {
  const [editingBankName, setEditingBankName] = useState(null);
  const [editingOpeningVal, setEditingOpeningVal] = useState('');

  const startEditOpening = (rec) => {
    setEditingBankName(rec.bankName);
    setEditingOpeningVal(String(Number(rec.amount) || 0));
  };

  const commitEditOpening = async (bankName) => {
    const val = parseFloat(editingOpeningVal);
    if (onUpdateBankOpeningBalance) {
      await onUpdateBankOpeningBalance(bankName, Number.isFinite(val) ? val : 0);
    }
    setEditingBankName(null);
  };
  return (
    <div className="space-y-6">
      {/* View Header with Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between pb-4 border-b border-[#A78D78]/25 dark:border-slate-800 gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <span className="px-2.5 py-0.5 text-xs font-mono font-bold rounded-md bg-[#053229] text-[#E1D4C2] border border-[#72B0AB]/30">
              Module 1
            </span>
            <h2 className="text-xl sm:text-2xl font-bold text-[#053229] dark:text-white tracking-tight">
              Current Bank Balance (CBB)
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {/* Export to Excel */}
          <button
            onClick={exportTableToExcel}
            className="px-3 py-2 text-xs font-semibold rounded-xl border border-[#A78D78]/30 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-[#FAF8F5] dark:hover:bg-slate-700 text-[#053229] dark:text-slate-300 flex items-center gap-1.5 transition shadow-sm cursor-pointer"
          >
            <Download className="w-4 h-4 text-[#72B0AB]" />
            <span>Export Excel</span>
          </button>

          {/* Back to Hub */}
          <button
            onClick={() => switchTab('home')}
            className="px-3 py-2 text-xs font-semibold rounded-xl border border-[#A78D78]/30 dark:border-slate-700 hover:bg-[#FAF8F5] dark:hover:bg-slate-800 text-[#355E58] dark:text-slate-400 transition cursor-pointer"
            title="Return to Home Overview"
          >
            <Home className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* TOP METRIC DISPLAY: TOTAL CBB PROMINENT CARD */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
        {/* Big CBB Display Card */}
        <div className="lg:col-span-2 relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#053229] via-[#09473a] to-[#04241d] text-[#E1D4C2] p-6 shadow-lg shadow-[#053229]/15 border border-[#72B0AB]/30 flex flex-col justify-between">
          <div className="flex items-start justify-between z-10">
            <div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#72B0AB]/20 text-[#BCDDDC] border border-[#72B0AB]/30 text-[11px] font-semibold backdrop-blur-sm">
                <ShieldCheck className="w-3.5 h-3.5 text-[#72B0AB]" />
                Consolidated Liquid Position
              </div>
              <p className="text-xs text-[#BCDDDC]/90 font-mono uppercase tracking-wider mt-3">
                Total Current Bank Balance (CBB)
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-white/10 backdrop-blur-md border border-white/20 text-[#72B0AB]">
              <Wallet className="w-6 h-6" />
            </div>
          </div>

          <div className="mt-4 z-10">
            <div className="text-3xl sm:text-4xl font-extrabold font-mono tracking-tight text-white drop-shadow-sm">
              {formatCurrency(bankSummary.sumCbb)}
            </div>
            <div className="flex items-center gap-3 mt-2 text-xs text-[#BCDDDC]/80">
              <span className="font-semibold text-white">Approved Core Accounts</span>
              <span>•</span>
              <span>Calculated live across all banks</span>
            </div>
          </div>

          {/* Decorative Ambient Background Shape */}
          <div className="absolute -right-10 -bottom-10 w-44 h-44 bg-[#72B0AB]/15 rounded-full blur-2xl pointer-events-none"></div>
        </div>

        {/* Metric 2: Base / Opening Amount */}
        <div className="glass-card rounded-2xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#355E58] dark:text-[#BCDDDC]">
              Total Opening Amount
            </span>
            <div className="w-9 h-9 rounded-lg skeuo-well text-[#053229] dark:text-[#10b981] flex items-center justify-center">
              <Layers className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-4">
            <div className="text-2xl font-bold font-mono text-[#053229] dark:text-white">
              {formatCurrency(bankSummary.sumOpening)}
            </div>
            <p className="text-[11px] text-[#355E58] dark:text-[#BCDDDC]/70 mt-1">Cumulative initial balance</p>
          </div>
        </div>

        {/* Metric 3 & 4 Stack: Credits and Debits */}
        <div className="flex flex-col gap-4">
          {/* Total Credit */}
          <div className="flex-1 glass-card rounded-2xl p-4 flex items-center justify-between">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                <ArrowDownLeft className="w-3.5 h-3.5" /> Total Credit (+)
              </span>
              <div className="text-xl font-bold font-mono text-emerald-600 dark:text-emerald-400 mt-1">
                {formatCurrency(bankSummary.sumCredit)}
              </div>
            </div>
            <div className="w-9 h-9 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>

          {/* Total Debit */}
          <div className="flex-1 glass-card rounded-2xl p-4 flex items-center justify-between">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-1">
                <ArrowUpRight className="w-3.5 h-3.5" /> Total Debit (-)
              </span>
              <div className="text-xl font-bold font-mono text-amber-600 dark:text-amber-400 mt-1">
                {formatCurrency(bankSummary.sumDebit)}
              </div>
            </div>
            <div className="w-9 h-9 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <TrendingDown className="w-4 h-4" />
            </div>
          </div>
        </div>
      </div>

      {/* FILTER, SEARCH & CONTROLS TOOLBAR */}
      <div className="glass-card rounded-2xl p-4">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1">
            {/* Search Text */}
            <div className="relative flex-1 max-w-xs">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#355E58]" />
              <input
                type="text"
                value={bankSearchQuery}
                onChange={(e) => setBankSearchQuery(e.target.value)}
                placeholder="Search bank records..."
                className="w-full pl-9 pr-4 py-2 text-xs rounded-xl border border-[#A78D78]/30 dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-[#053229] outline-none transition"
              />
            </div>

            {/* Bank Filter Dropdown */}
            <div className="w-full sm:w-48">
              <select
                value={selectedBankFilter}
                onChange={(e) => setSelectedBankFilter(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-[#A78D78]/30 dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 text-[#053229] dark:text-slate-300 focus:ring-2 focus:ring-[#053229] outline-none cursor-pointer"
              >
                <option value="">All Approved Banks</option>
                {ALLOWED_BANKS.map((bank) => (
                  <option key={bank} value={bank}>
                    {bank}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* New Entry Button */}
            <button
              onClick={() => openBankModal()}
              className="px-3.5 py-2 text-xs font-semibold rounded-xl text-[#E1D4C2] bg-[#053229] hover:bg-[#355E58] flex items-center gap-1.5 transition shadow-sm cursor-pointer"
              title="Record credit / debit for a bank"
            >
              <Plus className="w-4 h-4 text-[#72B0AB]" />
              <span>New Entry</span>
            </button>

            {/* Reset to Defaults */}
            <button
              onClick={resetBankDataToDefaults}
              className="px-3 py-2 text-xs font-medium text-[#355E58] dark:text-slate-400 hover:text-[#053229] bg-[#FAF8F5] dark:bg-slate-800 rounded-xl border border-[#A78D78]/25 hover:bg-slate-100 dark:hover:bg-slate-700 transition flex items-center gap-1.5 cursor-pointer"
              title="Reset bank balances"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Values</span>
            </button>
          </div>
        </div>
      </div>

      {/* MAIN DATA TABLE */}
      <div className="glass-card-static rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            {/* Table Header */}
            <thead className="bg-[#FAF8F5] dark:bg-slate-800/80 border-b border-[#A78D78]/20 dark:border-slate-800 text-[#355E58] dark:text-slate-400 font-semibold uppercase tracking-wider text-[11px]">
              <tr>
                <th scope="col" className="py-3.5 px-4 w-20 text-center select-none">
                  Sr.no
                </th>
                <th scope="col" className="py-3.5 px-4 select-none">
                  Bank Name
                </th>
                <th scope="col" className="py-3.5 px-4 text-right select-none">
                  Amount (Opening / Rolled)
                </th>
                <th
                  scope="col"
                  className="py-3.5 px-4 text-right select-none text-emerald-600 dark:text-emerald-400"
                >
                  Credit (+)
                </th>
                <th
                  scope="col"
                  className="py-3.5 px-4 text-right select-none text-rose-600 dark:text-rose-400"
                >
                  Debit (-)
                </th>
                <th
                  scope="col"
                  className="py-3.5 px-4 text-right select-none text-[#053229] dark:text-white font-bold"
                >
                  Current Bank Balance
                </th>
                <th scope="col" className="py-3.5 px-4 text-center w-28">
                  Quick Action
                </th>
              </tr>
            </thead>

            {/* Table Body */}
            <tbody className="divide-y divide-[#A78D78]/15 dark:divide-slate-800/80 font-medium">
              {filteredBankRecords.map((item) => {
                const amt = Number(item.amount) || 0;
                const cr = Number(item.credit) || 0;
                const dr = Number(item.debit) || 0;
                const cbb = amt + cr - dr;
                const badge = getBankBadge(item.bankName);

                return (
                  <tr
                    key={item.srNo}
                    className="hover:bg-[#FAF8F5]/80 dark:hover:bg-slate-800/50 transition"
                  >
                    <td className="py-3.5 px-4 text-center font-mono text-[#A78D78] font-semibold">
                      {item.srNo}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-8 h-8 rounded-lg ${badge.classes} font-bold text-xs flex items-center justify-center border border-current/20`}
                        >
                          {badge.letter}
                        </div>
                        <div>
                          <div className="font-bold text-[#053229] dark:text-white">
                            {item.bankName}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-[#355E58] dark:text-slate-300 font-medium">
                      {editingBankName === item.bankName ? (
                        <div className="inline-flex items-center justify-end gap-1">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={editingOpeningVal}
                            onChange={(e) => setEditingOpeningVal(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') commitEditOpening(item.bankName);
                              if (e.key === 'Escape') setEditingBankName(null);
                            }}
                            className="w-28 px-2 py-1 text-right text-xs font-mono font-bold rounded-lg border border-[#053229]/40 bg-white dark:bg-slate-800 text-[#053229] dark:text-white outline-none"
                            autoFocus
                          />
                          <button
                            type="button"
                            onClick={() => commitEditOpening(item.bankName)}
                            className="p-1 rounded-md bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer"
                            title="Save opening balance"
                          >
                            <Check className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingBankName(null)}
                            className="p-1 rounded-md bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-300 cursor-pointer"
                            title="Cancel"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center justify-end gap-1.5 group">
                          <span>{formatCurrency(amt)}</span>
                          {onUpdateBankOpeningBalance && (
                            <button
                              type="button"
                              onClick={() => startEditOpening(item)}
                              className="p-1 rounded-md text-[#A78D78] hover:text-[#053229] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                              title={`Edit ${item.bankName} opening balance`}
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-emerald-600 dark:text-emerald-400 font-semibold">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[11px]">
                        +{formatCurrency(cr)}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-rose-600 dark:text-rose-400 font-semibold">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-[11px]">
                        -{formatCurrency(dr)}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-bold text-[#053229] dark:text-white text-sm bg-emerald-50/40 dark:bg-emerald-950/20">
                      {formatCurrency(cbb)}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <button
                        onClick={() => openBankModal(item.bankName)}
                        className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-[#FAF8F5] hover:bg-[#053229] hover:text-[#E1D4C2] dark:bg-slate-800 dark:hover:bg-[#72B0AB]/20 text-[#053229] dark:text-slate-300 border border-[#A78D78]/25 flex items-center justify-center gap-1 mx-auto transition cursor-pointer"
                        title={`Add entry to ${item.bankName}`}
                      >
                        <Plus className="w-3 h-3" />
                        <span>Entry</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>

            {/* Table Footer Totals Row */}
            <tfoot className="bg-[#FAF8F5] dark:bg-slate-800/90 border-t-2 border-[#A78D78]/30 dark:border-slate-700 font-bold text-xs">
              <tr>
                <td
                  colSpan={2}
                  className="py-4 px-4 text-[#053229] dark:text-white font-mono uppercase tracking-wider"
                >
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                    <span>Total Net Position</span>
                  </div>
                </td>
                <td className="py-4 px-4 text-right font-mono text-[#053229] dark:text-white">
                  {formatCurrency(bankSummary.sumOpening)}
                </td>
                <td className="py-4 px-4 text-right font-mono text-emerald-600 dark:text-emerald-400">
                  + {formatCurrency(bankSummary.sumCredit)}
                </td>
                <td className="py-4 px-4 text-right font-mono text-rose-600 dark:text-rose-400">
                  - {formatCurrency(bankSummary.sumDebit)}
                </td>
                <td className="py-4 px-4 text-right font-mono text-[#053229] dark:text-emerald-300 text-sm bg-emerald-500/10 dark:bg-emerald-500/20 font-extrabold">
                  {formatCurrency(bankSummary.sumCbb)}
                </td>
                <td></td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Empty State */}
        {filteredBankRecords.length === 0 && (
          <div className="py-12 px-4 text-center">
            <div className="w-12 h-12 mx-auto rounded-xl bg-[#FAF8F5] dark:bg-slate-800 text-[#A78D78] flex items-center justify-center mb-3">
              <FileQuestion className="w-6 h-6" />
            </div>
            <h4 className="text-sm font-bold text-[#053229] dark:text-slate-300">
              No Matching Bank Records Found
            </h4>
            <p className="text-xs text-[#355E58] mt-1 max-w-sm mx-auto">
              Try clearing search filters or select a different bank.
            </p>
          </div>
        )}
      </div>

      {/* TRANSACTION HISTORY SECTION */}
      <div className="glass-card-static rounded-2xl p-5 sm:p-6 space-y-5">
        {/* Header & Filters */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#053229]/10 dark:border-white/10">
          <div>
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-[#053229] text-[#10b981] flex items-center justify-center skeuo-btn">
                <History className="w-4 h-4" />
              </div>
              <h3 className="text-base font-bold text-[#053229] dark:text-white">
                Transaction History
              </h3>
            </div>
            <p className="text-xs text-[#355E58] dark:text-[#BCDDDC]/75 mt-1">
              Chronological activity feed across your approved bank accounts
            </p>
          </div>

          {/* Controls: Type Tabs & Bank Select */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Recessed Skeuomorphic Filter Pills */}
            <div className="inline-flex p-1 rounded-xl skeuo-well text-xs font-semibold gap-1">
              {[
                { key: 'ALL', label: 'All' },
                { key: 'CREDIT', label: 'Credits (+)' },
                { key: 'DEBIT', label: 'Debits (-)' },
              ].map((pill) => (
                <button
                  key={pill.key}
                  onClick={() => setHistoryTypeFilter(pill.key)}
                  className={
                    historyTypeFilter === pill.key
                      ? 'px-3 py-1.5 rounded-lg transition bg-[#053229] text-[#E1D4C2] dark:bg-[#10b981] dark:text-[#031410] skeuo-btn font-semibold cursor-pointer'
                      : 'px-3 py-1.5 rounded-lg transition text-[#355E58] dark:text-[#BCDDDC]/80 hover:text-[#053229] dark:hover:text-white font-medium cursor-pointer'
                  }
                >
                  {pill.label}
                </button>
              ))}
            </div>

            {/* Bank Selector */}
            <select
              value={historyBankFilter}
              onChange={(e) => setHistoryBankFilter(e.target.value)}
              className="px-3 py-1.5 text-xs rounded-xl border border-[#A78D78]/30 dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 text-[#053229] dark:text-slate-300 focus:ring-2 focus:ring-[#053229] outline-none cursor-pointer"
            >
              <option value="">All Approved Banks</option>
              {ALLOWED_BANKS.map((bank) => (
                <option key={bank} value={bank}>
                  {bank}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Google Pay Feed Container */}
        {groupedHistory.totalCount > 0 ? (
          <div className="space-y-6">
            {Object.keys(groupedHistory.grouped).map((month) => {
              const monthTxs = groupedHistory.grouped[month];
              let mCredit = 0;
              let mDebit = 0;
              monthTxs.forEach((tx) => {
                if (tx.type === 'CREDIT') mCredit += tx.amount;
                if (tx.type === 'DEBIT') mDebit += tx.amount;
              });

              return (
                <div key={month} className="space-y-3">
                  {/* Month Header banner */}
                  <div className="flex items-center justify-between px-3 py-1.5 bg-[#FAF8F5] dark:bg-slate-800/60 rounded-xl border border-[#A78D78]/20 dark:border-slate-800/80">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                      <span className="text-xs font-bold uppercase tracking-wider text-[#053229] dark:text-slate-200">
                        {month}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-[11px] font-mono">
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                        +{formatCurrency(mCredit)}
                      </span>
                      <span className="text-[#A78D78] dark:text-slate-700">•</span>
                      <span className="text-rose-600 dark:text-rose-400 font-semibold">
                        -{formatCurrency(mDebit)}
                      </span>
                    </div>
                  </div>

                  {/* Transaction list in GPay style card */}
                  <div className="divide-y divide-[#A78D78]/15 dark:divide-slate-800/70 border border-[#A78D78]/25 dark:border-slate-800 rounded-2xl overflow-hidden bg-white dark:bg-slate-900">
                    {monthTxs.map((tx) => {
                      const badge = getBankBadge(tx.bankName);
                      const isCredit = tx.type === 'CREDIT';
                      const txDate =
                        tx.timestamp instanceof Date ? tx.timestamp : new Date(tx.timestamp);
                      const timeFormatted =
                        txDate.toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                        }) +
                        ' • ' +
                        txDate.toLocaleTimeString('en-IN', {
                          hour: '2-digit',
                          minute: '2-digit',
                        });

                      return (
                        <div
                          key={tx.id}
                          className="flex items-center justify-between p-3.5 hover:bg-[#FAF8F5]/70 dark:hover:bg-slate-800/40 transition group"
                        >
                          <div className="flex items-center gap-3.5">
                            {/* GPay style Circular Bank Avatar */}
                            <div className="relative">
                              <div
                                className={`w-11 h-11 rounded-full ${badge.classes} font-bold text-sm flex items-center justify-center border border-current/25 shadow-sm`}
                              >
                                {badge.letter}
                              </div>
                              {/* Small type indicator icon */}
                              <div
                                className={`absolute -bottom-1 -right-1 w-5 h-5 rounded-full flex items-center justify-center text-white ${
                                  isCredit ? 'bg-emerald-500' : 'bg-[#053229]'
                                } border-2 border-white dark:border-slate-900`}
                              >
                                {isCredit ? (
                                  <ArrowDownLeft className="w-3 h-3" />
                                ) : (
                                  <ArrowUpRight className="w-3 h-3" />
                                )}
                              </div>
                            </div>

                            {/* Main Description & Meta */}
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-bold text-[#053229] dark:text-white transition">
                                  {tx.bankName} Account
                                </span>
                                <span
                                  className={`px-1.5 py-0.2 rounded text-[10px] font-semibold ${
                                    isCredit
                                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                      : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                  }`}
                                >
                                  {isCredit ? 'Credit (+)' : 'Debit (-)'}
                                </span>
                              </div>
                              <p className="text-xs text-[#355E58] dark:text-slate-400 font-medium mt-0.5">
                                {tx.note || (isCredit ? 'Amount Deposited' : 'Amount Withdrawn')}
                              </p>
                              <div className="text-[10px] text-[#A78D78] font-mono mt-0.5">
                                {timeFormatted}
                              </div>
                            </div>
                          </div>

                          {/* Amount Display & Delete Action */}
                          <div className="flex items-center gap-3 pl-3">
                            <div className="text-right">
                              <div
                                className={`text-sm sm:text-base font-extrabold font-mono tracking-tight ${
                                  isCredit
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-[#053229] dark:text-slate-100'
                                }`}
                              >
                                {isCredit ? '+ ' : '- '}
                                {formatCurrency(tx.amount)}
                              </div>
                              <span className="text-[10px] text-emerald-600/90 dark:text-emerald-400/90 font-medium flex items-center justify-end gap-1 mt-0.5">
                                <Check className="w-3 h-3 text-emerald-500" /> Completed
                              </span>
                            </div>
                            {onDeleteBankTransaction && (
                              <button
                                type="button"
                                onClick={() => onDeleteBankTransaction(tx.id)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer"
                                title="Reverse & delete transaction"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* Empty History State */
          <div className="py-10 text-center">
            <div className="w-12 h-12 mx-auto rounded-full bg-[#FAF8F5] dark:bg-slate-800 flex items-center justify-center text-[#A78D78] mb-2">
              <Receipt className="w-6 h-6" />
            </div>
            <p className="text-sm font-semibold text-[#053229] dark:text-slate-300">
              No transactions found
            </p>
            <p className="text-xs text-[#355E58]">
              Transactions created using &quot;New Entry&quot; will show up here.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
