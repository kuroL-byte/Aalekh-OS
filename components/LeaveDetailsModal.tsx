'use client';

import React, { useState, useEffect } from 'react';
import { createClient } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';
import { studioToast } from '@/lib/toast';
import { extractDelegationInfo, getCleanReason } from '@/lib/delegationUtils';
import {
  getLeaveStatusMeta,
  isActivePendingLeaveStatus,
  isApprovedLeaveStatus,
  isHRVerifiedStatus,
  isPendingDesignatedStatus,
  isPendingHRStatus,
  isRejectedLeaveStatus,
} from '@/lib/leaveWorkflow';
import {
  X,
  User,
  Calendar,
  Clock,
  Shield,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  FileText,
  Building,
  Mail,
  Phone,
  Briefcase,
  Check,
  Send,
  Info,
  Edit2,
  Save,
  Trash2,
  UserCheck,
  UserX
} from 'lucide-react';

export interface LeaveRequestRecord {
  id: string;
  user_id: string;
  leave_type: string;
  start_date: string;
  end_date: string;
  days_count: number;
  reason: string;
  status: string;
  reviewed_by?: string | null;
  created_at: string;
  designated_approver_id?: string | null;
  delegated_person_id?: string | null;
  delegation_verified?: boolean | null;
  designated_approved_at?: string | null;
  designated_approver_note?: string | null;
  delegated_to_id?: string | null;
  delegated_to_name?: string | null;
  delegation_notes?: string | null;
  delegation_status?: 'pending' | 'accepted' | 'declined' | string | null;
  designated_approver?: {
    full_name?: string | null;
  } | null;
  delegated_person?: {
    full_name?: string | null;
  } | null;
  staff?: {
    full_name?: string;
    department?: string;
    designation?: string;
    email?: string;
    phone?: string;
  } | null;
  user?: {
    id?: string;
    full_name?: string;
    department?: string;
    designation?: string;
    email?: string;
    phone?: string;
    allocated_leaves_per_year?: number;
    leaves_taken?: number;
    emergency_contact?: string;
    work_location?: string;
  } | null;
  reviewer?: {
    full_name?: string;
  } | null;
}

interface LeaveDetailsModalProps {
  leave: LeaveRequestRecord | null;
  isOpen: boolean;
  onClose: () => void;
  onDecisionMade?: (leaveId: string, decision: string, daysCount: number, userId: string) => void;
  onLeaveDeleted?: (leaveId: string) => void;
}

