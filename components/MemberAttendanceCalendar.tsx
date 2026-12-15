'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  CheckCircle2,
  HardHat,
  Laptop,
  CalendarDays,
  XCircle,
  Download,
  Search,
  Users2,
  MapPin,
  Check,
  Loader2,
  X,
  AlertTriangle,
  ShieldCheck,
  Sparkles,
  Zap,
  Info,
  SlidersHorizontal,
  ChevronDown,
  Radio,
  Activity,
  Plus,
  Send,
  ListTodo,
  FileText,
  RefreshCw,
  ExternalLink,
} from 'lucide-react';
import { studioToast } from '@/lib/toast';
import { StaffProfile } from '@/app/hr/page';
import { LeaveRequestRecord } from '@/components/LeaveDetailsModal';
import { extractDelegationInfo } from '@/lib/delegationUtils';
import { isApprovedLeaveStatus } from '@/lib/leaveWorkflow';
import { isExecutiveRole } from '@/lib/projectAccess';
import { createClient } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';
import TimePicker12h from '@/components/TimePicker12h';
import {
  getISTNow,
  evaluateShiftClockIn,
  evaluateShiftClockOut,
  calculateShiftProgress,
  formatDisplayClockTime,
  formatISTTime,
  isOvertimeConfirmedRemark,
  mapDbStatusToUiStatus,
  SHIFT_CONFIG
} from '@/lib/shiftGovernance';
import {
  MonthYearSelector,
  ThisWeekWorkloadChart,
  buildGoogleCalendarUrl,
  formatShortDayHeader,
  getMondayWeekDates,
  shiftYmd,
} from '@/components/calendar/CalendarWorkspacePrimitives';
import GoogleCalendarSyncModal, {
  GoogleSyncEventItem,
} from '@/components/calendar/GoogleCalendarSyncModal';

export interface AttendanceRecord {
  id: string; // `${userId}_${dateStr}`
  user_id: string;
  date: string; // YYYY-MM-DD
  status: 'present' | 'site' | 'wfh' | 'half_day' | 'leave' | 'absent' | 'holiday' | 'ot' | 'late';
  check_in?: string;
  check_out?: string;
  location?: string;
  project_id?: string;
  notes?: string;
  is_late?: boolean;
  system_remarks?: string;
  updated_at?: string;
  updated_by?: string;
}

interface MemberAttendanceCalendarProps {
  staffList: StaffProfile[];
  leaveRequests: LeaveRequestRecord[];
  currentDepartment?: string;
  currentRoleTitle?: string;
  currentDesignation?: string;
  currentUserName?: string;
}

