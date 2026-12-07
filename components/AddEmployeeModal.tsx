'use client';

import React, { useState, useEffect } from 'react';
import { studioToast } from '@/lib/toast';
import {
  X,
  UserPlus,
  Mail,
  Phone,
  Shield,
  Briefcase,
  Building,
  Calendar,
  Lock,
  Loader2,
  Check,
  AlertCircle,
  MapPin,
  Clock,
  Sparkles,
  Key,
  CreditCard,
  User,
  Heart,
  Home,
  FileText
} from 'lucide-react';

interface AddEmployeeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onEmployeeAdded?: () => void;
}

export default function AddEmployeeModal({
  isOpen,
  onClose,
  onEmployeeAdded,
}: AddEmployeeModalProps) {
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [activeTab, setActiveTab] = useState<'personal' | 'employment' | 'contact' | 'banking' | 'governance'>('personal');
  const [sameAddress, setSameAddress] = useState(false);

  const initialForm = {
    employee_id: '',
    full_name: '',
    email: '',
    personal_email: '',
    phone: '',
    emergency_contact: '',
    emergency_contact_name: '',
    father_or_spouse_name: '',
    department: 'architecture',
    designation: '',
    role_title: '',
    coa_registration_number: '',
    date_of_birth: '1995-01-01',
    joining_date: new Date().toISOString().split('T')[0],
    employment_type: 'full_time',
    employment_status: 'active',
    work_location: 'studio',
    blood_group: 'O+',
    marital_status: 'single',
    anniversary_date: '',
    current_address: '',
    permanent_address: '',
    aadhar_number: '',
    pan_number: '',
    bank_name: 'HDFC Bank',
    bank_account_number: '',
    bank_ifsc_code: '',
    uan_pf_number: '',
    allocated_leaves_per_year: 18,
    default_password: 'Archemist@123',
    can_log_blocker: true,
    can_approve_budget: false,
    can_advance_stage: false,
    can_release_gfc: false,
  };

  const [form, setForm] = useState(initialForm);

  // Fetch next employee code on open
  useEffect(() => {
    if (isOpen) {
      fetch('/api/hr/employees')
        .then((r) => r.json())
        .then((data) => {
          if (data?.nextEmpCode) {
            setForm((prev) => ({ ...prev, employee_id: data.nextEmpCode }));
          }
        })
        .catch(() => {});
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSameAddressToggle = (checked: boolean) => {
    setSameAddress(checked);
    if (checked) {
      setForm((prev) => ({ ...prev, permanent_address: prev.current_address }));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!form.full_name.trim()) {
      studioToast.error('Name Required', 'Please enter the employee full name.');
      setActiveTab('personal');
      return;
    }

    if (!form.email.trim() || !form.email.includes('@')) {
      studioToast.error('Valid Email Required', 'Please provide a valid company email address.');
      setActiveTab('contact');
      return;
    }

    if (!form.designation.trim()) {
      studioToast.error('Designation Required', 'Please specify the employee designation or job title.');
      setActiveTab('employment');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/hr/create-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          permanent_address: sameAddress ? form.current_address : form.permanent_address,
          allocated_leaves_per_year: Number(form.allocated_leaves_per_year) || 18,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Failed to create employee profile');
      }

      studioToast.success(
        'Personnel Enrolled Successfully',
        `${form.full_name} (${data.employee_id || form.employee_id}) onboarded in ${form.department.replace('_', ' ')}. All records saved.`
      );

      setForm(initialForm);
      if (onEmployeeAdded) {
        onEmployeeAdded();
      }
      onClose();
    } catch (err: unknown) {
      console.error('Error creating employee:', err);
      studioToast.error(
        'Enrollment Failed',
        err instanceof Error ? err.message : 'Could not save employee data.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] bg-[#053229]/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-white border border-[#A78D78]/30 rounded-3xl w-full max-w-3xl max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        
        {/* Modal Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-[#053229] to-[#074337] text-[#E1D4C2] flex items-center justify-between shrink-0 border-b border-[#A78D78]/20">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-[#72B0AB]/20 border border-[#72B0AB]/40 text-[#72B0AB]">
              <UserPlus className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-sm md:text-base text-[#E1D4C2]">
                  Onboard New Studio Personnel
                </h3>
                <span className="px-2 py-0.2 rounded-full text-[9px] font-mono font-bold bg-[#72B0AB]/20 text-[#BCDDDC] border border-[#72B0AB]/30 uppercase">
                  HR Master Sheet
                </span>
              </div>
              <p className="text-[11px] text-[#A78D78]">
                Enroll employee credentials, assign department, record banking, aadhar, blood group &amp; leave quota
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-[#355E58]/50 text-[#E1D4C2] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-6 pt-3 pb-2 bg-[#FAF8F5] border-b border-[#A78D78]/20 flex items-center gap-1.5 overflow-x-auto shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('personal')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
              activeTab === 'personal'
                ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
                : 'text-[#355E58] hover:bg-white border border-transparent hover:border-[#A78D78]/20'
            }`}
          >
            <User className="w-3.5 h-3.5" />
            <span>1. Personal &amp; Identity</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('employment')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
              activeTab === 'employment'
                ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
                : 'text-[#355E58] hover:bg-white border border-transparent hover:border-[#A78D78]/20'
            }`}
          >
            <Briefcase className="w-3.5 h-3.5" />
            <span>2. Role &amp; Terms</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('contact')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
              activeTab === 'contact'
                ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
                : 'text-[#355E58] hover:bg-white border border-transparent hover:border-[#A78D78]/20'
            }`}
          >
            <Mail className="w-3.5 h-3.5" />
            <span>3. Contact &amp; Address</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('banking')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
              activeTab === 'banking'
                ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
                : 'text-[#355E58] hover:bg-white border border-transparent hover:border-[#A78D78]/20'
            }`}
          >
            <CreditCard className="w-3.5 h-3.5" />
            <span>4. Statutory &amp; Bank</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('governance')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
              activeTab === 'governance'
                ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
                : 'text-[#355E58] hover:bg-white border border-transparent hover:border-[#A78D78]/20'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            <span>5. Access &amp; Quota</span>
          </button>
        </div>

        {/* Modal Form */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-4 text-xs text-[#053229]">
          
          {/* TAB 1: PERSONAL & IDENTITY */}
          {activeTab === 'personal' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div className="flex items-center justify-between border-b border-[#A78D78]/20 pb-2">
                <div>
                  <h4 className="font-bold text-xs uppercase tracking-wider text-[#053229]">
                    Personal Demographics &amp; Core Identity
                  </h4>
                  <p className="text-[11px] text-[#A78D78]">Required for employee records &amp; statutory compliance</p>
                </div>
                <div className="bg-[#FAF8F5] px-3 py-1 rounded-xl border border-[#A78D78]/25 font-mono text-xs font-bold text-[#053229]">
                  Emp Code: <span className="text-emerald-800">{form.employee_id || 'ARC-AUTO'}</span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-[11px] font-bold text-[#053229] mb-1">
                    Employee Code / ID
                  </label>
                  <input
                    type="text"
                    value={form.employee_id}
                    onChange={(e) => setForm({ ...form, employee_id: e.target.value })}
                    placeholder="e.g. ARC-011"
                    className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl font-mono font-bold text-xs text-[#053229] focus:outline-none focus:ring-1 focus:ring-[#72B0AB]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-[#053229] mb-1">
                    Full Name of Employee <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Ar. Rohan Deshmukh"
                    value={form.full_name}
                    onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                    className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl font-bold text-xs text-[#053229] focus:outline-none focus:ring-1 focus:ring-[#72B0AB]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#053229] mb-1">
                    Date of Birth (DOB)
                  </label>
                  <input
                    type="date"
                    value={form.date_of_birth}
                    onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })}
                    className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl font-mono text-xs text-[#053229] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#053229] mb-1">
                    Blood Group
                  </label>
                  <select
                    value={form.blood_group}
                    onChange={(e) => setForm({ ...form, blood_group: e.target.value })}
                    className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl font-bold text-xs text-[#053229] focus:outline-none"
                  >
                    <option value="A+">A+</option>
                    <option value="A-">A-</option>
                    <option value="B+">B+</option>
                    <option value="B-">B-</option>
                    <option value="O+">O+</option>
                    <option value="O-">O-</option>
                    <option value="AB+">AB+</option>
                    <option value="AB-">AB-</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#053229] mb-1">
                    Marital Status
                  </label>
                  <select
                    value={form.marital_status}
                    onChange={(e) => setForm({ ...form, marital_status: e.target.value })}
                    className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl font-bold text-xs text-[#053229] focus:outline-none"
                  >
                    <option value="single">Single</option>
                    <option value="married">Married</option>
                  </select>
                </div>

                {form.marital_status === 'married' && (
                  <div>
                    <label className="block text-[11px] font-bold text-[#053229] mb-1">
                      Marriage Anniversary Date
                    </label>
                    <input
                      type="date"
                      value={form.anniversary_date}
                      onChange={(e) => setForm({ ...form, anniversary_date: e.target.value })}
                      className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl font-mono text-xs text-[#053229] focus:outline-none"
                    />
                  </div>
                )}

                <div className={form.marital_status === 'married' ? 'sm:col-span-2' : 'sm:col-span-3'}>
                  <label className="block text-[11px] font-bold text-[#053229] mb-1">
                    Father's / Husband's / Guardian Name (Reference)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Ramesh Deshmukh"
                    value={form.father_or_spouse_name}
                    onChange={(e) => setForm({ ...form, father_or_spouse_name: e.target.value })}
                    className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl text-xs text-[#053229] focus:outline-none"
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => setActiveTab('employment')}
                  className="px-4 py-2 bg-[#053229] text-[#E1D4C2] rounded-xl text-xs font-bold hover:bg-[#355E58] transition-colors cursor-pointer"
                >
                  Next: Role &amp; Terms &rarr;
                </button>
              </div>
            </div>
          )}

          {/* TAB 2: ROLE & TERMS */}
          {activeTab === 'employment' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div className="border-b border-[#A78D78]/20 pb-2">
                <h4 className="font-bold text-xs uppercase tracking-wider text-[#053229]">
                  Department Assignment &amp; Employment Terms
                </h4>
                <p className="text-[11px] text-[#A78D78]">Studio role, location, status &amp; registration</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[11px] font-bold text-[#053229] mb-1">
                    Department <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={form.department}
                    onChange={(e) => setForm({ ...form, department: e.target.value })}
                    className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl font-bold text-xs text-[#053229] focus:outline-none"
                  >
                    <option value="architecture">Architecture Studio</option>
                    <option value="site_engineering">Civil &amp; Site Engineering</option>
                    <option value="procurement">Procurement &amp; Trades</option>
                    <option value="hr">People &amp; HR Governance</option>
                    <option value="design">Interior &amp; Spatial Design</option>
                    <option value="finance">Finance &amp; Accounts</option>
                    <option value="admin">Office Administration</option>
                    <option value="ceo">Executive Leadership</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#053229] mb-1">
                    Designation / Job Title <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Senior Project Architect"
                    value={form.designation}
                    onChange={(e) => setForm({ ...form, designation: e.target.value })}
                    className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl font-semibold text-xs text-[#053229] focus:outline-none focus:ring-1 focus:ring-[#72B0AB]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#053229] mb-1">
                    Specialization / Sub-Role
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. BIM Lead / Quality Audits"
                    value={form.role_title}
                    onChange={(e) => setForm({ ...form, role_title: e.target.value })}
                    className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl text-xs text-[#053229] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#053229] mb-1">
                    Date of Joining (DOJ)
                  </label>
                  <input
                    type="date"
                    value={form.joining_date}
                    onChange={(e) => setForm({ ...form, joining_date: e.target.value })}
                    className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl font-mono text-xs text-[#053229] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#053229] mb-1">
                    Employment Type
                  </label>
                  <select
                    value={form.employment_type}
                    onChange={(e) => setForm({ ...form, employment_type: e.target.value })}
                    className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl font-bold text-xs text-[#053229] focus:outline-none"
                  >
                    <option value="full_time">Full-Time Personnel</option>
                    <option value="probation">Probationary Associate</option>
                    <option value="contract">Contractual Associate</option>
                    <option value="intern">Architectural Intern</option>
                    <option value="consultant">Technical Consultant</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#053229] mb-1">
                    Employment Status
                  </label>
                  <select
                    value={form.employment_status}
                    onChange={(e) => setForm({ ...form, employment_status: e.target.value })}
                    className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl font-bold text-xs text-[#053229] focus:outline-none"
                  >
                    <option value="active">Active</option>
                    <option value="probation">On Probation</option>
                    <option value="confirmed">Confirmed</option>
                    <option value="notice_period">Notice Period</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#053229] mb-1">
                    Primary Work Location
                  </label>
                  <select
                    value={form.work_location}
                    onChange={(e) => setForm({ ...form, work_location: e.target.value })}
                    className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl font-bold text-xs text-[#053229] focus:outline-none"
                  >
                    <option value="studio">Main Studio / Head Office</option>
                    <option value="site">Project Site Field</option>
                    <option value="hybrid">Hybrid (Studio &amp; Site)</option>
                    <option value="remote">Remote</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#053229] mb-1">
                    COA Registration Number (Architects)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. CA/2023/98765 (Optional)"
                    value={form.coa_registration_number}
                    onChange={(e) => setForm({ ...form, coa_registration_number: e.target.value })}
                    className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl font-mono text-xs text-[#053229] focus:outline-none"
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-between">
                <button
                  type="button"
                  onClick={() => setActiveTab('personal')}
                  className="px-4 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#355E58] hover:bg-[#FAF8F5] cursor-pointer"
                >
                  &larr; Back
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('contact')}
                  className="px-4 py-2 bg-[#053229] text-[#E1D4C2] rounded-xl text-xs font-bold hover:bg-[#355E58] transition-colors cursor-pointer"
                >
                  Next: Contact &amp; Address &rarr;
                </button>
              </div>
            </div>
          )}

          {/* TAB 3: CONTACT & ADDRESSES */}
          {activeTab === 'contact' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div className="border-b border-[#A78D78]/20 pb-2">
                <h4 className="font-bold text-xs uppercase tracking-wider text-[#053229]">
                  Communication &amp; Residential Address Records
                </h4>
                <p className="text-[11px] text-[#A78D78]">Official communication, emergency contacts &amp; permanent residences</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[11px] font-bold text-[#053229] mb-1">
                    Corporate Email (Login Username) <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="e.g. rohan.d@archemist.com"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl font-semibold text-xs text-[#053229] focus:outline-none focus:ring-1 focus:ring-[#72B0AB]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#053229] mb-1">
                    Personal Email Address
                  </label>
                  <input
                    type="email"
                    placeholder="e.g. rohan.personal@gmail.com"
                    value={form.personal_email}
                    onChange={(e) => setForm({ ...form, personal_email: e.target.value })}
                    className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl text-xs text-[#053229] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#053229] mb-1">
                    Primary Mobile Phone Number <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="tel"
                    required
                    placeholder="e.g. +91 98200 88990"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl font-semibold text-xs text-[#053229] focus:outline-none focus:ring-1 focus:ring-[#72B0AB]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#053229] mb-1">
                    Emergency Contact Name &amp; Relation
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Shalini Deshmukh (Spouse)"
                    value={form.emergency_contact_name}
                    onChange={(e) => setForm({ ...form, emergency_contact_name: e.target.value })}
                    className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl text-xs text-[#053229] focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-[#053229] mb-1">
                    Emergency Contact Phone Number
                  </label>
                  <input
                    type="tel"
                    placeholder="e.g. +91 98200 88991"
                    value={form.emergency_contact}
                    onChange={(e) => setForm({ ...form, emergency_contact: e.target.value })}
                    className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl text-xs text-[#053229] focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-[#053229] mb-1">
                    Current Residential Address
                  </label>
                  <textarea
                    rows={2}
                    placeholder="e.g. Flat 402, Sunshine Heights, Baner Road, Pune 411045"
                    value={form.current_address}
                    onChange={(e) => {
                      setForm({ ...form, current_address: e.target.value });
                      if (sameAddress) {
                        setForm((prev) => ({ ...prev, permanent_address: e.target.value }));
                      }
                    }}
                    className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl text-xs text-[#053229] focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-bold text-[#053229]">
                      Permanent Residential Address
                    </label>
                    <label className="flex items-center gap-1.5 text-[11px] text-[#355E58] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={sameAddress}
                        onChange={(e) => handleSameAddressToggle(e.target.checked)}
                        className="rounded text-[#053229] focus:ring-0 cursor-pointer"
                      />
                      <span>Same as Current Address</span>
                    </label>
                  </div>
                  <textarea
                    rows={2}
                    disabled={sameAddress}
                    placeholder="e.g. House No 12, Shivaji Nagar, Kolhapur 416001"
                    value={sameAddress ? form.current_address : form.permanent_address}
                    onChange={(e) => setForm({ ...form, permanent_address: e.target.value })}
                    className={`w-full px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs text-[#053229] focus:outline-none ${
                      sameAddress ? 'bg-zinc-100 text-zinc-500' : 'bg-[#FAF8F5]'
                    }`}
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-between">
                <button
                  type="button"
                  onClick={() => setActiveTab('employment')}
                  className="px-4 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#355E58] hover:bg-[#FAF8F5] cursor-pointer"
                >
                  &larr; Back
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('banking')}
                  className="px-4 py-2 bg-[#053229] text-[#E1D4C2] rounded-xl text-xs font-bold hover:bg-[#355E58] transition-colors cursor-pointer"
                >
                  Next: Statutory &amp; Bank &rarr;
                </button>
              </div>
            </div>
          )}

          {/* TAB 4: STATUTORY & BANKING */}
          {activeTab === 'banking' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div className="border-b border-[#A78D78]/20 pb-2">
                <h4 className="font-bold text-xs uppercase tracking-wider text-[#053229]">
                  Statutory Identification &amp; Payroll Bank Details
                </h4>
                <p className="text-[11px] text-[#A78D78]">Aadhar, PAN, salary disbursement bank account &amp; IFSC</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[11px] font-bold text-[#053229] mb-1">
                    Aadhar Card Number (12 Digits)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 5421 8890 1234"
                    value={form.aadhar_number}
                    onChange={(e) => setForm({ ...form, aadhar_number: e.target.value })}
                    className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl font-mono text-xs text-[#053229] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#053229] mb-1">
                    PAN Card Number (10 Characters)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. ABCDE1234F"
                    value={form.pan_number}
                    onChange={(e) => setForm({ ...form, pan_number: e.target.value.toUpperCase() })}
                    className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl font-mono uppercase font-bold text-xs text-[#053229] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#053229] mb-1">
                    Salary Bank Name
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. HDFC Bank / ICICI Bank"
                    value={form.bank_name}
                    onChange={(e) => setForm({ ...form, bank_name: e.target.value })}
                    className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl font-semibold text-xs text-[#053229] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#053229] mb-1">
                    Bank Account Number
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 50100456123456"
                    value={form.bank_account_number}
                    onChange={(e) => setForm({ ...form, bank_account_number: e.target.value })}
                    className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl font-mono font-bold text-xs text-[#053229] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#053229] mb-1">
                    Bank IFSC Code
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. HDFC0001234"
                    value={form.bank_ifsc_code}
                    onChange={(e) => setForm({ ...form, bank_ifsc_code: e.target.value.toUpperCase() })}
                    className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl font-mono uppercase font-bold text-xs text-[#053229] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#053229] mb-1">
                    UAN / PF Number (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 101234567890"
                    value={form.uan_pf_number}
                    onChange={(e) => setForm({ ...form, uan_pf_number: e.target.value })}
                    className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl font-mono text-xs text-[#053229] focus:outline-none"
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-between">
                <button
                  type="button"
                  onClick={() => setActiveTab('contact')}
                  className="px-4 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#355E58] hover:bg-[#FAF8F5] cursor-pointer"
                >
                  &larr; Back
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('governance')}
                  className="px-4 py-2 bg-[#053229] text-[#E1D4C2] rounded-xl text-xs font-bold hover:bg-[#355E58] transition-colors cursor-pointer"
                >
                  Next: Access &amp; Quota &rarr;
                </button>
              </div>
            </div>
          )}

          {/* TAB 5: ACCESS & GOVERNANCE */}
          {activeTab === 'governance' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div className="border-b border-[#A78D78]/20 pb-2">
                <h4 className="font-bold text-xs uppercase tracking-wider text-[#053229]">
                  Annual Leave Quota, Login Credentials &amp; Permissions
                </h4>
                <p className="text-[11px] text-[#A78D78]">System access, executive sign-off authority &amp; leave quota</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[11px] font-bold text-[#053229] mb-1">
                    Annual Leave Quota (Days / Year)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="60"
                    value={form.allocated_leaves_per_year}
                    onChange={(e) => setForm({ ...form, allocated_leaves_per_year: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl font-bold font-mono text-xs text-[#053229] focus:outline-none"
                  />
                  <span className="text-[10px] text-[#A78D78] mt-0.5 block">
                    Default is 18 days per studio policy.
                  </span>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#053229] mb-1">
                    Initial System Password
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={form.default_password}
                      onChange={(e) => setForm({ ...form, default_password: e.target.value })}
                      className="w-full px-3 py-2 pr-16 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl font-mono text-xs text-[#053229] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-bold text-[#355E58] hover:text-[#053229] px-1.5 py-0.5 rounded cursor-pointer"
                    >
                      {showPassword ? 'Hide' : 'Show'}
                    </button>
                  </div>
                  <span className="text-[10px] text-[#A78D78] mt-0.5 block">
                    Initial password for employee to sign in to Studio OS.
                  </span>
                </div>
              </div>

              {/* Operational Governance Checkboxes */}
              <div className="space-y-2 pt-2 border-t border-[#A78D78]/20">
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#355E58]">
                  Operational Governance Privileges
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                  <label className="flex items-center gap-2 p-2 rounded-xl border border-[#A78D78]/20 bg-[#FAF8F5] cursor-pointer hover:bg-white transition-colors">
                    <input
                      type="checkbox"
                      checked={form.can_log_blocker}
                      onChange={(e) => setForm({ ...form, can_log_blocker: e.target.checked })}
                      className="rounded text-[#053229] focus:ring-0 cursor-pointer"
                    />
                    <span className="font-semibold text-[#053229]">Can log site &amp; design blockers</span>
                  </label>

                  <label className="flex items-center gap-2 p-2 rounded-xl border border-[#A78D78]/20 bg-[#FAF8F5] cursor-pointer hover:bg-white transition-colors">
                    <input
                      type="checkbox"
                      checked={form.can_release_gfc}
                      onChange={(e) => setForm({ ...form, can_release_gfc: e.target.checked })}
                      className="rounded text-[#053229] focus:ring-0 cursor-pointer"
                    />
                    <span className="font-semibold text-[#053229]">Can release GFC drawings</span>
                  </label>

                  <label className="flex items-center gap-2 p-2 rounded-xl border border-[#A78D78]/20 bg-[#FAF8F5] cursor-pointer hover:bg-white transition-colors">
                    <input
                      type="checkbox"
                      checked={form.can_advance_stage}
                      onChange={(e) => setForm({ ...form, can_advance_stage: e.target.checked })}
                      className="rounded text-[#053229] focus:ring-0 cursor-pointer"
                    />
                    <span className="font-semibold text-[#053229]">Can sign off execution stages</span>
                  </label>

                  <label className="flex items-center gap-2 p-2 rounded-xl border border-[#A78D78]/20 bg-[#FAF8F5] cursor-pointer hover:bg-white transition-colors">
                    <input
                      type="checkbox"
                      checked={form.can_approve_budget}
                      onChange={(e) => setForm({ ...form, can_approve_budget: e.target.checked })}
                      className="rounded text-[#053229] focus:ring-0 cursor-pointer"
                    />
                    <span className="font-semibold text-[#053229]">Can approve budgets &amp; purchase orders</span>
                  </label>
                </div>
              </div>

              <div className="pt-2 flex justify-between">
                <button
                  type="button"
                  onClick={() => setActiveTab('banking')}
                  className="px-4 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#355E58] hover:bg-[#FAF8F5] cursor-pointer"
                >
                  &larr; Back
                </button>
              </div>
            </div>
          )}

          {/* Modal Footer Controls */}
          <div className="pt-4 border-t border-[#A78D78]/20 flex items-center justify-between">
            <div className="text-[10px] text-[#A78D78] font-mono">
              All 30+ master employee fields will be synchronized with HR &amp; Auth.
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="px-4 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#355E58] hover:bg-[#FAF8F5] transition-colors cursor-pointer"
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
                    <span>Enrolling Personnel...</span>
                  </>
                ) : (
                  <>
                    <UserPlus className="w-4 h-4 text-[#72B0AB]" />
                    <span>Onboard &amp; Save Employee Records</span>
                  </>
                )}
              </button>
            </div>
          </div>

        </form>

      </div>
    </div>
  );
}
