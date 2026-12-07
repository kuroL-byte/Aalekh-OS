'use client';

import React, { useState, useEffect } from 'react';
import { createClient } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';
import { studioToast } from '@/lib/toast';
import {
  CalendarDays,
  X,
  Loader2,
  Clock,
  History,
  CheckCircle2,
  Check,
  XCircle,
  FileText,
  Send,
  ShieldCheck,
  Shield,
  UserCheck,
  UserX,
  AlertTriangle,
  ExternalLink,
  Info,
  Edit2,
  Trash2
} from 'lucide-react';
import LeaveDetailsModal, { LeaveRequestRecord } from './LeaveDetailsModal';
import { extractDelegationInfo, formatReasonWithDelegation, getCleanReason } from '@/lib/delegationUtils';

interface ApplyLeaveModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmitted?: () => void;
  initialTab?: 'apply' | 'history' | 'delegated';
}

interface UserLeaveRecord {
  id: string;
  leave_type: string;
  start_date: string;
  end_date: string;
  days_count: number;
  reason: string;
  status: 'pending' | 'approved' | 'rejected' | string;
  created_at: string;
  reviewed_by?: string | null;
}

const calculateDays = (startStr: string, endStr: string) => {
  const start = new Date(startStr);
  const end = new Date(endStr);
  const diffTime = end.getTime() - start.getTime();
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
  return diffDays > 0 ? diffDays : 1;
};

