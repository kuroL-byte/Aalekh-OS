'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { createClient } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';
import { studioToast } from '@/lib/toast';
import { extractDelegationInfo } from '@/lib/delegationUtils';
import { isExecutiveRole } from '@/lib/projectAccess';
import {
  extractMeetingAttendeeEmails,
  formatMeetingTimeRange,
  MEETING_MODE_OPTIONS,
  MeetingMode,
  parseMeetingTimeRange,
  ProjectMeetingItem,
  ProjectMilestoneItem,
  TaggedColleague,
} from '@/lib/projectMilestones';
import TimePicker12h from '@/components/TimePicker12h';
import type { ProjectExtendedDetails } from '@/app/api/project-details/route';
import {
  getProjectHighlights,
  mergeServerProjectHighlights,
  ProjectHighlightMap,
} from '@/lib/projectHighlights';
import {
  getStudioTodayDateStr,
  isApprovedLeaveStatus,
  isActivePendingLeaveStatus,
  isRejectedLeaveStatus,
} from '@/lib/leaveWorkflow';
import {
  ChevronDown,
  Plus,
  Send,
  UserPlus,
  Mail,
  Check,
} from 'lucide-react';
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
  getActiveMentionToken,
  insertMentionIntoText,
} from '@/components/MentionSuggestionPopover';

type CalendarVisibilityScope = 'my_schedule' | 'all_studio';

interface ProfileMini {
  id: string;
  full_name: string;
  department: string;
  email: string;
}

interface ProjectSummaryRow {
  id: string;
  project_name?: string | null;
  name?: string | null;
  company_name?: string | null;
  status?: string | null;
  deadline?: string | null;
}

interface LeaveRow {
  id: string;
  user_id: string;
  user_name?: string;
  department?: string;
  leave_type: string;
  start_date: string;
  end_date: string;
  status: string;
  reason?: string | null;
}

interface AttendanceRow {
  id: string;
  user_id: string;
  work_date: string;
  status: string;
  check_in?: string | null;
  check_out?: string | null;
  is_late?: boolean;
  is_online?: boolean;
}

interface DailyTaskRow {
  id: string;
  user_id: string;
  task_date: string;
  title: string;
  priority: string;
  is_completed: boolean;
  project_id?: string | null;
  project_name?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  reminder_minutes?: number | null;
}

interface CalendarReviewEvent {
  id: string;
  date: string;
  projectId: string;
  projectName: string;
  companyName?: string;
  title: string;
  isCompleted: boolean;
  statusTag: 'At Risk' | 'Deadline' | 'On Track';
  taggedUsers: TaggedColleague[];
}

interface CalendarMeetingEvent {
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
  attendeeIds?: string[];
  attendeeEmails?: string[];
  rsvpByUser?: Record<string, 'accepted' | 'maybe' | 'declined'>;
  createdById?: string | null;
}

interface CalendarLeaveEvent {
  id: string;
  date: string;
  userId: string;
  userName: string;
  department: string;
  leaveType: string;
  coverName: string | null;
  stageLabel: 'PENDING_DESIGNATED' | 'PENDING_HR' | 'APPROVED';
}

interface CalendarAttendanceEvent {
  id: string;
  date: string;
  userId: string;
  userName: string;
  department: string;
  status: string;
  checkIn: string;
  checkOut: string;
  isLate: boolean;
  isOnline: boolean;
}

