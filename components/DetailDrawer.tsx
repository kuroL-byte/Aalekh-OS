'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';
import { studioToast } from '@/lib/toast';
import { GroupedTableProject, ProjectExtraMeta } from '@/components/GroupedTable';
import type { DailyTask, DailyTaskStatus } from '@/app/api/tasks/daily/route';
import type { ProjectExtendedDetails } from '@/app/api/project-details/route';
import TaskDetailPopupModal from '@/components/TaskDetailPopupModal';
import {
  ProjectMeetingItem,
  formatMeetingClock12h,
  formatMeetingTimeRange,
  formatShortDate,
  sortMeetingsChronologically,
  MEETING_MODE_OPTIONS,
  MeetingMode,
  getMeetingModeMeta,
} from '@/lib/projectMilestones';
import TimePicker12h from '@/components/TimePicker12h';
import { getStudioTodayDateStr } from '@/lib/leaveWorkflow';
import { FEATURE_FLAGS } from '@/lib/featureFlags';
import ProjectMeetingsAndPlanPanel from '@/components/projects/ProjectMeetingsAndPlanPanel';
import {
  ORDERED_PROJECT_HIGHLIGHT_THEMES,
  PROJECT_HIGHLIGHTS_EVENT,
  ProjectHighlightThemeId,
  getHighlightDisplayName,
  getHighlightTheme,
  getProjectHighlights,
  setProjectHighlight,
} from '@/lib/projectHighlights';
import {
  Activity,
  Calendar,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  ExternalLink,
  FileText,
  ListTodo,
  Lock,
  Maximize2,
  MessageSquare,
  Minimize2,
  NotebookPen,
  Palette,
  Paperclip,
  Pencil,
  Plus,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { NOTE_TYPES, type NoteType, type NoteVisibility, type TipTapNode } from '@/lib/notes/types';
import StatusPill from '@/components/StatusPill';
import PriorityFlag from '@/components/PriorityFlag';
import ProbabilityMeter from '@/components/ProbabilityMeter';
import AvatarStack from '@/components/AvatarStack';

interface DrawerComment {
  id: string;
  sender_name: string;
  content: string;
  created_at: string;
}

interface LinkedNoteItem {
  id: string;
  title: string;
  note_type?: string | null;
  visibility?: NoteVisibility;
  owner_name?: string | null;
  content_text?: string | null;
  updated_at?: string | null;
}

function buildTipTapDocFromPlainText(rawText: string): TipTapNode {
  const lines = rawText.replace(/\r\n/g, '\n').split('\n');
  const content: TipTapNode[] =
    lines.length > 0 && rawText.trim()
      ? lines.map((line) =>
          line.length > 0
            ? { type: 'paragraph', content: [{ type: 'text', text: line }] }
            : { type: 'paragraph' }
        )
      : [{ type: 'paragraph' }];
  return { type: 'doc', content };
}

interface StaffMini {
  id: string;
  full_name: string;
  email: string;
}

export interface DetailDrawerProps {
  project: GroupedTableProject | null;
  extras?: ProjectExtraMeta;
  isValueUnlocked: boolean;
  isValueHidden: boolean;
  onUnlockClick: () => void;
  onClose: () => void;
  onSaveField: (projectId: string, field: string, value: string | number) => Promise<void>;
  onSaveExtra: (projectId: string, extras: Partial<ProjectExtraMeta>) => Promise<void>;
  formatINR: (val: number) => string;
}

function DetailDrawerBody({
  project,
  extras,
  isValueUnlocked,
  isValueHidden,
  onUnlockClick,
  onClose,
  onSaveField,
  onSaveExtra,
  formatINR,
}: Omit<DetailDrawerProps, 'project'> & { project: GroupedTableProject }) {
  const { user } = useAuth();
  const supabase = useMemo(() => createClient(), []);
  const projectId = project.id;
  const todayStr = getStudioTodayDateStr();

  const [activeTab, setActiveTab] = useState<'overview' | 'meetings' | 'plan' | 'comments' | 'notes'>('overview');
  const scrollBodyRef = React.useRef<HTMLDivElement>(null);

  const jumpToSection = (sectionId: 'overview' | 'meetings' | 'plan' | 'comments' | 'notes') => {
    setActiveTab(sectionId);
    if (typeof document !== 'undefined') {
      const target = document.getElementById(`drawer-section-${sectionId}`);
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };
  const [isExpanded, setIsExpanded] = useState(true);
  const [customWidthPx, setCustomWidthPx] = useState<number | null>(null);
  const [isResizing, setIsResizing] = useState(false);
  const [comments, setComments] = useState<DrawerComment[]>([]);
  const [linkedNotes, setLinkedNotes] = useState<LinkedNoteItem[]>([]);
  const [newNoteTitle, setNewNoteTitle] = useState('');
  const [newNoteType, setNewNoteType] = useState<NoteType>('Design');
  const [newNoteVisibility, setNewNoteVisibility] = useState<NoteVisibility>('project');
  const [newNoteBody, setNewNoteBody] = useState('');
  const [savingNewNote, setSavingNewNote] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editNoteTitle, setEditNoteTitle] = useState('');
  const [editNoteType, setEditNoteType] = useState<NoteType>('Design');
  const [editNoteBody, setEditNoteBody] = useState('');
  const [savingNoteEditId, setSavingNoteEditId] = useState<string | null>(null);
  const [commentText, setCommentText] = useState('');
  const [sendingComment, setSendingComment] = useState(false);
  const [activeHighlightId, setActiveHighlightId] = useState<ProjectHighlightThemeId>(() =>
    getProjectHighlights()[projectId] || 'none'
  );

  useEffect(() => {
    const syncColor = () => {
      const map = getProjectHighlights();
      setActiveHighlightId(map[projectId] || 'none');
    };
    queueMicrotask(syncColor);
    window.addEventListener(PROJECT_HIGHLIGHTS_EVENT, syncColor);
    return () => window.removeEventListener(PROJECT_HIGHLIGHTS_EVENT, syncColor);
  }, [projectId]);

  const handleSelectColorTheme = (themeId: ProjectHighlightThemeId) => {
    setActiveHighlightId(themeId);
    setProjectHighlight(projectId, themeId, true);
    studioToast.info(
      'Color Updated',
      themeId === 'none'
        ? 'Removed color highlight.'
        : `Color coded as ${getHighlightDisplayName(themeId)}.`
    );
  };

  const activeHighlightTheme = getHighlightTheme(activeHighlightId);

  const [nextAction, setNextAction] = useState(extras?.next_action || '');
  const [nextActionDue, setNextActionDue] = useState(extras?.next_action_due || todayStr);
  const [taskPriority, setTaskPriority] = useState<'Normal' | 'High' | 'Urgent'>('High');
  const [taskStartTime, setTaskStartTime] = useState('');
  const [taskEndTime, setTaskEndTime] = useState('');
  const [taskAssigneeId, setTaskAssigneeId] = useState('');
  const [quickTaskType, setQuickTaskType] = useState<'daily' | 'sprint'>('daily');
  const [sprintCategory, setSprintCategory] = useState<'architecture' | 'site' | 'procurement' | 'approvals' | 'commercials' | 'snag'>('architecture');
  const [draftTaskSubtasks, setDraftTaskSubtasks] = useState<Array<{ title: string; assigneeId?: string; assigneeName?: string }>>([]);
  const [draftSubtaskTitle, setDraftSubtaskTitle] = useState('');
  const [draftSubtaskAssigneeId, setDraftSubtaskAssigneeId] = useState('');
  const draftSubtaskInputRef = React.useRef<HTMLInputElement>(null);
  const [popupTaskId, setPopupTaskId] = useState<string | null>(null);
  const [savingNextTask, setSavingNextTask] = useState(false);
  const [justAddedTaskTitle, setJustAddedTaskTitle] = useState<string | null>(null);

  const [staffList, setStaffList] = useState<StaffMini[]>([]);
  const [projectTasks, setProjectTasks] = useState<DailyTask[]>([]);
  const [projectDetails, setProjectDetails] = useState<ProjectExtendedDetails>({ id: projectId });

  // Quick Meeting Form State inside Overview
  const [meetingTitle, setMeetingTitle] = useState('');
  const [meetingDate, setMeetingDate] = useState(todayStr);
  const [meetingStartTime, setMeetingStartTime] = useState('11:00');
  const [meetingEndTime, setMeetingEndTime] = useState('12:00');
  const [meetingReminder, setMeetingReminder] = useState('15');
  const [meetingMode, setMeetingMode] = useState<MeetingMode>('in_office');
  const [meetingLocation, setMeetingLocation] = useState('');
  const [meetingNotes, setMeetingNotes] = useState('');
  const [savingMeeting, setSavingMeeting] = useState(false);
  const [justAddedMeetingTitle, setJustAddedMeetingTitle] = useState<string | null>(null);

  // Esc key closes drawer
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  // Drag-to-resize left edge on desktop
  useEffect(() => {
    if (!isResizing) return;
    const handleMouseMove = (e: MouseEvent) => {
      const nextWidth = Math.min(
        Math.max(window.innerWidth - e.clientX, 460),
        Math.floor(window.innerWidth * 0.94)
      );
      setCustomWidthPx(nextWidth);
      setIsExpanded(nextWidth >= Math.min(920, Math.floor(window.innerWidth * 0.72)));
    };
    const handleMouseUp = () => {
      setIsResizing(false);
    };
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizing]);

  const loadScheduleData = useCallback(async () => {
    try {
      const [tasksRes, detailsRes, staffRes] = await Promise.all([
        fetch(`/api/tasks/daily?projectId=${encodeURIComponent(projectId)}&userId=ALL&range=all`, {
          cache: 'no-store',
        })
          .then((r) => r.json())
          .catch(() => null),
        fetch(`/api/project-details?projectId=${encodeURIComponent(projectId)}`, {
          cache: 'no-store',
        })
          .then((r) => r.json())
          .catch(() => null),
        supabase.from('user_profiles').select('id, full_name, email').order('full_name'),
      ]);

      if (tasksRes?.success && Array.isArray(tasksRes.tasks)) {
        setProjectTasks(tasksRes.tasks as DailyTask[]);
      }
      if (detailsRes?.success && detailsRes.details) {
        setProjectDetails(detailsRes.details as ProjectExtendedDetails);
      }
      if (staffRes.data) {
        setStaffList(staffRes.data as StaffMini[]);
      }
    } catch {
      // non-fatal
    }
  }, [projectId, supabase]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadScheduleData();
    }, 0);
    const onSync = () => void loadScheduleData();
    window.addEventListener('archemist_tasks_updated', onSync);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('archemist_tasks_updated', onSync);
    };
  }, [loadScheduleData]);

  const getNotesRequestHeaders = useCallback(async () => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    try {
      const { data } = await supabase.auth.getSession();
      const token = data?.session?.access_token;
      if (token) headers.Authorization = `Bearer ${token}`;
    } catch {
      // cookie auth fallback
    }
    return headers;
  }, [supabase]);

  const loadLinkedNotes = useCallback(async () => {
    try {
      const headers = await getNotesRequestHeaders();
      const res = await fetch(
        `/api/notes?projectId=${encodeURIComponent(projectId)}&limit=50`,
        { cache: 'no-store', headers }
      );
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success && Array.isArray(data.notes)) {
        setLinkedNotes(data.notes as LinkedNoteItem[]);
        return;
      }
      setLinkedNotes([]);
    } catch {
      setLinkedNotes([]);
    }
  }, [projectId, getNotesRequestHeaders]);

  const handleAddProjectNote = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = newNoteTitle.trim();
    const cleanBody = newNoteBody.trim();
    if (!cleanTitle && !cleanBody) return;

    setSavingNewNote(true);
    try {
      const headers = await getNotesRequestHeaders();
      const res = await fetch('/api/notes', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          title: cleanTitle || cleanBody.slice(0, 80) || `${project.project_name || 'Project'} Note`,
          note_type: newNoteType,
          visibility: newNoteVisibility,
          project_id: projectId,
          project_name: project.project_name || 'Commission',
          content_text: cleanBody,
          content_json: buildTipTapDocFromPlainText(cleanBody),
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Could not create project note');
      }
      setNewNoteTitle('');
      setNewNoteBody('');
      await loadLinkedNotes();
      studioToast.success('Project Note Added', json.note?.title || 'Saved to Linked Studio Notes.');
    } catch (err: unknown) {
      studioToast.error('Failed to Add Note', err instanceof Error ? err.message : 'Unable to save note');
    } finally {
      setSavingNewNote(false);
    }
  };

  const handleSaveEditedNote = async (noteId: string) => {
    const cleanTitle = editNoteTitle.trim();
    const cleanBody = editNoteBody.trim();
    if (!cleanTitle && !cleanBody) return;

    setSavingNoteEditId(noteId);
    try {
      const headers = await getNotesRequestHeaders();
      const res = await fetch(`/api/notes/${encodeURIComponent(noteId)}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          title: cleanTitle || 'Untitled Note',
          note_type: editNoteType,
          content_text: cleanBody,
          content_json: buildTipTapDocFromPlainText(cleanBody),
          createSnapshot: true,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Could not update note');
      }
      setEditingNoteId(null);
      await loadLinkedNotes();
      studioToast.success('Project Note Updated');
    } catch (err: unknown) {
      studioToast.error('Update Failed', err instanceof Error ? err.message : 'Unable to update note');
    } finally {
      setSavingNoteEditId(null);
    }
  };

  const handleDeleteProjectNote = async (noteId: string) => {
    try {
      const headers = await getNotesRequestHeaders();
      const res = await fetch(`/api/notes/${encodeURIComponent(noteId)}`, {
        method: 'DELETE',
        headers,
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Could not delete note');
      }
      setLinkedNotes((prev) => prev.filter((n) => n.id !== noteId));
      studioToast.info('Project Note Removed');
    } catch (err: unknown) {
      studioToast.error('Delete Failed', err instanceof Error ? err.message : 'Unable to delete note');
    }
  };

  useEffect(() => {
    let active = true;

    const load = async () => {
      try {
        const res = await fetch(
          `/api/project-chat?projectId=${encodeURIComponent(projectId)}&limit=30`,
          { cache: 'no-store' }
        );
        const data = await res.json().catch(() => null);
        if (active && data?.success && Array.isArray(data.messages)) {
          setComments(data.messages);
        }
      } catch {
        // ignore
      }

      if (active) {
        await loadLinkedNotes();
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [projectId, loadLinkedNotes]);

  const scheduledMeetings = useMemo(
    () => sortMeetingsChronologically(projectDetails.scheduled_meetings || []),
    [projectDetails.scheduled_meetings]
  );

  const handleQueueDraftSubtask = () => {
    const clean = draftSubtaskTitle.trim();
    if (!clean) return;
    const picked = draftSubtaskAssigneeId
      ? staffList.find((s) => s.id === draftSubtaskAssigneeId) || null
      : null;
    setDraftTaskSubtasks((prev) => [
      ...prev,
      { title: clean, assigneeId: picked?.id, assigneeName: picked?.full_name },
    ]);
    setDraftSubtaskTitle('');
    window.setTimeout(() => draftSubtaskInputRef.current?.focus(), 0);
  };

  const handleAddNextTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = nextAction.trim();
    if (!cleanTitle || !user?.id) return;
    if (taskStartTime && taskEndTime && taskEndTime < taskStartTime) {
      studioToast.error('Invalid Time Range', 'End time (B) cannot be earlier than start time (A).');
      return;
    }

    const pendingSub = draftSubtaskTitle.trim();
    const pendingPicked = draftSubtaskAssigneeId
      ? staffList.find((s) => s.id === draftSubtaskAssigneeId) || null
      : null;
    const combinedSubtasks = pendingSub
      ? [
          ...draftTaskSubtasks,
          {
            title: pendingSub,
            assigneeId: pendingPicked?.id,
            assigneeName: pendingPicked?.full_name,
          },
        ]
      : draftTaskSubtasks;

    setSavingNextTask(true);
    try {
      const targetUserId = taskAssigneeId || user.id;
      const dueDateValue = nextActionDue || todayStr;

      await onSaveExtra(projectId, {
        next_action: cleanTitle,
        next_action_due: dueDateValue,
      });

      if (quickTaskType === 'sprint') {
        const pickedStaff = staffList.find((s) => s.id === targetUserId) || null;
        const scrumRes = await fetch(`/api/projects/${encodeURIComponent(projectId)}/scrum`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'create_task',
            task: {
              title: cleanTitle,
              category: sprintCategory,
              priority: taskPriority,
              storyPoints: 3,
              assigneeName: pickedStaff?.full_name || user.full_name || user.email || 'Team Member',
              dueDate: dueDateValue,
              startTime: taskStartTime || undefined,
              endTime: taskEndTime || undefined,
              subtasks: combinedSubtasks,
            },
          }),
        });
        const scrumJson = await scrumRes.json();
        if (!scrumRes.ok || !scrumJson?.success) {
          throw new Error(scrumJson?.error || 'Could not create sprint task');
        }
        setJustAddedTaskTitle(cleanTitle);
        setNextAction('');
        setTaskStartTime('');
        setTaskEndTime('');
        setDraftTaskSubtasks([]);
        setDraftSubtaskTitle('');
        setDraftSubtaskAssigneeId('');
        studioToast.success('Sprint Task Created', `"${cleanTitle}" added to Sprint Kanban.`);
        return;
      }

      const res = await fetch('/api/tasks/daily', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: targetUserId,
          title: cleanTitle,
          priority: taskPriority,
          task_date: dueDateValue,
          due_date: dueDateValue,
          start_time: taskStartTime || null,
          end_time: taskEndTime || null,
          reminder_minutes: 15,
          project_id: projectId,
          project_name: project.project_name || 'Commission',
          status: 'pending',
          senderId: user.id,
          senderName: user.full_name || user.email || 'Executive Leadership',
          senderEmail: user.email,
          linkUrl: FEATURE_FLAGS.ENABLE_SCRUM_MASTER_VIEW
            ? `/projects/${projectId}`
            : '/tasks',
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Could not create task');
      }

      if (json.task?.id && combinedSubtasks.length > 0) {
        for (const sub of combinedSubtasks) {
          await fetch('/api/tasks/daily', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              taskId: json.task.id,
              subtaskAction: 'add',
              subtaskTitle: sub.title,
              subtaskAssigneeId: sub.assigneeId || undefined,
              subtaskAssigneeName: sub.assigneeName || undefined,
              actorId: user.id,
              actorName: user.full_name || user.email || undefined,
            }),
          });
        }
      }

      setJustAddedTaskTitle(cleanTitle);
      setNextAction('');
      setTaskStartTime('');
      setTaskEndTime('');
      setDraftTaskSubtasks([]);
      setDraftSubtaskTitle('');
      setDraftSubtaskAssigneeId('');
      studioToast.success('Next Task Added', `"${cleanTitle}" added to Project & Tasks (${dueDateValue}).`);
      await loadScheduleData();
      window.dispatchEvent(new Event('archemist_tasks_updated'));
    } catch (err: unknown) {
      studioToast.error('Add Task Failed', err instanceof Error ? err.message : 'Unable to add task');
    } finally {
      setSavingNextTask(false);
    }
  };

  const handleSaveTaskFromPopup = async (
    taskId: string,
    updates: {
      title: string;
      priority: string;
      status: DailyTaskStatus;
      userId?: string;
      due_date?: string | null;
      project_id?: string | null;
      project_name?: string | null;
      start_time?: string | null;
      end_time?: string | null;
      reminder_minutes?: number | null;
    }
  ) => {
    const res = await fetch('/api/tasks/daily', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        taskId,
        ...updates,
        actorId: user?.id,
        actorName: user?.full_name || user?.email || undefined,
      }),
    });
    const json = await res.json();
    if (!res.ok || !json?.success) {
      throw new Error(json?.error || 'Could not update task');
    }
    await loadScheduleData();
    window.dispatchEvent(new Event('archemist_tasks_updated'));
    studioToast.success('Task Saved', updates.title);
  };

  const handleDeleteTaskFromPopup = async (taskId: string) => {
    const res = await fetch(`/api/tasks/daily?taskId=${encodeURIComponent(taskId)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setPopupTaskId(null);
      await loadScheduleData();
      window.dispatchEvent(new Event('archemist_tasks_updated'));
      studioToast.info('Task Deleted');
    }
  };

  const handlePopupSubtaskAction = async (
    taskId: string,
    subtaskAction: 'add' | 'toggle' | 'edit' | 'assign' | 'delete',
    opts?: {
      subtaskId?: string;
      subtaskTitle?: string;
      subtaskAssigneeId?: string | null;
      subtaskAssigneeName?: string | null;
    }
  ) => {
    const res = await fetch('/api/tasks/daily', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        taskId,
        subtaskAction,
        subtaskId: opts?.subtaskId,
        subtaskTitle: opts?.subtaskTitle,
        subtaskAssigneeId: opts?.subtaskAssigneeId,
        subtaskAssigneeName: opts?.subtaskAssigneeName,
        actorId: user?.id,
        actorName: user?.full_name || user?.email || undefined,
      }),
    });
    const json = await res.json();
    if (!res.ok || !json?.success) {
      throw new Error(json?.error || 'Could not update subtask');
    }
    await loadScheduleData();
    window.dispatchEvent(new Event('archemist_tasks_updated'));
  };

  const handleToggleProjectTask = async (task: DailyTask) => {
    const nextDone = !task.is_completed;
    const res = await fetch('/api/tasks/daily', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        taskId: task.id,
        is_completed: nextDone,
        status: nextDone ? 'completed' : 'pending',
      }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      await loadScheduleData();
      window.dispatchEvent(new Event('archemist_tasks_updated'));
    }
  };

  const handleQuickAddMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = meetingTitle.trim();
    if (!cleanTitle || !meetingDate || !user?.id) return;
    if (meetingStartTime && meetingEndTime && meetingEndTime < meetingStartTime) {
      studioToast.error('Invalid Time Range', 'End time cannot be earlier than start time.');
      return;
    }

    setSavingMeeting(true);
    try {
      const existingMeetings = Array.isArray(projectDetails.scheduled_meetings)
        ? projectDetails.scheduled_meetings
        : [];
      const newMtg: ProjectMeetingItem = {
        id: `mtg-${Date.now()}`,
        title: cleanTitle,
        meeting_date: meetingDate,
        meeting_time: meetingStartTime || '11:00',
        end_time: meetingEndTime || '12:00',
        meeting_mode: meetingMode,
        meeting_location: meetingLocation.trim() || null,
        notes: meetingNotes.trim() || null,
        reminder_minutes: meetingReminder ? Number(meetingReminder) : 15,
        attendee_ids: [user.id],
        attendee_emails: user.email ? [user.email] : [],
        created_by_id: user.id,
        created_by_name: user.full_name || user.email || 'Executive Leadership',
        created_at: new Date().toISOString(),
      };

      const res = await fetch('/api/project-details', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          details: {
            ...projectDetails,
            project_name: projectDetails.project_name || project.project_name || 'Commission',
            company_name: projectDetails.company_name || project.company_name || undefined,
            scheduled_meetings: [...existingMeetings, newMtg],
          },
          updatedBy: user.full_name || user.email || 'Executive Leadership',
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Could not schedule meeting');
      }

      setJustAddedMeetingTitle(cleanTitle);
      setMeetingTitle('');
      setMeetingLocation('');
      setMeetingNotes('');
      studioToast.success('Meeting Scheduled', `"${cleanTitle}" added to Calendar & Project.`);
      await loadScheduleData();
    } catch (err: unknown) {
      studioToast.error('Schedule Failed', err instanceof Error ? err.message : 'Unable to add meeting');
    } finally {
      setSavingMeeting(false);
    }
  };

  const handleSendComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim() || !user?.id) return;
    setSendingComment(true);
    try {
      const res = await fetch('/api/project-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          projectName: project.project_name,
          senderId: user.id,
          senderName: user.full_name || user.email || 'Studio User',
          senderEmail: user.email,
          senderDepartment: user.department,
          content: commentText.trim(),
          messageType: 'message',
        }),
      });
      const json = await res.json().catch(() => null);
      if (json?.success && json.message) {
        setComments((prev) => [...prev, json.message]);
        setCommentText('');
        studioToast.success('Comment posted', 'Synced to Project Chatroom.');
      }
    } finally {
      setSendingComment(false);
    }
  };

  return (
    <aside
      style={
        {
          '--drawer-width': customWidthPx
            ? `${customWidthPx}px`
            : isExpanded
            ? 'min(1140px, 92vw)'
            : '580px',
        } as React.CSSProperties
      }
      className={`@container relative z-10 w-full sm:w-[var(--drawer-width)] max-w-full h-full bg-[var(--surface)] border-l border-[var(--border)] flex flex-col shadow-2xl ${
        isResizing ? '' : 'transition-[width] duration-200 ease-out'
      }`}
    >
      {/* Desktop drag-to-resize handle */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize project drawer"
        title="Drag left edge to resize drawer"
        onMouseDown={(e) => {
          e.preventDefault();
          setIsResizing(true);
        }}
        className="hidden sm:flex items-center justify-center absolute left-0 top-0 bottom-0 w-2 -ml-1 z-20 cursor-col-resize group"
      >
        <div className="w-0.5 h-12 rounded-full bg-transparent group-hover:bg-[var(--accent)] transition-colors" />
      </div>

      {/* Drawer Header */}
      <div
        style={
          activeHighlightTheme.id !== 'none'
            ? {
                backgroundColor: `color-mix(in srgb, ${activeHighlightTheme.swatchHex} 18%, var(--surface))`,
                boxShadow: `inset 4px 0 0 ${activeHighlightTheme.accentHex}`,
              }
            : undefined
        }
        className="shrink-0 px-4 py-3 border-b border-[var(--row-divider)] bg-[color-mix(in_srgb,var(--accent)_6%,var(--surface))] flex items-start justify-between gap-3 transition-colors"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap mt-1">
            <StatusPill status={project.status} />
            <PriorityFlag priority={project.priority} />
            <ProbabilityMeter probability={project.probability} />
          </div>
          <h2 className="text-base font-semibold text-[var(--ink)] truncate mt-1">
            {project.project_name || 'Untitled Project'}
          </h2>
          {project.company_name &&
            project.company_name.trim().toLowerCase() !==
              (project.project_name || '').trim().toLowerCase() && (
              <div className="text-xs text-[var(--ink-secondary)] truncate">
                {project.company_name} ·{' '}
                <span className="font-mono">{project.sr_no || projectId.slice(0, 6)}</span>
              </div>
            )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setCustomWidthPx(null);
              setIsExpanded((prev) => !prev);
            }}
            aria-label={isExpanded ? 'Collapse drawer' : 'Expand drawer'}
            title={isExpanded ? 'Collapse drawer width' : 'Expand drawer to wide view'}
            className="hidden sm:inline-flex h-8 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)] text-xs font-medium text-[var(--ink)] items-center gap-1.5 cursor-pointer"
          >
            {isExpanded ? (
              <>
                <Minimize2 className="w-3.5 h-3.5 text-[var(--accent)]" />
                <span>Collapse</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5 text-[var(--accent)]" />
                <span>Expand</span>
              </>
            )}
          </button>
          {FEATURE_FLAGS.ENABLE_SCRUM_MASTER_VIEW && (
            <Link
              href={`/projects/${encodeURIComponent(projectId)}`}
              className="h-8 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)] text-xs font-medium text-[var(--ink)] inline-flex items-center gap-1.5"
            >
              <span>Workspace</span>
              <ExternalLink className="w-3.5 h-3.5 text-[var(--accent)]" />
            </Link>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close details drawer"
            className="h-8 w-8 rounded-lg hover:bg-[var(--row-divider)] text-[var(--ink-secondary)] hover:text-[var(--ink)] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Project Color Coding Bar */}
      <div className="shrink-0 px-4 py-2 border-b border-[var(--row-divider)] bg-[color-mix(in_srgb,var(--ink)_2%,var(--surface))] flex items-center justify-between gap-2 flex-wrap">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold uppercase tracking-wider text-[var(--ink-secondary)]">
          <Palette className="w-3.5 h-3.5 text-[var(--accent)]" />
          <span>Color Code</span>
        </span>
        <div className="flex items-center gap-1 flex-wrap">
          {ORDERED_PROJECT_HIGHLIGHT_THEMES.map((theme) => {
            const isSelected = activeHighlightId === theme.id;
            return (
              <button
                key={theme.id}
                type="button"
                onClick={() => handleSelectColorTheme(theme.id)}
                title={getHighlightDisplayName(theme.id)}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border transition-all cursor-pointer ${
                  isSelected
                    ? 'ring-2 ring-[var(--accent)] border-[var(--accent)] text-slate-900 dark:text-white scale-[1.03]'
                    : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:text-[var(--ink)]'
                }`}
                style={
                  theme.id !== 'none'
                    ? {
                        backgroundColor: isSelected
                          ? `color-mix(in srgb, ${theme.swatchHex} 65%, var(--surface))`
                          : `color-mix(in srgb, ${theme.swatchHex} 24%, var(--surface))`,
                      }
                    : undefined
                }
              >
                <span
                  className="w-2.5 h-2.5 rounded-full border border-black/20 shrink-0"
                  style={{
                    backgroundColor:
                      theme.id === 'none' ? 'transparent' : theme.accentHex,
                  }}
                />
                <span>
                  {theme.id === 'none' ? 'None' : getHighlightDisplayName(theme.id).split(' ')[0]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Section Jump Switcher (All 5 sections live in one continuous view below) */}
      <div className="shrink-0 px-4 border-b border-[var(--border)] flex items-center gap-3.5 text-xs overflow-x-auto">
        {[
          { id: 'overview' as const, label: 'Overview', icon: FileText },
          { id: 'meetings' as const, label: `Meetings (${scheduledMeetings.length})`, icon: Calendar },
          { id: 'plan' as const, label: `Plan & Tasks (${projectTasks.length})`, icon: ListTodo },
          { id: 'comments' as const, label: `Activity (${comments.length})`, icon: Activity },
          { id: 'notes' as const, label: `Notes (${linkedNotes.length})`, icon: NotebookPen },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => jumpToSection(tab.id)}
              className={`relative py-2.5 flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                active
                  ? 'font-semibold text-[var(--text)]'
                  : 'text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${active ? 'text-[var(--accent)]' : ''}`} />
              <span>{tab.label}</span>
              {active && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[var(--accent)]" />
              )}
            </button>
          );
        })}
      </div>

      {/* Unified One-Page Scrollable Body */}
      <div ref={scrollBodyRef} className="flex-1 overflow-y-auto p-4 space-y-6 text-xs">
        <section id="drawer-section-overview" className="space-y-4 scroll-mt-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[var(--muted)] mb-1">Status</label>
                <select
                  value={project.status || ''}
                  onChange={(e) => void onSaveField(projectId, 'status', e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] font-medium"
                >
                  <option value="Lead">LEAD</option>
                  <option value="WIP">WIP</option>
                  <option value="ENQ">ENQ</option>
                  <option value="REF">REF</option>
                  <option value="Completed">Completed</option>
                  <option value="Shelfed">Shelved</option>
                </select>
              </div>

              <div>
                <label className="block text-[var(--muted)] mb-1">Priority</label>
                <select
                  value={project.priority || ''}
                  onChange={(e) => void onSaveField(projectId, 'priority', e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] font-medium"
                >
                  <option value="">Unset</option>
                  <option value="Critical">Critical</option>
                  <option value="Urgent">Urgent</option>
                  <option value="Important">Important</option>
                  <option value="Other">Other</option>
                </select>
              </div>

              <div>
                <label className="block text-[var(--muted)] mb-1">Probability</label>
                <select
                  value={project.probability || ''}
                  onChange={(e) => void onSaveField(projectId, 'probability', e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] font-medium"
                >
                  <option value="">—</option>
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
              </div>

              <div>
                <label className="block text-[var(--muted)] mb-1">Value (₹)</label>
                {!isValueUnlocked || isValueHidden ? (
                  <button
                    type="button"
                    onClick={onUnlockClick}
                    className="w-full h-9 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-[var(--muted)] font-mono flex items-center justify-between cursor-pointer hover:border-[var(--accent)]"
                  >
                    <span>₹ •••••</span>
                    <Lock className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <input
                    type="number"
                    defaultValue={project.ticket_size || 0}
                    onBlur={(e) => {
                      const val = Number(e.target.value) || 0;
                      if (val !== Number(project.ticket_size)) {
                        void onSaveField(projectId, 'ticket_size', val);
                      }
                    }}
                    className="w-full h-9 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] font-mono font-semibold"
                  />
                )}
              </div>

              <div>
                <label className="block text-[var(--muted)] mb-1">Typology</label>
                <select
                  value={project.typology || ''}
                  onChange={(e) => void onSaveField(projectId, 'typology', e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] font-medium"
                >
                  <option value="">Select...</option>
                  <option value="Turnkey">Turnkey</option>
                  <option value="EPC">EPC</option>
                  <option value="Architectural">Architectural</option>
                  <option value="Self Redev">Self Redev</option>
                  <option value="PMC">PMC</option>
                </select>
              </div>

              <div>
                <label className="block text-[var(--muted)] mb-1">Owner</label>
                <input
                  type="text"
                  defaultValue={project.project_owner || ''}
                  onBlur={(e) => {
                    if (e.target.value !== (project.project_owner || '')) {
                      void onSaveField(projectId, 'project_owner', e.target.value);
                    }
                  }}
                  className="w-full h-9 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-[var(--text)]"
                />
              </div>
            </div>

            {/* Next Tasks & Due Date (with explicit Add Button + Saved Tasks List) */}
            <div className="p-3 rounded-xl border border-[var(--border)] bg-[color-mix(in_srgb,var(--canvas)_55%,var(--surface))] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="font-semibold text-[var(--ink)] flex items-center gap-1.5">
                  <ListTodo className="w-3.5 h-3.5 text-[var(--accent)]" />
                  <span>Next Tasks &amp; Action Plan ({projectTasks.length})</span>
                </div>
                {justAddedTaskTitle && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/35 inline-flex items-center gap-1">
                    <Check className="w-3 h-3" />
                    Added
                  </span>
                )}
              </div>

              <form onSubmit={handleAddNextTask} className="space-y-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <select
                    value={quickTaskType}
                    onChange={(e) => setQuickTaskType(e.target.value as 'daily' | 'sprint')}
                    aria-label="Task creation type"
                    className="h-8 px-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] text-[11px] font-bold cursor-pointer"
                  >
                    <option value="daily">New Daily / Linked Task</option>
                    <option value="sprint">Sprint Task</option>
                  </select>
                  {quickTaskType === 'sprint' && (
                    <select
                      value={sprintCategory}
                      onChange={(e) =>
                        setSprintCategory(
                          e.target.value as
                            | 'architecture'
                            | 'site'
                            | 'procurement'
                            | 'approvals'
                            | 'commercials'
                            | 'snag'
                        )
                      }
                      aria-label="Sprint category"
                      className="h-8 px-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] text-[11px] font-semibold cursor-pointer"
                    >
                      <option value="architecture">Architecture / Design</option>
                      <option value="site">Site / Civil</option>
                      <option value="procurement">Procurement</option>
                      <option value="approvals">Approvals</option>
                      <option value="commercials">Commercials</option>
                      <option value="snag">Snag &amp; Handover</option>
                    </select>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder="e.g. Send revised BOQ for 3rd floor..."
                    value={nextAction}
                    onChange={(e) => setNextAction(e.target.value)}
                    className="flex-1 h-9 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
                  />
                  <button
                    type="submit"
                    disabled={savingNextTask || !nextAction.trim()}
                    className="h-9 px-3 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-strong)] text-white font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-45 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{savingNextTask ? 'Adding...' : 'Add Task'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <input
                    type="date"
                    value={nextActionDue}
                    onChange={(e) => setNextActionDue(e.target.value)}
                    title="Due / Scheduled Date"
                    className="h-8 px-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] font-mono text-[11px]"
                  />
                  <select
                    value={taskPriority}
                    onChange={(e) => setTaskPriority(e.target.value as 'Normal' | 'High' | 'Urgent')}
                    className="h-8 px-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] text-[11px] font-medium"
                  >
                    <option value="Normal">Normal</option>
                    <option value="High">High</option>
                    <option value="Urgent">Urgent</option>
                  </select>
                  <TimePicker12h
                    value={taskStartTime}
                    onChange={setTaskStartTime}
                    compact
                    allowClear
                    ariaLabel="Task start time A"
                  />
                  <TimePicker12h
                    value={taskEndTime}
                    onChange={setTaskEndTime}
                    compact
                    allowClear
                    ariaLabel="Task end time B"
                  />
                </div>

                <div className="flex items-center justify-between gap-2">
                  <select
                    value={taskAssigneeId}
                    onChange={(e) => setTaskAssigneeId(e.target.value)}
                    className="h-8 flex-1 px-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] text-[11px]"
                  >
                    <option value="">Assign to: Myself ({user?.full_name || 'You'})</option>
                    {staffList.map((st) => (
                      <option key={st.id} value={st.id}>
                        Assign to: {st.full_name}
                      </option>
                    ))}
                  </select>
                  <span className="text-[11px] text-[var(--ink-secondary)] shrink-0">
                    {isValueUnlocked && !isValueHidden
                      ? formatINR(Number(project.ticket_size) || 0)
                      : 'Valuation locked'}
                  </span>
                </div>

                {/* Inline Draft Subtasks Builder with Ctrl+Enter & Tab Shortcuts */}
                <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-[var(--ink-secondary)]">
                    <span className="font-bold uppercase">
                      Subtasks ({draftTaskSubtasks.length})
                    </span>
                    <span>Ctrl+Enter add &amp; next &bull; Tab next block</span>
                  </div>
                  {draftTaskSubtasks.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {draftTaskSubtasks.map((st, idx) => (
                        <span
                          key={`${st.title}-${idx}`}
                          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[var(--bg)] border border-[var(--border)] text-[10px] font-medium text-[var(--ink)]"
                        >
                          <span>{st.title}</span>
                          {st.assigneeName && (
                            <span className="text-sky-600 dark:text-sky-400">
                              @{st.assigneeName}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setDraftTaskSubtasks((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="text-[var(--muted)] hover:text-rose-500 cursor-pointer"
                          >
                            <X className="w-2.5 h-2.5" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5">
                    <input
                      ref={draftSubtaskInputRef}
                      type="text"
                      value={draftSubtaskTitle}
                      onChange={(e) => setDraftSubtaskTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                          e.preventDefault();
                          handleQueueDraftSubtask();
                        } else if (e.key === 'Enter') {
                          e.preventDefault();
                          handleQueueDraftSubtask();
                        }
                      }}
                      placeholder="Add subtask (Ctrl+Enter to queue & jump, Tab for assignee)..."
                      className="flex-1 min-w-0 h-8 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-[var(--ink)] text-[11px] focus:outline-none focus:border-[var(--accent)]"
                    />
                    <select
                      value={draftSubtaskAssigneeId}
                      onChange={(e) => setDraftSubtaskAssigneeId(e.target.value)}
                      aria-label="Subtask assignee"
                      className="h-8 px-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-[var(--ink)] text-[11px] max-w-[140px]"
                    >
                      <option value="">Subtask Assignee</option>
                      {staffList.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.full_name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!draftSubtaskTitle.trim()}
                      onClick={handleQueueDraftSubtask}
                      className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-40 shrink-0"
                    >
                      + Subtask
                    </button>
                  </div>
                </div>
              </form>

              {/* Saved Project Tasks Confirmation List */}
              {projectTasks.length > 0 && (
                <div className="pt-2 border-t border-[var(--row-divider)] space-y-1.5 max-h-52 overflow-y-auto">
                  {projectTasks.slice(0, 6).map((t) => {
                    const subs = Array.isArray(t.subtasks) ? t.subtasks : [];
                    const subsDone = subs.filter((s) => s.is_completed).length;
                    return (
                      <div
                        key={t.id}
                        className="px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() => void handleToggleProjectTask(t)}
                              className="cursor-pointer shrink-0"
                              title={t.is_completed ? 'Mark pending' : 'Mark completed'}
                            >
                              {t.is_completed ? (
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                              ) : (
                                <Circle className="w-3.5 h-3.5 text-[var(--ink-secondary)] shrink-0" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => setPopupTaskId(t.id)}
                              className={`text-[11px] font-medium truncate text-left hover:underline cursor-pointer ${
                                t.is_completed ? 'line-through opacity-60' : 'text-[var(--ink)]'
                              }`}
                              title="Open full popup view to edit & manage subtasks"
                            >
                              {t.title}
                            </button>
                            {subs.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setPopupTaskId(t.id)}
                                className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[9px] font-mono font-bold shrink-0 cursor-pointer"
                              >
                                {subsDone}/{subs.length}
                              </button>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[10px] font-mono text-[var(--ink-secondary)]">
                              {formatShortDate(t.due_date || t.task_date)}
                              {t.start_time ? ` • ${formatMeetingClock12h(t.start_time)}` : ''}
                            </span>
                            <button
                              type="button"
                              onClick={() => setPopupTaskId(t.id)}
                              title="Edit task & subtasks"
                              className="p-0.5 rounded text-[var(--muted)] hover:text-[var(--accent)] cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                        {subs.length > 0 && (
                          <div className="pl-5 flex flex-wrap gap-1">
                            {subs.map((s) => (
                              <button
                                key={s.id}
                                type="button"
                                onClick={() =>
                                  void handlePopupSubtaskAction(t.id, 'toggle', {
                                    subtaskId: s.id,
                                  })
                                }
                                className={`px-1.5 py-0.5 rounded border text-[10px] inline-flex items-center gap-1 cursor-pointer ${
                                  s.is_completed
                                    ? 'bg-emerald-500/10 border-emerald-500/30 line-through opacity-60'
                                    : 'bg-[var(--bg)] border-[var(--border)] text-[var(--ink)]'
                                }`}
                              >
                                <span>{s.title}</span>
                                {s.assignee_name && (
                                  <span className="text-[9px] text-sky-600 dark:text-sky-400">
                                    @{s.assignee_name.split(' ')[0]}
                                  </span>
                                )}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {projectTasks.length > 6 && (
                    <button
                      type="button"
                      onClick={() => jumpToSection('plan')}
                      className="text-[11px] font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                    >
                      View all {projectTasks.length} tasks &rarr;
                    </button>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--row-divider)]">
                <span className="text-[11px] font-medium text-[var(--ink-secondary)]">
                  Assigned Team
                </span>
                <AvatarStack
                  members={(project.team || '')
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean)}
                  maxVisible={5}
                  emptySlot={
                    <span className="text-[var(--ink-secondary)]">No team assigned</span>
                  }
                />
              </div>
            </div>

            {/* Quick Schedule Meeting Card (with explicit Add Button + Saved Meetings List) */}
            <div className="p-3 rounded-xl border border-[var(--border)] bg-[color-mix(in_srgb,var(--canvas)_55%,var(--surface))] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="font-semibold text-[var(--ink)] flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-sky-500" />
                  <span>Scheduled Meetings ({scheduledMeetings.length})</span>
                </div>
                {justAddedMeetingTitle && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/35 inline-flex items-center gap-1">
                    <Check className="w-3 h-3" />
                    Added to Calendar
                  </span>
                )}
              </div>

              <form onSubmit={handleQuickAddMeeting} className="space-y-2">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder="Meeting title (e.g. Client Design Review)..."
                    value={meetingTitle}
                    onChange={(e) => setMeetingTitle(e.target.value)}
                    className="flex-1 h-9 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] focus:outline-none focus:border-sky-500"
                  />
                  <button
                    type="submit"
                    disabled={savingMeeting || !meetingTitle.trim()}
                    className="h-9 px-3 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-45 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{savingMeeting ? 'Adding...' : 'Add Meeting'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <input
                    type="date"
                    value={meetingDate}
                    onChange={(e) => setMeetingDate(e.target.value)}
                    className="h-8 px-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] font-mono text-[11px]"
                  />
                  <TimePicker12h
                    value={meetingStartTime}
                    onChange={setMeetingStartTime}
                    compact
                    ariaLabel="Quick meeting start time"
                  />
                  <TimePicker12h
                    value={meetingEndTime}
                    onChange={setMeetingEndTime}
                    compact
                    allowClear
                    ariaLabel="Quick meeting end time"
                  />
                  <select
                    value={meetingReminder}
                    onChange={(e) => setMeetingReminder(e.target.value)}
                    className="h-8 px-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] font-mono text-[11px]"
                  >
                    <option value="10">Alert 10m</option>
                    <option value="15">Alert 15m</option>
                    <option value="30">Alert 30m</option>
                    <option value="60">Alert 1h</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select
                    value={meetingMode}
                    onChange={(e) => setMeetingMode(e.target.value as MeetingMode)}
                    aria-label="Meeting mode"
                    className="h-8 px-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] text-[11px] font-semibold"
                  >
                    {MEETING_MODE_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    placeholder="Venue / Site address / Office room..."
                    value={meetingLocation}
                    onChange={(e) => setMeetingLocation(e.target.value)}
                    className="w-full h-8 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] text-[11px]"
                  />
                </div>

                <input
                  type="text"
                  placeholder="Optional meeting notes / agenda..."
                  value={meetingNotes}
                  onChange={(e) => setMeetingNotes(e.target.value)}
                  className="w-full h-8 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] text-[11px]"
                />
              </form>

              {scheduledMeetings.length > 0 && (
                <div className="pt-2 border-t border-[var(--row-divider)] space-y-1.5 max-h-36 overflow-y-auto">
                  {scheduledMeetings.slice(0, 4).map((m) => {
                    const modeMeta = getMeetingModeMeta(m.meeting_mode);
                    return (
                      <div
                        key={m.id}
                        className="px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[11px] font-semibold text-[var(--ink)] truncate">
                              {m.title}
                            </span>
                            <span className={`px-1.5 py-0.5 rounded border text-[9px] font-mono font-bold ${modeMeta.badgeClass}`}>
                              {modeMeta.label}{m.meeting_location ? ` • ${m.meeting_location}` : ''}
                            </span>
                          </div>
                          {m.notes && (
                            <div className="text-[10px] text-[var(--ink-secondary)] truncate">
                              {m.notes}
                            </div>
                          )}
                        </div>
                        <span className="text-[10px] font-mono text-sky-600 dark:text-sky-300 shrink-0 flex items-center gap-1">
                          <Clock className="w-2.5 h-2.5" />
                          {formatShortDate(m.meeting_date)}
                          {m.meeting_time ? ` ${formatMeetingTimeRange(m.meeting_time, m.end_time)}` : ''}
                        </span>
                      </div>
                    );
                  })}
                  {scheduledMeetings.length > 4 && (
                    <button
                      type="button"
                      onClick={() => jumpToSection('meetings')}
                      className="text-[11px] font-semibold text-sky-600 dark:text-sky-300 hover:underline cursor-pointer"
                    >
                      Manage all {scheduledMeetings.length} meetings &rarr;
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Quick Project Chatroom Open Button */}
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined') {
                  window.dispatchEvent(
                    new CustomEvent('archemist-open-project-chat', {
                      detail: { projectId, projectName: project.project_name },
                    })
                  );
                }
              }}
              className="w-full h-9 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:border-[var(--accent)] text-[var(--text)] font-medium flex items-center justify-center gap-2 cursor-pointer"
            >
              <MessageSquare className="w-4 h-4 text-[var(--accent)]" />
              <span>Open Live Project Chatroom</span>
            </button>
        </section>

        <section
          id="drawer-section-meetings"
          className="pt-4 border-t border-[var(--row-divider)] space-y-2 scroll-mt-3"
        >
          <div className="flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
            <Calendar className="w-3.5 h-3.5 text-sky-500" />
            <span>Meetings &amp; Updates ({scheduledMeetings.length})</span>
          </div>
          <ProjectMeetingsAndPlanPanel
            mode="meetings"
            projectId={projectId}
            projectName={project.project_name || 'Commission'}
            companyName={project.company_name || undefined}
            currentUserId={user?.id}
            currentUserName={user?.full_name || user?.email || 'Executive Leadership'}
            currentUserEmail={user?.email}
            onProjectUpdated={() => void loadScheduleData()}
          />
        </section>

        <section
          id="drawer-section-plan"
          className="pt-4 border-t border-[var(--row-divider)] space-y-2 scroll-mt-3"
        >
          <div className="flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
            <ListTodo className="w-3.5 h-3.5 text-emerald-500" />
            <span>Plan, Deadlines &amp; Team Tasks ({projectTasks.length})</span>
          </div>
          <ProjectMeetingsAndPlanPanel
            mode="plan"
            projectId={projectId}
            projectName={project.project_name || 'Commission'}
            companyName={project.company_name || undefined}
            currentUserId={user?.id}
            currentUserName={user?.full_name || user?.email || 'Executive Leadership'}
            currentUserEmail={user?.email}
            onProjectUpdated={() => void loadScheduleData()}
          />
        </section>

        <section
          id="drawer-section-comments"
          className="pt-4 border-t border-[var(--row-divider)] space-y-3 scroll-mt-3"
        >
          <div className="flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
            <Activity className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>Activity ({comments.length})</span>
          </div>
          <div className="space-y-3">
            {comments.length === 0 ? (
              <div className="py-6 text-center text-[var(--muted)] border border-dashed border-[var(--border)] rounded-lg">
                No recent activity comments yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {comments.map((msg) => (
                  <div
                    key={msg.id}
                    className="p-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--text)]">
                        {msg.sender_name || 'Member'}
                      </span>
                      <span className="font-mono text-[11px] text-[var(--muted)]">
                        {new Date(msg.created_at).toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                        })}
                      </span>
                    </div>
                    <p className="text-[var(--text)] whitespace-pre-wrap leading-relaxed">
                      {msg.content}
                    </p>
                  </div>
                ))}
              </div>
            )}

            <form onSubmit={handleSendComment} className="pt-2 flex items-center gap-2">
              <input
                type="text"
                placeholder="Write an update or @mention..."
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                className="flex-1 h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-[var(--text)]"
              />
              <button
                type="submit"
                disabled={sendingComment || !commentText.trim()}
                className="h-9 px-3 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-strong)] text-white font-medium disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5 text-white" />
                <span>Send</span>
              </button>
            </form>
          </div>
        </section>

        <section
          id="drawer-section-notes"
          className="pt-4 border-t border-[var(--row-divider)] space-y-3 scroll-mt-3"
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                <NotebookPen className="w-3.5 h-3.5 text-[var(--accent)]" />
                <span>Linked Studio Notes ({linkedNotes.length})</span>
              </span>
              <Link
                href="/notes"
                className="text-[var(--accent)] hover:underline font-medium inline-flex items-center gap-1 text-[11px]"
              >
                <span>Open Full Notes Workspace</span>
                <ExternalLink className="w-3 h-3" />
              </Link>
            </div>

            {/* Add Note Linked Directly to This Project */}
            <form
              onSubmit={handleAddProjectNote}
              className="p-3 rounded-xl border border-[var(--border)] bg-[color-mix(in_srgb,var(--canvas)_55%,var(--surface))] space-y-2"
            >
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                <input
                  type="text"
                  placeholder="Note title (e.g., Site inspection, Client decision, Material note)..."
                  value={newNoteTitle}
                  onChange={(e) => setNewNoteTitle(e.target.value)}
                  className="flex-1 min-w-0 h-8 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] text-xs focus:outline-none focus:border-[var(--accent)]"
                />
                <select
                  value={newNoteType}
                  onChange={(e) => setNewNoteType(e.target.value as NoteType)}
                  aria-label="Note type"
                  className="h-8 px-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] text-[11px] font-semibold"
                >
                  {NOTE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                <select
                  value={newNoteVisibility}
                  onChange={(e) => setNewNoteVisibility(e.target.value as NoteVisibility)}
                  aria-label="Note visibility"
                  className="h-8 px-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] text-[11px] font-semibold"
                >
                  <option value="project">Project Team</option>
                  <option value="team">Studio Team</option>
                  <option value="private">Private</option>
                </select>
              </div>
              <textarea
                rows={3}
                placeholder="Write project notes, specifications, MOM decisions, or action details here..."
                value={newNoteBody}
                onChange={(e) => setNewNoteBody(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] text-xs focus:outline-none focus:border-[var(--accent)] resize-y"
              />
              <div className="flex items-center justify-end">
                <button
                  type="submit"
                  disabled={savingNewNote || (!newNoteTitle.trim() && !newNoteBody.trim())}
                  className="h-8 px-3 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-strong)] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{savingNewNote ? 'Saving...' : 'Add Project Note'}</span>
                </button>
              </div>
            </form>

            {linkedNotes.length === 0 ? (
              <div className="py-5 text-center text-[var(--muted)] border border-dashed border-[var(--border)] rounded-lg space-y-1">
                <Paperclip className="w-4 h-4 mx-auto opacity-50" />
                <p>No notes linked to this project yet. Add one above.</p>
              </div>
            ) : (
              <div className="space-y-2">
                {linkedNotes.map((note) => {
                  const isEditingThis = editingNoteId === note.id;
                  const isSavingThis = savingNoteEditId === note.id;
                  return (
                    <div
                      key={note.id}
                      className="p-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] space-y-2"
                    >
                      {isEditingThis ? (
                        <div className="space-y-2">
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={editNoteTitle}
                              onChange={(e) => setEditNoteTitle(e.target.value)}
                              className="flex-1 h-8 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] text-xs font-semibold"
                            />
                            <select
                              value={editNoteType}
                              onChange={(e) => setEditNoteType(e.target.value as NoteType)}
                              className="h-8 px-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] text-[11px] font-semibold"
                            >
                              {NOTE_TYPES.map((t) => (
                                <option key={t} value={t}>
                                  {t}
                                </option>
                              ))}
                            </select>
                          </div>
                          <textarea
                            rows={3}
                            value={editNoteBody}
                            onChange={(e) => setEditNoteBody(e.target.value)}
                            className="w-full px-2.5 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] text-xs resize-y"
                          />
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingNoteId(null)}
                              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-[var(--muted)] hover:bg-[var(--row-divider)] cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={isSavingThis}
                              onClick={() => void handleSaveEditedNote(note.id)}
                              className="px-3 py-1 rounded-lg bg-[var(--accent)] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <Check className="w-3 h-3" />
                              <span>{isSavingThis ? 'Saving...' : 'Save Note'}</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-semibold text-xs text-[var(--text)]">
                                  {note.title || 'Untitled Note'}
                                </span>
                                {note.note_type && (
                                  <span className="px-1.5 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)] text-[10px] font-mono text-[var(--ink-secondary)]">
                                    {note.note_type}
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] font-mono text-[var(--muted)] mt-0.5">
                                {note.owner_name ? `${note.owner_name} · ` : ''}
                                {note.updated_at
                                  ? new Date(note.updated_at).toLocaleDateString('en-IN', {
                                      day: '2-digit',
                                      month: 'short',
                                      year: 'numeric',
                                    })
                                  : ''}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingNoteId(note.id);
                                  setEditNoteTitle(note.title || '');
                                  setEditNoteType(
                                    NOTE_TYPES.includes(note.note_type as NoteType)
                                      ? (note.note_type as NoteType)
                                      : 'Design'
                                  );
                                  setEditNoteBody(note.content_text || '');
                                }}
                                title="Edit note"
                                className="p-1 rounded text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteProjectNote(note.id)}
                                title="Delete note"
                                className="p-1 rounded text-[var(--muted)] hover:text-rose-500 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          {note.content_text && (
                            <p className="text-xs text-[var(--text)] whitespace-pre-wrap leading-relaxed">
                              {note.content_text}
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
        </section>
      </div>

      <TaskDetailPopupModal
        isOpen={Boolean(popupTaskId)}
        mode="daily"
        dailyTask={projectTasks.find((t) => t.id === popupTaskId) || null}
        staffList={staffList}
        projectsList={[{ id: projectId, name: project.project_name || 'Commission' }]}
        onClose={() => setPopupTaskId(null)}
        onSaveDaily={handleSaveTaskFromPopup}
        onDeleteTask={handleDeleteTaskFromPopup}
        onSubtaskAction={handlePopupSubtaskAction}
      />
    </aside>
  );
}

export default function DetailDrawer(props: DetailDrawerProps) {
  if (!props.project) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        onClick={props.onClose}
        className="fixed inset-0 bg-black/45 backdrop-blur-[2px]"
      />
      <DetailDrawerBody key={props.project.id} {...props} project={props.project} />
    </div>
  );
}
