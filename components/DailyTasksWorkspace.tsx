'use client';

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabaseClient';
import { studioToast } from '@/lib/toast';
import { DailyTask, DailyTaskStatus } from '@/app/api/tasks/daily/route';
import { isExecutiveRole } from '@/lib/projectAccess';
import TimePicker12h from '@/components/TimePicker12h';
import TaskDetailPopupModal from '@/components/TaskDetailPopupModal';
import {
  formatMeetingTimeRange,
  MEETING_MODE_OPTIONS,
  MeetingMode,
  getMeetingModeMeta,
  ProjectMeetingItem,
} from '@/lib/projectMilestones';
import MentionSuggestionPopover, {
  MentionProfileOption,
  getActiveMentionToken,
  insertMentionIntoText,
} from '@/components/MentionSuggestionPopover';
import {
  CheckCircle2,
  Circle,
  Plus,
  Trash2,
  X,
  ListTodo,
  Sparkles,
  Calendar,
  Loader2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  AlertTriangle,
  Play,
  ArrowRight,
  Clock,
  Pencil,
  Save,
  Briefcase,
  Bell,
  Maximize2,
  Minimize2,
  ExternalLink,
  Search,
  Users,
} from 'lucide-react';

export interface DailyTasksWorkspaceProps {
  variant?: 'modal' | 'page';
  isOpen?: boolean;
  onClose?: () => void;
  userName: string;
  department: string;
  roleTitle?: string | null;
  designation?: string | null;
  email?: string | null;
  userId: string;
  onTasksUpdated?: () => void;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
}

const toLocalDateKey = (d: Date): string => {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const parseLocalDateKey = (str: string): Date => {
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, m - 1, d);
};

const addDaysToKey = (dateKey: string, days: number): string => {
  const base = parseLocalDateKey(dateKey);
  base.setDate(base.getDate() + days);
  return toLocalDateKey(base);
};

const formatShortDate = (dateKey?: string | null): string => {
  if (!dateKey) return '';
  try {
    return parseLocalDateKey(dateKey).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return dateKey;
  }
};

