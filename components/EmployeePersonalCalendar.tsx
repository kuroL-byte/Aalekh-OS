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
  Briefcase,
  Users2,
  AtSign
} from 'lucide-react';
import {
  isUserTaggedInMilestone,
  ProjectMeetingItem,
  ProjectMilestoneItem,
} from '@/lib/projectMilestones';
import { ProjectExtendedDetails } from '@/app/api/project-details/route';
import { extractDelegationInfo, getCleanReason, DelegationInfo } from '@/lib/delegationUtils';
import {
  ACTIVE_LEAVE_STATUSES,
  formatAttendanceTime,
  getLeaveStatusMeta,
  getStudioTodayDateStr,
  isApprovedLeaveStatus,
  normalizeAttendanceStatusCode,
} from '@/lib/leaveWorkflow';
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

export interface TeamLeaveScheduleItem {
  id: string;
  userId: string;
  userName: string;
  department?: string | null;
  startDate: string;
  endDate: string;
  leaveType: string;
  isApproved: boolean;
  calendarBadge: string;
  stageLabel: string;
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
  calendarBadge?: string | null;
  leaveKind?: 'approved' | 'pending' | null;
  leaveStage?: string | null;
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
  const [attendanceRecordsMap, setAttendanceRecordsMap] = useState<
    Map<string, { status: string; checkIn: string | null; checkOut: string | null; remarks?: string | null }>
  >(new Map());
  const [approvedLeaves, setApprovedLeaves] = useState<any[]>([]);
  const [delegatedCoverages, setDelegatedCoverages] = useState<DelegatedCoverageItem[]>([]);
  const [teamLeavesList, setTeamLeavesList] = useState<TeamLeaveScheduleItem[]>([]);
  const [monthlyTasks, setMonthlyTasks] = useState<DailyTask[]>([]);
  const [taggedReviews, setTaggedReviews] = useState<
    { id: string; date: string; projectName: string; title: string; isCompleted: boolean }[]
  >([]);
  const [scheduledMeetings, setScheduledMeetings] = useState<
    { id: string; date: string; time?: string | null; projectName: string; title: string }[]
  >([]);
  const [loading, setLoading] = useState<boolean>(true);

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth(); // 0-indexed
  const monthName = currentDate.toLocaleString('default', { month: 'long', year: 'numeric' });
  const todayStr = useMemo(() => getStudioTodayDateStr(), []);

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

      // 1b. Fetch official attendance_records for this employee in the month
      // Fetch via unified server endpoint /api/hr/attendance which bypasses RLS and merges cloud adjustments
      const monthParam = startOfMonthStr.slice(0, 7);
      const attRes = await fetch(`/api/hr/attendance?month=${monthParam}&userId=${user.id}`)
        .then((r) => r.json())
        .catch(() => null);

      const attMap = new Map<
        string,
        { status: string; checkIn: string | null; checkOut: string | null; remarks?: string | null }
      >();

      if (attRes?.records && Array.isArray(attRes.records)) {
        attRes.records.forEach((row: any) => {
          if (!row.date) return;
          attMap.set(row.date, {
            status: normalizeAttendanceStatusCode(row.status),
            checkIn: formatAttendanceTime(row.check_in),
            checkOut: formatAttendanceTime(row.check_out),
            remarks: row.notes || null,
          });
        });
      }

      // Also overlay direct DB rows if any
      const { data: attRows } = await supabase
        .from('attendance_records')
        .select('work_date, status, clock_in, clock_out, system_remarks')
        .eq('user_id', user.id)
        .gte('work_date', startOfMonthStr)
        .lte('work_date', endOfMonthStr);

      (attRows || []).forEach((row: any) => {
        if (!row.work_date) return;
        const existing = attMap.get(row.work_date);
        attMap.set(row.work_date, {
          status: normalizeAttendanceStatusCode(row.status) || existing?.status || 'present',
          checkIn: formatAttendanceTime(row.clock_in) || existing?.checkIn || null,
          checkOut: formatAttendanceTime(row.clock_out) || existing?.checkOut || null,
          remarks: row.system_remarks || existing?.remarks || null,
        });
      });
      setAttendanceRecordsMap(attMap);

