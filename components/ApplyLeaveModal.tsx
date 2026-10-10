'use client';

import React, { useState, useEffect } from 'react';
import { createClient } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';
import { studioToast } from '@/lib/toast';
import { CalendarDays, X, Loader2, Clock, CheckCircle2 } from 'lucide-react';

interface ApplyLeaveModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmitted?: () => void;
}

export default function ApplyLeaveModal({ isOpen, onClose, onSubmitted }: ApplyLeaveModalProps) {
  const { user } = useAuth();
  const supabase = createClient();

  const [leaveType, setLeaveType] = useState('Casual Leave');
  const [startDate, setStartDate] = useState(new Date().toISOString().split('T')[0]);
  const [endDate, setEndDate] = useState(new Date().toISOString().split('T')[0]);
  const [daysCount, setDaysCount] = useState(1);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // User's live balance
  const [allocatedLeaves, setAllocatedLeaves] = useState(18);
  const [leavesTaken, setLeavesTaken] = useState(0);

  useEffect(() => {
    if (user?.id) {
      loadUserLeaveBalance();
    }
  }, [user?.id]);

  // Auto-calculate days when dates change
  useEffect(() => {
    if (startDate && endDate) {
      const start = new Date(startDate);
      const end = new Date(endDate);
      const diffTime = end.getTime() - start.getTime();
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
      setDaysCount(diffDays > 0 ? diffDays : 1);
    }
  }, [startDate, endDate]);

  const loadUserLeaveBalance = async () => {
    if (!user?.id) return;
    const { data } = await supabase
      .from('user_profiles')
      .select('allocated_leaves_per_year, leaves_taken')
      .eq('id', user.id)
      .maybeSingle();

    if (data) {
      setAllocatedLeaves(data.allocated_leaves_per_year ?? 18);
      setLeavesTaken(data.leaves_taken ?? 0);
    }
  };

  const remainingBalance = allocatedLeaves - leavesTaken;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.id) return;

    if (daysCount > remainingBalance) {
      studioToast.error('Quota Exceeded', `You have ${remainingBalance} days remaining in your annual quota.`);
      return;
    }

    setSubmitting(true);
    try {
      const { error } = await supabase.from('leave_requests').insert({
        user_id: user.id,
        leave_type: leaveType,
        start_date: startDate,
        end_date: endDate,
        days_count: Number(daysCount),
        reason: reason.trim(),
        status: 'pending',
      });

      if (error) throw error;

      studioToast.success(
        'Leave Application Submitted',
        `Request for ${daysCount} ${daysCount === 1 ? 'day' : 'days'} sent to HR for governance sign-off.`
      );

      setReason('');
      onClose();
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
    <div className="fixed inset-0 z-50 bg-[#053229]/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-[#A78D78]/30 rounded-3xl w-full max-w-md p-6 shadow-2xl space-y-4">
        
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#A78D78]/20 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-[#053229] text-[#E1D4C2] rounded-xl shadow-xs">
              <CalendarDays className="w-5 h-5 text-[#72B0AB]" />
            </div>
            <div>
              <h3 className="font-bold text-[#053229] text-base">Apply for Studio Leave</h3>
              <p className="text-[11px] text-[#355E58]">Submitted to People & Culture (HR)</p>
            </div>
          </div>
          <button onClick={onClose} className="text-[#355E58] hover:text-[#053229] cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Live Leave Balance Card */}
        <div className="bg-[#FAF8F5] border border-[#A78D78]/25 rounded-2xl p-3.5 flex items-center justify-between">
          <div>
            <span className="text-[10px] font-mono uppercase font-bold text-[#355E58] block">
              Available Leave Quota
            </span>
            <div className="text-xl font-black text-[#053229]">
              {remainingBalance} <span className="text-xs font-semibold text-[#355E58]">Days Remaining</span>
            </div>
          </div>
          <div className="text-right text-[11px] font-mono text-[#A78D78]">
            <div>Allocated: {allocatedLeaves}</div>
            <div>Utilized: {leavesTaken}</div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">
              Leave Category
            </label>
            <select
              value={leaveType}
              onChange={(e) => setLeaveType(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
            >
              <option value="Casual Leave">Casual Leave</option>
              <option value="Sick Leave">Sick Leave</option>
              <option value="Compensatory Off">Compensatory Off</option>
              <option value="Bereavement Leave">Bereavement Leave</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">
                Start Date
              </label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs text-[#053229] focus:outline-none"
              />
            </div>
            <div>
              <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">
                End Date
              </label>
              <input
                type="date"
                required
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs text-[#053229] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">
              Requested Duration (Days)
            </label>
            <input
              type="number"
              min={1}
              required
              value={daysCount}
              onChange={(e) => setDaysCount(Number(e.target.value))}
              className="w-full px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] focus:outline-none"
            />
          </div>

          <div>
            <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">
              Reason & Project Handover Plan
            </label>
            <textarea
              rows={2}
              required
              placeholder="e.g. Medical appointment; drawing revisions handed over to Ar. Priya..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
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
              {submitting && <Loader2 className="w-4 h-4 animate-spin text-[#72B0AB]" />}
              <span>Send Request to HR</span>
            </button>
          </div>
        </form>

      </div>
    </div>
  );
}