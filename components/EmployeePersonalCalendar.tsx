'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { createClient } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Shield,
  FileText,
  User,
  Info,
  CalendarDays,
  ListTodo,
  ExternalLink,
  Sparkles,
  MapPin,
  Check,
  XCircle,
  Briefcase
} from 'lucide-react';
import { extractDelegationInfo, getCleanReason, DelegationInfo } from '@/lib/delegationUtils';
import { DailyTask } from '@/app/api/tasks/daily/route';

export interface DelegatedCoverageItem {
  leaveId: string;
  absentColleagueName: string;
  absentColleagueEmail?: string;
  absentColleagueDepartment?: string;
  absentColleagueDesignation?: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  daysCount: number;
  reason: string;
  delegationNotes: string;
  status: string;
}

export interface DayAttendanceStatus {
  dateStr: string;
  dayNumber: number;
  isToday: boolean;
  isPast: boolean;
  isFuture: boolean;
  isSunday: boolean;
  checkIn: string;
  checkOut: string;
  statusTag: 'PRESENT' | 'PRESENT_WARN' | 'SITE' | 'LEAVE' | 'OFF' | 'ABSENT' | 'AWAITING' | 'FUTURE';
  statusLabel: string;
  statusColor: string;
  badgeBg: string;
  tasksCount: number;
  tasksMissingWarning: boolean;
  delegatedCoverage?: DelegatedCoverageItem | null;
  notes?: string;
}

interface EmployeePersonalCalendarProps {
  initialDate?: Date;
  onOpenDailyTasks?: () => void;
  onOpenLeaveModal?: () => void;
}