      // 2. Fetch user's active (approved + pending multi-tier) personal leaves
      const { data: myLeaves } = await supabase
        .from('leave_requests')
        .select('*')
        .eq('user_id', user.id)
        .in('status', [...ACTIVE_LEAVE_STATUSES])
        .lte('start_date', endOfMonthStr)
        .gte('end_date', startOfMonthStr);

      setApprovedLeaves(myLeaves || []);

      // 3. Fetch delegated duties & team leaves visible in this month
      const { data: allLeaves } = await supabase
        .from('leave_requests')
        .select(
          'id, user_id, leave_type, start_date, end_date, days_count, reason, status, created_at, designated_approver_id, delegated_person_id, delegation_verified, user:user_profiles!leave_requests_user_id_fkey(full_name, department, designation, email)'
        )
        .in('status', [...ACTIVE_LEAVE_STATUSES])
        .lte('start_date', endOfMonthStr)
        .gte('end_date', startOfMonthStr);

      const coverages: DelegatedCoverageItem[] = [];
      const teamAway: TeamLeaveScheduleItem[] = [];
      (allLeaves || []).forEach((item: any) => {
        const info = extractDelegationInfo(item);
        const delegateId = item.delegated_person_id || info.delegated_to_id;
        if (
          delegateId === user.id &&
          (info.delegation_status === 'accepted' || isApprovedLeaveStatus(item.status))
        ) {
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

        if (item.user_id !== user.id) {
          const meta = getLeaveStatusMeta(item.status);
          teamAway.push({
            id: item.id,
            userId: item.user_id,
            userName: item.user?.full_name || 'Studio Colleague',
            department: item.user?.department,
            startDate: item.start_date,
            endDate: item.end_date,
            leaveType: item.leave_type,
            isApproved: isApprovedLeaveStatus(item.status),
            calendarBadge: meta.calendarBadge,
            stageLabel: meta.shortLabel,
          });
        }
      });

      setDelegatedCoverages(coverages);
      setTeamLeavesList(teamAway);

      // 4. Fetch daily tasks for this user in this month
      const { data: tasks } = await supabase
        .from('daily_tasks')
        .select('*')
        .eq('user_id', user.id)
        .gte('task_date', startOfMonthStr)
        .lte('task_date', endOfMonthStr);

      setMonthlyTasks(tasks || []);

      // 5. Fetch Tagged Project Reviews & Scheduled Meetings for Calendar
      try {
        const detailsRes = await fetch('/api/project-details').then((r) => r.json());
        if (detailsRes?.success && detailsRes.allDetails) {
          const reviewsList: {
            id: string;
            date: string;
            projectName: string;
            title: string;
            isCompleted: boolean;
          }[] = [];
          const meetingsList: {
            id: string;
            date: string;
            time?: string | null;
            projectName: string;
            title: string;
          }[] = [];

          Object.entries(detailsRes.allDetails as Record<string, ProjectExtendedDetails>).forEach(
            ([projectId, proj]) => {
              const projName = proj.project_name || `Project ${projectId.slice(0, 6)}`;
              (proj.milestones || []).forEach((m: ProjectMilestoneItem) => {
                if (!m.review_date) return;
                if (
                  isUserTaggedInMilestone(m, user.id, user.full_name) ||
                  (user.department || '').toLowerCase() === 'ceo'
                ) {
                  reviewsList.push({
                    id: `${projectId}-${m.id}`,
                    date: m.review_date,
                    projectName: projName,
                    title: m.title,
                    isCompleted: !!m.is_completed,
                  });
                }
              });

              (proj.scheduled_meetings || []).forEach((mtg: ProjectMeetingItem) => {
                if (!mtg.meeting_date) return;
                meetingsList.push({
                  id: `${projectId}-${mtg.id}`,
                  date: mtg.meeting_date,
                  time: mtg.meeting_time,
                  projectName: projName,
                  title: mtg.title,
                });
              });
            }
          );

          setTaggedReviews(reviewsList);
          setScheduledMeetings(meetingsList);
        }
      } catch {
        // non-fatal calendar milestone overlay
      }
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

  // Map of check-in and check-out by date: key = dateStr (IST Studio Timezone)
  const loginByDateMap = useMemo(() => {
    const map = new Map<string, { in: string | null; out: string | null }>();
    loginHistory.forEach((evt) => {
      const d = new Date(evt.created_at);
      const dateKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
      const timeStr = d.toLocaleTimeString('en-US', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      });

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

      // Check personal leave (prefer Approved if multiple overlap)
      const matchingLeaves = approvedLeaves.filter(
        (l) => dateStr >= l.start_date && dateStr <= l.end_date
      );
      const myLeave =
        matchingLeaves.find((l) => isApprovedLeaveStatus(l.status)) || matchingLeaves[0] || null;

      const attRec = attendanceRecordsMap.get(dateStr);
      const loginRecord = loginByDateMap.get(dateStr);
      const tasksCount = tasksByDateMap.get(dateStr) || 0;
      const isPresentStatus =
        attRec && ['present', 'ot', 'half_day', 'site', 'wfh'].includes(attRec.status);
      const resolvedCheckIn =
        attRec?.checkIn ||
        loginRecord?.in ||
        (isPresentStatus ? '09:30 AM' : isToday && user?.id ? '09:30 AM' : null);
      const resolvedCheckOut =
        attRec?.checkOut ||
        loginRecord?.out ||
        (isPresentStatus && isPast ? '06:30 PM' : null);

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
          calendarBadge: null,
          leaveKind: null,
          leaveStage: null,
          statusColor: 'bg-zinc-100 text-zinc-500 border-zinc-200',
          badgeBg: 'bg-zinc-300 text-zinc-700',
          tasksCount,
          tasksMissingWarning: false,
          delegatedCoverage: covering || null,
          notes: 'Sunday studio weekly off',
        };
      }

      // Case 2: On Personal Leave (Approved OR Pending multi-tier)
      if (myLeave) {
        const isHalf = String(myLeave.leave_type || '').toLowerCase().includes('half');
        const isApproved = isApprovedLeaveStatus(myLeave.status);
        const meta = getLeaveStatusMeta(myLeave.status);
        return {
          dateStr,
          dayNumber: dayNum,
          isToday,
          isPast,
          isFuture,
          isSunday: false,
          checkIn: resolvedCheckIn || (isHalf ? '09:30 AM' : '—'),
          checkOut: resolvedCheckOut || (isHalf ? '01:30 PM' : '—'),
          statusTag: 'LEAVE',
          statusLabel: isApproved ? 'Approved Leave' : `On Leave - Pending (${meta.shortLabel})`,
          calendarBadge: isApproved ? 'Approved Leave' : 'On Leave - Pending',
          leaveKind: isApproved ? 'approved' : 'pending',
          leaveStage: meta.shortLabel,
          statusColor: isApproved
            ? 'bg-teal-100 text-teal-950 border-teal-300'
            : 'bg-amber-100 text-amber-900 border-amber-300',
          badgeBg: isApproved ? 'bg-teal-700 text-white' : 'bg-amber-600 text-white',
          tasksCount,
          tasksMissingWarning: false,
          delegatedCoverage: covering || null,
          notes: `${myLeave.leave_type} (${meta.label})`,
        };
      }

      // Case 2b: Explicit Absent or Leave status recorded in public.attendance_records
      if (attRec?.status === 'absent') {
        return {
          dateStr,
          dayNumber: dayNum,
          isToday,
          isPast,
          isFuture,
          isSunday: false,
          checkIn: '—',
          checkOut: '—',
          statusTag: 'ABSENT',
          statusLabel: 'Absent',
          calendarBadge: 'Absent',
          leaveKind: null,
          leaveStage: null,
          statusColor: 'bg-rose-50 text-rose-900 border-rose-300',
          badgeBg: 'bg-rose-600 text-white',
          tasksCount,
          tasksMissingWarning: false,
          delegatedCoverage: covering || null,
          notes: attRec.remarks || 'Marked Absent in studio attendance records.',
        };
      }

      if (attRec?.status === 'leave') {
        return {
          dateStr,
          dayNumber: dayNum,
          isToday,
          isPast,
          isFuture,
          isSunday: false,
          checkIn: '—',
          checkOut: '—',
          statusTag: 'LEAVE',
          statusLabel: 'Approved Leave',
          calendarBadge: 'Approved Leave',
          leaveKind: 'approved',
          leaveStage: 'Logged Leave',
          statusColor: 'bg-teal-100 text-teal-950 border-teal-300',
          badgeBg: 'bg-teal-700 text-white',
          tasksCount,
          tasksMissingWarning: false,
          delegatedCoverage: covering || null,
          notes: attRec.remarks || 'Leave logged in attendance records.',
        };
      }

      // Case 3: Today
      if (isToday) {
        const isHalfDayToday = attRec?.status === 'half_day';
        const isOtToday = attRec?.status === 'ot';
        const todayTasksMissing = tasksCount === 0;

        return {
          dateStr,
          dayNumber: dayNum,
          isToday: true,
          isPast: false,
          isFuture: false,
          isSunday: false,
          checkIn: resolvedCheckIn || '09:30 AM',
          checkOut: resolvedCheckOut || (isHalfDayToday ? '02:00 PM' : 'In Progress'),
          statusTag: todayTasksMissing ? 'PRESENT_WARN' : 'PRESENT',
          statusLabel: isHalfDayToday
            ? 'Half Day Today'
            : isOtToday
            ? 'Overtime Active'
            : todayTasksMissing
            ? 'Present (Tasks Pending)'
            : 'Logged In Today',
          calendarBadge: isHalfDayToday ? 'Half Day' : isOtToday ? 'Overtime' : null,
          leaveKind: null,
          leaveStage: null,
          statusColor: isHalfDayToday
            ? 'bg-amber-50 text-amber-900 border-amber-300'
            : todayTasksMissing
            ? 'bg-amber-50 text-amber-900 border-amber-300'
            : 'bg-emerald-50 text-emerald-900 border-emerald-300',
          badgeBg: isHalfDayToday
            ? 'bg-amber-600 text-white'
            : todayTasksMissing
            ? 'bg-amber-500 text-white'
            : 'bg-emerald-600 text-white',
          tasksCount,
          tasksMissingWarning: todayTasksMissing,
          delegatedCoverage: covering || null,
          notes: isHalfDayToday
            ? attRec?.remarks || 'Logged out between 2:00 PM and 6:30 PM - Converted to Half Day (H)'
            : todayTasksMissing
            ? 'Attendance recorded (Logged In). Reminder: Please log your daily tasks before sign-out.'
            : 'Logged in and active in studio.',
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
          calendarBadge: null,
          leaveKind: null,
          leaveStage: null,
          statusColor: 'bg-white text-zinc-400 border-zinc-200',
          badgeBg: 'bg-zinc-100 text-zinc-500',
          tasksCount: 0,
          tasksMissingWarning: false,
          delegatedCoverage: covering || null,
          notes: 'Upcoming studio workday',
        };
      }

      // Case 5: Past Workday (Attendance records or logins determine attendance)
      const tasksMissing = tasksCount === 0;
      const hasAttendance = isPresentStatus || Boolean(resolvedCheckIn);

      if (!hasAttendance) {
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
          statusLabel: 'Absent',
          calendarBadge: 'Absent',
          leaveKind: null,
          leaveStage: null,
          statusColor: 'bg-rose-50 text-rose-900 border-rose-300',
          badgeBg: 'bg-rose-600 text-white',
          tasksCount,
          tasksMissingWarning: false,
          delegatedCoverage: covering || null,
          notes: 'Unexcused absence: No login or attendance record found for this workday.',
        };
      }

      const isHalfDayPast = attRec?.status === 'half_day';
      const isOtPast = attRec?.status === 'ot';

      if (tasksMissing) {
        return {
          dateStr,
          dayNumber: dayNum,
          isToday: false,
          isPast: true,
          isFuture: false,
          isSunday: false,
          checkIn: resolvedCheckIn || '09:30 AM',
          checkOut: resolvedCheckOut || (isHalfDayPast ? '02:00 PM' : '06:30 PM'),
          statusTag: 'PRESENT_WARN',
          statusLabel: isHalfDayPast ? 'Half Day (Tasks Pending)' : 'Present (Tasks Pending)',
          calendarBadge: isHalfDayPast ? 'Half Day' : isOtPast ? 'Overtime' : null,
          leaveKind: null,
          leaveStage: null,
          statusColor: isHalfDayPast
            ? 'bg-amber-50 text-amber-900 border-amber-300'
            : 'bg-amber-50 text-amber-900 border-amber-300',
          badgeBg: isHalfDayPast ? 'bg-amber-600 text-white' : 'bg-amber-500 text-white',
          tasksCount,
          tasksMissingWarning: true,
          delegatedCoverage: covering || null,
          notes:
            attRec?.remarks ||
            'Attendance recorded. Advisory Warning: Daily tasks have not been logged for this workday.',
        };
      }

      return {
        dateStr,
        dayNumber: dayNum,
        isToday: false,
        isPast: true,
        isFuture: false,
        isSunday: false,
        checkIn: resolvedCheckIn || '09:30 AM',
        checkOut: resolvedCheckOut || (isHalfDayPast ? '02:00 PM' : '06:30 PM'),
        statusTag: 'PRESENT',
        statusLabel: isHalfDayPast ? 'Half Day' : isOtPast ? 'Overtime' : 'Present',
        calendarBadge: isHalfDayPast ? 'Half Day' : isOtPast ? 'Overtime' : null,
        leaveKind: null,
        leaveStage: null,
        statusColor: isHalfDayPast
          ? 'bg-amber-50 text-amber-900 border-amber-300'
          : isOtPast
          ? 'bg-purple-50 text-purple-900 border-purple-300'
          : 'bg-emerald-50 text-emerald-900 border-emerald-200',
        badgeBg: isHalfDayPast
          ? 'bg-amber-600 text-white'
          : isOtPast
          ? 'bg-purple-700 text-white'
          : 'bg-emerald-600 text-white',
        tasksCount,
        tasksMissingWarning: false,
        delegatedCoverage: covering || null,
        notes: attRec?.remarks || `Present. ${tasksCount} daily tasks logged.`,
      };
    },
    [year, month, todayStr, delegatedCoverages, approvedLeaves, attendanceRecordsMap, loginByDateMap, tasksByDateMap]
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
              const teammatesAway = teamLeavesList.filter(
                (tl) => dayStatus.dateStr >= tl.startDate && dayStatus.dateStr <= tl.endDate
              );

