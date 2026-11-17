'use client';

import React, { useState } from 'react';
import { studioToast } from '@/lib/toast';
import {
  X,
  User,
  Calendar,
  Mail,
  Phone,
  Building,
  Briefcase,
  MapPin,
  CreditCard,
  Shield,
  FileText,
  Copy,
  Check,
  Trash2,
  Edit2,
  Heart,
  Home,
  Clock,
  Sparkles
} from 'lucide-react';
import { EmployeeExtendedRecord } from '@/app/api/hr/employees/route';

interface EmployeeDossierModalProps {
  isOpen: boolean;
  onClose: () => void;
  employee: EmployeeExtendedRecord | null;
  onEdit: (employee: EmployeeExtendedRecord) => void;
  onRemove: (employee: EmployeeExtendedRecord) => void;
}

export default function EmployeeDossierModal({
  isOpen,
  onClose,
  employee,
  onEdit,
  onRemove,
}: EmployeeDossierModalProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  if (!isOpen || !employee) return null;

  const handleCopy = (text: string, key: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    studioToast.info('Copied to Clipboard', text);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const remainingLeaves =
    (employee.allocated_leaves_per_year ?? 18) - (employee.leaves_taken ?? 0);

  return (
    <div className="fixed inset-0 z-[100] bg-[#053229]/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 md:p-8 animate-in fade-in duration-150">
      <div className="bg-[#FAF8F5] border border-[#A78D78]/30 rounded-3xl w-full max-w-3xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150 text-[#053229]">
        
        {/* Header Bar */}
        <div className="bg-[#053229] text-[#E1D4C2] px-6 py-4 border-b border-[#A78D78]/30 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-[#72B0AB] text-[#053229] font-black flex items-center justify-center text-lg shadow-sm shrink-0">
              {employee.full_name?.charAt(0)?.toUpperCase() || 'E'}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#BCDDDC]">
                  Employee Dossier &bull; Master HR Record
                </span>
                {employee.employee_id && (
                  <span className="px-2 py-0.2 rounded-full text-[10px] font-mono font-bold bg-[#72B0AB]/20 text-[#72B0AB] border border-[#72B0AB]/40">
                    {employee.employee_id}
                  </span>
                )}
                <span
                  className={`px-2 py-0.2 rounded-full text-[9px] font-bold uppercase ${
                    employee.is_active && employee.employment_status !== 'resigned'
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                      : 'bg-red-500/20 text-red-300 border border-red-500/30'
                  }`}
                >
                  {employee.employment_status || (employee.is_active ? 'Active' : 'Offboarded')}
                </span>
              </div>
              <h2 className="text-lg font-bold text-white mt-0.5">
                {employee.full_name}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onEdit(employee)}
              className="px-3 py-1.5 rounded-xl bg-[#355E58] hover:bg-[#72B0AB] hover:text-[#053229] text-[#E1D4C2] text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
              title="Edit Profile"
            >
              <Edit2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Edit Profile</span>
            </button>
            <button
              type="button"
              onClick={() => onRemove(employee)}
              className="p-1.5 rounded-xl bg-red-600/30 hover:bg-red-600 text-red-200 hover:text-white transition-all cursor-pointer"
              title="Remove Employee"
            >
              <Trash2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-[#E1D4C2] transition-colors cursor-pointer"
              title="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
          
          {/* Quick Stats Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-3 shadow-2xs">
              <span className="text-[10px] font-mono font-bold uppercase text-[#355E58] block">Department</span>
              <div className="font-extrabold text-sm text-[#053229] uppercase mt-0.5 truncate">
                {employee.department.replace('_', ' ')}
              </div>
            </div>

            <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-3 shadow-2xs">
              <span className="text-[10px] font-mono font-bold uppercase text-[#355E58] block">Designation</span>
              <div className="font-extrabold text-sm text-[#053229] mt-0.5 truncate">
                {employee.designation || 'Staff Associate'}
              </div>
            </div>

            <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-3 shadow-2xs">
              <span className="text-[10px] font-mono font-bold uppercase text-[#355E58] block">Work Location</span>
              <div className="font-extrabold text-sm text-[#053229] capitalize mt-0.5 truncate">
                {employee.work_location || 'Studio'}
              </div>
            </div>

            <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-3 shadow-2xs">
              <span className="text-[10px] font-mono font-bold uppercase text-[#355E58] block">Annual Leave Balance</span>
              <div className="font-extrabold text-sm text-emerald-800 mt-0.5">
                {remainingLeaves} <span className="text-xs font-normal text-[#355E58]">/ {employee.allocated_leaves_per_year ?? 18}d</span>
              </div>
            </div>
          </div>

          {/* Section 1: Personal & Demographic Info */}
          <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-4.5 shadow-2xs space-y-3">
            <div className="flex items-center gap-2 border-b border-[#A78D78]/15 pb-2 text-[#355E58]">
              <User className="w-4 h-4 text-[#72B0AB]" />
              <h4 className="font-bold text-xs uppercase tracking-wider text-[#053229] font-mono">
                1. Personal &amp; Demographic Records
              </h4>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
              <div>
                <span className="text-[10px] font-mono text-[#A78D78] uppercase block">Date of Birth (DOB)</span>
                <span className="font-bold text-[#053229]">{employee.date_of_birth || '—'}</span>
              </div>

              <div>
                <span className="text-[10px] font-mono text-[#A78D78] uppercase block">Blood Group</span>
                <span className="inline-block px-2 py-0.5 rounded-lg bg-red-50 text-red-800 font-bold border border-red-200">
                  {employee.blood_group || '—'}
                </span>
              </div>

              <div>
                <span className="text-[10px] font-mono text-[#A78D78] uppercase block">Marital Status</span>
                <span className="font-bold text-[#053229] capitalize">{employee.marital_status || 'Single'}</span>
              </div>

              {employee.anniversary_date && (
                <div>
                  <span className="text-[10px] font-mono text-[#A78D78] uppercase block">Marriage Anniversary</span>
                  <span className="font-bold text-[#053229]">{employee.anniversary_date}</span>
                </div>
              )}

              <div>
                <span className="text-[10px] font-mono text-[#A78D78] uppercase block">Father / Spouse / Reference</span>
                <span className="font-bold text-[#053229]">{employee.father_or_spouse_name || employee.emergency_contact_name || '—'}</span>
              </div>

              <div>
                <span className="text-[10px] font-mono text-[#A78D78] uppercase block">COA Registration Number</span>
                <span className="font-mono font-bold text-[#053229]">{employee.coa_registration_number || '—'}</span>
              </div>
            </div>
          </div>

          {/* Section 2: Contact & Addresses */}
          <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-4.5 shadow-2xs space-y-3">
            <div className="flex items-center gap-2 border-b border-[#A78D78]/15 pb-2 text-[#355E58]">
              <Mail className="w-4 h-4 text-[#72B0AB]" />
              <h4 className="font-bold text-xs uppercase tracking-wider text-[#053229] font-mono">
                2. Contact &amp; Residential Addresses
              </h4>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <span className="text-[10px] font-mono text-[#A78D78] uppercase block">Official Email</span>
                <span className="font-bold text-[#053229]">{employee.email}</span>
              </div>

              <div>
                <span className="text-[10px] font-mono text-[#A78D78] uppercase block">Personal Email</span>
                <span className="font-bold text-[#053229]">{employee.personal_email || '—'}</span>
              </div>

              <div>
                <span className="text-[10px] font-mono text-[#A78D78] uppercase block">Primary Contact Number</span>
                <span className="font-bold text-[#053229]">{employee.phone || '—'}</span>
              </div>

              <div>
                <span className="text-[10px] font-mono text-[#A78D78] uppercase block">Emergency Contact</span>
                <span className="font-bold text-[#053229]">
                  {employee.emergency_contact || '—'}
                  {employee.emergency_contact_name && (
                    <span className="text-[11px] text-[#355E58] block">({employee.emergency_contact_name})</span>
                  )}
                </span>
              </div>

              <div className="sm:col-span-2">
                <span className="text-[10px] font-mono text-[#A78D78] uppercase block">Current Address</span>
                <p className="font-medium text-[#053229] bg-[#FAF8F5] p-2.5 rounded-xl border border-[#A78D78]/20 mt-0.5">
                  {employee.current_address || '—'}
                </p>
              </div>

              <div className="sm:col-span-2">
                <span className="text-[10px] font-mono text-[#A78D78] uppercase block">Permanent Address</span>
                <p className="font-medium text-[#053229] bg-[#FAF8F5] p-2.5 rounded-xl border border-[#A78D78]/20 mt-0.5">
                  {employee.permanent_address || employee.current_address || '—'}
                </p>
              </div>
            </div>
          </div>

          {/* Section 3: Statutory & Banking Details */}
          <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-4.5 shadow-2xs space-y-3">
            <div className="flex items-center gap-2 border-b border-[#A78D78]/15 pb-2 text-[#355E58]">
              <CreditCard className="w-4 h-4 text-[#72B0AB]" />
              <h4 className="font-bold text-xs uppercase tracking-wider text-[#053229] font-mono">
                3. Statutory Verification &amp; Banking Details
              </h4>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="bg-[#FAF8F5] p-3 rounded-xl border border-[#A78D78]/20 flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-mono text-[#A78D78] uppercase block">Aadhar Card Number</span>
                  <span className="font-mono font-bold text-sm text-[#053229]">{employee.aadhar_number || '—'}</span>
                </div>
                {employee.aadhar_number && (
                  <button
                    type="button"
                    onClick={() => handleCopy(employee.aadhar_number || '', 'aadhar')}
                    className="p-1.5 rounded-lg hover:bg-white text-[#355E58] cursor-pointer"
                    title="Copy Aadhar"
                  >
                    {copiedKey === 'aadhar' ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                  </button>
                )}
              </div>

              <div className="bg-[#FAF8F5] p-3 rounded-xl border border-[#A78D78]/20 flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-mono text-[#A78D78] uppercase block">PAN Card Number</span>
                  <span className="font-mono font-bold text-sm text-[#053229] uppercase">{employee.pan_number || '—'}</span>
                </div>
                {employee.pan_number && (
                  <button
                    type="button"
                    onClick={() => handleCopy(employee.pan_number || '', 'pan')}
                    className="p-1.5 rounded-lg hover:bg-white text-[#355E58] cursor-pointer"
                    title="Copy PAN"
                  >
                    {copiedKey === 'pan' ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                  </button>
                )}
              </div>

              <div>
                <span className="text-[10px] font-mono text-[#A78D78] uppercase block">Bank Name</span>
                <span className="font-bold text-[#053229]">{employee.bank_name || '—'}</span>
              </div>

              <div>
                <span className="text-[10px] font-mono text-[#A78D78] uppercase block">Account Number</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-[#053229]">{employee.bank_account_number || '—'}</span>
                  {employee.bank_account_number && (
                    <button
                      type="button"
                      onClick={() => handleCopy(employee.bank_account_number || '', 'bank')}
                      className="p-1 rounded text-[#355E58] hover:bg-white cursor-pointer"
                    >
                      {copiedKey === 'bank' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  )}
                </div>
              </div>

              <div>
                <span className="text-[10px] font-mono text-[#A78D78] uppercase block">IFSC Code</span>
                <span className="font-mono font-bold text-[#053229] uppercase">{employee.bank_ifsc_code || '—'}</span>
              </div>

              <div>
                <span className="text-[10px] font-mono text-[#A78D78] uppercase block">UAN / PF Number</span>
                <span className="font-mono font-bold text-[#053229]">{employee.uan_pf_number || '—'}</span>
              </div>
            </div>
          </div>

          {/* Section 4: Operational Governance Privileges */}
          <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-4.5 shadow-2xs space-y-2">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#355E58]">
              Operational Governance Permissions
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
              <div className={`p-2 rounded-xl border flex items-center gap-1.5 ${employee.can_log_blocker ? 'bg-emerald-50 text-emerald-900 border-emerald-200' : 'bg-zinc-50 text-zinc-400 border-zinc-200'}`}>
                <Check className="w-3.5 h-3.5" />
                <span>Log Blockers</span>
              </div>
              <div className={`p-2 rounded-xl border flex items-center gap-1.5 ${employee.can_release_gfc ? 'bg-emerald-50 text-emerald-900 border-emerald-200' : 'bg-zinc-50 text-zinc-400 border-zinc-200'}`}>
                <Check className="w-3.5 h-3.5" />
                <span>Release GFC</span>
              </div>
              <div className={`p-2 rounded-xl border flex items-center gap-1.5 ${employee.can_advance_stage ? 'bg-emerald-50 text-emerald-900 border-emerald-200' : 'bg-zinc-50 text-zinc-400 border-zinc-200'}`}>
                <Check className="w-3.5 h-3.5" />
                <span>Sign off Stages</span>
              </div>
              <div className={`p-2 rounded-xl border flex items-center gap-1.5 ${employee.can_approve_budget ? 'bg-emerald-50 text-emerald-900 border-emerald-200' : 'bg-zinc-50 text-zinc-400 border-zinc-200'}`}>
                <Check className="w-3.5 h-3.5" />
                <span>Approve Budgets</span>
              </div>
            </div>
          </div>

        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-white border-t border-[#A78D78]/20 flex items-center justify-between gap-3 shrink-0">
          <div className="text-[11px] font-mono text-[#A78D78]">
            Personnel Record ID: {employee.id.slice(0, 8)}...
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onRemove(employee)}
              className="px-4 py-2 border border-red-200 text-red-700 hover:bg-red-50 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Remove</span>
            </button>
            <button
              type="button"
              onClick={() => onEdit(employee)}
              className="px-4 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Edit2 className="w-3.5 h-3.5 text-[#72B0AB]" />
              <span>Edit Details</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-[#A78D78]/30 hover:bg-[#FAF8F5] text-[#053229] rounded-xl text-xs font-bold cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}
