'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';
import { studioToast } from '@/lib/toast';
import { extractDelegationInfo } from '@/lib/delegationUtils';
import {
  formatShortDate,
  ProjectMeetingItem,
  ProjectMilestoneItem,
  TaggedColleague,
} from '@/lib/projectMilestones';
import type { ProjectExtendedDetails } from '@/app/api/project-details/route';
import {
  getStudioTodayDateStr,
  isApprovedLeaveStatus,
  isActivePendingLeaveStatus,
  isRejectedLeaveStatus,
} from '@/lib/leaveWorkflow';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Sparkles,
  AtSign,
  CheckCircle2,
  RefreshCw,
  Plus,
  Send,
  Calendar as CalendarIcon,
  Shield,
  Briefcase,
  ListTodo,
  Users2,
  ArrowUpRight,
  ExternalLink,
  Check,
} from 'lucide-react';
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

type CalendarFilterMode = 'all' | 'attendance' | 'leaves' | 'milestones' | 'meetings';
type CalendarViewMode = 'month' | 'week' | 'list';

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
  date: string;
  time?: string | null;
  projectId: string;
  projectName: string;
  title: string;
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

interface CalendarTaskEvent {
  id: string;
  date: string;
  userId: string;
  userName: string;
  title: string;
  priority: string;
  isCompleted: boolean;
}

interface CompactPillItem {
  id: string;
  label: string;
  dotColor: string;
  chipClass: string;
}

