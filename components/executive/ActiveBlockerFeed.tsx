'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertOctagon,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Lock,
  User,
  X,
} from 'lucide-react';
import type { ExecutiveBlockerItem } from '@/lib/scrumTypes';

interface ActiveBlockerFeedProps {
  blockers: ExecutiveBlockerItem[];
  variant?: 'strip' | 'drawer';
  onClose?: () => void;
}

type BlockerFilter = 'all' | 'blocked' | 'overdue';

const PRIORITY_STYLES: Record<string, string> = {
  critical: 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]',
  high: 'bg-[#FDF3EF] text-[#C85A32] border-[#F5D5C8]',
  medium: 'bg-[#FFFBEB] text-[#D97706] border-[#FDE68A]',
  low: 'bg-[#FAF8F5] text-[#475569] border-[#E7E2D9]',
};

export default function ActiveBlockerFeed({
  blockers,
  variant = 'strip',
  onClose,
}: ActiveBlockerFeedProps) {
  const [filter, setFilter] = useState<BlockerFilter>('all');

  const visibleBlockers = useMemo(() => {
    if (filter === 'blocked') return blockers.filter((b) => b.status === 'blocked');
    if (filter === 'overdue') return blockers.filter((b) => b.is_overdue);
    return blockers;
  }, [blockers, filter]);

  const blockedCount = blockers.filter((b) => b.status === 'blocked').length;
  const overdueCount = blockers.filter((b) => b.is_overdue).length;

  const content = (
    <div className="flex flex-col h-full">
      <div className="p-5 border-b border-[#E7E2D9] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] flex items-center justify-center shrink-0">
            <AlertOctagon className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-[#0F172A]">Active Blocker &amp; Slippage Feed</h2>
            <p className="text-xs text-[#475569]">
              Direct 1-click jump to the exact project Scrum board to unblock teams
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center gap-1 bg-[#FAF8F5] p-1 rounded-xl border border-[#E7E2D9]">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                filter === 'all'
                  ? 'bg-[#C85A32] text-[#FFFFFF]'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              All ({blockers.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('blocked')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                filter === 'blocked'
                  ? 'bg-[#DC2626] text-[#FFFFFF]'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              Blocked ({blockedCount})
            </button>
            <button
              type="button"
              onClick={() => setFilter('overdue')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                filter === 'overdue'
                  ? 'bg-[#D97706] text-[#FFFFFF]'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              Overdue ({overdueCount})
            </button>
          </div>

          {variant === 'drawer' && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close blocker drawer"
              className="p-1.5 rounded-lg border border-[#E7E2D9] text-[#475569] hover:text-[#0F172A] hover:bg-[#FAF8F5] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {visibleBlockers.length === 0 ? (
        <div className="p-10 flex flex-col items-center justify-center text-center gap-2">
          <div className="w-10 h-10 rounded-full bg-[#F0FDF4] border border-[#BBF7D0] text-[#16A34A] flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <p className="text-sm font-semibold text-[#0F172A]">All Clear</p>
          <p className="text-xs text-[#475569]">
            No blocked or overdue tasks in this view.
          </p>
        </div>
      ) : (
        <div
          className={
            variant === 'drawer'
              ? 'flex-1 overflow-y-auto p-5 space-y-3'
              : 'p-5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3'
          }
        >
          {visibleBlockers.slice(0, variant === 'drawer' ? 50 : 9).map((item) => (
            <article
              key={item.id}
              className="rounded-xl bg-[#FAF8F5]/70 border border-[#E7E2D9] p-4 flex flex-col justify-between gap-3 hover:border-[#C85A32] transition-colors"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="px-2 py-0.5 rounded-md bg-[#FFFFFF] border border-[#E7E2D9] text-[10px] font-mono font-semibold text-[#0F172A]">
                      {item.project_code}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-[#FFFFFF] border border-[#E7E2D9] text-[10px] font-semibold text-[#475569]">
                      {item.phase_label}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase border ${
                        PRIORITY_STYLES[item.priority] || PRIORITY_STYLES.medium
                      }`}
                    >
                      {item.priority}
                    </span>
                  </div>

                  {item.is_overdue && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#D97706]">
                      <CalendarClock className="w-3 h-3" />
                      {item.due_date || 'Overdue'}
                    </span>
                  )}
                </div>

                <div>
                  <h3 className="text-sm font-bold text-[#0F172A] leading-snug">
                    {item.title}
                  </h3>
                  <p className="text-[11px] font-medium text-[#475569] mt-0.5">
                    {item.project_name}
                  </p>
                </div>

                {item.depends_on_task_title && (
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[11px] font-semibold text-[#DC2626]">
                    <Lock className="w-3 h-3 shrink-0" />
                    <span className="truncate">Blocked by {item.depends_on_task_title}</span>
                  </div>
                )}

                {item.blocker_reason && (
                  <p className="text-xs text-[#475569] leading-relaxed line-clamp-2">
                    {item.blocker_reason}
                  </p>
                )}
              </div>

              <div className="pt-2.5 border-t border-[#E7E2D9] flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-[11px] text-[#475569] truncate">
                  <User className="w-3 h-3 shrink-0" />
                  <span className="truncate">{item.assignee_name || 'Unassigned'}</span>
                </span>

                <Link
                  href={`/projects/${encodeURIComponent(item.project_id)}/scrum`}
                  onClick={onClose}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#C85A32] hover:underline shrink-0"
                >
                  <span>Resolve on Scrum</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );

  if (variant === 'drawer') {
    return (
      <div className="fixed inset-0 z-50 flex justify-end bg-[#0F172A]/35 backdrop-blur-[1px]">
        <div className="w-full max-w-lg bg-[#FFFFFF] border-l border-[#E7E2D9] h-full shadow-xl">
          {content}
        </div>
      </div>
    );
  }

  return (
    <section
      id="active-blocker-feed"
      aria-label="Active Blocker Feed"
      className="bg-[#FFFFFF] border border-[#E7E2D9] rounded-2xl overflow-hidden"
    >
      {content}
    </section>
  );
}
