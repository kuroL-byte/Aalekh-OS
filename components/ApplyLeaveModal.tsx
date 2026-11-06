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
  ExternalLink,
  Info,
  Edit2,
  Trash2
} from 'lucide-react';
import LeaveDetailsModal, { LeaveRequestRecord } from './LeaveDetailsModal';

interface ApplyLeaveModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmitted?: () => void;
  initialTab?: 'apply' | 'history';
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
  const { user } = useAuth();
  const supabase = createClient();

  const [activeTab, setActiveTab] = useState<'apply' | 'history'>(initialTab);
  const [leaveType, setLeaveType] = useState('Casual Leave');
  const [startDate, setStartDate] = useState(new Date().toISOString().split('T')[0]);
  const [endDate, setEndDate] = useState(new Date().toISOString().split('T')[0]);
  const [daysCount, setDaysCount] = useState(1);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);

  const handleStartEdit = (record: UserLeaveRecord) => {
    setEditingRecordId(record.id);
    setLeaveType(record.leave_type);
    setStartDate(record.start_date);
    setEndDate(record.end_date);
    setDaysCount(Number(record.days_count));
    setReason(record.reason || '');
    setActiveTab('apply');
  };

  const handleCancelEdit = () => {
    setEditingRecordId(null);
    setLeaveType('Casual Leave');
    setStartDate(new Date().toISOString().split('T')[0]);
    setEndDate(new Date().toISOString().split('T')[0]);
    setDaysCount(1);
    setReason('');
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
    }

    return () => {
      ignore = true;
    };
  }, [user?.id, isOpen, supabase]);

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

    setSubmitting(true);
    try {
      const isHalfDay = leaveType.startsWith('Half Day');
      const finalDays = isHalfDay ? 0.5 : Number(daysCount);
      const finalEnd = isHalfDay ? startDate : endDate;

      if (editingRecordId) {
        let { error } = await supabase
          .from('leave_requests')
          .update({
            leave_type: leaveType,
            start_date: startDate,
            end_date: finalEnd,
            days_count: finalDays,
            reason: reason.trim(),
          })
          .eq('id', editingRecordId);

        if (error && (error as any).code === '22P02') {
          const fallbackRes = await supabase
            .from('leave_requests')
            .update({
              leave_type: leaveType,
              start_date: startDate,
              end_date: finalEnd,
              days_count: 1,
              reason: `[Half Day Request - 0.5d] ${reason.trim()}`,
            })
            .eq('id', editingRecordId);
          error = fallbackRes.error;
        }

        if (error) throw error;

        studioToast.success(
          'Application Updated',
          `Leave request #${editingRecordId.slice(0, 8)} successfully updated.`
        );
        setEditingRecordId(null);
      } else {
        let { error } = await supabase.from('leave_requests').insert({
          user_id: user.id,
          leave_type: leaveType,
          start_date: startDate,
          end_date: finalEnd,
          days_count: finalDays,
          reason: reason.trim(),
          status: 'pending',
        });

        // Graceful fallback for integer schema prior to SQL migration
        if (error && (error as any).code === '22P02') {
          const fallbackRes = await supabase.from('leave_requests').insert({
            user_id: user.id,
            leave_type: leaveType,
            start_date: startDate,
            end_date: finalEnd,
            days_count: 1,
            reason: `[Half Day Request - 0.5d] ${reason.trim()}`,
            status: 'pending',
          });
          error = fallbackRes.error;
        }

        if (error) throw error;

        studioToast.success(
          'Leave Application Submitted',
          `Request for ${isHalfDay ? '0.5 day (Half Day)' : `${daysCount} ${daysCount === 1 ? 'day' : 'days'}`} sent to CEO & HR for approval.`
        );
      }

      setReason('');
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
        <div className="bg-white border border-[#A78D78]/30 rounded-3xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">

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

            {/* Tab Toggle: My Leave Records Ledger vs Apply for Leave */}
            <div className="flex items-center gap-2 border-b border-[#A78D78]/20 pb-2">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('history');
                  refreshUserData();
                }}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${activeTab === 'history'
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
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${activeTab === 'apply'
                    ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
                    : 'text-[#355E58] hover:bg-[#FAF8F5]'
                  }`}
              >
                <CalendarDays className="w-3.5 h-3.5" />
                <span>Apply for Leave</span>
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
                  <div className="p-3 bg-amber-50/70 rounded-xl border border-amber-200/60 text-xs text-amber-900 flex items-start gap-2">
                    <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      Your leave application will be routed directly to both the Chief Executive Officer and HR Leadership for approval. Either authority can review and approve your request.
                    </span>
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
                      className={`w-full px-3 py-2 font-mono bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] focus:outline-none ${leaveType.startsWith('Half Day') ? 'bg-amber-50/60 cursor-not-allowed text-amber-900 font-extrabold' : ''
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
                      className={`w-full px-3 py-2 font-mono bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] focus:outline-none ${leaveType.startsWith('Half Day') ? 'bg-zinc-100/80 cursor-not-allowed opacity-75' : ''
                        }`}
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">
                    Reason & Project Handover Plan
                  </label>
                  <textarea
                    rows={3}
                    required
                    placeholder="e.g. Travel for family commitment; drawing revisions and site sync handed over to Aman Jain..."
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
                    disabled={submitting}
                    className="px-5 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin text-[#72B0AB]" />
                        <span>{editingRecordId ? 'Saving Changes...' : 'Sending Request...'}</span>
                      </>
                    ) : (
                      <>
                        <Send className="w-4 h-4 text-[#72B0AB]" />
                        <span>{editingRecordId ? 'Save Changes & Update Application' : 'Submit Request to CEO & HR'}</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            ) : (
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

                          <div className="text-[11px] font-mono text-[#355E58] flex items-center justify-between">
                            <div>
                              <strong>Schedule:</strong> {item.start_date} &rarr; {item.end_date}
                            </div>
                            <div className="text-[#A78D78] text-[10px]">
                              Applied {new Date(item.created_at).toLocaleDateString([], { dateStyle: 'medium' })}
                            </div>
                          </div>

                          <div className="text-xs text-[#355E58] bg-white p-2.5 rounded-xl border border-[#A78D78]/20 leading-relaxed">
                            <p className="line-clamp-2">{item.reason}</p>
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