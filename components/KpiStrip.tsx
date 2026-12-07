'use client';

import React from 'react';
import { Lock, Unlock } from 'lucide-react';

export interface KpiStripProps {
  wipCount: number;
  leadsCount: number;
  overdueCount: number;
  totalCount: number;
  isUnlocked: boolean;
  wipRevenue: number;
  leadCashflow: number;
  totalTicketSize: number;
  formatINR: (val: number) => string;
  onUnlockClick: () => void;
  onLockClick: () => void;
}

export default function KpiStrip({
  wipCount,
  leadsCount,
  overdueCount,
  totalCount,
  isUnlocked,
  wipRevenue,
  leadCashflow,
  totalTicketSize,
  formatINR,
  onUnlockClick,
  onLockClick,
}: KpiStripProps) {
  return (
    <div className="shrink-0 min-h-[44px] px-4 md:px-5 py-1.5 glass flex flex-wrap items-center justify-between gap-2 text-xs">
      <div className="flex flex-wrap items-center gap-2 md:gap-3 text-[var(--ink)]">
        <span className="inline-flex items-center gap-1.5">
          <span
            className="w-2 h-2 rounded-full"
            style={{ backgroundColor: 'var(--status-wip)' }}
          />
          <span className="font-mono font-semibold">{wipCount}</span>
          <span className="text-[var(--ink-secondary)]">WIP</span>
        </span>

        <span className="text-[var(--border)]">·</span>

        <span className="inline-flex items-center gap-1.5">
          <span
            className="w-2 h-2 rounded-full"
            style={{ backgroundColor: 'var(--status-lead)' }}
          />
          <span className="font-mono font-semibold">{leadsCount}</span>
          <span className="text-[var(--ink-secondary)]">Leads</span>
        </span>

        <span className="text-[var(--border)]">·</span>

        <span className="inline-flex items-center gap-1.5">
          <span
            className="w-2 h-2 rounded-full"
            style={{ backgroundColor: 'var(--priority-critical)' }}
          />
          <span
            className="font-mono font-semibold"
            style={{
              color: overdueCount > 0 ? 'var(--priority-critical)' : 'var(--ink)',
            }}
          >
            {overdueCount}
          </span>
          <span className="text-[var(--ink-secondary)]">Overdue</span>
        </span>

        <span className="hidden sm:inline text-[var(--border)]">·</span>

        <span className="hidden sm:inline-flex items-center gap-1 text-[var(--ink-secondary)]">
          <span className="font-mono font-semibold text-[var(--ink)]">{totalCount}</span>
          <span>Total</span>
        </span>

        <span className="text-[var(--border)]">·</span>

        {/* Commercial Summary (PIN Masked or Revealed) */}
        {isUnlocked ? (
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1 font-mono font-semibold text-[var(--ink)]">
              <span className="text-[var(--ink-secondary)] font-sans font-normal">WIP:</span>
              {formatINR(wipRevenue)}
            </span>
            <span className="text-[var(--border)] hidden md:inline">|</span>
            <span className="hidden md:inline-flex items-center gap-1 font-mono font-semibold text-[var(--ink)]">
              <span className="text-[var(--ink-secondary)] font-sans font-normal">Lead Weighted:</span>
              {formatINR(leadCashflow)}
            </span>
            <span className="text-[var(--border)] hidden lg:inline">|</span>
            <span className="hidden lg:inline-flex items-center gap-1 font-mono text-[var(--ink-secondary)]">
              <span>Pipeline:</span>
              <span className="text-[var(--ink)] font-semibold">{formatINR(totalTicketSize)}</span>
            </span>
          </div>
        ) : (
          <span className="inline-flex items-center gap-1.5 font-mono text-[var(--ink-secondary)]">
            <span>₹ •••••</span>
          </span>
        )}
      </div>

      {/* Reveal / Lock PIN Pill */}
      <div>
        {isUnlocked ? (
          <button
            type="button"
            onClick={onLockClick}
            className="h-7 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)] text-xs font-medium text-[var(--ink)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            title="Lock financial figures"
          >
            <Unlock className="w-3 h-3 text-[var(--accent)]" />
            <span>Lock ₹</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onUnlockClick}
            className="h-7 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)] text-xs font-medium text-[var(--ink)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            title="Enter Executive PIN to reveal financial totals"
          >
            <Lock className="w-3 h-3 text-[var(--ink-secondary)]" />
            <span>Reveal</span>
          </button>
        )}
      </div>
    </div>
  );
}