export default function LeaveDetailsModal({
  leave,
  isOpen,
  onClose,
  onDecisionMade,
  onLeaveDeleted,
}: LeaveDetailsModalProps) {
  const { user } = useAuth();
  const supabase = createClient();

  const [reviewNote, setReviewNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [isEditingTerms, setIsEditingTerms] = useState(false);
  const [editLeaveType, setEditLeaveType] = useState('Casual Leave');
  const [editStartDate, setEditStartDate] = useState('');
  const [editEndDate, setEditEndDate] = useState('');
  const [editDaysCount, setEditDaysCount] = useState(1);
  const [editReason, setEditReason] = useState('');
  const [employeeProfile, setEmployeeProfile] = useState<{
    allocated_leaves_per_year: number;
    leaves_taken: number;
    email?: string;
    phone?: string;
    emergency_contact?: string;
    work_location?: string;
  }>({
    allocated_leaves_per_year: 18,
    leaves_taken: 0,
  });

  // Dynamic delegation & designated approver resolution state
  const [delegationStatusState, setDelegationStatusState] = useState<string | null>(null);
  const [delegationActionLoading, setDelegationActionLoading] = useState(false);
  const [resolvedApproverName, setResolvedApproverName] = useState<string | null>(null);
  const [resolvedDelegateName, setResolvedDelegateName] = useState<string | null>(null);

  const userDept = (user?.department || '').toLowerCase().trim();
  const isCEO = userDept === 'ceo' || userDept === 'super_admin';
  const isHR = userDept === 'hr';
  const canApproveLeave = isCEO || isHR;

  // Fetch employee profile data + resolve designated approver / delegate names
  useEffect(() => {
    if (!leave || !isOpen) return;

    setReviewNote('');
    setIsEditingTerms(false);
    setDelegationStatusState(null);
    setResolvedApproverName(null);
    setResolvedDelegateName(null);

    setEditLeaveType(leave.leave_type || 'Casual Leave');
    setEditStartDate(leave.start_date || '');
    setEditEndDate(leave.end_date || '');
    setEditDaysCount(Number(leave.days_count) || 1);
    setEditReason(getCleanReason(leave.reason) || leave.reason || '');

    const targetUserId = leave.user_id || leave.user?.id;
    const delInfo = extractDelegationInfo(leave);
    const approverId = leave.designated_approver_id || delInfo.designated_approver_id;
    const delegateId = leave.delegated_person_id || delInfo.delegated_to_id;

    if (targetUserId) {
      supabase
        .from('user_profiles')
        .select('allocated_leaves_per_year, leaves_taken, email, phone, emergency_contact, work_location')
        .eq('id', targetUserId)
        .maybeSingle()
        .then(({ data }) => {
          if (data) {
            setEmployeeProfile({
              allocated_leaves_per_year: data.allocated_leaves_per_year ?? 18,
              leaves_taken: data.leaves_taken ?? 0,
              email: data.email,
              phone: data.phone,
              emergency_contact: data.emergency_contact,
              work_location: data.work_location,
            });
          }
        });
    }

    const idsToResolve = [approverId, delegateId].filter(Boolean) as string[];
    if (idsToResolve.length > 0) {
      supabase
        .from('user_profiles')
        .select('id, full_name')
        .in('id', idsToResolve)
        .then(({ data }) => {
          if (!data) return;
          if (approverId) {
            const found = data.find((p) => p.id === approverId);
            if (found?.full_name) setResolvedApproverName(found.full_name);
          }
          if (delegateId) {
            const found = data.find((p) => p.id === delegateId);
            if (found?.full_name) setResolvedDelegateName(found.full_name);
          }
        });
    }
  }, [leave, isOpen, supabase]);

  // Close on ESC
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !leave) return null;

  const staffName = leave.user?.full_name || leave.staff?.full_name || 'Staff Member';
  const staffDept = leave.user?.department || leave.staff?.department || 'studio';
  const staffDesignation = leave.user?.designation || leave.staff?.designation || 'Team Member';
  const staffEmail = employeeProfile.email || leave.user?.email || leave.staff?.email || '—';
  const staffPhone = employeeProfile.phone || leave.user?.phone || leave.staff?.phone || '—';

  const remainingQuota = employeeProfile.allocated_leaves_per_year - employeeProfile.leaves_taken;
  const isExceeded = isActivePendingLeaveStatus(leave.status) && leave.days_count > remainingQuota;
  const statusMeta = getLeaveStatusMeta(leave.status);

  const delegation = extractDelegationInfo(leave);
  const effectiveApproverName =
    resolvedApproverName || delegation.designated_approver_name || leave.designated_approver?.full_name || null;
  const effectiveDelegateName =
    resolvedDelegateName ||
    leave.delegated_person?.full_name ||
    delegation.delegated_to_name ||
    null;
  const currentDelegationStatus = delegationStatusState || delegation.delegation_status;
  const isDelegationAccepted = !delegation.delegated_to_id || currentDelegationStatus === 'accepted';
  const isDelegationPending = Boolean(delegation.delegated_to_id) && currentDelegationStatus === 'pending';
  const isCurrentUserDelegated = !!user?.id && delegation.delegated_to_id === user.id;
  const isCurrentUserDesignatedApprover =
    !!user?.id &&
    Boolean(delegation.designated_approver_id || leave.designated_approver_id) &&
    (delegation.designated_approver_id || leave.designated_approver_id) === user.id;

  const handleRespondDelegation = async (decision: 'accepted' | 'declined') => {
    if (!leave?.id || !user?.id) return;
    setDelegationActionLoading(true);
    try {
      const res = await fetch('/api/hr/delegation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          leaveId: leave.id,
          decision,
          userId: user.id,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to update delegation status');
      }

      setDelegationStatusState(decision);
      if (leave) {
        (leave as any).delegation_status = decision;
      }

      if (decision === 'accepted') {
        studioToast.success(
          'Handover Accepted',
          `You have accepted responsibility coverage for ${staffName}. HR can now verify this application.`
        );
      } else {
        studioToast.info(
          'Handover Declined',
          `You declined handover coverage. ${staffName} will need to re-delegate duties.`
        );
      }
    } catch (err: any) {
      console.error('Failed to respond to delegation:', err);
      studioToast.error('Delegation Action Failed', err.message || 'Could not update delegation');
    } finally {
      setDelegationActionLoading(false);
    }
  };

  const handleDesignatedApprove = async () => {
    if (!isCurrentUserDesignatedApprover && !isCEO) {
      studioToast.error('Unauthorized', 'Only the selected Designated Approver or CEO can perform Tier-1 sign-off.');
      return;
    }

    if (!isDelegationAccepted) {
      studioToast.error(
        'Delegation Incomplete',
        `Cannot forward to HR: ${effectiveDelegateName || 'The delegated colleague'} has not accepted handover duties yet.`
      );
      return;
    }

    setSubmitting(true);
    try {
      const targetUserId = leave.user_id || leave.user?.id || '';
      const res = await fetch('/api/hr/leave', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          leaveId: leave.id,
          action: 'designated_approve',
          actorId: user?.id,
          note: reviewNote.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Could not complete Tier-1 approval');
      }

      leave.status = data.status || 'PENDING_HR';
      studioToast.success(
        'Tier-1 Sign-Off Completed',
        data.message || `Application for ${staffName} forwarded to HR Verification.`
      );

      if (onDecisionMade) {
        onDecisionMade(leave.id, leave.status, Number(leave.days_count), targetUserId);
      }

      onClose();
    } catch (err: unknown) {
      console.error('Designated approval failed:', err);
      studioToast.error('Approval Failed', (err as Error)?.message || 'Could not sign off request.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleHRVerify = async () => {
    if (!isHR && !isCEO) {
      studioToast.error('Unauthorized', 'Only HR or Executive Leadership can verify leave applications.');
      return;
    }

    if (!isDelegationAccepted) {
      studioToast.error(
        'Delegation Incomplete',
        `Cannot verify or send to CEO: ${effectiveDelegateName || 'The delegated colleague'} has not accepted handover duties yet.`
      );
      return;
    }

    setSubmitting(true);
    try {
      const targetUserId = leave.user_id || leave.user?.id || '';
      const res = await fetch('/api/hr/leave', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          leaveId: leave.id,
          action: 'hr_verify',
          actorId: user?.id,
          note: reviewNote.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Could not verify leave request');
      }

      leave.status = 'hr_verified';
      studioToast.success(
        'Leave Verified by HR',
        data.message ||
          `Application for ${staffName} verified and escalated to the CEO for final approval. Quota not deducted.`
      );

      if (onDecisionMade) {
        onDecisionMade(leave.id, 'hr_verified', Number(leave.days_count), targetUserId);
      }

      onClose();
    } catch (err: unknown) {
      console.error('HR verification failed:', err);
      studioToast.error('Verification Failed', (err as Error)?.message || 'Could not verify leave request.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCEOApprove = async () => {
    if (!isCEO) {
      studioToast.error(
        'Executive Authority Required',
        'Only the Chief Executive Officer or Super Admin can grant final leave approval and deduct quota.'
      );
      return;
    }

    if (!isDelegationAccepted) {
      const proceed = window.confirm(
        `Warning: Handover responsibilities have NOT been accepted by ${effectiveDelegateName || 'the delegated colleague'} (status: ${currentDelegationStatus}). Do you still wish to approve this leave?`
      );
      if (!proceed) return;
    }

    setSubmitting(true);
    try {
      const targetUserId = leave.user_id || leave.user?.id || '';
      const res = await fetch('/api/hr/leave', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          leaveId: leave.id,
          action: 'ceo_approve',
          actorId: user?.id,
          note: reviewNote.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Could not approve leave application.');
      }

      if (typeof data.leaves_taken === 'number') {
        setEmployeeProfile((prev) => ({ ...prev, leaves_taken: data.leaves_taken }));
      } else {
        setEmployeeProfile((prev) => ({
          ...prev,
          leaves_taken: prev.leaves_taken + Number(leave.days_count),
        }));
      }

      leave.status = data.status || 'APPROVED';
      studioToast.success(
        'Leave Approved & Quota Deducted',
        `Approved ${Number(leave.days_count) === 0.5 ? '0.5 day (Half Day)' : `${leave.days_count} ${leave.days_count === 1 ? 'day' : 'days'}`} for ${staffName}. Annual quota updated.`
      );

      if (onDecisionMade) {
        onDecisionMade(leave.id, leave.status, Number(leave.days_count), targetUserId);
      }

      onClose();
    } catch (err: unknown) {
      console.error('CEO approval failed:', err);
      studioToast.error('Approval Failed', (err as Error)?.message || 'Could not approve leave application.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReject = async () => {
    if (!canApproveLeave && !isCurrentUserDesignatedApprover) {
      studioToast.error('Unauthorized', 'Only the Designated Approver, HR, or CEO can deny applications.');
      return;
    }

    setSubmitting(true);
    try {
      const targetUserId = leave.user_id || leave.user?.id || '';
      const authorityLabel = isCEO ? 'CEO' : isHR ? 'HR' : 'Designated Approver';
      const res = await fetch('/api/hr/leave', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          leaveId: leave.id,
          action: 'reject',
          actorId: user?.id,
          note: reviewNote.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Could not deny leave request.');
      }

      leave.status = data.status || 'REJECTED';
      studioToast.info(
        'Leave Application Denied',
        `Request for ${staffName} was denied by ${authorityLabel}. No days deducted.`
      );

      if (onDecisionMade) {
        onDecisionMade(leave.id, leave.status, Number(leave.days_count), targetUserId);
      }

      onClose();
    } catch (err: unknown) {
      console.error('Rejection failed:', err);
      studioToast.error('Action Failed', (err as Error)?.message || 'Could not deny leave request.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteLeaveFromModal = async () => {
    if (!leave) return;
    const isOwner = user?.id === (leave.user_id || leave.user?.id);
    if (!isOwner && !isCEO && !isHR) {
      studioToast.error('Unauthorized', 'You do not have permission to delete this leave request.');
      return;
    }

    let confirmMsg = 'Are you sure you want to delete this leave application?';
    if (isApprovedLeaveStatus(leave.status)) {
      const daysText = Number(leave.days_count) === 0.5 ? '0.5 day (Half Day)' : `${leave.days_count} day(s)`;
      confirmMsg = `Are you sure you want to cancel and delete this APPROVED leave?\n\n• Schedule: ${leave.start_date} to ${leave.end_date}\n• Type: ${leave.leave_type}\n• Duration: ${daysText}\n\nAnnual quota will be restored by ${daysText}.`;
    } else if (isHRVerifiedStatus(leave.status)) {
      confirmMsg = `This leave request has been verified by HR.\nAre you sure you want to cancel and delete it?`;
    } else if (isRejectedLeaveStatus(leave.status)) {
      confirmMsg = `Are you sure you want to delete this denied leave record from your history?`;
    } else {
      confirmMsg = `Are you sure you want to withdraw and delete this leave application?`;
    }

    if (!confirm(confirmMsg)) return;

    setSubmitting(true);
    try {
      let success = false;
      try {
        const res = await fetch('/api/hr/delete-leave', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ leaveId: leave.id, userId: user?.id }),
        });
        const data = await res.json();
        if (data.success) {
          success = true;
        }
      } catch (apiErr) {
        console.warn('API delete-leave failed, using direct client delete:', apiErr);
      }

      if (!success) {
        const targetUserId = leave.user_id || leave.user?.id;
        if (isApprovedLeaveStatus(leave.status) && targetUserId) {
          const newTaken = Math.max(0, employeeProfile.leaves_taken - Number(leave.days_count));
          await supabase.from('user_profiles').update({ leaves_taken: newTaken }).eq('id', targetUserId);
        }
        const { error } = await supabase.from('leave_requests').delete().eq('id', leave.id);
        if (error) throw error;
      }

      studioToast.success(
        isApprovedLeaveStatus(leave.status) ? 'Leave Cancelled & Quota Restored' : 'Leave Record Deleted',
        isApprovedLeaveStatus(leave.status)
          ? `${Number(leave.days_count) === 0.5 ? '0.5 day' : `${leave.days_count} day(s)`} has been refunded to the annual leave quota.`
          : 'The leave application has been removed.'
      );

      if (onLeaveDeleted) {
        onLeaveDeleted(leave.id);
      }

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('archemist_leave_deleted', { detail: { id: leave.id } }));
      }

      onClose();
    } catch (err: unknown) {
      console.error('Delete from modal failed:', err);
      studioToast.error('Action Failed', (err as Error)?.message || 'Could not delete leave request');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditTypeChange = (val: string) => {
    setEditLeaveType(val);
    if (val.startsWith('Half Day')) {
      setEditEndDate(editStartDate);
      setEditDaysCount(0.5);
    }
  };

  const handleEditStartDateChange = (val: string) => {
    setEditStartDate(val);
    if (editLeaveType.startsWith('Half Day')) {
      setEditEndDate(val);
      setEditDaysCount(0.5);
    }
  };

  const handleSaveTerms = async () => {
    if (!canApproveLeave || !leave) {
      studioToast.error('Unauthorized', 'Only CEO and HR have permission to modify leave terms.');
      return;
    }

    setSubmitting(true);
    try {
      const isHalfDay = editLeaveType.startsWith('Half Day');
      const finalDays = isHalfDay ? 0.5 : Number(editDaysCount);
      const finalEnd = isHalfDay ? editStartDate : editEndDate;

      const res = await fetch('/api/hr/leave', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          leaveId: leave.id,
          action: 'edit_terms',
          actorId: user?.id,
          terms: {
            leaveType: editLeaveType,
            startDate: editStartDate,
            endDate: finalEnd,
            daysCount: finalDays,
            reason: editReason.trim(),
          },
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Could not update leave terms.');
      }

      if (typeof data.leaves_taken === 'number') {
        setEmployeeProfile((prev) => ({ ...prev, leaves_taken: data.leaves_taken }));
      }

      leave.leave_type = editLeaveType;
      leave.start_date = editStartDate;
      leave.end_date = finalEnd;
      leave.days_count = finalDays;
      if (data.record?.reason) leave.reason = data.record.reason;

      studioToast.success(
        'Leave Terms Updated',
        `Successfully modified leave parameters for ${staffName}.`
      );
      setIsEditingTerms(false);
    } catch (err: unknown) {
      console.error('Error saving leave terms:', err);
      studioToast.error('Save Failed', (err as Error)?.message || 'Could not update leave terms.');
    } finally {
      setSubmitting(false);
    }
  };

  const formatDate = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
    } catch {
      return dateStr;
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[100] bg-[#053229]/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 md:p-8 animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-[#FAF8F5] border border-[#A78D78]/30 rounded-3xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150 text-[#053229]"
      >
        {/* =========================================================
            HEADER BAR
        ========================================================= */}
        <div className="bg-[#053229] text-[#E1D4C2] px-6 py-4.5 border-b border-[#A78D78]/30 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#72B0AB] text-[#053229] font-black flex items-center justify-center text-base shadow-sm shrink-0">
              <Calendar className="w-5 h-5 text-[#053229]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#BCDDDC]">
                  Employee Leave Dossier &bull; Archemist Studio OS
                </span>
                {isCEO ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#72B0AB]/20 text-[#72B0AB] border border-[#72B0AB]/40">
                    <Shield className="w-2.5 h-2.5" /> CEO Approval Authority
                  </span>
                ) : isHR ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/40">
                    <Shield className="w-2.5 h-2.5" /> HR Verification Authority
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#A78D78]/25 text-[#E1D4C2] border border-[#A78D78]/40">
                    <FileText className="w-2.5 h-2.5" /> Staff View & Audit
                  </span>
                )}
              </div>
              <h2 className="text-base sm:text-lg font-bold text-white truncate max-w-md mt-0.5">
                {leave.leave_type} &bull; {staffName}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {canApproveLeave && (
              <button
                type="button"
                onClick={() => setIsEditingTerms(!isEditingTerms)}
                className={`px-3 py-1.5 text-xs font-bold rounded-xl border flex items-center gap-1.5 transition-all cursor-pointer ${
                  isEditingTerms
                    ? 'bg-[#72B0AB] text-[#053229] border-[#72B0AB] shadow-xs'
                    : 'bg-white/10 hover:bg-white/20 text-[#E1D4C2] border-[#72B0AB]/40'
                }`}
                title="Modify leave application terms"
              >
                <Edit2 className="w-3.5 h-3.5" />
                <span>{isEditingTerms ? 'View Dossier' : 'Modify Terms'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-[#E1D4C2] transition-colors cursor-pointer"
              title="Close (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* =========================================================
            MODAL BODY CONTAINER
        ========================================================= */}
        <div className="flex-1 overflow-y-auto p-6 md:p-8 space-y-6">
          {/* Modify Terms Editor (CEO & HR) */}
          {isEditingTerms && canApproveLeave && (
            <div className="bg-white border-2 border-[#72B0AB] rounded-2xl p-5 shadow-md space-y-4 animate-in fade-in zoom-in-95 duration-150">
              <div className="flex items-center justify-between border-b border-[#A78D78]/20 pb-3">
                <div className="flex items-center gap-2">
                  <Edit2 className="w-4 h-4 text-[#72B0AB]" />
                  <h3 className="font-bold text-sm text-[#053229]">Modify Application Terms &amp; Quota Impact</h3>
                </div>
                <span className="text-[10px] font-mono text-[#72B0AB] bg-[#053229] px-2.5 py-0.5 rounded-full font-bold uppercase">
                  {isCEO ? 'CEO' : 'HR'} Override Mode
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">
                    Leave Category
                  </label>
                  <select
                    value={editLeaveType}
                    onChange={(e) => handleEditTypeChange(e.target.value)}
                    className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] focus:outline-none"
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
                    disabled={editLeaveType.startsWith('Half Day')}
                    value={editDaysCount}
                    onChange={(e) => setEditDaysCount(Number(e.target.value))}
                    className={`w-full px-3 py-2 font-mono bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] focus:outline-none ${
                      editLeaveType.startsWith('Half Day') ? 'bg-amber-50/70 cursor-not-allowed text-amber-950 font-bold' : ''
                    }`}
                  />
                </div>

                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">
                    Start Date
                  </label>
                  <input
                    type="date"
                    value={editStartDate}
                    onChange={(e) => handleEditStartDateChange(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">
                    End Date
                  </label>
                  <input
                    type="date"
                    disabled={editLeaveType.startsWith('Half Day')}
                    value={editLeaveType.startsWith('Half Day') ? editStartDate : editEndDate}
                    onChange={(e) => setEditEndDate(e.target.value)}
                    className={`w-full px-3 py-2 font-mono bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] focus:outline-none ${
                      editLeaveType.startsWith('Half Day') ? 'bg-zinc-100/80 cursor-not-allowed opacity-75' : ''
                    }`}
                  />
                </div>
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">
                  Reason &amp; Administrative Handover Remarks
                </label>
                <textarea
                  rows={2}
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-[#A78D78]/20">
                <span className="text-[10px] font-mono text-[#A78D78]">
                  Modifications reconcile quota and synchronize across CEO &amp; HR dashboards.
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsEditingTerms(false)}
                    className="px-3.5 py-1.5 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#355E58] hover:bg-[#FAF8F5] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleSaveTerms}
                    className="px-4 py-1.5 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5 text-[#72B0AB]" />
                    <span>Save Modified Terms</span>
                  </button>
                </div>
              </div>
            </div>
          )}
          {/* Employee Identity Card */}
          <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-5 shadow-2xs space-y-3">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-[#053229]/5 border border-[#A78D78]/30 flex items-center justify-center text-[#053229] font-black text-lg">
                  {staffName.charAt(0).toUpperCase()}
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-[#053229]">
                    {staffName}
                  </h3>
                  <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                    <span className="text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded bg-[#053229] text-[#E1D4C2]">
                      {staffDept.replace('_', ' ')}
                    </span>
                    <span className="text-xs text-[#355E58] font-medium">
                      {staffDesignation}
                    </span>
                  </div>
                </div>
              </div>

              {/* Status Badge */}
              <div className="text-right shrink-0">
                <span
                  className={`px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5 border ${statusMeta.pillClass}`}
                >
                  {isApprovedLeaveStatus(leave.status) ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  ) : isRejectedLeaveStatus(leave.status) ? (
                    <XCircle className="w-3.5 h-3.5 text-red-600" />
                  ) : isHRVerifiedStatus(leave.status) ? (
                    <Check className="w-3.5 h-3.5 text-cyan-600" />
                  ) : (
                    <Clock className="w-3.5 h-3.5 animate-pulse" />
                  )}
                  <span>{statusMeta.label}</span>
                </span>
                {leave.reviewer?.full_name && (
                  <div className="text-[10px] font-mono text-[#A78D78] mt-1">
                    Reviewed by: {leave.reviewer.full_name}
                  </div>
                )}
              </div>
            </div>

            {/* Quick Contact & Work Details */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-3 border-t border-[#A78D78]/15 text-xs text-[#355E58]">
              <div className="flex items-center gap-2">
                <Mail className="w-3.5 h-3.5 text-[#72B0AB] shrink-0" />
                <span className="truncate">{staffEmail}</span>
              </div>
              <div className="flex items-center gap-2">
                <Phone className="w-3.5 h-3.5 text-[#72B0AB] shrink-0" />
                <span>{staffPhone}</span>
              </div>
            </div>
          </div>

          {/* Leave Schedule & Quota Metrics Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* Duration */}
            <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-4 shadow-2xs space-y-1">
              <span className="text-[10px] font-mono font-bold uppercase text-[#355E58] block">
                Requested Duration
              </span>
              <div className="text-xl font-black text-[#053229]">
                {Number(leave.days_count) === 0.5 ? 'Half Day (0.5d)' : `${leave.days_count} ${leave.days_count === 1 ? 'Day' : 'Days'}`}
              </div>
              <span className="text-[11px] font-mono text-[#A78D78] block">
                {leave.leave_type}
              </span>
            </div>

            {/* Date Range */}
            <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-4 shadow-2xs space-y-1 sm:col-span-2">
              <span className="text-[10px] font-mono font-bold uppercase text-[#355E58] block">
                Scheduled Absence Window
              </span>
              <div className="text-xs font-bold text-[#053229] space-y-0.5">
                <div>From: <strong className="text-emerald-900">{formatDate(leave.start_date)}</strong></div>
                <div>To: <strong className="text-emerald-900">{formatDate(leave.end_date)}</strong></div>
              </div>
            </div>
          </div>

          {/* Annual Quota Analysis Strip */}
          <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-4.5 shadow-2xs space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[#053229]">
                Annual Leave Quota Ledger
              </span>
              <span className="text-xs font-mono font-extrabold text-emerald-800">
                {remainingQuota} Days Remaining
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="bg-[#FAF8F5] p-2 rounded-xl border border-[#A78D78]/20">
                <span className="text-[10px] font-mono text-[#355E58] block">Allocated / Year</span>
                <strong className="text-[#053229] font-bold">{employeeProfile.allocated_leaves_per_year}d</strong>
              </div>
              <div className="bg-[#FAF8F5] p-2 rounded-xl border border-[#A78D78]/20">
                <span className="text-[10px] font-mono text-[#355E58] block">Utilized to Date</span>
                <strong className="text-[#053229] font-bold">{employeeProfile.leaves_taken}d</strong>
              </div>
              <div className="bg-[#FAF8F5] p-2 rounded-xl border border-[#A78D78]/20">
                <span className="text-[10px] font-mono text-[#355E58] block">Balance</span>
                <strong className={`font-bold ${remainingQuota < 3 ? 'text-red-700' : 'text-emerald-800'}`}>
                  {remainingQuota}d
                </strong>
              </div>
            </div>

            {isExceeded && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-800 rounded-xl text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                <span>
                  <strong>Quota Warning:</strong> This request for {leave.days_count} days exceeds {staffName}'s remaining balance of {remainingQuota} days by {leave.days_count - remainingQuota} days.
                </span>
              </div>
            )}
          </div>

          {/* Multi-Tier Routing, Work Delegation & Presence Verification Card */}
          <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-5 shadow-2xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-[#72B0AB]" />
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#053229]">
                  Approval Chain, Work Delegation &amp; Presence Verification
                </h4>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(leave.delegation_verified || delegation.delegation_verified) && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-teal-100 text-teal-900 border border-teal-300">
                    <ShieldCheck className="w-3 h-3 text-teal-700" />
                    Delegation Presence Verified
                  </span>
                )}
                {currentDelegationStatus === 'accepted' ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                    <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                    Handover Accepted
                  </span>
                ) : currentDelegationStatus === 'declined' ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-300">
                    <XCircle className="w-3 h-3 text-rose-600" />
                    Handover Declined
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                    <Clock className="w-3 h-3 text-amber-600" />
                    Awaiting Handover Acceptance
                  </span>
                )}
              </div>
            </div>

            {/* 3-Step Approval Progress Stepper */}
            <div className="grid grid-cols-3 gap-2 text-[10px] font-mono">
              <div
                className={`p-2 rounded-xl border ${
                  statusMeta.tierStep > 1
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                    : statusMeta.tierStep === 1
                    ? 'bg-violet-50 border-violet-300 text-violet-950 font-bold'
                    : 'bg-slate-50 border-slate-200 text-slate-600'
                }`}
              >
                <span className="uppercase block opacity-75">Step 1 • Tier 1</span>
                <span>{effectiveApproverName || 'Designated Approver'}</span>
              </div>
              <div
                className={`p-2 rounded-xl border ${
                  statusMeta.tierStep > 2
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                    : statusMeta.tierStep === 2
                    ? 'bg-amber-50 border-amber-300 text-amber-950 font-bold'
                    : 'bg-slate-50 border-slate-200 text-slate-500'
                }`}
              >
                <span className="uppercase block opacity-75">Step 2 • Verification</span>
                <span>HR Compliance Review</span>
              </div>
              <div
                className={`p-2 rounded-xl border ${
                  statusMeta.tierStep === 4
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-bold'
                    : statusMeta.tierStep === 3
                    ? 'bg-cyan-50 border-cyan-300 text-cyan-950 font-bold'
                    : 'bg-slate-50 border-slate-200 text-slate-500'
                }`}
              >
                <span className="uppercase block opacity-75">Step 3 • Final</span>
                <span>CEO Quota Sign-Off</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 bg-[#FAF8F5] border border-[#A78D78]/20 rounded-xl text-xs">
              <div>
                <span className="text-[10px] font-mono text-[#A78D78] uppercase block">Designated Approver</span>
                <span className="font-bold text-[#053229]">
                  {effectiveApproverName || <span className="text-slate-500 italic">Standard HR Routing</span>}
                </span>
              </div>
              <div>
                <span className="text-[10px] font-mono text-[#A78D78] uppercase block">Delegated Colleague</span>
                <span className="font-bold text-[#053229]">
                  {effectiveDelegateName ? (
                    <>@{effectiveDelegateName}</>
                  ) : (
                    <span className="text-amber-700 italic">No colleague tagged</span>
                  )}
                </span>
              </div>
              <div>
                <span className="text-[10px] font-mono text-[#A78D78] uppercase block">Handover Status</span>
                <span className={`font-semibold capitalize ${
                  currentDelegationStatus === 'accepted' ? 'text-emerald-700' :
                  currentDelegationStatus === 'declined' ? 'text-rose-700' : 'text-amber-700'
                }`}>
                  {currentDelegationStatus === 'accepted' ? 'Accepted & Active' :
                   currentDelegationStatus === 'declined' ? 'Declined by Colleague' :
                   'Pending Colleague Acceptance'}
                </span>
              </div>
              <div className="sm:col-span-3 pt-1 border-t border-[#A78D78]/15">
                <span className="text-[10px] font-mono text-[#A78D78] uppercase block mb-1">Handover Notes &amp; Assigned Duties</span>
                <p className="text-xs text-[#053229] whitespace-pre-wrap leading-relaxed">
                  {delegation.delegation_notes ? delegation.delegation_notes : <span className="text-zinc-400 italic">No specific handover duties specified.</span>}
                </p>
              </div>
            </div>

            {/* If currently logged-in user is the tagged colleague and status is pending */}
            {isCurrentUserDelegated && isDelegationPending && (
              <div className="p-3.5 bg-amber-50/80 border border-amber-300 rounded-xl space-y-2.5">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                  <p className="text-xs font-bold text-amber-950">
                    You have been tagged to cover duties during {staffName}&apos;s absence.
                  </p>
                </div>
                <p className="text-[11px] text-amber-900 leading-snug">
                  Please review the handover notes above. HR cannot verify and the CEO cannot approve this leave until you accept responsibility.
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleRespondDelegation('accepted')}
                    disabled={delegationActionLoading}
                    className="px-3.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{delegationActionLoading ? 'Processing...' : 'Accept Handover Responsibilities'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRespondDelegation('declined')}
                    disabled={delegationActionLoading}
                    className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 rounded-lg text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
                  >
                    Decline Handover
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Detailed Reason Box */}
          <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-5 shadow-2xs space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#72B0AB]" />
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#053229]">
                  Detailed Statement of Reason
                </h4>
              </div>
              <span className="text-[10px] font-mono text-[#A78D78]">
                Applied: {new Date(leave.created_at).toLocaleDateString()}
              </span>
            </div>

            <div className="p-4 bg-[#FAF8F5] border border-[#A78D78]/20 rounded-xl text-xs text-[#053229] whitespace-pre-wrap leading-relaxed font-sans">
              {getCleanReason(leave.reason) ? getCleanReason(leave.reason) : <span className="text-zinc-400 italic">No detailed reason provided.</span>}
            </div>
          </div>

          {/* TIER 1: DESIGNATED APPROVER SIGN-OFF BOX */}
          {isPendingDesignatedStatus(leave.status) && (isCurrentUserDesignatedApprover || isCEO) && (
            <div className="bg-violet-50/70 border border-violet-300 rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-violet-800" />
                <h4 className="text-xs font-bold uppercase tracking-wider text-violet-950">
                  Tier 1 &bull; Designated Approver Review
                </h4>
              </div>

              {!isDelegationAccepted ? (
                <div className="p-3 bg-amber-50 border border-amber-300 rounded-xl flex items-start gap-2.5 text-xs text-amber-950">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <strong className="block font-bold">Delegation Handover Gate</strong>
                    <span>
                      Waiting for <strong>@{effectiveDelegateName || 'the delegated colleague'}</strong> to accept handover coverage before forwarding to HR.
                    </span>
                  </div>
                </div>
              ) : (
                <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center gap-2 text-xs text-emerald-950">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    Delegation verified &amp; handover accepted. Approve below to advance to <strong>PENDING_HR</strong>.
                  </span>
                </div>
              )}

              <div>
                <label className="text-[11px] font-mono uppercase font-bold text-violet-950 block mb-1">
                  Designated Approver Sign-Off Note (Optional)
                </label>
                <textarea
                  rows={2}
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  placeholder="e.g. Project deadlines verified and handover plan approved..."
                  className="w-full px-3.5 py-2 bg-white border border-violet-300 rounded-xl text-xs text-[#053229] focus:outline-none focus:ring-1 focus:ring-violet-600"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={handleReject}
                  disabled={submitting}
                  className="px-4 py-2 bg-red-600 hover:bg-red-700 active:scale-95 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  <span>{submitting ? 'Processing...' : 'Deny Application'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleDesignatedApprove}
                  disabled={submitting || !isDelegationAccepted}
                  className="px-5 py-2 bg-violet-700 hover:bg-violet-800 active:scale-95 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5 text-violet-200" />
                  <span>{submitting ? 'Processing...' : 'Approve & Forward to HR'}</span>
                </button>
              </div>
            </div>
          )}

          {/* INFO BANNER FOR HR WHEN STILL AT TIER 1 */}
          {isHR && !isCEO && isPendingDesignatedStatus(leave.status) && (
            <div className="p-4 bg-violet-50/80 border border-violet-200 rounded-2xl flex items-start justify-between gap-3 text-xs text-violet-950">
              <div className="flex items-start gap-2.5">
                <Clock className="w-4 h-4 text-violet-700 shrink-0 mt-0.5 animate-pulse" />
                <div>
                  <strong className="block text-violet-900 font-bold">
                    Awaiting Tier-1 Designated Approver ({effectiveApproverName || 'Supervisor'})
                  </strong>
                  <span>
                    This application must clear Tier-1 Designated Approver sign-off before advancing to the HR Verification Desk.
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* TIER 2: HR VERIFICATION ACTION BOX (For PENDING_HR / legacy pending Leaves when viewed by HR) */}
          {isHR && isPendingHRStatus(leave.status) && (
            <div className="bg-cyan-50/70 border border-cyan-200 rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-cyan-800" />
                <h4 className="text-xs font-bold uppercase tracking-wider text-cyan-950">
                  Tier 2 &bull; HR Review &amp; Verification Desk
                </h4>
              </div>

              {!isDelegationAccepted ? (
                <div className="p-3 bg-amber-50 border border-amber-300 rounded-xl flex items-start gap-2.5 text-xs text-amber-950">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <strong className="block font-bold">Delegation Gate Enforced</strong>
                    <span>
                      This application cannot be verified or sent to the CEO until <strong>{effectiveDelegateName ? `@${effectiveDelegateName}` : 'the nominated colleague'}</strong> accepts the delegated duties. Current status: <em>{currentDelegationStatus}</em>.
                    </span>
                  </div>
                </div>
              ) : (
                <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center gap-2 text-xs text-emerald-950">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    {effectiveDelegateName
                      ? `Delegated duties accepted by @${effectiveDelegateName}. Ready for HR verification.`
                      : 'Handover verified. Ready for HR verification.'}
                  </span>
                </div>
              )}

              <p className="text-xs text-cyan-900 leading-relaxed">
                Verifying validates that <strong>{staffName}</strong> has sufficient leave balance and meets studio policies.
                This will escalate the request to the <strong>CEO for final sign-off</strong>.
                <span className="block mt-1 text-[11px] font-semibold text-cyan-800">
                  &bull; HR verification does NOT deduct quota. Quota deduction occurs only upon CEO approval.
                </span>
              </p>

              <div>
                <label className="text-[11px] font-mono uppercase font-bold text-cyan-950 block mb-1">
                  HR Verification / Eligibility Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  placeholder="e.g. Quota balance confirmed; handover assigned to senior associate..."
                  className="w-full px-3.5 py-2 bg-white border border-cyan-300 rounded-xl text-xs text-[#053229] focus:outline-none focus:ring-1 focus:ring-cyan-600"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={handleReject}
                  disabled={submitting}
                  className="px-4 py-2 bg-red-600 hover:bg-red-700 active:scale-95 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  <span>{submitting ? 'Processing...' : 'Deny Application'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleHRVerify}
                  disabled={submitting || !isDelegationAccepted}
                  title={!isDelegationAccepted ? 'Colleague must accept delegated duties first' : undefined}
                  className="px-5 py-2 bg-cyan-700 hover:bg-cyan-800 active:scale-95 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5 text-cyan-200" />
                  <span>{submitting ? 'Processing...' : 'Verify Application (Send to CEO)'}</span>
                </button>
              </div>
            </div>
          )}

          {/* HR BANNER WHEN ALREADY VERIFIED */}
          {isHR && isHRVerifiedStatus(leave.status) && (
            <div className="p-4 bg-cyan-50/80 border border-cyan-200 rounded-2xl flex items-start justify-between gap-3 text-xs text-cyan-950">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-cyan-700 shrink-0 mt-0.5" />
                <div>
                  <strong className="block text-cyan-900 font-bold">Verified by HR &bull; Awaiting Executive Decision</strong>
                  <span>
                    This leave application has been verified by HR. It is queued in the CEO Cockpit awaiting final approval and quota deduction.
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={handleReject}
                disabled={submitting}
                className="px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0"
              >
                Deny Application
              </button>
            </div>
          )}

          {/* TIER 3: CEO EXECUTIVE DECISION BOX (For Pending Designated, Pending HR, or HR-Verified Leaves when viewed by CEO) */}
          {isCEO && isActivePendingLeaveStatus(leave.status) && (
            <div className="bg-emerald-50/70 border border-emerald-300 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Shield className="w-4 h-4 text-emerald-800" />
                  <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-950">
                    Tier 3 &bull; CEO Executive Decision &amp; Quota Sign-off
                  </h4>
                </div>
                {isHRVerifiedStatus(leave.status) && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-100 text-cyan-900 border border-cyan-300">
                    Pre-vetted &bull; HR Verified
                  </span>
                )}
              </div>

              <p className="text-xs text-emerald-900">
                Approving this application will authorize the absence and automatically deduct <strong>{Number(leave.days_count) === 0.5 ? '0.5 days (Half Day)' : `${leave.days_count} days`}</strong> from {staffName}&apos;s annual leave quota balance.
              </p>

              <div>
                <label className="text-[11px] font-mono uppercase font-bold text-emerald-950 block mb-1">
                  CEO Remarks / Operational Sign-off (Optional)
                </label>
                <textarea
                  rows={2}
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  placeholder="e.g. Approved. Project delivery milestones re-aligned with client..."
                  className="w-full px-3.5 py-2 bg-white border border-emerald-300 rounded-xl text-xs text-[#053229] focus:outline-none focus:ring-1 focus:ring-emerald-700"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={handleReject}
                  disabled={submitting}
                  className="px-4 py-2 bg-red-600 hover:bg-red-700 active:scale-95 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  <span>{submitting ? 'Processing...' : 'Deny Application'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleCEOApprove}
                  disabled={submitting}
                  className="px-5 py-2 bg-[#053229] hover:bg-[#074337] active:scale-95 text-[#E1D4C2] rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5 text-[#72B0AB]" />
                  <span>{submitting ? 'Processing...' : 'Approve & Deduct Quota'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Non-Management Staff Notice */}
          {!canApproveLeave && !isCurrentUserDesignatedApprover && (
            <div className="p-4 bg-white border border-[#A78D78]/25 rounded-2xl flex items-start gap-3 text-xs text-[#355E58]">
              <Info className="w-4 h-4 text-[#72B0AB] shrink-0 mt-0.5" />
              <div>
                <strong className="text-[#053229] block">Leave Governance Compliance:</strong>
                All employee leave applications are routed through Designated Approver Tier-1 sign-off, HR Verification, and final CEO Approval.
              </div>
            </div>
          )}
        </div>

        {/* =========================================================
            FOOTER BAR
        ========================================================= */}
        <div className="bg-white border-t border-[#A78D78]/20 px-6 py-3.5 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3">
            {(user?.id === (leave.user_id || leave.user?.id) || isCEO || isHR) && (
              <button
                type="button"
                onClick={handleDeleteLeaveFromModal}
                disabled={submitting}
                className="px-3 py-1.5 rounded-xl border border-rose-300 bg-rose-50 hover:bg-rose-100 active:scale-95 text-rose-700 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs disabled:opacity-50"
                title="Delete this leave application"
              >
                <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                <span>{isApprovedLeaveStatus(leave.status) ? 'Cancel & Restore Quota' : 'Delete Leave'}</span>
              </button>
            )}
            <div className="text-[11px] font-mono text-[#355E58]">
              Reference ID: <span className="font-bold text-[#053229]">{leave.id.slice(0, 8)}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 border border-[#A78D78]/30 hover:bg-[#FAF8F5] text-[#053229] rounded-xl text-xs font-bold transition-all cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