              return (
                <button
                  type="button"
                  key={`day-${dayNum}`}
                  onClick={() => setSelectedDayStatus(dayStatus)}
                  className={`h-24 sm:h-28 p-1.5 rounded-2xl border text-left flex flex-col justify-between transition-all cursor-pointer relative overflow-hidden group ${
                    isSelected
                      ? 'ring-2 ring-[#053229] border-[#053229] shadow-md bg-white'
                      : dayStatus.isToday
                      ? 'border-[#72B0AB] bg-emerald-50/40 shadow-xs hover:border-[#053229]'
                      : dayStatus.statusTag === 'LEAVE' && dayStatus.leaveKind === 'approved'
                      ? 'border-teal-300 bg-teal-50/35 hover:border-teal-500 hover:shadow-xs'
                      : dayStatus.statusTag === 'LEAVE'
                      ? 'border-amber-300 bg-amber-50/35 hover:border-amber-500 hover:shadow-xs'
                      : dayStatus.statusTag === 'ABSENT'
                      ? 'border-rose-300 bg-rose-50/30 hover:border-rose-400 hover:shadow-xs'
                      : dayStatus.statusTag === 'PRESENT_WARN'
                      ? 'border-amber-300/80 bg-amber-50/25 hover:border-amber-400 hover:shadow-xs'
                      : 'border-slate-200/80 bg-white hover:border-[#72B0AB]/60 hover:shadow-xs'
                  }`}
                >
                  {/* Top Bar: Date Number & Badges */}
                  <div className="flex items-center justify-between gap-1 w-full">
                    <span
                      className={`text-xs font-mono font-black shrink-0 ${
                        dayStatus.isToday
                          ? 'w-6 h-6 rounded-lg bg-[#053229] text-[#72B0AB] flex items-center justify-center'
                          : dayStatus.isSunday
                          ? 'text-rose-600'
                          : 'text-[#053229]'
                      }`}
                    >
                      {dayNum}
                    </span>

                    <div className="flex items-center gap-0.5 min-w-0">
                      {teammatesAway.length > 0 && (
                        <span
                          className="px-1 py-0.2 rounded bg-amber-100 text-amber-900 border border-amber-300 text-[8px] font-mono font-bold flex items-center gap-0.5 shrink-0"
                          title={teammatesAway.map((tl) => `${tl.userName} (${tl.calendarBadge})`).join(', ')}
                        >
                          <Users2 className="w-2.5 h-2.5 text-amber-700" />
                          <span>{teammatesAway.length}</span>
                        </span>
                      )}

                      {/* Duty Covering Pill */}
                      {dayStatus.delegatedCoverage && (
                        <span
                          className="px-1.5 py-0.2 rounded-md bg-sky-100 text-sky-800 border border-sky-300 text-[9px] font-mono font-bold flex items-center gap-0.5 shrink-0"
                          title={`Covering duties for ${dayStatus.delegatedCoverage.absentColleagueName}`}
                        >
                          <Shield className="w-2.5 h-2.5 text-sky-600" />
                          <span className="hidden sm:inline">Covering</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Middle: Timestamps, Leave Badges, or Absence */}
                  <div className="text-[10px] font-mono space-y-0.5 w-full">
                    {dayStatus.statusTag === 'PRESENT' || dayStatus.statusTag === 'PRESENT_WARN' || dayStatus.statusTag === 'SITE' ? (
                      <>
                        {dayStatus.calendarBadge === 'Half Day' && (
                          <div className="inline-flex items-center px-1 py-0.2 rounded bg-amber-100 text-amber-900 border border-amber-300 text-[8px] font-bold mb-0.5">
                            Half Day (H)
                          </div>
                        )}
                        {dayStatus.calendarBadge === 'Overtime' && (
                          <div className="inline-flex items-center px-1 py-0.2 rounded bg-purple-100 text-purple-900 border border-purple-300 text-[8px] font-bold mb-0.5">
                            Overtime (OT)
                          </div>
                        )}
                        {dayStatus.statusTag === 'SITE' && (
                          <div className="inline-flex items-center px-1 py-0.2 rounded bg-indigo-100 text-indigo-800 border border-indigo-300 text-[8px] font-bold mb-0.5">
                            Site Visit
                          </div>
                        )}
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
                      <div className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-300 font-bold text-[8.5px] max-w-full">
                        <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                        <span className="truncate">{dayStatus.calendarBadge || 'Absent'}</span>
                      </div>
                    ) : dayStatus.statusTag === 'LEAVE' ? (
                      <div className="space-y-0.5">
                        <span
                          className={`inline-block px-1.5 py-0.5 rounded text-[8.5px] font-bold leading-tight truncate max-w-full border ${
                            dayStatus.leaveKind === 'approved'
                              ? 'bg-teal-100 text-teal-900 border-teal-300'
                              : 'bg-amber-100 text-amber-900 border-amber-300'
                          }`}
                          title={dayStatus.statusLabel}
                        >
                          {dayStatus.calendarBadge || dayStatus.statusLabel}
                        </span>
                        {dayStatus.leaveStage && dayStatus.leaveKind === 'pending' && (
                          <div className="text-[8px] text-amber-800/80 truncate pl-0.5">
                            {dayStatus.leaveStage}
                          </div>
                        )}
                      </div>
                    ) : dayStatus.isSunday ? (
                      <div className="text-zinc-400 text-[9px]">Studio Off</div>
                    ) : (
                      <div className="text-zinc-300 text-[9px]">—</div>
                    )}
                  </div>

                  {/* Bottom: Tagged Review / Meeting Chip, Delegated Coverage, Tasks Count, or Warning */}
                  <div className="space-y-0.5">
                    {taggedReviews.some((r) => r.date === dayStatus.dateStr && !r.isCompleted) && (
                      <div className="bg-indigo-50 text-indigo-900 border border-indigo-200 rounded px-1 py-0.2 text-[8px] font-bold truncate flex items-center gap-0.5">
                        <AtSign className="w-2.5 h-2.5 shrink-0" />
                        <span>Review</span>
                      </div>
                    )}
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
                    ) : null}
                  </div>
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

