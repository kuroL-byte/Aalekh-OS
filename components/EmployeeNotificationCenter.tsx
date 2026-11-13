'use client';

import React, { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { SupabaseClient } from '@supabase/supabase-js';
import {
  Bell,
  X,
  CheckCircle2,
  XCircle,
  CalendarDays,
  Clock,
  Sparkles,
  ExternalLink,
  ShieldCheck,
  Check,
  AtSign
} from 'lucide-react';

import {
  isApprovedLeaveStatus,
  isRejectedLeaveStatus,
} from '@/lib/leaveWorkflow';
import { formatShortDate, StudioNotificationItem } from '@/lib/projectMilestones';

export interface EmployeeLeaveNotification {
  id: string;
  kind?: 'leave' | 'milestone_tag';
  leave_type: string;
  start_date: string;
  end_date: string;
  days_count: number;
  reason: string;
  status: string;
  created_at: string;
  reviewed_by?: string | null;
  title?: string;
  message?: string;
  project_id?: string | null;
  project_name?: string | null;
  review_date?: string | null;
  isRead?: boolean;
}

export async function fetchUnifiedEmployeeNotifications(
  supabase: SupabaseClient,
  userId: string
): Promise<EmployeeLeaveNotification[]> {
  let readIds: string[] = [];
  try {
    const stored = localStorage.getItem(`archemist_read_leaves_${userId}`);
    if (stored) {
      readIds = JSON.parse(stored);
    }
  } catch {
    readIds = [];
  }

  const [leavesRes, studioRes] = await Promise.all([
    supabase
      .from('leave_requests')
      .select(
        'id, leave_type, start_date, end_date, days_count, reason, status, created_at, reviewed_by, designated_approver_id, delegated_person_id, delegation_verified'
      )
      .eq('user_id', userId)
      .order('created_at', { ascending: false }),
    fetch(`/api/notifications?userId=${encodeURIComponent(userId)}`)
      .then((r) => r.json())
      .catch(() => ({ success: false, notifications: [] })),
  ]);

  const leaveNotifs: EmployeeLeaveNotification[] = (leavesRes.data || []).map((item: any) => {
    const isDecided = isApprovedLeaveStatus(item.status) || isRejectedLeaveStatus(item.status);
    const isRead = isDecided ? readIds.includes(item.id) : true;
    return {
      ...item,
      kind: 'leave',
      isRead,
    };
  });

  const studioNotifs: EmployeeLeaveNotification[] = (
    (studioRes?.notifications || []) as StudioNotificationItem[]
  ).map((n) => ({
    id: n.id,
    kind: 'milestone_tag',
    leave_type: 'Milestone Tag',
    start_date: n.review_date || n.created_at.slice(0, 10),
    end_date: n.review_date || n.created_at.slice(0, 10),
    days_count: 1,
    reason: n.message,
    status: 'milestone_tag',
    created_at: n.created_at,
    title: n.title,
    message: n.message,
    project_id: n.project_id || null,
    project_name: n.project_name || null,
    review_date: n.review_date || null,
    isRead: !!n.is_read,
  }));

  return [...studioNotifs, ...leaveNotifs].sort((a, b) =>
    (b.created_at || '').localeCompare(a.created_at || '')
  );
}

export async function markUnifiedNotificationsRead(
  userId: string,
  notifications: EmployeeLeaveNotification[]
): Promise<void> {
  const leaveIds = notifications.filter((n) => n.kind !== 'milestone_tag').map((n) => n.id);
  try {
    localStorage.setItem(`archemist_read_leaves_${userId}`, JSON.stringify(leaveIds));
  } catch {
    // non-fatal storage fallback
  }

  if (notifications.some((n) => n.kind === 'milestone_tag' && !n.isRead)) {
    try {
      await fetch('/api/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, markAll: true }),
      });
    } catch {
      // non-fatal API fallback
    }
  }
}

interface EmployeeNotificationCenterProps {
  isOpen: boolean;
  onClose: () => void;
  notifications: EmployeeLeaveNotification[];
  onMarkAllAsRead: () => void;
  onOpenLeavePortal: () => void;
}

