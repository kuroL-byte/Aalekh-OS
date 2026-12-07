'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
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
  Sparkles,
  Activity,
  Radio,
  AlertTriangle,
  CheckCircle2,
  CalendarDays,
  RefreshCw,
  LogOut,
  Laptop,
  Save,
} from 'lucide-react';
import { EmployeeExtendedRecord } from '@/app/api/hr/employees/route';
import { createClient } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';
import TimePicker12h from '@/components/TimePicker12h';
import { isExecutiveRole } from '@/lib/projectAccess';
import {
  getISTNow,
  formatISTTime,
  evaluateShiftClockIn,
  evaluateShiftClockOut,
  calculateShiftProgress,
  mapDbStatusToUiStatus,
  SHIFT_CONFIG
} from '@/lib/shiftGovernance';

export interface UserSessionItem {
  id: string;
  user_id: string;
  email?: string;
  full_name?: string;
  login_at: string;
  logout_at?: string | null;
  session_status: 'ACTIVE' | 'LOGOUT' | 'TAB_CLOSED' | string;
  work_date: string;
  created_at?: string;
}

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
  const { user, onlineUserIds } = useAuth();
  const supabase = createClient();
  const [activeTab, setActiveTab] = useState<'details' | 'sessions'>('details');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const canEditTimestamps = useMemo(() => {
    const d = (user?.department || '').toLowerCase().trim();
    return (
      d === 'hr' ||
      d === 'super_admin' ||
      d === 'admin' ||
      isExecutiveRole(user?.department, user?.role_title, user?.designation)
    );
  }, [user]);

  const [isEditingTimestamp, setIsEditingTimestamp] = useState(false);
  const [savingTimestamp, setSavingTimestamp] = useState(false);
  const [timestampForm, setTimestampForm] = useState({
    status: 'present',
    check_in: '',
    check_out: '',
    notes: '',
  });

  // 1-second live ticking clock in IST
  const [liveIST, setLiveIST] = useState(() => getISTNow());
  useEffect(() => {
    const timer = setInterval(() => {
      setLiveIST(getISTNow());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // System Sessions Audit State
  const [sessionDate, setSessionDate] = useState<string>(() => getISTNow().dateStr);
  const [sessionsList, setSessionsList] = useState<UserSessionItem[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState<boolean>(false);
  const [isEmployeeOnline, setIsEmployeeOnline] = useState<boolean>(false);
  const [todayAttendance, setTodayAttendance] = useState<any>(null);

  // Fetch session history for the selected employee and date
  const fetchSessions = useCallback(async () => {
    if (!employee?.id) return;
    setSessionsLoading(true);
    try {
      // 1. Fetch from /api/auth/log-event?userId=...
      const res = await fetch(`/api/auth/log-event?userId=${employee.id}&date=${sessionDate}`);
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.sessions)) {
          setSessionsList(data.sessions);
          // Check if active session exists today
          const isOnline = data.sessions.some(
            (s: any) =>
              s.work_date === liveIST.dateStr &&
              (s.session_status === 'ACTIVE' || s.session_status === 'ONLINE')
          );
          setIsEmployeeOnline(isOnline);
        }
      }

      // 2. Fetch today's attendance record
      const attRes = await fetch(`/api/hr/attendance?date=${sessionDate}&userId=${employee.id}`);
      if (attRes.ok) {
        const attData = await attRes.json();
        if (attData.success && attData.records?.length > 0) {
          setTodayAttendance(attData.records[0]);
        } else {
          setTodayAttendance(null);
        }
      }
    } catch (err) {
      console.warn('Failed to load user sessions:', err);
    } finally {
      setSessionsLoading(false);
    }
  }, [employee?.id, sessionDate, liveIST.dateStr]);

  useEffect(() => {
    if (isOpen && employee?.id) {
      fetchSessions();
    }
  }, [isOpen, employee?.id, fetchSessions]);

  // Real-time listener on user_session_logs for this employee
  useEffect(() => {
    if (!isOpen || !employee?.id) return;

    const channel = supabase
      .channel(`employee_sessions_${employee.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'user_session_logs', filter: `user_id=eq.${employee.id}` },
        () => {
          fetchSessions();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'attendance_records', filter: `user_id=eq.${employee.id}` },
        () => {
          fetchSessions();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [isOpen, employee?.id, supabase, fetchSessions]);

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

  // Work progress math for session date
  const firstSession = sessionsList.length > 0 ? sessionsList[sessionsList.length - 1] : null;
  const shiftProgress = calculateShiftProgress(
    todayAttendance?.check_in || (firstSession ? formatISTTime(firstSession.login_at, false) : null),
    todayAttendance?.check_out || (sessionsList[0]?.logout_at ? formatISTTime(sessionsList[0].logout_at, false) : null)
  );

  const handleOpenTimestampEditor = () => {
    const resolvedIn = todayAttendance?.check_in
      ? formatISTTime(todayAttendance.check_in, false)
      : firstSession
      ? formatISTTime(firstSession.login_at, false)
      : '';
    const resolvedOut = todayAttendance?.check_out
      ? formatISTTime(todayAttendance.check_out, false)
      : sessionsList[0]?.logout_at
      ? formatISTTime(sessionsList[0].logout_at, false)
      : '';

    setTimestampForm({
      status: mapDbStatusToUiStatus(todayAttendance?.status, todayAttendance?.system_remarks),
      check_in: resolvedIn !== '—' ? resolvedIn : '',
      check_out: resolvedOut !== '—' ? resolvedOut : '',
      notes: todayAttendance?.notes || `Timestamp updated by ${user?.full_name || 'HR / Executive'}`,
    });
    setIsEditingTimestamp(true);
  };

  const handleSaveTimestamp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!employee?.id || !canEditTimestamps) return;
    setSavingTimestamp(true);
    try {
      const lateEval = evaluateShiftClockIn(timestampForm.check_in);
      const isLate =
        timestampForm.status === 'late'
          ? true
          : timestampForm.status === 'present'
          ? lateEval.isLate
          : false;
      const actor = user?.full_name || user?.email || 'HR / Executive';

      const res = await fetch('/api/hr/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: employee.id,
          date: sessionDate,
          status: timestampForm.status,
          check_in: timestampForm.check_in.trim(),
          check_out: timestampForm.check_out.trim(),
          notes: timestampForm.notes.trim(),
          is_late: isLate,
          system_remarks: lateEval.badgeLabel,
          updated_by: actor,
          is_manual_override: true,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to update timestamp');
      }

      setTodayAttendance(data.record);
      setIsEditingTimestamp(false);
      await fetchSessions();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('archemist_attendance_updated'));
      }
      studioToast.success(
        'Timestamp Updated',
        `Saved ${employee.full_name} attendance on ${sessionDate}.`
      );
    } catch (err: any) {
      studioToast.error('Update Failed', err?.message || 'Unable to update timestamp');
    } finally {
      setSavingTimestamp(false);
    }
  };

  const isLiveOnline = (isEmployeeOnline || onlineUserIds.includes(employee.id)) && sessionDate === liveIST.dateStr;

  return (
    <div className="fixed inset-0 z-[100] bg-[#053229]/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 md:p-8 animate-in fade-in duration-150">
      <div className="bg-[#FAF8F5] border border-[#A78D78]/30 rounded-3xl w-full max-w-3xl max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150 text-[#053229]">
        
        {/* Header Bar */}
        <div className="bg-[#053229] text-[#E1D4C2] px-6 py-4 border-b border-[#A78D78]/30 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3.5">
            <div className="relative">
              <div className="w-11 h-11 rounded-2xl bg-[#72B0AB] text-[#053229] font-black flex items-center justify-center text-lg shadow-sm shrink-0">
                {employee.full_name?.charAt(0)?.toUpperCase() || 'E'}
              </div>
              {isEmployeeOnline && (
                <span
                  className="absolute -top-1 -right-1 w-3.5 h-3.5 bg-emerald-400 border-2 border-[#053229] rounded-full animate-ping"
                  title="🟢 Online Now"
                />
              )}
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
                {/* Real-time Status Badge */}
                {isEmployeeOnline ? (
                  <span className="px-2.5 py-0.5 rounded-full text-[9px] font-mono font-black bg-emerald-500 text-white flex items-center gap-1 shadow-xs">
                    <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                    <span>🟢 ONLINE NOW</span>
                  </span>
                ) : (
                  <span className="px-2 py-0.2 rounded-full text-[9px] font-mono font-bold bg-white/10 text-[#BCDDDC] border border-white/20">
                    ⚪ OFFLINE / TAB CLOSED
                  </span>
                )}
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

        {/* Tab Switcher: Dossier Details vs System Sessions & Shift Audit */}
        <div className="px-6 py-2.5 bg-white border-b border-[#A78D78]/20 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-1.5 bg-[#FAF8F5] p-1 rounded-xl border border-[#A78D78]/25">
            <button
              type="button"
              onClick={() => setActiveTab('details')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'details'
                  ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
                  : 'text-[#355E58] hover:bg-white'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              <span>Dossier Details</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('sessions')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'sessions'
                  ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
                  : 'text-[#355E58] hover:bg-white'
              }`}
            >
              <Clock className="w-3.5 h-3.5 text-[#72B0AB]" />
              <span>System Sessions &amp; Shift Audit</span>
              {isEmployeeOnline && (
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping inline-block" />
              )}
            </button>
          </div>

          {/* Live Clock Pill */}
          <div className="hidden sm:flex items-center gap-2 text-xs font-mono text-[#355E58]">
            <span className="font-bold text-[#053229]">{liveIST.timeStr}</span>
            <span className="text-[10px] text-[#A78D78]">IST</span>
          </div>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
          
          {/* =========================================================================
              TAB 1: DOSSIER DETAILS
          ========================================================================= */}
          {activeTab === 'details' && (
            <>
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
            </>
          )}

          {/* =========================================================================
              TAB 2: SYSTEM SESSIONS & SHIFT AUDIT
          ========================================================================= */}
          {activeTab === 'sessions' && (
            <div className="space-y-4">
              
              {/* Date Filter & Status Banner */}
              <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-4 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <CalendarDays className="w-4 h-4 text-[#72B0AB]" />
                  <div>
                    <span className="text-[10px] font-mono uppercase font-bold text-[#355E58] block">
                      Inspect Workday Sessions
                    </span>
                    <input
                      type="date"
                      value={sessionDate}
                      onChange={(e) => setSessionDate(e.target.value)}
                      className="text-xs font-mono font-bold text-[#053229] bg-[#FAF8F5] border border-[#A78D78]/30 rounded-lg px-2 py-1 mt-0.5 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={fetchSessions}
                    disabled={sessionsLoading}
                    className="px-3 py-1.5 bg-[#FAF8F5] hover:bg-white border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 text-[#72B0AB] ${sessionsLoading ? 'animate-spin' : ''}`} />
                    <span>Refresh Logs</span>
                  </button>
                  <span className="px-3 py-1.5 rounded-xl bg-[#FAF8F5] border border-[#A78D78]/25 text-xs font-mono font-bold text-[#053229]">
                    Shift: 09:30 AM &ndash; 06:30 PM
                  </span>
                  {canEditTimestamps && (
                    <button
                      type="button"
                      onClick={() =>
                        isEditingTimestamp ? setIsEditingTimestamp(false) : handleOpenTimestampEditor()
                      }
                      className="px-3 py-1.5 rounded-xl bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Edit2 className="w-3.5 h-3.5 text-[#72B0AB]" />
                      <span>{isEditingTimestamp ? 'Close Editor' : 'Edit Timestamps'}</span>
                    </button>
                  )}
                </div>
              </div>

              {canEditTimestamps && isEditingTimestamp && (
                <form
                  onSubmit={handleSaveTimestamp}
                  className="bg-white border border-emerald-300 rounded-2xl p-4 space-y-3 shadow-xs animate-in fade-in duration-150"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#053229] uppercase tracking-wide">
                      HR / Executive Timestamp Override &bull; {sessionDate}
                    </span>
                    <span className="text-[10px] font-mono text-emerald-700 font-bold">
                      Preserved across logins
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">
                        Status
                      </label>
                      <select
                        value={timestampForm.status}
                        onChange={(e) =>
                          setTimestampForm((prev) => ({ ...prev, status: e.target.value }))
                        }
                        className="w-full px-2.5 py-1.5 rounded-xl border border-[#A78D78]/30 bg-[#FAF8F5] text-xs font-bold text-[#053229]"
                      >
                        <option value="present">Present</option>
                        <option value="late">Late In</option>
                        <option value="half_day">Half Day</option>
                        <option value="ot">Overtime</option>
                        <option value="site">On-Site</option>
                        <option value="wfh">WFH</option>
                        <option value="leave">Leave</option>
                        <option value="absent">Absent</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">
                        Check-In Time (AM/PM)
                      </label>
                      <TimePicker12h
                        outputFormat="12h"
                        value={timestampForm.check_in}
                        onChange={(val) =>
                          setTimestampForm((prev) => ({ ...prev, check_in: val }))
                        }
                        ariaLabel="Check-In Time"
                        className="w-full justify-between"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">
                        Check-Out Time (AM/PM)
                      </label>
                      <TimePicker12h
                        outputFormat="12h"
                        value={timestampForm.check_out}
                        onChange={(val) =>
                          setTimestampForm((prev) => ({ ...prev, check_out: val }))
                        }
                        ariaLabel="Check-Out Time"
                        className="w-full justify-between"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="text"
                      value={timestampForm.notes}
                      onChange={(e) =>
                        setTimestampForm((prev) => ({ ...prev, notes: e.target.value }))
                      }
                      placeholder="Adjustment remarks..."
                      className="flex-1 px-2.5 py-1.5 rounded-xl border border-[#A78D78]/30 bg-[#FAF8F5] text-xs text-[#053229]"
                    />
                    <button
                      type="submit"
                      disabled={savingTimestamp}
                      className="px-4 py-1.5 rounded-xl bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Save className="w-3.5 h-3.5 text-[#72B0AB]" />
                      <span>{savingTimestamp ? 'Saving...' : 'Save Timestamp'}</span>
                    </button>
                  </div>
                </form>
              )}

              {/* Workday Summary & Compliance Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* 1. First Boot / In */}
                <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-3.5 shadow-2xs space-y-1">
                  <span className="text-[10px] font-mono text-[#A78D78] uppercase block">First Boot / Clock-In</span>
                  <div className="font-mono font-black text-sm text-[#053229]">
                    {todayAttendance?.check_in
                      ? formatISTTime(todayAttendance.check_in, false)
                      : firstSession
                      ? formatISTTime(firstSession.login_at, false)
                      : '—'}
                  </div>
                  <span className="text-[9px] font-mono font-bold text-emerald-700 block">
                    {todayAttendance?.is_late ? 'Late Arrival (>09:30 AM)' : 'Shift Baseline (09:30 AM)'}
                  </span>
                </div>

                {/* 2. Last Shutdown / Out */}
                <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-3.5 shadow-2xs space-y-1">
                  <span className="text-[10px] font-mono text-[#A78D78] uppercase block">Last Shutdown / Clock-Out</span>
                  <div className="font-mono font-black text-sm text-[#053229]">
                    {isLiveOnline
                      ? '🟢 In Progress (Online)'
                      : todayAttendance?.check_out
                      ? formatISTTime(todayAttendance.check_out, false)
                      : sessionsList[0]?.logout_at
                      ? formatISTTime(sessionsList[0].logout_at, false)
                      : '—'}
                  </div>
                  <span className="text-[9px] font-mono text-[#355E58] block">
                    {todayAttendance?.logout_reason ? `Terminated: ${todayAttendance.logout_reason}` : 'Shift Baseline (06:30 PM)'}
                  </span>
                </div>

                {/* 3. Shift Progress */}
                <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-3.5 shadow-2xs space-y-1">
                  <span className="text-[10px] font-mono text-[#A78D78] uppercase block">Active Shift Duration</span>
                  <div className="font-mono font-black text-sm text-[#053229]">
                    {shiftProgress.durationFormatted} <span className="text-xs text-slate-500 font-normal">/ 9h 0m</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-zinc-200 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-[#053229] to-[#72B0AB] rounded-full"
                      style={{ width: `${shiftProgress.progressPercent}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Chronological Session Timeline Log */}
              <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-4.5 shadow-2xs space-y-3">
                <div className="flex items-center justify-between border-b border-[#A78D78]/15 pb-2">
                  <div className="flex items-center gap-2">
                    <Activity className="w-4 h-4 text-[#72B0AB]" />
                    <h4 className="font-bold text-xs uppercase tracking-wider text-[#053229] font-mono">
                      System Session Timeline &bull; {sessionDate}
                    </h4>
                  </div>
                  <span className="text-[10px] font-mono text-[#A78D78]">
                    {sessionsList.length} {sessionsList.length === 1 ? 'Session' : 'Sessions'} Recorded
                  </span>
                </div>

                {sessionsLoading ? (
                  <div className="p-8 text-center text-xs text-[#355E58] flex items-center justify-center gap-2">
                    <RefreshCw className="w-4 h-4 animate-spin text-[#72B0AB]" />
                    <span>Loading system session logs...</span>
                  </div>
                ) : sessionsList.length === 0 ? (
                  <div className="p-8 text-center text-xs text-[#A78D78] bg-[#FAF8F5] rounded-xl border border-dashed border-[#A78D78]/30 space-y-1">
                    <Laptop className="w-6 h-6 mx-auto text-[#A78D78]/60" />
                    <p className="font-bold text-[#053229]">No session records logged for {sessionDate}</p>
                    <p className="text-[11px]">User did not boot or sign into the platform on this date.</p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {sessionsList.map((session, idx) => {
                      const isActive =
                        session.session_status === 'ACTIVE' ||
                        session.session_status === 'ONLINE';
                      const isTabClosed = session.session_status === 'TAB_CLOSED';
                      const isManualLogout =
                        session.session_status === 'LOGOUT' ||
                        session.session_status === 'OFFLINE';

                      const loginFormatted = formatISTTime(session.login_at, false);
                      const logoutFormatted = session.logout_at ? formatISTTime(session.logout_at, false) : null;
                      const lateEval = evaluateShiftClockIn(loginFormatted);

                      return (
                        <div
                          key={session.id || idx}
                          className="p-3 bg-[#FAF8F5] rounded-xl border border-[#A78D78]/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs font-mono"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="w-5 h-5 rounded-md bg-[#053229] text-[#72B0AB] flex items-center justify-center font-bold text-[10px]">
                                #{sessionsList.length - idx}
                              </span>
                              <span className="font-bold text-[#053229]">
                                Boot / In: <span className="text-black font-black">{loginFormatted}</span>
                              </span>
                              {lateEval.isLate ? (
                                <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-900 border border-amber-300 text-[9px] font-bold">
                                  Late (+{lateEval.minutesLate}m)
                                </span>
                              ) : (
                                <span className="px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-900 border border-emerald-300 text-[9px] font-bold">
                                  On-Time
                                </span>
                              )}
                            </div>

                            <div className="text-[11px] text-[#355E58] flex items-center gap-2">
                              <span>
                                Shutdown / Out:{' '}
                                {isActive ? (
                                  <strong className="text-emerald-700">🟢 In Progress (Tab Open)</strong>
                                ) : (
                                  <strong className="text-[#053229]">{logoutFormatted || '—'}</strong>
                                )}
                              </span>
                            </div>
                          </div>

                          {/* Termination Badge */}
                          <div className="flex items-center gap-2 self-start sm:self-auto">
                            {isActive ? (
                              <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-500 text-white flex items-center gap-1 shadow-xs">
                                <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
                                <span>Active Session</span>
                              </span>
                            ) : isTabClosed ? (
                              <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300 flex items-center gap-1">
                                <LogOut className="w-3 h-3 text-amber-700" />
                                <span>Tab Closed / Browser Exit</span>
                              </span>
                            ) : isManualLogout ? (
                              <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-purple-100 text-purple-900 border border-purple-300 flex items-center gap-1">
                                <LogOut className="w-3 h-3 text-purple-700" />
                                <span>Manual Logout</span>
                              </span>
                            ) : (
                              <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-zinc-200 text-zinc-700">
                                {session.session_status}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* First Login / Last Logout & 3.5h Gap Governance Notice */}
              <div className="p-3 bg-white border border-[#A78D78]/25 rounded-2xl text-[11px] font-mono text-[#355E58] space-y-1">
                <div className="flex items-center gap-1.5 font-bold text-[#053229]">
                  <Shield className="w-3.5 h-3.5 text-[#72B0AB]" />
                  <span>First Login Check-In &bull; Last Logout Check-Out</span>
                </div>
                <p className="leading-relaxed text-[#A78D78]">
                  First login stamps Check-In and the final <code className="bg-zinc-100 px-1 py-0.2 rounded text-zinc-800">LOGOUT</code> / <code className="bg-zinc-100 px-1 py-0.2 rounded text-zinc-800">TAB_CLOSED</code> stamps Check-Out. Half-Day (HD) applies only if logged out in between for more than 3.5 hours (&gt; 210 mins).
                </p>
              </div>

            </div>
          )}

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