export default function ApplyLeaveModal({
  isOpen,
  onClose,
  onSubmitted,
  initialTab = 'history',
}: ApplyLeaveModalProps) {
  const { user, onlineUserIds } = useAuth();
  const supabase = createClient();

  const [activeTab, setActiveTab] = useState<'apply' | 'history' | 'delegated'>(initialTab);
  const [leaveType, setLeaveType] = useState('Casual Leave');
  const [startDate, setStartDate] = useState(new Date().toISOString().split('T')[0]);
  const [endDate, setEndDate] = useState(new Date().toISOString().split('T')[0]);
  const [daysCount, setDaysCount] = useState(1);
  const [reason, setReason] = useState('');
  const [delegatedToId, setDelegatedToId] = useState('');
  const [delegatedToName, setDelegatedToName] = useState('');
  const [delegationNotes, setDelegationNotes] = useState('');
  const [colleagues, setColleagues] = useState<{ id: string; full_name: string; department?: string; designation?: string }[]>([]);
  const [activeUserIds, setActiveUserIds] = useState<Set<string>>(new Set());
  const [presenceCheck, setPresenceCheck] = useState<{
    status: 'idle' | 'checking' | 'valid' | 'invalid';
    message?: string;
    reasonCode?: string;
  }>({ status: 'idle' });
  const [delegatedToMeList, setDelegatedToMeList] = useState<any[]>([]);
  const [loadingDelegations, setLoadingDelegations] = useState(false);
  const [actioningDelegationId, setActioningDelegationId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);

  const handleStartEdit = (record: UserLeaveRecord) => {
    setEditingRecordId(record.id);
    setLeaveType(record.leave_type);
    setStartDate(record.start_date);
    setEndDate(record.end_date);
    setDaysCount(Number(record.days_count));
    const del = extractDelegationInfo(record);
    setDelegatedToId(del.delegated_to_id || '');
    setDelegatedToName(del.delegated_to_name || '');
    setDelegationNotes(del.delegation_notes || '');
    setReason(getCleanReason(record.reason) || '');
    setActiveTab('apply');
  };

  const handleCancelEdit = () => {
    setEditingRecordId(null);
    setLeaveType('Casual Leave');
    setStartDate(new Date().toISOString().split('T')[0]);
    setEndDate(new Date().toISOString().split('T')[0]);
    setDaysCount(1);
    setReason('');
    setDelegatedToId('');
    setDelegatedToName('');
    setDelegationNotes('');
  };

  const handleDeleteLeave = async (record: UserLeaveRecord) => {
    let confirmMsg = 'Are you sure you want to delete this leave application?';
    if (record.status === 'approved') {
      const daysText = Number(record.days_count) === 0.5 ? '0.5 day (Half Day)' : `${record.days_count} day(s)`;
      confirmMsg = `Are you sure you want to cancel and delete this APPROVED leave?\n\n• Schedule: ${record.start_date} to ${record.end_date}\n• Type: ${record.leave_type}\n• Duration: ${daysText}\n\nYour annual quota will be restored by ${daysText}.`;
    } else if (record.status === 'hr_verified') {
      confirmMsg = `This leave request has been verified by HR.\nAre you sure you want to cancel and delete it?`;
    } else if (record.status === 'rejected') {
      confirmMsg = `Are you sure you want to delete this denied leave record from your ledger?`;
    } else {
      confirmMsg = `Are you sure you want to withdraw and delete this pending leave application?`;
    }

    if (!confirm(confirmMsg)) return;

    try {
      // 1. Attempt deletion via backend API
      let success = false;
      try {
        const res = await fetch('/api/hr/delete-leave', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ leaveId: record.id, userId: user?.id }),
        });
        const data = await res.json();
        if (data.success) {
          success = true;
        }
      } catch (apiErr) {
        console.warn('API delete-leave failed, using client fallback:', apiErr);
      }

      // 2. Direct client fallback if API was unavailable
      if (!success) {
        if (record.status === 'approved' && user?.id) {
          const { data: prof } = await supabase
            .from('user_profiles')
            .select('leaves_taken')
            .eq('id', user.id)
            .maybeSingle();

          const currentTaken = prof?.leaves_taken ?? leavesTaken ?? 0;
          const newTaken = Math.max(0, currentTaken - Number(record.days_count));

          let { error: profError } = await supabase
            .from('user_profiles')
            .update({ leaves_taken: newTaken })
            .eq('id', user.id);

          if (profError && (profError as any).code === '22P02') {
            const roundedTaken = Math.ceil(newTaken);
            await supabase
              .from('user_profiles')
              .update({ leaves_taken: roundedTaken })
              .eq('id', user.id);
          }
          setLeavesTaken(newTaken);
        }

        const { error } = await supabase.from('leave_requests').delete().eq('id', record.id);
        if (error) throw error;
      }

      // 3. Optimistic local update
      setUserHistory((prev) => prev.filter((r) => r.id !== record.id));

      if (record.status === 'approved') {
        studioToast.success(
          'Leave Cancelled & Quota Restored',
          `${Number(record.days_count) === 0.5 ? '0.5 day' : `${record.days_count} day(s)`} has been refunded to your annual leave quota.`
        );
      } else {
        studioToast.success('Leave Record Deleted', 'The leave application has been removed from your ledger.');
      }

      await refreshUserData();
      if (onSubmitted) onSubmitted();

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('archemist_leave_deleted', { detail: { id: record.id } }));
      }
    } catch (err: unknown) {
      console.error('Delete leave failed:', err);
      studioToast.error('Action Failed', (err as Error)?.message || 'Could not delete leave request');
    }
  };

  // User's live balance
  const [allocatedLeaves, setAllocatedLeaves] = useState(18);
  const [leavesTaken, setLeavesTaken] = useState(0);

  // User's previous leave history
  const [userHistory, setUserHistory] = useState<UserLeaveRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Leave Details Modal state
  const [selectedLeaveForDetails, setSelectedLeaveForDetails] = useState<LeaveRequestRecord | null>(null);
  const [isDetailsModalOpen, setIsDetailsModalOpen] = useState(false);

  useEffect(() => {
    if (isOpen && initialTab) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  const fetchDelegationsToMe = React.useCallback(async () => {
    if (!user?.id) return;
    setLoadingDelegations(true);
    try {
      const res = await fetch(`/api/hr/delegation?userId=${user.id}`);
      const data = await res.json();
      if (data.success && data.records) {
        setDelegatedToMeList(data.records);
      }
    } catch (err) {
      console.warn('Failed to load delegations to me:', err);
    } finally {
      setLoadingDelegations(false);
    }
  }, [user?.id]);

  const handleDelegationAction = async (leaveId: string, decision: 'accepted' | 'declined') => {
    if (!user?.id) return;
    setActioningDelegationId(leaveId);
    try {
      const res = await fetch('/api/hr/delegation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ leaveId, decision, userId: user.id }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error);

      studioToast.success(
        decision === 'accepted' ? 'Delegated Duties Accepted' : 'Handover Declined',
        decision === 'accepted'
          ? 'You have agreed to cover the delegated duties. HR and CEO have been notified.'
          : 'You declined to cover the delegated duties.'
      );

      await fetchDelegationsToMe();
      await refreshUserData();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('archemist_delegation_updated', { detail: { leaveId, decision } })
        );
      }
      if (onSubmitted) onSubmitted();
    } catch (err: any) {
      studioToast.error('Action Failed', err.message || 'Could not update delegation status.');
    } finally {
      setActioningDelegationId(null);
    }
  };

  useEffect(() => {
    let ignore = false;
    if (user?.id && isOpen) {
      supabase
        .from('user_profiles')
        .select('allocated_leaves_per_year, leaves_taken')
        .eq('id', user.id)
        .maybeSingle()
        .then(({ data }) => {
          if (!ignore && data) {
            setAllocatedLeaves(data.allocated_leaves_per_year ?? 18);
            setLeavesTaken(data.leaves_taken ?? 0);
          }
        });

      supabase
        .from('leave_requests')
        .select('id, leave_type, start_date, end_date, days_count, reason, status, created_at, reviewed_by')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .then(({ data }) => {
          if (!ignore && data) {
            setUserHistory(data as UserLeaveRecord[]);
          }
        });

      supabase
        .from('user_profiles')
        .select('id, full_name, department, designation')
        .neq('id', user.id)
        .order('full_name')
        .then(({ data }) => {
          if (!ignore && data) {
            setColleagues(data);
          }
        });

      fetchDelegationsToMe();

      fetch('/api/auth/log-event?mode=active')
        .then((r) => r.json())
        .then((res) => {
          if (!ignore && res?.success && Array.isArray(res.sessions)) {
            setActiveUserIds(new Set(res.sessions.map((s: any) => s.user_id).filter(Boolean)));
          }
        })
        .catch(() => {
          // active sessions indicator falls back cleanly to /api/hr/presence-check
        });
    }

    return () => {
      ignore = true;
    };
  }, [user?.id, isOpen, supabase, fetchDelegationsToMe]);

  useEffect(() => {
    const handleDelegationEvent = () => {
      if (isOpen) fetchDelegationsToMe();
    };
    window.addEventListener('archemist_delegation_updated', handleDelegationEvent);
    return () => window.removeEventListener('archemist_delegation_updated', handleDelegationEvent);
  }, [isOpen, fetchDelegationsToMe]);

  // Verify selected colleague's login & attendance presence whenever delegate or dates change
  const verifyColleaguePresence = React.useCallback(
    async (colleagueId: string, sDate: string, eDate: string, colleagueName?: string) => {
      if (!colleagueId || !sDate) {
        setPresenceCheck({ status: 'idle' });
        return { valid: false, error: 'Please select a colleague for work delegation.' };
      }
      setPresenceCheck({ status: 'checking', message: 'Verifying colleague login & attendance...' });
      try {
        const res = await fetch('/api/hr/presence-check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            delegatedPersonId: colleagueId,
            startDate: sDate,
            endDate: eDate || sDate,
            colleagueName,
          }),
        });
        const data = await res.json();
        if (data?.valid) {
          setPresenceCheck({
            status: 'valid',
            message: `${data.colleagueName || colleagueName || 'Colleague'} is logged in / present and eligible for task delegation.`,
          });
          return { valid: true, data };
        }
        const errMsg =
          data?.error ||
          `Can't delegate to ${colleagueName || 'selected employee'} as they are not present.`;
        setPresenceCheck({
          status: 'invalid',
          message: errMsg,
          reasonCode: data?.reasonCode,
        });
        return { valid: false, error: errMsg, data };
      } catch {
        setPresenceCheck({ status: 'idle' });
        return { valid: true };
      }
    },
    []
  );

  useEffect(() => {
    if (!isOpen || activeTab !== 'apply') return;
    if (!delegatedToId) {
      setPresenceCheck({ status: 'idle' });
      return;
    }
    const effectiveEnd = leaveType.startsWith('Half Day') ? startDate : endDate;
    verifyColleaguePresence(delegatedToId, startDate, effectiveEnd, delegatedToName);
  }, [isOpen, activeTab, delegatedToId, delegatedToName, startDate, endDate, leaveType, verifyColleaguePresence]);

  const refreshUserData = async () => {
    if (!user?.id) return;
    setLoadingHistory(true);
    try {
      const [balRes, histRes] = await Promise.all([
        supabase
          .from('user_profiles')
          .select('allocated_leaves_per_year, leaves_taken')
          .eq('id', user.id)
          .maybeSingle(),
        supabase
          .from('leave_requests')
          .select('id, leave_type, start_date, end_date, days_count, reason, status, created_at, reviewed_by')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false }),
      ]);

      if (balRes.data) {
        setAllocatedLeaves(balRes.data.allocated_leaves_per_year ?? 18);
        setLeavesTaken(balRes.data.leaves_taken ?? 0);
      }
      if (histRes.data) {
        setUserHistory(histRes.data as UserLeaveRecord[]);
      }
      fetchDelegationsToMe();
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleLeaveTypeChange = (val: string) => {
    setLeaveType(val);
    if (val.startsWith('Half Day')) {
      setEndDate(startDate);
      setDaysCount(0.5);
    } else {
      setDaysCount(calculateDays(startDate, endDate));
    }
  };

  const handleStartDateChange = (val: string) => {
    setStartDate(val);
    if (leaveType.startsWith('Half Day')) {
      setEndDate(val);
      setDaysCount(0.5);
    } else if (new Date(endDate) < new Date(val)) {
      setEndDate(val);
      setDaysCount(1);
    } else {
      setDaysCount(calculateDays(val, endDate));
    }
  };

  const handleEndDateChange = (val: string) => {
    if (leaveType.startsWith('Half Day')) {
      setEndDate(startDate);
      setDaysCount(0.5);
      return;
    }
    setEndDate(val);
    setDaysCount(calculateDays(startDate, val));
  };

  const remainingBalance = allocatedLeaves - leavesTaken;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.id) return;

    if (new Date(endDate) < new Date(startDate)) {
      studioToast.error('Invalid Dates', 'End date cannot be prior to start date.');
      return;
    }

    if (daysCount > remainingBalance) {
      studioToast.error('Quota Exceeded', `You have ${remainingBalance} days remaining in your annual quota.`);
      return;
    }

    if (!delegatedToId) {
      studioToast.error('Delegation Required', 'Please select a colleague to hand over and delegate your duties while on leave.');
      return;
    }

    if (!delegationNotes.trim()) {
      studioToast.error('Handover Plan Required', 'Please specify the project handover plan and delegated duties for your colleague.');
      return;
    }

    setSubmitting(true);
    try {
      const isHalfDay = leaveType.startsWith('Half Day');
      const finalDays = isHalfDay ? 0.5 : Number(daysCount);
      const finalEnd = isHalfDay ? startDate : endDate;

      // Authoritative Login & Attendance Presence Gate
      const presence = await verifyColleaguePresence(
        delegatedToId,
        startDate,
        finalEnd,
        delegatedToName
      );
      if (!presence.valid) {
        studioToast.error(
          "Can't Delegate Leave Tasks",
          presence.error ||
            `Can't delegate to ${delegatedToName || 'that employee'} as they are not present.`
        );
        setSubmitting(false);
        return;
      }

      const payloadReason = formatReasonWithDelegation(reason.trim(), {
        toId: delegatedToId,
        toName: delegatedToName,
        notes: delegationNotes.trim(),
        status: 'pending',
        delegationVerified: true,
      });

      if (editingRecordId) {
        let { error } = await supabase
          .from('leave_requests')
          .update({
            leave_type: leaveType,
            start_date: startDate,
            end_date: finalEnd,
            days_count: finalDays,
            reason: payloadReason,
            delegated_to_id: delegatedToId,
            delegated_person_id: delegatedToId,
            delegated_to_name: delegatedToName,
            delegation_notes: delegationNotes.trim(),
            delegation_status: 'pending',
            delegation_verified: true,
          })
          .eq('id', editingRecordId);

        if (error) {
          const fallbackRes = await supabase
            .from('leave_requests')
            .update({
              leave_type: leaveType,
              start_date: startDate,
              end_date: finalEnd,
              days_count: typeof finalDays === 'number' && Number.isInteger(finalDays) ? finalDays : 1,
              reason: payloadReason,
            })
            .eq('id', editingRecordId);
          error = fallbackRes.error;
        }

        if (error) throw error;

        studioToast.success(
          'Application Updated',
          `Leave request #${editingRecordId.slice(0, 8)} successfully updated with handover to ${delegatedToName}.`
        );
        setEditingRecordId(null);
      } else {
        let { error } = await supabase.from('leave_requests').insert({
          user_id: user.id,
          leave_type: leaveType,
          start_date: startDate,
          end_date: finalEnd,
          days_count: finalDays,
          reason: payloadReason,
          status: 'pending',
          delegated_to_id: delegatedToId,
          delegated_person_id: delegatedToId,
          delegated_to_name: delegatedToName,
          delegation_notes: delegationNotes.trim(),
          delegation_status: 'pending',
          delegation_verified: true,
        });

        // Graceful fallback if delegation columns not yet migrated
        if (error) {
          const fallbackRes = await supabase.from('leave_requests').insert({
            user_id: user.id,
            leave_type: leaveType,
            start_date: startDate,
            end_date: finalEnd,
            days_count: typeof finalDays === 'number' && Number.isInteger(finalDays) ? finalDays : 1,
            reason: payloadReason,
            status: 'pending',
          });
          error = fallbackRes.error;
        }

        if (error) throw error;

        studioToast.success(
          'Leave Application Submitted',
          `Request for ${isHalfDay ? '0.5 day (Half Day)' : `${daysCount} ${daysCount === 1 ? 'day' : 'days'}`} submitted. Duties delegated to ${delegatedToName} for acceptance.`
        );
      }

      setReason('');
      setDelegatedToId('');
      setDelegatedToName('');
      setDelegationNotes('');
      await refreshUserData();
      setActiveTab('history');
      if (onSubmitted) onSubmitted();
    } catch (err: unknown) {
      const msg = (err as { message?: string })?.message || 'Could not submit leave application';
      studioToast.error('Submission Failed', msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <>
      <div className="fixed inset-0 z-50 bg-[#053229]/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
        <div className="bg-white border border-[#A78D78]/30 rounded-3xl w-full max-w-2xl max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">

          {/* Header */}
          <div className="px-6 py-4 bg-gradient-to-r from-[#053229] to-[#074337] text-[#E1D4C2] flex items-center justify-between shrink-0 border-b border-[#A78D78]/20">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-[#72B0AB]/20 border border-[#72B0AB]/40 text-[#72B0AB] rounded-xl shadow-xs">
                <CalendarDays className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-base text-[#E1D4C2]">
                    My Leave Portal & Record Ledger
                  </h3>
                  <span className="px-2 py-0.2 rounded-full text-[9px] font-mono font-bold bg-[#72B0AB]/20 text-[#BCDDDC] border border-[#72B0AB]/30 uppercase">
                    Personal Record
                  </span>
                </div>
                <p className="text-[11px] text-[#A78D78]">
                  Personal leave history, live annual balance & executive CEO / HR sign-off ledger
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 rounded-xl hover:bg-[#355E58]/50 text-[#E1D4C2] transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-6 space-y-4 overflow-y-auto flex-1">
            {/* Live Leave Balance Metric Card */}
            <div className="bg-[#FAF8F5] border border-[#A78D78]/25 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
              <div>
                <span className="text-[10px] font-mono uppercase font-bold text-[#355E58] block">
                  Available Annual Leave Quota
                </span>
                <div className="text-2xl font-black text-[#053229] mt-0.5">
                  {remainingBalance}{' '}
                  <span className="text-xs font-semibold text-[#355E58]">Days Remaining</span>
                </div>
              </div>
              <div className="flex items-center gap-4 text-xs font-mono text-[#355E58]">
                <div className="bg-white px-3 py-1.5 rounded-xl border border-[#A78D78]/20">
                  <span className="text-[#A78D78] block text-[9px] uppercase font-bold">Allocated</span>
                  <span className="font-bold text-[#053229]">{allocatedLeaves} days</span>
                </div>
                <div className="bg-white px-3 py-1.5 rounded-xl border border-[#A78D78]/20">
                  <span className="text-[#A78D78] block text-[9px] uppercase font-bold">Utilized</span>
                  <span className="font-bold text-emerald-800">{leavesTaken} days</span>
                </div>
              </div>
            </div>

            {/* Tab Toggle: My Leave Records Ledger vs Apply for Leave vs Delegated Duties */}
            <div className="flex items-center gap-2 border-b border-[#A78D78]/20 pb-2 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('history');
                  refreshUserData();
                }}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                  activeTab === 'history'
                    ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
                    : 'text-[#355E58] hover:bg-[#FAF8F5]'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                <span>My Leave Ledger ({userHistory.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('apply')}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                  activeTab === 'apply'
                    ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
                    : 'text-[#355E58] hover:bg-[#FAF8F5]'
                }`}
              >
                <CalendarDays className="w-3.5 h-3.5" />
                <span>Apply for Leave</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('delegated');
                  fetchDelegationsToMe();
                }}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer relative ${
                  activeTab === 'delegated'
                    ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
                    : 'text-[#355E58] hover:bg-[#FAF8F5]'
                }`}
              >
                <Shield className="w-3.5 h-3.5 text-[#72B0AB]" />
                <span>Delegated to Me</span>
                {delegatedToMeList.filter((d) => d.delegation?.delegation_status === 'pending').length > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full text-[9px] font-mono font-bold bg-amber-500 text-white animate-pulse">
                    {delegatedToMeList.filter((d) => d.delegation?.delegation_status === 'pending').length}
                  </span>
                )}
              </button>
            </div>

            {activeTab === 'apply' ? (
              <form onSubmit={handleSubmit} className="space-y-4">
                {editingRecordId ? (
                  <div className="p-3 bg-amber-50 rounded-xl border border-amber-300 flex items-center justify-between text-xs text-amber-900 font-mono">
                    <div className="flex items-center gap-2">
                      <Edit2 className="w-4 h-4 text-amber-700 shrink-0" />
                      <span>
                        Editing Application: <strong>#{editingRecordId.slice(0, 8)}</strong> (Pending)
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleCancelEdit}
                      className="px-2.5 py-1 text-[11px] font-bold bg-amber-200/70 hover:bg-amber-200 text-amber-950 rounded-lg cursor-pointer"
                    >
                      Cancel Edit
                    </button>
                  </div>
                ) : (
                  <div className="p-3 bg-emerald-50/80 rounded-xl border border-emerald-300/80 text-xs text-emerald-950 flex items-start gap-2.5 leading-relaxed">
                    <Shield className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                    <div>
                      <strong>Mandatory Delegation Gate:</strong> No leave request will be accepted or escalated to the CEO until the colleague you tag accepts the delegated responsibilities.
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">
                      Leave Category
                    </label>
                    <select
                      value={leaveType}
                      onChange={(e) => handleLeaveTypeChange(e.target.value)}
                      className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] focus:outline-none focus:ring-1 focus:ring-[#72B0AB]"
                    >
                      <option value="Casual Leave">Casual Leave</option>
                      <option value="Half Day (First Half)">Half Day (First Half &bull; 0.5d)</option>
                      <option value="Half Day (Second Half)">Half Day (Second Half &bull; 0.5d)</option>
                      <option value="Sick Leave">Sick Leave</option>
                      <option value="Privilege Leave">Privilege Leave</option>
                      <option value="Bereavement Leave">Bereavement Leave</option>
                      <option value="Compensatory Off">Compensatory Off</option>
                      <option value="Unpaid Leave">Unpaid Leave</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">
                      Duration (Days)
                    </label>
                    <input
                      type="number"
                      min={0.5}
                      step={0.5}
                      required
                      readOnly={leaveType.startsWith('Half Day')}
                      value={daysCount}
                      onChange={(e) => setDaysCount(Number(e.target.value))}
                      className={`w-full px-3 py-2 font-mono bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] focus:outline-none ${
                        leaveType.startsWith('Half Day') ? 'bg-amber-50/60 cursor-not-allowed text-amber-900 font-extrabold' : ''
                      }`}
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">
                      Start Date
                    </label>
                    <input
                      type="date"
                      required
                      value={startDate}
                      onChange={(e) => handleStartDateChange(e.target.value)}
                      className="w-full px-3 py-2 font-mono bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">
                      End Date
                    </label>
                    <input
                      type="date"
                      required
                      disabled={leaveType.startsWith('Half Day')}
                      value={leaveType.startsWith('Half Day') ? startDate : endDate}
                      onChange={(e) => handleEndDateChange(e.target.value)}
                      className={`w-full px-3 py-2 font-mono bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] focus:outline-none ${
                        leaveType.startsWith('Half Day') ? 'bg-zinc-100/80 cursor-not-allowed opacity-75' : ''
                      }`}
                    />
                  </div>
                </div>

                {/* Handover & Work Delegation Gate (Mandatory) */}
                <div className="p-4 bg-emerald-50/60 border border-emerald-300/80 rounded-2xl space-y-3">
                  <div className="flex items-center gap-2">
                    <Shield className="w-4 h-4 text-emerald-800 shrink-0" />
                    <div>
                      <h4 className="text-xs font-bold text-emerald-950 uppercase tracking-wide">
                        Tag Colleague for Work Delegation <span className="text-rose-600">*</span>
                      </h4>
                      <p className="text-[11px] text-emerald-800">
                        Tag the team member who will cover your drawings, meetings, or site tasks.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">
                        Delegate Work To Colleague <span className="text-rose-600">*</span>
                      </label>
                      <select
                        required
                        value={delegatedToId}
                        onChange={(e) => {
                          const cId = e.target.value;
                          setDelegatedToId(cId);
                          const found = colleagues.find((c) => c.id === cId);
                          setDelegatedToName(found?.full_name || '');
                        }}
                        className="w-full px-3 py-2 bg-white border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] focus:outline-none focus:ring-1 focus:ring-[#72B0AB]"
                      >
                        <option value="">-- Select Colleague to Cover Duties --</option>
                        {colleagues.map((c) => {
                          const isOnlineNow = activeUserIds.has(c.id) || onlineUserIds.includes(c.id);
                          return (
                            <option key={c.id} value={c.id}>
                              {isOnlineNow ? '●' : '○'} {c.full_name} ({c.department || 'Studio'}
                              {c.designation ? ` • ${c.designation}` : ''}) —{' '}
                              {isOnlineNow ? 'Logged In / Present' : 'Not Logged In'}
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    <div>
                      <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">
                        Presence &amp; Delegation Gate
                      </label>
                      {presenceCheck.status === 'checking' ? (
                        <div className="px-3 py-2 bg-white border border-sky-200 rounded-xl text-xs font-mono font-bold text-sky-700 flex items-center gap-1.5">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-600" />
                          <span>Checking Login &amp; Presence...</span>
                        </div>
                      ) : presenceCheck.status === 'invalid' ? (
                        <div className="px-3 py-2 bg-rose-50 border border-rose-300 rounded-xl text-xs font-mono font-bold text-rose-700 flex items-center gap-1.5">
                          <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                          <span>Blocked &bull; Colleague Not Present</span>
                        </div>
                      ) : presenceCheck.status === 'valid' ? (
                        <div className="px-3 py-2 bg-emerald-100/80 border border-emerald-300 rounded-xl text-xs font-mono font-bold text-emerald-800 flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>Present &bull; Awaiting Colleague Approval</span>
                        </div>
                      ) : (
                        <div className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono font-bold text-amber-800 flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-amber-600 animate-pulse" />
                          <span>Awaiting Colleague Sign-off</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {presenceCheck.status === 'invalid' && presenceCheck.message && (
                    <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 text-xs font-semibold flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <span>{presenceCheck.message}</span>
                    </div>
                  )}

                  {presenceCheck.status === 'valid' && presenceCheck.message && (
                    <div className="p-2 rounded-xl bg-emerald-100/60 border border-emerald-300 text-emerald-900 text-[11px] font-semibold flex items-center gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                      <span>{presenceCheck.message}</span>
                    </div>
                  )}

                  <div>
                    <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">
                      Project Handover &amp; Delegated Duties Plan <span className="text-rose-600">*</span>
                    </label>
                    <textarea
                      rows={2}
                      required
                      placeholder="Specify exact drawings, site checks, client meetings, or vendor calls delegated to your colleague..."
                      value={delegationNotes}
                      onChange={(e) => setDelegationNotes(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none focus:ring-1 focus:ring-[#72B0AB]"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">
                    Personal Reason for Leave <span className="text-rose-600">*</span>
                  </label>
                  <textarea
                    rows={2}
                    required
                    placeholder="e.g. Family function travel, doctor appointment, personal emergency..."
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                  />
                </div>

                <div className="pt-3 flex items-center justify-end gap-2 border-t border-[#A78D78]/20">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#355E58] hover:bg-[#FAF8F5] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting || presenceCheck.status === 'invalid' || presenceCheck.status === 'checking'}
                    className="px-5 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin text-[#72B0AB]" />
                        <span>{editingRecordId ? 'Saving Changes...' : 'Sending Request...'}</span>
                      </>
                    ) : (
                      <>
                        <Send className="w-4 h-4 text-[#72B0AB]" />
                        <span>{editingRecordId ? 'Save Changes & Update Application' : 'Submit Request to Colleague & HR'}</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            ) : activeTab === 'history' ? (
              /* MY LEAVE RECORDS LEDGER TAB */
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-[#355E58]">
                  <span>
                    Official Record &bull; Double-click any record to view detailed dossier
                  </span>
                  <span className="font-mono text-[10px] text-[#A78D78]">
                    {userHistory.length} Total Applications
                  </span>
                </div>

                <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
                  {loadingHistory ? (
                    <div className="py-12 flex items-center justify-center text-xs text-[#355E58]">
                      <Clock className="w-4 h-4 animate-spin mr-2 text-[#72B0AB]" /> Synchronizing personal records...
                    </div>
                  ) : userHistory.length === 0 ? (
                    <div className="py-12 text-center text-xs text-[#355E58] border border-dashed border-[#A78D78]/30 rounded-2xl p-6">
                      <FileText className="w-7 h-7 mx-auto mb-2 text-[#A78D78]/50" />
                      <p className="font-bold text-[#053229]">No leave records found</p>
                      <p className="text-[11px] text-[#355E58] mt-1">
                        Switch to &quot;Apply for Leave&quot; above to log your first application.
                      </p>
                    </div>
                  ) : (
                    userHistory.map((item) => {
                      const isApproved = item.status === 'approved';
                      const isRejected = item.status === 'rejected';

                      return (
                        <div
                          key={item.id}
                          onDoubleClick={() => {
                            setSelectedLeaveForDetails({
                              ...item,
                              user_id: user?.id || '',
                              user: {
                                full_name: user?.full_name,
                                email: user?.email,
                                department: user?.department,
                                designation: user?.designation,
                                allocated_leaves_per_year: allocatedLeaves,
                                leaves_taken: leavesTaken,
                              },
                            });
                            setIsDetailsModalOpen(true);
                          }}
                          className="p-3.5 rounded-2xl border border-[#A78D78]/25 bg-[#FAF8F5] hover:bg-white hover:border-[#72B0AB]/50 transition-all shadow-2xs flex flex-col gap-2 cursor-pointer group"
                          title="Double-click to view complete dossier"
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-xs text-[#053229] group-hover:text-[#355E58]">
                                {item.leave_type}
                              </span>
                              <span className="font-mono text-[11px] text-[#355E58] font-bold">
                                {Number(item.days_count) === 0.5 ? 'Half Day (0.5d)' : `${item.days_count} ${item.days_count === 1 ? 'day' : 'days'}`}
                              </span>
                            </div>

                            {/* Status Badges */}
                            {isApproved ? (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                Approved by CEO
                              </span>
                            ) : isRejected ? (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-800 border border-red-300">
                                <XCircle className="w-3.5 h-3.5 text-red-600" />
                                Denied
                              </span>
                            ) : item.status === 'hr_verified' ? (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-cyan-100 text-cyan-800 border border-cyan-300">
                                <Check className="w-3.5 h-3.5 text-cyan-600" />
                                HR Verified &bull; Pending CEO
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                                <Clock className="w-3.5 h-3.5 text-amber-600 animate-pulse" />
                                Pending HR Verification
                              </span>
                            )}
                          </div>

                          {/* Delegation Acceptance Pill */}
                          {(() => {
                            const del = extractDelegationInfo(item);
                            if (!del.delegated_to_name) return null;
                            return (
                              <div className="flex items-center gap-1.5 text-[10px] font-mono">
                                <span className="text-[#A78D78] font-bold">Handover Colleague:</span>
                                {del.delegation_status === 'accepted' ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                                    <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                    Duties Accepted by {del.delegated_to_name}
                                  </span>
                                ) : del.delegation_status === 'declined' ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-bold bg-rose-100 text-rose-800 border border-rose-300">
                                    <XCircle className="w-3 h-3 text-rose-600" />
                                    Handover Declined by {del.delegated_to_name}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-bold bg-amber-100 text-amber-800 border border-amber-300">
                                    <Clock className="w-3 h-3 text-amber-600 animate-pulse" />
                                    Awaiting {del.delegated_to_name} Acceptance
                                  </span>
                                )}
                              </div>
                            );
                          })()}

                          <div className="text-[11px] font-mono text-[#355E58] flex items-center justify-between">
                            <div>
                              <strong>Schedule:</strong> {item.start_date} &rarr; {item.end_date}
                            </div>
                            <div className="text-[#A78D78] text-[10px]">
                              Applied {new Date(item.created_at).toLocaleDateString([], { dateStyle: 'medium' })}
                            </div>
                          </div>

                          <div className="text-xs text-[#355E58] bg-white p-2.5 rounded-xl border border-[#A78D78]/20 leading-relaxed">
                            <p className="line-clamp-2">{getCleanReason(item.reason)}</p>
                          </div>

                          <div className="flex items-center justify-between pt-1 border-t border-[#A78D78]/15 text-[10px]">
                            <span className="text-[#A78D78] font-mono">
                              Audit Record ID: {item.id.slice(0, 8)}...
                            </span>
                            <div className="flex items-center gap-1.5 sm:gap-2">
                              {item.status === 'pending' && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleStartEdit(item);
                                  }}
                                  className="px-2 py-0.5 text-[10px] font-bold text-[#053229] hover:bg-white rounded-lg border border-[#A78D78]/30 transition-all flex items-center gap-1 cursor-pointer"
                                  title="Edit pending application"
                                >
                                  <Edit2 className="w-3 h-3 text-[#72B0AB]" />
                                  <span>Edit</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDeleteLeave(item);
                                }}
                                className="px-2 py-0.5 text-[10px] font-bold text-red-700 hover:text-white hover:bg-red-600 rounded-lg border border-red-200 transition-all flex items-center gap-1 cursor-pointer shadow-2xs"
                                title={
                                  item.status === 'approved'
                                    ? 'Cancel approved leave and restore quota balance'
                                    : item.status === 'hr_verified'
                                    ? 'Cancel HR-verified leave request'
                                    : item.status === 'rejected'
                                    ? 'Delete denied leave record'
                                    : 'Withdraw and delete pending application'
                                }
                              >
                                <Trash2 className="w-3 h-3 text-red-500 hover:text-white" />
                                <span>
                                  {item.status === 'approved'
                                    ? 'Cancel & Restore'
                                    : item.status === 'pending'
                                    ? 'Withdraw'
                                    : item.status === 'hr_verified'
                                    ? 'Cancel Request'
                                    : 'Delete'}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedLeaveForDetails({
                                    ...item,
                                    user_id: user?.id || '',
                                    user: {
                                      full_name: user?.full_name,
                                      email: user?.email,
                                      department: user?.department,
                                      designation: user?.designation,
                                      allocated_leaves_per_year: allocatedLeaves,
                                      leaves_taken: leavesTaken,
                                    },
                                  });
                                  setIsDetailsModalOpen(true);
                                }}
                                className="text-[#053229] font-bold hover:underline flex items-center gap-1 cursor-pointer ml-1 text-[10px] sm:text-xs"
                              >
                                <span>View Dossier</span>
                                <ExternalLink className="w-3 h-3 text-[#72B0AB]" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="pt-3 border-t border-[#A78D78]/20 flex items-center justify-between">
                  <div className="text-[11px] text-[#355E58] flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Synchronized with central HR compliance records</span>
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 bg-[#053229] text-[#E1D4C2] rounded-xl text-xs font-bold hover:bg-[#355E58] transition-colors cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            ) : (
              /* DELEGATED DUTIES TO ME TAB */
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-[#355E58]">
                  <span>
                    Duties & Tasks Handed Over to You by Absent Colleagues
                  </span>
                  <span className="font-mono text-[10px] text-[#A78D78]">
                    {delegatedToMeList.length} Total Handover Requests
                  </span>
                </div>

                <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
                  {loadingDelegations ? (
                    <div className="py-12 flex items-center justify-center text-xs text-[#355E58]">
                      <Clock className="w-4 h-4 animate-spin mr-2 text-[#72B0AB]" /> Loading delegated duties...
                    </div>
                  ) : delegatedToMeList.length === 0 ? (
                    <div className="py-12 text-center text-xs text-[#355E58] border border-dashed border-[#A78D78]/30 rounded-2xl p-6">
                      <Shield className="w-7 h-7 mx-auto mb-2 text-[#A78D78]/50" />
                      <p className="font-bold text-[#053229]">No delegated duties assigned</p>
                      <p className="text-[11px] text-[#355E58] mt-1">
                        When a colleague takes leave and tags you to cover their responsibilities, their handover requests will appear here.
                      </p>
                    </div>
                  ) : (
                    delegatedToMeList.map((item) => {
                      const isPending = item.delegation?.delegation_status === 'pending';
                      const isAccepted = item.delegation?.delegation_status === 'accepted';
                      const isDeclined = item.delegation?.delegation_status === 'declined';
                      const isActioning = actioningDelegationId === item.id;

                      return (
                        <div
                          key={item.id}
                          className="p-4 rounded-2xl border border-sky-200 bg-sky-50/50 hover:bg-sky-50 transition-all shadow-2xs space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-2">
                                <span className="font-black text-xs text-sky-950">
                                  {item.user?.full_name || 'Studio Colleague'}
                                </span>
                                <span className="px-2 py-0.2 rounded-md bg-white border border-sky-300 text-[10px] font-mono font-bold text-sky-800">
                                  {item.user?.department || 'Studio'}
                                </span>
                              </div>
                              <p className="text-[11px] text-sky-800 font-mono">
                                Taking <strong>{item.leave_type}</strong> from {item.start_date} to {item.end_date} ({item.days_count}d)
                              </p>
                            </div>

                            {/* Status badge */}
                            {isAccepted ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 shrink-0">
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                You Accepted Handover
                              </span>
                            ) : isDeclined ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-300 shrink-0">
                                <XCircle className="w-3.5 h-3.5 text-rose-600" />
                                You Declined
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300 animate-pulse shrink-0">
                                <Clock className="w-3.5 h-3.5 text-amber-600" />
                                Awaiting Your Acceptance
                              </span>
                            )}
                          </div>

                          {/* Handover Plan Notes */}
                          <div className="p-3 bg-white border border-sky-200 rounded-xl space-y-1">
                            <span className="text-[10px] font-mono uppercase font-bold text-sky-900 block">
                              Delegated Tasks &amp; Handover Responsibilities:
                            </span>
                            <p className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
                              {item.delegation?.delegation_notes || item.clean_reason || item.reason}
                            </p>
                          </div>

                          {/* Accept / Decline Action Buttons if Pending */}
                          {isPending && (
                            <div className="pt-2 border-t border-sky-200 flex items-center justify-between gap-3">
                              <span className="text-[10px] text-sky-800 font-semibold">
                                Accept to confirm that you will cover this colleague&apos;s duties.
                              </span>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={isActioning}
                                  onClick={() => handleDelegationAction(item.id, 'declined')}
                                  className="px-3 py-1.5 rounded-xl border border-rose-300 bg-white hover:bg-rose-50 text-rose-700 text-xs font-bold transition-all flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                >
                                  <X className="w-3.5 h-3.5" />
                                  <span>Decline</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isActioning}
                                  onClick={() => handleDelegationAction(item.id, 'accepted')}
                                  className="px-4 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                                >
                                  {isActioning ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />
                                  ) : (
                                    <Check className="w-3.5 h-3.5 text-emerald-200" />
                                  )}
                                  <span>Accept Handover</span>
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="pt-3 border-t border-[#A78D78]/20 flex items-center justify-between">
                  <div className="text-[11px] text-[#355E58] flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Duties accepted here automatically update in your personal schedule calendar</span>
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 bg-[#053229] text-[#E1D4C2] rounded-xl text-xs font-bold hover:bg-[#355E58] transition-colors cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            )}
          </div>

        </div>
      </div>

      {/* Nested Full Details Modal */}
      <LeaveDetailsModal
        isOpen={isDetailsModalOpen}
        leave={selectedLeaveForDetails}
        onClose={() => {
          setIsDetailsModalOpen(false);
          setSelectedLeaveForDetails(null);
        }}
        onLeaveDeleted={(deletedId) => {
          setIsDetailsModalOpen(false);
          setSelectedLeaveForDetails(null);
          setUserHistory((prev) => prev.filter((r) => r.id !== deletedId));
          refreshUserData();
          if (onSubmitted) onSubmitted();
        }}
      />
    </>
  );
}