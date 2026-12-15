'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabaseClient';
import { studioToast } from '@/lib/toast';
import { formatISTTime } from '@/lib/shiftGovernance';
import { FEATURE_FLAGS } from '@/lib/featureFlags';
import type { DailyTask } from '@/app/api/tasks/daily/route';
import type { ProjectExtendedDetails } from '@/app/api/project-details/route';
import {
  ProjectMeetingItem,
  ProjectPlannedTaskItem,
  formatMeetingTimeRange,
  formatShortDate,
  normalizeMeetingTimeHHMM,
  sortMeetingsChronologically,
  MEETING_MODE_OPTIONS,
  MeetingMode,
  getMeetingModeMeta,
} from '@/lib/projectMilestones';
import TimePicker12h from '@/components/TimePicker12h';
import { buildGoogleCalendarUrl } from '@/components/calendar/CalendarWorkspacePrimitives';
import {
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  Edit2,
  ExternalLink,
  Link2,
  ListTodo,
  Loader2,
  MessageSquare,
  Play,
  Plus,
  Send,
  Sparkles,
  Target,
  Trash2,
  Users,
} from 'lucide-react';

interface StaffOption {
  id: string;
  full_name: string;
  email: string;
  department?: string | null;
}

interface ProjectMeetingsAndPlanPanelProps {
  mode: 'meetings' | 'plan';
  projectId: string;
  projectName: string;
  companyName?: string;
  currentUserId?: string | null;
  currentUserName: string;
  currentUserEmail?: string | null;
  onProjectUpdated?: () => void;
}