export default function MemberAttendanceCalendar({
  staffList,
  leaveRequests,
  currentDepartment = 'hr',
  currentRoleTitle,
  currentDesignation,
  currentUserName = 'HR Lead',
}: MemberAttendanceCalendarProps) {
  const supabase = createClient();
  const { onlineUserIds } = useAuth();

  // 1-second live ticking clock in IST
  const [liveIST, setLiveIST] = useState(() => getISTNow());
  useEffect(() => {
    const timer = setInterval(() => {
      setLiveIST(getISTNow());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Calendar month state
  const [currentDate, setCurrentDate] = useState(() => new Date());
  const year = currentDate.getFullYear();
  const month = currentDate.getMonth(); // 0-indexed
  const monthStr = `${year}-${String(month + 1).padStart(2, '0')}`;
  const monthName = currentDate.toLocaleString('default', { month: 'long', year: 'numeric' });

  // Include all non-resigned studio personnel across all departments (CEO, Finance, HR, Architecture, Site, etc.)
  const activeStaff = useMemo(() => {
    return staffList.filter((s) => s.employment_status !== 'resigned');
  }, [staffList]);

  const deptOptions = useMemo(() => {
    const set = new Set<string>([
      'architecture',
      'site_engineering',
      'procurement',
      'hr',
      'design',
      'finance',
      'admin',
      'ceo',
      'executive',
      'super_admin',
    ]);
    activeStaff.forEach((s) => {
      if (s.department) set.add(s.department.toLowerCase().trim());
    });
    return Array.from(set);
  }, [activeStaff]);

  const canAdjustPunch = useMemo(() => {
    const d = (currentDepartment || '').toLowerCase().trim();
    return (
      d === 'hr' ||
      d === 'super_admin' ||
      d === 'admin' ||
      !d ||
      isExecutiveRole(currentDepartment, currentRoleTitle, currentDesignation)
    );
  }, [currentDepartment, currentRoleTitle, currentDesignation]);

  // Selected Team Member for Calendar Inspection
  const [selectedStaffId, setSelectedStaffId] = useState<string>(() => {
    return activeStaff[0]?.id || '';
  });

  // Ensure selectedStaffId points to valid staff
  useEffect(() => {
    if (!selectedStaffId && activeStaff.length > 0) {
      setSelectedStaffId(activeStaff[0].id);
    }
  }, [activeStaff, selectedStaffId]);

  const selectedStaff = useMemo(() => {
    return activeStaff.find((s) => s.id === selectedStaffId) || activeStaff[0] || null;
  }, [activeStaff, selectedStaffId]);

  // Selected Day on Calendar Grid for Timestamp Inspector
  const [selectedDateStr, setSelectedDateStr] = useState<string>(() => {
    return getISTNow().dateStr;
  });

  // Filters for Team Member Switcher
  const [memberSearch, setMemberSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('all');

  // Attendance Records Store: key = `${userId}_${dateStr}`
  const [attendanceRecords, setAttendanceRecords] = useState<Record<string, AttendanceRecord>>({});
  // Set of currently online staff IDs (active browser tabs / sessions today + Realtime Presence)
  const [apiOnlineUsers, setApiOnlineUsers] = useState<Set<string>>(new Set());
  const activeOnlineUsers = useMemo(() => {
    const merged = new Set<string>(apiOnlineUsers);
    onlineUserIds.forEach((id) => merged.add(id));
    return merged;
  }, [apiOnlineUsers, onlineUserIds]);
  const [loading, setLoading] = useState(false);

  // Quick Adjustment Modal for Any Member & Date (single or studio-wide bulk)
  const [isAdjustModalOpen, setIsAdjustModalOpen] = useState(false);
  const [adjustSaving, setAdjustSaving] = useState(false);
  const [adjustTargetUserId, setAdjustTargetUserId] = useState<string>('');
  const [adjustDateStr, setAdjustDateStr] = useState<string>(() => getISTNow().dateStr);
  const [applyToAllStaff, setApplyToAllStaff] = useState<boolean>(false);
  const [adjustForm, setAdjustForm] = useState({
    status: 'present' as AttendanceRecord['status'],
    check_in: '',
    check_out: '',
    location: 'Studio Headquarters',
    notes: 'Verified via System Login Activity',
  });

  // Fetch active sessions (who is currently online right now)
  const fetchActiveSessions = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/log-event?mode=active');
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.sessions)) {
          const onlineSet = new Set<string>();
          data.sessions.forEach((s: any) => {
            if (s.user_id && (s.session_status === 'ACTIVE' || s.session_status === 'ONLINE')) {
              onlineSet.add(s.user_id);
            }
          });
          setApiOnlineUsers(onlineSet);
        }
      }
    } catch (err) {
      console.warn('Failed to fetch active online sessions:', err);
    }
  }, []);

  // Load Attendance Records from API
  const fetchAttendance = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/hr/attendance?month=${monthStr}`);
      const data = await res.json();
      if (data.success && Array.isArray(data.records)) {
        const mapped: Record<string, AttendanceRecord> = {};
        data.records.forEach((r: AttendanceRecord) => {
          mapped[`${r.user_id}_${r.date}`] = r;
        });
        setAttendanceRecords(mapped);
      }
    } catch (err) {
      console.error('Failed to load attendance:', err);
    } finally {
      setLoading(false);
    }
  }, [monthStr]);

  // Initial load
  useEffect(() => {
    fetchAttendance();
    fetchActiveSessions();
  }, [fetchAttendance, fetchActiveSessions]);

  // Real-time Supabase CDC Subscription & 15s Heartbeat Polling
  useEffect(() => {
    // 1. Supabase Realtime channel
    const channel = supabase
      .channel('member_calendar_realtime_sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'attendance_records' },
        (payload: any) => {
          const rec = payload.new;
          if (rec && rec.user_id && rec.work_date) {
            const key = `${rec.user_id}_${rec.work_date}`;
            setAttendanceRecords((prev) => ({
              ...prev,
              [key]: {
                id: key,
                user_id: rec.user_id,
                date: rec.work_date,
                status: mapDbStatusToUiStatus(rec.status, rec.system_remarks),
                check_in: formatDisplayClockTime(rec.clock_in),
                check_out: formatDisplayClockTime(rec.clock_out),
                location: rec.location || 'Studio',
                is_late: rec.is_late ?? false,
                system_remarks: rec.system_remarks || '',
                notes: rec.notes || '',
                updated_at: rec.updated_at,
                updated_by: rec.updated_by || 'studio_os_auth',
              },
            }));
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'user_session_logs' },
        () => {
          fetchActiveSessions();
          fetchAttendance();
        }
      )
      .subscribe();

    // 2. 15-second heartbeat poll for backgrounded tabs / network reconnects
    const heartbeatTimer = setInterval(() => {
      fetchAttendance();
      fetchActiveSessions();
    }, 15000);

    // 3. Tab focus & manual override re-sync
    const onFocus = () => {
      fetchAttendance();
      fetchActiveSessions();
    };
    const onAttendanceUpdated = () => {
      fetchAttendance();
      fetchActiveSessions();
    };
    window.addEventListener('focus', onFocus);
    window.addEventListener('archemist_attendance_updated', onAttendanceUpdated);

    return () => {
      supabase.removeChannel(channel);
      clearInterval(heartbeatTimer);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('archemist_attendance_updated', onAttendanceUpdated);
    };
  }, [supabase, fetchAttendance, fetchActiveSessions]);

  // Approved Leaves Map
  const approvedLeavesMap = useMemo(() => {
    const map = new Map<string, { type: string; reason: string }>();
    leaveRequests.forEach((req) => {
      if (isApprovedLeaveStatus(req.status)) {
        const start = new Date(req.start_date);
        const end = new Date(req.end_date);
        const cur = new Date(start);
        while (cur <= end) {
          const dateStr = cur.toISOString().split('T')[0];
          map.set(`${req.user_id}_${dateStr}`, {
            type: req.leave_type || 'Approved Leave',
            reason: req.reason || 'Authorized Leave',
          });
          cur.setDate(cur.getDate() + 1);
        }
      }
    });
    return map;
  }, [leaveRequests]);

  // Monthly Calendar Math & Days Calculation
  const daysInMonth = useMemo(() => {
    return new Date(year, month + 1, 0).getDate();
  }, [year, month]);

  const firstDayOfWeek = useMemo(() => {
    return new Date(year, month, 1).getDay();
  }, [year, month]);

  const daysArray = useMemo(() => {
    return Array.from({ length: daysInMonth }, (_, i) => {
      const dayNum = i + 1;
      const dateStr = `${monthStr}-${String(dayNum).padStart(2, '0')}`;
      const d = new Date(year, month, dayNum);
      const isSunday = d.getDay() === 0;
      const dayName = d.toLocaleString('en-US', { weekday: 'short' }).toUpperCase();
      return {
        dayNum,
        dateStr,
        dayName,
        isSunday,
        dayOfWeek: d.getDay(),
      };
    });
  }, [year, month, monthStr, daysInMonth]);

  const sundaysCount = useMemo(() => {
    return daysArray.filter((d) => d.isSunday).length;
  }, [daysArray]);

  const workdaysCount = daysInMonth - sundaysCount;
  const allowedCasualLeaves = 2; // Studio policy: 2 CL per month
  const minRequiredWorkdays = workdaysCount - allowedCasualLeaves;

  // Filtered Team Members for Carousel
  const filteredTeamMembers = useMemo(() => {
    return activeStaff.filter((s) => {
      const matchSearch =
        s.full_name?.toLowerCase().includes(memberSearch.toLowerCase()) ||
        s.designation?.toLowerCase().includes(memberSearch.toLowerCase()) ||
        (s.employee_id && s.employee_id.toLowerCase().includes(memberSearch.toLowerCase()));
      const matchDept = deptFilter === 'all' || s.department === deptFilter;
      return matchSearch && matchDept;
    });
  }, [activeStaff, memberSearch, deptFilter]);

  // Helper: Status Resolver for a staff member on a date
  const resolveDayAttendance = (
    staffId: string,
    dateStr: string,
    isSunday: boolean
  ) => {
    const key = `${staffId}_${dateStr}`;
    const record = attendanceRecords[key];
    const leaveInfo = approvedLeavesMap.get(key);
    const todayStr = liveIST.dateStr;
    const isToday = dateStr === todayStr;
    const isOnlineNow = activeOnlineUsers.has(staffId);

    const isManualHrRecord = Boolean(
      record &&
        record.updated_by &&
        record.updated_by !== 'studio_os_auth' &&
        record.updated_by !== 'system'
    );

    if (leaveInfo && !isManualHrRecord) {
      const isHalf = leaveInfo.type.toLowerCase().includes('half');
      if (isHalf) {
        const isSecond = leaveInfo.type.toLowerCase().includes('second');
        return {
          tag: 'HD' as const,
          label: leaveInfo.type,
          color: 'bg-sky-100 text-sky-900 border-sky-300',
          badgeBg: 'bg-sky-500 text-white',
          check_in: isSecond ? '02:00 PM' : '09:30 AM',
          check_out: isSecond ? '06:30 PM' : '01:30 PM',
          verified: true,
          is_late: false,
          is_online: false,
          notes: `${leaveInfo.type}: ${leaveInfo.reason}`,
        };
      }

      return {
        tag: 'CL' as const,
        label: leaveInfo.type,
        color: 'bg-amber-100 text-amber-900 border-amber-300',
        badgeBg: 'bg-amber-500 text-white',
        check_in: '—',
        check_out: '—',
        verified: true,
        is_late: false,
        is_online: false,
        notes: leaveInfo.reason,
      };
    }

    if (isSunday && !(record && (isManualHrRecord || (record.status && record.status !== 'holiday')))) {
      return {
        tag: 'OFF' as const,
        label: 'Weekly Off',
        color: 'bg-zinc-100 text-zinc-500 border-zinc-200',
        badgeBg: 'bg-zinc-300 text-zinc-700',
        check_in: '—',
        check_out: '—',
        verified: true,
        is_late: false,
        is_online: false,
        notes: 'Sunday Studio Closed',
      };
    }

    if (record) {
      const rawInFormatted = record.check_in ? formatISTTime(record.check_in, false) : '—';
      const rawOutFormatted = record.check_out ? formatISTTime(record.check_out, false) : '—';
      const normalizedCheckIn = rawInFormatted !== '—' ? rawInFormatted : '';
      const normalizedCheckOut = rawOutFormatted !== '—' ? rawOutFormatted : '';

      const recStatus = (record.status || 'present').toLowerCase();

      if (recStatus === 'holiday' || recStatus === 'off') {
        return {
          tag: 'OFF' as const,
          label: 'Studio Holiday',
          color: 'bg-zinc-100 text-zinc-600 border-zinc-200',
          badgeBg: 'bg-zinc-300 text-zinc-700',
          check_in: '—',
          check_out: '—',
          verified: true,
          is_late: false,
          is_online: false,
          notes: record.notes || 'Weekly Off / Studio Holiday',
        };
      }

      if (recStatus === 'leave' || recStatus === 'cl' || recStatus === 'sl') {
        return {
          tag: 'CL' as const,
          label: 'Authorized Leave',
          color: 'bg-amber-100 text-amber-900 border-amber-300',
          badgeBg: 'bg-amber-500 text-white',
          check_in: '—',
          check_out: '—',
          verified: true,
          is_late: false,
          is_online: false,
          notes: record.notes || 'Authorized Leave',
        };
      }

      // Check late evaluation against 09:30:00 AM IST (preserve HR/CEO manual Present override)
      const isLateArrival =
        recStatus === 'late'
          ? true
          : isManualHrRecord && recStatus === 'present'
          ? Boolean(record.is_late)
          : Boolean(record.is_late) ||
            (normalizedCheckIn ? evaluateShiftClockIn(normalizedCheckIn).isLate : false);
      const isCurrentlyOnline = isToday && (isOnlineNow || (!normalizedCheckOut && Boolean(normalizedCheckIn)));

      const isOt =
        recStatus === 'ot' ||
        recStatus === 'overtime' ||
        isOvertimeConfirmedRemark(record.notes) ||
        isOvertimeConfirmedRemark(record.system_remarks);
      if (isOt) {
        return {
          tag: 'OT' as const,
          label: 'Over Time',
          color: 'bg-purple-100 text-purple-900 border-purple-300',
          badgeBg: 'bg-purple-600 text-white',
          check_in: normalizedCheckIn || '—',
          check_out: normalizedCheckOut || (isCurrentlyOnline ? 'In Progress' : '—'),
          verified: true,
          is_late: isLateArrival,
          is_online: isCurrentlyOnline,
          notes: record.notes || record.system_remarks || 'Extended Overtime Confirmed',
        };
      }

      if (recStatus === 'half_day' || recStatus === 'h' || recStatus === 'hd') {
        return {
          tag: 'HD' as const,
          label: 'Half Day',
          color: 'bg-sky-100 text-sky-900 border-sky-300',
          badgeBg: 'bg-sky-500 text-white',
          check_in: normalizedCheckIn || '—',
          check_out: normalizedCheckOut || (isCurrentlyOnline ? 'In Progress' : '—'),
          verified: true,
          is_late: isLateArrival,
          is_online: isCurrentlyOnline,
          notes: record.system_remarks || record.notes || 'Half-Day Session Recorded',
        };
      }

      if (recStatus === 'absent' || recStatus === 'a') {
        return {
          tag: 'A' as const,
          label: 'Absent',
          color: 'bg-red-100 text-red-900 border-red-300',
          badgeBg: 'bg-red-500 text-white',
          check_in: '—',
          check_out: '—',
          verified: false,
          is_late: false,
          is_online: false,
          notes: record.notes || 'Unexcused Absence',
        };
      }

      if (recStatus === 'site') {
        return {
          tag: 'S' as const,
          label: 'On-Site',
          color: 'bg-teal-100 text-teal-950 border-teal-300',
          badgeBg: 'bg-teal-600 text-white',
          check_in: normalizedCheckIn || '—',
          check_out: normalizedCheckOut || (isCurrentlyOnline ? 'In Progress' : '—'),
          verified: true,
          is_late: isLateArrival,
          is_online: isCurrentlyOnline,
          notes: record.notes || 'On-Site Commission Fieldwork',
        };
      }

      if (recStatus === 'wfh') {
        return {
          tag: 'W' as const,
          label: 'Work From Home',
          color: 'bg-indigo-100 text-indigo-950 border-indigo-300',
          badgeBg: 'bg-indigo-600 text-white',
          check_in: normalizedCheckIn || '—',
          check_out: normalizedCheckOut || (isCurrentlyOnline ? 'In Progress' : '—'),
          verified: true,
          is_late: isLateArrival,
          is_online: isCurrentlyOnline,
          notes: record.notes || 'Remote Session',
        };
      }

      // Present or Late
      if (isLateArrival) {
        return {
          tag: 'LATE' as const,
          label: 'Late In',
          color: 'bg-amber-100 text-amber-950 border-amber-300',
          badgeBg: 'bg-amber-500 text-white',
          check_in: normalizedCheckIn || '—',
          check_out: normalizedCheckOut || (isCurrentlyOnline ? 'In Progress' : '—'),
          verified: true,
          is_late: true,
          is_online: isCurrentlyOnline,
          notes: record.system_remarks || record.notes || 'Late arrival (after 09:30 AM)',
        };
      }

      return {
        tag: 'P' as const,
        label: 'Present',
        color: 'bg-emerald-100 text-emerald-950 border-emerald-300',
        badgeBg: 'bg-[#053229] text-[#E1D4C2]',
        check_in: normalizedCheckIn || '—',
        check_out: normalizedCheckOut || (isCurrentlyOnline ? 'In Progress' : '—'),
        verified: true,
        is_late: false,
        is_online: isCurrentlyOnline,
        notes: record.notes || 'Verified by System Login Activity (On-Time)',
      };
    }

    // For today: if live presence says online even before attendance row arrives, show Active; else Awaiting Login
    if (isToday) {
      if (isOnlineNow) {
        return {
          tag: 'P' as const,
          label: 'Present (Online)',
          color: 'bg-emerald-100 text-emerald-950 border-emerald-300',
          badgeBg: 'bg-[#053229] text-[#E1D4C2]',
          check_in: 'Active Session',
          check_out: 'In Progress',
          verified: true,
          is_late: false,
          is_online: true,
          notes: 'Live active session detected via Realtime Presence',
        };
      }
      return {
        tag: '—' as const,
        label: 'Awaiting Login',
        color: 'bg-zinc-50 text-zinc-600 border-zinc-200',
        badgeBg: 'bg-zinc-200 text-zinc-600',
        check_in: '—',
        check_out: '—',
        verified: false,
        is_late: false,
        is_online: false,
        notes: 'No system login recorded yet today',
      };
    }

    // Past working days without a recorded login: do NOT fabricate 09:30 AM - 06:30 PM
    if (dateStr < todayStr) {
      return {
        tag: '—' as const,
        label: 'No Log',
        color: 'bg-zinc-50 text-zinc-500 border-zinc-200',
        badgeBg: 'bg-zinc-200 text-zinc-600',
        check_in: '—',
        check_out: '—',
        verified: false,
        is_late: false,
        is_online: false,
        notes: 'No login/logout record stored for this workday',
      };
    }

    // Future days
    return {
      tag: '—' as const,
      label: 'Scheduled',
      color: 'bg-zinc-50 text-zinc-400 border-zinc-200',
      badgeBg: 'bg-zinc-200 text-zinc-500',
      check_in: '—',
      check_out: '—',
      verified: false,
      is_late: false,
      is_online: false,
      notes: 'Upcoming workday (09:30 AM – 06:30 PM)',
    };
  };

  // Compute selected member's monthly totals
  const memberMonthlySummary = useMemo(() => {
    if (!selectedStaff) return { present: 0, absent: 0, halfDay: 0, sickLeave: 0, casualLeave: 0, overtimeDays: 0, lateRemarks: 0 };

    let present = 0;
    let absent = 0;
    let halfDay = 0;
    let sickLeave = 0;
    let casualLeave = 0;
    let overtimeDays = 0;
    let lateRemarks = 0;

    const todayStr = liveIST.dateStr;

    daysArray.forEach((day) => {
      if (day.dateStr > todayStr || day.isSunday) return;
      const resolved = resolveDayAttendance(selectedStaff.id, day.dateStr, day.isSunday);

      if (resolved.tag === 'P') present++;
      else if (resolved.tag === 'LATE') {
        present++;
        lateRemarks++;
      } else if (resolved.tag === 'OT') {
        present++;
        overtimeDays++;
      } else if (resolved.tag === 'CL') casualLeave++;
      else if (resolved.tag === 'HD') {
        halfDay++;
        present += 0.5;
      } else if (resolved.tag === 'A') absent++;

      if (resolved.is_late && resolved.tag !== 'LATE') {
        lateRemarks++;
      }
    });

    return {
      present,
      absent,
      halfDay,
      sickLeave,
      casualLeave,
      overtimeDays,
      lateRemarks,
    };
  }, [selectedStaff, daysArray, attendanceRecords, approvedLeavesMap, liveIST.dateStr, activeOnlineUsers]);

  // Selected Day Timestamp Details & Work Progress Math
  const selectedDayInfo = useMemo(() => {
    const isSunday = new Date(selectedDateStr).getDay() === 0;
    const resolved = selectedStaff
      ? resolveDayAttendance(selectedStaff.id, selectedDateStr, isSunday)
      : null;

    const parsedDate = new Date(selectedDateStr);
    const formattedDate = parsedDate.toLocaleDateString('en-US', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });

    const isToday = selectedDateStr === liveIST.dateStr;

    // Calculate shift progress against 9h 0m
    const progress = calculateShiftProgress(
      resolved?.check_in !== '—' && resolved?.check_in !== 'Active Session' ? resolved?.check_in : null,
      resolved?.check_out !== '—' && resolved?.check_out !== 'In Progress' ? resolved?.check_out : null
    );

    return {
      formattedDate,
      isSunday,
      isToday,
      resolved,
      progress,
    };
  }, [selectedStaff, selectedDateStr, attendanceRecords, approvedLeavesMap, liveIST, activeOnlineUsers]);

  // Open adjustment modal for any staff member & selected date
  const handleOpenAdjustModal = (targetStaffId?: string, targetDate?: string) => {
    const resolvedStaff =
      activeStaff.find((s) => s.id === (targetStaffId || selectedStaff?.id)) || selectedStaff;
    if (!resolvedStaff) return;

    const dStr = targetDate || selectedDateStr;
    const isSunday = new Date(dStr).getDay() === 0;
    const resolved = resolveDayAttendance(resolvedStaff.id, dStr, isSunday);

    let currentStatus: AttendanceRecord['status'] = 'present';
    if (resolved.tag === 'CL') currentStatus = 'leave';
    else if (resolved.tag === 'OT') currentStatus = 'ot';
    else if (resolved.tag === 'HD') currentStatus = 'half_day';
    else if (resolved.tag === 'LATE') currentStatus = 'late';
    else if (resolved.tag === 'A') currentStatus = 'absent';
    else if (resolved.tag === 'S') currentStatus = 'site';
    else if (resolved.tag === 'W') currentStatus = 'wfh';
    else if (resolved.tag === 'OFF') currentStatus = 'holiday';

    setAdjustTargetUserId(resolvedStaff.id);
    setAdjustDateStr(dStr);
    setApplyToAllStaff(false);
    setAdjustForm({
      status: currentStatus,
      check_in: resolved.check_in !== '—' ? resolved.check_in : '',
      check_out:
        resolved.check_out !== '—' && resolved.check_out !== 'In Progress'
          ? resolved.check_out
          : '',
      location: 'Studio Headquarters',
      notes: resolved.notes || `Punch adjusted by ${currentUserName}`,
    });
    setIsAdjustModalOpen(true);
  };

  // Submit manual adjustment (single member OR all personnel on chosen date)
  const handleSaveAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetStaff =
      activeStaff.find((s) => s.id === adjustTargetUserId) || selectedStaff;
    if (!applyToAllStaff && !targetStaff) return;

    setAdjustSaving(true);
    try {
      const lateEval = evaluateShiftClockIn(adjustForm.check_in);
      const isExplicitLate =
        adjustForm.status === 'late'
          ? true
          : adjustForm.status === 'present'
          ? lateEval.isLate
          : false;
      const stampedBy = currentUserName || 'HR / Executive';

      if (applyToAllStaff) {
        const records = activeStaff.map((staff) => ({
          user_id: staff.id,
          date: adjustDateStr,
          status: adjustForm.status,
          check_in: adjustForm.check_in.trim(),
          check_out: adjustForm.check_out.trim(),
          location: adjustForm.location,
          notes: adjustForm.notes,
          is_late: isExplicitLate,
          system_remarks: lateEval.badgeLabel,
          updated_by: stampedBy,
          is_manual_override: true,
        }));

        const res = await fetch('/api/hr/attendance', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ records, updated_by: stampedBy }),
        });

        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data.error || 'Failed to save bulk adjustment');

        setAttendanceRecords((prev) => {
          const next = { ...prev };
          records.forEach((rec) => {
            next[`${rec.user_id}_${rec.date}`] = {
              id: `${rec.user_id}_${rec.date}`,
              ...rec,
            };
          });
          return next;
        });

        await fetchAttendance();
        window.dispatchEvent(new Event('archemist_attendance_updated'));
        studioToast.success(
          'All Studio Punches Updated',
          `Adjusted attendance for ${records.length} personnel on ${adjustDateStr}.`
        );
        setIsAdjustModalOpen(false);
        return;
      }

      const payload = {
        user_id: targetStaff!.id,
        date: adjustDateStr,
        status: adjustForm.status,
        check_in: adjustForm.check_in.trim(),
        check_out: adjustForm.check_out.trim(),
        location: adjustForm.location,
        notes: adjustForm.notes,
        is_late: isExplicitLate,
        system_remarks: lateEval.badgeLabel,
        updated_by: stampedBy,
        is_manual_override: true,
      };

      const res = await fetch('/api/hr/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to save');

      const key = `${targetStaff!.id}_${adjustDateStr}`;
      setAttendanceRecords((prev) => ({
        ...prev,
        [key]: data.record,
      }));
      setSelectedStaffId(targetStaff!.id);
      setSelectedDateStr(adjustDateStr);

      await fetchAttendance();
      window.dispatchEvent(new Event('archemist_attendance_updated'));
      studioToast.success(
        'Punch Record Stamped',
        `Updated timestamps for ${targetStaff!.full_name} on ${adjustDateStr}`
      );
      setIsAdjustModalOpen(false);
    } catch (err: unknown) {
      studioToast.error('Save Failed', err instanceof Error ? err.message : 'Error');
    } finally {
      setAdjustSaving(false);
    }
  };

  const isStaffOnlineNow = selectedStaff ? activeOnlineUsers.has(selectedStaff.id) : false;

  const [viewMode, setViewMode] = useState<'month' | 'week' | 'list'>('month');
  const [calFilter, setCalFilter] = useState<'all' | 'attendance' | 'leaves' | 'tasks'>('all');
  const [staffTasks, setStaffTasks] = useState<{ id: string; task_date: string; title: string; priority: string; is_completed: boolean }[]>([]);
  const [isQuickTaskOpen, setIsQuickTaskOpen] = useState(false);
  const [quickTaskTitle, setQuickTaskTitle] = useState('');
  const [quickTaskSaving, setQuickTaskSaving] = useState(false);
  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false);
  const [isSynced, setIsSynced] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const fetchStaffTasks = useCallback(async () => {
    if (!selectedStaff?.id) {
      setStaffTasks([]);
      return;
    }
    const startStr = `${monthStr}-01`;
    const lastD = new Date(year, month + 1, 0).getDate();
    const endStr = `${monthStr}-${String(lastD).padStart(2, '0')}`;
    try {
      const { data } = await supabase
        .from('daily_tasks')
        .select('id, task_date, title, priority, is_completed')
        .eq('user_id', selectedStaff.id)
        .gte('task_date', startStr)
        .lte('task_date', endStr);
      setStaffTasks(data || []);
    } catch {
      setStaffTasks([]);
    }
  }, [selectedStaff?.id, monthStr, year, month, supabase]);

  useEffect(() => {
    fetchStaffTasks();
  }, [fetchStaffTasks]);

  const handleSelectDate = (dStr: string) => {
    setSelectedDateStr(dStr);
    const [y, m] = dStr.split('-').map(Number);
    if (y && m && (y !== year || m - 1 !== month)) {
      setCurrentDate(new Date(y, m - 1, 1));
    }
  };

  const syncEventsPayload = useMemo<GoogleSyncEventItem[]>(() => {
    if (!selectedStaff) return [];
    const items: GoogleSyncEventItem[] = daysArray
      .filter((d) => !d.isSunday)
      .map((d) => {
        const res = resolveDayAttendance(selectedStaff.id, d.dateStr, d.isSunday);
        return {
          key: `att-${selectedStaff.id}-${d.dateStr}`,
          date: d.dateStr,
          title: `${selectedStaff.full_name}: ${res.label}`,
          startTime: res.check_in !== '—' ? res.check_in : undefined,
          endTime:
            res.check_out !== '—' && res.check_out !== 'In Progress' ? res.check_out : undefined,
          description: res.notes,
        };
      });
    staffTasks.forEach((t) =>
      items.push({
        key: `task-${t.id}`,
        date: t.task_date,
        title: `[Task] ${t.title}`,
        description: `Assigned to ${selectedStaff.full_name} • Priority: ${t.priority}`,
      })
    );
    return items;
  }, [selectedStaff, daysArray, resolveDayAttendance, staffTasks]);

  const handleQuickAddStaffTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickTaskTitle.trim() || !selectedStaff?.id) return;
    setQuickTaskSaving(true);
    try {
      const res = await fetch('/api/tasks/daily', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: selectedStaff.id,
          title: quickTaskTitle.trim(),
          priority: 'Normal',
          task_date: selectedDateStr,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to add task');
      studioToast.success('Task Assigned', `Added "${quickTaskTitle.trim()}" for ${selectedStaff.full_name}`);
      setQuickTaskTitle('');
      setIsQuickTaskOpen(false);
      await fetchStaffTasks();
    } catch (err: unknown) {
      studioToast.error('Save Failed', err instanceof Error ? err.message : 'Unable to save task');
    } finally {
      setQuickTaskSaving(false);
    }
  };

  const weekDaysInput = useMemo(() => {
    return getMondayWeekDates(selectedDateStr).map((wd) => {
      const dObj = new Date(wd.dateStr);
      const res = selectedStaff ? resolveDayAttendance(selectedStaff.id, wd.dateStr, dObj.getDay() === 0) : null;
      const tCount = staffTasks.filter((t) => t.task_date === wd.dateStr).length;
      const shiftPt = res && dObj.getDay() !== 0 && res.check_in !== '—' ? 1 : 0;
      const isLeavePt = res && res.tag === 'CL' ? 1 : 0;
      return {
        dateStr: wd.dateStr,
        shortLabel: wd.shortLabel,
        count: tCount + shiftPt + isLeavePt,
        isSelected: wd.dateStr === selectedDateStr,
        isToday: wd.dateStr === liveIST.dateStr,
      };
    });
  }, [selectedDateStr, selectedStaff, staffTasks, resolveDayAttendance, liveIST.dateStr]);

  const selectedDayTasks = useMemo(
    () => staffTasks.filter((t) => t.task_date === selectedDateStr),
    [staffTasks, selectedDateStr]
  );

  const selectedDayLeave = useMemo(() => {
    if (!selectedStaff) return null;
    return leaveRequests.find(
      (lr) => lr.user_id === selectedStaff.id && selectedDateStr >= lr.start_date && selectedDateStr <= lr.end_date
    ) || null;
  }, [leaveRequests, selectedStaff, selectedDateStr]);

  const weekDatesForView = useMemo(() => {
    const [y, m, d] = selectedDateStr.split('-').map(Number);
    const base = new Date(y, (m || 1) - 1, d || 1);
    const sun = new Date(base.getFullYear(), base.getMonth(), base.getDate() - base.getDay());
    return Array.from({ length: 7 }).map((_, i) => {
      const cur = new Date(sun.getFullYear(), sun.getMonth(), sun.getDate() + i);
      return `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}-${String(cur.getDate()).padStart(2, '0')}`;
    });
  }, [selectedDateStr]);

  return (
    <div className="space-y-6 font-sans">
      
      {/* Month & Switcher Controls + View Modes + LIVE IST CLOCK */}
      <div className="glass-card rounded-2xl p-4 md:p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 flex-wrap">
          <MonthYearSelector
            year={year}
            monthIndex={month}
            onChange={(ny, nm) => setCurrentDate(new Date(ny, nm, 1))}
          />

          <div className="flex items-center skeuo-well rounded-xl p-1">
            <button
              type="button"
              onClick={() => setCurrentDate(new Date(year, month - 1, 1))}
              className="p-1.5 hover:bg-white dark:hover:bg-white/10 text-slate-800 dark:text-white rounded-lg transition-colors cursor-pointer"
              title="Previous Month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                const today = new Date();
                setCurrentDate(today);
                setSelectedDateStr(getISTNow().dateStr);
              }}
              className="px-2.5 py-1 hover:bg-white/80 dark:hover:bg-white/10 rounded-lg text-xs font-bold text-slate-900 dark:text-white transition-colors cursor-pointer"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => setCurrentDate(new Date(year, month + 1, 1))}
              className="p-1.5 hover:bg-white dark:hover:bg-white/10 text-slate-800 dark:text-white rounded-lg transition-colors cursor-pointer"
              title="Next Month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="inline-flex items-center p-1 rounded-full glass-pill-nav">
            {(['month', 'week', 'list'] as const).map((vm) => (
              <button
                key={vm}
                type="button"
                onClick={() => setViewMode(vm)}
                className={`px-3 py-1 rounded-full text-xs font-bold capitalize transition-all cursor-pointer ${
                  viewMode === vm
                    ? 'bg-white text-[#053229] shadow-xs dark:bg-[#38bdf8]/20 dark:text-white dark:border dark:border-[#38bdf8]/40'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {vm}
              </button>
            ))}
          </div>

          {/* Filter Pills */}
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                { id: 'all', label: 'All Events' },
                { id: 'attendance', label: 'Attendance & Shifts' },
                { id: 'leaves', label: 'Leaves' },
                { id: 'tasks', label: 'Tasks' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setCalFilter(f.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                  calFilter === f.id
                    ? 'bg-[#053229] text-white dark:bg-[#38bdf8]/20 dark:border dark:border-[#38bdf8]/40'
                    : 'skeuo-well text-slate-600 dark:text-slate-300'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Right Controls: Live IST + Sync ICS + Adjust Any Punch */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-2 px-3 py-1.5 skeuo-well rounded-xl font-mono text-xs">
            <Clock className="w-3.5 h-3.5 text-[#10b981] animate-spin-slow" />
            <span className="font-black text-slate-900 dark:text-white tracking-wider">{liveIST.timeStr}</span>
            <span className="text-[10px] text-slate-500 dark:text-[#38bdf8] uppercase font-bold">IST</span>
          </div>

          <button
            type="button"
            onClick={() => setIsSyncModalOpen(true)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 skeuo-btn cursor-pointer border transition-all ${
              isSynced
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-400/45 shadow-[0_0_14px_rgba(16,185,129,0.25)]'
                : 'bg-gradient-to-r from-[#2563eb] via-[#0ea5e9] to-[#10b981] text-white border-white/25'
            }`}
          >
            {isSynced ? (
              <>
                <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_10px_#10b981] animate-pulse" />
                <Check className="w-3.5 h-3.5" />
                <span>✓ Synced</span>
              </>
            ) : (
              <>
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Sync to Google Calendar</span>
              </>
            )}
          </button>

          {canAdjustPunch && (
            <button
              type="button"
              onClick={() => handleOpenAdjustModal()}
              className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#053229] to-[#0b4f41] text-[#E1D4C2] text-xs font-bold flex items-center gap-1.5 skeuo-btn cursor-pointer"
              title="Adjust attendance punch for any studio employee or all personnel"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#10b981]" />
              <span>Adjust Any Punch</span>
            </button>
          )}

          <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#053229] text-[#E1D4C2] flex items-center gap-2 shadow-xs">
            {isStaffOnlineNow ? (
              <span className="flex items-center gap-1.5 text-emerald-300">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                <span className="text-[10px] font-mono font-black uppercase tracking-wider">ONLINE NOW</span>
              </span>
            ) : (
              <span className="w-2 h-2 rounded-full bg-zinc-400" />
            )}
            <span className="text-white font-black">{selectedStaff?.full_name || 'Staff Member'}</span>
          </span>
        </div>
      </div>

      {/* TEAM MEMBER DIRECTORY CAROUSEL (Positioned Above Calendar) */}
      <div className="glass-card-static rounded-2xl p-5 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Users2 className="w-4 h-4 text-[#72B0AB]" />
            <h4 className="font-bold text-sm text-[#053229]">Team Member Directory</h4>
            <span className="text-[10px] font-mono text-[#A78D78]">
              (Select a colleague to inspect real-time schedule &amp; shift compliance)
            </span>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#355E58] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Find member..."
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                className="pl-8 pr-3 py-1 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl text-xs text-[#053229] focus:outline-none"
              />
            </div>

            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="px-2.5 py-1 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] focus:outline-none cursor-pointer"
            >
              <option value="all">All Departments ({activeStaff.length})</option>
              {deptOptions.map((deptKey) => (
                <option key={deptKey} value={deptKey}>
                  {deptKey.replace('_', ' ').toUpperCase()}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Horizontal Carousel with Live Online Badges */}
        <div className="flex items-center gap-3 overflow-x-auto pb-2 scrollbar-thin">
          {filteredTeamMembers.map((staff) => {
            const isSelected = selectedStaffId === staff.id;
            const isOnline = activeOnlineUsers.has(staff.id);

            return (
              <button
                key={staff.id}
                type="button"
                onClick={() => setSelectedStaffId(staff.id)}
                className={`flex items-center gap-3 p-3 rounded-2xl border transition-all shrink-0 cursor-pointer text-left min-w-[210px] relative ${
                  isSelected
                    ? 'bg-[#053229] text-[#E1D4C2] border-[#053229] shadow-md ring-2 ring-[#72B0AB]/40'
                    : 'bg-white text-[#053229] border-[#A78D78]/30 hover:border-[#053229]/40 hover:bg-[#FAF8F5]'
                }`}
              >
                <div className="relative">
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-xs uppercase font-mono shrink-0 shadow-xs ${
                      isSelected ? 'bg-[#72B0AB] text-[#053229]' : 'bg-[#053229] text-[#E1D4C2]'
                    }`}
                  >
                    {staff.full_name?.charAt(0) || 'S'}
                  </div>
                  {isOnline && (
                    <span
                      className="absolute -top-0.5 -right-0.5 w-3 h-3 bg-emerald-400 border-2 border-white rounded-full animate-pulse"
                      title="🟢 Online Now"
                    />
                  )}
                </div>

                <div className="truncate">
                  <div className={`font-bold text-xs truncate flex items-center gap-1.5 ${isSelected ? 'text-[#E1D4C2]' : 'text-[#053229]'}`}>
                    <span>{staff.full_name}</span>
                  </div>
                  <div className={`text-[10px] font-mono truncate ${isSelected ? 'text-[#BCDDDC]' : 'text-[#A78D78]'}`}>
                    {staff.designation || 'Staff'} &bull; {staff.department.replace('_', ' ').toUpperCase()}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* WEEKLY SESSION COMPLIANCE COHORT STRIP */}
      {selectedStaff && daysArray.length > 0 && (
        <div className="glass-card-static rounded-2xl p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#38bdf8] shadow-[0_0_10px_rgba(56,189,248,0.65)]" />
              <h4 className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-white">
                Session Compliance Cohort Strip (09:30 AM – 06:30 PM)
              </h4>
            </div>
            <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
              Weekly shift adherence intensity across {monthName}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {Array.from({ length: Math.ceil((firstDayOfWeek + daysArray.length) / 7) }).map((_, weekIdx) => {
              const startSlot = weekIdx * 7 - firstDayOfWeek;
              const endSlot = startSlot + 7;
              const weekDays = daysArray.filter((_, idx) => idx >= startSlot && idx < endSlot && !daysArray[idx].isSunday);
              const eligible = weekDays.length;
              let compliantCount = 0;
              let lateCount = 0;

              weekDays.forEach((d) => {
                const res = resolveDayAttendance(selectedStaff.id, d.dateStr, d.isSunday);
                if (res.tag === 'P' || res.tag === 'OT' || res.tag === 'S' || res.tag === 'W') {
                  compliantCount += 1;
                } else if (res.tag === 'LATE' || res.tag === 'HD') {
                  lateCount += 1;
                  compliantCount += 0.5;
                }
              });

              const pct = eligible > 0 ? Math.min(100, Math.round((compliantCount / eligible) * 100)) : 0;
              const alpha = Number((0.1 + (pct / 100) * 0.52).toFixed(2));

              return (
                <div
                  key={`cohort-wk-${weekIdx}`}
                  className="cohort-cell rounded-xl p-2.5 border border-[#38bdf8]/25 flex flex-col justify-between gap-1"
                  style={{ '--cohort-alpha': alpha } as React.CSSProperties}
                >
                  <div className="flex items-center justify-between text-[10px] font-mono font-bold text-slate-700 dark:text-slate-200">
                    <span>Week {weekIdx + 1}</span>
                    <span className="text-[#053229] dark:text-[#38bdf8] font-black">{pct}%</span>
                  </div>
                  <div className="h-1.5 rounded-full skeuo-well overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#38bdf8] to-[#10b981]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="text-[9px] font-mono text-slate-600 dark:text-slate-300 flex items-center justify-between">
                    <span>{eligible} workdays</span>
                    {lateCount > 0 && <span className="text-amber-600 dark:text-amber-300 font-bold">{lateCount} late</span>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Grid: Left Calendar (7-8 cols) + Right Summary & Math & Inspector (4-5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        
        {/* LEFT SIDE: Full Monthly Calendar Grid (SUN through SAT) */}
        <div className="lg:col-span-8 glass-card-static rounded-2xl overflow-hidden">
          
          {/* Calendar Top Bar */}
          <div className="p-4 border-b border-slate-300/60 dark:border-slate-400/15 flex items-center justify-between bg-white/40 dark:bg-slate-900/40 flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-[#38bdf8]" />
              <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                Monthly Attendance Cohort &amp; Log &bull; {monthName}
              </h3>
            </div>
            <div className="flex items-center gap-2 text-[10px] font-mono flex-wrap text-slate-700 dark:text-slate-300">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded bg-[#10b981] inline-block" /> Compliant (P)
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded bg-amber-500 inline-block" /> LateIn (&gt;09:30)
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded bg-sky-500 inline-block" /> Half Day (HD)
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded bg-amber-600 inline-block" /> Casual (CL)
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded bg-purple-600 inline-block" /> Overtime (OT)
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded bg-slate-400 inline-block" /> Off (Sun)
              </span>
            </div>
          </div>

          {viewMode === 'month' && (
            <>
              {/* 7 Columns: SUN, MON, TUE, WED, THU, FRI, SAT */}
              <div className="grid grid-cols-7 border-b border-slate-300/60 dark:border-slate-400/15 bg-slate-100/60 dark:bg-slate-900/60 text-center font-mono text-[10px] font-bold text-slate-600 dark:text-slate-300 py-2.5">
                {['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'].map((dayName, idx) => (
                  <div key={dayName} className={idx === 0 ? 'text-rose-600 dark:text-rose-400 font-black' : ''}>
                    {dayName}
                  </div>
                ))}
              </div>

              {/* Calendar Day Grid (Cohorts Heatmap Style) */}
              <div className="grid grid-cols-7 gap-1 p-1.5 bg-slate-200/35 dark:bg-[#040711]/55">
                {/* Empty padding slots for days before the 1st */}
                {Array.from({ length: firstDayOfWeek }).map((_, i) => (
                  <div key={`empty-${i}`} className="min-h-[96px] rounded-xl bg-slate-900/5 dark:bg-slate-900/20 p-2 opacity-25 cursor-not-allowed" />
                ))}

                {/* Days 1 to 31 */}
                {daysArray.map((day) => {
                  if (!selectedStaff) return null;
                  const resolved = resolveDayAttendance(selectedStaff.id, day.dateStr, day.isSunday);
                  const isSelected = selectedDateStr === day.dateStr;
                  const isToday = day.dateStr === liveIST.dateStr;
                  const dayTasks = staffTasks.filter((t) => t.task_date === day.dateStr);

                  const dayProgress =
                    resolved.check_in !== '—'
                      ? calculateShiftProgress(
                          resolved.check_in,
                          resolved.check_out !== '—' && resolved.check_out !== 'In Progress'
                            ? resolved.check_out
                            : null
                        ).progressPercent
                      : 0;

                  const isCompliantDay =
                    !day.isSunday &&
                    (resolved.tag === 'P' || resolved.tag === 'OT' || resolved.tag === 'S' || resolved.tag === 'W');
                  const isAmberDay = !day.isSunday && (resolved.is_late || resolved.tag === 'CL' || resolved.tag === 'HD');
                  const cohortAlpha = isCompliantDay
                    ? Number((0.14 + (dayProgress / 100) * 0.44).toFixed(2))
                    : undefined;

                  return (
                    <div
                      key={day.dayNum}
                      onClick={() => setSelectedDateStr(day.dateStr)}
                      style={
                        cohortAlpha !== undefined
                          ? ({ '--cohort-alpha': cohortAlpha } as React.CSSProperties)
                          : undefined
                      }
                      className={`min-h-[102px] p-2 rounded-xl flex flex-col justify-between transition-all cursor-pointer relative group border ${
                        isCompliantDay ? 'cohort-cell border-[#38bdf8]/25' : ''
                      } ${
                        isSelected
                          ? 'ring-2 ring-[#38bdf8] dark:ring-[#38bdf8] z-10 shadow-[0_0_16px_rgba(56,189,248,0.28)]'
                          : day.isSunday
                          ? 'bg-slate-100/50 dark:bg-slate-900/35 border-slate-300/40 dark:border-slate-800/60 opacity-75 hover:opacity-100'
                          : isAmberDay
                          ? 'bg-amber-500/15 dark:bg-amber-500/15 border-amber-400/35 hover:bg-amber-500/20'
                          : !isCompliantDay
                          ? 'bg-white/60 dark:bg-slate-900/45 border-slate-300/40 dark:border-slate-400/10 hover:bg-white/80 dark:hover:bg-slate-800/50'
                          : ''
                      }`}
                    >
                      {/* Top Row: Date Number + Tag + Live Pulsing Online Chip */}
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={`text-xs font-mono font-black ${
                            isToday
                              ? 'w-6 h-6 rounded-full bg-gradient-to-br from-[#2563eb] to-[#10b981] text-white flex items-center justify-center shadow-[0_0_12px_rgba(56,189,248,0.45)]'
                              : day.isSunday
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-slate-900 dark:text-white'
                          }`}
                        >
                          {String(day.dayNum).padStart(2, '0')}
                        </span>

                        <div className="flex items-center gap-1">
                          {isToday && resolved.is_online && (
                            <span className="w-2 h-2 rounded-full bg-[#38bdf8] animate-ping inline-block" title="Online Now" />
                          )}
                          <span className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold tracking-wider ${resolved.badgeBg}`}>
                            {resolved.tag}
                          </span>
                        </div>
                      </div>

                      {/* Up to 2 Compact Pills */}
                      <div className="space-y-0.5 text-[9px] font-mono leading-tight mt-1">
                        {day.isSunday ? (
                          <div className="text-slate-400 font-bold uppercase text-[8px] py-1">Weekly Off</div>
                        ) : (
                          <>
                            {(calFilter === 'all' || calFilter === 'attendance' || calFilter === 'leaves') && (
                              <div className="px-1 py-0.5 rounded bg-slate-900/5 dark:bg-slate-950/50 text-slate-700 dark:text-slate-200 truncate">
                                {resolved.tag === 'CL'
                                  ? 'Casual Leave'
                                  : resolved.tag === 'HD'
                                  ? resolved.label
                                  : `${resolved.check_in} · ${resolved.check_out}`}
                              </div>
                            )}
                            {(calFilter === 'all' || calFilter === 'tasks') && dayTasks.length > 0 && (
                              <div className="px-1 py-0.5 rounded bg-[#38bdf8]/15 text-sky-900 dark:text-[#38bdf8] truncate">
                                {dayTasks[0].title} {dayTasks.length > 1 ? `+${dayTasks.length - 1} more` : ''}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {viewMode === 'week' && selectedStaff && (
            <div className="p-4 grid grid-cols-1 sm:grid-cols-7 gap-2">
              {weekDatesForView.map((ds) => {
                const isSun = new Date(ds).getDay() === 0;
                const res = resolveDayAttendance(selectedStaff.id, ds, isSun);
                const tCount = staffTasks.filter((t) => t.task_date === ds).length;
                return (
                  <button
                    key={ds}
                    type="button"
                    onClick={() => handleSelectDate(ds)}
                    className={`min-h-[210px] p-2.5 rounded-2xl border text-left flex flex-col justify-between gap-2 cursor-pointer ${
                      ds === selectedDateStr ? 'glass-card border-[#38bdf8] ring-2 ring-[#38bdf8]/60' : 'glass-card'
                    }`}
                  >
                    <div className="text-xs font-mono font-black text-slate-900 dark:text-white border-b border-slate-300/40 dark:border-slate-400/15 pb-1">
                      {formatShortDayHeader(ds)}
                    </div>
                    <div className="text-[10px] font-mono text-slate-600 dark:text-slate-300 space-y-1">
                      <div className="font-bold text-[#10b981]">{res.tag}</div>
                      <div>In: {res.check_in}</div>
                      <div>Out: {res.check_out}</div>
                      <div>{tCount} task(s)</div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {viewMode === 'list' && selectedStaff && (
            <div className="p-4 space-y-2 max-h-[540px] overflow-y-auto">
              {daysArray.map((d) => {
                const res = resolveDayAttendance(selectedStaff.id, d.dateStr, d.isSunday);
                return (
                  <button
                    key={d.dateStr}
                    type="button"
                    onClick={() => setSelectedDateStr(d.dateStr)}
                    className={`w-full text-left p-3 rounded-xl border flex items-center justify-between cursor-pointer ${
                      d.dateStr === selectedDateStr ? 'glass-card border-[#38bdf8] ring-1 ring-[#38bdf8]' : 'glass-card'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-bold text-slate-900 dark:text-white">
                        {formatShortDayHeader(d.dateStr)}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {res.label} &bull; In: {res.check_in} &bull; Out: {res.check_out}
                      </div>
                    </div>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${res.badgeBg}`}>
                      {res.tag}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* RIGHT SIDE: Summary Card + Working Days Math Strip + Selected Day Timestamp */}
        <div className="lg:col-span-4 space-y-5">
          
          {/* CARD 1: Content Type & Summary Card */}
          <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-[#A78D78]/20 pb-3">
              <div>
                <h4 className="font-bold text-sm text-[#053229]">Content Type &amp; Summary</h4>
                <p className="text-[11px] text-[#A78D78] font-mono">Monthly Ledger Breakdown</p>
              </div>
              <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-lg bg-[#053229] text-[#E1D4C2]">
                {memberMonthlySummary.present} / {minRequiredWorkdays} Days
              </span>
            </div>

            {/* Progress to Min Requirement */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-mono">
                <span className="text-[#355E58]">Min Requirement Target</span>
                <span className="font-bold text-[#053229]">
                  {Math.min(100, Math.round((memberMonthlySummary.present / minRequiredWorkdays) * 100))}%
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-zinc-100 overflow-hidden border border-[#A78D78]/20">
                <div
                  className="h-full bg-gradient-to-r from-[#053229] to-[#72B0AB] rounded-full transition-all duration-500"
                  style={{
                    width: `${Math.min(100, Math.round((memberMonthlySummary.present / minRequiredWorkdays) * 100))}%`,
                  }}
                />
              </div>
            </div>

            {/* Metric Items Grid */}
            <div className="grid grid-cols-2 gap-2.5 text-xs font-mono">
              <div className="p-2.5 rounded-xl bg-emerald-50/80 border border-emerald-200">
                <span className="text-[10px] text-emerald-800 uppercase block font-bold">Present</span>
                <span className="text-base font-black text-emerald-950">
                  {memberMonthlySummary.present} <span className="text-[10px] text-emerald-700 font-normal">/ {minRequiredWorkdays} min req</span>
                </span>
              </div>

              <div className="p-2.5 rounded-xl bg-red-50/80 border border-red-200">
                <span className="text-[10px] text-red-800 uppercase block font-bold">Absent</span>
                <span className="text-base font-black text-red-950">{memberMonthlySummary.absent}</span>
              </div>

              <div className="p-2.5 rounded-xl bg-sky-50/80 border border-sky-200">
                <span className="text-[10px] text-sky-800 uppercase block font-bold">Half Day</span>
                <span className="text-base font-black text-sky-950">{memberMonthlySummary.halfDay}</span>
              </div>

              <div className="p-2.5 rounded-xl bg-amber-50/80 border border-amber-200">
                <span className="text-[10px] text-amber-800 uppercase block font-bold">Late Remarks</span>
                <span className="text-base font-black text-amber-950">
                  {memberMonthlySummary.lateRemarks} <span className="text-[10px] text-amber-700 font-normal">(&gt;09:30 AM)</span>
                </span>
              </div>

              <div className="p-2.5 rounded-xl bg-amber-50/80 border border-amber-200">
                <span className="text-[10px] text-amber-800 uppercase block font-bold">Casual Leave</span>
                <span className="text-base font-black text-amber-950">
                  {memberMonthlySummary.casualLeave} <span className="text-[10px] text-amber-700 font-normal">/ 2 CL allowed</span>
                </span>
              </div>

              <div className="p-2.5 rounded-xl bg-purple-50/80 border border-purple-200">
                <span className="text-[10px] text-purple-800 uppercase block font-bold">Over Time</span>
                <span className="text-base font-black text-purple-950">
                  {memberMonthlySummary.overtimeDays} <span className="text-[10px] text-purple-700 font-normal">days logged</span>
                </span>
              </div>
            </div>

            {/* Late Remarks Compliance Pill */}
            <div className="flex items-center justify-between p-2.5 rounded-xl bg-[#FAF8F5] border border-[#A78D78]/25 text-xs font-mono">
              <span className="text-[#355E58] flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-[#B89D47]" />
                <span>Monthly Late Threshold:</span>
              </span>
              <span className={`font-bold ${memberMonthlySummary.lateRemarks > 2 ? 'text-red-700' : 'text-[#053229]'}`}>
                {memberMonthlySummary.lateRemarks} / 2 allowed
              </span>
            </div>
          </div>

          {/* CARD 2: Working Days Math Formula Strip */}
          <div className="bg-gradient-to-br from-[#053229] to-[#074337] text-[#E1D4C2] border border-[#72B0AB]/30 rounded-2xl p-4 shadow-sm space-y-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#72B0AB]" />
              <h5 className="font-bold text-xs uppercase tracking-wider text-[#E1D4C2] font-mono">
                Working Days Math (Shift: 09:30 AM &ndash; 06:30 PM)
              </h5>
            </div>
            <p className="text-xs font-mono text-[#BCDDDC] leading-relaxed">
              Total <strong className="text-white">{daysInMonth} days</strong> &minus;{' '}
              <strong className="text-white">{sundaysCount} Sundays</strong> ={' '}
              <strong className="text-white">{workdaysCount} workdays</strong>;<br />
              {workdaysCount} &minus;{' '}
              <strong className="text-white">{allowedCasualLeaves} allowed leaves</strong> ={' '}
              <strong className="text-[#72B0AB] font-black">{minRequiredWorkdays} days min req</strong>.
            </p>
          </div>

          {/* CARD 3: Selected Day Agenda & Timestamp Inspector */}
          <div className="glass-card-static rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-300/60 dark:border-slate-400/15 pb-3 gap-2">
              <div>
                <div className="text-[10px] font-mono uppercase font-bold text-[#38bdf8]">
                  Selected Day Agenda
                </div>
                <h4 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                  <span>{formatShortDayHeader(selectedDateStr)}</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[#38bdf8]/15 text-[#0284c7] dark:text-[#38bdf8] border border-[#38bdf8]/30">
                    {selectedDayTasks.length + (selectedDayLeave ? 1 : 0) + (selectedDayInfo.resolved?.check_in !== '—' ? 1 : 0)}
                  </span>
                </h4>
              </div>

              <div className="flex items-center gap-1.5">
                <div className="inline-flex items-center gap-0.5 skeuo-well p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => handleSelectDate(shiftYmd(selectedDateStr, -1))}
                    className="p-1 rounded-lg hover:bg-white/80 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectDate(shiftYmd(selectedDateStr, 1))}
                    className="p-1 rounded-lg hover:bg-white/80 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {canAdjustPunch && (
                  <button
                    type="button"
                    onClick={() => handleOpenAdjustModal()}
                    className="px-2.5 py-1.5 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-[10px] font-bold font-mono transition-colors cursor-pointer skeuo-btn flex items-center gap-1"
                    title="Open HR Session Dossier / Adjust Punch"
                  >
                    <FileText className="w-3 h-3 text-[#10b981]" />
                    <span>HR Dossier</span>
                  </button>
                )}
                {selectedStaff && (
                  <a
                    href={buildGoogleCalendarUrl({
                      title: `${selectedStaff.full_name}: ${selectedDayInfo.resolved?.label || 'Shift'}`,
                      date: selectedDateStr,
                      startTime:
                        selectedDayInfo.resolved?.check_in !== '—'
                          ? selectedDayInfo.resolved?.check_in
                          : undefined,
                      endTime:
                        selectedDayInfo.resolved?.check_out !== '—' &&
                        selectedDayInfo.resolved?.check_out !== 'In Progress'
                          ? selectedDayInfo.resolved?.check_out
                          : undefined,
                      description: selectedDayInfo.resolved?.notes,
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2 py-1.5 rounded-xl skeuo-well text-[10px] font-mono font-bold text-[#0284c7] dark:text-[#38bdf8] hover:underline flex items-center gap-1"
                    title="Add this shift log to Google Calendar"
                  >
                    <span>GCal</span>
                    <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                )}
              </div>
            </div>

            {selectedDayLeave && (
              <div className="glass-card rounded-xl p-3 space-y-1 text-xs border border-amber-400/35">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 dark:text-white">Leave Request</span>
                  <div className="flex items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded text-[9px] font-mono font-bold uppercase bg-amber-500/20 text-amber-800 dark:text-amber-300">
                      {selectedDayLeave.status}
                    </span>
                    <a
                      href={buildGoogleCalendarUrl({
                        title: `[On Leave] ${selectedStaff?.full_name || 'Staff Member'}`,
                        date: selectedDateStr,
                        description: `${selectedDayLeave.leave_type} (${selectedDayLeave.status})`,
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded skeuo-well text-[9px] font-mono font-bold text-[#0284c7] dark:text-[#38bdf8] hover:underline"
                    >
                      <span>GCal</span>
                      <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  </div>
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-300">
                  {selectedDayLeave.leave_type}
                  {extractDelegationInfo(selectedDayLeave).delegated_to_name && (
                    <span className="block font-mono text-[#38bdf8]">
                      Cover: {extractDelegationInfo(selectedDayLeave).delegated_to_name}
                    </span>
                  )}
                </div>
              </div>
            )}

            {selectedDayTasks.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[10px] font-mono uppercase font-bold text-slate-500 dark:text-slate-400">
                  Daily Tasks ({selectedDayTasks.length})
                </div>
                {selectedDayTasks.map((t) => (
                  <div key={t.id} className="glass-card rounded-xl p-2 flex items-center justify-between gap-2 text-xs">
                    <span className={`truncate ${t.is_completed ? 'line-through text-slate-400' : 'text-slate-900 dark:text-white'}`}>
                      {t.title}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[9px] font-mono px-1.5 py-0.5 rounded skeuo-well text-slate-600 dark:text-slate-300">
                        {t.priority}
                      </span>
                      <a
                        href={buildGoogleCalendarUrl({
                          title: `[Task] ${t.title}`,
                          date: selectedDateStr,
                          description: `${selectedStaff?.full_name || 'Staff'} • Priority: ${t.priority}`,
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded skeuo-well text-[9px] font-mono font-bold text-[#0284c7] dark:text-[#38bdf8] hover:underline"
                      >
                        <span>GCal</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Inline Quick-Add Task */}
            {!isQuickTaskOpen ? (
              <button
                type="button"
                onClick={() => setIsQuickTaskOpen(true)}
                className="w-full py-2 px-3 rounded-xl text-xs font-bold skeuo-well text-slate-700 dark:text-[#38bdf8] flex items-center justify-center gap-1.5 cursor-pointer border border-dashed border-slate-400/40"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add task for {selectedStaff?.full_name?.split(' ')[0] || 'member'} on {formatShortDayHeader(selectedDateStr)}</span>
              </button>
            ) : (
              <form onSubmit={handleQuickAddStaffTask} className="p-2.5 rounded-xl skeuo-well space-y-2">
                <input
                  type="text"
                  required
                  value={quickTaskTitle}
                  onChange={(e) => setQuickTaskTitle(e.target.value)}
                  placeholder="Task description..."
                  className="w-full px-3 py-1.5 rounded-lg bg-white/85 dark:bg-slate-900/75 border border-slate-300/60 dark:border-slate-400/20 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-[#38bdf8]"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsQuickTaskOpen(false)}
                    className="px-2.5 py-1 text-xs text-slate-500 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={quickTaskSaving}
                    className="px-3 py-1 rounded-lg text-xs font-bold skeuo-btn bg-[#053229] text-white dark:bg-[#38bdf8]/25 dark:border dark:border-[#38bdf8]/40 flex items-center gap-1 cursor-pointer"
                  >
                    <Send className="w-3 h-3" />
                    <span>{quickTaskSaving ? '...' : 'Assign'}</span>
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-3 text-xs">
              {/* Personnel Summary */}
              <div className="flex items-center gap-2.5 bg-[#FAF8F5] p-2.5 rounded-xl border border-[#A78D78]/20">
                <div className="w-8 h-8 rounded-full bg-[#053229] text-[#E1D4C2] flex items-center justify-center font-bold text-xs font-mono">
                  {selectedStaff?.full_name?.charAt(0) || 'S'}
                </div>
                <div className="truncate">
                  <div className="font-bold text-[#053229] flex items-center gap-1.5 truncate">
                    <span>{selectedStaff?.full_name}</span>
                    {selectedDayInfo.isToday && isStaffOnlineNow && (
                      <span className="px-1.5 py-0.2 rounded-full text-[8px] font-mono font-bold bg-emerald-500 text-white">
                        LIVE
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-[#A78D78] font-mono truncate">
                    {selectedStaff?.employee_id || 'ARC'} &bull; {selectedStaff?.designation}
                  </div>
                </div>
              </div>

              {/* Punch Logs */}
              <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                <div className="p-2.5 rounded-xl bg-zinc-50 border border-[#A78D78]/20 space-y-0.5">
                  <span className="text-[10px] text-[#A78D78] uppercase">First Punch In</span>
                  <div className="font-black text-sm text-[#053229]">
                    {selectedDayInfo.resolved?.check_in || '—'}
                  </div>
                  <span className={`text-[9px] font-bold block ${
                    selectedDayInfo.resolved?.is_late ? 'text-amber-700' : 'text-emerald-700'
                  }`}>
                    {selectedDayInfo.resolved?.check_in !== '—'
                      ? selectedDayInfo.resolved?.is_late
                        ? 'Late Arrival (>09:30 AM)'
                        : 'On-Time (Shift: 09:30 AM)'
                      : 'No clock-in recorded'}
                  </span>
                </div>

                <div className="p-2.5 rounded-xl bg-zinc-50 border border-[#A78D78]/20 space-y-0.5">
                  <span className="text-[10px] text-[#A78D78] uppercase">Last Punch Out</span>
                  <div className="font-black text-sm text-[#053229]">
                    {selectedDayInfo.resolved?.check_out || '—'}
                  </div>
                  <span className="text-[9px] text-emerald-700 font-bold block">
                    {selectedDayInfo.resolved?.check_out === 'In Progress'
                      ? '🟢 Shift in Progress'
                      : selectedDayInfo.resolved?.check_out !== '—'
                      ? 'Shift Completed / Logged Out'
                      : 'Pending clock-out'}
                  </span>
                </div>
              </div>

              {/* Active Work Progress Bar Against 9h 0m */}
              <div className="p-3 rounded-xl bg-[#FAF8F5] border border-[#A78D78]/20 space-y-2 font-mono">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#355E58]">Active Work Progress:</span>
                  <strong className="text-[#053229]">
                    {selectedDayInfo.progress.durationFormatted} / 9h 0m ({selectedDayInfo.progress.progressPercent}%)
                  </strong>
                </div>
                <div className="w-full h-2 rounded-full bg-zinc-200 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#053229] to-[#72B0AB] rounded-full transition-all duration-500"
                    style={{ width: `${selectedDayInfo.progress.progressPercent}%` }}
                  />
                </div>
              </div>

              {/* Verification & System Stamping */}
              <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200/70 text-[10px] text-emerald-900 font-mono space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Real-Time System Verification</span>
                </div>
                <div className="text-[9px] text-emerald-700">
                  {selectedDayInfo.resolved?.notes || 'Stamper node logged with active authentication presence.'}
                </div>
              </div>
            </div>
          </div>

          <ThisWeekWorkloadChart
            days={weekDaysInput}
            onSelectDate={handleSelectDate}
            subtitle="Member weekly shift & task intensity"
          />
        </div>
      </div>

      {/* BOTTOM SECTION 2: Attendance Policy & Timestamp Governance */}
      <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex items-center gap-2 border-b border-[#A78D78]/20 pb-3">
          <ShieldCheck className="w-4 h-4 text-[#72B0AB]" />
          <h4 className="font-bold text-sm text-[#053229]">
            Attendance Policy &amp; Strict Shift Window (09:30 AM &ndash; 06:30 PM IST)
          </h4>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          {/* Policy 1: Shift Hours */}
          <div className="p-3.5 rounded-xl bg-[#FAF8F5] border border-[#A78D78]/20 space-y-1">
            <span className="text-[10px] font-mono font-bold uppercase text-[#053229] block">
              1. Official Shift Schedule
            </span>
            <div className="font-bold text-[#053229] text-sm font-mono">09:30 AM &ndash; 06:30 PM</div>
            <p className="text-[11px] text-[#355E58] leading-tight">
              Standard 9 hours workday across Architecture studio, Civil site &amp; Head Office.
            </p>
          </div>

          {/* Policy 2: Late Arrival Cutoff */}
          <div className="p-3.5 rounded-xl bg-[#FAF8F5] border border-[#A78D78]/20 space-y-1">
            <span className="text-[10px] font-mono font-bold uppercase text-[#053229] block">
              2. Strict Arrival Cutoff
            </span>
            <div className="font-bold text-amber-800 text-sm font-mono">09:30:00 AM IST</div>
            <p className="text-[11px] text-[#355E58] leading-tight">
              Logins after 09:30:00 AM IST trigger an automatic Late remark. 3rd Late in a month incurs a half-day deduction.
            </p>
          </div>

          {/* Policy 3: 3.5-Hour Mid-Day Logout Gap Rule */}
          <div className="p-3.5 rounded-xl bg-[#FAF8F5] border border-[#A78D78]/20 space-y-1">
            <span className="text-[10px] font-mono font-bold uppercase text-[#053229] block">
              3. First Login / Last Logout Rule
            </span>
            <div className="font-bold text-sky-800 text-sm font-mono">&le; 3.5 Hours Gap</div>
            <p className="text-[11px] text-[#355E58] leading-tight">
              First login sets check-in and last logout updates check-out. Half-Day (HD) applies only if logged out in between for more than 3.5 hours (&gt; 210 mins).
            </p>
          </div>

          {/* Policy 4: Post-06:30 PM Overtime Guard */}
          <div className="p-3.5 rounded-xl bg-[#FAF8F5] border border-[#A78D78]/20 space-y-1">
            <span className="text-[10px] font-mono font-bold uppercase text-[#053229] block">
              4. Post-06:30 PM Shift Close
            </span>
            <div className="font-bold text-purple-800 text-sm font-mono">Post-06:30 PM Guard</div>
            <p className="text-[11px] text-[#355E58] leading-tight">
              Automated presence prompt at 06:30 PM logs standard departure. Extended sessions log Overtime (OT).
            </p>
          </div>
        </div>
      </div>

      {/* QUICK ADJUST MODAL (Any Studio Employee / Bulk Date) */}
      {isAdjustModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-md flex items-center justify-center p-4">
          <div className="glass-panel rounded-2xl w-full max-w-md shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-4 bg-gradient-to-r from-[#053229] to-[#09473a] text-[#E1D4C2] flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm text-[#E1D4C2]">Adjust Member Punch</h3>
                <p className="text-[11px] text-[#BCDDDC] font-mono">
                  {applyToAllStaff
                    ? `All Studio Personnel (${activeStaff.length}) • ${adjustDateStr}`
                    : `${(activeStaff.find((s) => s.id === adjustTargetUserId) || selectedStaff)?.full_name || 'Staff'} • ${adjustDateStr}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAdjustModalOpen(false)}
                className="p-1 rounded-lg hover:bg-white/10 text-[#E1D4C2] transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAdjustment} className="p-5 space-y-3.5">
              {/* Target Staff Member + Date Picker */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <div className="sm:col-span-7">
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] dark:text-[#BCDDDC] block mb-1">
                    Studio Employee
                  </label>
                  <select
                    value={adjustTargetUserId}
                    disabled={applyToAllStaff}
                    onChange={(e) => setAdjustTargetUserId(e.target.value)}
                    className="w-full px-2.5 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none cursor-pointer disabled:opacity-50"
                  >
                    {activeStaff.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.full_name} ({(s.department || 'staff').replace('_', ' ').toUpperCase()})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-5">
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] dark:text-[#BCDDDC] block mb-1">
                    Date
                  </label>
                  <input
                    type="date"
                    value={adjustDateStr}
                    onChange={(e) => setAdjustDateStr(e.target.value)}
                    className="w-full px-2.5 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-mono font-bold text-[#053229] bg-white focus:outline-none"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 px-3 py-2 rounded-xl skeuo-well text-xs font-semibold text-[#053229] dark:text-[#E1D4C2] cursor-pointer">
                <input
                  type="checkbox"
                  checked={applyToAllStaff}
                  onChange={(e) => setApplyToAllStaff(e.target.checked)}
                  className="rounded border-[#A78D78]/40 text-[#053229] focus:ring-[#10b981]"
                />
                <span>Apply this punch adjustment to all {activeStaff.length} staff members on {adjustDateStr}</span>
              </label>

              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] dark:text-[#BCDDDC] block mb-1.5">
                  Select Attendance Status
                </label>
                <select
                  value={adjustForm.status}
                  onChange={(e) => setAdjustForm({ ...adjustForm, status: e.target.value as any })}
                  className="w-full px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none cursor-pointer"
                >
                  <option value="present">Present (P) &bull; Standard Studio Shift (09:30 AM &ndash; 06:30 PM)</option>
                  <option value="late">Late In (LATE) &bull; Arrived after 09:30 AM</option>
                  <option value="ot">Over Time (OT) &bull; Extended Shift Logged</option>
                  <option value="site">On-Site (S) &bull; Project Commission Fieldwork</option>
                  <option value="wfh">Work From Home (W) &bull; Remote Session</option>
                  <option value="half_day">Half Day (HD) &bull; 4.5h Half Shift</option>
                  <option value="leave">Casual Leave (CL) &bull; Authorized Leave</option>
                  <option value="absent">Absent (A) &bull; Unexcused</option>
                  <option value="holiday">Weekly Off (OFF) &bull; Sunday / Studio Holiday</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">
                    First Punch In (AM/PM)
                  </label>
                  <TimePicker12h
                    outputFormat="12h"
                    value={adjustForm.check_in}
                    onChange={(val) => setAdjustForm({ ...adjustForm, check_in: val })}
                    ariaLabel="First Punch In"
                    className="w-full justify-between"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">
                    Last Punch Out (AM/PM)
                  </label>
                  <TimePicker12h
                    outputFormat="12h"
                    value={adjustForm.check_out}
                    onChange={(val) => setAdjustForm({ ...adjustForm, check_out: val })}
                    ariaLabel="Last Punch Out"
                    className="w-full justify-between"
                  />
                </div>
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">
                  Location / Commission Tag
                </label>
                <input
                  type="text"
                  value={adjustForm.location}
                  onChange={(e) => setAdjustForm({ ...adjustForm, location: e.target.value })}
                  placeholder="e.g. Studio HQ, Site Commission, Remote"
                  className="w-full px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">
                  Verification Remarks &amp; Notes
                </label>
                <textarea
                  rows={2}
                  value={adjustForm.notes}
                  onChange={(e) => setAdjustForm({ ...adjustForm, notes: e.target.value })}
                  placeholder="e.g. On-Time via System Login Activity, Late Remark, or Overtime Confirmed"
                  className="w-full px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs text-[#053229] bg-white focus:outline-none resize-none"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-[#A78D78]/20">
                <button
                  type="button"
                  onClick={() => setIsAdjustModalOpen(false)}
                  className="px-4 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#355E58] hover:bg-[#FAF8F5] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={adjustSaving}
                  className="px-5 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50"
                >
                  {adjustSaving && <Loader2 className="w-4 h-4 animate-spin text-[#72B0AB]" />}
                  <span>Save Record</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <GoogleCalendarSyncModal
        isOpen={isSyncModalOpen}
        onClose={() => setIsSyncModalOpen(false)}
        userId={selectedStaff?.id}
        events={syncEventsPayload}
        lastSyncedAt={lastSyncedAt}
        onSyncCompleted={(summary) => {
          setIsSynced(true);
          setLastSyncedAt(summary.syncedAt);
        }}
      />
    </div>
  );
}