export default function DailyTasksWorkspace({
  variant = 'modal',
  isOpen = true,
  onClose,
  userName,
  department,
  roleTitle,
  designation,
  email,
  userId,
  onTasksUpdated,
  isFullscreen = false,
  onToggleFullscreen,
}: DailyTasksWorkspaceProps) {
  const supabase = useMemo(() => createClient(), []);
  const todayKey = toLocalDateKey(new Date());

  const canViewAllTeam =
    isExecutiveRole(department, roleTitle, designation, email, userName) ||
    (department || '').toLowerCase().trim() === 'hr';

  const [selectedDate, setSelectedDate] = useState<string>(todayKey);
  const [rangeMode, setRangeMode] = useState<'day' | 'week' | 'month' | 'all'>(() =>
    variant === 'page' ? 'all' : 'day'
  );
  const [taskScope, setTaskScope] = useState<'mine' | 'all_team'>('mine');
  const [projectFilterId, setProjectFilterId] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [projectsList, setProjectsList] = useState<Array<{ id: string; name: string }>>([]);
  const [currentTasks, setCurrentTasks] = useState<DailyTask[]>([]);
  const [priorIncompleteTasks, setPriorIncompleteTasks] = useState<DailyTask[]>([]);
  const [loadingTasks, setLoadingTasks] = useState(false);
  const [filter, setFilter] = useState<'all' | 'pending' | 'wip' | 'completed'>('all');
  const [newTaskText, setNewTaskText] = useState('');
  const [newPriority, setNewPriority] = useState<'Normal' | 'High' | 'Urgent'>('Normal');
  const [newDueDate, setNewDueDate] = useState<string>('');
  const [newProjectId, setNewProjectId] = useState<string>('');
  const [newStartTime, setNewStartTime] = useState<string>('');
  const [newEndTime, setNewEndTime] = useState<string>('');
  const [newReminderMinutes, setNewReminderMinutes] = useState<string>('');
  const [newStartAsWip, setNewStartAsWip] = useState<boolean>(false);
  const [addingTask, setAddingTask] = useState(false);
  const [carryingBatch, setCarryingBatch] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [activeEditTaskId, setActiveEditTaskId] = useState<string | null>(null);
  const [taskEditForm, setTaskEditForm] = useState<{
    title: string;
    priority: 'Normal' | 'High' | 'Urgent';
    due_date: string;
    project_id: string;
    start_time: string;
    end_time: string;
    reminder_minutes: string;
  }>({
    title: '',
    priority: 'Normal',
    due_date: '',
    project_id: '',
    start_time: '',
    end_time: '',
    reminder_minutes: '',
  });
  const [savingTaskEdit, setSavingTaskEdit] = useState(false);
  const [popupTaskId, setPopupTaskId] = useState<string | null>(null);
  const [collapsedSubtasksByTaskId, setCollapsedSubtasksByTaskId] = useState<Record<string, boolean>>({});
  const [inlineSubtaskTextByTaskId, setInlineSubtaskTextByTaskId] = useState<Record<string, string>>({});
  const [inlineSubtaskAssigneeByTaskId, setInlineSubtaskAssigneeByTaskId] = useState<Record<string, string>>({});
  const [composerType, setComposerType] = useState<'task' | 'meeting' | 'sprint'>('task');
  const [newAssigneeId, setNewAssigneeId] = useState<string>('');
  const [newMeetingMode, setNewMeetingMode] = useState<MeetingMode>('in_office');
  const [newMeetingLocation, setNewMeetingLocation] = useState<string>('');
  const [newMeetingLink, setNewMeetingLink] = useState<string>('');
  const [newSprintCategory, setNewSprintCategory] = useState<'architecture' | 'site' | 'procurement' | 'approvals' | 'commercials' | 'snag'>('architecture');
  const [newSprintPoints, setNewSprintPoints] = useState<number>(3);
  const [newTaskSubtasks, setNewTaskSubtasks] = useState<Array<{ title: string; assigneeId?: string; assigneeName?: string }>>([]);
  const [newSubtaskDraftTitle, setNewSubtaskDraftTitle] = useState('');
  const [newSubtaskDraftAssigneeId, setNewSubtaskDraftAssigneeId] = useState('');
  const [editingSubtaskId, setEditingSubtaskId] = useState<string | null>(null);
  const [editingSubtaskTitle, setEditingSubtaskTitle] = useState('');
  const [subtaskBusyKey, setSubtaskBusyKey] = useState<string | null>(null);
  const [teamProfiles, setTeamProfiles] = useState<MentionProfileOption[]>([]);
  const [mentionToken, setMentionToken] = useState<{ start: number; end: number; query: string } | null>(null);
  const taskInputRef = useRef<HTMLInputElement>(null);
  const newSubtaskInputRef = useRef<HTMLInputElement>(null);
  const inlineSubtaskRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const inFlightSubtaskKeysRef = useRef<Set<string>>(new Set());
  const tempSubIdSeqRef = useRef(0);

  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => new Date());
  const calendarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    supabase
      .from('user_profiles')
      .select('id, full_name, email, department')
      .order('full_name', { ascending: true })
      .then(({ data }) => {
        if (data) setTeamProfiles(data as MentionProfileOption[]);
      });

    Promise.all([
      supabase.from('projects').select('id, project_name, name'),
      supabase.from('ceo_pipeline_projects').select('id, project_name, company_name'),
    ]).then(([p1, p2]) => {
      const seen = new Map<string, string>();
      (p1.data || []).forEach((p: { id?: string; project_name?: string | null; name?: string | null }) => {
        if (p?.id) seen.set(String(p.id), String(p.project_name || p.name || 'Project'));
      });
      (p2.data || []).forEach((cp: { id?: string; project_name?: string | null; company_name?: string | null }) => {
        const label = String(cp?.project_name || cp?.company_name || '').trim();
        if (cp?.id && label && !seen.has(String(cp.id))) {
          seen.set(String(cp.id), label);
        }
      });
      setProjectsList(
        Array.from(seen.entries())
          .map(([id, name]) => ({ id, name }))
          .sort((a, b) => a.name.localeCompare(b.name))
      );
    });
  }, [isOpen, supabase]);

  const fetchTasksForDate = useCallback(
    async (
      dateKey: string,
      targetRange: 'day' | 'week' | 'month' | 'all' = rangeMode,
      targetScope: 'mine' | 'all_team' = taskScope
    ) => {
      if (!userId) return;
      setLoadingTasks(true);
      try {
        const queryUserId = targetScope === 'all_team' && canViewAllTeam ? 'ALL' : userId;
        const res = await fetch(
          `/api/tasks/daily?userId=${encodeURIComponent(queryUserId)}&date=${encodeURIComponent(
            dateKey
          )}&range=${targetRange}&includePriorIncomplete=${
            targetRange === 'day' && dateKey === todayKey && queryUserId !== 'ALL' ? 'true' : 'false'
          }`,
          { cache: 'no-store' }
        );
        const data = await res.json();
        if (data?.success) {
          setCurrentTasks(Array.isArray(data.tasks) ? data.tasks : []);
          setPriorIncompleteTasks(
            Array.isArray(data.priorIncompleteTasks) ? data.priorIncompleteTasks : []
          );
        } else {
          setCurrentTasks([]);
          setPriorIncompleteTasks([]);
        }
      } catch (err) {
        console.warn('Unexpected error fetching daily tasks:', err);
        setCurrentTasks([]);
      } finally {
        setLoadingTasks(false);
      }
    },
    [userId, todayKey, rangeMode, taskScope, canViewAllTeam]
  );

  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setTimeout(() => {
      void fetchTasksForDate(selectedDate, rangeMode, taskScope);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [isOpen, selectedDate, rangeMode, taskScope, userId, fetchTasksForDate]);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (calendarRef.current && !calendarRef.current.contains(e.target as Node)) {
        setIsCalendarOpen(false);
      }
    };
    if (isCalendarOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
    }
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [isCalendarOpen]);

  useEffect(() => {
    if (variant !== 'modal') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isCalendarOpen) {
          setIsCalendarOpen(false);
        } else if (isOpen && onClose) {
          onClose();
        }
      }
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [variant, isOpen, isCalendarOpen, onClose]);

  if (!isOpen) return null;

  const projectScopedTasks = currentTasks.filter((t) => {
    if (projectFilterId === 'UNLINKED' && t.project_id) return false;
    if (projectFilterId !== 'ALL' && projectFilterId !== 'UNLINKED' && t.project_id !== projectFilterId) {
      return false;
    }
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      const hay = `${t.title || ''} ${t.project_name || ''} ${t.assignee_name || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const totalTasks = projectScopedTasks.length;
  const completedTasks = projectScopedTasks.filter((t) => t.is_completed).length;
  const wipTasks = projectScopedTasks.filter((t) => !t.is_completed && t.status === 'wip').length;
  const pendingOnlyTasks = projectScopedTasks.filter((t) => !t.is_completed && t.status !== 'wip').length;
  const incompleteTasks = projectScopedTasks.filter((t) => !t.is_completed);
  const progressPercent = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  const filteredTasks = projectScopedTasks.filter((t) => {
    if (filter === 'pending') return !t.is_completed && t.status !== 'wip';
    if (filter === 'wip') return !t.is_completed && t.status === 'wip';
    if (filter === 'completed') return t.is_completed;
    return true;
  });

  const handleSelectDate = (dateKey: string) => {
    setSelectedDate(dateKey);
    setIsCalendarOpen(false);
    void fetchTasksForDate(dateKey, rangeMode, taskScope);
  };

  const broadcastUpdate = () => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('archemist_tasks_updated'));
    }
    if (selectedDate === todayKey && onTasksUpdated) {
      onTasksUpdated();
    }
  };

  const handleToggleTask = async (task: DailyTask) => {
    if (actionLoadingId === task.id) return;
    const nextCompleted = !task.is_completed;
    const prevTasks = currentTasks;
    const optimisticDoneAt = nextCompleted ? new Date().toISOString() : null;

    setCurrentTasks((prev) =>
      prev.map((item) =>
        item.id === task.id
          ? {
              ...item,
              is_completed: nextCompleted,
              status: nextCompleted ? 'completed' : 'pending',
              completed_at: optimisticDoneAt,
            }
          : item
      )
    );
    setActionLoadingId(task.id);

    try {
      const res = await fetch('/api/tasks/daily', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taskId: task.id,
          is_completed: nextCompleted,
          status: nextCompleted ? 'completed' : 'pending',
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Could not update task');
      }

      if (json.task) {
        setCurrentTasks((prev) =>
          prev.map((item) =>
            item.id === task.id
              ? { ...(json.task as DailyTask), assignee_name: item.assignee_name }
              : item
          )
        );
      }

      if (nextCompleted) {
        studioToast.success('Task Completed', task.title || task.task_text || 'Task');
      }
      broadcastUpdate();
    } catch (err: unknown) {
      setCurrentTasks(prevTasks);
      studioToast.error('Action Failed', err instanceof Error ? err.message : 'Could not update task');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleToggleWip = async (task: DailyTask) => {
    if (actionLoadingId === task.id) return;
    const nextStatus = task.status === 'wip' ? 'pending' : 'wip';
    const prevTasks = currentTasks;

    setCurrentTasks((prev) =>
      prev.map((item) =>
        item.id === task.id
          ? { ...item, is_completed: false, status: nextStatus, completed_at: null }
          : item
      )
    );
    setActionLoadingId(task.id);

    try {
      const res = await fetch('/api/tasks/daily', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taskId: task.id,
          is_completed: false,
          status: nextStatus,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Could not update WIP status');
      }

      if (json.task) {
        setCurrentTasks((prev) =>
          prev.map((item) =>
            item.id === task.id
              ? { ...(json.task as DailyTask), assignee_name: item.assignee_name }
              : item
          )
        );
      }

      studioToast.info(
        nextStatus === 'wip' ? 'Marked Work In Progress (WIP)' : 'Moved Back to Pending',
        task.title || task.task_text || 'Task'
      );
      broadcastUpdate();
    } catch (err: unknown) {
      setCurrentTasks(prevTasks);
      studioToast.error('Update Failed', err instanceof Error ? err.message : 'Could not set WIP');
    } finally {
      setActionLoadingId(null);
    }
  };

  const carryTargetDate = selectedDate < todayKey ? todayKey : addDaysToKey(selectedDate, 1);
  const carryTargetLabel = selectedDate < todayKey ? 'Today' : 'Tomorrow';

  const handleCarryForwardTasks = async (tasksToCarry: DailyTask[], targetDate: string, markWip?: boolean) => {
    const eligible = tasksToCarry.filter((t) => !t.is_completed);
    if (!userId || eligible.length === 0) return;

    if (eligible.length === 1) {
      setActionLoadingId(eligible[0].id);
    } else {
      setCarryingBatch(true);
    }

    try {
      const res = await fetch('/api/tasks/daily', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'carry_forward',
          userId,
          taskIds: eligible.map((t) => t.id),
          targetDate,
          markWip: Boolean(markWip),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Failed to carry forward tasks');
      }

      if (json.carriedCount > 0) {
        studioToast.success(
          `Carried Forward (${json.carriedCount}) → ${formatShortDate(targetDate)}`,
          markWip
            ? 'Marked as Work In Progress (WIP) on the target day.'
            : 'Preserved WIP status & deadlines on the target schedule.'
        );
      } else {
        studioToast.info('Already Scheduled', `Task(s) are already present on ${formatShortDate(targetDate)}.`);
      }

      await fetchTasksForDate(selectedDate, rangeMode, taskScope);
      broadcastUpdate();
    } catch (err: unknown) {
      studioToast.error('Carry Forward Failed', err instanceof Error ? err.message : 'Could not carry tasks');
    } finally {
      setActionLoadingId(null);
      setCarryingBatch(false);
    }
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskText.trim() || !userId) return;
    if (newStartTime && newEndTime && newEndTime < newStartTime) {
      studioToast.error('Invalid Time Range', 'End time (B) cannot be earlier than start time (A).');
      return;
    }

    const pickedProject = projectsList.find((p) => p.id === newProjectId) || null;
    if (composerType === 'sprint' && !pickedProject) {
      studioToast.error('Project Required', 'Select a project to create a Sprint Task.');
      return;
    }

    const targetAssignee = teamProfiles.find((p) => p.id === (newAssigneeId || userId)) || null;
    const effectiveUserId = targetAssignee?.id || userId;
    const combinedNewSubtasks = newSubtaskDraftTitle.trim()
      ? [
          ...newTaskSubtasks,
          {
            title: newSubtaskDraftTitle.trim(),
            assigneeId: newSubtaskDraftAssigneeId || undefined,
            assigneeName:
              teamProfiles.find((p) => p.id === newSubtaskDraftAssigneeId)?.full_name || undefined,
          },
        ]
      : newTaskSubtasks;

    setAddingTask(true);
    try {
      const taskText = newTaskText.trim();

      if (composerType === 'sprint' && pickedProject) {
        const scrumRes = await fetch(`/api/projects/${pickedProject.id}/scrum`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'create_task',
            task: {
              title: taskText,
              priority: newPriority.toLowerCase(),
              status: newStartAsWip ? 'in_progress' : 'todo',
              assigneeName: targetAssignee?.full_name || userName || undefined,
              category: newSprintCategory,
              storyPoints: newSprintPoints,
              dueDate: newDueDate || undefined,
              startTime: newStartTime || undefined,
              endTime: newEndTime || undefined,
              subtasks: combinedNewSubtasks,
            },
          }),
        });
        const scrumJson = await scrumRes.json();
        if (!scrumRes.ok || !scrumJson?.success) {
          throw new Error(scrumJson?.error || 'Could not create sprint task');
        }
        studioToast.success('Sprint Task Created', `${taskText} • ${pickedProject.name}`);
      } else if (composerType === 'meeting' && pickedProject) {
        const existingRes = await fetch(`/api/project-details?projectId=${encodeURIComponent(pickedProject.id)}`);
        const existingJson = await existingRes.json().catch(() => ({}));
        const existingMeetings: ProjectMeetingItem[] = Array.isArray(existingJson?.details?.scheduled_meetings)
          ? existingJson.details.scheduled_meetings
          : [];
        const newMeeting: ProjectMeetingItem = {
          id: `mtg-${Date.now()}`,
          title: taskText,
          meeting_date: selectedDate,
          meeting_time: newStartTime || '10:00',
          end_time: newEndTime || null,
          reminder_minutes: newReminderMinutes ? Number(newReminderMinutes) : 15,
          meeting_mode: newMeetingMode,
          meeting_location: newMeetingLocation.trim() || null,
          meeting_link: newMeetingLink.trim() || null,
          notes: newMeetingLocation.trim() || null,
          created_by_id: userId,
          created_by_name: userName || 'Studio Member',
          created_at: new Date().toISOString(),
        };
        const saveRes = await fetch('/api/project-details', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId: pickedProject.id,
            updatedBy: userName || 'Studio Member',
            details: {
              project_name: pickedProject.name,
              scheduled_meetings: [newMeeting, ...existingMeetings],
            },
          }),
        });
        const saveJson = await saveRes.json();
        if (!saveRes.ok || !saveJson?.success) {
          throw new Error(saveJson?.error || 'Could not schedule project meeting');
        }
        window.dispatchEvent(new Event('archemist_calendar_updated'));
        studioToast.success('Meeting Scheduled', `${taskText} • ${getMeetingModeMeta(newMeetingMode).label}`);
      } else {
        const formattedTitle =
          composerType === 'meeting'
            ? `[Meeting • ${getMeetingModeMeta(newMeetingMode).label}${newMeetingLocation.trim() ? ` @ ${newMeetingLocation.trim()}` : ''}] ${taskText}`
            : taskText;
        const res = await fetch('/api/tasks/daily', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId: effectiveUserId,
            task_date: selectedDate,
            start_date: selectedDate,
            due_date: newDueDate || null,
            start_time: newStartTime || null,
            end_time: newEndTime || null,
            reminder_minutes: newReminderMinutes ? Number(newReminderMinutes) : null,
            project_id: pickedProject?.id || null,
            project_name: pickedProject?.name || null,
            status: newStartAsWip ? 'wip' : 'pending',
            title: formattedTitle,
            priority: newPriority,
            senderId: userId,
            senderName: userName || 'Studio Colleague',
            linkUrl: pickedProject ? `/projects/${pickedProject.id}` : '/tasks',
          }),
        });
        const json = await res.json();
        if (!res.ok || !json?.success) {
          throw new Error(json?.error || 'Database error');
        }

        if (json.task?.id && combinedNewSubtasks.length > 0) {
          for (const sub of combinedNewSubtasks) {
            await fetch('/api/tasks/daily', {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                taskId: json.task.id,
                subtaskAction: 'add',
                subtaskTitle: sub.title,
                subtaskAssigneeId: sub.assigneeId || undefined,
                subtaskAssigneeName: sub.assigneeName || undefined,
                actorId: userId,
                actorName: userName || undefined,
              }),
            });
          }
        }

        let mentionMsg = formattedTitle;
        if (json?.mentionResult?.notifiedCount > 0) {
          mentionMsg = `${formattedTitle} • Mentioned: ${(json.mentionResult.notifiedNames || []).join(', ')}`;
        }

        studioToast.success(
          composerType === 'meeting'
            ? 'Meeting Logged'
            : newStartAsWip
              ? 'WIP Task Added'
              : 'Daily Task Added',
          mentionMsg
        );
      }

      setNewTaskText('');
      setNewDueDate('');
      setNewStartTime('');
      setNewEndTime('');
      setNewReminderMinutes('');
      setNewStartAsWip(false);
      setNewAssigneeId('');
      setNewMeetingLocation('');
      setNewMeetingLink('');
      setNewTaskSubtasks([]);
      setNewSubtaskDraftTitle('');
      setNewSubtaskDraftAssigneeId('');
      setMentionToken(null);
      await fetchTasksForDate(selectedDate, rangeMode, taskScope);
      broadcastUpdate();
    } catch (err: unknown) {
      studioToast.error('Failed to Add Entry', err instanceof Error ? err.message : 'Database error');
    } finally {
      setAddingTask(false);
    }
  };

  const toggleTaskPanel = (task: DailyTask) => {
    if (activeEditTaskId === task.id) {
      setActiveEditTaskId(null);
      setEditingSubtaskId(null);
      return;
    }
    setActiveEditTaskId(task.id);
    setEditingSubtaskId(null);
    setTaskEditForm({
      title: task.title || task.task_text || '',
      priority: task.priority === 'High' || task.priority === 'Urgent' ? task.priority : 'Normal',
      due_date: task.due_date || '',
      project_id: task.project_id || '',
      start_time: task.start_time || '',
      end_time: task.end_time || '',
      reminder_minutes:
        task.reminder_minutes !== null && task.reminder_minutes !== undefined
          ? String(task.reminder_minutes)
          : '',
    });
    setCollapsedSubtasksByTaskId((prev) => ({ ...prev, [task.id]: false }));
  };

  const handleSaveTaskEdits = async (taskId: string) => {
    const cleanTitle = taskEditForm.title.trim();
    if (!cleanTitle) {
      studioToast.error('Invalid Title', 'Task title cannot be empty.');
      return;
    }
    if (taskEditForm.start_time && taskEditForm.end_time && taskEditForm.end_time < taskEditForm.start_time) {
      studioToast.error('Invalid Time Range', 'End time (B) cannot be earlier than start time (A).');
      return;
    }
    setSavingTaskEdit(true);
    try {
      const pickedProject = projectsList.find((p) => p.id === taskEditForm.project_id) || null;
      const res = await fetch('/api/tasks/daily', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taskId,
          title: cleanTitle,
          priority: taskEditForm.priority,
          due_date: taskEditForm.due_date || null,
          project_id: pickedProject?.id || null,
          project_name: pickedProject?.name || null,
          start_time: taskEditForm.start_time || null,
          end_time: taskEditForm.end_time || null,
          reminder_minutes: taskEditForm.reminder_minutes ? Number(taskEditForm.reminder_minutes) : null,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Could not update task');
      }
      if (json.task) {
        setCurrentTasks((prev) =>
          prev.map((item) =>
            item.id === taskId ? { ...(json.task as DailyTask), assignee_name: item.assignee_name } : item
          )
        );
      }
      studioToast.success('Task Updated', cleanTitle);
      broadcastUpdate();
    } catch (err: unknown) {
      studioToast.error('Update Failed', err instanceof Error ? err.message : 'Could not update task');
    } finally {
      setSavingTaskEdit(false);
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
        actorId: userId,
        actorName: userName || undefined,
      }),
    });
    const json = await res.json();
    if (!res.ok || !json?.success) {
      throw new Error(json?.error || 'Could not update task');
    }
    const assignedProfile = updates.userId
      ? teamProfiles.find((p) => p.id === updates.userId)
      : undefined;
    if (json.task) {
      setCurrentTasks((prev) =>
        prev.map((item) =>
          item.id === taskId
            ? {
                ...(json.task as DailyTask),
                assignee_name: assignedProfile?.full_name || item.assignee_name,
              }
            : item
        )
      );
    }
    studioToast.success('Task Saved', updates.title);
    broadcastUpdate();
  };

  const handleSubtaskAction = async (
    taskId: string,
    subtaskAction: 'add' | 'toggle' | 'edit' | 'assign' | 'delete',
    opts?: {
      subtaskId?: string;
      subtaskTitle?: string;
      subtaskAssigneeId?: string | null;
      subtaskAssigneeName?: string | null;
    }
  ) => {
    const cleanTitle = String(opts?.subtaskTitle || '').trim();
    if ((subtaskAction === 'add' || subtaskAction === 'edit') && !cleanTitle) return;

    const busyKey = `${taskId}:${subtaskAction}:${opts?.subtaskId || 'new'}`;
    if (inFlightSubtaskKeysRef.current.has(busyKey)) return;
    inFlightSubtaskKeysRef.current.add(busyKey);
    setSubtaskBusyKey(busyKey);

    const prevTasks = currentTasks;
    tempSubIdSeqRef.current += 1;
    const tempSubId = `temp-sub-${tempSubIdSeqRef.current}`;

    if (subtaskAction === 'add') {
      const pickedSubAssignee = opts?.subtaskAssigneeId
        ? teamProfiles.find((p) => p.id === opts.subtaskAssigneeId)
        : null;
      const resolvedAssigneeId = opts?.subtaskAssigneeId ?? pickedSubAssignee?.id ?? null;
      const resolvedAssigneeName = opts?.subtaskAssigneeName ?? pickedSubAssignee?.full_name ?? null;
      setInlineSubtaskTextByTaskId((prev) => ({ ...prev, [taskId]: '' }));
      setCollapsedSubtasksByTaskId((prev) => ({ ...prev, [taskId]: false }));
      setCurrentTasks((prev) =>
        prev.map((t) =>
          t.id === taskId
            ? {
                ...t,
                subtasks: [
                  ...(Array.isArray(t.subtasks) ? t.subtasks : []),
                  {
                    id: tempSubId,
                    title: cleanTitle,
                    is_completed: false,
                    assignee_id: resolvedAssigneeId,
                    assignee_name: resolvedAssigneeName,
                    created_at: new Date().toISOString(),
                    completed_at: null,
                  },
                ],
              }
            : t
        )
      );
    } else if (subtaskAction === 'toggle' && opts?.subtaskId) {
      setCurrentTasks((prev) =>
        prev.map((t) =>
          t.id === taskId
            ? {
                ...t,
                subtasks: (t.subtasks || []).map((s) =>
                  s.id === opts.subtaskId
                    ? {
                        ...s,
                        is_completed: !s.is_completed,
                        completed_at: !s.is_completed ? new Date().toISOString() : null,
                      }
                    : s
                ),
              }
            : t
        )
      );
    } else if (subtaskAction === 'edit' && opts?.subtaskId) {
      setEditingSubtaskId(null);
      setEditingSubtaskTitle('');
      setCurrentTasks((prev) =>
        prev.map((t) =>
          t.id === taskId
            ? {
                ...t,
                subtasks: (t.subtasks || []).map((s) =>
                  s.id === opts.subtaskId ? { ...s, title: cleanTitle } : s
                ),
              }
            : t
        )
      );
    } else if (subtaskAction === 'assign' && opts?.subtaskId) {
      setCurrentTasks((prev) =>
        prev.map((t) =>
          t.id === taskId
            ? {
                ...t,
                subtasks: (t.subtasks || []).map((s) =>
                  s.id === opts.subtaskId
                    ? {
                        ...s,
                        assignee_id: opts.subtaskAssigneeId ?? null,
                        assignee_name: opts.subtaskAssigneeName ?? null,
                      }
                    : s
                ),
              }
            : t
        )
      );
    } else if (subtaskAction === 'delete' && opts?.subtaskId) {
      setCurrentTasks((prev) =>
        prev.map((t) =>
          t.id === taskId
            ? {
                ...t,
                subtasks: (t.subtasks || []).filter((s) => s.id !== opts.subtaskId),
              }
            : t
        )
      );
    }

    try {
      const pickedSubAssignee = opts?.subtaskAssigneeId
        ? teamProfiles.find((p) => p.id === opts.subtaskAssigneeId)
        : null;
      const res = await fetch('/api/tasks/daily', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taskId,
          subtaskAction,
          subtaskId: opts?.subtaskId,
          subtaskTitle: cleanTitle || undefined,
          subtaskAssigneeId:
            opts?.subtaskAssigneeId !== undefined ? opts.subtaskAssigneeId : undefined,
          subtaskAssigneeName:
            opts?.subtaskAssigneeName !== undefined
              ? opts.subtaskAssigneeName
              : pickedSubAssignee?.full_name,
          actorId: userId,
          actorName: userName || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Could not update subtask');
      }
      if (json.task) {
        setCurrentTasks((prev) =>
          prev.map((t) =>
            t.id === taskId ? { ...(json.task as DailyTask), assignee_name: t.assignee_name } : t
          )
        );
      }
      broadcastUpdate();
    } catch (err: unknown) {
      setCurrentTasks(prevTasks);
      if (subtaskAction === 'add') {
        setInlineSubtaskTextByTaskId((prev) => ({ ...prev, [taskId]: cleanTitle }));
      }
      studioToast.error('Subtask Error', err instanceof Error ? err.message : 'Could not update subtask');
    } finally {
      inFlightSubtaskKeysRef.current.delete(busyKey);
      setSubtaskBusyKey(null);
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    setActionLoadingId(taskId);
    try {
      const res = await fetch(`/api/tasks/daily?taskId=${encodeURIComponent(taskId)}`, {
        method: 'DELETE',
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Error deleting task');
      }

      studioToast.info('Task Removed', 'Daily task item was cleared.');
      await fetchTasksForDate(selectedDate, rangeMode, taskScope);
      broadcastUpdate();
    } catch (err: unknown) {
      studioToast.error('Delete Failed', err instanceof Error ? err.message : 'Error deleting task');
    } finally {
      setActionLoadingId(null);
    }
  };

  const getPriorityBadgeClass = (priority: DailyTask['priority'] | string) => {
    switch ((priority || '').toLowerCase()) {
      case 'critical':
      case 'urgent':
        return 'bg-rose-500/15 text-rose-700 dark:text-rose-200 border-rose-500/35';
      case 'high':
        return 'bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-500/35';
      default:
        return 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-emerald-500/30';
    }
  };

  const generateCalendarDays = () => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstDayOfWeek = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const daysInPrevMonth = new Date(year, month, 0).getDate();

    const days: { dateKey: string; dayNumber: number; isCurrentMonth: boolean }[] = [];
    for (let i = firstDayOfWeek - 1; i >= 0; i--) {
      days.push({
        dateKey: toLocalDateKey(new Date(year, month - 1, daysInPrevMonth - i)),
        dayNumber: daysInPrevMonth - i,
        isCurrentMonth: false,
      });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      days.push({
        dateKey: toLocalDateKey(new Date(year, month, d)),
        dayNumber: d,
        isCurrentMonth: true,
      });
    }
    const totalSlots = days.length <= 35 ? 35 : 42;
    for (let d = 1; d <= totalSlots - days.length; d++) {
      days.push({
        dateKey: toLocalDateKey(new Date(year, month + 1, d)),
        dayNumber: d,
        isCurrentMonth: false,
      });
    }
    return days;
  };

  const calendarDays = generateCalendarDays();
  const formattedSelectedDate = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(parseLocalDateKey(selectedDate));
  const isSelectedDateToday = selectedDate === todayKey;

  return (
    <div
      className={
        variant === 'page'
          ? 'w-full min-h-[calc(100dvh-3.75rem)] flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100'
          : `bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100 transition-all ${
              isFullscreen
                ? 'w-full h-full max-w-none max-h-none rounded-none'
                : 'rounded-3xl w-full max-w-3xl max-h-[92dvh] animate-in zoom-in-95 duration-150'
            }`
      }
    >
      {/* Header — Clean High-Contrast Architectural Slate */}
      <div className="px-5 sm:px-6 py-4 bg-slate-900 dark:bg-slate-900/95 text-slate-100 flex flex-wrap items-center justify-between gap-3 shrink-0 border-b border-slate-800">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-sky-500/20 border border-sky-400/35 text-sky-300 flex items-center justify-center shrink-0">
            <ListTodo className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="font-bold text-base sm:text-lg text-white">
                Daily Tasks &amp; Execution Checklist
              </h1>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-slate-800 text-sky-300 border border-slate-700 uppercase">
                {department.replace('_', ' ')}
              </span>
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-300 mt-1 flex-wrap relative" ref={calendarRef}>
              <button
                type="button"
                onClick={() => {
                  setCalendarMonth(parseLocalDateKey(selectedDate));
                  setIsCalendarOpen(!isCalendarOpen);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 transition-colors cursor-pointer"
                title="Click to pick date"
              >
                <Calendar className="w-3.5 h-3.5 text-sky-400" />
                <span className="font-semibold">{formattedSelectedDate}</span>
                <ChevronDown
                  className={`w-3 h-3 text-slate-400 transition-transform ${
                    isCalendarOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {!isSelectedDateToday && (
                <button
                  type="button"
                  onClick={() => handleSelectDate(todayKey)}
                  className="px-2 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 border border-sky-400/30 text-[11px] font-mono font-bold cursor-pointer"
                >
                  Today
                </button>
              )}

              <span className="text-slate-500">&bull;</span>
              <span className="font-medium text-slate-300">{userName}</span>

              {/* Range Switcher: Day | Week | Month | All Tasks */}
              <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-950/70 border border-slate-700/80 ml-1">
                {(
                  [
                    { id: 'day', label: 'Day' },
                    { id: 'week', label: 'Week' },
                    { id: 'month', label: 'Month' },
                    { id: 'all', label: 'All Tasks' },
                  ] as const
                ).map((rm) => (
                  <button
                    key={rm.id}
                    type="button"
                    onClick={() => setRangeMode(rm.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                      rangeMode === rm.id
                        ? 'bg-sky-500 text-slate-950 shadow-xs'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {rm.label}
                  </button>
                ))}
              </div>

              {canViewAllTeam && (
                <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-950/70 border border-slate-700/80">
                  {(
                    [
                      { id: 'mine', label: 'My Tasks' },
                      { id: 'all_team', label: 'Team Tasks' },
                    ] as const
                  ).map((sc) => (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => setTaskScope(sc.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-all ${
                        taskScope === sc.id
                          ? 'bg-emerald-500 text-slate-950 shadow-xs'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {sc.id === 'all_team' && <Users className="w-3 h-3" />}
                      <span>{sc.label}</span>
                    </button>
                  ))}
                </div>
              )}

              {isCalendarOpen && (
                <div className="absolute top-full left-0 mt-2 z-50 bg-slate-900 border border-slate-700 rounded-2xl p-3.5 shadow-2xl w-72 text-slate-100">
                  <div className="flex items-center justify-between mb-2.5 pb-2 border-b border-slate-800">
                    <button
                      type="button"
                      onClick={() =>
                        setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1))
                      }
                      className="p-1 rounded-lg hover:bg-slate-800 text-slate-200 cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4 text-sky-400" />
                    </button>
                    <span className="font-bold text-xs text-white">
                      {calendarMonth.toLocaleString('en-US', { month: 'long', year: 'numeric' })}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1))
                      }
                      className="p-1 rounded-lg hover:bg-slate-800 text-slate-200 cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4 text-sky-400" />
                    </button>
                  </div>
                  <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-slate-400 mb-1">
                    <span>Su</span><span>Mo</span><span>Tu</span><span>We</span><span>Th</span><span>Fr</span><span>Sa</span>
                  </div>
                  <div className="grid grid-cols-7 gap-1">
                    {calendarDays.map((item, idx) => {
                      const isSelected = item.dateKey === selectedDate;
                      const isToday = item.dateKey === todayKey;
                      return (
                        <button
                          key={idx}
                          type="button"
                          disabled={!item.isCurrentMonth}
                          onClick={() => item.isCurrentMonth && handleSelectDate(item.dateKey)}
                          className={`h-7 rounded-lg flex items-center justify-center font-mono text-[11px] transition-all cursor-pointer ${
                            !item.isCurrentMonth
                              ? 'text-slate-600 cursor-default'
                              : isSelected
                              ? 'bg-sky-500 text-slate-950 font-black'
                              : isToday
                              ? 'bg-slate-800 text-sky-300 font-bold border border-sky-400/50'
                              : 'hover:bg-slate-800 text-slate-200'
                          }`}
                        >
                          {item.dayNumber}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {variant === 'modal' && (
            <>
              <Link
                href="/tasks"
                onClick={onClose}
                className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-bold inline-flex items-center gap-1"
                title="Open Daily Tasks in dedicated full page (/tasks)"
              >
                <ExternalLink className="w-3.5 h-3.5 text-sky-400" />
                <span className="hidden sm:inline">Open Full Page</span>
              </Link>
              {onToggleFullscreen && (
                <button
                  type="button"
                  onClick={onToggleFullscreen}
                  className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer"
                  title={isFullscreen ? 'Exit Fullscreen' : 'Expand Fullscreen'}
                >
                  {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>
              )}
            </>
          )}
          {variant === 'modal' && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl hover:bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
              title="Close"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {/* Progress Tracker Card */}
      <div className="px-5 sm:px-6 py-3 bg-slate-100/80 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 shrink-0">
        <div className="flex items-center justify-between text-xs mb-2 flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-900 dark:text-white">
              {rangeMode === 'all'
                ? 'All Tasks Progress:'
                : rangeMode === 'week'
                ? 'Week Progress:'
                : rangeMode === 'month'
                ? 'Month Progress:'
                : isSelectedDateToday
                ? "Today's Goal Progress:"
                : "Day's Goal Progress:"}
            </span>
            <span className="font-mono text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              {completedTasks} Done &bull; {wipTasks} WIP &bull; {totalTasks} Total
            </span>
          </div>

          <div className="flex items-center gap-2">
            {incompleteTasks.length > 0 && taskScope === 'mine' && (
              <button
                type="button"
                disabled={carryingBatch}
                onClick={() => void handleCarryForwardTasks(incompleteTasks, carryTargetDate)}
                className="px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                {carryingBatch ? <Loader2 className="w-3 h-3 animate-spin" /> : <ArrowRight className="w-3 h-3" />}
                <span>Carry Incomplete ({incompleteTasks.length}) &rarr; {carryTargetLabel}</span>
              </button>
            )}
            <span className="font-mono font-extrabold text-slate-900 dark:text-white">{progressPercent}%</span>
          </div>
        </div>

        <div className="w-full bg-slate-200 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
          <div
            className="bg-gradient-to-r from-sky-500 to-emerald-500 h-full rounded-full transition-all duration-300"
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        {progressPercent === 100 && totalTasks > 0 && (
          <div className="mt-2 px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-emerald-500 shrink-0" />
            <span>Outstanding! All visible tasks are completed.</span>
          </div>
        )}
      </div>

      {/* Unfinished Backlog Banner (when on Day mode with prior incomplete tasks) */}
      {rangeMode === 'day' && isSelectedDateToday && priorIncompleteTasks.length > 0 && (
        <div className="px-5 sm:px-6 py-2.5 bg-sky-500/10 border-b border-sky-500/25 flex flex-wrap items-center justify-between gap-2 text-xs text-sky-900 dark:text-sky-200 shrink-0">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-sky-500 shrink-0" />
            <span>
              You have <strong>{priorIncompleteTasks.length} unfinished task(s)</strong> from previous days.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setRangeMode('all')}
              className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-sky-700 dark:text-sky-200 border border-sky-400/40 text-[11px] font-bold cursor-pointer"
            >
              Show All Tasks
            </button>
            <button
              type="button"
              disabled={carryingBatch}
              onClick={() => void handleCarryForwardTasks(priorIncompleteTasks, todayKey, true)}
              className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <ArrowRight className="w-3 h-3" />
              <span>Carry All to Today (WIP)</span>
            </button>
          </div>
        </div>
      )}

      {/* Policy Advisory Strip — Crisp Readable Reminder Badge */}
      <div className="px-5 sm:px-6 py-2 bg-amber-500/10 border-b border-amber-500/25 flex items-center justify-between gap-3 text-[11px] text-amber-900 dark:text-amber-200 shrink-0">
        <div className="flex items-center gap-2">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          <span>
            Mark ongoing work as <strong>WIP</strong> or switch to <strong>All Tasks</strong> to review your full backlog across all dates.
          </span>
        </div>
        {totalTasks === 0 && isSelectedDateToday && (
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-extrabold bg-amber-500/25 text-amber-950 dark:text-amber-100 border border-amber-500/45 shrink-0 uppercase">
            Reminder
          </span>
        )}
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 sm:px-6 py-2.5 bg-white dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 shrink-0 text-xs">
        <div className="flex items-center gap-1.5 flex-wrap">
          {[
            { id: 'all', label: `All (${totalTasks})` },
            { id: 'pending', label: `Pending (${pendingOnlyTasks})` },
            { id: 'wip', label: `WIP (${wipTasks})` },
            { id: 'completed', label: `Completed (${completedTasks})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id as 'all' | 'pending' | 'wip' | 'completed')}
              className={`px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                filter === tab.id
                  ? tab.id === 'wip'
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tasks..."
              className="pl-7 pr-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-[11px] font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500 w-36 sm:w-44"
            />
          </div>

          <select
            value={projectFilterId}
            onChange={(e) => setProjectFilterId(e.target.value)}
            aria-label="Filter by project"
            className="max-w-[175px] px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-[11px] font-semibold text-slate-900 dark:text-slate-100 focus:outline-none cursor-pointer truncate"
          >
            <option value="ALL">All Projects</option>
            <option value="UNLINKED">General / No Project</option>
            {projectsList.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => void fetchTasksForDate(selectedDate, rangeMode, taskScope)}
            disabled={loadingTasks}
            className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${loadingTasks ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Task List Body */}
      <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-2.5">
        {loadingTasks ? (
          <div className="text-center py-12 space-y-2">
            <Loader2 className="w-6 h-6 animate-spin text-sky-500 mx-auto" />
            <p className="text-xs font-bold text-slate-500 dark:text-slate-400">Loading tasks...</p>
          </div>
        ) : filteredTasks.length === 0 ? (
          <div className="text-center py-12 space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-500 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6 text-emerald-500" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                {totalTasks === 0
                  ? `No tasks found for ${rangeMode === 'day' ? formatShortDate(selectedDate) : rangeMode} view.`
                  : filter === 'wip'
                  ? 'No tasks currently marked WIP.'
                  : filter === 'completed'
                  ? 'No completed tasks yet.'
                  : 'All matching tasks are completed!'}
              </p>
              {rangeMode !== 'all' && (
                <button
                  type="button"
                  onClick={() => setRangeMode('all')}
                  className="text-xs font-bold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                >
                  Switch to All Tasks view to see tasks across every date &rarr;
                </button>
              )}
            </div>
          </div>
        ) : (
          filteredTasks.map((task) => {
            const isWip = !task.is_completed && task.status === 'wip';
            const isOverdue = Boolean(!task.is_completed && task.due_date && task.due_date < todayKey);
            const subtasks = Array.isArray(task.subtasks) ? task.subtasks : [];
            const completedSubCount = subtasks.filter((s) => s.is_completed).length;
            const isTaskOpen = activeEditTaskId === task.id;
            const isSubtasksCollapsed = Boolean(collapsedSubtasksByTaskId[task.id]);

            return (
              <div
                key={task.id}
                className={`p-3.5 rounded-2xl border transition-all space-y-2.5 ${
                  isTaskOpen
                    ? 'bg-slate-50 dark:bg-slate-900 border-sky-500 ring-1 ring-sky-500/30 shadow-sm'
                    : task.is_completed
                    ? 'bg-slate-50/70 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800 opacity-80'
                    : isWip
                    ? 'bg-sky-500/10 border-sky-500/35'
                    : 'bg-white dark:bg-slate-900/75 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 flex-1 min-w-0">
                    <button
                      type="button"
                      onClick={() => void handleToggleTask(task)}
                      className="mt-0.5 cursor-pointer hover:scale-110 transition-transform shrink-0"
                    >
                      {task.is_completed ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                      ) : (
                        <Circle className={`w-5 h-5 ${isWip ? 'text-sky-500' : 'text-slate-400 hover:text-emerald-500'}`} />
                      )}
                    </button>

                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => setPopupTaskId(task.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setPopupTaskId(task.id);
                        }
                      }}
                      className="space-y-1.5 flex-1 min-w-0 cursor-pointer group/task text-left"
                    >
                      <div className="flex items-center gap-2">
                        <p
                          className={`text-xs sm:text-[13px] font-bold break-words ${
                            task.is_completed
                              ? 'line-through text-slate-400 dark:text-slate-500'
                              : 'text-slate-900 dark:text-white group-hover/task:underline decoration-sky-400'
                          }`}
                        >
                          {task.title || task.task_text}
                        </p>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleTaskPanel(task);
                          }}
                          title="Toggle quick inline edit"
                          className="p-0.5 rounded text-slate-400 hover:text-sky-500 opacity-0 group-hover/task:opacity-100 shrink-0 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold uppercase border ${getPriorityBadgeClass(task.priority)}`}>
                          {task.priority}
                        </span>

                        {task.assignee_name && taskScope === 'all_team' && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-violet-500/15 text-violet-800 dark:text-violet-200 border border-violet-500/30">
                            {task.assignee_name}
                          </span>
                        )}

                        {task.project_name && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-slate-200/70 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-700 inline-flex items-center gap-1">
                            <Briefcase className="w-2.5 h-2.5 text-sky-500" />
                            {task.project_name}
                          </span>
                        )}

                        {rangeMode !== 'day' && task.task_date && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-indigo-500/15 text-indigo-800 dark:text-indigo-200 border border-indigo-500/30">
                            {formatShortDate(task.task_date)}
                          </span>
                        )}

                        {(task.start_time || task.end_time) && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-sky-500/15 text-sky-900 dark:text-sky-200 border border-sky-500/30 inline-flex items-center gap-1">
                            <Clock className="w-2.5 h-2.5 text-sky-500" />
                            {formatMeetingTimeRange(task.start_time, task.end_time)}
                          </span>
                        )}

                        {task.reminder_minutes !== null && task.reminder_minutes !== undefined && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-amber-500/15 text-amber-900 dark:text-amber-200 border border-amber-500/35 inline-flex items-center gap-1">
                            <Bell className="w-2.5 h-2.5" />
                            {task.reminder_minutes === 0 ? 'At start' : `${task.reminder_minutes}m`}
                          </span>
                        )}

                        {isWip && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold uppercase bg-sky-600 text-white">
                            WIP
                          </span>
                        )}

                        {subtasks.length > 0 && (
                          <span
                            onClick={(e) => {
                              e.stopPropagation();
                              setCollapsedSubtasksByTaskId((prev) => ({
                                ...prev,
                                [task.id]: !prev[task.id],
                              }));
                            }}
                            className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300 cursor-pointer inline-flex items-center gap-1"
                          >
                            <span>Subtasks {completedSubCount}/{subtasks.length}</span>
                            <ChevronDown className={`w-2.5 h-2.5 transition-transform ${isSubtasksCollapsed ? '-rotate-90' : ''}`} />
                          </span>
                        )}

                        {task.due_date && (
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold border ${
                              isOverdue
                                ? 'bg-rose-500/15 text-rose-700 dark:text-rose-200 border-rose-500/35'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                            }`}
                          >
                            Due {formatShortDate(task.due_date)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {!task.is_completed && (
                      <>
                        <button
                          type="button"
                          disabled={actionLoadingId === task.id}
                          onClick={() => void handleToggleWip(task)}
                          className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-all cursor-pointer flex items-center gap-1 disabled:opacity-50 ${
                            isWip
                              ? 'bg-sky-600 text-white border-sky-600'
                              : 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/30 hover:bg-sky-500/20'
                          }`}
                        >
                          <Play className="w-2.5 h-2.5 fill-current" />
                          <span>{isWip ? 'WIP' : 'Set WIP'}</span>
                        </button>

                        <button
                          type="button"
                          disabled={actionLoadingId === task.id}
                          onClick={() => void handleCarryForwardTasks([task], carryTargetDate)}
                          className="px-2 py-1 rounded-lg text-[10px] font-bold border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <ArrowRight className="w-2.5 h-2.5" />
                          <span className="hidden sm:inline">{carryTargetLabel}</span>
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      disabled={actionLoadingId === task.id}
                      onClick={() => handleDeleteTask(task.id)}
                      className="text-slate-400 hover:text-rose-500 p-1.5 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                      title="Delete task"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {isTaskOpen && (
                  <div className="ml-7 pl-3 border-l-2 border-sky-500/40 bg-slate-50 dark:bg-slate-950/70 rounded-xl p-3 border border-slate-200 dark:border-slate-800 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-mono font-bold uppercase text-slate-500 dark:text-slate-400">
                        Edit Task Details
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveEditTaskId(null)}
                        className="text-[10px] font-bold text-slate-400 hover:text-slate-200 cursor-pointer"
                      >
                        Close &times;
                      </button>
                    </div>

                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                      <input
                        type="text"
                        value={taskEditForm.title}
                        onChange={(e) => setTaskEditForm((prev) => ({ ...prev, title: e.target.value }))}
                        className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-white"
                      />
                      <select
                        value={taskEditForm.priority}
                        onChange={(e) =>
                          setTaskEditForm((prev) => ({
                            ...prev,
                            priority: e.target.value as 'Normal' | 'High' | 'Urgent',
                          }))
                        }
                        className="px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold text-slate-900 dark:text-white"
                      >
                        <option value="Normal">Normal</option>
                        <option value="High">High</option>
                        <option value="Urgent">Urgent</option>
                      </select>
                      <input
                        type="date"
                        value={taskEditForm.due_date}
                        onChange={(e) => setTaskEditForm((prev) => ({ ...prev, due_date: e.target.value }))}
                        className="px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-mono text-slate-900 dark:text-white"
                      />
                      <button
                        type="button"
                        disabled={savingTaskEdit || !taskEditForm.title.trim()}
                        onClick={() => void handleSaveTaskEdits(task.id)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <Save className="w-3 h-3" />
                        <span>{savingTaskEdit ? 'Saving...' : 'Save'}</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-0.5">
                      <select
                        value={taskEditForm.project_id}
                        onChange={(e) => setTaskEditForm((prev) => ({ ...prev, project_id: e.target.value }))}
                        className="px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-900 dark:text-white truncate"
                      >
                        <option value="">No Project Link</option>
                        {projectsList.map((p) => (
                          <option key={p.id} value={p.id}>{p.name}</option>
                        ))}
                      </select>
                      <TimePicker12h
                        value={taskEditForm.start_time}
                        onChange={(val) => setTaskEditForm((prev) => ({ ...prev, start_time: val }))}
                        compact
                        allowClear
                        ariaLabel="Task start time"
                      />
                      <TimePicker12h
                        value={taskEditForm.end_time}
                        onChange={(val) => setTaskEditForm((prev) => ({ ...prev, end_time: val }))}
                        compact
                        allowClear
                        ariaLabel="Task end time"
                      />
                      <select
                        value={taskEditForm.reminder_minutes}
                        onChange={(e) => setTaskEditForm((prev) => ({ ...prev, reminder_minutes: e.target.value }))}
                        className="px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-mono text-slate-900 dark:text-white"
                      >
                        <option value="">No Reminder</option>
                        <option value="10">Alert 10m before</option>
                        <option value="15">Alert 15m before</option>
                        <option value="30">Alert 30m before</option>
                        <option value="60">Alert 1h before</option>
                      </select>
                    </div>
                  </div>
                )}

                {(!isSubtasksCollapsed && (subtasks.length > 0 || isTaskOpen)) && (
                  <div className="ml-7 pl-3 border-l-2 border-slate-300 dark:border-slate-700 space-y-1.5 pt-1">
                    {subtasks.map((sub) => (
                      <div
                        key={sub.id}
                        className="flex items-center justify-between gap-2 py-1 px-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                      >
                        {editingSubtaskId === sub.id ? (
                          <div className="flex items-center gap-1.5 flex-1 min-w-0">
                            <input
                              type="text"
                              autoFocus
                              value={editingSubtaskTitle}
                              onChange={(e) => setEditingSubtaskTitle(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) {
                                  e.preventDefault();
                                  void handleSubtaskAction(task.id, 'edit', {
                                    subtaskId: sub.id,
                                    subtaskTitle: editingSubtaskTitle,
                                  });
                                } else if (e.key === 'Escape') {
                                  e.preventDefault();
                                  setEditingSubtaskId(null);
                                  setEditingSubtaskTitle('');
                                }
                              }}
                              className="flex-1 min-w-0 px-2 py-0.5 rounded border border-sky-500/40 text-[11px] bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                void handleSubtaskAction(task.id, 'edit', {
                                  subtaskId: sub.id,
                                  subtaskTitle: editingSubtaskTitle,
                                })
                              }
                              className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold cursor-pointer"
                            >
                              Save
                            </button>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={subtaskBusyKey === `${task.id}:toggle:${sub.id}`}
                              onClick={() => void handleSubtaskAction(task.id, 'toggle', { subtaskId: sub.id })}
                              className="flex items-center gap-2 flex-1 min-w-0 text-left cursor-pointer disabled:opacity-50"
                            >
                              {sub.is_completed ? (
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                              ) : (
                                <Circle className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              )}
                              <span
                                className={`text-[11px] font-medium break-words ${
                                  sub.is_completed ? 'line-through text-slate-400' : 'text-slate-800 dark:text-slate-200'
                                }`}
                              >
                                {sub.title}
                              </span>
                            </button>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <select
                                data-inline-sub-block={task.id}
                                value={sub.assignee_id || ''}
                                onChange={(e) => {
                                  const picked = teamProfiles.find((p) => p.id === e.target.value) || null;
                                  void handleSubtaskAction(task.id, 'assign', {
                                    subtaskId: sub.id,
                                    subtaskAssigneeId: picked?.id || null,
                                    subtaskAssigneeName: picked?.full_name || null,
                                  });
                                }}
                                aria-label={`Assign subtask ${sub.title}`}
                                className="max-w-[115px] px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-[10px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                              >
                                <option value="">Unassigned</option>
                                {teamProfiles.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.full_name}
                                  </option>
                                ))}
                              </select>
                              {isTaskOpen && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingSubtaskId(sub.id);
                                    setEditingSubtaskTitle(sub.title);
                                  }}
                                  className="p-0.5 rounded text-slate-400 hover:text-slate-200 cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={subtaskBusyKey === `${task.id}:delete:${sub.id}`}
                                onClick={() => void handleSubtaskAction(task.id, 'delete', { subtaskId: sub.id })}
                                className="p-0.5 rounded text-slate-400 hover:text-rose-500 cursor-pointer"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    ))}

                    {isTaskOpen && (
                      <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 pt-1">
                        <input
                          ref={(el) => {
                            inlineSubtaskRefs.current[task.id] = el;
                          }}
                          data-inline-sub-block={task.id}
                          type="text"
                          value={inlineSubtaskTextByTaskId[task.id] || ''}
                          onChange={(e) =>
                            setInlineSubtaskTextByTaskId((prev) => ({
                              ...prev,
                              [task.id]: e.target.value,
                            }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) {
                              e.preventDefault();
                              const assigneeId = inlineSubtaskAssigneeByTaskId[task.id] || '';
                              const picked = teamProfiles.find((p) => p.id === assigneeId) || null;
                              void handleSubtaskAction(task.id, 'add', {
                                subtaskTitle: inlineSubtaskTextByTaskId[task.id] || '',
                                subtaskAssigneeId: picked?.id || null,
                                subtaskAssigneeName: picked?.full_name || null,
                              });
                              window.setTimeout(() => inlineSubtaskRefs.current[task.id]?.focus(), 0);
                            }
                          }}
                          placeholder="Add subtask (Ctrl+Enter to add & jump, Tab for assignee)..."
                          className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-medium text-slate-900 dark:text-white"
                        />
                        <select
                          data-inline-sub-block={task.id}
                          value={inlineSubtaskAssigneeByTaskId[task.id] || ''}
                          onChange={(e) =>
                            setInlineSubtaskAssigneeByTaskId((prev) => ({
                              ...prev,
                              [task.id]: e.target.value,
                            }))
                          }
                          aria-label="New subtask assignee"
                          className="px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[10px] font-semibold text-slate-700 dark:text-slate-200 max-w-[130px]"
                        >
                          <option value="">Subtask Assignee</option>
                          {teamProfiles.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.full_name}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          disabled={
                            subtaskBusyKey === `${task.id}:add:new` ||
                            !(inlineSubtaskTextByTaskId[task.id] || '').trim()
                          }
                          onClick={() => {
                            const assigneeId = inlineSubtaskAssigneeByTaskId[task.id] || '';
                            const picked = teamProfiles.find((p) => p.id === assigneeId) || null;
                            void handleSubtaskAction(task.id, 'add', {
                              subtaskTitle: inlineSubtaskTextByTaskId[task.id] || '',
                              subtaskAssigneeId: picked?.id || null,
                              subtaskAssigneeName: picked?.full_name || null,
                            });
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-sky-600 text-white text-[10px] font-bold cursor-pointer disabled:opacity-45 shrink-0"
                        >
                          {subtaskBusyKey === `${task.id}:add:new` ? '...' : '+ Subtask'}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Add Custom Task / Meeting / Sprint Composer */}
      <form
        onSubmit={handleAddTask}
        className="p-4 sm:px-6 bg-slate-100/90 dark:bg-slate-900/90 border-t border-slate-200 dark:border-slate-800 shrink-0 space-y-2.5"
      >
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 relative">
          <MentionSuggestionPopover
            query={mentionToken ? mentionToken.query : null}
            profiles={teamProfiles}
            onSelect={(profile) => {
              if (!mentionToken) return;
              const { nextValue, nextCursor } = insertMentionIntoText(
                newTaskText,
                mentionToken,
                profile
              );
              setNewTaskText(nextValue);
              setMentionToken(null);
              window.setTimeout(() => {
                taskInputRef.current?.focus();
                taskInputRef.current?.setSelectionRange(nextCursor, nextCursor);
              }, 0);
            }}
          />

          <select
            value={composerType}
            onChange={(e) => setComposerType(e.target.value as 'task' | 'meeting' | 'sprint')}
            aria-label="Creation entry type"
            className="px-2.5 py-2 border border-sky-500/40 rounded-xl text-xs font-bold text-slate-900 dark:text-white bg-white dark:bg-slate-950 focus:outline-none cursor-pointer shrink-0"
          >
            <option value="task">New Task</option>
            <option value="meeting">Schedule Meeting</option>
            <option value="sprint">Sprint Task</option>
          </select>

          <input
            ref={taskInputRef}
            type="text"
            required
            placeholder={
              composerType === 'meeting'
                ? 'Meeting title (select mode & venue below)...'
                : composerType === 'sprint'
                  ? 'Sprint task title (select project & details below)...'
                  : isSelectedDateToday
                    ? 'Add a task for today (type @ to mention & email a teammate)...'
                    : `Add a task for ${formatShortDate(selectedDate)} (type @ to mention)...`
            }
            value={newTaskText}
            onChange={(e) => {
              const val = e.target.value;
              setNewTaskText(val);
              setMentionToken(getActiveMentionToken(val, e.target.selectionStart));
            }}
            onClick={(e) =>
              setMentionToken(
                getActiveMentionToken(e.currentTarget.value, e.currentTarget.selectionStart)
              )
            }
            className="w-full sm:w-auto sm:flex-1 min-w-0 px-3.5 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white bg-white dark:bg-slate-950 focus:outline-none focus:border-sky-500"
          />

          {composerType !== 'meeting' && (
            <select
              value={newPriority}
              onChange={(e) => setNewPriority(e.target.value as 'Normal' | 'High' | 'Urgent')}
              className="px-2.5 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white bg-white dark:bg-slate-950 focus:outline-none cursor-pointer"
            >
              <option value="Normal">Normal</option>
              <option value="High">High</option>
              <option value="Urgent">Urgent</option>
            </select>
          )}

          <button
            type="submit"
            disabled={addingTask || !newTaskText.trim()}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shrink-0 ${
              newTaskText.trim()
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs cursor-pointer'
                : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-300 dark:border-slate-700 cursor-not-allowed'
            }`}
          >
            {addingTask ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
            <span>
              {composerType === 'meeting'
                ? 'Schedule'
                : composerType === 'sprint'
                  ? 'Add Sprint'
                  : 'Add Task'}
            </span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 text-[11px]">
          <select
            value={newProjectId}
            onChange={(e) => setNewProjectId(e.target.value)}
            aria-label="Link task to project"
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px] font-semibold text-slate-900 dark:text-slate-100 focus:outline-none truncate"
          >
            <option value="">
              {composerType === 'sprint' ? 'Select Project *' : 'Link Project (Optional)'}
            </option>
            {projectsList.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          {composerType !== 'meeting' ? (
            <select
              value={newAssigneeId}
              onChange={(e) => setNewAssigneeId(e.target.value)}
              aria-label="Assign task to teammate"
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px] font-semibold text-slate-900 dark:text-slate-100 focus:outline-none truncate"
            >
              <option value="">Assign: Myself ({userName || 'Me'})</option>
              {teamProfiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.full_name}
                </option>
              ))}
            </select>
          ) : (
            <select
              value={newMeetingMode}
              onChange={(e) => setNewMeetingMode(e.target.value as MeetingMode)}
              aria-label="Meeting mode"
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px] font-semibold text-slate-900 dark:text-slate-100 focus:outline-none truncate"
            >
              {MEETING_MODE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          )}

          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-mono font-bold text-slate-500 dark:text-slate-400 shrink-0">A:</span>
            <TimePicker12h
              value={newStartTime}
              onChange={setNewStartTime}
              compact
              allowClear
              ariaLabel="Start time A"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-mono font-bold text-slate-500 dark:text-slate-400 shrink-0">B:</span>
            <TimePicker12h
              value={newEndTime}
              onChange={setNewEndTime}
              compact
              allowClear
              ariaLabel="End time B"
            />
          </div>

          <select
            value={newReminderMinutes}
            onChange={(e) => setNewReminderMinutes(e.target.value)}
            aria-label="Task reminder"
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px] font-mono text-slate-900 dark:text-slate-100 focus:outline-none"
          >
            <option value="">Reminder: None</option>
            <option value="10">Alert 10m before</option>
            <option value="15">Alert 15m before</option>
            <option value="30">Alert 30m before</option>
            <option value="60">Alert 1h before</option>
          </select>
        </div>

        {composerType === 'meeting' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
            <input
              type="text"
              value={newMeetingLocation}
              onChange={(e) => setNewMeetingLocation(e.target.value)}
              placeholder="Venue / Site address / Conference room..."
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px] text-slate-900 dark:text-white focus:outline-none"
            />
            <input
              type="url"
              value={newMeetingLink}
              onChange={(e) => setNewMeetingLink(e.target.value)}
              placeholder="Meeting URL (Google Meet / Zoom if hybrid/online)..."
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px] text-slate-900 dark:text-white focus:outline-none"
            />
          </div>
        )}

        {composerType === 'sprint' && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
            <select
              value={newSprintCategory}
              onChange={(e) =>
                setNewSprintCategory(
                  e.target.value as
                    | 'architecture'
                    | 'site'
                    | 'procurement'
                    | 'approvals'
                    | 'commercials'
                    | 'snag'
                )
              }
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px] font-semibold text-slate-900 dark:text-white"
            >
              <option value="architecture">Architecture / Design</option>
              <option value="site">Civil / Site Eng</option>
              <option value="procurement">Procurement &amp; BOQ</option>
              <option value="approvals">Approvals &amp; NOC</option>
              <option value="commercials">Commercials</option>
              <option value="snag">Snag &amp; Handover</option>
            </select>
            <select
              value={newSprintPoints}
              onChange={(e) => setNewSprintPoints(Number(e.target.value))}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px] font-semibold text-slate-900 dark:text-white"
            >
              {[1, 2, 3, 5, 8, 13].map((pt) => (
                <option key={pt} value={pt}>
                  {pt} Story Pt{pt === 1 ? '' : 's'}
                </option>
              ))}
            </select>
          </div>
        )}

        {composerType !== 'meeting' && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-950/60 p-2 space-y-1.5">
            {newTaskSubtasks.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {newTaskSubtasks.map((st, idx) => (
                  <span
                    key={`${st.title}-${idx}`}
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-[10px] font-semibold text-slate-800 dark:text-slate-200"
                  >
                    <span>{st.title}</span>
                    {st.assigneeName && (
                      <span className="text-sky-600 dark:text-sky-400">@{st.assigneeName}</span>
                    )}
                    <button
                      type="button"
                      onClick={() => setNewTaskSubtasks((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-slate-400 hover:text-rose-500 cursor-pointer"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5">
              <input
                ref={newSubtaskInputRef}
                type="text"
                value={newSubtaskDraftTitle}
                onChange={(e) => setNewSubtaskDraftTitle(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    const clean = newSubtaskDraftTitle.trim();
                    if (!clean) return;
                    const picked = teamProfiles.find((p) => p.id === newSubtaskDraftAssigneeId) || null;
                    setNewTaskSubtasks((prev) => [
                      ...prev,
                      { title: clean, assigneeId: picked?.id, assigneeName: picked?.full_name },
                    ]);
                    setNewSubtaskDraftTitle('');
                    window.setTimeout(() => newSubtaskInputRef.current?.focus(), 0);
                  }
                }}
                placeholder="Draft subtask (Ctrl+Enter to queue & continue, Tab for assignee)..."
                className="flex-1 min-w-0 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px] text-slate-900 dark:text-white focus:outline-none"
              />
              <select
                value={newSubtaskDraftAssigneeId}
                onChange={(e) => setNewSubtaskDraftAssigneeId(e.target.value)}
                aria-label="Draft subtask assignee"
                className="px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-[10px] font-semibold text-slate-700 dark:text-slate-200 max-w-[140px]"
              >
                <option value="">Subtask Assignee</option>
                {teamProfiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.full_name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!newSubtaskDraftTitle.trim()}
                onClick={() => {
                  const clean = newSubtaskDraftTitle.trim();
                  if (!clean) return;
                  const picked = teamProfiles.find((p) => p.id === newSubtaskDraftAssigneeId) || null;
                  setNewTaskSubtasks((prev) => [
                    ...prev,
                    { title: clean, assigneeId: picked?.id, assigneeName: picked?.full_name },
                  ]);
                  setNewSubtaskDraftTitle('');
                  newSubtaskInputRef.current?.focus();
                }}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-[10px] font-bold disabled:opacity-40 cursor-pointer shrink-0"
              >
                + Queue Subtask
              </button>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 text-[11px] flex-wrap pt-0.5">
          <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700 dark:text-slate-200 font-semibold">
            <input
              type="checkbox"
              checked={newStartAsWip}
              onChange={(e) => setNewStartAsWip(e.target.checked)}
              className="rounded border-slate-400 accent-sky-500"
            />
            <span>Start directly as Work In Progress (WIP)</span>
          </label>

          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 uppercase">Deadline (Optional):</span>
            <input
              type="date"
              min={selectedDate}
              value={newDueDate}
              onChange={(e) => setNewDueDate(e.target.value)}
              className="px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px] font-mono text-slate-900 dark:text-slate-100 focus:outline-none"
            />
          </div>
        </div>
      </form>

      <TaskDetailPopupModal
        isOpen={Boolean(popupTaskId)}
        mode="daily"
        dailyTask={currentTasks.find((t) => t.id === popupTaskId) || null}
        staffList={teamProfiles.map((p) => ({ id: p.id, full_name: p.full_name, email: p.email }))}
        projectsList={projectsList}
        onClose={() => setPopupTaskId(null)}
        onSaveDaily={handleSaveTaskFromPopup}
        onDeleteTask={async (tid) => {
          await handleDeleteTask(tid);
          setPopupTaskId(null);
        }}
        onSubtaskAction={handleSubtaskAction}
      />
    </div>
  );
}