function toYMD(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

interface StudioTeamCalendarProps {
  controlledScope?: CalendarVisibilityScope;
  onScopeChange?: (scope: CalendarVisibilityScope) => void;
}

export default function StudioTeamCalendar({
  controlledScope,
  onScopeChange,
}: StudioTeamCalendarProps = {}) {
  const { user, onlineUserIds } = useAuth();
  const supabase = useMemo(() => createClient(), []);

  const todayStr = getStudioTodayDateStr();
  const [currentMonth, setCurrentMonth] = useState<Date>(() => {
    const [y, m] = todayStr.split('-').map(Number);
    return new Date(y, (m || 1) - 1, 1);
  });
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [loading, setLoading] = useState(true);
  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false);
  const [isSynced, setIsSynced] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const [profiles, setProfiles] = useState<ProfileMini[]>([]);
  const [projectsList, setProjectsList] = useState<ProjectSummaryRow[]>([]);
  const [projectDetailsMap, setProjectDetailsMap] = useState<Record<string, ProjectExtendedDetails>>({});
  const [projectHighlights, setProjectHighlights] = useState<ProjectHighlightMap>(() => getProjectHighlights());
  const [leaveRows, setLeaveRows] = useState<LeaveRow[]>([]);
  const [attendanceRows, setAttendanceRows] = useState<AttendanceRow[]>([]);
  const [taskRows, setTaskRows] = useState<DailyTaskRow[]>([]);
  const [scrumRows, setScrumRows] = useState<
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
  const [reviewEvents, setReviewEvents] = useState<CalendarReviewEvent[]>([]);
  const [meetingEvents, setMeetingEvents] = useState<CalendarMeetingEvent[]>([]);
  const [ceoTokensList, setCeoTokensList] = useState<CeoMeetingTokenRecord[]>([]);

  const isLeadershipOrHr =
    isExecutiveRole(user?.department, user?.role_title, user?.designation) ||
    (user?.department || '').toLowerCase().trim() === 'hr';

  const [visibilityScope, setVisibilityScope] = useState<CalendarVisibilityScope>('all_studio');
  const scopeInitializedRef = React.useRef(false);

  useEffect(() => {
    if (user && !scopeInitializedRef.current && !controlledScope) {
      scopeInitializedRef.current = true;
      setVisibilityScope(isLeadershipOrHr ? 'all_studio' : 'my_schedule');
    }
  }, [user, isLeadershipOrHr, controlledScope]);

  const activeScope = controlledScope ?? visibilityScope;
  const handleScopeChange = (next: CalendarVisibilityScope) => {
    if (onScopeChange) {
      onScopeChange(next);
    } else {
      setVisibilityScope(next);
    }
  };

  // Inline Quick-Add Composer State in Right Inspector
  const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);
  const [quickAddType, setQuickAddType] = useState<'task' | 'meeting' | 'deadline' | 'sprint'>('meeting');
  const [quickTitle, setQuickTitle] = useState('');
  const [quickPriority, setQuickPriority] = useState<'Normal' | 'High' | 'Urgent'>('Normal');
  const [quickProjectId, setQuickProjectId] = useState('');
  const [quickStartTime, setQuickStartTime] = useState('11:00');
  const [quickEndTime, setQuickEndTime] = useState('12:00');
  const [quickReminderMinutes, setQuickReminderMinutes] = useState<number>(15);
  const [quickMeetingNotes, setQuickMeetingNotes] = useState('');
  const [quickMeetingLink, setQuickMeetingLink] = useState('');
  const [quickMeetingMode, setQuickMeetingMode] = useState<MeetingMode>('in_office');
  const [quickMeetingLocation, setQuickMeetingLocation] = useState('');
  const [quickSelectedUserIds, setQuickSelectedUserIds] = useState<string[]>([]);
  const [isInviteDropdownOpen, setIsInviteDropdownOpen] = useState(false);
  const [inviteSearch, setInviteSearch] = useState('');
  const [sendGoogleInviteEmail, setSendGoogleInviteEmail] = useState(true);
  const [quickMentionToken, setQuickMentionToken] = useState<{
    start: number;
    end: number;
    query: string;
  } | null>(null);
  const quickInputRef = React.useRef<HTMLInputElement>(null);
  const [quickSaving, setQuickSaving] = useState(false);

  const fetchStudioCalendarData = useCallback(async () => {
    setLoading(true);
    try {
      const monthStart = toYMD(currentMonth.getFullYear(), currentMonth.getMonth(), 1);
      const daysInMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 0).getDate();
      const monthEnd = toYMD(currentMonth.getFullYear(), currentMonth.getMonth(), daysInMonth);
      // Include ±7 day month-boundary buffer so cross-month Week view never drops adjacent days
      const windowStart = shiftYmd(monthStart, -7);
      const windowEnd = shiftYmd(monthEnd, 7);
      const attMonths = Array.from(
        new Set([windowStart.slice(0, 7), monthStart.slice(0, 7), windowEnd.slice(0, 7)])
      );

      const [profilesRes, projRes, leavesRes, attJsonList, tasksApiRes, detailsRes, ceoTokenRes, scrumRes] = await Promise.all([
        supabase.from('user_profiles').select('id, full_name, department, email'),
        supabase.from('projects').select('id, project_name, name, company_name, status, deadline'),
        supabase
          .from('leave_requests')
          .select('id, user_id, user_name, department, leave_type, start_date, end_date, status, reason')
          .lte('start_date', windowEnd)
          .gte('end_date', windowStart),
        Promise.all(
          attMonths.map((ym) =>
            fetch(`/api/hr/attendance?month=${ym}`)
              .then((r) => r.json())
              .catch(() => null)
          )
        ),
        fetch(`/api/tasks/daily?userId=ALL&range=all`)
          .then((r) => r.json())
          .catch(() => null),
        fetch('/api/project-details').then((r) => r.json()).catch(() => null),
        fetch('/api/ceo-tokens', { cache: 'no-store' })
          .then((r) => r.json())
          .catch(() => null),
        supabase
          .from('scrum_tasks')
          .select('id, project_id, phase_key, title, description, status, priority, assignee_id, assignee_name, blocker_reason, due_date')
          .gte('due_date', windowStart)
          .lte('due_date', windowEnd),
      ]);

      if (!scrumRes.error && Array.isArray(scrumRes.data)) {
        setScrumRows(scrumRes.data);
      } else {
        setScrumRows([]);
      }

      if (profilesRes.data) setProfiles(profilesRes.data as ProfileMini[]);
      if (projRes.data) {
        const list = projRes.data as ProjectSummaryRow[];
        setProjectsList(list);
        if (!quickProjectId && list[0]?.id) {
          setQuickProjectId(list[0].id);
        }
      }
      if (leavesRes.data) setLeaveRows(leavesRes.data as LeaveRow[]);

      const mergedAttRecords: AttendanceRow[] = [];
      const seenAttKey = new Set<string>();
      (attJsonList || []).forEach((attRes) => {
        if (!attRes?.records) return;
        (
          attRes.records as Array<{
            id: string;
            user_id: string;
            date: string;
            status?: string;
            check_in?: string | null;
            check_out?: string | null;
            is_late?: boolean;
            is_online?: boolean;
          }>
        ).forEach((r) => {
          const dedupKey = `${r.user_id}_${r.date}`;
          if (seenAttKey.has(dedupKey)) return;
          seenAttKey.add(dedupKey);
          mergedAttRecords.push({
            id: r.id,
            user_id: r.user_id,
            work_date: r.date,
            status: r.status || 'present',
            check_in: r.check_in || null,
            check_out: r.check_out || null,
            is_late: Boolean(r.is_late),
            is_online: Boolean(r.is_online),
          });
        });
      });

      if (mergedAttRecords.length > 0) {
        setAttendanceRows(mergedAttRecords);
      } else {
        const { data: dbAtt } = await supabase
          .from('attendance_records')
          .select('id, user_id, work_date, status, clock_in, clock_out')
          .gte('work_date', windowStart)
          .lte('work_date', windowEnd);
        if (dbAtt) {
          setAttendanceRows(
            (
              dbAtt as Array<{
                id: string;
                user_id: string;
                work_date: string;
                status?: string;
                clock_in?: string | null;
                clock_out?: string | null;
              }>
            ).map((r) => ({
              id: r.id,
              user_id: r.user_id,
              work_date: r.work_date,
              status: r.status || 'present',
              check_in: r.clock_in || null,
              check_out: r.clock_out || null,
              is_late: String(r.status || '').toLowerCase().includes('late'),
              is_online: false,
            }))
          );
        }
      }

      if (tasksApiRes?.success && Array.isArray(tasksApiRes.tasks)) {
        setTaskRows(tasksApiRes.tasks as DailyTaskRow[]);
      } else {
        const fallbackTasks = await supabase
          .from('daily_tasks')
          .select('id, user_id, task_date, title, priority, is_completed')
          .gte('task_date', windowStart)
          .lte('task_date', windowEnd);
        if (fallbackTasks.data) setTaskRows(fallbackTasks.data as DailyTaskRow[]);
      }

      const reviews: CalendarReviewEvent[] = [];
      const meetings: CalendarMeetingEvent[] = [];
      const seenDeadlineProjectIds = new Set<string>();

      if (detailsRes?.success && detailsRes.allDetails) {
        const allDetails = detailsRes.allDetails as Record<string, ProjectExtendedDetails>;
        setProjectDetailsMap(allDetails);
        setProjectHighlights(mergeServerProjectHighlights(allDetails));

        Object.entries(allDetails).forEach(([projectId, proj]) => {
          const projectLabel = proj.project_name || `Project ${projectId.slice(0, 6)}`;
          if (proj.project_deadline && /^\d{4}-\d{2}-\d{2}$/.test(proj.project_deadline)) {
            seenDeadlineProjectIds.add(projectId);
            reviews.push({
              id: `proj-deadline-${projectId}`,
              date: proj.project_deadline,
              projectId,
              projectName: projectLabel,
              companyName: proj.company_name,
              title: 'Project Target Deadline',
              isCompleted: false,
              statusTag:
                proj.project_deadline < todayStr
                  ? 'At Risk'
                  : proj.project_deadline === todayStr
                  ? 'Deadline'
                  : 'On Track',
              taggedUsers: [],
            });
          }

          (proj.milestones || []).forEach((m: ProjectMilestoneItem) => {
            if (!m.review_date) return;
            const statusTag: CalendarReviewEvent['statusTag'] = m.is_completed
              ? 'On Track'
              : m.review_date < todayStr
              ? 'At Risk'
              : m.review_date === todayStr
              ? 'Deadline'
              : 'On Track';

            reviews.push({
              id: `${projectId}-${m.id}`,
              date: m.review_date,
              projectId,
              projectName: projectLabel,
              companyName: proj.company_name,
              title: m.title,
              isCompleted: Boolean(m.is_completed),
              statusTag,
              taggedUsers: m.tagged_users || [],
            });
          });

          (proj.scheduled_meetings || []).forEach((mtg: ProjectMeetingItem) => {
            if (!mtg.meeting_date) return;
            const combinedEmails = extractMeetingAttendeeEmails(
              mtg.attendees,
              mtg.attendee_emails
            );

            const parsedRange = parseMeetingTimeRange(mtg.meeting_time);
            const startVal = parsedRange.startTime || mtg.meeting_time || mtg.start_at || null;
            const endVal = mtg.end_time || parsedRange.endTime || mtg.end_at || null;
            meetings.push({
              id: `${projectId}-${mtg.id}`,
              rawId: mtg.id,
              date: mtg.meeting_date,
              time: formatMeetingTimeRange(startVal, endVal) || null,
              startTime: startVal,
              endTime: endVal,
              projectId,
              projectName: projectLabel,
              title: mtg.title,
              notes: mtg.notes || null,
              meetingLink: mtg.meeting_link || null,
              meetingMode: mtg.meeting_mode || null,
              meetingLocation: mtg.meeting_location || null,
              reminderMinutes: mtg.reminder_minutes ?? 15,
              attendeeIds: mtg.attendee_ids || [],
              attendeeEmails: combinedEmails,
              rsvpByUser: mtg.rsvp_by_user || {},
              createdById: mtg.created_by_id || null,
            });
          });
        });
      }

      // Include project deadlines from `projects` table if not already represented in details
      (projRes.data || []).forEach((p: ProjectSummaryRow) => {
        if (!p.deadline || seenDeadlineProjectIds.has(p.id)) return;
        const dStr = String(p.deadline).slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dStr)) return;
        const pName = p.project_name || p.name || `Project ${p.id.slice(0, 6)}`;
        const isDone = String(p.status || '').toLowerCase().includes('complet');
        const statusTag: CalendarReviewEvent['statusTag'] = isDone
          ? 'On Track'
          : dStr < todayStr
          ? 'At Risk'
          : 'Deadline';

        reviews.push({
          id: `proj-deadline-${p.id}`,
          date: dStr,
          projectId: p.id,
          projectName: pName,
          companyName: p.company_name || undefined,
          title: `Commission Target Deadline (${p.status || 'Active'})`,
          isCompleted: isDone,
          statusTag,
          taggedUsers: [],
        });
      });

      const tokenPool: CeoMeetingTokenRecord[] = Array.isArray(ceoTokenRes?.allTokens)
        ? (ceoTokenRes.allTokens as CeoMeetingTokenRecord[])
        : Array.isArray(ceoTokenRes?.myTokens)
        ? (ceoTokenRes.myTokens as CeoMeetingTokenRecord[])
        : [];
      setCeoTokensList(tokenPool);

      const viewerIsManager = canManageCeoTokens({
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
        if (!viewerIsManager && tok.requester_id !== user?.id) return;
        meetings.push({
          id: `ceo-tok-${tok.id}`,
          rawId: tok.id,
          date: String(tok.scheduled_date).slice(0, 10),
          time:
            formatMeetingTimeRange(tok.scheduled_start_time, tok.scheduled_end_time) || null,
          startTime: tok.scheduled_start_time || null,
          endTime: tok.scheduled_end_time || null,
          projectId: tok.project_id || 'ceo-token',
          projectName: tok.project_name || 'Jayesh Sir (CEO) Token',
          title: `👑 CEO Token ${tok.token_code}: ${tok.title} (${tok.requester_name})`,
          notes: tok.ceo_notes || tok.agenda || null,
          meetingLink:
            tok.meeting_mode === 'online' ? tok.scheduled_location_or_link || null : null,
          meetingMode: tok.meeting_mode || 'in_office',
          meetingLocation: tok.scheduled_location_or_link || 'Jayesh Sir Cabin',
          reminderMinutes: 15,
          attendeeIds: [tok.requester_id],
          attendeeEmails: tok.requester_email ? [tok.requester_email] : [],
          rsvpByUser: {},
          createdById: tok.assigned_by || tok.requester_id,
        });
      });

      setReviewEvents(reviews);
      setMeetingEvents(meetings);
    } catch (err) {
      console.error('Failed loading studio calendar:', err);
    } finally {
      setLoading(false);
    }
  }, [currentMonth, supabase, todayStr, quickProjectId]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchStudioCalendarData();
    }, 0);
    const onCeoTokensUpdated = () => {
      void fetchStudioCalendarData();
    };
    window.addEventListener('archemist_ceo_tokens_updated', onCeoTokensUpdated);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('archemist_ceo_tokens_updated', onCeoTokensUpdated);
    };
  }, [fetchStudioCalendarData]);

  const profileMap = useMemo(() => {
    const map: Record<string, ProfileMini> = {};
    profiles.forEach((p) => {
      map[p.id] = p;
    });
    return map;
  }, [profiles]);

  const year = currentMonth.getFullYear();
  const monthIndex = currentMonth.getMonth();
  const totalDays = new Date(year, monthIndex + 1, 0).getDate();

  // Index all events cleanly by date (YYYY-MM-DD) for the active month AND selected week
  const buildBucketForDate = useCallback(
    (dateStr: string) => {
      const isMyScope = activeScope === 'my_schedule' && Boolean(user?.id);
      const userId = user?.id || '';
      const userEmailLower = (user?.email || '').toLowerCase().trim();

      const reviews = reviewEvents.filter((r) => {
        if (r.date !== dateStr) return false;
        if (!isMyScope) return true;
        if (r.id.startsWith('proj-deadline-')) return true;
        if (r.taggedUsers.length === 0) return true;
        return r.taggedUsers.some(
          (t) =>
            t.id === userId ||
            (userEmailLower && (t.email || '').toLowerCase().trim() === userEmailLower)
        );
      });

      const meetings = meetingEvents.filter((m) => {
        if (m.date !== dateStr) return false;
        if (!isMyScope) return true;
        if (m.createdById && m.createdById === userId) return true;
        const ids = m.attendeeIds || [];
        const emails = m.attendeeEmails || [];
        if (ids.length === 0 && emails.length === 0) return true;
        if (ids.includes(userId)) return true;
        if (userEmailLower && emails.some((e) => e.toLowerCase().trim() === userEmailLower)) {
          return true;
        }
        return false;
      });

      const tasks = taskRows
        .filter((t) => t.task_date === dateStr && (!isMyScope || t.user_id === userId))
        .map((t) => ({
          id: t.id,
          date: t.task_date,
          userId: t.user_id,
          userName: profileMap[t.user_id]?.full_name || 'Team Member',
          title: t.title,
          priority: t.priority,
          isCompleted: t.is_completed,
          projectId: t.project_id || null,
          projectName: t.project_name || null,
          startTime: t.start_time || null,
          endTime: t.end_time || null,
          reminderMinutes: t.reminder_minutes ?? 15,
        }));

      const leaves: CalendarLeaveEvent[] = [];
      leaveRows.forEach((lr) => {
        if (isRejectedLeaveStatus(lr.status)) return;
        if (dateStr >= lr.start_date && dateStr <= lr.end_date) {
          const prof = profileMap[lr.user_id];
          const approved = isApprovedLeaveStatus(lr.status);
          const pending = isActivePendingLeaveStatus(lr.status);
          if (!approved && !pending) return;

          const delegation = extractDelegationInfo(lr);
          if (isMyScope && lr.user_id !== userId && delegation.delegated_to_id !== userId) {
            return;
          }

          const stageLabel: CalendarLeaveEvent['stageLabel'] = approved
            ? 'APPROVED'
            : delegation.delegation_status === 'pending' && delegation.delegated_to_id
            ? 'PENDING_DESIGNATED'
            : 'PENDING_HR';

          leaves.push({
            id: `${lr.id}-${dateStr}`,
            date: dateStr,
            userId: lr.user_id,
            userName: lr.user_name || prof?.full_name || 'Employee',
            department: lr.department || prof?.department || 'studio',
            leaveType: lr.leave_type || 'Leave',
            coverName: delegation.delegated_to_name || null,
            stageLabel,
          });
        }
      });

      const attendance: CalendarAttendanceEvent[] = [];
      attendanceRows
        .filter((att) => att.work_date === dateStr && (!isMyScope || att.user_id === userId))
        .forEach((att) => {
          const prof = profileMap[att.user_id];
          const liveOnline =
            att.work_date === todayStr && (Boolean(att.is_online) || onlineUserIds.includes(att.user_id));
          attendance.push({
            id: `${att.id}-${dateStr}`,
            date: dateStr,
            userId: att.user_id,
            userName: prof?.full_name || 'Staff Member',
            department: prof?.department || 'studio',
            status: att.status,
            checkIn: att.check_in || '—',
            checkOut: att.check_out || (liveOnline ? 'Online Now' : '—'),
            isLate: Boolean(att.is_late),
            isOnline: liveOnline,
          });
        });

      const totalCount =
        reviews.length + meetings.length + tasks.length + leaves.length + attendance.length;

      return { reviews, meetings, tasks, leaves, attendance, totalCount };
    },
    [
      activeScope,
      user?.id,
      user?.email,
      reviewEvents,
      meetingEvents,
      taskRows,
      leaveRows,
      attendanceRows,
      profileMap,
      onlineUserIds,
      todayStr,
    ]
  );

  // Build "This week" workload chart inputs around `selectedDate`
  const weekDaysInput = useMemo(() => {
    return getMondayWeekDates(selectedDate).map((wd) => {
      const b = buildBucketForDate(wd.dateStr);
      return {
        dateStr: wd.dateStr,
        shortLabel: wd.shortLabel,
        count: b.totalCount,
        isSelected: wd.dateStr === selectedDate,
        isToday: wd.dateStr === todayStr,
      };
    });
  }, [selectedDate, todayStr, buildBucketForDate]);

  // Helper to jump month when selecting a date in another month
  const handleSelectDate = (dateStr: string) => {
    setSelectedDate(dateStr);
    const [y, m] = dateStr.split('-').map(Number);
    if (y && m && (y !== year || m - 1 !== monthIndex)) {
      setCurrentMonth(new Date(y, m - 1, 1));
    }
  };

  // Build flat event payload for /api/calendar/google-sync (including attendee emails for RSVP invites)
  const syncEventsPayload = useMemo<GoogleSyncEventItem[]>(() => {
    const items: GoogleSyncEventItem[] = [];
    for (let d = 1; d <= totalDays; d++) {
      const dateStr = toYMD(year, monthIndex, d);
      const b = buildBucketForDate(dateStr);
      b.reviews.forEach((r) =>
        items.push({
          key: `review-${r.id}`,
          date: dateStr,
          title: `${r.projectName}: ${r.title}`,
          description: `Status: ${r.statusTag}`,
          attendees: r.taggedUsers
            .map((t) => t.email)
            .filter((e): e is string => typeof e === 'string' && e.includes('@')),
        })
      );
      b.meetings.forEach((m) =>
        items.push({
          key: `meeting-${m.id}`,
          date: dateStr,
          title: `Meeting: ${m.title} (${m.projectName})`,
          startTime: m.startTime || m.time || undefined,
          endTime: m.endTime || undefined,
          description: m.notes ? `Project: ${m.projectName}\nNotes: ${m.notes}` : `Project: ${m.projectName}`,
          attendees: (m.attendeeEmails || []).filter((e) => e.includes('@')),
        })
      );
      b.leaves.forEach((l) =>
        items.push({
          key: `leave-${l.id}`,
          date: dateStr,
          title: `[On Leave] ${l.userName}`,
          description: `${l.leaveType} • ${l.stageLabel}${l.coverName ? ` | Cover: ${l.coverName}` : ''}`,
        })
      );
      b.tasks.forEach((t) =>
        items.push({
          key: `task-${t.id}`,
          date: dateStr,
          title: `[Task] ${t.title}`,
          startTime: t.startTime || undefined,
          endTime: t.endTime || undefined,
          description: `${t.userName} • Priority: ${t.priority}${t.projectName ? ` • Project: ${t.projectName}` : ''}`,
        })
      );
    }
    return items;
  }, [totalDays, year, monthIndex, buildBucketForDate]);

  // Helper to dispatch deduplicated in-app notifications & email alerts (1 notification per recipient/channel)
  const dispatchScheduleInvites = async ({
    title,
    description,
    startTime,
    projectId,
    projectName,
    invitedProfiles,
    includeMentionDispatch = true,
  }: {
    itemKey: string;
    title: string;
    description: string;
    startTime?: string;
    projectId?: string;
    projectName?: string;
    invitedProfiles: ProfileMini[];
    includeMentionDispatch?: boolean;
  }) => {
    const invitedIds = invitedProfiles.map((p) => p.id);
    const invitedEmails = Array.from(
      new Set(
        invitedProfiles
          .map((p) => p.email)
          .filter((e): e is string => typeof e === 'string' && e.includes('@'))
      )
    );

    if (invitedIds.length > 0 && projectId) {
      await fetch('/api/ceo-notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          senderId: user?.id || null,
          sourceModule: 'CALENDAR',
          title,
          message: `${description} • Invited: ${invitedProfiles.map((p) => p.full_name).join(', ')}`,
          priority: quickAddType === 'deadline' ? 'High' : 'Normal',
        }),
      }).catch(() => {});
    }

    if (includeMentionDispatch && (invitedIds.length > 0 || quickTitle.includes('@'))) {
      await fetch('/api/notifications/mention', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: quickTitle.trim(),
          taskTitle: `${title}${startTime ? ` (${startTime})` : ''}${projectName ? ` — ${projectName}` : ''}`,
          dueDate: selectedDate,
          priority: quickPriority,
          senderId: user?.id || null,
          senderName: user?.full_name || user?.email || 'Studio Leadership',
          senderEmail: user?.email,
          linkUrl: '/calendar',
          projectId: projectId || null,
          explicitRecipientIds: invitedIds,
          skipCeoAlert: Boolean(projectId),
        }),
      }).catch(() => {});
    }

    return { invitedEmails };
  };

  // Inline Quick-Add handler
  const handleQuickAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickTitle.trim() || !user?.id) return;
    setQuickSaving(true);
    try {
      const invitedProfiles = profiles.filter((p) => quickSelectedUserIds.includes(p.id));
      const invitedEmails = Array.from(
        new Set(
          invitedProfiles
            .map((p) => p.email)
            .filter((em): em is string => typeof em === 'string' && em.includes('@'))
        )
      );

      if (quickAddType === 'task') {
        const assigneeIds = Array.from(new Set([user.id, ...invitedProfiles.map((p) => p.id)]));
        const linkedProj = projectsList.find((p) => p.id === quickProjectId);
        const linkedProjName = linkedProj
          ? projectDetailsMap[linkedProj.id]?.project_name ||
            linkedProj.project_name ||
            linkedProj.name ||
            null
          : null;
        let mentionNames: string[] = [];
        for (const uid of assigneeIds) {
          const isPrimaryCreatorRow = uid === user.id;
          const res = await fetch('/api/tasks/daily', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              userId: uid,
              title: quickTitle.trim(),
              priority: quickPriority,
              task_date: selectedDate,
              project_id: linkedProj?.id || null,
              project_name: linkedProjName,
              start_time: quickStartTime || null,
              end_time: quickEndTime || null,
              reminder_minutes: quickReminderMinutes,
              senderId: user.id,
              senderName: user.full_name || user.email || 'Studio Colleague',
              senderEmail: user.email,
              linkUrl: '/calendar',
              explicitRecipientIds: isPrimaryCreatorRow
                ? invitedProfiles.map((p) => p.id)
                : [],
            }),
          });
          if (isPrimaryCreatorRow) {
            const data = await res.json();
            if (!res.ok || !data.success) throw new Error(data.error || 'Failed to add task');
            if (Array.isArray(data?.mentionResult?.notifiedNames)) {
              mentionNames = data.mentionResult.notifiedNames;
            }
          }
        }

        studioToast.success(
          'Task Scheduled',
          mentionNames.length > 0
            ? `Added "${quickTitle.trim()}" & sent mention emails to ${mentionNames.join(', ')}.`
            : invitedProfiles.length > 0
            ? `Added "${quickTitle.trim()}" and notified ${invitedProfiles.length} employee(s).`
            : `Added "${quickTitle.trim()}" on ${formatShortDayHeader(selectedDate)}`
        );
      } else if (quickAddType === 'meeting') {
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
          emails: invitedEmails,
          names: invitedProfiles.map((p) => p.full_name),
        });
        if (!canBypassGate && targetsJayesh && !hasScheduledAccessToJayesh(ceoTokensList, user.id)) {
          studioToast.error(
            'CEO Meeting Token Required',
            'Meetings with Jayesh Sir require an allotted CEO Token first (1 active token at a time). Anagh & Rohit do not use CEO tokens.'
          );
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('archemist-open-ceo-tokens'));
          }
          return;
        }
        const targetProject =
          projectsList.find((p) => p.id === quickProjectId) || projectsList[0];
        if (!targetProject) {
          throw new Error('Select a studio project first to attach the meeting.');
        }
        const existing = projectDetailsMap[targetProject.id] || { id: targetProject.id };
        const pName =
          existing.project_name || targetProject.project_name || targetProject.name || 'Commission';
        const meetingId = `mtg-${Date.now()}`;
        const formattedTimeRange = formatMeetingTimeRange(quickStartTime, quickEndTime);
        const newMtg: ProjectMeetingItem = {
          id: meetingId,
          title: quickTitle.trim(),
          meeting_date: selectedDate,
          meeting_time: quickStartTime || '11:00',
          end_time: quickEndTime || '12:00',
          meeting_mode: quickMeetingMode,
          meeting_location: quickMeetingLocation.trim() || null,
          notes: quickMeetingNotes.trim() || null,
          meeting_link: quickMeetingLink.trim() || null,
          reminder_minutes: quickReminderMinutes,
          attendees: invitedEmails.join(', ') || null,
          attendee_ids: invitedProfiles.map((p) => p.id),
          attendee_emails: invitedEmails,
          created_by_id: user.id,
          created_by_name: user.full_name || user.email || 'Studio User',
          created_at: new Date().toISOString(),
        };
        const nextMeetings = [...(existing.scheduled_meetings || []), newMtg];

        const res = await fetch('/api/project-details', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId: targetProject.id,
            details: {
              ...existing,
              project_name: pName,
              company_name: existing.company_name || targetProject.company_name || undefined,
              scheduled_meetings: nextMeetings,
            },
            updatedBy: user.full_name || user.email || 'Studio User',
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data.error || 'Failed to schedule meeting');

        await dispatchScheduleInvites({
          itemKey: `meeting-${targetProject.id}-${meetingId}`,
          title: `Meeting: ${quickTitle.trim()} (${pName})`,
          description: `Project: ${pName} • Time: ${formattedTimeRange || newMtg.meeting_time}`,
          startTime: formattedTimeRange || newMtg.meeting_time || undefined,
          projectId: targetProject.id,
          projectName: pName,
          invitedProfiles,
        });

        studioToast.success(
          'Meeting Scheduled',
          invitedEmails.length > 0
            ? `Scheduled "${quickTitle.trim()}" with ${invitedEmails.length} email invite(s) & in-app alerts.`
            : `Scheduled "${quickTitle.trim()}" on ${formatShortDayHeader(selectedDate)}`
        );
      } else if (quickAddType === 'sprint') {
        const targetProject =
          projectsList.find((p) => p.id === quickProjectId) || projectsList[0];
        if (!targetProject) {
          throw new Error('Select a studio project first to add a sprint task.');
        }
        const primaryAssignee = invitedProfiles[0] || user;
        const pName =
          projectDetailsMap[targetProject.id]?.project_name ||
          targetProject.project_name ||
          targetProject.name ||
          'Commission';
        const mappedPriority =
          quickPriority === 'Urgent'
            ? 'critical'
            : quickPriority === 'High'
            ? 'high'
            : 'medium';
        const scrumRes = await fetch(`/api/projects/${encodeURIComponent(targetProject.id)}/scrum`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: quickTitle.trim(),
            priority: mappedPriority,
            phase_key: 'design',
            status: 'todo',
            assignee_id: primaryAssignee?.id || user.id,
            assignee_name: primaryAssignee?.full_name || user.full_name || 'Team Member',
            due_date: selectedDate,
          }),
        });
        const scrumJson = await scrumRes.json();
        if (!scrumRes.ok || !scrumJson?.success) {
          throw new Error(scrumJson?.message || scrumJson?.error || 'Failed to add sprint task');
        }
        studioToast.success('Sprint Task Added', `"${quickTitle.trim()}" added to ${pName} sprint.`);
      } else {
        // Deadline / Project Milestone
        const targetProject =
          projectsList.find((p) => p.id === quickProjectId) || projectsList[0];
        if (!targetProject) {
          throw new Error('Select a studio project first to attach the deadline.');
        }
        const existing = projectDetailsMap[targetProject.id] || { id: targetProject.id };
        const pName =
          existing.project_name || targetProject.project_name || targetProject.name || 'Commission';
        const msId = `ms-${Date.now()}`;
        const newMilestone: ProjectMilestoneItem = {
          id: msId,
          title: quickTitle.trim(),
          is_completed: false,
          review_date: selectedDate,
          tagged_users: invitedProfiles.map((p) => ({
            id: p.id,
            full_name: p.full_name,
            email: p.email,
            department: p.department,
          })),
          created_by_id: user.id,
          created_by_name: user.full_name || user.email || 'Studio User',
          created_at: new Date().toISOString(),
        };
        const nextMilestones = [...(existing.milestones || []), newMilestone];

        const res = await fetch('/api/project-details', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId: targetProject.id,
            details: {
              ...existing,
              project_name: pName,
              company_name: existing.company_name || targetProject.company_name || undefined,
              milestones: nextMilestones,
            },
            updatedBy: user.full_name || user.email || 'Studio User',
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data.error || 'Failed to schedule deadline');

        await dispatchScheduleInvites({
          itemKey: `review-${targetProject.id}-${msId}`,
          title: `${pName}: ${quickTitle.trim()}`,
          description: `Deadline Milestone for ${pName} on ${formatShortDayHeader(selectedDate)}`,
          projectId: targetProject.id,
          projectName: pName,
          invitedProfiles,
        });

        studioToast.success(
          'Deadline Milestone Scheduled',
          invitedEmails.length > 0
            ? `Saved "${quickTitle.trim()}" & sent alerts/GCal invites to ${invitedEmails.length} employee(s).`
            : `Saved "${quickTitle.trim()}" on ${formatShortDayHeader(selectedDate)}`
        );
      }

      setQuickTitle('');
      setQuickMeetingNotes('');
      setQuickMeetingLink('');
      setQuickMeetingLocation('');
      setQuickSelectedUserIds([]);
      setIsInviteDropdownOpen(false);
      setInviteSearch('');
      setIsQuickAddOpen(false);
      await fetchStudioCalendarData();
    } catch (err: unknown) {
      studioToast.error('Quick-Add Failed', err instanceof Error ? err.message : 'Unable to save item');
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
        updatedBy: user.full_name || user.email || 'Studio User',
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      studioToast.error('Update Failed', data.error || 'Unable to update meeting.');
      return;
    }
    studioToast.success('Meeting Updated', successMsg);
    await fetchStudioCalendarData();
  };

  const handleToggleTaskComplete = async (ev: UnifiedCalendarEvent) => {
    if (ev.layer !== 'tasks' || !ev.rawId) return;
    if (ev.id.startsWith('scrum-')) {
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
      await fetchStudioCalendarData();
      return;
    }
    const res = await fetch('/api/tasks/daily', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: ev.rawId, is_completed: !ev.isCompleted }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      studioToast.error('Task Update Failed', data.error || 'Could not update task.');
      return;
    }
    studioToast.success(!ev.isCompleted ? 'Task Completed' : 'Task Reopened', ev.title);
    await fetchStudioCalendarData();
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
        studioToast.error('Reminder Failed', data.error || 'Could not save reminder.');
        return;
      }
      studioToast.success('Reminder Updated', reminderMinutes ? `${reminderMinutes} min before` : 'No alert');
      await fetchStudioCalendarData();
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
    await updateMeetingInProject(
      ev,
      (m) => ({ ...m, notes }),
      'Meeting notes saved.'
    );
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
      `RSVP updated to ${decision}.`
    );
  };

  const unifiedEvents = useMemo<UnifiedCalendarEvent[]>(() => {
    const out: UnifiedCalendarEvent[] = [];
    const isMyScope = activeScope === 'my_schedule' && Boolean(user?.id);
    const userId = user?.id || '';
    const userEmailLower = (user?.email || '').toLowerCase().trim();

    reviewEvents.forEach((r) => {
      if (isMyScope && !r.id.startsWith('proj-deadline-') && r.taggedUsers.length > 0) {
        const match = r.taggedUsers.some(
          (t) =>
            t.id === userId ||
            (userEmailLower && (t.email || '').toLowerCase().trim() === userEmailLower)
        );
        if (!match) return;
      }
      out.push({
        id: `rev-${r.id}`,
        layer: 'milestones',
        title: `${r.projectName}: ${r.title}`,
        date: r.date,
        projectId: r.projectId,
        projectName: r.projectName,
        subtitle: r.companyName || 'Project Milestone',
        statusTag: r.statusTag,
        isCompleted: r.isCompleted,
        attendees: r.taggedUsers
          .map((t) => t.email || t.full_name)
          .filter((x): x is string => Boolean(x)),
        accentColor: r.statusTag === 'At Risk' ? 'rose' : 'amber',
      });
    });

    meetingEvents.forEach((m) => {
      if (isMyScope) {
        const isCreator = Boolean(m.createdById && m.createdById === userId);
        const ids = m.attendeeIds || [];
        const emails = m.attendeeEmails || [];
        const isInvited =
          (ids.length === 0 && emails.length === 0) ||
          ids.includes(userId) ||
          (Boolean(userEmailLower) &&
            emails.some((e) => e.toLowerCase().trim() === userEmailLower));
        if (!isCreator && !isInvited) return;
      }
      out.push({
        id: `mtg-${m.id}`,
        rawId: m.rawId,
        layer: 'meetings',
        title: m.title,
        date: m.date,
        startTime: m.startTime || null,
        endTime: m.endTime || null,
        projectId: m.projectId,
        projectName: m.projectName,
        subtitle: m.projectName,
        notes: m.notes || null,
        meetingLink: m.meetingLink || null,
        meetingMode: m.meetingMode || null,
        meetingLocation: m.meetingLocation || null,
        reminderMinutes: m.reminderMinutes ?? 15,
        attendees: m.attendeeEmails || [],
        attendeeIds: m.attendeeIds || [],
        rsvpByUser: m.rsvpByUser || {},
        accentColor: 'sky',
      });
    });

    taskRows.forEach((t) => {
      if (isMyScope && t.user_id !== userId) return;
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
        subtitle: `${profileMap[t.user_id]?.full_name || 'Team Member'} • ${t.priority}`,
        reminderMinutes: t.reminder_minutes ?? 15,
        priority: t.priority,
        isCompleted: t.is_completed,
        canToggleComplete: true,
        accentColor: 'emerald',
      });
    });

    const projectNameMap = new Map(
      projectsList.map((p) => [
        p.id,
        projectDetailsMap[p.id]?.project_name || p.project_name || p.name || 'Commission',
      ])
    );
    const myNameLower = (user?.full_name || '').toLowerCase().trim();
    scrumRows.forEach((st) => {
      if (!st.due_date) return;
      if (isMyScope) {
        const assigneeMatch =
          st.assignee_id === userId ||
          (myNameLower && (st.assignee_name || '').toLowerCase().includes(myNameLower));
        if (!assigneeMatch) return;
      }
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
        projectName: projectNameMap.get(st.project_id) || 'Project Sprint',
        subtitle: `Sprint (${st.phase_key.toUpperCase()}) • ${st.assignee_name || 'Unassigned'}`,
        notes: st.blocker_reason || st.description || null,
        statusTag: st.status.replace(/_/g, ' ').toUpperCase(),
        priority: labelPriority,
        isCompleted: st.status === 'done',
        canToggleComplete: true,
        accentColor: st.status === 'blocked' ? 'rose' : 'emerald',
      });
    });

    const windowStart = shiftYmd(toYMD(year, monthIndex, 1), -7);
    const windowEnd = shiftYmd(toYMD(year, monthIndex, totalDays), 7);
    leaveRows.forEach((lr) => {
      if (isRejectedLeaveStatus(lr.status)) return;
      const approved = isApprovedLeaveStatus(lr.status);
      const pending = isActivePendingLeaveStatus(lr.status);
      if (!approved && !pending) return;

      const delegation = extractDelegationInfo(lr);
      if (isMyScope && lr.user_id !== userId && delegation.delegated_to_id !== userId) {
        return;
      }

      const startClamp = lr.start_date > windowStart ? lr.start_date : windowStart;
      const endClamp = lr.end_date < windowEnd ? lr.end_date : windowEnd;
      if (startClamp > endClamp) return;

      const prof = profileMap[lr.user_id];
      const uName = lr.user_name || prof?.full_name || 'Employee';
      const cover = delegation.delegated_to_name || null;
      const stageLabel = approved
        ? 'APPROVED'
        : delegation.delegation_status === 'pending' && delegation.delegated_to_id
        ? 'PENDING COVER'
        : 'PENDING HR';

      for (let dStr = startClamp; dStr <= endClamp; dStr = shiftYmd(dStr, 1)) {
        out.push({
          id: `lv-${lr.id}-${dStr}`,
          layer: 'leaves',
          title: `${uName} (${lr.leave_type || 'Leave'})`,
          date: dStr,
          subtitle: cover ? `${stageLabel} • Cover: ${cover}` : stageLabel,
          statusTag: stageLabel,
          accentColor: approved ? 'rose' : 'amber',
        });
      }
    });

    attendanceRows.forEach((att) => {
      if (isMyScope && att.user_id !== userId) return;
      const prof = profileMap[att.user_id];
      const liveOnline =
        att.work_date === todayStr && (Boolean(att.is_online) || onlineUserIds.includes(att.user_id));
      out.push({
        id: `att-${att.id}-${att.work_date}`,
        layer: 'attendance',
        title: `${prof?.full_name || 'Staff'} • Shift Punch`,
        date: att.work_date,
        startTime: att.check_in || undefined,
        endTime: att.check_out || undefined,
        subtitle: liveOnline
          ? `Online Now${att.check_in ? ` (In: ${att.check_in})` : ''}`
          : att.is_late
          ? `Late Check-in (${att.check_in || '—'})`
          : att.check_in
          ? `Present (${att.check_in}${att.check_out ? ` – ${att.check_out}` : ''})`
          : 'No Check-in Recorded',
        statusTag: att.is_late ? 'Late' : liveOnline ? 'Online' : 'Present',
        accentColor: att.is_late ? 'amber' : 'violet',
      });
    });

    return out;
  }, [
    activeScope,
    user?.id,
    user?.email,
    user?.full_name,
    reviewEvents,
    meetingEvents,
    taskRows,
    scrumRows,
    projectsList,
    projectDetailsMap,
    leaveRows,
    attendanceRows,
    profileMap,
    onlineUserIds,
    todayStr,
    year,
    monthIndex,
    totalDays,
  ]);

  const calendarProjects = useMemo(
    () =>
      projectsList.map((p) => ({
        id: p.id,
        name:
          projectDetailsMap[p.id]?.project_name ||
          p.project_name ||
          p.name ||
          p.id.slice(0, 8),
      })),
    [projectsList, projectDetailsMap]
  );

  const quickAddNode = !isQuickAddOpen ? (
    <button
      type="button"
      onClick={() => setIsQuickAddOpen(true)}
      className="w-full py-2.5 px-3 rounded-xl text-xs font-bold skeuo-well hover:bg-white/75 dark:hover:bg-slate-800/60 text-slate-700 dark:text-[#38bdf8] flex items-center justify-center gap-1.5 transition-all cursor-pointer border border-dashed border-slate-400/40"
    >
      <Plus className="w-3.5 h-3.5" />
      <span>Add task, meeting or milestone</span>
    </button>
  ) : (
    <form onSubmit={handleQuickAddSubmit} className="p-3 rounded-xl skeuo-well space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <select
          value={quickAddType}
          onChange={(e) => setQuickAddType(e.target.value as 'task' | 'meeting' | 'deadline' | 'sprint')}
          aria-label="Schedule Entry Type"
          className="px-2.5 py-1 rounded-lg bg-white/90 dark:bg-slate-900 border border-slate-300/60 dark:border-slate-700 text-[11px] font-bold text-slate-900 dark:text-white cursor-pointer focus:outline-none"
        >
          <option value="meeting">Schedule Meeting</option>
          <option value="task">New Task</option>
          <option value="sprint">Project Sprint Task</option>
          <option value="deadline">Milestone / Deadline</option>
        </select>
        <button
          type="button"
          onClick={() => {
            setIsQuickAddOpen(false);
            setIsInviteDropdownOpen(false);
          }}
          className="text-[10px] font-mono text-slate-400 hover:text-slate-200 cursor-pointer"
        >
          Cancel
        </button>
      </div>

      <div className="relative">
        <MentionSuggestionPopover
          query={quickMentionToken ? quickMentionToken.query : null}
          profiles={profiles}
          onSelect={(profile) => {
            if (!quickMentionToken) return;
            const { nextValue, nextCursor } = insertMentionIntoText(
              quickTitle,
              quickMentionToken,
              profile
            );
            setQuickTitle(nextValue);
            setQuickMentionToken(null);
            if (!quickSelectedUserIds.includes(profile.id)) {
              setQuickSelectedUserIds((prev) => [...prev, profile.id]);
            }
            window.setTimeout(() => {
              quickInputRef.current?.focus();
              quickInputRef.current?.setSelectionRange(nextCursor, nextCursor);
            }, 0);
          }}
        />
        <input
          ref={quickInputRef}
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
            quickAddType === 'task'
              ? 'Task description (@ to mention)...'
              : quickAddType === 'sprint'
              ? 'Sprint task title (@ to assign)...'
              : quickAddType === 'deadline'
              ? 'Deadline / milestone (@ to mention)...'
              : 'Meeting title (@ to mention)...'
          }
          className="w-full px-3 py-1.5 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-slate-300/60 dark:border-slate-400/20 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-[#38bdf8]"
        />
      </div>

      <div className="space-y-2">
        <select
          value={quickProjectId}
          onChange={(e) => setQuickProjectId(e.target.value)}
          className="w-full px-2 py-1.5 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-slate-300/60 dark:border-slate-400/20 text-xs text-slate-900 dark:text-white truncate"
        >
          {quickAddType === 'task' && <option value="">No project linked</option>}
          {calendarProjects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>

        {(quickAddType === 'task' || quickAddType === 'sprint') && (
          <select
            value={quickPriority}
            onChange={(e) => setQuickPriority(e.target.value as 'Normal' | 'High' | 'Urgent')}
            className="w-full px-2.5 py-1.5 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-slate-300/60 dark:border-slate-400/20 text-xs text-slate-900 dark:text-white"
          >
            <option value="Normal">Priority: Normal</option>
            <option value="High">Priority: High</option>
            <option value="Urgent">Priority: Urgent</option>
          </select>
        )}

        {(quickAddType === 'task' || quickAddType === 'meeting' || quickAddType === 'sprint') && (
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
                className="w-full px-2 py-1 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-slate-300/60 dark:border-slate-400/20 text-[11px] font-mono text-slate-900 dark:text-white"
              >
                <option value={10}>10m before</option>
                <option value={15}>15m before</option>
                <option value={30}>30m before</option>
                <option value={60}>1h before</option>
              </select>
            </div>
          </div>
        )}

        {quickAddType === 'meeting' && (
          <div className="space-y-1.5">
            <div className="grid grid-cols-2 gap-1.5">
              <select
                value={quickMeetingMode}
                onChange={(e) => setQuickMeetingMode(e.target.value as MeetingMode)}
                aria-label="Meeting location mode"
                className="w-full px-2 py-1 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-slate-300/60 dark:border-slate-400/20 text-[11px] font-semibold text-slate-900 dark:text-white"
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
                className="w-full px-2 py-1 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-slate-300/60 dark:border-slate-400/20 text-[11px] text-slate-900 dark:text-white"
              />
            </div>
            <input
              type="url"
              value={quickMeetingLink}
              onChange={(e) => setQuickMeetingLink(e.target.value)}
              placeholder="Meeting join URL (Teams / Meet)..."
              className="w-full px-2.5 py-1 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-slate-300/60 dark:border-slate-400/20 text-[11px] text-slate-900 dark:text-white"
            />
            <textarea
              rows={2}
              value={quickMeetingNotes}
              onChange={(e) => setQuickMeetingNotes(e.target.value)}
              placeholder="Meeting notes / agenda..."
              className="w-full px-2.5 py-1 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-slate-300/60 dark:border-slate-400/20 text-[11px] text-slate-900 dark:text-white"
            />
          </div>
        )}
      </div>

      {/* Invite / Notify Employees Multi-Select Pill Dropdown */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setIsInviteDropdownOpen((prev) => !prev)}
            className="flex-1 px-2.5 py-1.5 rounded-lg bg-white/85 dark:bg-slate-900/75 border border-slate-300/60 dark:border-sky-400/25 text-[11px] font-semibold text-slate-800 dark:text-slate-100 flex items-center justify-between gap-1.5 cursor-pointer hover:border-sky-400/60 transition-colors"
          >
            <span className="flex items-center gap-1.5 truncate">
              <UserPlus className="w-3.5 h-3.5 text-[#38bdf8] shrink-0" />
              <span>
                {quickSelectedUserIds.length === 0
                  ? 'Invite / Notify Employees'
                  : `${quickSelectedUserIds.length} Employee${quickSelectedUserIds.length > 1 ? 's' : ''} Invited`}
              </span>
            </span>
            <ChevronDown
              className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                isInviteDropdownOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          <button
            type="button"
            onClick={() => {
              const allIds = profiles.map((p) => p.id);
              const isAllSelected =
                allIds.length > 0 && quickSelectedUserIds.length === allIds.length;
              setQuickSelectedUserIds(isAllSelected ? [] : allIds);
            }}
            className={`px-2 py-1.5 rounded-lg text-[10px] font-mono font-bold border transition-all cursor-pointer shrink-0 ${
              profiles.length > 0 && quickSelectedUserIds.length === profiles.length
                ? 'bg-emerald-600 text-white border-emerald-500'
                : 'bg-white/75 dark:bg-slate-900/70 text-sky-700 dark:text-[#38bdf8] border-sky-400/30 hover:bg-sky-500/10'
            }`}
          >
            All Studio Team
          </button>
        </div>

        {isInviteDropdownOpen && (
          <div className="p-2 rounded-xl bg-white/95 dark:bg-slate-950/90 border border-slate-300/70 dark:border-sky-400/25 space-y-1.5 shadow-lg">
            <input
              type="text"
              value={inviteSearch}
              onChange={(e) => setInviteSearch(e.target.value)}
              placeholder="Search by name, dept, or email..."
              className="w-full px-2.5 py-1 rounded-lg bg-slate-100/80 dark:bg-slate-900 border border-slate-300/50 dark:border-slate-700 text-[11px] text-slate-900 dark:text-white focus:outline-none"
            />
            <div className="max-h-36 overflow-y-auto space-y-1 pr-0.5">
              {profiles
                .filter((p) => {
                  const q = inviteSearch.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    p.full_name.toLowerCase().includes(q) ||
                    (p.email || '').toLowerCase().includes(q) ||
                    (p.department || '').toLowerCase().includes(q)
                  );
                })
                .map((p) => {
                  const selected = quickSelectedUserIds.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() =>
                        setQuickSelectedUserIds((prev) =>
                          prev.includes(p.id)
                            ? prev.filter((id) => id !== p.id)
                            : [...prev, p.id]
                        )
                      }
                      className={`w-full px-2 py-1 rounded-lg text-left text-[11px] flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        selected
                          ? 'bg-sky-500/15 text-sky-900 dark:text-sky-200 border border-sky-400/40'
                          : 'hover:bg-slate-100 dark:hover:bg-white/5 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-bold truncate">{p.full_name}</div>
                        <div className="text-[9px] font-mono text-slate-500 dark:text-slate-400 truncate">
                          {p.department || 'Studio'} &bull; {p.email}
                        </div>
                      </div>
                      {selected && <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />}
                    </button>
                  );
                })}
            </div>
          </div>
        )}

        {quickSelectedUserIds.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex flex-wrap gap-1">
              {profiles
                .filter((p) => quickSelectedUserIds.includes(p.id))
                .slice(0, 6)
                .map((p) => (
                  <span
                    key={p.id}
                    onClick={() =>
                      setQuickSelectedUserIds((prev) => prev.filter((id) => id !== p.id))
                    }
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-sky-500/15 border border-sky-400/35 text-[10px] font-mono text-sky-800 dark:text-sky-200 cursor-pointer hover:bg-rose-500/15"
                    title="Click to remove"
                  >
                    {p.full_name.split(' ')[0]} ×
                  </span>
                ))}
              {quickSelectedUserIds.length > 6 && (
                <span className="px-1.5 py-0.5 rounded-md skeuo-well text-[10px] font-mono text-slate-500">
                  +{quickSelectedUserIds.length - 6} more
                </span>
              )}
            </div>

            <label className="flex items-center gap-2 text-[10px] font-mono text-slate-700 dark:text-sky-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={sendGoogleInviteEmail}
                onChange={(e) => setSendGoogleInviteEmail(e.target.checked)}
                className="rounded border-slate-400 text-sky-500 focus:ring-sky-400"
              />
              <Mail className="w-3 h-3 text-[#38bdf8] shrink-0" />
              <span>Auto-send Google Calendar email &amp; RSVP invites</span>
            </label>
          </div>
        )}
      </div>

      <button
        type="submit"
        disabled={quickSaving}
        className="w-full py-1.5 rounded-lg text-xs font-bold skeuo-btn bg-[#053229] text-white dark:bg-[#38bdf8]/25 dark:border dark:border-[#38bdf8]/40 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
      >
        <Send className="w-3 h-3" />
        <span>{quickSaving ? 'Saving & Notifying...' : 'Add to Schedule & Notify'}</span>
      </button>
    </form>
  );

  return (
    <>
      <AppleCalendarWorkspace
        title="Studio Master Calendar"
        todayStr={todayStr}
        selectedDate={selectedDate}
        onSelectDate={handleSelectDate}
        events={unifiedEvents}
        loading={loading}
        currentUserId={user?.id}
        projects={calendarProjects}
        projectHighlights={projectHighlights}
        visibilityScope={activeScope}
        onChangeVisibilityScope={handleScopeChange}
        onRefresh={fetchStudioCalendarData}
        onOpenSyncModal={() => setIsSyncModalOpen(true)}
        isSynced={isSynced}
        onClickPlus={() => setIsQuickAddOpen(true)}
        quickAddPanel={quickAddNode}
        onToggleTaskComplete={handleToggleTaskComplete}
        onUpdateReminder={handleUpdateReminder}
        onUpdateMeetingNotes={handleUpdateMeetingNotes}
        onRespondRsvp={handleRespondRsvp}
        extraFooterInspector={
          <ThisWeekWorkloadChart
            days={weekDaysInput}
            onSelectDate={handleSelectDate}
            subtitle="Studio events across Mon–Sun"
          />
        }
      />

      <GoogleCalendarSyncModal
        isOpen={isSyncModalOpen}
        onClose={() => setIsSyncModalOpen(false)}
        userId={user?.id}
        events={syncEventsPayload}
        lastSyncedAt={lastSyncedAt}
        onSyncCompleted={(summary) => {
          setIsSynced(true);
          setLastSyncedAt(summary.syncedAt);
        }}
      />
    </>
  );
}