export default function EmployeePersonalCalendar({
  initialDate = new Date(),
  onOpenDailyTasks,
  onOpenLeaveModal,
}: EmployeePersonalCalendarProps) {
  const { user } = useAuth();
  const supabase = createClient();

  const [currentDate, setCurrentDate] = useState<Date>(initialDate);
  const [selectedDayStatus, setSelectedDayStatus] = useState<DayAttendanceStatus | null>(null);

  // Data states
  const [loginHistory, setLoginHistory] = useState<{ event_type: string; created_at: string }[]>([]);
  const [approvedLeaves, setApprovedLeaves] = useState<any[]>([]);
  const [delegatedCoverages, setDelegatedCoverages] = useState<DelegatedCoverageItem[]>([]);
  const [monthlyTasks, setMonthlyTasks] = useState<DailyTask[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth(); // 0-indexed
  const monthName = currentDate.toLocaleString('default', { month: 'long', year: 'numeric' });
  const todayStr = useMemo(() => new Intl.DateTimeFormat('en-CA').format(new Date()), []);

  const startOfMonthStr = `${year}-${String(month + 1).padStart(2, '0')}-01`;
  const lastDay = new Date(year, month + 1, 0).getDate();
  const endOfMonthStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;

  // Month navigation
  const handlePrevMonth = () => {
    setCurrentDate((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1));
  };

  const handleNextMonth = () => {
    setCurrentDate((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1));
  };

  const handleCurrentMonth = () => {
    setCurrentDate(new Date());
  };

  // Fetch all calendar dependencies for the active user
  const fetchCalendarData = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    try {
      // 1. Fetch user login/logout events for this month
      const { data: authEvents } = await supabase
        .from('user_login_history')
        .select('event_type, created_at')
        .eq('user_id', user.id)
        .gte('created_at', `${startOfMonthStr}T00:00:00Z`)
        .lte('created_at', `${endOfMonthStr}T23:59:59Z`)
        .order('created_at', { ascending: true });

      setLoginHistory(authEvents || []);

      // 2. Fetch user's approved personal leaves
      const { data: myLeaves } = await supabase
        .from('leave_requests')
        .select('*')
        .eq('user_id', user.id)
        .in('status', ['approved', 'hr_verified', 'pending'])
        .lte('start_date', endOfMonthStr)
        .gte('end_date', startOfMonthStr);

      setApprovedLeaves(myLeaves || []);

      // 3. Fetch delegated duties accepted by this employee
      const { data: allLeaves } = await supabase
        .from('leave_requests')
        .select('id, user_id, leave_type, start_date, end_date, days_count, reason, status, created_at, user:user_profiles!leave_requests_user_id_fkey(full_name, department, designation, email)')
        .lte('start_date', endOfMonthStr)
        .gte('end_date', startOfMonthStr);

      const coverages: DelegatedCoverageItem[] = [];
      (allLeaves || []).forEach((item: any) => {
        const info = extractDelegationInfo(item);
        if (info.delegated_to_id === user.id && (info.delegation_status === 'accepted' || item.status === 'approved')) {
          coverages.push({
            leaveId: item.id,
            absentColleagueName: item.user?.full_name || 'Studio Colleague',
            absentColleagueEmail: item.user?.email,
            absentColleagueDepartment: item.user?.department,
            absentColleagueDesignation: item.user?.designation,
            leaveType: item.leave_type,
            startDate: item.start_date,
            endDate: item.end_date,
            daysCount: item.days_count,
            reason: getCleanReason(item.reason),
            delegationNotes: info.delegation_notes || 'Handover responsibilities delegated to you.',
            status: item.status,
          });
        }
      });

      setDelegatedCoverages(coverages);

      // 4. Fetch daily tasks for this user in this month
      const { data: tasks } = await supabase
        .from('daily_tasks')
        .select('*')
        .eq('user_id', user.id)
        .gte('task_date', startOfMonthStr)
        .lte('task_date', endOfMonthStr);

      setMonthlyTasks(tasks || []);
    } catch (err) {
      console.warn('Failed to load employee personal calendar data:', err);
    } finally {
      setLoading(false);
    }
  }, [user?.id, startOfMonthStr, endOfMonthStr, supabase]);

  useEffect(() => {
    fetchCalendarData();
  }, [fetchCalendarData]);

  // Map of daily tasks count: key = dateStr (YYYY-MM-DD)
  const tasksByDateMap = useMemo(() => {
    const map = new Map<string, number>();
    monthlyTasks.forEach((t) => {
      const d = t.task_date;
      if (d) {
        map.set(d, (map.get(d) || 0) + 1);
      }
    });
    return map;
  }, [monthlyTasks]);

  // Map of check-in and check-out by date: key = dateStr
  const loginByDateMap = useMemo(() => {
    const map = new Map<string, { in: string | null; out: string | null }>();
    loginHistory.forEach((evt) => {
      const d = new Date(evt.created_at);
      const dateKey = new Intl.DateTimeFormat('en-CA').format(d);
      const timeStr = d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });

      const existing = map.get(dateKey) || { in: null, out: null };
      if (evt.event_type === 'LOGIN') {
        if (!existing.in) existing.in = timeStr;
      } else if (evt.event_type === 'LOGOUT') {
        existing.out = timeStr;
      }
      map.set(dateKey, existing);
    });
    return map;
  }, [loginHistory]);

  // Compute status for a specific day
  const resolveDay = useCallback(
    (dayNum: number): DayAttendanceStatus => {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
      const dayDate = new Date(year, month, dayNum);
      const isSunday = dayDate.getDay() === 0;
      const isToday = dateStr === todayStr;
      const isPast = dateStr < todayStr;
      const isFuture = dateStr > todayStr;

      // Check delegated duties covering an absent colleague
      const covering = delegatedCoverages.find(
        (c) => dateStr >= c.startDate && dateStr <= c.endDate
      );

      // Check personal leave
      const myLeave = approvedLeaves.find(
        (l) => dateStr >= l.start_date && dateStr <= l.end_date
      );

      const loginRecord = loginByDateMap.get(dateStr);
      const tasksCount = tasksByDateMap.get(dateStr) || 0;

      // Case 1: Sunday (Weekly Off)
      if (isSunday) {
        return {
          dateStr,
          dayNumber: dayNum,
          isToday,
          isPast,
          isFuture,
          isSunday: true,
          checkIn: '—',
          checkOut: '—',
          statusTag: 'OFF',
          statusLabel: 'Weekly Off',
          statusColor: 'bg-zinc-100 text-zinc-500 border-zinc-200',
          badgeBg: 'bg-zinc-300 text-zinc-700',
          tasksCount,
          tasksMissingWarning: false,
          delegatedCoverage: covering || null,
          notes: 'Sunday studio weekly off',
        };
      }

      // Case 2: On Personal Leave
      if (myLeave) {
        const isHalf = myLeave.leave_type.toLowerCase().includes('half');
        return {
          dateStr,
          dayNumber: dayNum,
          isToday,
          isPast,
          isFuture,
          isSunday: false,
          checkIn: isHalf ? '09:30 AM' : '—',
          checkOut: isHalf ? '01:30 PM' : '—',
          statusTag: 'LEAVE',
          statusLabel: myLeave.leave_type,
          statusColor: 'bg-amber-100 text-amber-900 border-amber-300',
          badgeBg: 'bg-amber-500 text-white',
          tasksCount,
          tasksMissingWarning: false,
          delegatedCoverage: covering || null,
          notes: `${myLeave.leave_type} (${myLeave.status})`,
        };
      }

      // Case 3: Today
      if (isToday) {
        if (!loginRecord?.in) {
          return {
            dateStr,
            dayNumber: dayNum,
            isToday: true,
            isPast: false,
            isFuture: false,
            isSunday: false,
            checkIn: '—',
            checkOut: '—',
            statusTag: 'AWAITING',
            statusLabel: 'Awaiting Login',
            statusColor: 'bg-zinc-50 text-zinc-600 border-zinc-200',
            badgeBg: 'bg-zinc-200 text-zinc-700',
            tasksCount,
            tasksMissingWarning: tasksCount === 0,
            delegatedCoverage: covering || null,
            notes: 'Awaiting first sign-in today. Remember to log your daily tasks.',
          };
        }

        const todayTasksMissing = tasksCount === 0;
        return {
          dateStr,
          dayNumber: dayNum,
          isToday: true,
          isPast: false,
          isFuture: false,
          isSunday: false,
          checkIn: loginRecord.in,
          checkOut: loginRecord.out || 'In Progress',
          statusTag: todayTasksMissing ? 'PRESENT_WARN' : 'PRESENT',
          statusLabel: todayTasksMissing ? 'Present (Tasks Pending)' : 'Logged In Today',
          statusColor: todayTasksMissing
            ? 'bg-amber-50 text-amber-900 border-amber-300'
            : 'bg-emerald-50 text-emerald-900 border-emerald-300',
          badgeBg: todayTasksMissing ? 'bg-amber-500 text-white' : 'bg-emerald-600 text-white',
          tasksCount,
          tasksMissingWarning: todayTasksMissing,
          delegatedCoverage: covering || null,
          notes: todayTasksMissing
            ? 'Attendance recorded (Logged In). Reminder: Please log your daily tasks before sign-out.'
            : 'Logged in and tasks active.',
        };
      }

      // Case 4: Future Workday
      if (isFuture) {
        return {
          dateStr,
          dayNumber: dayNum,
          isToday: false,
          isPast: false,
          isFuture: true,
          isSunday: false,
          checkIn: '—',
          checkOut: '—',
          statusTag: 'FUTURE',
          statusLabel: 'Scheduled Workday',
          statusColor: 'bg-white text-zinc-400 border-zinc-200',
          badgeBg: 'bg-zinc-100 text-zinc-500',
          tasksCount: 0,
          tasksMissingWarning: false,
          delegatedCoverage: covering || null,
          notes: 'Upcoming studio workday',
        };
      }

      // Case 5: Past Workday (Login determines attendance; missing daily tasks triggers an advisory warning)
      const tasksMissing = tasksCount === 0;

      if (!loginRecord?.in) {
        return {
          dateStr,
          dayNumber: dayNum,
          isToday: false,
          isPast: true,
          isFuture: false,
          isSunday: false,
          checkIn: '—',
          checkOut: '—',
          statusTag: 'ABSENT',
          statusLabel: 'Unexcused Absence',
          statusColor: 'bg-rose-50 text-rose-900 border-rose-300',
          badgeBg: 'bg-rose-600 text-white',
          tasksCount,
          tasksMissingWarning: false,
          delegatedCoverage: covering || null,
          notes: 'Unexcused absence: No login recorded for this workday.',
        };
      }

      if (tasksMissing) {
        return {
          dateStr,
          dayNumber: dayNum,
          isToday: false,
          isPast: true,
          isFuture: false,
          isSunday: false,
          checkIn: loginRecord.in,
          checkOut: loginRecord.out || '06:30 PM',
          statusTag: 'PRESENT_WARN',
          statusLabel: 'Present (Tasks Pending)',
          statusColor: 'bg-amber-50 text-amber-900 border-amber-300',
          badgeBg: 'bg-amber-500 text-white',
          tasksCount,
          tasksMissingWarning: true,
          delegatedCoverage: covering || null,
          notes: 'Attendance recorded (Present). Advisory Warning: Daily tasks have not been logged for this workday.',
        };
      }

      return {
        dateStr,
        dayNumber: dayNum,
        isToday: false,
        isPast: true,
        isFuture: false,
        isSunday: false,
        checkIn: loginRecord.in,
        checkOut: loginRecord.out || '06:30 PM',
        statusTag: 'PRESENT',
        statusLabel: 'Present',
        statusColor: 'bg-emerald-50 text-emerald-900 border-emerald-200',
        badgeBg: 'bg-emerald-600 text-white',
        tasksCount,
        tasksMissingWarning: false,
        delegatedCoverage: covering || null,
        notes: `Present. ${tasksCount} daily tasks logged.`,
      };
    },
    [year, month, todayStr, delegatedCoverages, approvedLeaves, loginByDateMap, tasksByDateMap]
  );

  // Month summary metrics
  const monthMetrics = useMemo(() => {
    let presentCount = 0;
    let missingTasksWarnings = 0;
    let coverageDaysCount = 0;
    let totalWorkdaysPassed = 0;

    for (let day = 1; day <= lastDay; day++) {
      const status = resolveDay(day);
      if (status.isPast || status.isToday) {
        if (!status.isSunday && status.statusTag !== 'LEAVE') {
          totalWorkdaysPassed++;
        }
        if (status.statusTag === 'PRESENT' || status.statusTag === 'PRESENT_WARN') {
          presentCount++;
        }
        if (status.tasksMissingWarning && status.checkIn !== '—' && (status.isPast || status.isToday)) {
          missingTasksWarnings++;
        }
      }
      if (status.delegatedCoverage) {
        coverageDaysCount++;
      }
    }

    return {
      presentCount,
      missingTasksWarnings,
      coverageDaysCount,
      totalWorkdaysPassed,
    };
  }, [lastDay, resolveDay]);

  // Calendar Grid Building
  const firstDayOfWeek = new Date(year, month, 1).getDay(); // 0 is Sunday
  const daysInMonth = lastDay;

  // Selected Day default to today
  useEffect(() => {
    const today = new Date();
    if (today.getFullYear() === year && today.getMonth() === month) {
      setSelectedDayStatus(resolveDay(today.getDate()));
    } else {
      setSelectedDayStatus(resolveDay(1));
    }
  }, [year, month, resolveDay]);

  return (
    <div className="bg-white border border-[#A78D78]/25 rounded-3xl p-5 md:p-6 shadow-sm space-y-6">
      {/* =========================================================
          TOP BANNER: Personal Calendar Identity & Month Navigator
      ========================================================= */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-[#053229] text-[#72B0AB] flex items-center justify-center font-bold shadow-xs shrink-0">
            <CalendarIcon className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-black text-[#053229] tracking-tight">
                My Attendance &amp; Delegation Schedule
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-[#72B0AB]/20 text-[#053229] border border-[#72B0AB]/30 uppercase">
                Personal
              </span>
            </div>
            <p className="text-xs text-[#355E58] font-mono mt-0.5">
              Daily check-in / check-out timestamps, colleague handover duties, and daily task compliance
            </p>
          </div>
        </div>

        {/* Month Navigation Strip */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCurrentMonth}
            className="px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-bold text-[#053229] transition-all cursor-pointer shadow-2xs"
          >
            Today
          </button>
          <div className="flex items-center bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl p-0.5">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="p-1.5 rounded-lg hover:bg-white text-[#053229] transition-all cursor-pointer"
              title="Previous Month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-3 py-1 text-xs font-mono font-bold text-[#053229] min-w-[130px] text-center">
              {monthName}
            </span>
            <button
              type="button"
              onClick={handleNextMonth}
              className="p-1.5 rounded-lg hover:bg-white text-[#053229] transition-all cursor-pointer"
              title="Next Month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* =========================================================
          KEY COMPLIANCE & SCHEDULE METRIC CARDS
      ========================================================= */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {/* Present Days */}
        <div className="bg-[#FAF8F5] p-3.5 rounded-2xl border border-[#A78D78]/25 space-y-1">
          <span className="text-[10px] font-mono uppercase font-bold text-[#355E58] block">
            Workdays Present
          </span>
          <div className="text-xl font-black text-[#053229] flex items-baseline gap-1.5">
            <span>{monthMetrics.presentCount}</span>
            <span className="text-xs font-mono text-slate-500">/ {monthMetrics.totalWorkdaysPassed} passed</span>
          </div>
        </div>

        {/* Delegated Coverage Days */}
        <div className="bg-[#FAF8F5] p-3.5 rounded-2xl border border-[#A78D78]/25 space-y-1">
          <span className="text-[10px] font-mono uppercase font-bold text-sky-800 flex items-center gap-1">
            <Shield className="w-3 h-3 text-sky-600" /> Duties Covering
          </span>
          <div className="text-xl font-black text-sky-950">
            {monthMetrics.coverageDaysCount}{' '}
            <span className="text-xs font-semibold text-sky-700">Days</span>
          </div>
        </div>

        {/* Task Log Warnings */}
        <div className={`p-3.5 rounded-2xl border space-y-1 ${
          monthMetrics.missingTasksWarnings > 0
            ? 'bg-amber-50 border-amber-300 text-amber-950'
            : 'bg-[#FAF8F5] border-[#A78D78]/25 text-[#053229]'
        }`}>
          <span className={`text-[10px] font-mono uppercase font-bold flex items-center gap-1 ${
            monthMetrics.missingTasksWarnings > 0 ? 'text-amber-700' : 'text-[#355E58]'
          }`}>
            <AlertTriangle className="w-3 h-3" /> Task Log Warnings
          </span>
          <div className="text-xl font-black flex items-baseline gap-1.5">
            <span>{monthMetrics.missingTasksWarnings}</span>
            <span className="text-xs font-normal">
              {monthMetrics.missingTasksWarnings === 1 ? 'warning' : 'warnings'}
            </span>
          </div>
        </div>

        {/* Quick Actions / Daily Tasks */}
        <div className="bg-[#053229] text-[#E1D4C2] p-3.5 rounded-2xl border border-[#A78D78]/30 flex flex-col justify-between">
          <span className="text-[10px] font-mono uppercase font-bold text-[#BCDDDC]">
            Daily Tasks Log
          </span>
          <button
            type="button"
            onClick={onOpenDailyTasks}
            className="mt-1 w-full py-1.5 bg-[#72B0AB] hover:bg-[#8ec2bd] text-[#053229] font-black text-xs rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
          >
            <ListTodo className="w-3.5 h-3.5 stroke-[2.5]" />
            <span>Open Tasks Sheet</span>
          </button>
        </div>
      </div>

      {/* Daily Task Compliance Advisory Banner */}
      <div className="p-3 bg-amber-50/80 border border-amber-200 rounded-2xl flex items-start gap-2.5 text-xs text-amber-950">
        <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
        <div className="leading-relaxed">
          <strong>Daily Tasks Advisory:</strong> Your attendance is registered automatically upon studio sign-in.{' '}
          However, logging daily tasks is expected for operational tracking — days without task entries display an{' '}
          <strong className="text-amber-800 underline">Amber Compliance Warning</strong> on your schedule.
        </div>
      </div>

      {/* =========================================================
          CALENDAR GRID & SELECTED DAY INSPECTOR
      ========================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Calendar Grid (8 cols on lg) */}
        <div className="lg:col-span-8 space-y-2">
          {/* Days of Week Header */}
          <div className="grid grid-cols-7 gap-1 text-center font-mono text-[11px] font-bold uppercase text-[#355E58] py-1 border-b border-slate-200">
            <span className="text-rose-700">Sun</span>
            <span>Mon</span>
            <span>Tue</span>
            <span>Wed</span>
            <span>Thu</span>
            <span>Fri</span>
            <span>Sat</span>
          </div>

          {/* Days Grid */}
          <div className="grid grid-cols-7 gap-1.5 pt-1">
            {/* Blank leading slots */}
            {Array.from({ length: firstDayOfWeek }).map((_, idx) => (
              <div key={`blank-${idx}`} className="h-20 sm:h-24 bg-slate-50/50 rounded-2xl border border-transparent" />
            ))}

            {/* Days of current month */}
            {Array.from({ length: daysInMonth }).map((_, idx) => {
              const dayNum = idx + 1;
              const dayStatus = resolveDay(dayNum);
              const isSelected = selectedDayStatus?.dateStr === dayStatus.dateStr;

              return (
                <button
                  type="button"
                  key={`day-${dayNum}`}
                  onClick={() => setSelectedDayStatus(dayStatus)}
                  className={`h-20 sm:h-24 p-1.5 rounded-2xl border text-left flex flex-col justify-between transition-all cursor-pointer relative overflow-hidden group ${
                    isSelected
                      ? 'ring-2 ring-[#053229] border-[#053229] shadow-md bg-white'
                      : dayStatus.isToday
                      ? 'border-[#72B0AB] bg-emerald-50/40 shadow-xs hover:border-[#053229]'
                      : dayStatus.statusTag === 'PRESENT_WARN'
                      ? 'border-amber-300/80 bg-amber-50/25 hover:border-amber-400 hover:shadow-xs'
                      : 'border-slate-200/80 bg-white hover:border-[#72B0AB]/60 hover:shadow-xs'
                  }`}
                >
                  {/* Top Bar: Date Number & Badges */}
                  <div className="flex items-center justify-between w-full">
                    <span
                      className={`text-xs font-mono font-black ${
                        dayStatus.isToday
                          ? 'w-6 h-6 rounded-lg bg-[#053229] text-[#72B0AB] flex items-center justify-center'
                          : dayStatus.isSunday
                          ? 'text-rose-600'
                          : 'text-[#053229]'
                      }`}
                    >
                      {dayNum}
                    </span>

                    {/* Duty Covering Pill */}
                    {dayStatus.delegatedCoverage && (
                      <span
                        className="px-1.5 py-0.2 rounded-md bg-sky-100 text-sky-800 border border-sky-300 text-[9px] font-mono font-bold flex items-center gap-0.5"
                        title={`Covering duties for ${dayStatus.delegatedCoverage.absentColleagueName}`}
                      >
                        <Shield className="w-2.5 h-2.5 text-sky-600" />
                        <span className="hidden sm:inline">Covering</span>
                      </span>
                    )}
                  </div>

                  {/* Middle: Timestamps or Absence */}
                  <div className="text-[10px] font-mono space-y-0.5 truncate w-full">
                    {dayStatus.statusTag === 'PRESENT' || dayStatus.statusTag === 'PRESENT_WARN' ? (
                      <>
                        <div className={`${dayStatus.statusTag === 'PRESENT_WARN' ? 'text-amber-800' : 'text-emerald-800'} truncate font-bold`}>
                          In: {dayStatus.checkIn}
                        </div>
                        <div className="text-slate-500 truncate">
                          Out: {dayStatus.checkOut}
                        </div>
                      </>
                    ) : dayStatus.statusTag === 'AWAITING' ? (
                      <div className="text-zinc-400 italic text-[9px] leading-tight">
                        Awaiting check-in
                      </div>
                    ) : dayStatus.statusTag === 'ABSENT' ? (
                      <div className="text-rose-700 font-bold flex items-center gap-1 text-[9px]">
                        <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                        <span className="truncate">No Login</span>
                      </div>
                    ) : dayStatus.statusTag === 'LEAVE' ? (
                      <div className="text-amber-800 font-bold truncate text-[9px]">
                        {dayStatus.statusLabel}
                      </div>
                    ) : dayStatus.isSunday ? (
                      <div className="text-zinc-400 text-[9px]">Studio Off</div>
                    ) : (
                      <div className="text-zinc-300 text-[9px]">—</div>
                    )}
                  </div>

                  {/* Bottom: Delegated Person Name Chip if Covering, Tasks Count, or Warning */}
                  {dayStatus.delegatedCoverage ? (
                    <div className="bg-sky-50 text-sky-900 border border-sky-200 rounded px-1 py-0.2 text-[8px] font-bold truncate">
                      {dayStatus.delegatedCoverage.absentColleagueName.split(' ')[0]}
                    </div>
                  ) : dayStatus.tasksCount > 0 ? (
                    <div className="text-[8px] font-mono text-emerald-700 truncate">
                      ✓ {dayStatus.tasksCount} {dayStatus.tasksCount === 1 ? 'task' : 'tasks'}
                    </div>
                  ) : dayStatus.statusTag === 'PRESENT_WARN' ? (
                    <div className="bg-amber-100 text-amber-800 border border-amber-300 rounded px-1 py-0.2 text-[8px] font-mono font-bold truncate flex items-center gap-0.5">
                      <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                      <span>Log Tasks</span>
                    </div>
                  ) : (
                    <div className="h-2" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Day Dossier Drawer (4 cols on lg) */}
        <div className="lg:col-span-4 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-3xl p-5 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#A78D78]/20">
            <div>
              <span className="text-[10px] font-mono uppercase font-bold text-[#355E58] block">
                Selected Date Dossier
              </span>
              <h3 className="text-base font-black text-[#053229]">
                {selectedDayStatus?.dateStr
                  ? new Date(selectedDayStatus.dateStr + 'T00:00:00').toLocaleDateString('en-US', {
                      weekday: 'short',
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                    })
                  : 'Select a Date'}
              </h3>
            </div>
            {selectedDayStatus && (
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase border ${selectedDayStatus.statusColor}`}
              >
                {selectedDayStatus.statusLabel}
              </span>
            )}
          </div>

          {selectedDayStatus && (
            <div className="space-y-4 text-xs">
              {/* Check-In / Check-Out Timestamps Box */}
              <div className="bg-white p-4 rounded-2xl border border-[#A78D78]/20 space-y-2">
                <span className="text-[10px] font-mono uppercase font-bold text-[#355E58] block">
                  Studio Access Timestamps
                </span>
                <div className="grid grid-cols-2 gap-2 text-center">
                  <div className="bg-[#FAF8F5] p-2.5 rounded-xl border border-slate-200">
                    <span className="text-[9px] font-mono text-slate-500 block uppercase">Check-In</span>
                    <strong className="text-xs font-mono font-black text-[#053229]">
                      {selectedDayStatus.checkIn}
                    </strong>
                  </div>
                  <div className="bg-[#FAF8F5] p-2.5 rounded-xl border border-slate-200">
                    <span className="text-[9px] font-mono text-slate-500 block uppercase">Check-Out</span>
                    <strong className="text-xs font-mono font-black text-[#053229]">
                      {selectedDayStatus.checkOut}
                    </strong>
                  </div>
                </div>
              </div>

              {/* Delegated Coverage Card (If covering for an absent colleague) */}
              {selectedDayStatus.delegatedCoverage ? (
                <div className="bg-sky-50 border border-sky-300 rounded-2xl p-4 space-y-2.5">
                  <div className="flex items-center gap-2 text-sky-950 font-bold">
                    <Shield className="w-4 h-4 text-sky-700 shrink-0" />
                    <span>Delegated Handover Duty Active</span>
                  </div>

                  <div className="space-y-1 text-sky-900 text-xs">
                    <div>
                      Colleague on Leave:{' '}
                      <strong className="text-sky-950 font-extrabold">
                        {selectedDayStatus.delegatedCoverage.absentColleagueName}
                      </strong>{' '}
                      ({selectedDayStatus.delegatedCoverage.absentColleagueDepartment || 'Studio'})
                    </div>
                    <div>
                      Absence Period: {selectedDayStatus.delegatedCoverage.startDate} to{' '}
                      {selectedDayStatus.delegatedCoverage.endDate} ({selectedDayStatus.delegatedCoverage.daysCount}d)
                    </div>
                    <div>
                      Leave Category: <em>{selectedDayStatus.delegatedCoverage.leaveType}</em>
                    </div>
                  </div>

                  {/* Handover Responsibilities */}
                  <div className="p-3 bg-white border border-sky-200 rounded-xl space-y-1">
                    <span className="text-[10px] font-mono uppercase font-bold text-sky-800 block">
                      Handover Plan / Delegated Duties
                    </span>
                    <p className="text-[11px] text-slate-700 whitespace-pre-wrap leading-relaxed">
                      {selectedDayStatus.delegatedCoverage.delegationNotes}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="p-3 bg-white border border-slate-200 rounded-2xl text-[11px] text-slate-500 flex items-center gap-2">
                  <Info className="w-4 h-4 text-slate-400 shrink-0" />
                  <span>No colleague has delegated tasks to you for this date.</span>
                </div>
              )}

              {/* Tasks Compliance Status */}
              <div className="bg-white p-4 rounded-2xl border border-[#A78D78]/20 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                    Daily Tasks Compliance
                  </span>
                  <span className="font-mono text-xs font-bold text-[#053229]">
                    {selectedDayStatus.tasksCount} Logged
                  </span>
                </div>

                {selectedDayStatus.tasksMissingWarning ? (
                  <div className="p-2.5 bg-amber-50 border border-amber-300 rounded-xl text-amber-950 text-[11px] flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      <strong>Compliance Warning:</strong> No daily tasks logged for this date. Your sign-in attendance remains recorded; please log your daily tasks for team visibility.
                    </span>
                  </div>
                ) : selectedDayStatus.statusTag === 'ABSENT' ? (
                  <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-900 text-[11px] flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <span>No studio sign-in or daily tasks recorded for this workday.</span>
                  </div>
                ) : selectedDayStatus.tasksCount > 0 ? (
                  <div className="p-2 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-900 text-[11px] flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>Tasks submitted and logged for studio visibility.</span>
                  </div>
                ) : (
                  <div className="p-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-600 text-[11px] flex items-center gap-2">
                    <Info className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>No task entries expected ({selectedDayStatus.statusLabel}).</span>
                  </div>
                )}
              </div>

              {/* Quick Actions Strip */}
              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={onOpenDailyTasks}
                  className="flex-1 py-2 rounded-xl bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <ListTodo className="w-3.5 h-3.5 text-[#72B0AB]" />
                  <span>Log Tasks</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenLeaveModal}
                  className="flex-1 py-2 rounded-xl border border-[#A78D78]/40 hover:bg-white text-xs font-bold text-[#053229] transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <CalendarDays className="w-3.5 h-3.5 text-[#72B0AB]" />
                  <span>Apply Leave</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
