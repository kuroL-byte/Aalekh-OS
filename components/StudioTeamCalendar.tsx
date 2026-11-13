'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { createClient } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';
import {
  formatShortDate,
  isUserTaggedInMilestone,
  ProjectMeetingItem,
  ProjectMilestoneItem,
  TaggedColleague,
} from '@/lib/projectMilestones';
import { ProjectExtendedDetails } from '@/app/api/project-details/route';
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
  Users2,
  ListTodo,
  Sparkles,
  AtSign,
  AlertCircle,
  CheckCircle2,
  Clock,
  RefreshCw,
  Filter,
} from 'lucide-react';

type CalendarFilterMode = 'all' | 'reviews' | 'tasks_meetings' | 'absences' | 'tagged_to_me';

interface ProfileMini {
  id: string;
  full_name: string;
  department: string;
  email: string;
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
}

interface AttendanceRow {
  id: string;
  user_id: string;
  work_date: string;
  status: string;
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

interface CalendarAbsenceEvent {
  id: string;
  date: string;
  userId: string;
  userName: string;
  department: string;
  kind: 'approved_leave' | 'pending_leave' | 'absent';
  label: string;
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

function toYMD(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

export default function StudioTeamCalendar() {
  const { user } = useAuth();
  const supabase = createClient();

  const todayStr = getStudioTodayDateStr();
  const [currentMonth, setCurrentMonth] = useState<Date>(() => {
    const [y, m] = todayStr.split('-').map(Number);
    return new Date(y, (m || 1) - 1, 1);
  });
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [filterMode, setFilterMode] = useState<CalendarFilterMode>('all');
  const [loading, setLoading] = useState(true);

  const [profiles, setProfiles] = useState<ProfileMini[]>([]);
  const [leaveRows, setLeaveRows] = useState<LeaveRow[]>([]);
  const [attendanceRows, setAttendanceRows] = useState<AttendanceRow[]>([]);
  const [taskRows, setTaskRows] = useState<DailyTaskRow[]>([]);
  const [reviewEvents, setReviewEvents] = useState<CalendarReviewEvent[]>([]);
  const [meetingEvents, setMeetingEvents] = useState<CalendarMeetingEvent[]>([]);

  const fetchStudioCalendarData = useCallback(async () => {
    setLoading(true);
    try {
      const monthStart = toYMD(currentMonth.getFullYear(), currentMonth.getMonth(), 1);
      const daysInMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 0).getDate();
      const monthEnd = toYMD(currentMonth.getFullYear(), currentMonth.getMonth(), daysInMonth);

      const [profilesRes, leavesRes, attRes, tasksRes, detailsRes] = await Promise.all([
        supabase.from('user_profiles').select('id, full_name, department, email'),
        supabase
          .from('leave_requests')
          .select('id, user_id, user_name, department, leave_type, start_date, end_date, status')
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
      if (leavesRes.data) setLeaveRows(leavesRes.data as LeaveRow[]);
      if (attRes?.records) {
        setAttendanceRows(
          attRes.records.map((r: any) => ({
            id: r.id,
            user_id: r.user_id,
            work_date: r.date,
            status: r.status,
          }))
        );
      } else {
        // Fallback to direct DB select if API fails
        const { data: dbAtt } = await supabase
          .from('attendance_records')
          .select('id, user_id, work_date, status')
          .gte('work_date', monthStart)
          .lte('work_date', monthEnd);
        if (dbAtt) setAttendanceRows(dbAtt as AttendanceRow[]);
      }
      if (tasksRes.data) setTaskRows(tasksRes.data as DailyTaskRow[]);

      if (detailsRes?.success && detailsRes.allDetails) {
        const reviews: CalendarReviewEvent[] = [];
        const meetings: CalendarMeetingEvent[] = [];

        Object.entries(detailsRes.allDetails as Record<string, ProjectExtendedDetails>).forEach(
          ([projectId, proj]) => {
            const projectLabel = proj.project_name || `Project ${projectId.slice(0, 6)}`;
            (proj.milestones || []).forEach((m: ProjectMilestoneItem) => {
              if (!m.review_date) return;
              reviews.push({
                id: `${projectId}-${m.id}`,
                date: m.review_date,
                projectId,
                projectName: projectLabel,
                companyName: proj.company_name,
                title: m.title,
                isCompleted: !!m.is_completed,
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
          }
        );

        setReviewEvents(reviews);
        setMeetingEvents(meetings);
      }
    } catch (err) {
      console.error('Failed loading studio calendar:', err);
    } finally {
      setLoading(false);
    }
  }, [currentMonth, supabase]);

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

  // Review Radar Banner: Reviews Today or Next Review
  const reviewsToday = useMemo(
    () => reviewEvents.filter((r) => r.date === todayStr && !r.isCompleted),
    [reviewEvents, todayStr]
  );

  const meetingsToday = useMemo(
    () => meetingEvents.filter((m) => m.date === todayStr),
    [meetingEvents, todayStr]
  );

  const nextUpcomingReview = useMemo(() => {
    const future = reviewEvents
      .filter((r) => r.date > todayStr && !r.isCompleted)
      .sort((a, b) => a.date.localeCompare(b.date));
    return future[0] || null;
  }, [reviewEvents, todayStr]);

  // Build per-date index for the visible month
  const dayDataMap = useMemo(() => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const map: Record<
      string,
      {
        reviews: CalendarReviewEvent[];
        meetings: CalendarMeetingEvent[];
        absences: CalendarAbsenceEvent[];
        tasks: CalendarTaskEvent[];
      }
    > = {};

    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = toYMD(year, month, d);
      map[dateStr] = { reviews: [], meetings: [], absences: [], tasks: [] };
    }

    reviewEvents.forEach((rev) => {
      if (!map[rev.date]) return;
      if (filterMode === 'tagged_to_me' && !isUserTaggedInMilestone({ tagged_users: rev.taggedUsers, title: rev.title }, user?.id, user?.full_name)) {
        return;
      }
      if (filterMode === 'all' || filterMode === 'reviews' || filterMode === 'tagged_to_me') {
        map[rev.date].reviews.push(rev);
      }
    });

    meetingEvents.forEach((mtg) => {
      if (!map[mtg.date]) return;
      if (filterMode === 'all' || filterMode === 'tasks_meetings') {
        map[mtg.date].meetings.push(mtg);
      }
    });

    taskRows.forEach((task) => {
      if (!map[task.task_date]) return;
      if (filterMode === 'tagged_to_me' && task.user_id !== user?.id) return;
      if (filterMode === 'all' || filterMode === 'tasks_meetings' || filterMode === 'tagged_to_me') {
        const owner = profileMap[task.user_id];
        map[task.task_date].tasks.push({
          id: task.id,
          date: task.task_date,
          userId: task.user_id,
          userName: owner?.full_name || 'Team Member',
          title: task.title,
          priority: task.priority,
          isCompleted: task.is_completed,
        });
      }
    });

    if (filterMode === 'all' || filterMode === 'absences') {
      // Index leaves by day
      for (let d = 1; d <= daysInMonth; d++) {
        const dateStr = toYMD(year, month, d);
        const seenUserIds = new Set<string>();

        leaveRows.forEach((lr) => {
          if (isRejectedLeaveStatus(lr.status)) return;
          if (dateStr >= lr.start_date && dateStr <= lr.end_date) {
            const prof = profileMap[lr.user_id];
            const approved = isApprovedLeaveStatus(lr.status);
            const pending = isActivePendingLeaveStatus(lr.status);
            if (!approved && !pending) return;

            seenUserIds.add(lr.user_id);
            map[dateStr].absences.push({
              id: `${lr.id}-${dateStr}`,
              date: dateStr,
              userId: lr.user_id,
              userName: lr.user_name || prof?.full_name || 'Employee',
              department: lr.department || prof?.department || 'studio',
              kind: approved ? 'approved_leave' : 'pending_leave',
              label: approved ? 'Approved Leave' : 'On Leave - Pending',
            });
          }
        });

        attendanceRows.forEach((att) => {
          if (att.work_date !== dateStr) return;
          const st = (att.status || '').toLowerCase();
          if (st.includes('absent') && !seenUserIds.has(att.user_id)) {
            const prof = profileMap[att.user_id];
            map[dateStr].absences.push({
              id: `${att.id}-${dateStr}`,
              date: dateStr,
              userId: att.user_id,
              userName: prof?.full_name || 'Employee',
              department: prof?.department || 'studio',
              kind: 'absent',
              label: 'Absent',
            });
          }
        });
      }
    }

    return map;
  }, [currentMonth, reviewEvents, meetingEvents, taskRows, leaveRows, attendanceRows, filterMode, user?.id, user?.full_name, profileMap]);

  // Calendar Grid cells
  const year = currentMonth.getFullYear();
  const monthIndex = currentMonth.getMonth();
  const firstDayOfWeek = new Date(year, monthIndex, 1).getDay(); // 0 = Sun
  const totalDays = new Date(year, monthIndex + 1, 0).getDate();

  const selectedDayBucket = dayDataMap[selectedDate] || {
    reviews: [],
    meetings: [],
    absences: [],
    tasks: [],
  };

  const monthTitle = currentMonth.toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  });

  const shiftMonth = (delta: number) => {
    const next = new Date(year, monthIndex + delta, 1);
    setCurrentMonth(next);
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Header & Review Radar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-[#355E58] text-xs font-mono uppercase tracking-wider">
            <CalendarDays className="w-4 h-4 text-[#053229]" />
            <span>Studio-Wide Operations Calendar</span>
          </div>
          <h1 className="text-2xl font-extrabold text-[#053229] mt-0.5">
            Absences, Project Reviews, Tasks &amp; Meetings
          </h1>
          <p className="text-xs text-[#355E58] mt-1">
            Visible to all studio teams — track who is absent, scheduled stakeholder meetings, tagged tasks, and project review dates.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchStudioCalendarData}
          disabled={loading}
          className="self-start lg:self-auto px-3.5 py-2 bg-white border border-[#A78D78]/30 hover:border-[#053229]/40 rounded-xl text-xs font-bold text-[#053229] flex items-center gap-2 shadow-2xs cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Calendar</span>
        </button>
      </div>

      {/* Review Today / Next Review Radar Banner */}
      <div
        className={`rounded-2xl border p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xs ${
          reviewsToday.length > 0 || meetingsToday.length > 0
            ? 'bg-amber-50 border-amber-300 text-amber-950'
            : 'bg-white border-[#A78D78]/25 text-[#053229]'
        }`}
      >
        <div className="flex items-start gap-3">
          <div
            className={`p-2.5 rounded-xl shrink-0 ${
              reviewsToday.length > 0 || meetingsToday.length > 0
                ? 'bg-amber-200/80 text-amber-900'
                : 'bg-[#053229]/10 text-[#053229]'
            }`}
          >
            <Sparkles className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            {reviewsToday.length > 0 || meetingsToday.length > 0 ? (
              <>
                <div className="text-xs font-extrabold uppercase tracking-wider text-amber-900">
                  Review / Meeting Today ({formatShortDate(todayStr)})
                </div>
                <div className="text-sm font-bold">
                  {reviewsToday.length} active project review{reviewsToday.length === 1 ? '' : 's'}
                  {meetingsToday.length > 0 ? ` · ${meetingsToday.length} stakeholder meeting(s)` : ''} scheduled today.
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  {reviewsToday.map((r) => (
                    <span
                      key={r.id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-xs font-semibold text-[#053229]"
                    >
                      <span className="font-bold">{r.projectName}:</span> {r.title}
                      {r.taggedUsers.length > 0 && (
                        <span className="text-[10px] font-mono text-amber-800">
                          (@{r.taggedUsers.map((u) => u.full_name.split(' ')[0]).join(', @')})
                        </span>
                      )}
                    </span>
                  ))}
                  {meetingsToday.map((m) => (
                    <span
                      key={m.id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-purple-50 border border-purple-200 text-xs font-semibold text-purple-900"
                    >
                      {m.projectName}: {m.title}
                      {m.time ? ` (${m.time})` : ''}
                    </span>
                  ))}
                </div>
              </>
            ) : nextUpcomingReview ? (
              <>
                <div className="text-xs font-extrabold uppercase tracking-wider text-[#355E58]">
                  No Review Today · Next Scheduled Review
                </div>
                <div className="text-sm font-bold text-[#053229]">
                  {formatShortDate(nextUpcomingReview.date)} — {nextUpcomingReview.projectName}: {nextUpcomingReview.title}
                </div>
                {nextUpcomingReview.taggedUsers.length > 0 && (
                  <div className="text-xs text-[#355E58] flex flex-wrap items-center gap-1.5">
                    <span>Tagged:</span>
                    {nextUpcomingReview.taggedUsers.map((t) => (
                      <span
                        key={t.id}
                        className="px-2 py-0.5 rounded-full bg-[#FAF8F5] border border-[#A78D78]/25 text-[11px] font-semibold"
                      >
                        @{t.full_name}
                      </span>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="text-xs font-extrabold uppercase tracking-wider text-[#355E58]">
                  Project Review Radar
                </div>
                <div className="text-sm font-semibold text-[#053229]">
                  No upcoming milestone reviews scheduled yet. Tag @colleagues with a Review Date inside any CEO Pipeline project to populate this radar.
                </div>
              </>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            const targetDate =
              reviewsToday.length > 0 || meetingsToday.length > 0
                ? todayStr
                : nextUpcomingReview?.date || todayStr;
            const [ty, tm] = targetDate.split('-').map(Number);
            if (ty && tm) setCurrentMonth(new Date(ty, tm - 1, 1));
            setSelectedDate(targetDate);
          }}
          className="px-3.5 py-2 bg-[#053229] text-[#E1D4C2] rounded-xl text-xs font-bold hover:bg-[#355E58] transition-colors shrink-0 cursor-pointer"
        >
          Jump to {reviewsToday.length > 0 || meetingsToday.length > 0 ? 'Today' : nextUpcomingReview ? 'Next Review' : 'Today'}
        </button>
      </div>

      {/* Filter Pills + Month Stepper */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white border border-[#A78D78]/25 rounded-2xl p-3.5 shadow-2xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-mono uppercase tracking-wider text-[#355E58] mr-1 flex items-center gap-1">
            <Filter className="w-3 h-3" /> Filter:
          </span>
          {(
            [
              { id: 'all', label: 'All Events' },
              { id: 'reviews', label: 'Reviews' },
              { id: 'tasks_meetings', label: 'Tasks & Meetings' },
              { id: 'absences', label: 'Absences & Leaves' },
              { id: 'tagged_to_me', label: 'Tagged To Me' },
            ] as { id: CalendarFilterMode; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterMode(tab.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                filterMode === tab.id
                  ? 'bg-[#053229] text-[#E1D4C2]'
                  : 'bg-[#FAF8F5] text-[#355E58] hover:bg-[#F2EDE4]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 self-end md:self-auto">
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            className="p-2 rounded-xl bg-[#FAF8F5] border border-[#A78D78]/25 hover:bg-[#F2EDE4] text-[#053229] cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="min-w-[140px] text-center text-sm font-extrabold text-[#053229]">
            {monthTitle}
          </div>
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            className="p-2 rounded-xl bg-[#FAF8F5] border border-[#A78D78]/25 hover:bg-[#F2EDE4] text-[#053229] cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              const [y, m] = todayStr.split('-').map(Number);
              setCurrentMonth(new Date(y, m - 1, 1));
              setSelectedDate(todayStr);
            }}
            className="px-3 py-1.5 rounded-xl bg-[#FAF8F5] border border-[#A78D78]/30 text-xs font-bold text-[#053229] hover:bg-[#F2EDE4] cursor-pointer"
          >
            Today
          </button>
        </div>
      </div>

      {/* Main Grid + Selected Date Breakdown Drawer */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Monthly Calendar Grid */}
        <div className="xl:col-span-8 bg-white border border-[#A78D78]/25 rounded-2xl overflow-hidden shadow-xs">
          <div className="grid grid-cols-7 bg-[#053229] text-[#E1D4C2] text-[10px] font-mono uppercase tracking-wider">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
              <div key={day} className="py-2.5 text-center font-bold border-r border-[#355E58]/40 last:border-r-0">
                {day}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 divide-x divide-y divide-[#A78D78]/15">
            {Array.from({ length: firstDayOfWeek }).map((_, idx) => (
              <div key={`empty-${idx}`} className="min-h-[104px] bg-[#FAF8F5]/50" />
            ))}

            {Array.from({ length: totalDays }).map((_, idx) => {
              const dayNum = idx + 1;
              const dateStr = toYMD(year, monthIndex, dayNum);
              const bucket = dayDataMap[dateStr] || {
                reviews: [],
                meetings: [],
                absences: [],
                tasks: [],
              };
              const isToday = dateStr === todayStr;
              const isSelected = dateStr === selectedDate;
              const hasReview = bucket.reviews.some((r) => !r.isCompleted);

              return (
                <button
                  key={dateStr}
                  type="button"
                  onClick={() => setSelectedDate(dateStr)}
                  className={`min-h-[108px] p-2 text-left flex flex-col justify-between transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-[#053229]/5 ring-2 ring-inset ring-[#053229]'
                      : isToday
                      ? 'bg-amber-50/40 hover:bg-amber-50/70'
                      : 'bg-white hover:bg-[#FAF8F5]'
                  }`}
                >
                  <div className="flex items-center justify-between w-full">
                    <span
                      className={`text-xs font-extrabold w-6 h-6 rounded-full flex items-center justify-center ${
                        isToday
                          ? 'bg-[#053229] text-[#E1D4C2]'
                          : isSelected
                          ? 'bg-[#355E58] text-white'
                          : 'text-[#053229]'
                      }`}
                    >
                      {dayNum}
                    </span>

                    {hasReview && (
                      <span
                        className="w-2 h-2 rounded-full bg-sky-500 animate-pulse"
                        title="Milestone Review Scheduled"
                      />
                    )}
                  </div>

                  <div className="space-y-1 mt-1.5 w-full overflow-hidden">
                    {bucket.reviews.slice(0, 1).map((r) => (
                      <div
                        key={r.id}
                        className={`px-1.5 py-0.5 rounded text-[9px] font-bold truncate border ${
                          r.isCompleted
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 line-through'
                            : 'bg-sky-50 text-sky-900 border-sky-200'
                        }`}
                      >
                        Review: {r.projectName}
                      </div>
                    ))}

                    {bucket.absences.slice(0, 2).map((abs) => (
                      <div
                        key={abs.id}
                        className={`px-1.5 py-0.5 rounded text-[9px] font-semibold truncate border ${
                          abs.kind === 'approved_leave'
                            ? 'bg-rose-50 text-rose-800 border-rose-200'
                            : abs.kind === 'pending_leave'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-zinc-100 text-zinc-800 border-zinc-300'
                        }`}
                      >
                        {abs.userName.split(' ')[0]} · {abs.label}
                      </div>
                    ))}

                    {bucket.meetings.slice(0, 1).map((m) => (
                      <div
                        key={m.id}
                        className="px-1.5 py-0.5 rounded text-[9px] font-semibold truncate bg-purple-50 text-purple-900 border border-purple-200"
                      >
                        Mtg: {m.title}
                      </div>
                    ))}

                    {bucket.tasks.length > 0 && (
                      <div className="px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold truncate bg-emerald-50/70 text-emerald-900 border border-emerald-200/70">
                        {bucket.tasks.length} task{bucket.tasks.length === 1 ? '' : 's'}
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Day Breakdown Drawer */}
        <div className="xl:col-span-4 bg-white border border-[#A78D78]/25 rounded-2xl p-5 space-y-5 shadow-xs sticky top-6">
          <div className="flex items-center justify-between border-b border-[#A78D78]/20 pb-3">
            <div>
              <div className="text-[10px] font-mono uppercase tracking-wider text-[#355E58]">
                Selected Date Dossier
              </div>
              <h2 className="text-base font-extrabold text-[#053229]">
                {formatShortDate(selectedDate)}
                {selectedDate === todayStr && (
                  <span className="ml-2 text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
                    Today
                  </span>
                )}
              </h2>
            </div>
          </div>

          {/* 1. Reviews & Meetings */}
          <div className="space-y-2">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#053229] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-sky-600" />
              Project Reviews &amp; Meetings ({selectedDayBucket.reviews.length + selectedDayBucket.meetings.length})
            </h3>
            {selectedDayBucket.reviews.length === 0 && selectedDayBucket.meetings.length === 0 ? (
              <p className="text-xs text-zinc-400 italic">No reviews or meetings scheduled for this day.</p>
            ) : (
              <div className="space-y-2">
                {selectedDayBucket.reviews.map((rev) => (
                  <div
                    key={rev.id}
                    className={`p-3 rounded-xl border text-xs space-y-1.5 ${
                      rev.isCompleted
                        ? 'bg-emerald-50/60 border-emerald-200'
                        : 'bg-sky-50/70 border-sky-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-[#053229]">{rev.projectName}</span>
                      <span
                        className={`text-[9px] font-mono uppercase px-1.5 py-0.5 rounded font-bold ${
                          rev.isCompleted ? 'bg-emerald-100 text-emerald-800' : 'bg-sky-100 text-sky-900'
                        }`}
                      >
                        {rev.isCompleted ? 'Completed' : 'Review Due'}
                      </span>
                    </div>
                    <p className={rev.isCompleted ? 'line-through text-zinc-500' : 'text-[#053229]'}>
                      {rev.title}
                    </p>
                    {rev.taggedUsers.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {rev.taggedUsers.map((t) => (
                          <span
                            key={t.id}
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-white border border-sky-200 text-[10px] font-semibold text-[#053229]"
                          >
                            <AtSign className="w-2.5 h-2.5" />
                            {t.full_name}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}

                {selectedDayBucket.meetings.map((mtg) => (
                  <div
                    key={mtg.id}
                    className="p-3 rounded-xl bg-purple-50 border border-purple-200 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-purple-950">{mtg.title}</span>
                      {mtg.time && (
                        <span className="text-[10px] font-mono text-purple-800 flex items-center gap-1">
                          <Clock className="w-3 h-3" /> {mtg.time}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-purple-800">{mtg.projectName}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 2. Who is Absent / On Leave */}
          <div className="space-y-2 pt-2 border-t border-[#A78D78]/20">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#053229] flex items-center gap-1.5">
              <Users2 className="w-3.5 h-3.5 text-rose-600" />
              Absences &amp; Leave Coverage ({selectedDayBucket.absences.length})
            </h3>
            {selectedDayBucket.absences.length === 0 ? (
              <div className="p-2.5 rounded-xl bg-emerald-50/50 border border-emerald-200/70 text-xs text-emerald-900 flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Full studio roster available — no absences recorded.</span>
              </div>
            ) : (
              <div className="space-y-1.5">
                {selectedDayBucket.absences.map((abs) => (
                  <div
                    key={abs.id}
                    className="p-2.5 rounded-xl bg-[#FAF8F5] border border-[#A78D78]/20 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="font-bold text-[#053229]">{abs.userName}</div>
                      <div className="text-[10px] font-mono uppercase text-[#355E58]">
                        {abs.department.replace('_', ' ')}
                      </div>
                    </div>
                    <span
                      className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border ${
                        abs.kind === 'approved_leave'
                          ? 'bg-rose-50 text-rose-800 border-rose-200'
                          : abs.kind === 'pending_leave'
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-zinc-200 text-zinc-800 border-zinc-300'
                      }`}
                    >
                      {abs.label}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 3. Scheduled Daily Tasks */}
          <div className="space-y-2 pt-2 border-t border-[#A78D78]/20">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#053229] flex items-center gap-1.5">
              <ListTodo className="w-3.5 h-3.5 text-emerald-600" />
              Daily Studio Tasks ({selectedDayBucket.tasks.length})
            </h3>
            {selectedDayBucket.tasks.length === 0 ? (
              <p className="text-xs text-zinc-400 italic">No daily tasks logged on {formatShortDate(selectedDate)}.</p>
            ) : (
              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                {selectedDayBucket.tasks.map((t) => (
                  <div
                    key={t.id}
                    className={`p-2.5 rounded-xl border text-xs flex items-start justify-between gap-2 ${
                      t.isCompleted
                        ? 'bg-emerald-50/40 border-emerald-200/70 text-zinc-500'
                        : 'bg-[#FAF8F5] border-[#A78D78]/20 text-[#053229]'
                    }`}
                  >
                    <div>
                      <p className={`font-medium ${t.isCompleted ? 'line-through' : ''}`}>{t.title}</p>
                      <span className="text-[10px] font-mono text-[#355E58]">{t.userName}</span>
                    </div>
                    <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-white border border-[#A78D78]/25 shrink-0">
                      {t.priority}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
