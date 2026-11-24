'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { createClient } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';
import { studioToast } from '@/lib/toast';
import {
  Clock,
  AlertTriangle,
  Shield,
  CalendarDays,
  ListTodo,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  Calendar as CalendarIcon,
  Plus,
  Send,
  Briefcase,
  CheckCircle2,
  Circle,
  ExternalLink,
  RefreshCw,
  Check,
  Loader2,
} from 'lucide-react';
import { extractDelegationInfo, getCleanReason } from '@/lib/delegationUtils';
import type { DailyTask } from '@/app/api/tasks/daily/route';
import type { ProjectExtendedDetails } from '@/app/api/project-details/route';
import type { ProjectMeetingItem, ProjectMilestoneItem } from '@/lib/projectMilestones';
import {
  getISTNow,
  formatISTTime,
  evaluateShiftClockIn,
  calculateShiftProgress,
  SHIFT_CONFIG,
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
import MentionSuggestionPopover, {
  MentionProfileOption,
  getActiveMentionToken,
  insertMentionIntoText,
} from '@/components/MentionSuggestionPopover';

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
  statusTag: 'PRESENT' | 'LATE' | 'HALF_DAY' | 'PRESENT_WARN' | 'SITE' | 'LEAVE' | 'OFF' | 'ABSENT' | 'AWAITING' | 'FUTURE';
  statusLabel: string;
  statusColor: string;
  badgeBg: string;
  tasksCount: number;
  tasksMissingWarning: boolean;
  isOnlineNow?: boolean;
  isLate?: boolean;
  delegatedCoverage?: DelegatedCoverageItem | null;
  notes?: string;
}

type PersonalFilterMode = 'all' | 'attendance' | 'tasks' | 'leaves' | 'milestones' | 'meetings';
type PersonalViewMode = 'month' | 'week' | 'list';

interface EmployeePersonalCalendarProps {
  initialDate?: Date;
  onOpenDailyTasks?: () => void;
  onOpenLeaveModal?: () => void;
}

function toYmdFromDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export default function EmployeePersonalCalendar({
  initialDate = new Date(),
  onOpenDailyTasks,
  onOpenLeaveModal,
}: EmployeePersonalCalendarProps) {
  const { user } = useAuth();
  const supabase = useMemo(() => createClient(), []);

  // 1-second live ticking clock in IST
  const [liveIST, setLiveIST] = useState(() => getISTNow());
  useEffect(() => {
    const timer = setInterval(() => {
      setLiveIST(getISTNow());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const [currentDate, setCurrentDate] = useState<Date>(initialDate);
  const [selectedDateStr, setSelectedDateStr] = useState<string>(() => getISTNow().dateStr);
  const [filterMode, setFilterMode] = useState<PersonalFilterMode>('all');
  const [viewMode, setViewMode] = useState<PersonalViewMode>('month');

  // Data states
  const [loginHistory, setLoginHistory] = useState<{ event_type: string; created_at: string }[]>([]);
  const [dbAttendanceRecords, setDbAttendanceRecords] = useState<Record<string, any>>({});
  const [approvedLeaves, setApprovedLeaves] = useState<any[]>([]);
  const [delegatedCoverages, setDelegatedCoverages] = useState<DelegatedCoverageItem[]>([]);
  const [monthlyTasks, setMonthlyTasks] = useState<DailyTask[]>([]);
  const [milestonesList, setMilestonesList] = useState<
    { id: string; date: string; projectName: string; title: string; isCompleted: boolean }[]
  >([]);
  const [meetingsList, setMeetingsList] = useState<
    { id: string; date: string; time?: string | null; projectName: string; title: string }[]
  >([]);
  const [isUserOnline, setIsUserOnline] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);

  // Inline Quick-Add Composer in Sticky Right Inspector
  const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);
  const [quickTitle, setQuickTitle] = useState('');
  const [quickPriority, setQuickPriority] = useState<'Normal' | 'High' | 'Urgent'>('Normal');
  const [quickSaving, setQuickSaving] = useState(false);
  const [togglingTaskId, setTogglingTaskId] = useState<string | null>(null);
  const [teamProfiles, setTeamProfiles] = useState<MentionProfileOption[]>([]);
  const [quickMentionToken, setQuickMentionToken] = useState<{
    start: number;
    end: number;
    query: string;
  } | null>(null);
  const quickTaskInputRef = React.useRef<HTMLInputElement>(null);
  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false);
  const [isSynced, setIsSynced] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();
  const todayStr = liveIST.dateStr;

  const startOfMonthStr = `${year}-${String(month + 1).padStart(2, '0')}-01`;
  const lastDay = new Date(year, month + 1, 0).getDate();
  const endOfMonthStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;

  // Fetch all calendar dependencies for the active user
  const fetchCalendarData = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    try {
      const [attRes, authRes, sessionRes, myLeavesRes, allLeavesRes, tasksRes, detailsRes, projRes, profilesRes] =
        await Promise.all([
          supabase
            .from('attendance_records')
            .select('*')
            .eq('user_id', user.id)
            .gte('work_date', startOfMonthStr)
            .lte('work_date', endOfMonthStr),
          supabase
            .from('user_login_history')
            .select('event_type, created_at')
            .eq('user_id', user.id)
            .gte('created_at', `${startOfMonthStr}T00:00:00Z`)
            .lte('created_at', `${endOfMonthStr}T23:59:59Z`)
            .order('created_at', { ascending: true }),
          supabase
            .from('user_session_logs')
            .select('id, session_status')
            .eq('user_id', user.id)
            .eq('work_date', todayStr)
            .eq('session_status', 'ACTIVE')
            .maybeSingle(),
          supabase
            .from('leave_requests')
            .select('*')
            .eq('user_id', user.id)
            .in('status', ['approved', 'hr_verified', 'pending'])
            .lte('start_date', endOfMonthStr)
            .gte('end_date', startOfMonthStr),
          supabase
            .from('leave_requests')
            .select(
              'id, user_id, leave_type, start_date, end_date, days_count, reason, status, created_at, user:user_profiles!leave_requests_user_id_fkey(full_name, department, designation, email)'
            )
            .lte('start_date', endOfMonthStr)
            .gte('end_date', startOfMonthStr),
          supabase
            .from('daily_tasks')
            .select('*')
            .eq('user_id', user.id)
            .gte('task_date', startOfMonthStr)
            .lte('task_date', endOfMonthStr)
            .order('created_at', { ascending: true }),
          fetch('/api/project-details').then((r) => r.json()).catch(() => null),
          supabase.from('projects').select('id, project_name, name, status'),
          supabase
            .from('user_profiles')
            .select('id, full_name, email, department')
            .order('full_name', { ascending: true }),
        ]);

      if (profilesRes.data) {
        setTeamProfiles(profilesRes.data as MentionProfileOption[]);
      }

      const attMap: Record<string, any> = {};
      (attRes.data || []).forEach((r: any) => {
        attMap[r.work_date] = r;
      });
      setDbAttendanceRecords(attMap);
      setLoginHistory(authRes.data || []);
      setIsUserOnline(Boolean(sessionRes.data));
      setApprovedLeaves(myLeavesRes.data || []);

      const coverages: DelegatedCoverageItem[] = [];
      (allLeavesRes.data || []).forEach((item: any) => {
        const info = extractDelegationInfo(item);
        if (
          info.delegated_to_id === user.id &&
          (info.delegation_status === 'accepted' || item.status === 'approved')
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
      });
      setDelegatedCoverages(coverages);
      setMonthlyTasks(tasksRes.data || []);

      if (detailsRes?.success && detailsRes.allDetails) {
        const ms: { id: string; date: string; projectName: string; title: string; isCompleted: boolean }[] = [];
        const mtgs: { id: string; date: string; time?: string | null; projectName: string; title: string }[] = [];
        Object.entries(detailsRes.allDetails as Record<string, ProjectExtendedDetails>).forEach(
          ([pid, det]) => {
            const pName = det.project_name || `Project ${pid.slice(0, 6)}`;
            (det.milestones || []).forEach((m: ProjectMilestoneItem) => {
              if (!m.review_date) return;
              ms.push({
                id: `${pid}-${m.id}`,
                date: m.review_date,
                projectName: pName,
                title: m.title,
                isCompleted: Boolean(m.is_completed),
              });
            });
            (det.scheduled_meetings || []).forEach((mtg: ProjectMeetingItem) => {
              if (!mtg.meeting_date) return;
              mtgs.push({
                id: `${pid}-${mtg.id}`,
                date: mtg.meeting_date,
                time: mtg.meeting_time,
                projectName: pName,
                title: mtg.title,
              });
            });
          }
        );
        setMilestonesList(ms);
        setMeetingsList(mtgs);
      }

      if (projRes.data && projRes.data.length > 0) {
        const deadlineMs = (projRes.data as any[])
          .filter((p) => p.deadline && /^\d{4}-\d{2}-\d{2}/.test(String(p.deadline)))
          .map((p) => ({
            id: `proj-deadline-${p.id}`,
            date: String(p.deadline).slice(0, 10),
            projectName: p.project_name || p.name || `Project ${String(p.id).slice(0, 6)}`,
            title: `Commission Target Deadline (${p.status || 'Active'})`,
            isCompleted: String(p.status || '').toLowerCase().includes('complet'),
          }));
        if (deadlineMs.length > 0) {
          setMilestonesList((prev) => [...prev, ...deadlineMs]);
        }
      }
    } catch (err) {
      console.warn('Failed to load employee personal calendar data:', err);
    } finally {
      setLoading(false);
    }
  }, [user?.id, startOfMonthStr, endOfMonthStr, todayStr, supabase]);

  useEffect(() => {
    fetchCalendarData();
  }, [fetchCalendarData]);

  // Supabase Realtime CDC subscription for personal calendar
  useEffect(() => {
    if (!user?.id) return;
    const channel = supabase
      .channel(`personal_calendar_${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'attendance_records', filter: `user_id=eq.${user.id}` },
        () => fetchCalendarData()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'user_session_logs', filter: `user_id=eq.${user.id}` },
        () => fetchCalendarData()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'daily_tasks', filter: `user_id=eq.${user.id}` },
        () => fetchCalendarData()
      )
      .subscribe();

    const onTasksUpdated = () => fetchCalendarData();
    const onAttendanceUpdated = () => fetchCalendarData();
    window.addEventListener('archemist_tasks_updated', onTasksUpdated);
    window.addEventListener('archemist_attendance_updated', onAttendanceUpdated);

    const heartbeat = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void fetchCalendarData();
    }, 60_000);
    return () => {
      supabase.removeChannel(channel);
      window.removeEventListener('archemist_tasks_updated', onTasksUpdated);
      window.removeEventListener('archemist_attendance_updated', onAttendanceUpdated);
      clearInterval(heartbeat);
    };
  }, [user?.id, supabase, fetchCalendarData]);

  const tasksByDateMap = useMemo(() => {
    const map = new Map<string, DailyTask[]>();
    monthlyTasks.forEach((t) => {
      if (!t.task_date) return;
      const list = map.get(t.task_date) || [];
      list.push(t);
      map.set(t.task_date, list);
    });
    return map;
  }, [monthlyTasks]);

  const loginByDateMap = useMemo(() => {
    const map = new Map<
      string,
      { in: string | null; out: string | null; isHalfDayGap: boolean; lastLogoutMs: number | null }
    >();
    loginHistory.forEach((evt) => {
      const d = new Date(evt.created_at);
      const evtMs = d.getTime();
      const dateKey = new Intl.DateTimeFormat('en-CA', { timeZone: SHIFT_CONFIG.TIMEZONE }).format(d);
      const timeStr = formatISTTime(d, false);
      const existing = map.get(dateKey) || {
        in: null,
        out: null,
        isHalfDayGap: false,
        lastLogoutMs: null,
      };
      if (evt.event_type === 'LOGIN') {
        if (!existing.in) {
          existing.in = timeStr;
        } else if (existing.lastLogoutMs !== null) {
          const gapMins = Math.round((evtMs - existing.lastLogoutMs) / (1000 * 60));
          if (gapMins > SHIFT_CONFIG.MAX_MIDDAY_LOGOUT_MINUTES) {
            existing.isHalfDayGap = true;
          }
        }
      } else if (evt.event_type === 'LOGOUT' || evt.event_type === 'TAB_CLOSED') {
        existing.out = timeStr;
        existing.lastLogoutMs = evtMs;
      }
      map.set(dateKey, existing);
    });
    return map;
  }, [loginHistory]);

  const resolveDayByDateStr = useCallback(
    (dateStr: string): DayAttendanceStatus => {
      const parts = dateStr.split('-').map(Number);
      const dayDate =
        parts.length === 3 && !parts.some(Number.isNaN)
          ? new Date(parts[0], parts[1] - 1, parts[2])
          : new Date();
      const dayNum = dayDate.getDate();
      const isSunday = dayDate.getDay() === 0;
      const isToday = dateStr === todayStr;
      const isPast = dateStr < todayStr;
      const isFuture = dateStr > todayStr;

      const covering = delegatedCoverages.find((c) => dateStr >= c.startDate && dateStr <= c.endDate);
      const myLeave = approvedLeaves.find((l) => dateStr >= l.start_date && dateStr <= l.end_date);
      const dbRecord = dbAttendanceRecords[dateStr];
      const loginRecord = loginByDateMap.get(dateStr);
      const tasksCount = (tasksByDateMap.get(dateStr) || []).length;

      const rawIn = dbRecord?.clock_in || loginRecord?.in || null;
      const rawOut = dbRecord?.clock_out || loginRecord?.out || null;
      const formattedIn = rawIn ? formatISTTime(rawIn, false) : '—';
      const formattedOut = rawOut ? formatISTTime(rawOut, false) : '—';
      const effectiveIn = formattedIn !== '—' ? formattedIn : null;
      const effectiveOut = formattedOut !== '—' ? formattedOut : null;

      const lateEval = effectiveIn ? evaluateShiftClockIn(effectiveIn) : { isLate: false, minutesLate: 0 };
      const isLate = dbRecord?.is_late ?? lateEval.isLate;
      const isHalfDayFromGap =
        String(dbRecord?.status || '').toLowerCase() === 'half_day' ||
        Boolean(loginRecord?.isHalfDayGap);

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
          statusColor: 'bg-slate-500/10 text-slate-500 border-slate-300/30',
          badgeBg: 'bg-slate-500/30 text-slate-700 dark:text-slate-300',
          tasksCount,
          tasksMissingWarning: false,
          isOnlineNow: false,
          isLate: false,
          delegatedCoverage: covering || null,
          notes: 'Sunday studio weekly off',
        };
      }

      if (myLeave) {
        const isHalf = String(myLeave.leave_type || '').toLowerCase().includes('half');
        return {
          dateStr,
          dayNumber: dayNum,
          isToday,
          isPast,
          isFuture,
          isSunday: false,
          checkIn: isHalf ? effectiveIn || '09:30 AM' : '—',
          checkOut: isHalf ? effectiveOut || '01:30 PM' : '—',
          statusTag: 'LEAVE',
          statusLabel: myLeave.leave_type || 'Leave',
          statusColor: 'bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-400/35',
          badgeBg: 'bg-amber-500 text-white',
          tasksCount,
          tasksMissingWarning: false,
          isOnlineNow: false,
          isLate: false,
          delegatedCoverage: covering || null,
          notes: `${myLeave.leave_type || 'Leave'} (${myLeave.status})`,
        };
      }

      if (isToday) {
        if (!effectiveIn) {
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
            statusColor: 'bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-400/20',
            badgeBg: 'bg-slate-500/25 text-slate-800 dark:text-slate-200',
            tasksCount,
            tasksMissingWarning: tasksCount === 0,
            isOnlineNow: false,
            isLate: false,
            delegatedCoverage: covering || null,
            notes: 'Awaiting sign-in today (Official Shift: 09:30 AM – 06:30 PM IST).',
          };
        }

        const todayTasksMissing = tasksCount === 0;
        const currentOnline = isUserOnline || !effectiveOut;

        return {
          dateStr,
          dayNumber: dayNum,
          isToday: true,
          isPast: false,
          isFuture: false,
          isSunday: false,
          checkIn: effectiveIn,
          checkOut: effectiveOut || (currentOnline ? 'In Progress' : '06:30 PM'),
          statusTag: isHalfDayFromGap
            ? 'HALF_DAY'
            : isLate
            ? 'LATE'
            : todayTasksMissing
            ? 'PRESENT_WARN'
            : 'PRESENT',
          statusLabel: isHalfDayFromGap
            ? 'Half Day (>3.5h Gap)'
            : isLate
            ? `Late In (+${lateEval.minutesLate || 15}m)`
            : todayTasksMissing
            ? 'Present (Tasks Pending)'
            : 'Present (Shift Active)',
          statusColor: isHalfDayFromGap
            ? 'bg-sky-500/15 text-sky-800 dark:text-sky-200 border-sky-400/35'
            : isLate || todayTasksMissing
            ? 'bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-400/35'
            : 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-emerald-400/35',
          badgeBg: isHalfDayFromGap
            ? 'bg-sky-500 text-white'
            : isLate || todayTasksMissing
            ? 'bg-amber-500 text-white'
            : 'bg-[#10b981] text-white',
          tasksCount,
          tasksMissingWarning: todayTasksMissing,
          isOnlineNow: currentOnline,
          isLate,
          delegatedCoverage: covering || null,
          notes: isHalfDayFromGap
            ? 'Logged out for > 3.5 hours between sessions — Marked Half Day.'
            : isLate
            ? 'Late arrival after 09:30 AM IST.'
            : 'Logged in on-time.',
        };
      }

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
          statusColor: 'bg-white/60 dark:bg-slate-900/45 text-slate-500 border-slate-300/40 dark:border-slate-400/10',
          badgeBg: 'bg-slate-400/20 text-slate-600 dark:text-slate-300',
          tasksCount,
          tasksMissingWarning: false,
          isOnlineNow: false,
          isLate: false,
          delegatedCoverage: covering || null,
          notes: 'Upcoming studio workday (09:30 AM – 06:30 PM IST)',
        };
      }

      const tasksMissing = tasksCount === 0;
      if (!effectiveIn) {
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
          statusColor: 'bg-rose-500/15 text-rose-800 dark:text-rose-200 border-rose-400/35',
          badgeBg: 'bg-rose-600 text-white',
          tasksCount,
          tasksMissingWarning: false,
          isOnlineNow: false,
          isLate: false,
          delegatedCoverage: covering || null,
          notes: 'No login recorded for this workday.',
        };
      }

      return {
        dateStr,
        dayNumber: dayNum,
        isToday: false,
        isPast: true,
        isFuture: false,
        isSunday: false,
        checkIn: effectiveIn,
        checkOut: effectiveOut || '06:30 PM',
        statusTag: isHalfDayFromGap
          ? 'HALF_DAY'
          : isLate
          ? 'LATE'
          : tasksMissing
          ? 'PRESENT_WARN'
          : 'PRESENT',
        statusLabel: isHalfDayFromGap
          ? 'Half Day (>3.5h Gap)'
          : isLate
          ? 'Late In'
          : tasksMissing
          ? 'Present (Tasks Pending)'
          : 'Present',
        statusColor: isHalfDayFromGap
          ? 'bg-sky-500/15 text-sky-800 dark:text-sky-200 border-sky-400/35'
          : isLate || tasksMissing
          ? 'bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-400/35'
          : 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-emerald-400/35',
        badgeBg: isHalfDayFromGap
          ? 'bg-sky-500 text-white'
          : isLate || tasksMissing
          ? 'bg-amber-500 text-white'
          : 'bg-[#10b981] text-white',
        tasksCount,
        tasksMissingWarning: tasksMissing,
        isOnlineNow: false,
        isLate,
        delegatedCoverage: covering || null,
        notes: isHalfDayFromGap
          ? 'Logged out for > 3.5 hours between sessions — Marked Half Day.'
          : isLate
          ? 'Arrived after 09:30 AM IST.'
          : 'Present (On-Time).',
      };
    },
    [todayStr, delegatedCoverages, approvedLeaves, dbAttendanceRecords, loginByDateMap, tasksByDateMap, isUserOnline]
  );

  const selectedDayStatus = useMemo(
    () => resolveDayByDateStr(selectedDateStr),
    [resolveDayByDateStr, selectedDateStr]
  );

  const selectedDayTasks = useMemo(
    () => tasksByDateMap.get(selectedDateStr) || [],
    [tasksByDateMap, selectedDateStr]
  );

  const selectedDayMilestones = useMemo(
    () => milestonesList.filter((m) => m.date === selectedDateStr),
    [milestonesList, selectedDateStr]
  );

  const selectedDayMeetings = useMemo(
    () => meetingsList.filter((m) => m.date === selectedDateStr),
    [meetingsList, selectedDateStr]
  );

  const selectedDayProgress = useMemo(() => {
    return calculateShiftProgress(
      selectedDayStatus.checkIn !== '—' ? selectedDayStatus.checkIn : null,
      selectedDayStatus.checkOut !== '—' && selectedDayStatus.checkOut !== 'In Progress'
        ? selectedDayStatus.checkOut
        : null
    );
  }, [selectedDayStatus]);

  const monthMetrics = useMemo(() => {
    let presentCount = 0;
    let lateCount = 0;
    let totalWorkdaysPassed = 0;
    for (let d = 1; d <= lastDay; d++) {
      const ds = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const st = resolveDayByDateStr(ds);
      if (st.isPast || st.isToday) {
        if (!st.isSunday && st.statusTag !== 'LEAVE') totalWorkdaysPassed++;
        if (
          st.statusTag === 'PRESENT' ||
          st.statusTag === 'PRESENT_WARN' ||
          st.statusTag === 'LATE'
        ) {
          presentCount++;
        } else if (st.statusTag === 'HALF_DAY') {
          presentCount += 0.5;
        }
        if (st.isLate) lateCount++;
      }
    }
    return { presentCount, lateCount, totalWorkdaysPassed };
  }, [lastDay, year, month, resolveDayByDateStr]);

  // "This week" workload bar chart inputs for selectedDateStr
  const weekDaysInput = useMemo(() => {
    return getMondayWeekDates(selectedDateStr).map((wd) => {
      const st = resolveDayByDateStr(wd.dateStr);
      const tCount = (tasksByDateMap.get(wd.dateStr) || []).length;
      const mCount = milestonesList.filter((m) => m.date === wd.dateStr).length;
      const mtgCount = meetingsList.filter((m) => m.date === wd.dateStr).length;
      const shiftPoint =
        st.statusTag === 'PRESENT' ||
        st.statusTag === 'PRESENT_WARN' ||
        st.statusTag === 'LATE' ||
        st.statusTag === 'HALF_DAY' ||
        st.statusTag === 'LEAVE'
          ? 1
          : 0;
      return {
        dateStr: wd.dateStr,
        shortLabel: wd.shortLabel,
        count: tCount + mCount + mtgCount + shiftPoint,
        isSelected: wd.dateStr === selectedDateStr,
        isToday: wd.dateStr === todayStr,
      };
    });
  }, [selectedDateStr, todayStr, resolveDayByDateStr, tasksByDateMap, milestonesList, meetingsList]);

  const handleSelectDate = (dateStr: string) => {
    setSelectedDateStr(dateStr);
    const [y, m] = dateStr.split('-').map(Number);
    if (y && m && (y !== year || m - 1 !== month)) {
      setCurrentDate(new Date(y, m - 1, 1));
    }
  };

  const personalSyncEventsPayload = useMemo<GoogleSyncEventItem[]>(() => {
    const items: GoogleSyncEventItem[] = [];

    monthlyTasks.forEach((t) =>
      items.push({
        key: `task-${t.id}`,
        date: t.task_date,
        title: `[Task] ${t.title}`,
        description: `Priority: ${t.priority}${t.is_completed ? ' (Completed)' : ''}`,
      })
    );

    milestonesList.forEach((m) =>
      items.push({
        key: `milestone-${m.id}`,
        date: m.date,
        title: `${m.projectName}: ${m.title}`,
        description: m.isCompleted ? 'Completed Milestone' : 'Active Milestone / Deadline',
      })
    );

    meetingsList.forEach((mtg) =>
      items.push({
        key: `meeting-${mtg.id}`,
        date: mtg.date,
        title: `Meeting: ${mtg.title} (${mtg.projectName})`,
        startTime: mtg.time || undefined,
        description: `Project: ${mtg.projectName}`,
      })
    );

    for (let d = 1; d <= lastDay; d++) {
      const ds = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const st = resolveDayByDateStr(ds);
      if (st.statusTag !== 'OFF' && st.statusTag !== 'FUTURE') {
        items.push({
          key: `shift-${ds}`,
          date: ds,
          title: `Shift: ${st.statusLabel} (${st.checkIn}–${st.checkOut})`,
          startTime: st.checkIn !== '—' ? st.checkIn : undefined,
          endTime: st.checkOut !== '—' && st.checkOut !== 'In Progress' ? st.checkOut : undefined,
          description: st.notes,
        });
      }
    }

    return items;
  }, [monthlyTasks, milestonesList, meetingsList, lastDay, year, month, resolveDayByDateStr]);

  const handleToggleTask = async (task: DailyTask) => {
    setTogglingTaskId(task.id);
    const nextCompleted = !task.is_completed;
    try {
      const res = await fetch('/api/tasks/daily', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taskId: task.id,
          is_completed: nextCompleted,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to update task');

      setMonthlyTasks((prev) =>
        prev.map((item) =>
          item.id === task.id
            ? {
                ...item,
                is_completed: nextCompleted,
                completed_at: nextCompleted ? new Date().toISOString() : null,
              }
            : item
        )
      );
      window.dispatchEvent(new Event('archemist_tasks_updated'));
      studioToast.success(
        nextCompleted ? 'Task Completed' : 'Task Reopened',
        task.title
      );
    } catch (err: unknown) {
      studioToast.error('Update Failed', err instanceof Error ? err.message : 'Unable to update task');
    } finally {
      setTogglingTaskId(null);
    }
  };

  const handleQuickAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickTitle.trim() || !user?.id) return;
    setQuickSaving(true);
    try {
      const res = await fetch('/api/tasks/daily', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user.id,
          title: quickTitle.trim(),
          priority: quickPriority,
          task_date: selectedDateStr,
          senderId: user.id,
          senderName: user.full_name || user.email || 'Studio Member',
          senderEmail: user.email,
          linkUrl: '/calendar',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to add task');

      const mentionedNames: string[] = Array.isArray(data?.mentionResult?.notifiedNames)
        ? data.mentionResult.notifiedNames
        : [];
      studioToast.success(
        'Task Synced to Schedule',
        mentionedNames.length > 0
          ? `Added "${quickTitle.trim()}" & notified ${mentionedNames.join(', ')}.`
          : `Added "${quickTitle.trim()}" on ${formatShortDayHeader(selectedDateStr)}`
      );
      setQuickTitle('');
      setQuickMentionToken(null);
      setIsQuickAddOpen(false);
      await fetchCalendarData();
      window.dispatchEvent(new Event('archemist_tasks_updated'));
    } catch (err: unknown) {
      studioToast.error('Save Failed', err instanceof Error ? err.message : 'Unable to add task');
    } finally {
      setQuickSaving(false);
    }
  };

  const firstDayOfWeek = new Date(year, month, 1).getDay();

  // Week View dates (Sun..Sat)
  const weekDates = useMemo(() => {
    const [y, m, d] = selectedDateStr.split('-').map(Number);
    const base = new Date(y, (m || 1) - 1, d || 1);
    const sun = new Date(base.getFullYear(), base.getMonth(), base.getDate() - base.getDay());
    return Array.from({ length: 7 }).map((_, i) =>
      toYmdFromDate(new Date(sun.getFullYear(), sun.getMonth(), sun.getDate() + i))
    );
  }, [selectedDateStr]);

  const buildDayPills = (dateStr: string) => {
    const st = resolveDayByDateStr(dateStr);
    const tasks = tasksByDateMap.get(dateStr) || [];
    const ms = milestonesList.filter((m) => m.date === dateStr);
    const mtgs = meetingsList.filter((m) => m.date === dateStr);
    const pills: { id: string; text: string; dot: string; cls: string }[] = [];

    if ((filterMode === 'all' || filterMode === 'attendance') && !st.isSunday && st.statusTag !== 'FUTURE') {
      pills.push({
        id: `att-${dateStr}`,
        text: st.checkIn !== '—' ? `${st.checkIn} • ${st.statusTag}` : st.statusLabel,
        dot: st.isLate || st.statusTag === 'ABSENT' ? 'bg-amber-500' : 'bg-[#10b981]',
        cls:
          st.isLate || st.statusTag === 'ABSENT'
            ? 'bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-400/35'
            : 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-emerald-400/30',
      });
    }
    if ((filterMode === 'all' || filterMode === 'leaves') && (st.statusTag === 'LEAVE' || st.delegatedCoverage)) {
      pills.push({
        id: `lv-${dateStr}`,
        text: st.delegatedCoverage ? `Cover: ${st.delegatedCoverage.absentColleagueName}` : st.statusLabel,
        dot: 'bg-rose-500',
        cls: 'bg-rose-500/15 text-rose-800 dark:text-rose-200 border-rose-400/35',
      });
    }
    if (filterMode === 'all' || filterMode === 'milestones') {
      ms.forEach((m) =>
        pills.push({
          id: m.id,
          text: `${m.projectName}: ${m.title}`,
          dot: 'bg-[#38bdf8]',
          cls: 'bg-[#38bdf8]/15 text-sky-900 dark:text-sky-200 border-[#38bdf8]/30',
        })
      );
    }
    if (filterMode === 'all' || filterMode === 'tasks') {
      tasks.forEach((t) =>
        pills.push({
          id: t.id,
          text: `${t.is_completed ? '✓ ' : ''}${t.title}`,
          dot: t.is_completed ? 'bg-slate-400' : 'bg-[#10b981]',
          cls: t.is_completed
            ? 'bg-slate-500/10 text-slate-500 dark:text-slate-400 border-slate-400/25 line-through'
            : 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-emerald-400/30',
        })
      );
    }
    if (filterMode === 'all' || filterMode === 'meetings') {
      mtgs.forEach((m) =>
        pills.push({
          id: m.id,
          text: m.title,
          dot: 'bg-[#38bdf8]',
          cls: 'bg-[#38bdf8]/15 text-sky-900 dark:text-sky-200 border-[#38bdf8]/30',
        })
      );
    }

    const warm = st.isLate || st.statusTag === 'LEAVE' || st.statusTag === 'ABSENT' || Boolean(st.delegatedCoverage);
    const cool = pills.length > 0 && !warm;
    return { pills: pills.slice(0, 2), extraCount: Math.max(0, pills.length - 2), warm, cool };
  };

  const totalSelectedCount =
    selectedDayTasks.length +
    selectedDayMilestones.length +
    selectedDayMeetings.length +
    (selectedDayStatus.statusTag !== 'OFF' && selectedDayStatus.statusTag !== 'FUTURE' ? 1 : 0);

  return (
    <div className="glass-card-static rounded-3xl p-4 sm:p-6 space-y-5 text-slate-900 dark:text-slate-100">
      {/* HEADER */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-300/60 dark:border-slate-400/15">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#2563eb] via-[#38bdf8] to-[#10b981] text-white flex items-center justify-center font-bold shadow-[0_0_16px_rgba(56,189,248,0.3)] shrink-0">
            <CalendarIcon className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg font-black text-slate-900 dark:text-white tracking-tight">
                My Attendance &amp; Shift Schedule
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-[#38bdf8]/15 text-[#0284c7] dark:text-[#38bdf8] border border-[#38bdf8]/30 uppercase">
                09:30 AM – 06:30 PM ({monthMetrics.presentCount}/{monthMetrics.totalWorkdaysPassed} Present)
              </span>
              {isUserOnline && (
                <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-black bg-[#10b981] text-white flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
                  <span>ONLINE</span>
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-0.5">
              Live clock: {liveIST.timeStr} IST &bull; Select any day to inspect punches, tasks &amp; coverage
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setIsSyncModalOpen(true)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold skeuo-btn border flex items-center gap-1.5 cursor-pointer transition-all ${
              isSynced
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-400/45 shadow-[0_0_16px_rgba(16,185,129,0.28)]'
                : 'bg-gradient-to-r from-[#2563eb] via-[#0ea5e9] to-[#10b981] text-white border-white/25'
            }`}
          >
            {isSynced ? (
              <>
                <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_10px_#10b981] animate-pulse" />
                <Check className="w-3.5 h-3.5" />
                <span>✓ Tasks &amp; Calendar Synced</span>
              </>
            ) : (
              <>
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Sync to Google Calendar</span>
              </>
            )}
          </button>
          {onOpenDailyTasks && (
            <button
              type="button"
              onClick={onOpenDailyTasks}
              className="px-3 py-1.5 rounded-xl text-xs font-bold skeuo-btn bg-white/80 dark:bg-slate-800/80 text-slate-800 dark:text-slate-200 border border-slate-300/60 dark:border-slate-400/20 flex items-center gap-1.5 cursor-pointer"
            >
              <ListTodo className="w-3.5 h-3.5 text-[#10b981]" />
              <span>Tasks Sheet</span>
            </button>
          )}
          {onOpenLeaveModal && (
            <button
              type="button"
              onClick={onOpenLeaveModal}
              className="px-3 py-1.5 rounded-xl text-xs font-bold skeuo-btn bg-white/80 dark:bg-slate-800/80 text-slate-800 dark:text-slate-200 border border-slate-300/60 dark:border-slate-400/20 cursor-pointer"
            >
              Apply Leave
            </button>
          )}
        </div>
      </div>

      {/* TOP CONTROL BAR */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <MonthYearSelector
            year={year}
            monthIndex={month}
            onChange={(ny, nm) => setCurrentDate(new Date(ny, nm, 1))}
          />

          <div className="inline-flex items-center gap-1 skeuo-well p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setCurrentDate(new Date(year, month - 1, 1))}
              className="p-1.5 rounded-lg hover:bg-white/80 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setCurrentDate(new Date());
                setSelectedDateStr(getISTNow().dateStr);
              }}
              className="px-2.5 py-1 rounded-lg text-xs font-bold text-slate-800 dark:text-white hover:bg-white/80 dark:hover:bg-slate-800 cursor-pointer"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => setCurrentDate(new Date(year, month + 1, 1))}
              className="p-1.5 rounded-lg hover:bg-white/80 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                { id: 'all', label: 'All Events' },
                { id: 'attendance', label: 'Attendance & Shifts' },
                { id: 'tasks', label: 'Tasks' },
                { id: 'leaves', label: 'Leaves' },
                { id: 'milestones', label: 'Project Deadlines & Milestones' },
                { id: 'meetings', label: 'Meetings' },
              ] as { id: PersonalFilterMode; label: string }[]
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilterMode(f.id)}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                  filterMode === f.id
                    ? 'bg-[#053229] text-white dark:bg-[#38bdf8]/20 dark:border dark:border-[#38bdf8]/40'
                    : 'skeuo-well text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="inline-flex items-center p-1 rounded-full glass-pill-nav self-start xl:self-auto shrink-0">
          {(['month', 'week', 'list'] as PersonalViewMode[]).map((vm) => (
            <button
              key={vm}
              type="button"
              onClick={() => setViewMode(vm)}
              className={`px-3.5 py-1 rounded-full text-xs font-bold capitalize transition-all cursor-pointer ${
                viewMode === vm
                  ? 'bg-white text-[#053229] shadow-xs dark:bg-[#38bdf8]/20 dark:text-white dark:border dark:border-[#38bdf8]/40'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {vm}
            </button>
          ))}
        </div>
      </div>

      {/* 70% / 30% MASTER-DETAIL SPLIT WORKSPACE */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT PANE (~70%) */}
        <div className="xl:col-span-8 glass-card-static rounded-2xl overflow-hidden">
          {viewMode === 'month' && (
            <>
              <div className="grid grid-cols-7 border-b border-slate-300/60 dark:border-slate-400/15 bg-slate-100/70 dark:bg-slate-900/60 text-center font-mono text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300 py-2">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, idx) => (
                  <div key={d} className={idx === 0 ? 'text-rose-600 dark:text-rose-400 font-black' : ''}>
                    {d}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1 p-1.5 bg-slate-200/35 dark:bg-[#040711]/55">
                {Array.from({ length: firstDayOfWeek }).map((_, idx) => (
                  <div key={`b-${idx}`} className="min-h-[96px] rounded-xl bg-slate-900/5 dark:bg-slate-900/20 opacity-25" />
                ))}

                {Array.from({ length: lastDay }).map((_, idx) => {
                  const dayNum = idx + 1;
                  const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
                  const { pills, extraCount, warm, cool } = buildDayPills(dateStr);
                  const isToday = dateStr === todayStr;
                  const isSelected = dateStr === selectedDateStr;

                  return (
                    <button
                      key={dateStr}
                      type="button"
                      onClick={() => setSelectedDateStr(dateStr)}
                      className={`min-h-[98px] p-1.5 rounded-xl text-left flex flex-col justify-between transition-all cursor-pointer border ${
                        isSelected
                          ? 'bg-sky-500/15 dark:bg-[#38bdf8]/15 border-[#38bdf8] ring-2 ring-[#38bdf8]/65 shadow-[0_0_18px_rgba(56,189,248,0.28)] z-10'
                          : warm
                          ? 'bg-amber-500/12 border-amber-400/30 hover:bg-amber-500/18'
                          : cool
                          ? 'bg-[#38bdf8]/10 border-[#38bdf8]/25 hover:bg-[#38bdf8]/15'
                          : 'bg-white/65 dark:bg-slate-900/45 border-slate-300/40 dark:border-slate-400/10 hover:bg-white/85 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex items-center justify-between w-full">
                        <span
                          className={`text-xs font-mono font-black w-6 h-6 rounded-full flex items-center justify-center ${
                            isToday
                              ? 'bg-gradient-to-br from-[#2563eb] to-[#10b981] text-white'
                              : isSelected
                              ? 'text-[#053229] dark:text-[#38bdf8]'
                              : 'text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {dayNum}
                        </span>
                        {extraCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-slate-900/10 dark:bg-slate-800 text-slate-700 dark:text-[#38bdf8]">
                            +{extraCount} more
                          </span>
                        )}
                      </div>

                      <div className="space-y-1 mt-1 w-full overflow-hidden">
                        {pills.map((p) => (
                          <div
                            key={p.id}
                            className={`px-1.5 py-0.5 rounded-md text-[9px] font-semibold border flex items-center gap-1 truncate ${p.cls}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${p.dot}`} />
                            <span className="truncate">{p.text}</span>
                          </div>
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {viewMode === 'week' && (
            <div className="p-4 grid grid-cols-1 sm:grid-cols-7 gap-2">
              {weekDates.map((ds) => {
                const st = resolveDayByDateStr(ds);
                const isSelected = ds === selectedDateStr;
                return (
                  <button
                    key={ds}
                    type="button"
                    onClick={() => handleSelectDate(ds)}
                    className={`min-h-[210px] p-2.5 rounded-2xl border text-left flex flex-col justify-between gap-2 transition-all cursor-pointer ${
                      isSelected ? 'glass-card border-[#38bdf8] ring-2 ring-[#38bdf8]/60' : 'glass-card'
                    }`}
                  >
                    <div className="text-xs font-mono font-black text-slate-900 dark:text-white border-b border-slate-300/40 dark:border-slate-400/15 pb-1">
                      {formatShortDayHeader(ds)}
                    </div>
                    <div className="text-[10px] font-mono text-slate-600 dark:text-slate-300 space-y-1">
                      <div className="font-bold text-[#10b981]">{st.statusTag}</div>
                      <div>In: {st.checkIn}</div>
                      <div>Out: {st.checkOut}</div>
                      <div>{(tasksByDateMap.get(ds) || []).length} tasks</div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {viewMode === 'list' && (
            <div className="p-4 space-y-2 max-h-[520px] overflow-y-auto">
              {Array.from({ length: lastDay }).map((_, idx) => {
                const ds = `${year}-${String(month + 1).padStart(2, '0')}-${String(idx + 1).padStart(2, '0')}`;
                const st = resolveDayByDateStr(ds);
                return (
                  <button
                    key={ds}
                    type="button"
                    onClick={() => setSelectedDateStr(ds)}
                    className={`w-full text-left p-3 rounded-xl border flex items-center justify-between cursor-pointer ${
                      ds === selectedDateStr ? 'glass-card border-[#38bdf8] ring-1 ring-[#38bdf8]' : 'glass-card'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-bold text-slate-900 dark:text-white">
                        {formatShortDayHeader(ds)}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {st.statusLabel} &bull; In: {st.checkIn} &bull; Out: {st.checkOut}
                      </div>
                    </div>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${st.badgeBg}`}>
                      {st.statusTag}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* RIGHT PANE (~30% STICKY INSPECTOR + THIS WEEK WORKLOAD CHART) */}
        <div className="xl:col-span-4 space-y-4 sticky top-4">
          <div className="glass-card-static rounded-2xl p-4 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-300/60 dark:border-slate-400/15 pb-3">
              <div>
                <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-[#38bdf8] font-bold">
                  Selected Day Agenda
                </div>
                <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <span>{formatShortDayHeader(selectedDateStr)}</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[#38bdf8]/15 text-[#0284c7] dark:text-[#38bdf8] border border-[#38bdf8]/30">
                    {totalSelectedCount}
                  </span>
                </h3>
              </div>

              <div className="inline-flex items-center gap-1 skeuo-well p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => handleSelectDate(shiftYmd(selectedDateStr, -1))}
                  className="p-1.5 rounded-lg hover:bg-white/80 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectDate(shiftYmd(selectedDateStr, 1))}
                  className="p-1.5 rounded-lg hover:bg-white/80 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {loading ? (
              <div className="py-6 text-center text-xs font-mono text-slate-500">Synchronizing shift logs...</div>
            ) : (
              <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1">
                {/* Attendance & Shift Card */}
                <div className="glass-card rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-[#38bdf8]" />
                      Shift Log
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${selectedDayStatus.badgeBg}`}>
                        {selectedDayStatus.checkIn} {selectedDayStatus.isOnlineNow ? '- Online Now' : selectedDayStatus.statusLabel}
                      </span>
                      {selectedDayStatus.statusTag !== 'OFF' && selectedDayStatus.statusTag !== 'FUTURE' && (
                        <a
                          href={buildGoogleCalendarUrl({
                            title: `Shift: ${selectedDayStatus.statusLabel}`,
                            date: selectedDateStr,
                            startTime:
                              selectedDayStatus.checkIn !== '—' ? selectedDayStatus.checkIn : undefined,
                            endTime:
                              selectedDayStatus.checkOut !== '—' &&
                              selectedDayStatus.checkOut !== 'In Progress'
                                ? selectedDayStatus.checkOut
                                : undefined,
                            description: selectedDayStatus.notes,
                          })}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded skeuo-well text-[9px] font-mono font-bold text-[#0284c7] dark:text-[#38bdf8] hover:underline"
                          title="Add shift log to Google Calendar"
                        >
                          <span>GCal</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11px] font-mono text-slate-600 dark:text-slate-300">
                    <div className="p-2 rounded-lg skeuo-well">
                      In: <strong className="text-slate-900 dark:text-white">{selectedDayStatus.checkIn}</strong>
                    </div>
                    <div className="p-2 rounded-lg skeuo-well">
                      Out: <strong className="text-slate-900 dark:text-white">{selectedDayStatus.checkOut}</strong>
                    </div>
                  </div>
                  <div className="space-y-1 text-[10px] font-mono text-slate-500 dark:text-slate-400">
                    <div className="flex justify-between">
                      <span>9h Shift Progress</span>
                      <span className="font-bold text-[#10b981]">{selectedDayProgress.durationFormatted}</span>
                    </div>
                    <div className="h-1.5 rounded-full skeuo-well overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#38bdf8] to-[#10b981]"
                        style={{ width: `${selectedDayProgress.progressPercent}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Delegated Coverage */}
                {selectedDayStatus.delegatedCoverage && (
                  <div className="glass-card rounded-xl p-3 border border-sky-400/35 space-y-1 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Shield className="w-3.5 h-3.5 text-[#38bdf8]" />
                        Covering: {selectedDayStatus.delegatedCoverage.absentColleagueName}
                      </span>
                      <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-[#38bdf8]/15 text-[#38bdf8]">
                        {selectedDayStatus.delegatedCoverage.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {selectedDayStatus.delegatedCoverage.delegationNotes}
                    </p>
                  </div>
                )}

                {/* Milestones & Meetings */}
                {selectedDayMilestones.map((m) => (
                  <div key={m.id} className="glass-card rounded-xl p-3 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 dark:text-white truncate">{m.projectName}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{m.title}</div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-bold ${m.isCompleted ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300' : 'bg-amber-500/20 text-amber-800 dark:text-amber-300'}`}>
                        {m.isCompleted ? 'On Track' : 'Deadline'}
                      </span>
                      <a
                        href={buildGoogleCalendarUrl({
                          title: `${m.projectName}: ${m.title}`,
                          date: m.date,
                          description: m.isCompleted ? 'Milestone On Track' : 'Milestone Deadline',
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

                {selectedDayMeetings.map((mtg) => (
                  <div key={mtg.id} className="glass-card rounded-xl p-3 text-xs space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 min-w-0">
                        <Briefcase className="w-3.5 h-3.5 text-[#38bdf8] shrink-0" />
                        <span className="truncate">{mtg.title}</span>
                      </div>
                      <a
                        href={buildGoogleCalendarUrl({
                          title: `Meeting: ${mtg.title}`,
                          date: mtg.date,
                          startTime: mtg.time,
                          description: `Project: ${mtg.projectName}`,
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded skeuo-well text-[9px] font-mono font-bold text-[#0284c7] dark:text-[#38bdf8] hover:underline shrink-0"
                      >
                        <span>GCal</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {mtg.projectName} {mtg.time ? `• ${mtg.time}` : ''}
                    </div>
                  </div>
                ))}

                {/* Daily Tasks (Interactive Toggle + GCal Sync Link) */}
                {selectedDayTasks.map((t) => (
                  <div key={t.id} className="glass-card rounded-xl p-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <button
                        type="button"
                        disabled={togglingTaskId === t.id}
                        onClick={() => handleToggleTask(t)}
                        className="shrink-0 text-slate-400 hover:text-emerald-600 cursor-pointer disabled:opacity-50"
                        title={t.is_completed ? 'Mark task pending' : 'Mark task complete'}
                      >
                        {togglingTaskId === t.id ? (
                          <Loader2 className="w-4 h-4 animate-spin text-[#38bdf8]" />
                        ) : t.is_completed ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                        ) : (
                          <Circle className="w-4 h-4" />
                        )}
                      </button>
                      <span className={`truncate font-medium ${t.is_completed ? 'line-through text-slate-400' : 'text-slate-900 dark:text-white'}`}>
                        {t.title}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[9px] font-mono px-1.5 py-0.5 rounded skeuo-well text-slate-700 dark:text-slate-300">
                        {t.priority}
                      </span>
                      <a
                        href={buildGoogleCalendarUrl({
                          title: `[Task] ${t.title}`,
                          date: t.task_date,
                          description: `Priority: ${t.priority} | Synced from My Schedule`,
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded skeuo-well text-[9px] font-mono font-bold text-[#0284c7] dark:text-[#38bdf8] hover:underline"
                        title="Sync this task directly to Google Calendar"
                      >
                        <span>GCal</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    </div>
                  </div>
                ))}

                {selectedDayStatus.tasksMissingWarning && (
                  <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-400/35 text-[11px] text-amber-800 dark:text-amber-200 flex items-center gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>0 daily tasks logged on this workday.</span>
                  </div>
                )}

                {selectedDayTasks.length === 0 &&
                  selectedDayMilestones.length === 0 &&
                  selectedDayMeetings.length === 0 &&
                  selectedDayStatus.statusTag === 'FUTURE' && (
                    <div className="p-3 rounded-xl skeuo-well text-center text-xs text-slate-500 dark:text-slate-400 flex items-center justify-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-[#10b981]" />
                      <span>Upcoming studio workday</span>
                    </div>
                  )}
              </div>
            )}

            {/* Inline Quick-Add Task */}
            {!isQuickAddOpen ? (
              <button
                type="button"
                onClick={() => setIsQuickAddOpen(true)}
                className="w-full py-2 px-3 rounded-xl text-xs font-bold skeuo-well text-slate-700 dark:text-[#38bdf8] flex items-center justify-center gap-1.5 cursor-pointer border border-dashed border-slate-400/40"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add task on {formatShortDayHeader(selectedDateStr)}</span>
              </button>
            ) : (
              <form onSubmit={handleQuickAddTask} className="p-3 rounded-xl skeuo-well space-y-2 relative">
                <div className="relative">
                  <MentionSuggestionPopover
                    query={quickMentionToken ? quickMentionToken.query : null}
                    profiles={teamProfiles}
                    onSelect={(profile) => {
                      if (!quickMentionToken) return;
                      const { nextValue, nextCursor } = insertMentionIntoText(
                        quickTitle,
                        quickMentionToken,
                        profile
                      );
                      setQuickTitle(nextValue);
                      setQuickMentionToken(null);
                      window.setTimeout(() => {
                        quickTaskInputRef.current?.focus();
                        quickTaskInputRef.current?.setSelectionRange(nextCursor, nextCursor);
                      }, 0);
                    }}
                  />
                  <input
                    ref={quickTaskInputRef}
                    type="text"
                    required
                    value={quickTitle}
                    onChange={(e) => {
                      const val = e.target.value;
                      setQuickTitle(val);
                      setQuickMentionToken(getActiveMentionToken(val, e.target.selectionStart));
                    }}
                    onClick={(e) =>
                      setQuickMentionToken(
                        getActiveMentionToken(e.currentTarget.value, e.currentTarget.selectionStart)
                      )
                    }
                    placeholder="Task title (type @ to mention a teammate)..."
                    className="w-full px-3 py-1.5 rounded-lg bg-white/85 dark:bg-slate-900/75 border border-slate-300/60 dark:border-slate-400/20 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-[#38bdf8]"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={quickPriority}
                    onChange={(e) => setQuickPriority(e.target.value as 'Normal' | 'High' | 'Urgent')}
                    className="flex-1 px-2 py-1.5 rounded-lg bg-white/85 dark:bg-slate-900/75 border border-slate-300/60 dark:border-slate-400/20 text-xs text-slate-900 dark:text-white"
                  >
                    <option value="Normal">Normal</option>
                    <option value="High">High</option>
                    <option value="Urgent">Urgent</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setIsQuickAddOpen(false)}
                    className="px-2.5 py-1.5 text-xs text-slate-500 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={quickSaving}
                    className="px-3 py-1.5 rounded-lg text-xs font-bold skeuo-btn bg-[#053229] text-white dark:bg-[#38bdf8]/25 dark:border dark:border-[#38bdf8]/40 flex items-center gap-1 cursor-pointer"
                  >
                    <Send className="w-3 h-3" />
                    <span>{quickSaving ? '...' : 'Save'}</span>
                  </button>
                </div>
              </form>
            )}
          </div>

          <ThisWeekWorkloadChart
            days={weekDaysInput}
            onSelectDate={handleSelectDate}
            subtitle="Personal shift & task activity"
          />
        </div>
      </div>

      {/* Policy Footer */}
      <div className="p-3 rounded-2xl glass-card flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300">
        <Sparkles className="w-4 h-4 text-[#38bdf8] shrink-0 mt-0.5" />
        <div>
          <strong>First Login = Check-In &bull; Last Logout = Check-Out.</strong> Only if you log out in between sessions for more than <strong>3.5 hours (&gt; 210 mins)</strong> is the workday marked Half Day.
        </div>
      </div>

      {/* Personal Google Calendar & Tasks Sync Modal */}
      <GoogleCalendarSyncModal
        isOpen={isSyncModalOpen}
        onClose={() => setIsSyncModalOpen(false)}
        userId={user?.id}
        events={personalSyncEventsPayload}
        lastSyncedAt={lastSyncedAt}
        onSyncCompleted={(summary) => {
          setIsSynced(true);
          setLastSyncedAt(summary.syncedAt);
        }}
      />
    </div>
  );
}