              {/* Tagged Project Reviews & Scheduled Meetings on Selected Date */}
              {(() => {
                const dayReviews = taggedReviews.filter((r) => r.date === selectedDayStatus.dateStr);
                const dayMeetings = scheduledMeetings.filter((m) => m.date === selectedDayStatus.dateStr);
                if (dayReviews.length === 0 && dayMeetings.length === 0) return null;
                return (
                  <div className="bg-indigo-50/70 border border-indigo-200 rounded-2xl p-4 space-y-2">
                    <span className="text-[10px] font-mono uppercase font-bold text-indigo-950 flex items-center gap-1.5">
                      <AtSign className="w-3.5 h-3.5 text-indigo-700" />
                      Tagged Reviews &amp; Studio Meetings ({dayReviews.length + dayMeetings.length})
                    </span>
                    <div className="space-y-1.5">
                      {dayReviews.map((rev) => (
                        <div
                          key={rev.id}
                          className="p-2.5 rounded-xl bg-white border border-indigo-200 text-xs space-y-0.5"
                        >
                          <div className="font-bold text-[#053229] flex items-center justify-between gap-2">
                            <span>{rev.projectName}</span>
                            <span
                              className={`text-[9px] font-mono uppercase px-1.5 py-0.5 rounded ${
                                rev.isCompleted
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-indigo-100 text-indigo-900'
                              }`}
                            >
                              {rev.isCompleted ? 'Completed' : 'Review'}
                            </span>
                          </div>
                          <div className={rev.isCompleted ? 'line-through text-zinc-400' : 'text-zinc-700'}>
                            {rev.title}
                          </div>
                        </div>
                      ))}
                      {dayMeetings.map((mtg) => (
                        <div
                          key={mtg.id}
                          className="p-2.5 rounded-xl bg-purple-50 border border-purple-200 text-xs space-y-0.5"
                        >
                          <div className="font-bold text-purple-950">{mtg.title}</div>
                          <div className="text-[11px] text-purple-800">
                            {mtg.projectName}
                            {mtg.time ? ` · ${mtg.time}` : ''}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {/* Team Members on Leave on Selected Date */}
              {(() => {
                const selectedTeamLeaves = teamLeavesList.filter(
                  (tl) =>
                    selectedDayStatus.dateStr >= tl.startDate &&
                    selectedDayStatus.dateStr <= tl.endDate
                );
                if (selectedTeamLeaves.length === 0) return null;
                return (
                  <div className="bg-white border border-amber-200 rounded-2xl p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-mono uppercase font-bold text-amber-900 flex items-center gap-1.5">
                        <Users2 className="w-3.5 h-3.5 text-amber-700" />
                        Colleagues on Leave ({selectedTeamLeaves.length})
                      </span>
                    </div>
                    <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                      {selectedTeamLeaves.map((tl) => (
                        <div
                          key={`${tl.id}-${selectedDayStatus.dateStr}`}
                          className="p-2 rounded-xl bg-[#FAF8F5] border border-slate-200/80 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[#053229] truncate">
                              {tl.userName}
                            </p>
                            <p className="text-[10px] font-mono text-[#355E58] truncate">
                              {tl.department || 'Studio'} · {tl.leaveType}
                            </p>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-bold uppercase border shrink-0 ${
                              tl.isApproved
                                ? 'bg-teal-100 text-teal-900 border-teal-300'
                                : 'bg-amber-100 text-amber-900 border-amber-300'
                            }`}
                          >
                            {tl.calendarBadge}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}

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
