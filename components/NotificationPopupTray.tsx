'use client';

import React, { useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  Clock,
  CalendarDays,
  ArrowUpRight,
  X,
  Check,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { EmployeeLeaveNotification } from './EmployeeNotificationCenter';
import { isApprovedLeaveStatus, isRejectedLeaveStatus } from '@/lib/leaveWorkflow';

interface NotificationPopupTrayProps {
  notifications: EmployeeLeaveNotification[];
  dismissedIds: string[];
  onDismiss: (id: string) => void;
  onDismissAll: () => void;
  onNotificationClick: (notif: EmployeeLeaveNotification) => void;
  onRespondDelegation?: (leaveId: string, decision: 'accepted' | 'declined') => Promise<void> | void;
  onOpenCenter: () => void;
}

export default function NotificationPopupTray({
  notifications,
  dismissedIds,
  onDismiss,
  onDismissAll,
  onNotificationClick,
  onRespondDelegation,
  onOpenCenter,
}: NotificationPopupTrayProps) {
  const [busyId, setBusyId] = useState<string | null>(null);

  const visiblePopups = notifications.filter((n) => {
    const isActionableDelegation =
      n.kind === 'delegation_request' && (n.delegationStatus || 'pending') === 'pending';
    const isUnreadNotice = !n.isRead;
    if (!isActionableDelegation && !isUnreadNotice) return false;
    return !dismissedIds.includes(n.id);
  });

  if (visiblePopups.length === 0) return null;

  const displayed = visiblePopups.slice(0, 2);
  const overflowCount = visiblePopups.length - displayed.length;

  return (
    <div
      className="fixed top-[4.75rem] right-3 sm:right-5 z-[85] w-[calc(100vw-1.5rem)] max-w-[370px] flex flex-col gap-2.5 pointer-events-none"
      aria-live="polite"
    >
      {displayed.map((notif, idx) => {
        const isDelegation = notif.kind === 'delegation_request';
        const isCalendarInvite = notif.kind === 'calendar_invite';
        const isMention = notif.kind === 'task_mention';
        const isApproved = !isDelegation && !isCalendarInvite && !isMention && isApprovedLeaveStatus(notif.status);
        const isRejected = !isDelegation && !isCalendarInvite && !isMention && isRejectedLeaveStatus(notif.status);
        const isBusy = busyId === notif.id;

        const accentStripe = isDelegation
          ? 'from-sky-400 via-cyan-400 to-emerald-400'
          : isMention
          ? 'from-violet-500 via-sky-400 to-emerald-400'
          : isCalendarInvite
          ? 'from-blue-500 via-sky-400 to-teal-400'
          : isApproved
          ? 'from-emerald-400 via-teal-400 to-cyan-400'
          : isRejected
          ? 'from-rose-500 via-red-400 to-amber-400'
          : 'from-amber-400 via-sky-400 to-emerald-400';

        const iconWrapClass = isMention
          ? 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-400/35'
          : isDelegation || isCalendarInvite
          ? 'bg-sky-500/15 text-sky-600 dark:text-sky-300 border-sky-400/35'
          : isApproved
          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-400/35'
          : isRejected
          ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-400/35'
          : 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-400/35';

        const initials = (notif.applicantName || 'ST')
          .split(' ')
          .map((p) => p.charAt(0))
          .join('')
          .slice(0, 2)
          .toUpperCase();

        return (
          <div
            key={`popup-${notif.kind || 'own'}-${notif.id}`}
            onClick={() => onNotificationClick(notif)}
            style={{ animationDelay: `${idx * 70}ms` }}
            className="pointer-events-auto group relative overflow-hidden rounded-2xl glass-panel border border-white/80 dark:border-sky-400/25 shadow-[0_20px_48px_-12px_rgba(15,23,42,0.28)] dark:shadow-[0_24px_54px_-12px_rgba(0,0,0,0.85),0_0_28px_rgba(56,189,248,0.16)] p-3.5 cursor-pointer transition-all duration-200 hover:-translate-y-0.5 hover:border-sky-400/60 animate-in fade-in slide-in-from-right-5"
          >
            {/* Top Specular Gradient Bar */}
            <div className={`absolute top-0 inset-x-0 h-[2.5px] bg-gradient-to-r ${accentStripe}`} />

            {/* Subtle Ambient Corner Glow */}
            <div
              className="absolute -top-10 -right-10 w-28 h-28 rounded-full pointer-events-none opacity-30 dark:opacity-40 blur-2xl"
              style={{
                background: isDelegation
                  ? 'radial-gradient(circle, rgba(56,189,248,0.55), transparent 70%)'
                  : isApproved
                  ? 'radial-gradient(circle, rgba(16,185,129,0.55), transparent 70%)'
                  : 'radial-gradient(circle, rgba(244,63,94,0.45), transparent 70%)',
              }}
            />

            <div className="relative flex items-start gap-3">
              {/* Left Avatar / Status Icon */}
              <div className={`relative w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 font-bold text-xs ${iconWrapClass}`}>
                {isDelegation ? (
                  <span>{initials}</span>
                ) : isApproved ? (
                  <CheckCircle2 className="w-4.5 h-4.5" />
                ) : isRejected ? (
                  <XCircle className="w-4.5 h-4.5" />
                ) : (
                  <Clock className="w-4.5 h-4.5" />
                )}
                <span
                  className={`absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full ring-2 ring-white dark:ring-[#080d1c] ${
                    isDelegation ? 'bg-sky-400' : isApproved ? 'bg-emerald-400' : isRejected ? 'bg-rose-400' : 'bg-amber-400'
                  } animate-pulse`}
                />
              </div>

              {/* Content */}
              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[11px] font-extrabold tracking-tight text-slate-900 dark:text-white">
                      {isDelegation
                        ? 'Leave Task Delegation'
                        : isMention
                        ? notif.leave_type || 'You Were @Mentioned'
                        : isCalendarInvite
                        ? notif.leave_type || 'Meeting / Schedule Invite'
                        : isApproved
                        ? 'Leave Approved by CEO'
                        : isRejected
                        ? 'Leave Request Denied'
                        : 'Leave Update'}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[9px] font-mono font-bold uppercase tracking-wider ${
                        isMention
                          ? 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-400/30'
                          : isDelegation || isCalendarInvite
                          ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-400/30'
                          : isApproved
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-400/30'
                          : 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-400/30'
                      }`}
                    >
                      {isDelegation
                        ? 'Needs Approval'
                        : isMention
                        ? '@Mention'
                        : isCalendarInvite
                        ? 'Calendar Invite'
                        : notif.status}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDismiss(notif.id);
                    }}
                    className="p-1 -mr-1 -mt-1 rounded-lg text-slate-400 hover:text-slate-700 dark:text-slate-400 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
                    aria-label="Dismiss popup"
                    title="Dismiss popup"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <p className="text-xs text-slate-700 dark:text-slate-200 mt-1 leading-snug">
                  {isDelegation ? (
                    <>
                      <strong className="text-slate-950 dark:text-white">
                        {notif.applicantName || 'A colleague'}
                      </strong>{' '}
                      delegated tasks to you for their{' '}
                      <span className="font-semibold text-sky-700 dark:text-sky-300">
                        {notif.leave_type}
                      </span>
                      .
                    </>
                  ) : isCalendarInvite || isMention ? (
                    <span>{notif.reason}</span>
                  ) : (
                    <>
                      Your{' '}
                      <strong className="text-slate-950 dark:text-white">
                        {notif.leave_type}
                      </strong>{' '}
                      ({notif.days_count} {notif.days_count === 1 ? 'day' : 'days'}) was{' '}
                      <span className="font-semibold">{notif.status}</span>.
                    </>
                  )}
                </p>

                {isDelegation && notif.delegationNotes && (
                  <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-300 bg-slate-900/5 dark:bg-white/5 border border-slate-900/10 dark:border-white/10 rounded-xl px-2.5 py-1.5 line-clamp-2">
                    {notif.delegationNotes}
                  </p>
                )}

                <div className="flex items-center justify-between gap-2 mt-2">
                  <span className="inline-flex items-center gap-1 text-[10px] font-mono text-slate-500 dark:text-slate-400">
                    <CalendarDays className="w-3 h-3 text-sky-500 dark:text-sky-400" />
                    {isCalendarInvite || isMention
                      ? notif.start_date
                      : `${notif.start_date} \u2192 ${notif.end_date}`}
                  </span>

                  <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-sky-700 dark:text-sky-300 group-hover:translate-x-0.5 transition-transform">
                    <span>
                      {isDelegation
                        ? 'Open Delegation'
                        : isMention
                        ? notif.status === 'PROJECT_CHAT' ||
                          /project\s*chat|msg\s*sent\s*by/i.test(
                            `${notif.leave_type || ''} ${notif.reason || ''}`
                          )
                          ? 'Reply'
                          : 'Open Mention'
                        : isCalendarInvite
                        ? 'Open Calendar'
                        : 'View Leave'}
                    </span>
                    <ArrowUpRight className="w-3 h-3" />
                  </span>
                </div>

                {/* Quick Inline Approve / Decline for Delegation Popups */}
                {isDelegation && (notif.delegationStatus || 'pending') === 'pending' && onRespondDelegation && (
                  <div
                    className="mt-2.5 pt-2 border-t border-slate-900/10 dark:border-white/10 flex items-center justify-end gap-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={async () => {
                        setBusyId(notif.id);
                        try {
                          await onRespondDelegation(notif.id, 'declined');
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      className="px-2.5 py-1 rounded-xl border border-rose-400/40 bg-rose-500/10 hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-50"
                    >
                      Decline
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={async () => {
                        setBusyId(notif.id);
                        try {
                          await onRespondDelegation(notif.id, 'accepted');
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      className="px-3 py-1 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-[11px] font-bold shadow-sm flex items-center gap-1 transition-all cursor-pointer disabled:opacity-50"
                    >
                      {isBusy ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Check className="w-3 h-3" />
                      )}
                      <span>Approve</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })}

      {/* Overflow / Dismiss Summary Pill */}
      {(overflowCount > 0 || displayed.length > 1) && (
        <div className="pointer-events-auto flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl glass-card-static border border-white/70 dark:border-white/15 text-[10px] font-mono text-slate-600 dark:text-slate-300 shadow-lg">
          <button
            type="button"
            onClick={onOpenCenter}
            className="flex items-center gap-1.5 font-bold text-sky-700 dark:text-sky-300 hover:underline cursor-pointer"
          >
            <Sparkles className="w-3 h-3" />
            <span>
              {overflowCount > 0
                ? `+${overflowCount} more unread notification${overflowCount > 1 ? 's' : ''}`
                : 'Open Leave & Delegation Portal'}
            </span>
          </button>
          <button
            type="button"
            onClick={onDismissAll}
            className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            Dismiss popups
          </button>
        </div>
      )}
    </div>
  );
}
