'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { createClient } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';
import { studioToast } from '@/lib/toast';
import {
  Clock,
  ListTodo,
  Sparkles,
  Plus,
  Send,
} from 'lucide-react';
import { extractDelegationInfo, getCleanReason } from '@/lib/delegationUtils';
import { isApprovedLeaveStatus } from '@/lib/leaveWorkflow';
import type { DailyTask } from '@/app/api/tasks/daily/route';
import type { ProjectExtendedDetails } from '@/app/api/project-details/route';
import {
  extractMeetingAttendeeEmails,
  formatMeetingTimeRange,
  MEETING_MODE_OPTIONS,
  MeetingMode,
  parseMeetingTimeRange,
  ProjectMeetingItem,
  ProjectMilestoneItem,
} from '@/lib/projectMilestones';
import TimePicker12h from '@/components/TimePicker12h';
import {
  getProjectHighlights,
  mergeServerProjectHighlights,
  ProjectHighlightMap,
} from '@/lib/projectHighlights';
import {
  getISTNow,
  formatISTTime,
  evaluateShiftClockIn,
  calculateShiftProgress,
  SHIFT_CONFIG,
} from '@/lib/shiftGovernance';
import {
  ThisWeekWorkloadChart,
  formatShortDayHeader,
  getMondayWeekDates,
  shiftYmd,
} from '@/components/calendar/CalendarWorkspacePrimitives';
import AppleCalendarWorkspace, {
  UnifiedCalendarEvent,
} from '@/components/calendar/AppleCalendarWorkspace';
import GoogleCalendarSyncModal, {
  GoogleSyncEventItem,
} from '@/components/calendar/GoogleCalendarSyncModal';
import {
  canManageCeoTokens,
  hasScheduledAccessToJayesh,
  isJayeshCeoActor,
  referencesJayeshCeo,
  type CeoMeetingTokenRecord,
} from '@/lib/ceoTokens';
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

interface EmployeePersonalCalendarProps {
  initialDate?: Date;
  onOpenDailyTasks?: () => void;
  onOpenLeaveModal?: () => void;
  controlledScope?: 'my_schedule' | 'all_studio';
  onScopeChange?: (scope: 'my_schedule' | 'all_studio') => void;
}

interface PersonalMeetingItem {
  id: string;
  rawId: string;
  date: string;
  time?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  projectId: string;
  projectName: string;
  title: string;
  notes?: string | null;
  meetingLink?: string | null;
  meetingMode?: MeetingMode | null;
  meetingLocation?: string | null;
  reminderMinutes?: number | null;
  attendeeEmails?: string[];
  attendeeIds?: string[];
  rsvpByUser?: Record<string, 'accepted' | 'maybe' | 'declined'>;
  createdById?: string | null;
}