export default function EmployeeNotificationCenter({
  isOpen,
  onClose,
  notifications,
  onMarkAllAsRead,
  onOpenLeavePortal,
}: EmployeeNotificationCenterProps) {
  const router = useRouter();
  const panelRef = useRef<HTMLDivElement | null>(null);

  // Close on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen, onClose]);

  // Close on Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <div
      ref={panelRef}
      className="absolute right-0 top-full mt-2 w-80 sm:w-96 bg-[#053229] border border-[#A78D78]/40 rounded-2xl shadow-2xl z-[90] p-4 text-[#E1D4C2] space-y-3 animate-in fade-in slide-in-from-top-2 duration-150 font-sans"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[#A78D78]/25 pb-2.5">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-[#355E58]/50 text-[#72B0AB]">
            <Bell className="w-4 h-4" />
          </div>
          <div>
            <h4 className="font-extrabold text-xs text-[#E1D4C2] tracking-wide">
              Studio &amp; Governance Notices
            </h4>
            <span className="text-[10px] font-mono text-[#BCDDDC]">
              Task Tags, Review Dates &amp; Leaves
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={onMarkAllAsRead}
              className="text-[10px] font-mono font-bold text-[#72B0AB] hover:underline cursor-pointer flex items-center gap-1"
            >
              <Check className="w-3 h-3" /> Mark read
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-[#E1D4C2]/70 hover:text-white hover:bg-[#355E58]/50 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Notification Items List */}
      <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
        {notifications.length === 0 ? (
          <div className="py-8 text-center text-xs text-[#E1D4C2]/60 border border-dashed border-[#A78D78]/20 rounded-xl p-3">
            <Bell className="w-6 h-6 mx-auto mb-2 text-[#A78D78]/50" />
            <p className="font-semibold">No recent leave notifications</p>
            <p className="text-[10px] text-[#A78D78] mt-0.5 font-mono">
              When CEO decides on your leave, you will be notified here.
            </p>
          </div>
        ) : (
          notifications.map((notif) => {
            if (notif.kind === 'milestone_tag') {
              return (
                <div
                  key={notif.id}
                  onClick={() => {
                    router.push('/calendar');
                    onClose();
                  }}
                  className={`p-3 rounded-xl border transition-all cursor-pointer ${
                    !notif.isRead
                      ? 'bg-[#355E58]/60 border-[#72B0AB]/50 shadow-xs'
                      : 'bg-[#074337]/50 border-[#A78D78]/20 hover:bg-[#355E58]/30'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <div className="mt-0.5 shrink-0">
                      <div className="p-1 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-400/30">
                        <AtSign className="w-4 h-4" />
                      </div>
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-bold text-xs text-[#E1D4C2] truncate">
                          {notif.title || 'Project Task Tagged'}
                        </span>
                        {!notif.isRead && (
                          <span className="w-2 h-2 rounded-full bg-[#FE9179] shrink-0 animate-pulse" />
                        )}
                      </div>
                      <p className="text-[11px] text-[#E1D4C2]/80 mt-0.5 leading-snug">
                        {notif.message || notif.reason}
                      </p>
                      <div className="flex items-center justify-between mt-2 pt-1.5 border-t border-[#A78D78]/20 text-[9px] font-mono text-[#BCDDDC]">
                        <span>
                          {notif.review_date
                            ? `Review: ${formatShortDate(notif.review_date)} (Calendar Synced)`
                            : 'Milestone Assignment'}
                        </span>
                        <span className="text-[#A78D78]">
                          {new Date(notif.created_at).toLocaleDateString([], {
                            month: 'short',
                            day: 'numeric',
                          })}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            }

            const isApproved = isApprovedLeaveStatus(notif.status);
            const isRejected = isRejectedLeaveStatus(notif.status);

            return (
              <div
                key={notif.id}
                onClick={() => {
                  onOpenLeavePortal();
                  onClose();
                }}
                className={`p-3 rounded-xl border transition-all cursor-pointer ${
                  !notif.isRead
                    ? 'bg-[#355E58]/60 border-[#72B0AB]/50 shadow-xs'
                    : 'bg-[#074337]/50 border-[#A78D78]/20 hover:bg-[#355E58]/30'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <div className="mt-0.5 shrink-0">
                    {isApproved ? (
                      <div className="p-1 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                        <CheckCircle2 className="w-4 h-4" />
                      </div>
                    ) : isRejected ? (
                      <div className="p-1 rounded-full bg-red-500/20 text-red-400 border border-red-500/30">
                        <XCircle className="w-4 h-4" />
                      </div>
                    ) : (
                      <div className="p-1 rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/30">
                        <Clock className="w-4 h-4" />
                      </div>
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-bold text-xs text-[#E1D4C2]">
                        {isApproved
                          ? 'Leave Approved (CEO / HR)'
                          : isRejected
                          ? 'Leave Denied (CEO / HR)'
                          : 'Leave Application Submitted'}
                      </span>
                      {!notif.isRead && (
                        <span className="w-2 h-2 rounded-full bg-[#FE9179] shrink-0 animate-pulse" />
                      )}
                    </div>

                    <p className="text-[11px] text-[#E1D4C2]/80 mt-0.5 leading-snug">
                      {isApproved
                        ? `Your ${notif.leave_type} for ${
                            Number(notif.days_count) === 0.5
                              ? '0.5 day (Half Day)'
                              : `${notif.days_count} ${Number(notif.days_count) === 1 ? 'day' : 'days'}`
                          } (${notif.start_date} to ${notif.end_date}) was approved. Quota recorded.`
                        : isRejected
                        ? `Your ${notif.leave_type} request for ${
                            Number(notif.days_count) === 0.5
                              ? '0.5 day (Half Day)'
                              : `${notif.days_count} days`
                          } was denied.`
                        : `Your ${notif.leave_type} request is with CEO & HR for executive approval.`}
                    </p>

                    <div className="flex items-center justify-between mt-2 pt-1.5 border-t border-[#A78D78]/20 text-[9px] font-mono text-[#BCDDDC]">
                      <span>
                        {Number(notif.days_count) === 0.5 ? '0.5 day (Half Day)' : `${notif.days_count} days`} &bull; {notif.leave_type}
                      </span>
                      <span className="text-[#A78D78]">
                        {new Date(notif.created_at).toLocaleDateString([], {
                          month: 'short',
                          day: 'numeric',
                        })}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Footer link to Ledger */}
      <div className="pt-2 border-t border-[#A78D78]/25 flex items-center justify-between">
        <span className="text-[10px] font-mono text-[#A78D78]">
          Permanent Audit Record
        </span>
        <button
          type="button"
          onClick={() => {
            onOpenLeavePortal();
            onClose();
          }}
          className="text-xs font-bold text-[#72B0AB] hover:text-[#BCDDDC] flex items-center gap-1 transition-colors cursor-pointer"
        >
          <span>View My Leave Ledger</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
