'use client';

import React, { useEffect, useRef } from 'react';
import {
  Bell,
  X,
  Calendar,
  Check,
  XCircle,
  ExternalLink,
  Shield,
  ChevronRight,
  UserCheck,
  Landmark,
} from 'lucide-react';
import { LeaveRequestRecord } from './LeaveDetailsModal';

export interface CeoFinanceNotificationItem {
  id: string;
  source_module: string;
  event_type: string;
  title: string;
  message: string;
  actor_name?: string;
  project_name?: string | null;
  created_at: string;
  is_read?: boolean;
}

interface ExecutiveNotificationCenterProps {
  isOpen: boolean;
  onClose: () => void;
  pendingLeaves: LeaveRequestRecord[];
  financeAlerts?: CeoFinanceNotificationItem[];
  onMarkFinanceRead?: (id: string) => void;
  onSelectLeave: (leave: LeaveRequestRecord) => void;
  onQuickApprove: (leave: LeaveRequestRecord) => void;
  onQuickDeny: (leave: LeaveRequestRecord) => void;
}

export default function ExecutiveNotificationCenter({
  isOpen,
  onClose,
  pendingLeaves,
  financeAlerts = [],
  onMarkFinanceRead,
  onSelectLeave,
  onQuickApprove,
  onQuickDeny,
}: ExecutiveNotificationCenterProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);

  // Close on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (target?.closest?.('[data-notification-bell="true"]')) return;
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

  const unreadFinanceAlerts = financeAlerts.filter((a) => !a.is_read);
  const totalPending = pendingLeaves.length + unreadFinanceAlerts.length;

  return (
    <div
      ref={panelRef}
      className="fixed sm:absolute left-3 right-3 sm:left-auto sm:right-0 top-20 sm:top-full sm:mt-2.5 w-auto sm:w-[420px] max-w-[calc(100vw-1.5rem)] bg-[#FAF8F5] border border-[#A78D78]/30 rounded-3xl shadow-2xl z-[120] overflow-hidden flex flex-col text-[#053229]"
    >
      {/* Header */}
      <div className="bg-[#053229] text-[#E1D4C2] px-5 py-3.5 border-b border-[#A78D78]/30 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="p-1.5 rounded-xl bg-[#72B0AB] text-[#053229]">
            <Bell className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-xs uppercase tracking-wider text-[#E1D4C2]">
                Executive Notification Center
              </span>
              {totalPending > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold bg-[#FE9179] text-white">
                  {totalPending} alerts
                </span>
              )}
            </div>
            <p className="text-[10px] text-[#BCDDDC] font-mono">
              Live Leaves &amp; Finance Activity Stream
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-lg text-[#E1D4C2]/70 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Notifications List */}
      <div className="max-h-[70vh] overflow-y-auto p-4 space-y-3">
        {/* Finance Live Updates Section */}
        {unreadFinanceAlerts.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#355E58] flex items-center gap-1">
                <Landmark className="w-3 h-3 text-[#72B0AB]" /> Finance Activity ({unreadFinanceAlerts.length})
              </span>
            </div>
            {unreadFinanceAlerts.map((alert) => (
              <div
                key={alert.id}
                className="bg-white border border-emerald-200 rounded-2xl p-3.5 shadow-2xs space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[9px] font-mono font-bold shrink-0">
                      FINANCE
                    </span>
                    <span className="font-bold text-xs text-[#053229] truncate">
                      {alert.title}
                    </span>
                  </div>
                  {onMarkFinanceRead && (
                    <button
                      type="button"
                      onClick={() => onMarkFinanceRead(alert.id)}
                      className="text-[10px] font-mono font-bold text-[#355E58] hover:text-[#053229] cursor-pointer shrink-0"
                      title="Mark alert read"
                    >
                      Acknowledge
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-[#355E58] leading-snug">{alert.message}</p>
                <div className="flex items-center justify-between text-[10px] font-mono text-[#A78D78]">
                  <span>By {alert.actor_name || 'Finance Ops'}</span>
                  <span>
                    {new Date(alert.created_at).toLocaleTimeString('en-IN', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Staff Leaves Section */}
        {pendingLeaves.length === 0 && unreadFinanceAlerts.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto border border-emerald-200">
              <UserCheck className="w-5 h-5" />
            </div>
            <h4 className="text-xs font-bold text-[#053229]">All Caught Up</h4>
            <p className="text-[11px] text-[#355E58] max-w-xs mx-auto leading-relaxed">
              There are no pending employee leave applications or unread financial alerts right now.
            </p>
          </div>
        ) : (
          pendingLeaves.map((req) => {
            const staffName = req.user?.full_name || req.staff?.full_name || 'Staff Member';
            const staffDept = req.user?.department || req.staff?.department || 'studio';
            const staffDesignation = req.user?.designation || req.staff?.designation || 'Team Member';

            return (
              <div
                key={req.id}
                className="bg-white border border-[#A78D78]/25 rounded-2xl p-4 shadow-2xs hover:border-[#053229]/40 transition-all space-y-3 group"
              >
                {/* Top Info */}
                <div className="flex items-start justify-between gap-3">
                  <div
                    onClick={() => {
                      onSelectLeave(req);
                    }}
                    className="cursor-pointer flex items-center gap-2.5 min-w-0"
                  >
                    <div className="w-9 h-9 rounded-xl bg-[#053229]/5 border border-[#A78D78]/30 text-[#053229] font-black text-sm flex items-center justify-center shrink-0">
                      {staffName.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-xs text-[#053229] group-hover:text-emerald-950 truncate flex items-center gap-1.5">
                        <span>{staffName}</span>
                        <ChevronRight className="w-3 h-3 text-zinc-400 opacity-0 group-hover:opacity-100 transition-opacity" />
                      </div>
                      <div className="text-[10px] font-mono text-[#355E58] flex items-center gap-1.5 mt-0.5">
                        <span className="px-1.5 py-0.2 rounded bg-[#053229]/10 text-[#053229] font-bold uppercase text-[9px]">
                          {staffDept.replace('_', ' ')}
                        </span>
                        <span className="truncate">{staffDesignation}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {req.status === 'hr_verified' ? (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-cyan-50 text-cyan-800 border border-cyan-300 uppercase tracking-wider font-mono">
                        HR Verified
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200 uppercase tracking-wider font-mono">
                        Direct
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#053229]/5 text-[#053229] border border-[#A78D78]/25 uppercase tracking-wider font-mono">
                      {Number(req.days_count) === 0.5 ? '0.5d (Half Day)' : `${req.days_count} ${req.days_count === 1 ? 'day' : 'days'}`}
                    </span>
                  </div>
                </div>

                {/* Date Window & Reason */}
                <div
                  onClick={() => onSelectLeave(req)}
                  className="bg-[#FAF8F5] p-2.5 rounded-xl border border-[#A78D78]/15 text-xs text-[#355E58] space-y-1 cursor-pointer"
                >
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#053229]">
                    <Calendar className="w-3 h-3 text-[#72B0AB]" />
                    <span>{req.leave_type}: {req.start_date} &rarr; {req.end_date}</span>
                  </div>
                  <p className="text-[11px] line-clamp-2 italic text-[#355E58]">
                    &ldquo;{req.reason}&rdquo;
                  </p>
                </div>

                {/* Action Buttons */}
                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onSelectLeave(req)}
                    className="text-[11px] font-bold text-[#355E58] hover:text-[#053229] flex items-center gap-1 cursor-pointer"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>View Dossier</span>
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onQuickDeny(req)}
                      className="px-2.5 py-1 text-xs font-bold text-red-600 hover:bg-red-50 rounded-lg border border-red-200 transition-colors cursor-pointer flex items-center gap-1"
                    >
                      <XCircle className="w-3 h-3" />
                      <span>Deny</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onQuickApprove(req)}
                      className="px-3 py-1 bg-[#053229] hover:bg-[#074337] active:scale-95 text-[#E1D4C2] rounded-lg text-xs font-bold transition-all shadow-2xs cursor-pointer flex items-center gap-1"
                    >
                      <Check className="w-3 h-3 text-[#72B0AB]" />
                      <span>Approve</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Footer */}
      <div className="bg-white border-t border-[#A78D78]/20 px-4 py-2.5 flex items-center justify-between text-[10px] font-mono text-[#355E58]">
        <span className="flex items-center gap-1">
          <Shield className="w-3 h-3 text-emerald-700" />
          <span>CEO Executive Governance</span>
        </span>
        <button
          type="button"
          onClick={onClose}
          className="hover:text-[#053229] font-bold cursor-pointer"
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}