export default function EmployeePersonalCalendar({
  initialDate = new Date(),
  onOpenDailyTasks,
  onOpenLeaveModal,
  controlledScope,
  onScopeChange,
}: EmployeePersonalCalendarProps) {
  const { user, onlineUserIds } = useAuth();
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
  const [visibilityScope, setVisibilityScope] = useState<'my_schedule' | 'all_studio'>('my_schedule');
  const activeScope = controlledScope ?? visibilityScope;
  const handleScopeChange = (next: 'my_schedule' | 'all_studio') => {
    if (onScopeChange) {
      onScopeChange(next);
    } else {
      setVisibilityScope(next);
    }
  };

  // Data states
  const [loginHistory, setLoginHistory] = useState<{ event_type: string; created_at: string }[]>([]);
  const [dbAttendanceRecords, setDbAttendanceRecords] = useState<
    Record<
      string,
      {
        work_date: string;
        check_in?: string | null;
        check_out?: string | null;
        clock_in?: string | null;
        clock_out?: string | null;
        status?: string | null;
        is_late?: boolean;
      }
    >
  >({});
  const [approvedLeaves, setApprovedLeaves] = useState<
    Array<{ id: string; start_date: string; end_date: string; status: string; leave_type?: string }>
  >([]);
  const [delegatedCoverages, setDelegatedCoverages] = useState<DelegatedCoverageItem[]>([]);
  const [monthlyTasks, setMonthlyTasks] = useState<DailyTask[]>([]);
  const [scrumTasksList, setScrumTasksList] = useState<
    Array<{
      id: string;
      project_id: string;
      phase_key: string;
      title: string;
      description?: string | null;
      status: string;
      priority: string;
      assignee_id?: string | null;
      assignee_name?: string | null;
      blocker_reason?: string | null;
      due_date: string;
    }>
  >([]);
  const [milestonesList, setMilestonesList] = useState<
    { id: string; date: string; projectId?: string; projectName: string; title: string; isCompleted: boolean }[]
  >([]);
  const [meetingsList, setMeetingsList] = useState<PersonalMeetingItem[]>([]);
  const [ceoTokensList, setCeoTokensList] = useState<CeoMeetingTokenRecord[]>([]);
  const [projectsList, setProjectsList] = useState<Array<{ id: string; name: string }>>([]);
  const [projectDetailsMap, setProjectDetailsMap] = useState<Record<string, ProjectExtendedDetails>>({});
  const [projectHighlights, setProjectHighlights] = useState<ProjectHighlightMap>(() => getProjectHighlights());
  const [isUserOnline, setIsUserOnline] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);

  // Inline Quick-Add Composer in Right Inspector
  const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);
  const [quickAddType, setQuickAddType] = useState<'task' | 'meeting' | 'sprint'>('task');
  const [quickTitle, setQuickTitle] = useState('');
  const [quickPriority, setQuickPriority] = useState<'Normal' | 'High' | 'Urgent'>('Normal');
  const [quickProjectId, setQuickProjectId] = useState('');
  const [quickStartTime, setQuickStartTime] = useState('10:00');
  const [quickEndTime, setQuickEndTime] = useState('11:00');
  const [quickReminderMinutes, setQuickReminderMinutes] = useState<number>(15);
  const [quickMeetingNotes, setQuickMeetingNotes] = useState('');
  const [quickMeetingLink, setQuickMeetingLink] = useState('');
  const [quickMeetingMode, setQuickMeetingMode] = useState<MeetingMode>('in_office');
  const [quickMeetingLocation, setQuickMeetingLocation] = useState('');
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
  const windowStartStr = shiftYmd(startOfMonthStr, -7);
  const windowEndStr = shiftYmd(endOfMonthStr, 7);

  // Fetch all calendar dependencies for the active user
  const activeUserId = user?.id;
  const fetchCalendarData = useCallback(async () => {
    if (!activeUserId) return;
    setLoading(true);
    try {
      const fetchLoginHistoryAll = async () => {
        const PAGE_SIZE = 1000;
        const rows: { event_type: string; created_at: string }[] = [];
        for (let p = 0; p < 5; p += 1) {
          const from = p * PAGE_SIZE;
          const { data: batch } = await supabase
            .from('user_login_history')
            .select('event_type, created_at')
            .eq('user_id', activeUserId)
            .gte('created_at', `${windowStartStr}T00:00:00Z`)
            .lte('created_at', `${windowEndStr}T23:59:59Z`)
            .order('created_at', { ascending: true })
            .range(from, from + PAGE_SIZE - 1);
          const list = (batch || []) as { event_type: string; created_at: string }[];
          rows.push(...list);
          if (list.length < PAGE_SIZE) break;
        }
        return { data: rows };
      };

      const [attRes, authRes, sessionRes, myLeavesRes, allLeavesRes, tasksRes, detailsRes, projRes, profilesRes, ceoTokenRes, scrumRes] =
        await Promise.all([
          supabase
            .from('attendance_records')
            .select('*')
            .eq('user_id', activeUserId)
            .gte('work_date', windowStartStr)
            .lte('work_date', windowEndStr),
          fetchLoginHistoryAll(),
          supabase
            .from('user_session_logs')
            .select('id, session_status')
            .eq('user_id', activeUserId)
            .eq('work_date', todayStr)
            .in('session_status', ['ONLINE', 'ACTIVE'])
            .limit(1)
            .maybeSingle(),
          supabase
            .from('leave_requests')
            .select('*')
            .eq('user_id', activeUserId)
            .in('status', ['approved', 'hr_verified', 'pending'])
            .lte('start_date', windowEndStr)
            .gte('end_date', windowStartStr),
          supabase
            .from('leave_requests')
            .select(
              'id, user_id, leave_type, start_date, end_date, days_count, reason, status, created_at, user:user_profiles!leave_requests_user_id_fkey(full_name, department, designation, email)'
            )
            .lte('start_date', windowEndStr)
            .gte('end_date', windowStartStr),
          fetch(`/api/tasks/daily?userId=${activeUserId}&range=all`)
            .then((r) => r.json())
            .catch(() => null),
          fetch('/api/project-details').then((r) => r.json()).catch(() => null),
          supabase.from('projects').select('id, project_name, name, status, deadline'),
          supabase
            .from('user_profiles')
            .select('id, full_name, email, department')
            .order('full_name', { ascending: true }),
          fetch('/api/ceo-tokens', { cache: 'no-store' })
            .then((r) => r.json())
            .catch(() => null),
          supabase
            .from('scrum_tasks')
            .select('id, project_id, phase_key, title, description, status, priority, assignee_id, assignee_name, blocker_reason, due_date')
            .gte('due_date', windowStartStr)
            .lte('due_date', windowEndStr),
        ]);

      if (!scrumRes.error && Array.isArray(scrumRes.data)) {
        setScrumTasksList(scrumRes.data);
      } else {
        setScrumTasksList([]);
      }

      if (profilesRes.data) {
        setTeamProfiles(profilesRes.data as MentionProfileOption[]);
      }

      const attMap: Record<
        string,
        {
          work_date: string;
          check_in?: string | null;
          check_out?: string | null;
          clock_in?: string | null;
          clock_out?: string | null;
          status?: string | null;
          is_late?: boolean;
        }
      > = {};
      (
        (attRes.data || []) as Array<{
          work_date: string;
          check_in?: string | null;
          check_out?: string | null;
          clock_in?: string | null;
          clock_out?: string | null;
          status?: string | null;
          is_late?: boolean;
        }>
      ).forEach((r) => {
        attMap[r.work_date] = r;
      });
      setDbAttendanceRecords(attMap);
      setLoginHistory(authRes.data || []);
      setIsUserOnline(Boolean(sessionRes.data));
      setApprovedLeaves(
        (myLeavesRes.data || []) as Array<{
          id: string;
          start_date: string;
          end_date: string;
          status: string;
          leave_type?: string;
        }>
      );

      const coverages: DelegatedCoverageItem[] = [];
      interface RawAllLeaveRow {
        id: string;
        leave_type: string;
        start_date: string;
        end_date: string;
        days_count: number;
        reason?: string | null;
        status: string;
        user?: {
          full_name?: string;
          email?: string;
          department?: string;
          designation?: string;
        } | null;
      }
      ((allLeavesRes.data || []) as RawAllLeaveRow[]).forEach((item) => {
        const info = extractDelegationInfo(item);
        if (
          info.delegated_to_id === activeUserId &&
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
      });
      setDelegatedCoverages(coverages);

      if (tasksRes?.success && Array.isArray(tasksRes.tasks)) {
        setMonthlyTasks(tasksRes.tasks as DailyTask[]);
      } else {
        const fallback = await supabase
          .from('daily_tasks')
          .select('*')
          .eq('user_id', activeUserId)
          .gte('task_date', windowStartStr)
          .lte('task_date', windowEndStr)
          .order('created_at', { ascending: true });
        setMonthlyTasks((fallback.data || []) as DailyTask[]);
      }

      const ms: { id: string; date: string; projectId?: string; projectName: string; title: string; isCompleted: boolean }[] = [];
      const mtgs: PersonalMeetingItem[] = [];
      const seenDeadlineProjectIds = new Set<string>();
      const allDetailsMap = (detailsRes?.success && detailsRes.allDetails
        ? detailsRes.allDetails
        : {}) as Record<string, ProjectExtendedDetails>;

      if (detailsRes?.success && detailsRes.allDetails) {
        setProjectDetailsMap(allDetailsMap);
        setProjectHighlights(mergeServerProjectHighlights(allDetailsMap));

        Object.entries(allDetailsMap).forEach(([pid, det]) => {
          const pName = det.project_name || `Project ${pid.slice(0, 6)}`;
          if (det.project_deadline && /^\d{4}-\d{2}-\d{2}$/.test(det.project_deadline)) {
            seenDeadlineProjectIds.add(pid);
            ms.push({
              id: `proj-deadline-${pid}`,
              date: det.project_deadline,
              projectId: pid,
              projectName: pName,
              title: 'Project Target Deadline',
              isCompleted: false,
            });
          }

          (det.milestones || []).forEach((m: ProjectMilestoneItem) => {
            if (!m.review_date) return;
            ms.push({
              id: `${pid}-${m.id}`,
              date: m.review_date,
              projectId: pid,
              projectName: pName,
              title: m.title,
              isCompleted: Boolean(m.is_completed),
            });
          });

          (det.scheduled_meetings || []).forEach((mtg: ProjectMeetingItem) => {
            if (!mtg.meeting_date) return;
            const combinedEmails = extractMeetingAttendeeEmails(
              mtg.attendees,
              mtg.attendee_emails
            );
            const parsedRange = parseMeetingTimeRange(mtg.meeting_time);
            const startVal = parsedRange.startTime || mtg.meeting_time || mtg.start_at || null;
            const endVal = mtg.end_time || parsedRange.endTime || mtg.end_at || null;
            mtgs.push({
              id: `${pid}-${mtg.id}`,
              rawId: mtg.id,
              date: mtg.meeting_date,
              time: formatMeetingTimeRange(startVal, endVal) || null,
              startTime: startVal,
              endTime: endVal,
              projectId: pid,
              projectName: pName,
              title: mtg.title,
              notes: mtg.notes || null,
              meetingLink: mtg.meeting_link || null,
              meetingMode: mtg.meeting_mode || null,
              meetingLocation: mtg.meeting_location || null,
              reminderMinutes: mtg.reminder_minutes ?? 15,
              attendeeEmails: combinedEmails,
              attendeeIds: mtg.attendee_ids || [],
              rsvpByUser: mtg.rsvp_by_user || {},
              createdById: mtg.created_by_id || null,
            });
          });
        });
      }

      if (projRes.data && projRes.data.length > 0) {
        const projRows = projRes.data as Array<{
          id: string;
          project_name?: string | null;
          name?: string | null;
          status?: string | null;
          deadline?: string | null;
        }>;
        setProjectsList(
          projRows.map((p) => ({
            id: p.id,
            name:
              allDetailsMap[p.id]?.project_name ||
              p.project_name ||
              p.name ||
              `Project ${String(p.id).slice(0, 6)}`,
          }))
        );
        projRows
          .filter(
            (p) =>
              p.deadline &&
              !seenDeadlineProjectIds.has(p.id) &&
              /^\d{4}-\d{2}-\d{2}/.test(String(p.deadline))
          )
          .forEach((p) => {
            ms.push({
              id: `proj-deadline-${p.id}`,
              date: String(p.deadline).slice(0, 10),
              projectId: p.id,
              projectName: p.project_name || p.name || `Project ${String(p.id).slice(0, 6)}`,
              title: `Commission Target Deadline (${p.status || 'Active'})`,
              isCompleted: String(p.status || '').toLowerCase().includes('complet'),
            });
          });
      }
      const tokenPool: CeoMeetingTokenRecord[] = Array.isArray(ceoTokenRes?.allTokens)
        ? (ceoTokenRes.allTokens as CeoMeetingTokenRecord[])
        : Array.isArray(ceoTokenRes?.myTokens)
        ? (ceoTokenRes.myTokens as CeoMeetingTokenRecord[])
        : [];
      setCeoTokensList(tokenPool);

      const viewerIsJayeshCeo = isJayeshCeoActor({
        id: user?.id,
        email: user?.email,
        full_name: user?.full_name,
        department: user?.department,
        role_title: user?.role_title,
        designation: user?.designation,
      });

      tokenPool.forEach((tok) => {
        if ((tok.status !== 'SCHEDULED' && tok.status !== 'IN_PROGRESS') || !tok.scheduled_date) {
          return;
        }
        const canSeeOnPersonal = viewerIsJayeshCeo || tok.requester_id === activeUserId;
        if (!canSeeOnPersonal) return;

        mtgs.push({
          id: `ceo-tok-${tok.id}`,
          rawId: tok.id,
          date: String(tok.scheduled_date).slice(0, 10),
          time:
            formatMeetingTimeRange(tok.scheduled_start_time, tok.scheduled_end_time) || null,
          startTime: tok.scheduled_start_time || null,
          endTime: tok.scheduled_end_time || null,
          projectId: tok.project_id || 'ceo-token',
          projectName: tok.project_name || 'Jayesh Sir (CEO) Token',
          title: `👑 CEO Token ${tok.token_code}: ${tok.title}${viewerIsJayeshCeo ? ` (${tok.requester_name})` : ''}`,
          notes: tok.ceo_notes || tok.agenda || null,
          meetingLink:
            tok.meeting_mode === 'online' ? tok.scheduled_location_or_link || null : null,
          meetingMode: tok.meeting_mode || 'in_office',
          meetingLocation: tok.scheduled_location_or_link || 'Jayesh Sir Cabin',
          reminderMinutes: 15,
          attendeeEmails: tok.requester_email ? [tok.requester_email] : [],
          attendeeIds: [tok.requester_id],
          rsvpByUser: {},
          createdById: tok.assigned_by || tok.requester_id,
        });
      });

      setMilestonesList(ms);
      setMeetingsList(mtgs);
    } catch (err) {
      console.warn('Failed to load employee personal calendar data:', err);
    } finally {
      setLoading(false);
    }
  }, [activeUserId, windowStartStr, windowEndStr, todayStr, supabase]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchCalendarData();
    }, 0);
    return () => window.clearTimeout(timer);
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
    const onCeoTokensUpdated = () => fetchCalendarData();
    window.addEventListener('archemist_tasks_updated', onTasksUpdated);
    window.addEventListener('archemist_attendance_updated', onAttendanceUpdated);
    window.addEventListener('archemist_ceo_tokens_updated', onCeoTokensUpdated);

    const heartbeat = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void fetchCalendarData();
    }, 60_000);
    return () => {
      supabase.removeChannel(channel);
      window.removeEventListener('archemist_tasks_updated', onTasksUpdated);
      window.removeEventListener('archemist_attendance_updated', onAttendanceUpdated);
      window.removeEventListener('archemist_ceo_tokens_updated', onCeoTokensUpdated);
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
      const dbStatusLower = String(dbRecord?.status || '').toLowerCase();
      const isHalfDayFromGap =
        dbStatusLower === 'half_day' ||
        dbStatusLower === 'h' ||
        dbStatusLower === 'hd' ||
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

      const livePresenceOnline = Boolean(user?.id && onlineUserIds.includes(user.id));

      if (isToday) {
        if (!effectiveIn && !livePresenceOnline) {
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
        const currentOnline = isUserOnline || livePresenceOnline || !effectiveOut;

        return {
          dateStr,
          dayNumber: dayNum,
          isToday: true,
          isPast: false,
          isFuture: false,
          isSunday: false,
          checkIn: effectiveIn || 'Active Session',
          checkOut: effectiveOut || (currentOnline ? 'In Progress' : '—'),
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
        checkOut: effectiveOut || '—',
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
    [todayStr, delegatedCoverages, approvedLeaves, dbAttendanceRecords, loginByDateMap, tasksByDateMap, isUserOnline, onlineUserIds, user]
  );

  const selectedDayStatus = useMemo(
    () => resolveDayByDateStr(selectedDateStr),
    [resolveDayByDateStr, selectedDateStr]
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
        startTime: t.start_time || undefined,
        endTime: t.end_time || undefined,
        description: `Priority: ${t.priority}${t.project_name ? ` • Project: ${t.project_name}` : ''}${t.is_completed ? ' (Completed)' : ''}`,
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
        startTime: mtg.startTime || mtg.time || undefined,
        endTime: mtg.endTime || undefined,
        description: mtg.notes ? `Project: ${mtg.projectName}\nNotes: ${mtg.notes}` : `Project: ${mtg.projectName}`,
        attendees: (mtg.attendeeEmails || []).filter((e) => e.includes('@')),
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
    if (togglingTaskId === task.id) return;
    const nextCompleted = !task.is_completed;
    const prevTasks = monthlyTasks;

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
    setTogglingTaskId(task.id);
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

      window.dispatchEvent(new Event('archemist_tasks_updated'));
      studioToast.success(
        nextCompleted ? 'Task Completed' : 'Task Reopened',
        task.title
      );
    } catch (err: unknown) {
      setMonthlyTasks(prevTasks);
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
      if (quickAddType === 'meeting') {
        const canBypassGate = canManageCeoTokens({
          id: user.id,
          email: user.email,
          full_name: user.full_name,
          department: user.department,
          role_title: user.role_title,
          designation: user.designation,
        });
        const targetsJayesh = referencesJayeshCeo({
          text: `${quickTitle} ${quickMeetingNotes}`,
        });
        if (!canBypassGate && targetsJayesh && !hasScheduledAccessToJayesh(ceoTokensList, user.id)) {
          studioToast.error(
            'CEO Meeting Token Required',
            'Meetings with Jayesh Sir require an allotted CEO Token first. Raise 1 token at a time via CEO Token Desk.'
          );
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('archemist-open-ceo-tokens'));
          }
          return;
        }
        const targetProj = projectsList.find((p) => p.id === quickProjectId) || projectsList[0];
        if (!targetProj) {
          throw new Error('Select a studio project to attach the meeting.');
        }
        const existing = projectDetailsMap[targetProj.id] || { id: targetProj.id };
        const pName = existing.project_name || targetProj.name || 'Commission';
        const meetingId = `mtg-${Date.now()}`;
        const newMtg: ProjectMeetingItem = {
          id: meetingId,
          title: quickTitle.trim(),
          meeting_date: selectedDateStr,
          meeting_time: quickStartTime || '10:00',
          end_time: quickEndTime || '11:00',
          meeting_mode: quickMeetingMode,
          meeting_location: quickMeetingLocation.trim() || null,
          notes: quickMeetingNotes.trim() || null,
          meeting_link: quickMeetingLink.trim() || null,
          reminder_minutes: quickReminderMinutes,
          attendees: user.email || null,
          attendee_ids: [user.id],
          attendee_emails: user.email ? [user.email] : [],
          created_by_id: user.id,
          created_by_name: user.full_name || user.email || 'Studio Member',
          created_at: new Date().toISOString(),
        };
        const res = await fetch('/api/project-details', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId: targetProj.id,
            details: {
              ...existing,
              project_name: pName,
              scheduled_meetings: [...(existing.scheduled_meetings || []), newMtg],
            },
            updatedBy: user.full_name || user.email || 'Studio Member',
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data.error || 'Failed to schedule meeting');

        if (quickTitle.includes('@')) {
          await fetch('/api/notifications/mention', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text: quickTitle.trim(),
              taskTitle: `Meeting: ${quickTitle.trim()} (${pName})`,
              dueDate: selectedDateStr,
              priority: 'Normal',
              senderId: user.id,
              senderName: user.full_name || user.email || 'Studio Member',
              senderEmail: user.email,
              linkUrl: '/calendar',
              projectId: targetProj.id,
              skipCeoAlert: true,
            }),
          }).catch(() => {});
        }

        studioToast.success(
          'Meeting Scheduled',
          `"${quickTitle.trim()}" on ${formatShortDayHeader(selectedDateStr)}`
        );
        setQuickTitle('');
        setQuickMeetingNotes('');
        setQuickMeetingLink('');
        setQuickMeetingLocation('');
        setQuickMentionToken(null);
        setIsQuickAddOpen(false);
        await fetchCalendarData();
        return;
      }

      if (quickAddType === 'sprint') {
        const targetProj = projectsList.find((p) => p.id === quickProjectId) || projectsList[0];
        if (!targetProj) {
          throw new Error('Select a studio project to add a sprint task.');
        }
        const mappedPriority =
          quickPriority === 'Urgent'
            ? 'critical'
            : quickPriority === 'High'
            ? 'high'
            : 'medium';
        const scrumRes = await fetch(`/api/projects/${encodeURIComponent(targetProj.id)}/scrum`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: quickTitle.trim(),
            priority: mappedPriority,
            phase_key: 'design',
            status: 'todo',
            assignee_id: user.id,
            assignee_name: user.full_name || user.email || 'Studio Member',
            due_date: selectedDateStr,
          }),
        });
        const scrumJson = await scrumRes.json();
        if (!scrumRes.ok || !scrumJson?.success) {
          throw new Error(scrumJson?.message || scrumJson?.error || 'Failed to add sprint task');
        }
        studioToast.success('Sprint Task Added', `"${quickTitle.trim()}" added to ${targetProj.name} sprint.`);
        setQuickTitle('');
        setQuickMentionToken(null);
        setIsQuickAddOpen(false);
        await fetchCalendarData();
        return;
      }

      const linkedProj = projectsList.find((p) => p.id === quickProjectId);
      const res = await fetch('/api/tasks/daily', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user.id,
          title: quickTitle.trim(),
          priority: quickPriority,
          task_date: selectedDateStr,
          project_id: linkedProj?.id || null,
          project_name: linkedProj?.name || null,
          start_time: quickStartTime || null,
          end_time: quickEndTime || null,
          reminder_minutes: quickReminderMinutes,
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
      studioToast.error('Save Failed', err instanceof Error ? err.message : 'Unable to save item');
    } finally {
      setQuickSaving(false);
    }
  };

  const updateMeetingInProject = async (
    ev: UnifiedCalendarEvent,
    updater: (mtg: ProjectMeetingItem) => ProjectMeetingItem,
    successMsg: string
  ) => {
    if (!ev.projectId || !ev.rawId || !user) return;
    const existing = projectDetailsMap[ev.projectId];
    if (!existing) return;
    const nextMeetings = (existing.scheduled_meetings || []).map((m) =>
      m.id === ev.rawId ? updater(m) : m
    );
    const res = await fetch('/api/project-details', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectId: ev.projectId,
        details: {
          ...existing,
          scheduled_meetings: nextMeetings,
        },
        updatedBy: user.full_name || user.email || 'Studio Member',
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      studioToast.error('Update Failed', data.error || 'Unable to update meeting.');
      return;
    }
    studioToast.success('Meeting Updated', successMsg);
    await fetchCalendarData();
  };

  const handleToggleTaskEvent = async (ev: UnifiedCalendarEvent) => {
    if (ev.id.startsWith('scrum-') && ev.rawId) {
      const nextStatus = ev.isCompleted ? 'todo' : 'done';
      const res = await fetch('/api/scrum/tasks', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: ev.rawId, status: nextStatus }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        studioToast.error(
          res.status === 409 ? 'Blocked by Dependency' : 'Sprint Update Failed',
          data?.message || data?.error || 'Could not update sprint task.'
        );
        return;
      }
      studioToast.success(nextStatus === 'done' ? 'Sprint Task Completed' : 'Sprint Task Reopened', ev.title);
      await fetchCalendarData();
      return;
    }
    const task = monthlyTasks.find((t) => t.id === ev.rawId);
    if (task) {
      await handleToggleTask(task);
    }
  };

  const handleUpdateReminder = async (
    ev: UnifiedCalendarEvent,
    reminderMinutes: number | null
  ) => {
    if (ev.layer === 'tasks' && ev.rawId) {
      const res = await fetch('/api/tasks/daily', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: ev.rawId, reminder_minutes: reminderMinutes }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        studioToast.error('Reminder Failed', data.error || 'Could not update reminder.');
        return;
      }
      studioToast.success('Alert Updated', reminderMinutes ? `${reminderMinutes}m before` : 'No alert');
      await fetchCalendarData();
      return;
    }
    if (ev.layer === 'meetings') {
      await updateMeetingInProject(
        ev,
        (m) => ({ ...m, reminder_minutes: reminderMinutes }),
        reminderMinutes ? `Alert set ${reminderMinutes}m before start` : 'Alert cleared'
      );
    }
  };

  const handleUpdateMeetingNotes = async (ev: UnifiedCalendarEvent, notes: string) => {
    await updateMeetingInProject(ev, (m) => ({ ...m, notes }), 'Meeting notes saved.');
  };

  const handleRespondRsvp = async (
    ev: UnifiedCalendarEvent,
    decision: 'accepted' | 'maybe' | 'declined'
  ) => {
    if (!user?.id) return;
    await updateMeetingInProject(
      ev,
      (m) => ({
        ...m,
        rsvp_by_user: {
          ...(m.rsvp_by_user || {}),
          [user.id]: decision,
        },
      }),
      `RSVP marked as ${decision}.`
    );
  };

  const unifiedEvents = useMemo<UnifiedCalendarEvent[]>(() => {
    const out: UnifiedCalendarEvent[] = [];
    const userId = user?.id || '';
    const userEmailLower = (user?.email || '').toLowerCase().trim();
    const isMyScope = activeScope === 'my_schedule' && Boolean(userId);

    meetingsList.forEach((mtg) => {
      if (isMyScope) {
        const isCreator = Boolean(mtg.createdById && mtg.createdById === userId);
        const ids = mtg.attendeeIds || [];
        const emails = mtg.attendeeEmails || [];
        const isInvited =
          (ids.length === 0 && emails.length === 0) ||
          ids.includes(userId) ||
          (Boolean(userEmailLower) && emails.some((e) => e.toLowerCase().trim() === userEmailLower));
        if (!isCreator && !isInvited) return;
      }
      out.push({
        id: `mtg-${mtg.id}`,
        rawId: mtg.rawId,
        layer: 'meetings',
        title: mtg.title,
        date: mtg.date,
        startTime: mtg.startTime || null,
        endTime: mtg.endTime || null,
        projectId: mtg.projectId,
        projectName: mtg.projectName,
        subtitle: mtg.projectName,
        notes: mtg.notes || null,
        meetingLink: mtg.meetingLink || null,
        meetingMode: mtg.meetingMode || null,
        meetingLocation: mtg.meetingLocation || null,
        reminderMinutes: mtg.reminderMinutes ?? 15,
        attendees: mtg.attendeeEmails || [],
        attendeeIds: mtg.attendeeIds || [],
        rsvpByUser: mtg.rsvpByUser || {},
        accentColor: 'sky',
      });
    });

    monthlyTasks.forEach((t) => {
      out.push({
        id: `task-${t.id}`,
        rawId: t.id,
        layer: 'tasks',
        title: t.title,
        date: t.task_date,
        startTime: t.start_time || null,
        endTime: t.end_time || null,
        projectId: t.project_id || null,
        projectName: t.project_name || null,
        subtitle: `Priority: ${t.priority}${t.project_name ? ` • ${t.project_name}` : ''}`,
        reminderMinutes: t.reminder_minutes ?? 15,
        priority: t.priority,
        isCompleted: t.is_completed,
        canToggleComplete: true,
        accentColor: 'emerald',
      });
    });

    const projectNameMap = new Map(projectsList.map((p) => [p.id, p.name]));
    const myNameLower = (user?.full_name || '').toLowerCase().trim();
    scrumTasksList.forEach((st) => {
      if (!st.due_date) return;
      if (isMyScope) {
        const assigneeMatch =
          st.assignee_id === userId ||
          (myNameLower && (st.assignee_name || '').toLowerCase().includes(myNameLower));
        if (!assigneeMatch) return;
      }
      const pName = projectNameMap.get(st.project_id) || 'Project Sprint';
      const labelPriority =
        st.priority === 'critical'
          ? 'Urgent'
          : st.priority === 'high'
          ? 'High'
          : st.priority === 'low'
          ? 'Low'
          : 'Normal';
      out.push({
        id: `scrum-${st.id}`,
        rawId: st.id,
        layer: 'tasks',
        title: st.title,
        date: st.due_date.slice(0, 10),
        projectId: st.project_id,
        projectName: pName,
        subtitle: `Sprint (${st.phase_key.toUpperCase()}) • ${st.assignee_name || 'Unassigned'}`,
        notes: st.blocker_reason || st.description || null,
        statusTag: st.status.replace(/_/g, ' ').toUpperCase(),
        priority: labelPriority,
        isCompleted: st.status === 'done',
        canToggleComplete: true,
        accentColor: st.status === 'blocked' ? 'rose' : 'emerald',
      });
    });

    milestonesList.forEach((m) => {
      out.push({
        id: `ms-${m.id}`,
        layer: 'milestones',
        title: `${m.projectName}: ${m.title}`,
        date: m.date,
        projectId: m.projectId || null,
        projectName: m.projectName,
        subtitle: m.isCompleted ? 'Milestone Completed' : 'Deadline / Review Milestone',
        statusTag: m.isCompleted ? 'On Track' : 'Deadline',
        isCompleted: m.isCompleted,
        accentColor: m.isCompleted ? 'emerald' : 'amber',
      });
    });

    for (let ds = windowStartStr; ds <= windowEndStr; ds = shiftYmd(ds, 1)) {
      const st = resolveDayByDateStr(ds);
      if (st.statusTag === 'LEAVE' || st.delegatedCoverage) {
        out.push({
          id: `lv-${ds}`,
          layer: 'leaves',
          title: st.delegatedCoverage
            ? `Cover: ${st.delegatedCoverage.absentColleagueName}`
            : st.statusLabel,
          date: ds,
          subtitle: st.delegatedCoverage
            ? st.delegatedCoverage.delegationNotes
            : st.notes || 'Approved / Pending Leave',
          statusTag: st.statusTag,
          accentColor: 'rose',
        });
      } else if (!st.isSunday && st.statusTag !== 'OFF' && st.statusTag !== 'FUTURE') {
        out.push({
          id: `att-${ds}`,
          layer: 'attendance',
          title: `Shift: ${st.statusLabel}`,
          date: ds,
          startTime: st.checkIn !== '—' ? st.checkIn : undefined,
          endTime: st.checkOut !== '—' && st.checkOut !== 'In Progress' ? st.checkOut : undefined,
          subtitle: st.notes || `${st.checkIn} – ${st.checkOut}`,
          statusTag: st.statusTag,
          accentColor: st.isLate || st.statusTag === 'ABSENT' ? 'amber' : 'violet',
        });
      }
    }

    return out;
  }, [
    user?.id,
    user?.email,
    user?.full_name,
    activeScope,
    meetingsList,
    monthlyTasks,
    scrumTasksList,
    projectsList,
    milestonesList,
    windowStartStr,
    windowEndStr,
    resolveDayByDateStr,
  ]);

  const personalQuickAddNode = !isQuickAddOpen ? (
    <button
      type="button"
      onClick={() => setIsQuickAddOpen(true)}
      className="w-full py-2 px-3 rounded-xl text-xs font-bold skeuo-well text-slate-700 dark:text-[#38bdf8] flex items-center justify-center gap-1.5 cursor-pointer border border-dashed border-slate-400/40"
    >
      <Plus className="w-3.5 h-3.5" />
      <span>Add task or meeting on {formatShortDayHeader(selectedDateStr)}</span>
    </button>
  ) : (
    <form onSubmit={handleQuickAddTask} className="p-3 rounded-xl skeuo-well space-y-2 relative">
      <div className="flex items-center justify-between gap-2">
        <select
          value={quickAddType}
          onChange={(e) => setQuickAddType(e.target.value as 'task' | 'meeting' | 'sprint')}
          aria-label="Entry Type"
          className="px-2.5 py-1 rounded-lg bg-white/90 dark:bg-slate-900 border border-slate-300/60 dark:border-slate-700 text-[11px] font-bold text-slate-900 dark:text-white cursor-pointer focus:outline-none"
        >
          <option value="task">New Task</option>
          <option value="meeting">Schedule Meeting</option>
          <option value="sprint">Project Sprint Task</option>
        </select>
        <button
          type="button"
          onClick={() => setIsQuickAddOpen(false)}
          className="text-[10px] font-mono text-slate-400 hover:text-slate-200 cursor-pointer"
        >
          Cancel
        </button>
      </div>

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
          placeholder={
            quickAddType === 'meeting'
              ? 'Meeting title (@ to invite/mention)...'
              : quickAddType === 'sprint'
              ? 'Sprint task title...'
              : 'Task title (@ to mention a teammate)...'
          }
          className="w-full px-3 py-1.5 rounded-lg bg-white/85 dark:bg-slate-900/75 border border-slate-300/60 dark:border-slate-400/20 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-[#38bdf8]"
        />
      </div>

      <select
        value={quickProjectId}
        onChange={(e) => setQuickProjectId(e.target.value)}
        className="w-full px-2 py-1.5 rounded-lg bg-white/85 dark:bg-slate-900/75 border border-slate-300/60 dark:border-slate-400/20 text-xs text-slate-900 dark:text-white truncate"
      >
        {quickAddType === 'task' && <option value="">No project linked</option>}
        {projectsList.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>

      <div className="space-y-1.5">
        <div className="grid grid-cols-2 gap-1.5">
          <div>
            <label className="block text-[9px] font-mono text-slate-500 mb-0.5">Start (AM/PM)</label>
            <TimePicker12h
              compact
              value={quickStartTime}
              onChange={setQuickStartTime}
              ariaLabel="Start time"
              className="w-full justify-between"
            />
          </div>
          <div>
            <label className="block text-[9px] font-mono text-slate-500 mb-0.5">End (AM/PM)</label>
            <TimePicker12h
              compact
              value={quickEndTime}
              onChange={setQuickEndTime}
              ariaLabel="End time"
              className="w-full justify-between"
            />
          </div>
        </div>
        <div>
          <label className="block text-[9px] font-mono text-slate-500 mb-0.5">Alert</label>
          <select
            value={quickReminderMinutes}
            onChange={(e) => setQuickReminderMinutes(Number(e.target.value))}
            className="w-full px-2 py-1 rounded-lg bg-white/85 dark:bg-slate-900/75 border border-slate-300/60 dark:border-slate-400/20 text-[11px] font-mono text-slate-900 dark:text-white"
          >
            <option value={10}>10m before</option>
            <option value={15}>15m before</option>
            <option value={30}>30m before</option>
            <option value={60}>1h before</option>
          </select>
        </div>
      </div>

      {quickAddType === 'meeting' && (
        <div className="space-y-1.5">
          <div className="grid grid-cols-2 gap-1.5">
            <select
              value={quickMeetingMode}
              onChange={(e) => setQuickMeetingMode(e.target.value as MeetingMode)}
              aria-label="Meeting location mode"
              className="w-full px-2 py-1 rounded-lg bg-white/85 dark:bg-slate-900/75 border border-slate-300/60 dark:border-slate-400/20 text-[11px] font-semibold text-slate-900 dark:text-white"
            >
              {MEETING_MODE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={quickMeetingLocation}
              onChange={(e) => setQuickMeetingLocation(e.target.value)}
              placeholder="Site / Client / Room..."
              className="w-full px-2 py-1 rounded-lg bg-white/85 dark:bg-slate-900/75 border border-slate-300/60 dark:border-slate-400/20 text-[11px] text-slate-900 dark:text-white"
            />
          </div>
          <input
            type="url"
            value={quickMeetingLink}
            onChange={(e) => setQuickMeetingLink(e.target.value)}
            placeholder="Meeting join URL (optional)..."
            className="w-full px-2.5 py-1 rounded-lg bg-white/85 dark:bg-slate-900/75 border border-slate-300/60 dark:border-slate-400/20 text-[11px] text-slate-900 dark:text-white"
          />
          <textarea
            rows={2}
            value={quickMeetingNotes}
            onChange={(e) => setQuickMeetingNotes(e.target.value)}
            placeholder="Meeting notes / agenda..."
            className="w-full px-2.5 py-1 rounded-lg bg-white/85 dark:bg-slate-900/75 border border-slate-300/60 dark:border-slate-400/20 text-[11px] text-slate-900 dark:text-white"
          />
        </div>
      )}

      <div className="flex items-center gap-2">
        {(quickAddType === 'task' || quickAddType === 'sprint') && (
          <select
            value={quickPriority}
            onChange={(e) => setQuickPriority(e.target.value as 'Normal' | 'High' | 'Urgent')}
            className="flex-1 px-2 py-1.5 rounded-lg bg-white/85 dark:bg-slate-900/75 border border-slate-300/60 dark:border-slate-400/20 text-xs text-slate-900 dark:text-white"
          >
            <option value="Normal">Normal</option>
            <option value="High">High</option>
            <option value="Urgent">Urgent</option>
          </select>
        )}
        <button
          type="submit"
          disabled={quickSaving || togglingTaskId !== null}
          className="ml-auto px-3 py-1.5 rounded-lg text-xs font-bold skeuo-btn bg-emerald-600 hover:bg-emerald-500 text-white flex items-center gap-1 cursor-pointer"
        >
          <Send className="w-3 h-3" />
          <span>
            {quickSaving
              ? '...'
              : quickAddType === 'meeting'
              ? 'Schedule Meeting'
              : quickAddType === 'sprint'
              ? 'Add Sprint Task'
              : 'Save Task'}
          </span>
        </button>
      </div>
    </form>
  );

  return (
    <div className="space-y-4">
      {/* Compact Shift & Attendance Bar */}
      <div className="glass-card rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#38bdf8]" />
            <span className="text-xs font-black text-slate-900 dark:text-white">
              {liveIST.timeStr} IST
            </span>
          </div>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[#38bdf8]/15 text-[#0284c7] dark:text-[#38bdf8] border border-[#38bdf8]/30">
            09:30 AM – 06:30 PM ({monthMetrics.presentCount}/{monthMetrics.totalWorkdaysPassed} Present)
          </span>
          {isUserOnline && (
            <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-black bg-[#10b981] text-white flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
              <span>ONLINE</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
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

      <AppleCalendarWorkspace
        title="My Schedule & Calendar"
        todayStr={todayStr}
        selectedDate={selectedDateStr}
        onSelectDate={handleSelectDate}
        events={unifiedEvents}
        loading={loading}
        currentUserId={user?.id}
        projects={projectsList}
        projectHighlights={projectHighlights}
        visibilityScope={activeScope}
        onChangeVisibilityScope={handleScopeChange}
        onRefresh={fetchCalendarData}
        onOpenSyncModal={() => setIsSyncModalOpen(true)}
        isSynced={isSynced}
        onClickPlus={() => setIsQuickAddOpen(true)}
        quickAddPanel={personalQuickAddNode}
        onToggleTaskComplete={handleToggleTaskEvent}
        onUpdateReminder={handleUpdateReminder}
        onUpdateMeetingNotes={handleUpdateMeetingNotes}
        onRespondRsvp={handleRespondRsvp}
        extraFooterInspector={
          <div className="space-y-3">
            <div className="glass-card-static rounded-2xl p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[#38bdf8]" />
                  <span>Shift Progress ({formatShortDayHeader(selectedDateStr)})</span>
                </span>
                <span className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-bold ${selectedDayStatus.badgeBg}`}>
                  {selectedDayStatus.statusTag}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[10px] font-mono text-slate-600 dark:text-slate-300">
                <div className="p-1.5 rounded-lg skeuo-well">
                  In: <strong className="text-slate-900 dark:text-white">{selectedDayStatus.checkIn}</strong>
                </div>
                <div className="p-1.5 rounded-lg skeuo-well">
                  Out: <strong className="text-slate-900 dark:text-white">{selectedDayStatus.checkOut}</strong>
                </div>
              </div>
              <div className="space-y-1 text-[10px] font-mono text-slate-500">
                <div className="flex justify-between">
                  <span>9h Telemetry</span>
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

            <ThisWeekWorkloadChart
              days={weekDaysInput}
              onSelectDate={handleSelectDate}
              subtitle="Personal shift & task activity"
            />
          </div>
        }
      />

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
