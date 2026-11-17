'use client';

import React, { useEffect, useRef } from 'react';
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
  Check
} from 'lucide-react';

export interface EmployeeLeaveNotification {
  id: string;
  leave_type: string;
  start_date: string;
  end_date: string;
  days_count: number;
  reason: string;
  status: 'pending' | 'approved' | 'rejected' | string;
  created_at: string;
  reviewed_by?: string | null;
  isRead?: boolean;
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
              Leave & Governance Notices
            </h4>
            <span className="text-[10px] font-mono text-[#BCDDDC]">
              Executive CEO & HR Decisions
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
            const isApproved = notif.status === 'approved';
            const isRejected = notif.status === 'rejected';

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
