'use client';

import React, { useState } from 'react';
import { studioToast } from '@/lib/toast';
import {
  AlertTriangle,
  Trash2,
  UserX,
  X,
  Loader2,
  ShieldAlert,
  Building,
  Mail,
  CheckCircle2
} from 'lucide-react';

interface RemoveEmployeeModalProps {
  isOpen: boolean;
  onClose: () => void;
  employee: {
    id: string;
    employee_id?: string;
    full_name: string;
    email: string;
    department: string;
    designation?: string;
  } | null;
  onEmployeeRemoved: () => void;
}

export default function RemoveEmployeeModal({
  isOpen,
  onClose,
  employee,
  onEmployeeRemoved,
}: RemoveEmployeeModalProps) {
  const [submitting, setSubmitting] = useState(false);
  const [removalMode, setRemovalMode] = useState<'permanent' | 'deactivate'>('permanent');
  const [reason, setReason] = useState('Employment tenure concluded');

  const isSuperAdmin = (employee?.department || '').toLowerCase().trim() === 'super_admin' || employee?.email === 'superadmin@archemist.com';

  if (!isOpen || !employee) return null;

  const handleConfirmRemove = async () => {
    if (isSuperAdmin) {
      studioToast.error('Action Blocked', 'Root Super Admin account cannot be removed or offboarded.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/hr/delete-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: employee.id,
          mode: removalMode,
          reason: reason.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to remove employee');
      }

      studioToast.success(
        removalMode === 'permanent' ? 'Employee Record Removed' : 'Employee Offboarded',
        data.message || `${employee.full_name} has been processed from studio roster.`
      );

      onEmployeeRemoved();
      onClose();
    } catch (err: unknown) {
      console.error('Removal failed:', err);
      const msg = err instanceof Error ? err.message : 'Could not remove employee';
      studioToast.error('Removal Failed', msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[110] bg-[#053229]/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 animate-in fade-in duration-150">
      <div className="bg-white border border-[#A78D78]/30 rounded-3xl w-full max-w-lg shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150 text-[#053229]">
        
        {/* Header */}
        <div className="px-6 py-4.5 bg-gradient-to-r from-red-950 to-red-900 text-white flex items-center justify-between border-b border-red-800/40">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-red-800 text-white flex items-center justify-center shadow-xs">
              <UserX className="w-5 h-5 text-red-200" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base text-white">
                  Remove Employee from Studio
                </h3>
                <span className="px-2 py-0.2 rounded-full text-[9px] font-mono font-bold bg-red-800 text-red-100 uppercase">
                  HR Action
                </span>
              </div>
              <p className="text-[11px] text-red-200/80">
                Offboard or permanently delete personnel records & credentials
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-white/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4 text-xs">
          
          {/* Target Employee Info Card */}
          <div className="bg-[#FAF8F5] border border-[#A78D78]/25 rounded-2xl p-4 flex items-center justify-between gap-3 shadow-2xs">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-sm text-[#053229]">
                  {employee.full_name}
                </span>
                {employee.employee_id && (
                  <span className="px-1.5 py-0.2 rounded text-[10px] font-mono font-bold bg-[#053229] text-[#E1D4C2]">
                    {employee.employee_id}
                  </span>
                )}
              </div>
              <div className="text-[11px] text-[#355E58] flex items-center gap-2 mt-1">
                <span>{employee.designation || 'Staff Associate'}</span>
                <span>&bull;</span>
                <span className="uppercase font-semibold">{employee.department.replace('_', ' ')}</span>
              </div>
              <div className="text-[10px] font-mono text-[#A78D78] mt-0.5">
                {employee.email}
              </div>
            </div>

            <div className="w-10 h-10 rounded-full bg-red-100 text-red-800 font-bold flex items-center justify-center shrink-0">
              {employee.full_name?.charAt(0)?.toUpperCase()}
            </div>
          </div>

          {/* Removal Mode Options */}
          <div className="space-y-2">
            <label className="text-[11px] font-mono uppercase font-bold text-[#355E58] block">
              Choose Removal Method
            </label>

            <div className="grid grid-cols-1 gap-2.5">
              <label
                onClick={() => setRemovalMode('permanent')}
                className={`p-3.5 rounded-2xl border transition-all cursor-pointer flex items-start gap-3 ${
                  removalMode === 'permanent'
                    ? 'bg-red-50/80 border-red-300 ring-2 ring-red-200'
                    : 'bg-white border-[#A78D78]/25 hover:bg-[#FAF8F5]'
                }`}
              >
                <input
                  type="radio"
                  name="removalMode"
                  checked={removalMode === 'permanent'}
                  onChange={() => setRemovalMode('permanent')}
                  className="mt-0.5 text-red-600 focus:ring-0 cursor-pointer"
                />
                <div>
                  <div className="font-bold text-red-950 flex items-center gap-1.5">
                    <Trash2 className="w-3.5 h-3.5 text-red-600" />
                    <span>Permanently Remove &amp; Delete Account</span>
                  </div>
                  <p className="text-[11px] text-red-900/80 mt-0.5 leading-relaxed">
                    Completely revokes login access, deletes profile records, and removes them from all studio counts. Recommended for mistaken additions.
                  </p>
                </div>
              </label>

              <label
                onClick={() => setRemovalMode('deactivate')}
                className={`p-3.5 rounded-2xl border transition-all cursor-pointer flex items-start gap-3 ${
                  removalMode === 'deactivate'
                    ? 'bg-amber-50/80 border-amber-300 ring-2 ring-amber-200'
                    : 'bg-white border-[#A78D78]/25 hover:bg-[#FAF8F5]'
                }`}
              >
                <input
                  type="radio"
                  name="removalMode"
                  checked={removalMode === 'deactivate'}
                  onChange={() => setRemovalMode('deactivate')}
                  className="mt-0.5 text-amber-600 focus:ring-0 cursor-pointer"
                />
                <div>
                  <div className="font-bold text-amber-950 flex items-center gap-1.5">
                    <UserX className="w-3.5 h-3.5 text-amber-700" />
                    <span>Mark as Offboarded / Resigned (Deactivate)</span>
                  </div>
                  <p className="text-[11px] text-amber-900/80 mt-0.5 leading-relaxed">
                    Deactivates their account and removes them from active counts, but preserves attendance and historical compliance audit trails.
                  </p>
                </div>
              </label>
            </div>
          </div>

          {/* Reason Input */}
          <div>
            <label className="text-[11px] font-mono uppercase font-bold text-[#355E58] block mb-1">
              Offboarding Reason / Notes
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Resigned to pursue higher education; handover completed"
              className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl text-xs text-[#053229] focus:outline-none focus:ring-1 focus:ring-red-400"
            />
          </div>

          {/* Warning Banner */}
          {isSuperAdmin ? (
            <div className="p-3.5 bg-red-100 border border-red-300 rounded-2xl text-red-950 flex items-start gap-2.5">
              <ShieldAlert className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
              <div>
                <strong className="block text-xs font-bold text-red-950">Protected Super Admin Account</strong>
                <p className="text-[11px] text-red-900 mt-0.5">
                  This account holds root architectural governance credentials and cannot be deleted, deactivated, or offboarded by any user.
                </p>
              </div>
            </div>
          ) : (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-900 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span className="text-[11px] leading-relaxed">
                <strong>Caution:</strong> This action cannot be automatically undone. All staff summary metrics, department counts, and live rosters will be updated immediately.
              </span>
            </div>
          )}

        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-[#FAF8F5] border-t border-[#A78D78]/20 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="px-4 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#355E58] hover:bg-white transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirmRemove}
            disabled={submitting || isSuperAdmin}
            className="px-5 py-2 bg-red-600 hover:bg-red-700 active:scale-95 text-white rounded-xl text-xs font-bold transition-all shadow-md flex items-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-white" />
                <span>Processing Removal...</span>
              </>
            ) : (
              <>
                <Trash2 className="w-4 h-4 text-white" />
                <span>
                  {isSuperAdmin
                    ? 'Removal Prohibited'
                    : removalMode === 'permanent'
                    ? 'Delete Employee Permanently'
                    : 'Confirm Offboarding'}
                </span>
              </>
            )}
          </button>
        </div>

      </div>
    </div>
  );
}
