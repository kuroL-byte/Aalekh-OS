'use client';

import React, { useState, useEffect, useMemo } from 'react';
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
  Filter,
  Users2,
  Sparkles,
  MapPin,
  Check,
  Plus,
  Loader2,
  X,
  AlertCircle
} from 'lucide-react';
import { studioToast } from '@/lib/toast';
import { StaffProfile } from '@/app/hr/page';
import { LeaveRequestRecord } from '@/components/LeaveDetailsModal';

export interface AttendanceRecord {
  id: string; // `${userId}_${dateStr}`
  user_id: string;
  date: string; // YYYY-MM-DD
  status: 'present' | 'site' | 'wfh' | 'half_day' | 'leave' | 'absent' | 'holiday';
  check_in?: string;
  check_out?: string;
  location?: string;
  project_id?: string;
  notes?: string;
  updated_at?: string;
}

interface MemberAttendanceCalendarProps {
  staffList: StaffProfile[];
  leaveRequests: LeaveRequestRecord[];
  currentDepartment?: string;
  currentUserName?: string;
}

export const ATTENDANCE_STATUS_CONFIG = {
  present: {
    label: 'Present in Studio',
    short: 'P',
    bg: 'bg-emerald-100 text-emerald-900 border-emerald-300',
    cellBg: 'bg-emerald-500 text-white',
    dot: 'bg-emerald-500',
    icon: CheckCircle2,
  },
  site: {
    label: 'On-Site Fieldwork',
    short: 'S',
    bg: 'bg-amber-100 text-amber-900 border-amber-300',
    cellBg: 'bg-[#B89D47] text-white',
    dot: 'bg-[#B89D47]',
    icon: HardHat,
  },
  wfh: {
    label: 'Work From Home',
    short: 'W',
    bg: 'bg-teal-100 text-teal-900 border-teal-300',
    cellBg: 'bg-[#72B0AB] text-[#053229]',
    dot: 'bg-[#72B0AB]',
    icon: Laptop,
  },
  half_day: {
    label: 'Half Day',
    short: 'HD',
    bg: 'bg-sky-100 text-sky-900 border-sky-300',
    cellBg: 'bg-sky-500 text-white',
    dot: 'bg-sky-500',
    icon: Clock,
  },
  leave: {
    label: 'Approved Leave',
    short: 'L',
    bg: 'bg-rose-100 text-rose-900 border-rose-300',
    cellBg: 'bg-rose-500 text-white',
    dot: 'bg-rose-500',
    icon: CalendarDays,
  },
  absent: {
    label: 'Unexcused Absent',
    short: 'A',
    bg: 'bg-red-100 text-red-900 border-red-300',
    cellBg: 'bg-red-500 text-white',
    dot: 'bg-red-500',
    icon: XCircle,
  },
  holiday: {
    label: 'Weekly Off / Holiday',
    short: 'OFF',
    bg: 'bg-zinc-100 text-zinc-600 border-zinc-200',
    cellBg: 'bg-zinc-200 text-zinc-600',
    dot: 'bg-zinc-400',
    icon: CalendarIcon,
  },
};