export default function ProjectMeetingsAndPlanPanel({
  mode,
  projectId,
  projectName,
  companyName,
  currentUserId,
  currentUserName,
  currentUserEmail,
  onProjectUpdated,
}: ProjectMeetingsAndPlanPanelProps) {
  const supabase = useMemo(() => createClient(), []);
  const [loading, setLoading] = useState(true);
  const [staff, setStaff] = useState<StaffOption[]>([]);
  const [details, setDetails] = useState<ProjectExtendedDetails>({ id: projectId });
  const [projectNotes, setProjectNotes] = useState<
    Array<{ id: string; content: string; author_name: string; category?: string; created_at: string }>
  >([]);
  const [linkedTasks, setLinkedTasks] = useState<DailyTask[]>([]);

  // Project overall dates & deadline state
  const [projStartDate, setProjStartDate] = useState('');
  const [projDeadline, setProjDeadline] = useState('');
  const [savingDates, setSavingDates] = useState(false);

  // Schedule Meeting Composer State
  const [mtgTitle, setMtgTitle] = useState('');
  const [mtgDate, setMtgDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [mtgStart, setMtgStart] = useState('11:00');
  const [mtgEnd, setMtgEnd] = useState('12:00');
  const [mtgReminder, setMtgReminder] = useState('30');
  const [mtgLink, setMtgLink] = useState('');
  const [mtgMode, setMtgMode] = useState<MeetingMode>('in_office');
  const [mtgLocation, setMtgLocation] = useState('');
  const [mtgNotes, setMtgNotes] = useState('');
  const [mtgAttendeeIds, setMtgAttendeeIds] = useState<string[]>([]);
  const [savingMeeting, setSavingMeeting] = useState(false);

  // Edit Meeting State
  const [editingMeetingId, setEditingMeetingId] = useState<string | null>(null);
  const [editMtgTitle, setEditMtgTitle] = useState('');
  const [editMtgDate, setEditMtgDate] = useState('');
  const [editMtgStart, setEditMtgStart] = useState('');
  const [editMtgEnd, setEditMtgEnd] = useState('');
  const [editMtgReminder, setEditMtgReminder] = useState('30');
  const [editMtgMode, setEditMtgMode] = useState<MeetingMode>('in_office');
  const [editMtgLocation, setEditMtgLocation] = useState('');
  const [editMtgLink, setEditMtgLink] = useState('');
  const [editMtgNotes, setEditMtgNotes] = useState('');

  // Quick Update / Note Composer
  const [noteDraft, setNoteDraft] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  // Planned Task Composer
  const [planPhase, setPlanPhase] = useState('Design & GFC');
  const [planTitle, setPlanTitle] = useState('');
  const [planOwnerId, setPlanOwnerId] = useState('');
  const [planStart, setPlanStart] = useState(() => new Date().toISOString().slice(0, 10));
  const [planDeadline, setPlanDeadline] = useState('');
  const [planStartTime, setPlanStartTime] = useState('');
  const [planEndTime, setPlanEndTime] = useState('');
  const [savingPlan, setSavingPlan] = useState(false);

  // Linked Task Composer & Edit
  const [taskTitle, setTaskTitle] = useState('');
  const [taskAssigneeId, setTaskAssigneeId] = useState('');
  const [taskDate, setTaskDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [taskDue, setTaskDue] = useState('');
  const [taskStartTime, setTaskStartTime] = useState('');
  const [taskEndTime, setTaskEndTime] = useState('');
  const [taskPriority, setTaskPriority] = useState<'Normal' | 'High' | 'Urgent'>('High');
  const [taskReminder, setTaskReminder] = useState('15');
  const [savingTask, setSavingTask] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editTaskDraft, setEditTaskDraft] = useState<{
    title: string;
    due_date: string;
    start_time: string;
    end_time: string;
    priority: string;
  }>({ title: '', due_date: '', start_time: '', end_time: '', priority: 'Normal' });

  const loadAll = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    try {
      const [detRes, tasksRes, staffRes, notesRes] = await Promise.all([
        fetch(`/api/project-details?projectId=${encodeURIComponent(projectId)}`, { cache: 'no-store' })
          .then((r) => r.json())
          .catch(() => null),
        fetch(
          `/api/tasks/daily?projectId=${encodeURIComponent(projectId)}&userId=ALL&range=all`,
          { cache: 'no-store' }
        )
          .then((r) => r.json())
          .catch(() => null),
        supabase.from('user_profiles').select('id, full_name, email, department').order('full_name'),
        supabase
          .from('project_notes')
          .select('id, content, author_name, category, created_at')
          .eq('project_id', projectId)
          .order('created_at', { ascending: false })
          .limit(40),
      ]);

      if (detRes?.success && detRes.details) {
        const d = detRes.details as ProjectExtendedDetails;
        setDetails(d);
        setProjStartDate(d.project_start_date || '');
        setProjDeadline(d.project_deadline || '');
      }
      if (tasksRes?.success && Array.isArray(tasksRes.tasks)) {
        setLinkedTasks(tasksRes.tasks as DailyTask[]);
      }
      if (staffRes.data) {
        setStaff(staffRes.data as StaffOption[]);
        if (!taskAssigneeId && currentUserId) {
          setTaskAssigneeId(currentUserId);
        }
      }
      if (notesRes.data) {
        setProjectNotes(notesRes.data as typeof projectNotes);
      }
    } finally {
      setLoading(false);
    }
  }, [projectId, supabase, currentUserId, taskAssigneeId]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadAll();
    }, 0);
    const onSync = () => void loadAll();
    window.addEventListener('archemist_tasks_updated', onSync);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('archemist_tasks_updated', onSync);
    };
  }, [loadAll]);

  const staffNameById = useMemo(() => {
    const map = new Map<string, string>();
    staff.forEach((s) => map.set(s.id, s.full_name));
    return map;
  }, [staff]);

  const scheduledMeetings = useMemo(
    () => sortMeetingsChronologically(details.scheduled_meetings || []),
    [details.scheduled_meetings]
  );

  const plannedTasks = useMemo(
    () => (Array.isArray(details.planned_tasks) ? details.planned_tasks : []),
    [details.planned_tasks]
  );

  const handleSaveProjectDeadline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (projStartDate && projDeadline && projDeadline < projStartDate) {
      studioToast.error('Invalid Dates', 'Project deadline cannot be earlier than start date.');
      return;
    }
    setSavingDates(true);
    try {
      const [detRes] = await Promise.all([
        fetch('/api/project-details', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId,
            updatedBy: currentUserName,
            details: {
              project_name: projectName,
              company_name: companyName || undefined,
              project_start_date: projStartDate || null,
              project_deadline: projDeadline || null,
            },
          }),
        }),
        fetch('/api/pipeline/update', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: projectId,
            actorId: currentUserId || '',
            updates: {
              start_date: projStartDate || null,
              deadline: projDeadline || null,
            },
          }),
        }).catch(() => null),
      ]);
      const json = await detRes.json();
      if (!detRes.ok || !json?.success) throw new Error(json?.error || 'Could not save deadline');
      setDetails(json.details);
      studioToast.success('Project Timeline Saved', projDeadline ? `Deadline set to ${formatShortDate(projDeadline)}` : 'Timeline updated');
      onProjectUpdated?.();
    } catch (err: unknown) {
      studioToast.error('Save Failed', err instanceof Error ? err.message : 'Unable to save timeline');
    } finally {
      setSavingDates(false);
    }
  };

  const handleScheduleMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mtgTitle.trim()) {
      studioToast.error('Topic Required', 'Enter a meeting title.');
      return;
    }
    const cleanStart = normalizeMeetingTimeHHMM(mtgStart);
    const cleanEnd = normalizeMeetingTimeHHMM(mtgEnd);
    if (cleanStart && cleanEnd && cleanEnd < cleanStart) {
      studioToast.error('Invalid Time Range', 'End time (B) cannot be earlier than start time (A).');
      return;
    }

    setSavingMeeting(true);
    try {
      const invited = staff.filter((s) => mtgAttendeeIds.includes(s.id));
      const newMeeting: ProjectMeetingItem = {
        id: `mtg-${Date.now()}`,
        title: mtgTitle.trim(),
        meeting_date: mtgDate,
        meeting_time: cleanStart || null,
        end_time: cleanEnd || null,
        start_at: cleanStart ? `${mtgDate}T${cleanStart}:00+05:30` : null,
        end_at: cleanEnd ? `${mtgDate}T${cleanEnd}:00+05:30` : null,
        attendees: invited.map((i) => i.full_name).join(', ') || null,
        attendee_ids: invited.map((i) => i.id),
        attendee_emails: invited.map((i) => i.email).filter(Boolean),
        notes: mtgNotes.trim() || null,
        meeting_mode: mtgMode,
        meeting_location: mtgLocation.trim() || null,
        meeting_link: mtgLink.trim() || null,
        reminder_minutes: mtgReminder ? Number(mtgReminder) : null,
        reminder_method: 'both',
        created_by_id: currentUserId || null,
        created_by_name: currentUserName,
        created_at: new Date().toISOString(),
      };

      const nextList = sortMeetingsChronologically([newMeeting, ...scheduledMeetings]);
      const res = await fetch('/api/project-details', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          updatedBy: currentUserName,
          details: {
            project_name: projectName,
            company_name: companyName || undefined,
            scheduled_meetings: nextList,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) throw new Error(json?.error || 'Failed to schedule meeting');

      setDetails(json.details);
      if (invited.length > 0) {
        await fetch('/api/notifications/mention', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: mtgNotes.trim() || mtgTitle.trim(),
            taskTitle: `Meeting: ${mtgTitle.trim()} (${formatMeetingTimeRange(cleanStart, cleanEnd)}) — ${projectName}`,
            dueDate: mtgDate,
            priority: 'High',
            senderId: currentUserId || null,
            senderName: currentUserName,
            senderEmail: currentUserEmail || undefined,
            linkUrl: FEATURE_FLAGS.ENABLE_SCRUM_MASTER_VIEW ? `/projects/${projectId}` : '/calendar',
            projectId,
            explicitRecipientIds: invited.map((i) => i.id),
            skipCeoAlert: true,
          }),
        }).catch(() => {});
      }

      setMtgTitle('');
      setMtgNotes('');
      setMtgLink('');
      setMtgLocation('');
      setMtgAttendeeIds([]);
      window.dispatchEvent(new Event('archemist_tasks_updated'));
      studioToast.success('Meeting Scheduled', `${newMeeting.title} on ${formatShortDate(mtgDate)}`);
    } catch (err: unknown) {
      studioToast.error('Schedule Failed', err instanceof Error ? err.message : 'Unable to save meeting');
    } finally {
      setSavingMeeting(false);
    }
  };

  const handleSaveEditedMeeting = async (meetingId: string) => {
    const cleanStart = normalizeMeetingTimeHHMM(editMtgStart);
    const cleanEnd = normalizeMeetingTimeHHMM(editMtgEnd);
    if (cleanStart && cleanEnd && cleanEnd < cleanStart) {
      studioToast.error('Invalid Time Range', 'End time (B) cannot be earlier than start time (A).');
      return;
    }
    const nextList = sortMeetingsChronologically(
      scheduledMeetings.map((m) =>
        m.id === meetingId
          ? {
              ...m,
              title: editMtgTitle.trim() || m.title,
              meeting_date: editMtgDate || m.meeting_date,
              meeting_time: cleanStart || null,
              end_time: cleanEnd || null,
              start_at: cleanStart ? `${editMtgDate}T${cleanStart}:00+05:30` : null,
              end_at: cleanEnd ? `${editMtgDate}T${cleanEnd}:00+05:30` : null,
              reminder_minutes: editMtgReminder ? Number(editMtgReminder) : null,
              meeting_mode: editMtgMode,
              meeting_location: editMtgLocation.trim() || null,
              meeting_link: editMtgLink.trim() || null,
              notes: editMtgNotes.trim() || null,
            }
          : m
      )
    );
    const res = await fetch('/api/project-details', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectId,
        updatedBy: currentUserName,
        details: { scheduled_meetings: nextList },
      }),
    });
    const json = await res.json();
    if (res.ok && json?.success) {
      setDetails(json.details);
      setEditingMeetingId(null);
      window.dispatchEvent(new Event('archemist_tasks_updated'));
      studioToast.success('Meeting Updated', 'Schedule & notes saved.');
    }
  };

  const handleDeleteMeeting = async (meetingId: string) => {
    const nextList = scheduledMeetings.filter((m) => m.id !== meetingId);
    const res = await fetch('/api/project-details', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectId,
        updatedBy: currentUserName,
        details: { scheduled_meetings: nextList },
      }),
    });
    const json = await res.json();
    if (res.ok && json?.success) {
      setDetails(json.details);
      window.dispatchEvent(new Event('archemist_tasks_updated'));
      studioToast.info('Meeting Removed');
    }
  };

  const handlePostNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteDraft.trim()) return;
    setSavingNote(true);
    try {
      const content = noteDraft.trim();
      const { data } = await supabase
        .from('project_notes')
        .insert({
          project_id: projectId,
          content,
          author_name: currentUserName,
          category: 'meeting_notes',
        })
        .select('id, content, author_name, category, created_at');
      if (data?.[0]) {
        setProjectNotes((prev) => (prev.some((n) => n.id === data[0].id) ? prev : [data[0], ...prev]));
      }
      setNoteDraft('');
      studioToast.success('Update Logged', 'Recorded in project notes & updates feed.');
    } finally {
      setSavingNote(false);
    }
  };

  const handleAddPlannedTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planTitle.trim()) return;
    if (planStart && planDeadline && planDeadline < planStart) {
      studioToast.error('Invalid Dates', 'Planned deadline cannot precede start date.');
      return;
    }
    setSavingPlan(true);
    try {
      const owner = staff.find((s) => s.id === planOwnerId) || null;
      const newPlan: ProjectPlannedTaskItem = {
        id: `plan-${Date.now()}`,
        title: planTitle.trim(),
        phase: planPhase.trim() || 'Execution',
        owner_id: owner?.id || null,
        owner_name: owner?.full_name || 'Studio Team',
        start_date: planStart || null,
        deadline_date: planDeadline || projDeadline || null,
        start_time: planStartTime || null,
        end_time: planEndTime || null,
        status: 'planned',
        priority: 'Normal',
        created_at: new Date().toISOString(),
      };
      const nextPlans = [...plannedTasks, newPlan];
      const res = await fetch('/api/project-details', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          updatedBy: currentUserName,
          details: {
            project_name: projectName,
            planned_tasks: nextPlans,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) throw new Error(json?.error || 'Failed to add planned task');
      setDetails(json.details);
      setPlanTitle('');
      setPlanDeadline('');
      setPlanStartTime('');
      setPlanEndTime('');
      studioToast.success('Planned Task Added', newPlan.title);
    } catch (err: unknown) {
      studioToast.error('Plan Update Failed', err instanceof Error ? err.message : 'Could not save planned task');
    } finally {
      setSavingPlan(false);
    }
  };

  const handleUpdatePlannedTaskStatus = async (
    planId: string,
    nextStatus: ProjectPlannedTaskItem['status']
  ) => {
    const nextPlans = plannedTasks.map((pt) =>
      pt.id === planId ? { ...pt, status: nextStatus, updated_at: new Date().toISOString() } : pt
    );
    setDetails((prev) => ({ ...prev, planned_tasks: nextPlans }));
    await fetch('/api/project-details', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectId,
        updatedBy: currentUserName,
        details: { planned_tasks: nextPlans },
      }),
    }).catch(() => {});
  };

  const handlePushPlannedToDailyTask = async (pt: ProjectPlannedTaskItem) => {
    const targetUid = pt.owner_id || currentUserId;
    if (!targetUid) {
      studioToast.error('Assignee Required', 'Assign an owner or log in to create a daily task.');
      return;
    }
    try {
      const res = await fetch('/api/tasks/daily', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: targetUid,
          title: pt.title,
          task_date: pt.start_date || new Date().toISOString().slice(0, 10),
          start_date: pt.start_date || new Date().toISOString().slice(0, 10),
          due_date: pt.deadline_date || projDeadline || null,
          start_time: pt.start_time || null,
          end_time: pt.end_time || null,
          project_id: projectId,
          project_name: projectName,
          priority: pt.priority || 'High',
          senderId: currentUserId,
          senderName: currentUserName,
          linkUrl: FEATURE_FLAGS.ENABLE_SCRUM_MASTER_VIEW ? `/projects/${projectId}` : '/tasks',
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) throw new Error(json?.error || 'Could not assign task');
      const nextPlans = plannedTasks.map((item) =>
        item.id === pt.id ? { ...item, linked_daily_task_id: json.task?.id || 'synced' } : item
      );
      await fetch('/api/project-details', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          updatedBy: currentUserName,
          details: { planned_tasks: nextPlans },
        }),
      });
      await loadAll();
      window.dispatchEvent(new Event('archemist_tasks_updated'));
      studioToast.success('Synced to Team Tasks & Calendar', pt.title);
    } catch (err: unknown) {
      studioToast.error('Sync Failed', err instanceof Error ? err.message : 'Unable to push task');
    }
  };

  const handleDeletePlannedTask = async (planId: string) => {
    const nextPlans = plannedTasks.filter((p) => p.id !== planId);
    setDetails((prev) => ({ ...prev, planned_tasks: nextPlans }));
    await fetch('/api/project-details', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectId,
        updatedBy: currentUserName,
        details: { planned_tasks: nextPlans },
      }),
    }).catch(() => {});
  };

  const handleAddLinkedTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetUid = taskAssigneeId || currentUserId;
    if (!taskTitle.trim() || !targetUid) return;
    if (taskStartTime && taskEndTime && taskEndTime < taskStartTime) {
      studioToast.error('Invalid Time Range', 'End time (B) cannot precede start time (A).');
      return;
    }
    setSavingTask(true);
    try {
      const res = await fetch('/api/tasks/daily', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: targetUid,
          title: taskTitle.trim(),
          task_date: taskDate,
          start_date: taskDate,
          due_date: taskDue || projDeadline || null,
          start_time: taskStartTime || null,
          end_time: taskEndTime || null,
          reminder_minutes: taskReminder ? Number(taskReminder) : null,
          project_id: projectId,
          project_name: projectName,
          priority: taskPriority,
          senderId: currentUserId,
          senderName: currentUserName,
          linkUrl: FEATURE_FLAGS.ENABLE_SCRUM_MASTER_VIEW ? `/projects/${projectId}` : '/tasks',
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) throw new Error(json?.error || 'Failed to add task');
      setTaskTitle('');
      setTaskStartTime('');
      setTaskEndTime('');
      await loadAll();
      window.dispatchEvent(new Event('archemist_tasks_updated'));
      studioToast.success('Project Task Added', json.task?.title || 'Linked to project');
    } catch (err: unknown) {
      studioToast.error('Failed to Add Task', err instanceof Error ? err.message : 'Unable to add task');
    } finally {
      setSavingTask(false);
    }
  };

  const handlePatchLinkedTask = async (
    taskId: string,
    patch: Record<string, unknown>
  ) => {
    const res = await fetch('/api/tasks/daily', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskId, ...patch }),
    });
    const json = await res.json();
    if (res.ok && json?.success && json.task) {
      setLinkedTasks((prev) => prev.map((t) => (t.id === taskId ? (json.task as DailyTask) : t)));
      window.dispatchEvent(new Event('archemist_tasks_updated'));
    }
  };

  const handleDeleteLinkedTask = async (taskId: string) => {
    const res = await fetch(`/api/tasks/daily?taskId=${encodeURIComponent(taskId)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setLinkedTasks((prev) => prev.filter((t) => t.id !== taskId));
      window.dispatchEvent(new Event('archemist_tasks_updated'));
      studioToast.info('Task Deleted');
    }
  };

  if (loading) {
    return (
      <div className="bg-white dark:bg-[#0c1815] border border-slate-200 dark:border-slate-800 rounded-3xl p-10 flex items-center justify-center gap-2 text-xs font-mono text-slate-500">
        <Loader2 className="w-4 h-4 animate-spin text-[#72B0AB]" />
        <span>Loading project workspace...</span>
      </div>
    );
  }

  if (mode === 'meetings') {
    return (
      <div className="@container">
      <div className="grid grid-cols-1 @3xl:grid-cols-12 gap-5">
        {/* Left: Scheduled Meetings + Inline Scheduler */}
        <div className="@3xl:col-span-7 bg-white dark:bg-[#0c1815] border border-slate-200 dark:border-slate-800 rounded-3xl p-4 @sm:p-6 shadow-xs space-y-5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-[#053229] dark:text-[#E1D4C2] flex items-center gap-2">
                <Calendar className="w-5 h-5 text-sky-600" />
                Scheduled Meetings ({scheduledMeetings.length})
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Synced with My Calendar, Studio Calendar &amp; .ics reminders
              </p>
            </div>
          </div>

          {/* Schedule New Meeting Form */}
          <form
            onSubmit={handleScheduleMeeting}
            className="p-4 rounded-2xl bg-sky-50/50 dark:bg-sky-950/20 border border-sky-200/80 dark:border-sky-800/40 space-y-3 text-xs"
          >
            <div className="font-bold text-sky-950 dark:text-sky-200 flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-sky-600" />
              Schedule Project Meeting
            </div>
            <div className="grid grid-cols-1 @sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                required
                value={mtgTitle}
                onChange={(e) => setMtgTitle(e.target.value)}
                placeholder="Meeting topic (e.g., GFC Coordination Review)"
                className="@sm:col-span-2 w-full min-w-0 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold focus:outline-none"
              />
              <input
                type="date"
                value={mtgDate}
                onChange={(e) => setMtgDate(e.target.value)}
                className="w-full min-w-0 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
              />
              <div className="grid grid-cols-2 gap-2 min-w-0">
                <TimePicker12h
                  value={mtgStart}
                  onChange={setMtgStart}
                  compact
                  ariaLabel="Start Time A"
                />
                <TimePicker12h
                  value={mtgEnd}
                  onChange={setMtgEnd}
                  compact
                  allowClear
                  ariaLabel="End Time B"
                />
              </div>
              <select
                value={mtgReminder}
                onChange={(e) => setMtgReminder(e.target.value)}
                className="w-full min-w-0 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
              >
                <option value="">No Reminder</option>
                <option value="10">Alert 10 min before</option>
                <option value="15">Alert 15 min before</option>
                <option value="30">Alert 30 min before</option>
                <option value="60">Alert 1 hour before</option>
              </select>
              <select
                value={mtgMode}
                onChange={(e) => setMtgMode(e.target.value as MeetingMode)}
                aria-label="Meeting Location Type"
                className="w-full min-w-0 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
              >
                {MEETING_MODE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={mtgLocation}
                onChange={(e) => setMtgLocation(e.target.value)}
                placeholder="Venue / Site address / Office room..."
                className="w-full min-w-0 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
              <input
                type="url"
                value={mtgLink}
                onChange={(e) => setMtgLink(e.target.value)}
                placeholder="Meeting URL (Teams / Meet / Zoom)..."
                className="w-full min-w-0 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 @md:col-span-2"
              />
            </div>

            <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto p-2 rounded-xl bg-white/80 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800">
              {staff.map((s) => {
                const picked = mtgAttendeeIds.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() =>
                      setMtgAttendeeIds((prev) =>
                        prev.includes(s.id) ? prev.filter((id) => id !== s.id) : [...prev, s.id]
                      )
                    }
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold border cursor-pointer ${
                      picked
                        ? 'bg-[#053229] text-white border-[#053229]'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {picked ? '✓ ' : ''}
                    {s.full_name}
                  </button>
                );
              })}
            </div>

            <textarea
              rows={2}
              value={mtgNotes}
              onChange={(e) => setMtgNotes(e.target.value)}
              placeholder="Agenda, decisions & meeting notes..."
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 resize-none focus:outline-none"
            />

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingMeeting || !mtgTitle.trim()}
                className="px-4 py-2 rounded-xl bg-[#053229] hover:bg-[#074337] text-[#E1D4C2] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{savingMeeting ? 'Scheduling...' : 'Schedule Meeting'}</span>
              </button>
            </div>
          </form>

          {/* Meetings List */}
          {scheduledMeetings.length === 0 ? (
            <div className="p-8 text-center rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-400">
              No meetings scheduled for this project yet.
            </div>
          ) : (
            <div className="space-y-3">
              {scheduledMeetings.map((mtg) => {
                const isEditing = editingMeetingId === mtg.id;
                const timeRange = formatMeetingTimeRange(
                  mtg.meeting_time || mtg.start_at,
                  mtg.end_time || mtg.end_at
                );
                return (
                  <div
                    key={mtg.id}
                    className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-2 text-xs"
                  >
                    {isEditing ? (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={editMtgTitle}
                          onChange={(e) => setEditMtgTitle(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
                        />
                        <div className="grid grid-cols-1 @sm:grid-cols-2 @xl:grid-cols-4 gap-2">
                          <input
                            type="date"
                            value={editMtgDate}
                            onChange={(e) => setEditMtgDate(e.target.value)}
                            className="w-full min-w-0 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                          />
                          <TimePicker12h
                            value={editMtgStart}
                            onChange={setEditMtgStart}
                            compact
                            ariaLabel="Edit start time"
                          />
                          <TimePicker12h
                            value={editMtgEnd}
                            onChange={setEditMtgEnd}
                            compact
                            allowClear
                            ariaLabel="Edit end time"
                          />
                          <select
                            value={editMtgReminder}
                            onChange={(e) => setEditMtgReminder(e.target.value)}
                            className="w-full min-w-0 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                          >
                            <option value="">No Alert</option>
                            <option value="10">10m before</option>
                            <option value="15">15m before</option>
                            <option value="30">30m before</option>
                            <option value="60">1h before</option>
                          </select>
                        </div>
                        <div className="grid grid-cols-1 @sm:grid-cols-2 gap-2">
                          <select
                            value={editMtgMode}
                            onChange={(e) => setEditMtgMode(e.target.value as MeetingMode)}
                            className="w-full min-w-0 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
                          >
                            {MEETING_MODE_OPTIONS.map((opt) => (
                              <option key={opt.id} value={opt.id}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={editMtgLocation}
                            onChange={(e) => setEditMtgLocation(e.target.value)}
                            placeholder="Venue / Site address..."
                            className="w-full min-w-0 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                          />
                        </div>
                        <input
                          type="url"
                          value={editMtgLink}
                          onChange={(e) => setEditMtgLink(e.target.value)}
                          placeholder="Join link..."
                          className="w-full px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                        <textarea
                          rows={2}
                          value={editMtgNotes}
                          onChange={(e) => setEditMtgNotes(e.target.value)}
                          placeholder="Meeting notes & updates..."
                          className="w-full px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingMeetingId(null)}
                            className="px-2.5 py-1 rounded-lg text-slate-500 cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleSaveEditedMeeting(mtg.id)}
                            className="px-3 py-1 rounded-lg bg-[#053229] text-white font-bold cursor-pointer flex items-center gap-1"
                          >
                            <Check className="w-3 h-3" /> Save
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="flex flex-col @sm:flex-row @sm:items-start justify-between gap-2">
                          <div className="space-y-1.5 min-w-0">
                            <h4 className="font-bold text-sm text-slate-900 dark:text-white break-words">
                              {mtg.title}
                            </h4>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="px-2 py-0.5 rounded-md bg-[#053229]/10 text-[#053229] dark:text-[#BCDDDC] font-mono text-[10px] font-bold whitespace-nowrap">
                                {formatShortDate(mtg.meeting_date)}
                              </span>
                              <span className="px-2 py-0.5 rounded-md bg-sky-100 dark:bg-sky-900/50 text-sky-900 dark:text-sky-200 font-mono text-[10px] font-bold inline-flex items-center gap-1 whitespace-nowrap">
                                <Clock className="w-3 h-3 shrink-0" />
                                {timeRange}
                              </span>
                              {(() => {
                                const modeMeta = getMeetingModeMeta(mtg.meeting_mode);
                                return (
                                  <span className={`px-2 py-0.5 rounded-md border font-mono text-[10px] font-bold whitespace-nowrap ${modeMeta.badgeClass}`}>
                                    {modeMeta.label}{mtg.meeting_location ? ` • ${mtg.meeting_location}` : ''}
                                  </span>
                                );
                              })()}
                              {mtg.reminder_minutes !== null && mtg.reminder_minutes !== undefined && (
                                <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 font-mono text-[10px] font-bold inline-flex items-center gap-1 whitespace-nowrap">
                                  <Bell className="w-3 h-3 shrink-0" />
                                  {mtg.reminder_minutes}m alert
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <a
                              href={buildGoogleCalendarUrl({
                                title: `Meeting: ${mtg.title} (${projectName})`,
                                date: mtg.meeting_date,
                                startTime: mtg.meeting_time || mtg.start_at,
                                endTime: mtg.end_time || mtg.end_at,
                                location:
                                  [getMeetingModeMeta(mtg.meeting_mode).label, mtg.meeting_location]
                                    .filter(Boolean)
                                    .join(' - ') || undefined,
                                description: mtg.notes || `Project: ${projectName}`,
                                attendees: mtg.attendee_emails,
                              })}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-mono font-bold text-sky-700 dark:text-sky-300 inline-flex items-center gap-1"
                            >
                              GCal <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingMeetingId(mtg.id);
                                setEditMtgTitle(mtg.title);
                                setEditMtgDate(mtg.meeting_date);
                                setEditMtgStart(normalizeMeetingTimeHHMM(mtg.meeting_time || mtg.start_at));
                                setEditMtgEnd(normalizeMeetingTimeHHMM(mtg.end_time || mtg.end_at));
                                setEditMtgReminder(
                                  mtg.reminder_minutes !== null && mtg.reminder_minutes !== undefined
                                    ? String(mtg.reminder_minutes)
                                    : ''
                                );
                                setEditMtgMode(mtg.meeting_mode || 'in_office');
                                setEditMtgLocation(mtg.meeting_location || '');
                                setEditMtgLink(mtg.meeting_link || '');
                                setEditMtgNotes(mtg.notes || '');
                              }}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-[#053229] cursor-pointer"
                              title="Edit meeting"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteMeeting(mtg.id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer"
                              title="Delete meeting"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {(() => {
                          const attendeesText = Array.isArray(mtg.attendees)
                            ? mtg.attendees.filter(Boolean).join(', ')
                            : mtg.attendees || '';
                          if (!attendeesText) return null;
                          return (
                            <div className="text-[11px] text-slate-500 dark:text-slate-300 flex items-center gap-1.5">
                              <Users className="w-3.5 h-3.5 shrink-0 text-sky-600" />
                              <span>{attendeesText}</span>
                            </div>
                          );
                        })()}
                        {mtg.meeting_link && (
                          <a
                            href={mtg.meeting_link}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 dark:text-sky-300 hover:underline"
                          >
                            <Link2 className="w-3 h-3" />
                            <span>Join Meeting Link</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        )}
                        {mtg.notes && (
                          <p className="text-xs text-slate-700 dark:text-slate-200 whitespace-pre-wrap bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-slate-200/70 dark:border-slate-800">
                            {mtg.notes}
                          </p>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Meeting Notes & Project Updates Feed */}
        <div className="@3xl:col-span-5 bg-white dark:bg-[#0c1815] border border-slate-200 dark:border-slate-800 rounded-3xl p-4 @sm:p-6 shadow-xs space-y-4 min-w-0">
          <div>
            <h3 className="text-base font-bold text-[#053229] dark:text-[#E1D4C2] flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-emerald-600" />
              Meeting Notes &amp; Project Updates
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Chronological minutes, action updates &amp; stakeholder feedback
            </p>
          </div>

          <form onSubmit={handlePostNote} className="space-y-2 text-xs">
            <textarea
              rows={3}
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              placeholder="Write meeting notes, key decisions, or project update..."
              className="w-full px-3 py-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 focus:outline-none"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingNote || !noteDraft.trim()}
                className="px-4 py-1.5 rounded-xl bg-[#053229] text-[#E1D4C2] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{savingNote ? 'Posting...' : 'Post Note / Update'}</span>
              </button>
            </div>
          </form>

          <div className="space-y-2.5 max-h-[520px] overflow-y-auto pr-1">
            {projectNotes.length === 0 ? (
              <p className="text-xs text-slate-400 italic py-6 text-center">
                No notes or updates logged yet.
              </p>
            ) : (
              projectNotes.map((n) => (
                <div
                  key={n.id}
                  className="p-3 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-1 text-xs"
                >
                  <div className="flex items-center justify-between text-[10px] text-slate-400">
                    <span className="font-bold text-slate-700 dark:text-slate-200">{n.author_name}</span>
                    <span>{formatISTTime(n.created_at, false)}</span>
                  </div>
                  <p className="text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                    {n.content}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
      </div>
    );
  }

  // MODE === 'plan': Overall Project Deadline + Planned Tasks + Linked Daily Tasks (updatable)
  return (
    <div className="@container space-y-5">
      {/* 1. Overall Project Timeline & Target Deadline */}
      <form
        onSubmit={handleSaveProjectDeadline}
        className="bg-white dark:bg-[#0c1815] border border-slate-200 dark:border-slate-800 rounded-3xl p-4 @sm:p-6 shadow-xs flex flex-col @3xl:flex-row @3xl:items-end justify-between gap-4 text-xs"
      >
        <div className="space-y-1">
          <h3 className="text-base font-bold text-[#053229] dark:text-[#E1D4C2] flex items-center gap-2">
            <Target className="w-5 h-5 text-rose-500" />
            Overall Project Schedule &amp; Target Deadline
          </h3>
          <p className="text-xs text-slate-400">
            Sets the master start date &amp; commission deadline synced to Studio Calendar &amp; .ics feeds
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="text-[10px] font-mono uppercase text-slate-400 block mb-1">
              Project Start Date
            </label>
            <input
              type="date"
              value={projStartDate}
              onChange={(e) => setProjStartDate(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono"
            />
          </div>
          <div>
            <label className="text-[10px] font-mono uppercase text-rose-500 font-bold block mb-1">
              Target Deadline
            </label>
            <input
              type="date"
              min={projStartDate || undefined}
              value={projDeadline}
              onChange={(e) => setProjDeadline(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-rose-300 dark:border-rose-700 bg-rose-50/40 dark:bg-rose-950/20 font-mono font-bold"
            />
          </div>
          <button
            type="submit"
            disabled={savingDates}
            className="px-4 py-2 rounded-xl bg-[#053229] hover:bg-[#074337] text-[#E1D4C2] font-bold cursor-pointer disabled:opacity-50"
          >
            {savingDates ? 'Saving...' : 'Save Project Deadline'}
          </button>
        </div>
      </form>

      <div className="grid grid-cols-1 @3xl:grid-cols-12 gap-5">
        {/* 2. Overall Planned Tasks Roadmap */}
        <div className="@3xl:col-span-6 bg-white dark:bg-[#0c1815] border border-slate-200 dark:border-slate-800 rounded-3xl p-4 @sm:p-6 shadow-xs space-y-4 min-w-0">
          <div>
            <h3 className="text-base font-bold text-[#053229] dark:text-[#E1D4C2] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#72B0AB]" />
              Planned Project Roadmap ({plannedTasks.length})
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Plan phases, set start/deadline dates, and push directly to team tasks &amp; calendar
            </p>
          </div>

          <form onSubmit={handleAddPlannedTask} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
            <div className="grid grid-cols-1 @sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={planPhase}
                onChange={(e) => setPlanPhase(e.target.value)}
                placeholder="Phase (e.g., GFC Package)"
                className="w-full min-w-0 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
              />
              <select
                value={planOwnerId}
                onChange={(e) => setPlanOwnerId(e.target.value)}
                className="w-full min-w-0 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                <option value="">Assign Owner...</option>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name}
                  </option>
                ))}
              </select>
            </div>
            <input
              type="text"
              required
              value={planTitle}
              onChange={(e) => setPlanTitle(e.target.value)}
              placeholder="Planned task / milestone deliverable..."
              className="w-full min-w-0 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
            />
            <div className="grid grid-cols-2 @lg:grid-cols-4 gap-2">
              <input
                type="date"
                value={planStart}
                onChange={(e) => setPlanStart(e.target.value)}
                title="Start date"
                className="w-full min-w-0 px-2 py-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
              />
              <input
                type="date"
                min={planStart || undefined}
                value={planDeadline}
                onChange={(e) => setPlanDeadline(e.target.value)}
                title="Planned deadline"
                className="w-full min-w-0 px-2 py-1 rounded-xl border border-rose-200 dark:border-rose-700 bg-white dark:bg-slate-900 font-mono"
              />
              <TimePicker12h
                value={planStartTime}
                onChange={setPlanStartTime}
                compact
                allowClear
                ariaLabel="Planned task start time A"
              />
              <TimePicker12h
                value={planEndTime}
                onChange={setPlanEndTime}
                compact
                allowClear
                ariaLabel="Planned task end time B"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingPlan || !planTitle.trim()}
                className="px-3.5 py-1.5 rounded-xl bg-[#053229] text-[#E1D4C2] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{savingPlan ? 'Adding...' : 'Add to Project Plan'}</span>
              </button>
            </div>
          </form>

          <div className="space-y-2.5 max-h-[440px] overflow-y-auto pr-1">
            {plannedTasks.length === 0 ? (
              <p className="text-xs text-slate-400 italic text-center py-6">
                No planned tasks yet. Add phases &amp; deadlines above.
              </p>
            ) : (
              plannedTasks.map((pt) => (
                <div
                  key={pt.id}
                  className="p-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-2 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {pt.phase && (
                          <span className="px-2 py-0.5 rounded-md bg-[#053229]/10 text-[#053229] dark:text-[#BCDDDC] font-mono text-[10px] font-bold">
                            {pt.phase}
                          </span>
                        )}
                        <span className="font-bold text-slate-900 dark:text-white">{pt.title}</span>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap text-[10px] font-mono text-slate-500">
                        <span>Owner: {pt.owner_name || 'Studio'}</span>
                        {pt.start_date && <span>Start: {formatShortDate(pt.start_date)}</span>}
                        {pt.deadline_date && (
                          <span className="text-rose-600 font-bold">
                            Deadline: {formatShortDate(pt.deadline_date)}
                          </span>
                        )}
                        {(pt.start_time || pt.end_time) && (
                          <span className="text-sky-700 dark:text-sky-300">
                            {formatMeetingTimeRange(pt.start_time, pt.end_time)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <select
                        value={pt.status}
                        onChange={(e) =>
                          void handleUpdatePlannedTaskStatus(
                            pt.id,
                            e.target.value as ProjectPlannedTaskItem['status']
                          )
                        }
                        className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[10px] font-bold"
                      >
                        <option value="planned">Planned</option>
                        <option value="in_progress">In Progress</option>
                        <option value="completed">Completed</option>
                        <option value="blocked">Blocked</option>
                      </select>

                      {!pt.linked_daily_task_id && (
                        <button
                          type="button"
                          onClick={() => void handlePushPlannedToDailyTask(pt)}
                          className="px-2 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[10px] font-bold cursor-pointer"
                          title="Assign to team member's tasks & calendar"
                        >
                          Sync Task
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => void handleDeletePlannedTask(pt.id)}
                        className="p-1 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer"
                        title="Remove planned task"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* 3. Linked Project Daily Tasks (Updatable directly in Project View) */}
        <div className="@3xl:col-span-6 bg-white dark:bg-[#0c1815] border border-slate-200 dark:border-slate-800 rounded-3xl p-4 @sm:p-6 shadow-xs space-y-4 min-w-0">
          <div>
            <h3 className="text-base font-bold text-[#053229] dark:text-[#E1D4C2] flex items-center gap-2">
              <ListTodo className="w-5 h-5 text-emerald-600" />
              Project-Linked Team Tasks ({linkedTasks.length})
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Update task progress, Time A–B, priority, and deadlines directly from this project
            </p>
          </div>

          <form onSubmit={handleAddLinkedTask} className="p-3.5 rounded-2xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/80 dark:border-emerald-800/40 space-y-2.5 text-xs">
            <input
              type="text"
              required
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder="New project-linked task..."
              className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
            />
            <div className="grid grid-cols-1 @sm:grid-cols-3 gap-2">
              <select
                value={taskAssigneeId}
                onChange={(e) => setTaskAssigneeId(e.target.value)}
                className="w-full min-w-0 px-2 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                <option value="">Assignee (Me)</option>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name}
                  </option>
                ))}
              </select>
              <select
                value={taskPriority}
                onChange={(e) => setTaskPriority(e.target.value as 'Normal' | 'High' | 'Urgent')}
                className="w-full min-w-0 px-2 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
              >
                <option value="Normal">Normal</option>
                <option value="High">High</option>
                <option value="Urgent">Urgent</option>
              </select>
              <select
                value={taskReminder}
                onChange={(e) => setTaskReminder(e.target.value)}
                className="w-full min-w-0 px-2 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
              >
                <option value="">No Alert</option>
                <option value="15">Alert 15m</option>
                <option value="30">Alert 30m</option>
                <option value="60">Alert 1h</option>
              </select>
            </div>
            <div className="grid grid-cols-2 @lg:grid-cols-4 gap-2">
              <input
                type="date"
                value={taskDate}
                onChange={(e) => setTaskDate(e.target.value)}
                title="Task date"
                className="w-full min-w-0 px-2 py-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
              />
              <input
                type="date"
                min={taskDate}
                value={taskDue}
                onChange={(e) => setTaskDue(e.target.value)}
                title="Deadline"
                className="w-full min-w-0 px-2 py-1 rounded-xl border border-rose-200 dark:border-rose-700 bg-white dark:bg-slate-900 font-mono"
              />
              <TimePicker12h
                value={taskStartTime}
                onChange={setTaskStartTime}
                compact
                allowClear
                ariaLabel="Linked task start time A"
              />
              <TimePicker12h
                value={taskEndTime}
                onChange={setTaskEndTime}
                compact
                allowClear
                ariaLabel="Linked task end time B"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingTask || !taskTitle.trim()}
                className="px-3.5 py-1.5 rounded-xl bg-[#053229] text-[#E1D4C2] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{savingTask ? 'Assigning...' : 'Add Linked Task'}</span>
              </button>
            </div>
          </form>

          <div className="space-y-2 max-h-[440px] overflow-y-auto pr-1">
            {linkedTasks.length === 0 ? (
              <p className="text-xs text-slate-400 italic text-center py-6">
                No daily tasks linked to this project yet.
              </p>
            ) : (
              linkedTasks.map((t) => {
                const isEditing = editingTaskId === t.id;
                const isWip = !t.is_completed && t.status === 'wip';
                return (
                  <div
                    key={t.id}
                    className="p-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-2 text-xs"
                  >
                    {isEditing ? (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={editTaskDraft.title}
                          onChange={(e) =>
                            setEditTaskDraft((prev) => ({ ...prev, title: e.target.value }))
                          }
                          className="w-full px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
                        />
                        <div className="grid grid-cols-2 @lg:grid-cols-4 gap-2">
                          <select
                            value={editTaskDraft.priority}
                            onChange={(e) =>
                              setEditTaskDraft((prev) => ({ ...prev, priority: e.target.value }))
                            }
                            className="w-full min-w-0 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                          >
                            <option value="Normal">Normal</option>
                            <option value="High">High</option>
                            <option value="Urgent">Urgent</option>
                          </select>
                          <input
                            type="date"
                            value={editTaskDraft.due_date}
                            onChange={(e) =>
                              setEditTaskDraft((prev) => ({ ...prev, due_date: e.target.value }))
                            }
                            className="w-full min-w-0 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                          />
                          <TimePicker12h
                            value={editTaskDraft.start_time}
                            onChange={(val) =>
                              setEditTaskDraft((prev) => ({ ...prev, start_time: val }))
                            }
                            compact
                            allowClear
                            ariaLabel="Edit task start time"
                          />
                          <TimePicker12h
                            value={editTaskDraft.end_time}
                            onChange={(val) =>
                              setEditTaskDraft((prev) => ({ ...prev, end_time: val }))
                            }
                            compact
                            allowClear
                            ariaLabel="Edit task end time"
                          />
                        </div>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingTaskId(null)}
                            className="px-2 py-1 text-slate-500 cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await handlePatchLinkedTask(t.id, {
                                title: editTaskDraft.title,
                                priority: editTaskDraft.priority,
                                due_date: editTaskDraft.due_date || null,
                                start_time: editTaskDraft.start_time || null,
                                end_time: editTaskDraft.end_time || null,
                              });
                              setEditingTaskId(null);
                              studioToast.success('Task Updated');
                            }}
                            className="px-3 py-1 rounded-lg bg-[#053229] text-white font-bold cursor-pointer"
                          >
                            Save
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <button
                            type="button"
                            onClick={() =>
                              void handlePatchLinkedTask(t.id, {
                                is_completed: !t.is_completed,
                                status: !t.is_completed ? 'completed' : 'pending',
                              })
                            }
                            className="mt-0.5 cursor-pointer shrink-0"
                          >
                            {t.is_completed ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                            ) : (
                              <Circle className={`w-4 h-4 ${isWip ? 'text-sky-600' : 'text-slate-400'}`} />
                            )}
                          </button>
                          <div className="min-w-0 space-y-1">
                            <div
                              className={`font-bold ${
                                t.is_completed ? 'line-through text-slate-400' : 'text-slate-900 dark:text-white'
                              }`}
                            >
                              {t.title}
                            </div>
                            <div className="flex items-center gap-1.5 flex-wrap text-[10px] font-mono text-slate-500">
                              <span>{staffNameById.get(t.user_id) || 'Team Member'}</span>
                              <span>&bull;</span>
                              <span>{formatShortDate(t.task_date)}</span>
                              {t.due_date && (
                                <span className="text-rose-600 font-bold">
                                  Due: {formatShortDate(t.due_date)}
                                </span>
                              )}
                              {(t.start_time || t.end_time) && (
                                <span className="text-sky-700 dark:text-sky-300">
                                  {formatMeetingTimeRange(t.start_time, t.end_time)}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {!t.is_completed && (
                            <button
                              type="button"
                              onClick={() =>
                                void handlePatchLinkedTask(t.id, {
                                  is_completed: false,
                                  status: isWip ? 'pending' : 'wip',
                                })
                              }
                              className={`px-2 py-0.5 rounded-lg text-[10px] font-bold cursor-pointer ${
                                isWip
                                  ? 'bg-sky-600 text-white'
                                  : 'bg-sky-50 text-sky-800 border border-sky-200'
                              }`}
                            >
                              <Play className="w-2.5 h-2.5 inline mr-0.5" />
                              {isWip ? 'WIP' : 'Start'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setEditingTaskId(t.id);
                              setEditTaskDraft({
                                title: t.title,
                                due_date: t.due_date || '',
                                start_time: t.start_time || '',
                                end_time: t.end_time || '',
                                priority: t.priority || 'Normal',
                              });
                            }}
                            className="p-1 text-slate-400 hover:text-[#053229] cursor-pointer"
                            title="Edit task"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteLinkedTask(t.id)}
                            className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                            title="Delete task"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