function toYMD(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

export default function StudioTeamCalendar() {
  const { user } = useAuth();
  const supabase = useMemo(() => createClient(), []);

  const todayStr = getStudioTodayDateStr();
  const [currentMonth, setCurrentMonth] = useState<Date>(() => {
    const [y, m] = todayStr.split('-').map(Number);
    return new Date(y, (m || 1) - 1, 1);
  });
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [filterMode, setFilterMode] = useState<CalendarFilterMode>('all');
  const [viewMode, setViewMode] = useState<CalendarViewMode>('month');
  const [loading, setLoading] = useState(true);
  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false);
  const [isSynced, setIsSynced] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const [profiles, setProfiles] = useState<ProfileMini[]>([]);
  const [projectsList, setProjectsList] = useState<ProjectSummaryRow[]>([]);
  const [projectDetailsMap, setProjectDetailsMap] = useState<Record<string, ProjectExtendedDetails>>({});
  const [leaveRows, setLeaveRows] = useState<LeaveRow[]>([]);
  const [attendanceRows, setAttendanceRows] = useState<AttendanceRow[]>([]);
  const [taskRows, setTaskRows] = useState<DailyTaskRow[]>([]);
  const [reviewEvents, setReviewEvents] = useState<CalendarReviewEvent[]>([]);
  const [meetingEvents, setMeetingEvents] = useState<CalendarMeetingEvent[]>([]);

  // Inline Quick-Add Composer State in Sticky Right Inspector
  const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);
  const [quickAddType, setQuickAddType] = useState<'task' | 'meeting'>('task');
  const [quickTitle, setQuickTitle] = useState('');
  const [quickPriority, setQuickPriority] = useState<'Normal' | 'High' | 'Urgent'>('Normal');
  const [quickProjectId, setQuickProjectId] = useState('');
  const [quickTime, setQuickTime] = useState('11:00 AM');
  const [quickSaving, setQuickSaving] = useState(false);

  const fetchStudioCalendarData = useCallback(async () => {
    setLoading(true);
    try {
      const monthStart = toYMD(currentMonth.getFullYear(), currentMonth.getMonth(), 1);
      const daysInMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 0).getDate();
      const monthEnd = toYMD(currentMonth.getFullYear(), currentMonth.getMonth(), daysInMonth);

      const [profilesRes, projRes, leavesRes, attRes, tasksRes, detailsRes] = await Promise.all([
        supabase.from('user_profiles').select('id, full_name, department, email'),
        supabase.from('projects').select('id, project_name, name, company_name, status, deadline'),
        supabase
          .from('leave_requests')
          .select('id, user_id, user_name, department, leave_type, start_date, end_date, status, reason')
          .lte('start_date', monthEnd)
          .gte('end_date', monthStart),
        fetch(`/api/hr/attendance?month=${monthStart.slice(0, 7)}`).then((r) => r.json()).catch(() => null),
        supabase
          .from('daily_tasks')
          .select('id, user_id, task_date, title, priority, is_completed')
          .gte('task_date', monthStart)
          .lte('task_date', monthEnd),
        fetch('/api/project-details').then((r) => r.json()).catch(() => null),
      ]);

      if (profilesRes.data) setProfiles(profilesRes.data as ProfileMini[]);
      if (projRes.data) {
        const list = projRes.data as ProjectSummaryRow[];
        setProjectsList(list);
        if (!quickProjectId && list[0]?.id) {
          setQuickProjectId(list[0].id);
        }
      }
      if (leavesRes.data) setLeaveRows(leavesRes.data as LeaveRow[]);

      if (attRes?.records) {
        setAttendanceRows(
          attRes.records.map((r: any) => ({
            id: r.id,
            user_id: r.user_id,
            work_date: r.date,
            status: r.status || 'present',
            check_in: r.check_in || null,
            check_out: r.check_out || null,
            is_late: Boolean(r.is_late),
            is_online: Boolean(r.is_online),
          }))
        );
      } else {
        const { data: dbAtt } = await supabase
          .from('attendance_records')
          .select('id, user_id, work_date, status, check_in, check_out')
          .gte('work_date', monthStart)
          .lte('work_date', monthEnd);
        if (dbAtt) {
          setAttendanceRows(
            dbAtt.map((r: any) => ({
              id: r.id,
              user_id: r.user_id,
              work_date: r.work_date,
              status: r.status || 'present',
              check_in: r.check_in || null,
              check_out: r.check_out || null,
              is_late: String(r.status || '').toLowerCase().includes('late'),
              is_online: false,
            }))
          );
        }
      }

      if (tasksRes.data) setTaskRows(tasksRes.data as DailyTaskRow[]);

      const reviews: CalendarReviewEvent[] = [];
      const meetings: CalendarMeetingEvent[] = [];

      if (detailsRes?.success && detailsRes.allDetails) {
        const allDetails = detailsRes.allDetails as Record<string, ProjectExtendedDetails>;
        setProjectDetailsMap(allDetails);

        Object.entries(allDetails).forEach(([projectId, proj]) => {
          const projectLabel = proj.project_name || `Project ${projectId.slice(0, 6)}`;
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
            meetings.push({
              id: `${projectId}-${mtg.id}`,
              date: mtg.meeting_date,
              time: mtg.meeting_time,
              projectId,
              projectName: projectLabel,
              title: mtg.title,
            });
          });
        });
      }

      // Include project deadlines from `projects` table if present
      (projRes.data || []).forEach((p: ProjectSummaryRow) => {
        if (!p.deadline) return;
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

      setReviewEvents(reviews);
      setMeetingEvents(meetings);
    } catch (err) {
      console.error('Failed loading studio calendar:', err);
    } finally {
      setLoading(false);
    }
  }, [currentMonth, supabase, todayStr, quickProjectId]);

  useEffect(() => {
    fetchStudioCalendarData();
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
  const firstDayOfWeek = new Date(year, monthIndex, 1).getDay();
  const totalDays = new Date(year, monthIndex + 1, 0).getDate();

  // Index all events cleanly by date (YYYY-MM-DD) for the active month AND selected week
  const buildBucketForDate = useCallback(
    (dateStr: string) => {
      const reviews =
        filterMode === 'all' || filterMode === 'milestones'
          ? reviewEvents.filter((r) => r.date === dateStr)
          : [];

      const meetings =
        filterMode === 'all' || filterMode === 'meetings'
          ? meetingEvents.filter((m) => m.date === dateStr)
          : [];

      const tasks =
        filterMode === 'all' || filterMode === 'meetings'
          ? taskRows
              .filter((t) => t.task_date === dateStr)
              .map((t) => ({
                id: t.id,
                date: t.task_date,
                userId: t.user_id,
                userName: profileMap[t.user_id]?.full_name || 'Team Member',
                title: t.title,
                priority: t.priority,
                isCompleted: t.is_completed,
              }))
          : [];

      const leaves: CalendarLeaveEvent[] = [];
      if (filterMode === 'all' || filterMode === 'leaves') {
        leaveRows.forEach((lr) => {
          if (isRejectedLeaveStatus(lr.status)) return;
          if (dateStr >= lr.start_date && dateStr <= lr.end_date) {
            const prof = profileMap[lr.user_id];
            const approved = isApprovedLeaveStatus(lr.status);
            const pending = isActivePendingLeaveStatus(lr.status);
            if (!approved && !pending) return;

            const delegation = extractDelegationInfo(lr);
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
      }

      const attendance: CalendarAttendanceEvent[] = [];
      if (filterMode === 'all' || filterMode === 'attendance') {
        attendanceRows
          .filter((att) => att.work_date === dateStr)
          .forEach((att) => {
            const prof = profileMap[att.user_id];
            attendance.push({
              id: `${att.id}-${dateStr}`,
              date: dateStr,
              userId: att.user_id,
              userName: prof?.full_name || 'Staff Member',
              department: prof?.department || 'studio',
              status: att.status,
              checkIn: att.check_in || '09:30 AM',
              checkOut: att.check_out || (att.is_online ? 'Online Now' : '06:30 PM'),
              isLate: Boolean(att.is_late),
              isOnline: Boolean(att.is_online),
            });
          });
      }

      const totalCount =
        reviews.length + meetings.length + tasks.length + leaves.length + attendance.length;

      return { reviews, meetings, tasks, leaves, attendance, totalCount };
    },
    [filterMode, reviewEvents, meetingEvents, taskRows, leaveRows, attendanceRows, profileMap]
  );

  const selectedDayBucket = useMemo(
    () => buildBucketForDate(selectedDate),
    [buildBucketForDate, selectedDate]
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

  // Build flat event payload for /api/calendar/google-sync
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
        })
      );
      b.meetings.forEach((m) =>
        items.push({
          key: `meeting-${m.id}`,
          date: dateStr,
          title: `Meeting: ${m.title} (${m.projectName})`,
          startTime: m.time || undefined,
          description: `Project: ${m.projectName}`,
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
          description: `${t.userName} • Priority: ${t.priority}`,
        })
      );
    }
    return items;
  }, [totalDays, year, monthIndex, buildBucketForDate]);

  // Inline Quick-Add handler
  const handleQuickAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickTitle.trim() || !user?.id) return;
    setQuickSaving(true);
    try {
      if (quickAddType === 'task') {
        const res = await fetch('/api/tasks/daily', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId: user.id,
            title: quickTitle.trim(),
            priority: quickPriority,
            task_date: selectedDate,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data.error || 'Failed to add task');
        studioToast.success('Task Scheduled', `Added "${quickTitle.trim()}" on ${formatShortDayHeader(selectedDate)}`);
      } else {
        const targetProject =
          projectsList.find((p) => p.id === quickProjectId) || projectsList[0];
        if (!targetProject) {
          throw new Error('Select a studio project first to attach the meeting.');
        }
        const existing = projectDetailsMap[targetProject.id] || { id: targetProject.id };
        const newMtg: ProjectMeetingItem = {
          id: `mtg-${Date.now()}`,
          title: quickTitle.trim(),
          meeting_date: selectedDate,
          meeting_time: quickTime.trim() || '11:00 AM',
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
              project_name: existing.project_name || targetProject.project_name || targetProject.name || 'Commission',
              company_name: existing.company_name || targetProject.company_name || undefined,
              scheduled_meetings: nextMeetings,
            },
            updatedBy: user.full_name || user.email || 'Studio User',
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data.error || 'Failed to schedule meeting');
        studioToast.success('Meeting Scheduled', `Scheduled "${quickTitle.trim()}" on ${formatShortDayHeader(selectedDate)}`);
      }

      setQuickTitle('');
      setIsQuickAddOpen(false);
      await fetchStudioCalendarData();
    } catch (err: unknown) {
      studioToast.error('Quick-Add Failed', err instanceof Error ? err.message : 'Unable to save item');
    } finally {
      setQuickSaving(false);
    }
  };

  // List of compact pills for a cell (capped at 2 pills + +X more)
  const buildCellPills = (dateStr: string): { pills: CompactPillItem[]; extraCount: number; tint: 'warm' | 'cool' | 'none' } => {
    const b = buildBucketForDate(dateStr);
    const items: CompactPillItem[] = [];

    b.reviews.forEach((r) => {
      items.push({
        id: r.id,
        label: r.projectName,
        dotColor: r.statusTag === 'At Risk' ? 'bg-rose-500' : r.statusTag === 'Deadline' ? 'bg-amber-400' : 'bg-[#10b981]',
        chipClass:
          r.statusTag === 'At Risk'
            ? 'bg-rose-500/15 text-rose-700 dark:text-rose-200 border-rose-400/35'
            : r.statusTag === 'Deadline'
            ? 'bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-400/35'
            : 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-emerald-400/30',
      });
    });

    b.meetings.forEach((m) => {
      items.push({
        id: m.id,
        label: m.title,
        dotColor: 'bg-[#38bdf8]',
        chipClass: 'bg-[#38bdf8]/15 text-sky-900 dark:text-sky-200 border-[#38bdf8]/30',
      });
    });

    b.leaves.forEach((l) => {
      items.push({
        id: l.id,
        label: `${l.userName.split(' ')[0]} • ${l.stageLabel === 'APPROVED' ? 'Leave' : 'Pending'}`,
        dotColor: l.stageLabel === 'APPROVED' ? 'bg-rose-500' : 'bg-amber-500',
        chipClass:
          l.stageLabel === 'APPROVED'
            ? 'bg-rose-500/15 text-rose-800 dark:text-rose-200 border-rose-400/35'
            : 'bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-400/35',
      });
    });

    b.tasks.forEach((t) => {
      items.push({
        id: t.id,
        label: t.title,
        dotColor: 'bg-[#10b981]',
        chipClass: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-emerald-400/30',
      });
    });

    if (b.attendance.length > 0) {
      const lateCount = b.attendance.filter((a) => a.isLate).length;
      items.push({
        id: `att-${dateStr}`,
        label: lateCount > 0 ? `${b.attendance.length} Punches (${lateCount} Late)` : `${b.attendance.length} Punches`,
        dotColor: lateCount > 0 ? 'bg-amber-500' : 'bg-[#10b981]',
        chipClass:
          lateCount > 0
            ? 'bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-400/35'
            : 'bg-[#38bdf8]/12 text-sky-900 dark:text-sky-200 border-[#38bdf8]/25',
      });
    }

    const hasWarm =
      b.reviews.some((r) => !r.isCompleted && (r.statusTag === 'At Risk' || r.statusTag === 'Deadline')) ||
      b.leaves.length > 0 ||
      b.attendance.some((a) => a.isLate);
    const hasCool = items.length > 0 && !hasWarm;

    return {
      pills: items.slice(0, 2),
      extraCount: Math.max(0, items.length - 2),
      tint: hasWarm ? 'warm' : hasCool ? 'cool' : 'none',
    };
  };

  // Current week dates for Week View (Sun..Sat containing selectedDate)
  const sunWeekDates = useMemo(() => {
    const [y, m, d] = selectedDate.split('-').map(Number);
    const base = new Date(y, (m || 1) - 1, d || 1);
    const sun = new Date(base.getFullYear(), base.getMonth(), base.getDate() - base.getDay());
    return Array.from({ length: 7 }).map((_, idx) => {
      const cur = new Date(sun.getFullYear(), sun.getMonth(), sun.getDate() + idx);
      return toYMD(cur.getFullYear(), cur.getMonth(), cur.getDate());
    });
  }, [selectedDate]);

  return (
    <div className="w-full max-w-[1540px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
      {/* TOP WORKSPACE HEADER */}
      <div className="glass-card rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-slate-600 dark:text-[#38bdf8]">
            <CalendarDays className="w-4 h-4 text-[#10b981]" />
            <span>Studio Master-Detail Calendar</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 dark:text-white">
            Team Shifts, Milestones, Leaves &amp; Agenda
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Click any day cell to inspect studio telemetry, leave coverage, and weekly workload in real time
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={() => setIsSyncModalOpen(true)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold skeuo-btn border flex items-center gap-2 cursor-pointer transition-all ${
              isSynced
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-400/45 shadow-[0_0_16px_rgba(16,185,129,0.28)]'
                : 'bg-gradient-to-r from-[#2563eb] via-[#0ea5e9] to-[#10b981] text-white border-white/25 shadow-[0_0_16px_rgba(56,189,248,0.28)]'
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

          <button
            type="button"
            onClick={fetchStudioCalendarData}
            disabled={loading}
            className="px-3 py-2 rounded-xl text-xs font-bold skeuo-btn bg-white/80 dark:bg-slate-800/75 border border-slate-300/60 dark:border-slate-400/20 text-slate-800 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#38bdf8] ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* TOP CONTROL BAR */}
      <div className="glass-card-static rounded-2xl p-3.5 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        {/* Left: Month/Year Selector, < Today >, Filter Pills */}
        <div className="flex flex-wrap items-center gap-2.5">
          <MonthYearSelector
            year={year}
            monthIndex={monthIndex}
            onChange={(ny, nm) => setCurrentMonth(new Date(ny, nm, 1))}
          />

          <div className="inline-flex items-center gap-1 skeuo-well p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setCurrentMonth(new Date(year, monthIndex - 1, 1))}
              className="p-1.5 rounded-lg hover:bg-white/80 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
              title="Previous Month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                const [ty, tm] = todayStr.split('-').map(Number);
                setCurrentMonth(new Date(ty, (tm || 1) - 1, 1));
                setSelectedDate(todayStr);
              }}
              className="px-2.5 py-1 rounded-lg text-xs font-bold text-slate-800 dark:text-white hover:bg-white/80 dark:hover:bg-slate-800 cursor-pointer"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => setCurrentMonth(new Date(year, monthIndex + 1, 1))}
              className="p-1.5 rounded-lg hover:bg-white/80 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
              title="Next Month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                { id: 'all', label: 'All Events' },
                { id: 'attendance', label: 'Attendance & Shifts' },
                { id: 'leaves', label: 'Leaves' },
                { id: 'milestones', label: 'Project Deadlines & Milestones' },
                { id: 'meetings', label: 'Meetings' },
              ] as { id: CalendarFilterMode; label: string }[]
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilterMode(f.id)}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                  filterMode === f.id
                    ? 'bg-[#053229] text-white dark:bg-[#38bdf8]/20 dark:text-white dark:border dark:border-[#38bdf8]/40 shadow-xs'
                    : 'skeuo-well text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Right: Segmented View Switcher in recessed .glass-pill-nav */}
        <div className="inline-flex items-center p-1 rounded-full glass-pill-nav self-start xl:self-auto shrink-0">
          {(['month', 'week', 'list'] as CalendarViewMode[]).map((vm) => (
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

      {/* MASTER-DETAIL SPLIT-SCREEN (70% LEFT / 30% STICKY RIGHT INSPECTOR) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT PANE (~70% / 8 cols) */}
        <div className="xl:col-span-8 glass-card-static rounded-2xl overflow-hidden">
          {viewMode === 'month' && (
            <>
              <div className="grid grid-cols-7 border-b border-slate-300/60 dark:border-slate-400/15 bg-slate-100/70 dark:bg-slate-900/60 text-center font-mono text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 py-2.5">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, idx) => (
                  <div key={d} className={idx === 0 ? 'text-rose-600 dark:text-rose-400 font-black' : ''}>
                    {d}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1 p-1.5 bg-slate-200/35 dark:bg-[#040711]/55">
                {Array.from({ length: firstDayOfWeek }).map((_, idx) => (
                  <div key={`empty-${idx}`} className="min-h-[104px] rounded-xl bg-slate-900/5 dark:bg-slate-900/20 opacity-25" />
                ))}

                {Array.from({ length: totalDays }).map((_, idx) => {
                  const dayNum = idx + 1;
                  const dateStr = toYMD(year, monthIndex, dayNum);
                  const { pills, extraCount, tint } = buildCellPills(dateStr);
                  const isToday = dateStr === todayStr;
                  const isSelected = dateStr === selectedDate;

                  return (
                    <button
                      key={dateStr}
                      type="button"
                      onClick={() => setSelectedDate(dateStr)}
                      className={`min-h-[108px] p-2 rounded-xl text-left flex flex-col justify-between transition-all cursor-pointer border ${
                        isSelected
                          ? 'bg-sky-500/15 dark:bg-[#38bdf8]/15 border-[#38bdf8] ring-2 ring-[#38bdf8]/65 shadow-[0_0_20px_rgba(56,189,248,0.28)] z-10'
                          : tint === 'warm'
                          ? 'bg-amber-500/12 dark:bg-amber-500/12 border-amber-400/30 hover:bg-amber-500/18'
                          : tint === 'cool'
                          ? 'bg-[#38bdf8]/10 dark:bg-[#38bdf8]/10 border-[#38bdf8]/25 hover:bg-[#38bdf8]/15'
                          : 'bg-white/65 dark:bg-slate-900/45 border-slate-300/40 dark:border-slate-400/10 hover:bg-white/85 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex items-center justify-between w-full">
                        <span
                          className={`text-xs font-mono font-black w-6 h-6 rounded-full flex items-center justify-center ${
                            isToday
                              ? 'bg-gradient-to-br from-[#2563eb] to-[#10b981] text-white shadow-[0_0_10px_rgba(56,189,248,0.45)]'
                              : isSelected
                              ? 'text-[#053229] dark:text-[#38bdf8]'
                              : 'text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {dayNum}
                        </span>
                        {extraCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded-md text-[9px] font-mono font-bold bg-slate-900/10 dark:bg-slate-800 text-slate-700 dark:text-[#38bdf8]">
                            +{extraCount} more
                          </span>
                        )}
                      </div>

                      <div className="space-y-1 mt-1.5 w-full overflow-hidden">
                        {pills.map((p) => (
                          <div
                            key={p.id}
                            className={`px-1.5 py-0.5 rounded-md text-[9px] font-semibold border flex items-center gap-1 truncate ${p.chipClass}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${p.dotColor}`} />
                            <span className="truncate">{p.label}</span>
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
            <div className="p-4 space-y-3">
              <div className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-[#38bdf8] font-bold">
                Week View &bull; {formatShortDayHeader(sunWeekDates[0])} – {formatShortDayHeader(sunWeekDates[6])}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-7 gap-2.5">
                {sunWeekDates.map((dateStr) => {
                  const b = buildBucketForDate(dateStr);
                  const isSelected = dateStr === selectedDate;
                  const isToday = dateStr === todayStr;

                  return (
                    <button
                      key={dateStr}
                      type="button"
                      onClick={() => handleSelectDate(dateStr)}
                      className={`min-h-[240px] p-3 rounded-2xl border text-left flex flex-col justify-between gap-2 transition-all cursor-pointer ${
                        isSelected
                          ? 'glass-card border-[#38bdf8] ring-2 ring-[#38bdf8]/60 shadow-[0_0_18px_rgba(56,189,248,0.28)]'
                          : 'glass-card hover:-translate-y-0.5'
                      }`}
                    >
                      <div className="flex items-center justify-between border-b border-slate-300/40 dark:border-slate-400/15 pb-1.5">
                        <span className={`text-xs font-mono font-black ${isToday ? 'text-[#10b981]' : 'text-slate-900 dark:text-white'}`}>
                          {formatShortDayHeader(dateStr)}
                        </span>
                        <span className="text-[10px] font-mono font-bold text-[#38bdf8]">
                          {b.totalCount}
                        </span>
                      </div>

                      <div className="flex-1 space-y-1.5 overflow-hidden">
                        {b.reviews.slice(0, 2).map((r) => (
                          <div key={r.id} className="p-1.5 rounded-lg bg-amber-500/15 border border-amber-400/30 text-[10px] font-bold truncate text-amber-900 dark:text-amber-200">
                            {r.projectName}
                          </div>
                        ))}
                        {b.leaves.slice(0, 2).map((l) => (
                          <div key={l.id} className="p-1.5 rounded-lg bg-rose-500/15 border border-rose-400/30 text-[10px] font-semibold truncate text-rose-800 dark:text-rose-200">
                            {l.userName.split(' ')[0]} ({l.stageLabel})
                          </div>
                        ))}
                        {b.tasks.slice(0, 2).map((t) => (
                          <div key={t.id} className="p-1.5 rounded-lg bg-emerald-500/15 border border-emerald-400/30 text-[10px] font-semibold truncate text-emerald-900 dark:text-emerald-200">
                            {t.title}
                          </div>
                        ))}
                        {b.totalCount === 0 && (
                          <p className="text-[10px] text-slate-400 italic pt-2">Clear day</p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {viewMode === 'list' && (
            <div className="p-4 space-y-2.5 max-h-[680px] overflow-y-auto">
              {Array.from({ length: totalDays }).map((_, idx) => {
                const dateStr = toYMD(year, monthIndex, idx + 1);
                const b = buildBucketForDate(dateStr);
                if (b.totalCount === 0 && dateStr !== selectedDate) return null;
                const isSelected = dateStr === selectedDate;

                return (
                  <button
                    key={dateStr}
                    type="button"
                    onClick={() => setSelectedDate(dateStr)}
                    className={`w-full text-left p-3.5 rounded-2xl border transition-all flex items-center justify-between gap-4 cursor-pointer ${
                      isSelected
                        ? 'glass-card border-[#38bdf8] ring-2 ring-[#38bdf8]/50'
                        : 'glass-card'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-2">
                        <span>{formatShortDayHeader(dateStr)}</span>
                        {dateStr === todayStr && (
                          <span className="px-2 py-0.5 rounded-full text-[9px] font-mono bg-[#10b981]/20 text-[#10b981] border border-[#10b981]/35">
                            TODAY
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                        {b.reviews.length} milestones &bull; {b.meetings.length} meetings &bull; {b.leaves.length} leaves &bull; {b.attendance.length} punches
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-full text-xs font-mono font-bold skeuo-well text-slate-800 dark:text-[#38bdf8]">
                      {b.totalCount} items
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* RIGHT PANE (30% / 4 cols — STICKY DAY INSPECTOR + THIS WEEK BAR CHART) */}
        <div className="xl:col-span-4 space-y-4 sticky top-24">
          {/* TOP SECTION: Selected Day Agenda */}
          <div className="glass-card-static rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-300/60 dark:border-slate-400/15 pb-3">
              <div>
                <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-[#38bdf8] font-bold">
                  Selected Day Agenda
                </div>
                <h2 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <span>{formatShortDayHeader(selectedDate)}</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[#38bdf8]/15 text-[#0284c7] dark:text-[#38bdf8] border border-[#38bdf8]/30">
                    {selectedDayBucket.totalCount}
                  </span>
                </h2>
              </div>

              <div className="inline-flex items-center gap-1 skeuo-well p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => handleSelectDate(shiftYmd(selectedDate, -1))}
                  className="p-1.5 rounded-lg hover:bg-white/80 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                  title="Previous Day"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectDate(shiftYmd(selectedDate, 1))}
                  className="p-1.5 rounded-lg hover:bg-white/80 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                  title="Next Day"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="space-y-3 max-h-[370px] overflow-y-auto pr-1">
              {/* 1. Project Deadlines & Site Milestones */}
              {selectedDayBucket.reviews.map((rev) => (
                <div
                  key={rev.id}
                  className="glass-card rounded-xl p-3 space-y-2 border border-slate-300/50 dark:border-slate-400/15"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#2563eb] to-[#10b981] text-white font-black text-xs flex items-center justify-center shrink-0">
                        {rev.projectName.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {rev.projectName}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {rev.title}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-bold uppercase border ${
                          rev.statusTag === 'At Risk'
                            ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300 border-rose-500/40'
                            : rev.statusTag === 'Deadline'
                            ? 'bg-amber-500/20 text-amber-800 dark:text-amber-300 border-amber-500/40'
                            : 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border-emerald-500/40'
                        }`}
                      >
                        {rev.statusTag}
                      </span>
                      <a
                        href={buildGoogleCalendarUrl({
                          title: `${rev.projectName}: ${rev.title}`,
                          date: rev.date,
                          description: `Status: ${rev.statusTag}${rev.companyName ? ` | Client: ${rev.companyName}` : ''}`,
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md skeuo-well text-[9px] font-mono font-bold text-[#0284c7] dark:text-[#38bdf8] hover:underline"
                        title="Add this milestone/deadline to Google Calendar"
                      >
                        <span>GCal</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    </div>
                  </div>

                  {rev.taggedUsers.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {rev.taggedUsers.map((t) => (
                        <span
                          key={t.id}
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md skeuo-well text-[9px] font-mono text-slate-700 dark:text-slate-300"
                        >
                          <AtSign className="w-2.5 h-2.5 text-[#38bdf8]" />
                          {t.full_name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}

              {/* 2. Attendance & Shift Log Summary */}
              {selectedDayBucket.attendance.length > 0 && (
                <div className="glass-card rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-[#38bdf8] font-bold">
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3" /> Shift Log (09:30 AM – 06:30 PM IST)
                    </span>
                    <div className="flex items-center gap-2">
                      <a
                        href={buildGoogleCalendarUrl({
                          title: `Studio Attendance Shift (${selectedDayBucket.attendance.length} logs)`,
                          date: selectedDate,
                          startTime: '09:30 AM',
                          endTime: '06:30 PM',
                          description: selectedDayBucket.attendance
                            .slice(0, 8)
                            .map((a) => `${a.userName}: ${a.checkIn}-${a.checkOut}`)
                            .join(' | '),
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-0.5 text-[9px] font-mono font-bold text-[#0284c7] dark:text-[#38bdf8] hover:underline normal-case"
                      >
                        <span>GCal</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                      <Link href="/hr" className="text-[#10b981] hover:underline flex items-center gap-0.5">
                        <span>HR Dossier</span>
                        <ArrowUpRight className="w-2.5 h-2.5" />
                      </Link>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    {selectedDayBucket.attendance.slice(0, 5).map((att) => (
                      <div key={att.id} className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                          {att.userName}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold shrink-0 border ${
                            att.isLate
                              ? 'bg-amber-500/20 text-amber-800 dark:text-amber-300 border-amber-500/40'
                              : 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border-emerald-500/40'
                          }`}
                        >
                          {att.checkIn} - {att.isOnline ? 'Online Now' : att.isLate ? 'Late' : att.checkOut}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 3. Approved / Pending Leaves */}
              {selectedDayBucket.leaves.map((lv) => (
                <div key={lv.id} className="glass-card rounded-xl p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Shield className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                      <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {lv.userName}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[9px] font-mono font-bold uppercase border ${
                          lv.stageLabel === 'APPROVED'
                            ? 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border-emerald-500/40'
                            : 'bg-amber-500/20 text-amber-800 dark:text-amber-300 border-amber-500/40'
                        }`}
                      >
                        {lv.stageLabel}
                      </span>
                      <a
                        href={buildGoogleCalendarUrl({
                          title: `[On Leave] ${lv.userName}`,
                          date: lv.date,
                          description: `${lv.leaveType} (${lv.stageLabel})${lv.coverName ? ` | Cover: ${lv.coverName}` : ''}`,
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md skeuo-well text-[9px] font-mono font-bold text-[#0284c7] dark:text-[#38bdf8] hover:underline"
                      >
                        <span>GCal</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between">
                    <span>{lv.leaveType}</span>
                    {lv.coverName && (
                      <span className="font-mono text-[#38bdf8]">Cover: {lv.coverName}</span>
                    )}
                  </div>
                </div>
              ))}

              {/* 4. Scheduled Meetings */}
              {selectedDayBucket.meetings.map((mtg) => (
                <div key={mtg.id} className="glass-card rounded-xl p-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white truncate flex items-center gap-1.5">
                      <Briefcase className="w-3.5 h-3.5 text-[#38bdf8] shrink-0" />
                      {mtg.title}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {mtg.time && (
                        <span className="text-[10px] font-mono text-[#38bdf8]">{mtg.time}</span>
                      )}
                      <a
                        href={buildGoogleCalendarUrl({
                          title: `Meeting: ${mtg.title}`,
                          date: mtg.date,
                          startTime: mtg.time,
                          description: `Project: ${mtg.projectName}`,
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md skeuo-well text-[9px] font-mono font-bold text-[#0284c7] dark:text-[#38bdf8] hover:underline"
                      >
                        <span>GCal</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    </div>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    {mtg.projectName}
                  </div>
                </div>
              ))}

              {/* 5. Daily Tasks */}
              {selectedDayBucket.tasks.map((t) => (
                <div key={t.id} className="glass-card rounded-xl p-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <ListTodo className="w-3.5 h-3.5 text-[#10b981] shrink-0" />
                    <div className="min-w-0">
                      <div className={`text-xs font-semibold truncate ${t.isCompleted ? 'line-through text-slate-400' : 'text-slate-900 dark:text-white'}`}>
                        {t.title}
                      </div>
                      <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">{t.userName}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-mono skeuo-well text-slate-700 dark:text-slate-300">
                      {t.priority}
                    </span>
                    <a
                      href={buildGoogleCalendarUrl({
                        title: `[Task] ${t.title}`,
                        date: t.date,
                        description: `${t.userName} • Priority: ${t.priority}`,
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md skeuo-well text-[9px] font-mono font-bold text-[#0284c7] dark:text-[#38bdf8] hover:underline"
                    >
                      <span>GCal</span>
                      <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  </div>
                </div>
              ))}

              {selectedDayBucket.totalCount === 0 && (
                <div className="p-4 rounded-xl skeuo-well text-center space-y-1 text-xs text-slate-500 dark:text-slate-400">
                  <CheckCircle2 className="w-5 h-5 mx-auto text-[#10b981]" />
                  <p>No deadlines, shifts, or leaves logged for {formatShortDayHeader(selectedDate)}.</p>
                </div>
              )}
            </div>

            {/* Inline Quick-Add */}
            {!isQuickAddOpen ? (
              <button
                type="button"
                onClick={() => setIsQuickAddOpen(true)}
                className="w-full py-2.5 px-3 rounded-xl text-xs font-bold skeuo-well hover:bg-white/75 dark:hover:bg-slate-800/60 text-slate-700 dark:text-[#38bdf8] flex items-center justify-center gap-1.5 transition-all cursor-pointer border border-dashed border-slate-400/40"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add task or meeting on {formatShortDate(selectedDate)}</span>
              </button>
            ) : (
              <form onSubmit={handleQuickAddSubmit} className="p-3 rounded-xl skeuo-well space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="inline-flex p-0.5 rounded-lg glass-pill-nav text-[10px] font-bold">
                    <button
                      type="button"
                      onClick={() => setQuickAddType('task')}
                      className={`px-2 py-1 rounded-md cursor-pointer ${
                        quickAddType === 'task'
                          ? 'bg-white text-[#053229] dark:bg-[#38bdf8]/25 dark:text-white'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      Task
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuickAddType('meeting')}
                      className={`px-2 py-1 rounded-md cursor-pointer ${
                        quickAddType === 'meeting'
                          ? 'bg-white text-[#053229] dark:bg-[#38bdf8]/25 dark:text-white'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      Meeting
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsQuickAddOpen(false)}
                    className="text-[10px] font-mono text-slate-400 hover:text-slate-200 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>

                <input
                  type="text"
                  required
                  value={quickTitle}
                  onChange={(e) => setQuickTitle(e.target.value)}
                  placeholder={quickAddType === 'task' ? 'Task description...' : 'Meeting title...'}
                  className="w-full px-3 py-1.5 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-slate-300/60 dark:border-slate-400/20 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-[#38bdf8]"
                />

                {quickAddType === 'task' ? (
                  <select
                    value={quickPriority}
                    onChange={(e) => setQuickPriority(e.target.value as 'Normal' | 'High' | 'Urgent')}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-slate-300/60 dark:border-slate-400/20 text-xs text-slate-900 dark:text-white"
                  >
                    <option value="Normal">Priority: Normal</option>
                    <option value="High">Priority: High</option>
                    <option value="Urgent">Priority: Urgent</option>
                  </select>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={quickProjectId}
                      onChange={(e) => setQuickProjectId(e.target.value)}
                      className="px-2 py-1.5 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-slate-300/60 dark:border-slate-400/20 text-xs text-slate-900 dark:text-white truncate"
                    >
                      {projectsList.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.project_name || p.name || p.id.slice(0, 8)}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={quickTime}
                      onChange={(e) => setQuickTime(e.target.value)}
                      placeholder="11:00 AM"
                      className="px-2 py-1.5 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-slate-300/60 dark:border-slate-400/20 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={quickSaving}
                  className="w-full py-1.5 rounded-lg text-xs font-bold skeuo-btn bg-[#053229] text-white dark:bg-[#38bdf8]/25 dark:border dark:border-[#38bdf8]/40 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3 h-3" />
                  <span>{quickSaving ? 'Saving...' : 'Add to Schedule'}</span>
                </button>
              </form>
            )}
          </div>

          {/* BOTTOM SECTION: This Week Workload Bar Chart */}
          <ThisWeekWorkloadChart
            days={weekDaysInput}
            onSelectDate={handleSelectDate}
            subtitle="Studio events across Mon–Sun"
          />
        </div>
      </div>

      {/* Google Calendar Sync Hub Modal */}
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
    </div>
  );
}