export default function MemberAttendanceCalendar({
  staffList,
  leaveRequests,
  currentDepartment = 'hr',
  currentUserName = 'HR Lead',
}: MemberAttendanceCalendarProps) {
  // Calendar month state
  const [currentDate, setCurrentDate] = useState(() => new Date());
  const [viewMode, setViewMode] = useState<'matrix' | 'daily'>('matrix');
  const [selectedDayDate, setSelectedDayDate] = useState<string>(() => {
    return new Date().toISOString().split('T')[0];
  });

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('all');

  // Attendance Records Store
  const [attendanceRecords, setAttendanceRecords] = useState<Record<string, AttendanceRecord>>({});
  const [loading, setLoading] = useState(false);
  const [savingRecord, setSavingRecord] = useState(false);

  // Quick Edit Cell Modal/Popover
  const [editCell, setEditCell] = useState<{
    staff: StaffProfile;
    date: string;
    dayNum: number;
    currentRecord?: AttendanceRecord;
  } | null>(null);

  const [cellForm, setCellForm] = useState<{
    status: AttendanceRecord['status'];
    check_in: string;
    check_out: string;
    location: string;
    notes: string;
  }>({
    status: 'present',
    check_in: '09:30 AM',
    check_out: '06:30 PM',
    location: 'Studio',
    notes: '',
  });

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth(); // 0-indexed
  const monthStr = `${year}-${String(month + 1).padStart(2, '0')}`;

  // Month navigation
  const monthName = currentDate.toLocaleString('default', { month: 'long', year: 'numeric' });

  const daysInMonth = useMemo(() => {
    return new Date(year, month + 1, 0).getDate();
  }, [year, month]);

  const daysArray = useMemo(() => {
    return Array.from({ length: daysInMonth }, (_, i) => {
      const dayNum = i + 1;
      const dateStr = `${monthStr}-${String(dayNum).padStart(2, '0')}`;
      const d = new Date(year, month, dayNum);
      const isSunday = d.getDay() === 0;
      const isSaturday = d.getDay() === 6;
      const dayName = d.toLocaleString('en-US', { weekday: 'short' });
      return {
        dayNum,
        dateStr,
        dayName,
        isSunday,
        isSaturday,
      };
    });
  }, [year, month, monthStr, daysInMonth]);

  // Load Attendance Records from API
  useEffect(() => {
    async function fetchAttendance() {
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
    }
    fetchAttendance();
  }, [monthStr]);

  // Approved Leaves Map: key = `${userId}_${dateStr}` -> reason
  const approvedLeavesMap = useMemo(() => {
    const map = new Map<string, { type: string; reason: string }>();
    leaveRequests.forEach((req) => {
      if (req.status === 'approved') {
        const start = new Date(req.start_date);
        const end = new Date(req.end_date);
        const cur = new Date(start);
        while (cur <= end) {
          const dateStr = cur.toISOString().split('T')[0];
          map.set(`${req.user_id}_${dateStr}`, {
            type: req.leave_type || 'Approved Leave',
            reason: req.reason || 'Leave Approved',
          });
          cur.setDate(cur.getDate() + 1);
        }
      }
    });
    return map;
  }, [leaveRequests]);

  // Filtered staff roster
  const activeStaff = useMemo(() => {
    return staffList.filter((s) => s.is_active && s.employment_status !== 'resigned');
  }, [staffList]);

  const filteredStaff = useMemo(() => {
    return activeStaff.filter((s) => {
      const matchesSearch =
        s.full_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.email?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (s.employee_id && s.employee_id.toLowerCase().includes(searchQuery.toLowerCase())) ||
        s.designation?.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesDept = departmentFilter === 'all' || s.department === departmentFilter;
      return matchesSearch && matchesDept;
    });
  }, [activeStaff, searchQuery, departmentFilter]);

  // Helper to determine status for an employee on a given date
  const getCellStatus = (
    staffId: string,
    dateStr: string,
    isSunday: boolean
  ): { status: AttendanceRecord['status']; isLeaveInferred: boolean; record?: AttendanceRecord; leaveInfo?: { type: string; reason: string } } => {
    const key = `${staffId}_${dateStr}`;
    const record = attendanceRecords[key];

    // Check if employee has approved leave for this date
    const leaveInfo = approvedLeavesMap.get(key);
    if (leaveInfo) {
      return {
        status: 'leave',
        isLeaveInferred: true,
        record,
        leaveInfo,
      };
    }

    if (record) {
      return {
        status: record.status,
        isLeaveInferred: false,
        record,
      };
    }

    // Default: Sunday is off
    if (isSunday) {
      return {
        status: 'holiday',
        isLeaveInferred: false,
      };
    }

    // If date is in future, return undefined/holiday or empty
    const todayStr = new Date().toISOString().split('T')[0];
    if (dateStr > todayStr) {
      return {
        status: 'holiday',
        isLeaveInferred: false,
      };
    }

    // Default to present on past weekdays if active
    return {
      status: 'present',
      isLeaveInferred: false,
    };
  };

  // Compute Monthly Attendance Stats for a staff member
  const getStaffMonthlyStats = (staffId: string) => {
    let presentCount = 0;
    let siteCount = 0;
    let wfhCount = 0;
    let leaveCount = 0;
    let halfDayCount = 0;
    let absentCount = 0;
    let workingDays = 0;

    const todayStr = new Date().toISOString().split('T')[0];

    daysArray.forEach((day) => {
      if (day.dateStr > todayStr) return; // don't count future days
      if (day.isSunday) return; // exclude Sundays from working days
      workingDays++;

      const { status } = getCellStatus(staffId, day.dateStr, day.isSunday);
      if (status === 'present') presentCount++;
      else if (status === 'site') siteCount++;
      else if (status === 'wfh') wfhCount++;
      else if (status === 'half_day') {
        halfDayCount++;
        presentCount += 0.5;
      } else if (status === 'leave') leaveCount++;
      else if (status === 'absent') absentCount++;
    });

    const totalAttended = presentCount + siteCount + wfhCount;
    const rate = workingDays > 0 ? Math.min(100, Math.round((totalAttended / workingDays) * 100)) : 100;

    return {
      presentCount,
      siteCount,
      wfhCount,
      leaveCount,
      halfDayCount,
      absentCount,
      workingDays,
      rate,
    };
  };

  // Daily Summary Stats for Selected Day
  const dailyStats = useMemo(() => {
    let present = 0;
    let site = 0;
    let wfh = 0;
    let leave = 0;
    let halfDay = 0;
    let absent = 0;

    const d = new Date(selectedDayDate);
    const isSunday = d.getDay() === 0;

    activeStaff.forEach((s) => {
      const { status } = getCellStatus(s.id, selectedDayDate, isSunday);
      if (status === 'present') present++;
      else if (status === 'site') site++;
      else if (status === 'wfh') wfh++;
      else if (status === 'leave') leave++;
      else if (status === 'half_day') halfDay++;
      else if (status === 'absent') absent++;
    });

    const totalReported = present + site + wfh + halfDay;
    const rate = activeStaff.length > 0 ? Math.round((totalReported / activeStaff.length) * 100) : 0;

    return {
      present,
      site,
      wfh,
      leave,
      halfDay,
      absent,
      rate,
      total: activeStaff.length,
    };
  }, [activeStaff, selectedDayDate, attendanceRecords, approvedLeavesMap]);

  // Open Edit Cell Modal
  const handleOpenEditCell = (staff: StaffProfile, day: { dayNum: number; dateStr: string; isSunday: boolean }) => {
    const { status, record } = getCellStatus(staff.id, day.dateStr, day.isSunday);
    setEditCell({
      staff,
      date: day.dateStr,
      dayNum: day.dayNum,
      currentRecord: record,
    });
    setCellForm({
      status: status || 'present',
      check_in: record?.check_in || '09:30 AM',
      check_out: record?.check_out || '06:30 PM',
      location: record?.location || (status === 'site' ? 'Project Site' : status === 'wfh' ? 'Remote Home' : 'Main Studio'),
      notes: record?.notes || '',
    });
  };

  // Save Attendance Single Record
  const handleSaveCellRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editCell) return;

    setSavingRecord(true);
    try {
      const payload = {
        user_id: editCell.staff.id,
        date: editCell.date,
        status: cellForm.status,
        check_in: cellForm.check_in,
        check_out: cellForm.check_out,
        location: cellForm.location,
        notes: cellForm.notes.trim(),
        updated_by: currentUserName,
      };

      const res = await fetch('/api/hr/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to save attendance');
      }

      const key = `${editCell.staff.id}_${editCell.date}`;
      setAttendanceRecords((prev) => ({
        ...prev,
        [key]: data.record,
      }));

      studioToast.success(
        'Attendance Updated',
        `${editCell.staff.full_name}: marked as ${ATTENDANCE_STATUS_CONFIG[cellForm.status].label} for ${editCell.date}`
      );
      setEditCell(null);
    } catch (err: unknown) {
      studioToast.error('Save Failed', err instanceof Error ? err.message : 'Network error');
    } finally {
      setSavingRecord(false);
    }
  };

  // Bulk Mark All Present Today
  const handleBulkMarkPresentToday = async () => {
    const todayStr = new Date().toISOString().split('T')[0];
    const recordsToUpdate: Partial<AttendanceRecord>[] = activeStaff.map((s) => ({
      user_id: s.id,
      date: todayStr,
      status: 'present' as const,
      check_in: '09:30 AM',
      check_out: '06:30 PM',
      location: s.work_location === 'site' ? 'Project Site' : 'Studio',
    }));

    setLoading(true);
    try {
      const res = await fetch('/api/hr/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ records: recordsToUpdate }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error('Bulk update failed');

      // Update local state
      const updatedMap = { ...attendanceRecords };
      recordsToUpdate.forEach((rec) => {
        const key = `${rec.user_id}_${rec.date}`;
        updatedMap[key] = {
          id: key,
          user_id: rec.user_id!,
          date: rec.date!,
          status: rec.status!,
          check_in: rec.check_in,
          check_out: rec.check_out,
          location: rec.location,
        };
      });
      setAttendanceRecords(updatedMap);
      studioToast.success('Roster Synchronized', `Marked ${recordsToUpdate.length} personnel present for today.`);
    } catch (err: unknown) {
      studioToast.error('Sync Failed', err instanceof Error ? err.message : 'Error');
    } finally {
      setLoading(false);
    }
  };

  // Export Attendance CSV
  const handleExportCSV = () => {
    const headers = ['Employee ID', 'Full Name', 'Department', 'Designation', 'Present Days', 'Site Days', 'WFH Days', 'Leave Days', 'Attendance %'];
    const rows = filteredStaff.map((s) => {
      const stats = getStaffMonthlyStats(s.id);
      return [
        `"${s.employee_id || ''}"`,
        `"${s.full_name || ''}"`,
        `"${s.department || ''}"`,
        `"${s.designation || ''}"`,
        stats.presentCount,
        stats.siteCount,
        stats.wfhCount,
        stats.leaveCount,
        `${stats.rate}%`,
      ].join(',');
    });

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Archemist_Attendance_${monthStr}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    studioToast.success('Report Exported', `Downloaded attendance summary for ${monthName}`);
  };

  return (
    <div className="space-y-5">
      {/* Top Controls Bar */}
      <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-4 md:p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        {/* Month Navigation & Today Jump */}
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl p-1 shadow-2xs">
            <button
              onClick={() => setCurrentDate(new Date(year, month - 1, 1))}
              className="p-1.5 hover:bg-white text-[#053229] rounded-lg transition-colors cursor-pointer"
              title="Previous Month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="font-bold text-xs md:text-sm text-[#053229] px-3 font-mono min-w-[140px] text-center">
              {monthName}
            </span>
            <button
              onClick={() => setCurrentDate(new Date(year, month + 1, 1))}
              className="p-1.5 hover:bg-white text-[#053229] rounded-lg transition-colors cursor-pointer"
              title="Next Month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            onClick={() => {
              setCurrentDate(new Date());
              setSelectedDayDate(new Date().toISOString().split('T')[0]);
            }}
            className="px-3 py-2 bg-white hover:bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#355E58] transition-colors cursor-pointer"
          >
            Today
          </button>

          {/* View Toggle */}
          <div className="flex items-center bg-[#FAF8F5] p-1 rounded-xl border border-[#A78D78]/25">
            <button
              onClick={() => setViewMode('matrix')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                viewMode === 'matrix'
                  ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
                  : 'text-[#355E58] hover:text-[#053229]'
              }`}
            >
              Monthly Matrix
            </button>
            <button
              onClick={() => setViewMode('daily')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                viewMode === 'daily'
                  ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
                  : 'text-[#355E58] hover:text-[#053229]'
              }`}
            >
              Daily Roster
            </button>
          </div>
        </div>

        {/* Action Buttons: Bulk Check-In & CSV */}
        <div className="flex items-center gap-2.5 self-start lg:self-auto flex-wrap">
          <button
            onClick={handleBulkMarkPresentToday}
            disabled={loading}
            className="px-3.5 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-xs cursor-pointer disabled:opacity-50"
            title="Mark all staff active in studio today"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin text-[#72B0AB]" /> : <Check className="w-3.5 h-3.5 text-[#72B0AB]" />}
            <span>Mark Studio Present Today</span>
          </button>

          <button
            onClick={handleExportCSV}
            className="px-3.5 py-2 bg-white hover:bg-[#FAF8F5] text-[#053229] border border-[#A78D78]/30 rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-xs cursor-pointer"
            title="Download CSV report"
          >
            <Download className="w-3.5 h-3.5 text-[#355E58]" />
            <span>Export Roster CSV</span>
          </button>
        </div>
      </div>

      {/* Daily Metrics Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white border border-[#A78D78]/25 rounded-xl p-3 shadow-2xs">
          <div className="text-[10px] font-mono uppercase font-bold text-[#355E58] flex items-center justify-between">
            <span>Overall Turnout</span>
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          </div>
          <div className="text-xl font-black text-[#053229] mt-0.5">{dailyStats.rate}%</div>
          <div className="text-[10px] text-[#A78D78] font-mono mt-0.5">{dailyStats.present + dailyStats.site + dailyStats.wfh} of {dailyStats.total} staff</div>
        </div>

        <div className="bg-white border border-emerald-200/60 rounded-xl p-3 shadow-2xs">
          <div className="text-[10px] font-mono uppercase font-bold text-emerald-800 flex items-center justify-between">
            <span>In Studio</span>
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
          </div>
          <div className="text-xl font-black text-emerald-800 mt-0.5">{dailyStats.present}</div>
          <div className="text-[10px] text-[#355E58] font-mono mt-0.5">Headquarters desk</div>
        </div>

        <div className="bg-white border border-amber-200/60 rounded-xl p-3 shadow-2xs">
          <div className="text-[10px] font-mono uppercase font-bold text-amber-800 flex items-center justify-between">
            <span>Site Fieldwork</span>
            <HardHat className="w-3.5 h-3.5 text-[#B89D47]" />
          </div>
          <div className="text-xl font-black text-[#B89D47] mt-0.5">{dailyStats.site}</div>
          <div className="text-[10px] text-[#355E58] font-mono mt-0.5">Civil & Project sites</div>
        </div>

        <div className="bg-white border border-teal-200/60 rounded-xl p-3 shadow-2xs">
          <div className="text-[10px] font-mono uppercase font-bold text-[#355E58] flex items-center justify-between">
            <span>Work From Home</span>
            <Laptop className="w-3.5 h-3.5 text-[#72B0AB]" />
          </div>
          <div className="text-xl font-black text-[#355E58] mt-0.5">{dailyStats.wfh}</div>
          <div className="text-[10px] text-[#A78D78] font-mono mt-0.5">Remote workstations</div>
        </div>

        <div className="bg-white border border-rose-200/60 rounded-xl p-3 shadow-2xs">
          <div className="text-[10px] font-mono uppercase font-bold text-rose-800 flex items-center justify-between">
            <span>Approved Leave</span>
            <CalendarDays className="w-3.5 h-3.5 text-rose-600" />
          </div>
          <div className="text-xl font-black text-rose-800 mt-0.5">{dailyStats.leave}</div>
          <div className="text-[10px] text-[#A78D78] font-mono mt-0.5">Authorized off</div>
        </div>

        <div className="bg-white border border-red-200/60 rounded-xl p-3 shadow-2xs">
          <div className="text-[10px] font-mono uppercase font-bold text-red-700 flex items-center justify-between">
            <span>Absent / Unlogged</span>
            <XCircle className="w-3.5 h-3.5 text-red-500" />
          </div>
          <div className="text-xl font-black text-red-700 mt-0.5">{dailyStats.absent}</div>
          <div className="text-[10px] text-[#A78D78] font-mono mt-0.5">Pending sign-in</div>
        </div>
      </div>

      {/* Search & Filter Strip */}
      <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-4 shadow-xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="relative flex-1 md:max-w-md">
          <Search className="w-4 h-4 text-[#355E58] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search staff by name, employee code, designation..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-8 py-2 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl text-xs text-[#053229] focus:outline-none focus:border-[#053229]"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-[#A78D78] hover:text-[#053229]"
            >
              &times;
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap text-xs">
          <span className="font-mono text-[10px] font-bold text-[#355E58] uppercase">Department:</span>
          {['all', 'architecture', 'site_engineering', 'procurement', 'hr', 'design'].map((dept) => (
            <button
              key={dept}
              onClick={() => setDepartmentFilter(dept)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                departmentFilter === dept
                  ? 'bg-[#053229] text-[#E1D4C2]'
                  : 'bg-[#FAF8F5] text-[#355E58] hover:bg-white border border-[#A78D78]/20'
              }`}
            >
              {dept === 'all'
                ? 'All'
                : dept === 'site_engineering'
                ? 'Civil & Site'
                : dept.charAt(0).toUpperCase() + dept.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {/* VIEW 1: MONTHLY MATRIX VIEW */}
      {viewMode === 'matrix' && (
        <div className="bg-white border border-[#A78D78]/25 rounded-2xl shadow-xs overflow-hidden">
          <div className="p-4 border-b border-[#A78D78]/20 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-[#FAF8F5]/60">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-[#053229] flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-[#72B0AB]" />
                <span>Monthly Staff Matrix &bull; {monthName}</span>
              </span>
              <span className="text-[10px] text-[#355E58] font-mono">
                ({filteredStaff.length} members &bull; Click any day to edit status)
              </span>
            </div>

            {/* Legend */}
            <div className="flex items-center gap-2 text-[10px] font-mono flex-wrap">
              <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" /> Present (P)</span>
              <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-[#B89D47] inline-block" /> Site (S)</span>
              <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-[#72B0AB] inline-block" /> WFH (W)</span>
              <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-rose-500 inline-block" /> Leave (L)</span>
              <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-sky-500 inline-block" /> Half (HD)</span>
              <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-red-500 inline-block" /> Absent (A)</span>
              <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-zinc-300 inline-block" /> Off (Sun)</span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[#FAF8F5] border-b border-[#A78D78]/20 font-mono text-[10px] text-[#355E58]">
                  <th className="py-2.5 px-3 sticky left-0 z-20 bg-[#FAF8F5] min-w-[200px] border-r border-[#A78D78]/20">
                    Personnel Name
                  </th>
                  {daysArray.map((day) => (
                    <th
                      key={day.dayNum}
                      className={`py-2 px-1 text-center min-w-[32px] border-r border-[#A78D78]/10 ${
                        day.isSunday ? 'bg-zinc-100 text-zinc-400 font-bold' : ''
                      }`}
                    >
                      <div>{day.dayNum}</div>
                      <div className="text-[8px] opacity-70">{day.dayName.slice(0, 1)}</div>
                    </th>
                  ))}
                  <th className="py-2.5 px-3 text-center min-w-[70px] bg-[#FAF8F5] border-l border-[#A78D78]/20">
                    Turnout %
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#A78D78]/15">
                {filteredStaff.length === 0 ? (
                  <tr>
                    <td colSpan={daysInMonth + 2} className="py-12 text-center text-xs text-[#355E58]">
                      No staff members match the selected filter.
                    </td>
                  </tr>
                ) : (
                  filteredStaff.map((staff) => {
                    const stats = getStaffMonthlyStats(staff.id);
                    return (
                      <tr key={staff.id} className="hover:bg-[#FAF8F5]/80 transition-colors">
                        {/* Sticky Personnel Column */}
                        <td className="py-2.5 px-3 sticky left-0 z-10 bg-white hover:bg-[#FAF8F5] border-r border-[#A78D78]/20">
                          <div className="font-bold text-xs text-[#053229] truncate max-w-[180px]">
                            {staff.full_name}
                          </div>
                          <div className="flex items-center gap-1.5 text-[10px] font-mono text-[#355E58] mt-0.5">
                            <span className="text-[#A78D78]">{staff.employee_id || 'ARC'}</span>
                            <span>&bull;</span>
                            <span className="capitalize">{staff.department.replace('_', ' ')}</span>
                          </div>
                        </td>

                        {/* Days of Month Cells */}
                        {daysArray.map((day) => {
                          const { status, isLeaveInferred, leaveInfo } = getCellStatus(
                            staff.id,
                            day.dateStr,
                            day.isSunday
                          );
                          const cfg = ATTENDANCE_STATUS_CONFIG[status] || ATTENDANCE_STATUS_CONFIG.present;

                          return (
                            <td
                              key={day.dayNum}
                              onClick={() => handleOpenEditCell(staff, day)}
                              className={`p-1 text-center border-r border-[#A78D78]/10 cursor-pointer hover:ring-2 hover:ring-[#053229] hover:z-20 transition-all ${
                                day.isSunday ? 'bg-zinc-50/80' : ''
                              }`}
                              title={`${staff.full_name} - ${day.dateStr}: ${cfg.label}${
                                leaveInfo ? ` (${leaveInfo.type}: ${leaveInfo.reason})` : ''
                              }`}
                            >
                              <div
                                className={`w-6 h-6 mx-auto rounded-md text-[9px] font-bold font-mono flex items-center justify-center transition-transform hover:scale-110 shadow-2xs ${
                                  day.isSunday
                                    ? 'bg-zinc-200 text-zinc-500'
                                    : cfg.cellBg
                                }`}
                              >
                                {day.isSunday ? '—' : cfg.short}
                              </div>
                            </td>
                          );
                        })}

                        {/* Turnout % */}
                        <td className="py-2.5 px-3 text-center font-mono font-bold text-xs border-l border-[#A78D78]/20">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] ${
                              stats.rate >= 90
                                ? 'bg-emerald-100 text-emerald-800'
                                : stats.rate >= 75
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {stats.rate}%
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* VIEW 2: DAILY ROSTER VIEW */}
      {viewMode === 'daily' && (
        <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-5 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#A78D78]/20 pb-3">
            <div className="flex items-center gap-3">
              <label className="text-xs font-bold text-[#053229] font-mono uppercase">Select Date:</label>
              <input
                type="date"
                value={selectedDayDate}
                onChange={(e) => setSelectedDayDate(e.target.value)}
                className="px-3 py-1.5 border border-[#A78D78]/30 rounded-xl text-xs font-mono font-bold text-[#053229] bg-[#FAF8F5] focus:outline-none"
              />
              <span className="text-xs text-[#355E58]">
                {new Date(selectedDayDate).toLocaleDateString('en-US', {
                  weekday: 'long',
                  year: 'numeric',
                  month: 'short',
                  day: 'numeric',
                })}
              </span>
            </div>

            <span className="text-xs font-mono text-[#A78D78]">
              {dailyStats.present + dailyStats.site + dailyStats.wfh} / {activeStaff.length} On Duty
            </span>
          </div>

          {/* Daily Staff List */}
          <div className="divide-y divide-[#A78D78]/15">
            {filteredStaff.map((staff) => {
              const d = new Date(selectedDayDate);
              const isSunday = d.getDay() === 0;
              const { status, record, leaveInfo } = getCellStatus(staff.id, selectedDayDate, isSunday);

              return (
                <div
                  key={staff.id}
                  className="py-3 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-[#FAF8F5] p-2 rounded-xl transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-[#053229] text-[#E1D4C2] flex items-center justify-center font-bold text-xs uppercase shadow-xs">
                      {staff.full_name?.charAt(0) || 'S'}
                    </div>
                    <div>
                      <div className="font-bold text-xs text-[#053229] flex items-center gap-2">
                        <span>{staff.full_name}</span>
                        <span className="text-[10px] font-mono text-[#A78D78]">({staff.employee_id || 'STAFF'})</span>
                      </div>
                      <div className="text-[10px] text-[#355E58] font-mono">
                        {staff.designation || 'Staff'} &bull; {staff.department.replace('_', ' ').toUpperCase()}
                        {leaveInfo && (
                          <span className="text-rose-600 font-bold ml-1.5">
                            &bull; On Leave: {leaveInfo.type} ({leaveInfo.reason})
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Status Pills Selector */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {(['present', 'site', 'wfh', 'half_day', 'leave', 'absent'] as const).map((st) => {
                      const cfg = ATTENDANCE_STATUS_CONFIG[st];
                      const isSelected = status === st;
                      return (
                        <button
                          key={st}
                          onClick={() => {
                            setEditCell({
                              staff,
                              date: selectedDayDate,
                              dayNum: new Date(selectedDayDate).getDate(),
                              currentRecord: record,
                            });
                            setCellForm({
                              status: st,
                              check_in: record?.check_in || '09:30 AM',
                              check_out: record?.check_out || '06:30 PM',
                              location: record?.location || (st === 'site' ? 'Project Site' : st === 'wfh' ? 'Remote Home' : 'Main Studio'),
                              notes: record?.notes || '',
                            });
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold transition-all cursor-pointer border ${
                            isSelected
                              ? `${cfg.cellBg} shadow-2xs`
                              : 'bg-white text-zinc-600 border-[#A78D78]/25 hover:border-[#053229]/40'
                          }`}
                        >
                          {cfg.short} &bull; {cfg.label.split(' ')[0]}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* QUICK MARK / EDIT ATTENDANCE MODAL */}
      {editCell && (
        <div className="fixed inset-0 z-50 bg-[#053229]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#A78D78]/30 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-4 bg-[#053229] text-[#E1D4C2] flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm text-[#E1D4C2]">Log Member Attendance</h3>
                <p className="text-[11px] text-[#A78D78] font-mono">
                  {editCell.staff.full_name} &bull; {editCell.date}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditCell(null)}
                className="p-1 rounded-lg hover:bg-white/10 text-[#E1D4C2] transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCellRecord} className="p-5 space-y-4">
              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1.5">
                  Attendance Status
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(['present', 'site', 'wfh', 'half_day', 'leave', 'absent'] as const).map((st) => {
                    const cfg = ATTENDANCE_STATUS_CONFIG[st];
                    const isSelected = cellForm.status === st;
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setCellForm({ ...cellForm, status: st })}
                        className={`p-2 rounded-xl text-left border text-xs font-bold transition-all cursor-pointer ${
                          isSelected
                            ? `${cfg.cellBg} border-transparent shadow-xs`
                            : 'bg-white border-[#A78D78]/30 text-[#053229] hover:bg-[#FAF8F5]'
                        }`}
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-current" />
                          <span>{cfg.label}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">
                    Check-In Time
                  </label>
                  <input
                    type="text"
                    value={cellForm.check_in}
                    onChange={(e) => setCellForm({ ...cellForm, check_in: e.target.value })}
                    placeholder="09:30 AM"
                    className="w-full px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-mono font-bold text-[#053229] bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">
                    Check-Out Time
                  </label>
                  <input
                    type="text"
                    value={cellForm.check_out}
                    onChange={(e) => setCellForm({ ...cellForm, check_out: e.target.value })}
                    placeholder="06:30 PM"
                    className="w-full px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-mono font-bold text-[#053229] bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">
                  Work Location / Commission Tag
                </label>
                <input
                  type="text"
                  value={cellForm.location}
                  onChange={(e) => setCellForm({ ...cellForm, location: e.target.value })}
                  placeholder="e.g. Main Studio Pune, Karanpal Site, Remote"
                  className="w-full px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">
                  Daily Work Log &amp; Remarks
                </label>
                <textarea
                  rows={2}
                  value={cellForm.notes}
                  onChange={(e) => setCellForm({ ...cellForm, notes: e.target.value })}
                  placeholder="e.g. Client presentation, on-site structural coordination, or illness..."
                  className="w-full px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs text-[#053229] bg-white focus:outline-none resize-none"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-[#A78D78]/20">
                <button
                  type="button"
                  onClick={() => setEditCell(null)}
                  className="px-4 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#355E58] hover:bg-[#FAF8F5] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingRecord}
                  className="px-5 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50"
                >
                  {savingRecord && <Loader2 className="w-4 h-4 animate-spin text-[#72B0AB]" />}
                  <span>Save Record</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
