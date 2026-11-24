'use client';

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { createClient } from '@/lib/supabaseClient';
import { studioToast } from '@/lib/toast';
import { DailyTask } from '@/app/api/tasks/daily/route';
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
} from 'lucide-react';

interface DailyTasksModalProps {
  isOpen: boolean;
  onClose: () => void;
  tasks?: DailyTask[];
  userName: string;
  department: string;
  userId: string;
  onTasksUpdated?: () => void;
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

export default function DailyTasksModal({
  isOpen,
  onClose,
  userName,
  department,
  userId,
  onTasksUpdated,
}: DailyTasksModalProps) {
  const supabase = useMemo(() => createClient(), []);
  const todayKey = toLocalDateKey(new Date());

  const [selectedDate, setSelectedDate] = useState<string>(todayKey);
  const [currentTasks, setCurrentTasks] = useState<DailyTask[]>([]);
  const [priorIncompleteTasks, setPriorIncompleteTasks] = useState<DailyTask[]>([]);
  const [loadingTasks, setLoadingTasks] = useState(false);
  const [filter, setFilter] = useState<'all' | 'pending' | 'wip' | 'completed'>('all');
  const [newTaskText, setNewTaskText] = useState('');
  const [newPriority, setNewPriority] = useState<'Normal' | 'High' | 'Urgent'>('Normal');
  const [newDueDate, setNewDueDate] = useState<string>('');
  const [newStartAsWip, setNewStartAsWip] = useState<boolean>(false);
  const [addingTask, setAddingTask] = useState(false);
  const [carryingBatch, setCarryingBatch] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [activeEditTaskId, setActiveEditTaskId] = useState<string | null>(null);
  const [taskEditForm, setTaskEditForm] = useState<{
    title: string;
    priority: 'Normal' | 'High' | 'Urgent';
    due_date: string;
  }>({ title: '', priority: 'Normal', due_date: '' });
  const [savingTaskEdit, setSavingTaskEdit] = useState(false);
  const [collapsedSubtasksByTaskId, setCollapsedSubtasksByTaskId] = useState<Record<string, boolean>>({});
  const [inlineSubtaskTextByTaskId, setInlineSubtaskTextByTaskId] = useState<Record<string, string>>({});
  const [editingSubtaskId, setEditingSubtaskId] = useState<string | null>(null);
  const [editingSubtaskTitle, setEditingSubtaskTitle] = useState('');
  const [subtaskBusyKey, setSubtaskBusyKey] = useState<string | null>(null);
  const [teamProfiles, setTeamProfiles] = useState<MentionProfileOption[]>([]);
  const [mentionToken, setMentionToken] = useState<{ start: number; end: number; query: string } | null>(null);
  const taskInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    supabase
      .from('user_profiles')
      .select('id, full_name, email, department')
      .order('full_name', { ascending: true })
      .then(({ data }) => {
        if (data) setTeamProfiles(data as MentionProfileOption[]);
      });
  }, [isOpen, supabase]);

  // Calendar Widget state
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => new Date());
  const calendarRef = useRef<HTMLDivElement>(null);

  // 1. Fetch Tasks via /api/tasks/daily (merges WIP status, start/deadline dates & carried metadata)
  const fetchTasksForDate = useCallback(
    async (dateKey: string) => {
      if (!userId) return;
      setLoadingTasks(true);
      try {
        const res = await fetch(
          `/api/tasks/daily?userId=${encodeURIComponent(userId)}&date=${encodeURIComponent(
            dateKey
          )}&includePriorIncomplete=${dateKey === todayKey ? 'true' : 'false'}`,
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
    [userId, todayKey]
  );

  // Load tasks on open or date change
  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setTimeout(() => {
      void fetchTasksForDate(selectedDate);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [isOpen, selectedDate, userId, fetchTasksForDate]);

  // Click-outside listener for the interactive mini-calendar popup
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

  // Escape key closes calendar popup or modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isCalendarOpen) {
          setIsCalendarOpen(false);
        } else if (isOpen) {
          onClose();
        }
      }
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isCalendarOpen, onClose]);

  if (!isOpen) return null;

  const totalTasks = currentTasks.length;
  const completedTasks = currentTasks.filter((t) => t.is_completed).length;
  const wipTasks = currentTasks.filter((t) => !t.is_completed && t.status === 'wip').length;
  const pendingOnlyTasks = currentTasks.filter((t) => !t.is_completed && t.status !== 'wip').length;
  const incompleteTasks = currentTasks.filter((t) => !t.is_completed);
  const progressPercent = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  const filteredTasks = currentTasks.filter((t) => {
    if (filter === 'pending') return !t.is_completed && t.status !== 'wip';
    if (filter === 'wip') return !t.is_completed && t.status === 'wip';
    if (filter === 'completed') return t.is_completed;
    return true;
  });

  const handleSelectDate = (dateKey: string) => {
    setSelectedDate(dateKey);
    setIsCalendarOpen(false);
    fetchTasksForDate(dateKey);
  };

  const broadcastUpdate = () => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('archemist_tasks_updated'));
    }
    if (selectedDate === todayKey && onTasksUpdated) {
      onTasksUpdated();
    }
  };

  // 2. Toggle Completion Status
  const handleToggleTask = async (task: DailyTask) => {
    setActionLoadingId(task.id);
    const nextCompleted = !task.is_completed;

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

      if (nextCompleted) {
        if (completedTasks + 1 === totalTasks) {
          studioToast.success('Daily Goals Achieved! 🎉', 'All scheduled tasks for this date have been completed.');
        } else {
          studioToast.success('Task Completed', task.title || task.task_text || 'Task');
        }
      }

      await fetchTasksForDate(selectedDate);
      broadcastUpdate();
    } catch (err: unknown) {
      studioToast.error('Action Failed', err instanceof Error ? err.message : 'Could not update task');
    } finally {
      setActionLoadingId(null);
    }
  };

  // 2b. Toggle Work In Progress (WIP) Status
  const handleToggleWip = async (task: DailyTask) => {
    setActionLoadingId(task.id);
    const nextStatus = task.status === 'wip' ? 'pending' : 'wip';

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

      studioToast.info(
        nextStatus === 'wip' ? 'Marked Work In Progress (WIP)' : 'Moved Back to Pending',
        task.title || task.task_text || 'Task'
      );
      await fetchTasksForDate(selectedDate);
      broadcastUpdate();
    } catch (err: unknown) {
      studioToast.error('Update Failed', err instanceof Error ? err.message : 'Could not set WIP');
    } finally {
      setActionLoadingId(null);
    }
  };

  // 2c. Carry Forward Single or Batch Uncompleted Tasks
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

      await fetchTasksForDate(selectedDate);
      broadcastUpdate();
    } catch (err: unknown) {
      studioToast.error('Carry Forward Failed', err instanceof Error ? err.message : 'Could not carry tasks');
    } finally {
      setActionLoadingId(null);
      setCarryingBatch(false);
    }
  };

  // 3. Add Custom Task
  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskText.trim() || !userId) return;

    setAddingTask(true);
    try {
      const taskText = newTaskText.trim();
      const res = await fetch('/api/tasks/daily', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId,
          task_date: selectedDate,
          start_date: selectedDate,
          due_date: newDueDate || null,
          status: newStartAsWip ? 'wip' : 'pending',
          title: taskText,
          priority: newPriority,
          senderId: userId,
          senderName: userName || 'Studio Colleague',
          linkUrl: '/dashboard',
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Database error');
      }

      let mentionMsg = taskText;
      if (json?.mentionResult?.notifiedCount > 0) {
        mentionMsg = `${taskText} • Mentioned: ${(json.mentionResult.notifiedNames || []).join(', ')}`;
      }

      studioToast.success(
        newStartAsWip ? 'WIP Task Added' : 'Daily Task Added',
        mentionMsg
      );
      setNewTaskText('');
      setNewDueDate('');
      setNewStartAsWip(false);
      setMentionToken(null);
      await fetchTasksForDate(selectedDate);
      if (json?.task?.id) {
        setActiveEditTaskId(json.task.id);
        setTaskEditForm({
          title: json.task.title || taskText,
          priority: (json.task.priority as 'Normal' | 'High' | 'Urgent') || newPriority,
          due_date: json.task.due_date || '',
        });
      }
      broadcastUpdate();
    } catch (err: unknown) {
      studioToast.error('Failed to Add Task', err instanceof Error ? err.message : 'Database error');
    } finally {
      setAddingTask(false);
    }
  };

  // 3b. Open / Close Clicked Task for Editing & Subtask Additions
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
      priority: (task.priority === 'High' || task.priority === 'Urgent' ? task.priority : 'Normal'),
      due_date: task.due_date || '',
    });
    setCollapsedSubtasksByTaskId((prev) => ({ ...prev, [task.id]: false }));
  };

  const handleSaveTaskEdits = async (taskId: string) => {
    const cleanTitle = taskEditForm.title.trim();
    if (!cleanTitle) {
      studioToast.error('Invalid Title', 'Task title cannot be empty.');
      return;
    }
    setSavingTaskEdit(true);
    try {
      const res = await fetch('/api/tasks/daily', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taskId,
          title: cleanTitle,
          priority: taskEditForm.priority,
          due_date: taskEditForm.due_date || null,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Could not update task');
      }
      studioToast.success('Task Updated', cleanTitle);
      await fetchTasksForDate(selectedDate);
      broadcastUpdate();
    } catch (err: unknown) {
      studioToast.error('Update Failed', err instanceof Error ? err.message : 'Could not update task');
    } finally {
      setSavingTaskEdit(false);
    }
  };

  // 3c. Subtask Actions on Tasks (add / toggle / edit / delete)
  const handleSubtaskAction = async (
    taskId: string,
    subtaskAction: 'add' | 'toggle' | 'edit' | 'delete',
    opts?: { subtaskId?: string; subtaskTitle?: string }
  ) => {
    const cleanTitle = String(opts?.subtaskTitle || '').trim();
    if ((subtaskAction === 'add' || subtaskAction === 'edit') && !cleanTitle) return;

    const busyKey = `${taskId}:${subtaskAction}:${opts?.subtaskId || 'new'}`;
    setSubtaskBusyKey(busyKey);
    try {
      const res = await fetch('/api/tasks/daily', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taskId,
          subtaskAction,
          subtaskId: opts?.subtaskId,
          subtaskTitle: cleanTitle || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Could not update subtask');
      }
      if (subtaskAction === 'add') {
        setInlineSubtaskTextByTaskId((prev) => ({ ...prev, [taskId]: '' }));
        setCollapsedSubtasksByTaskId((prev) => ({ ...prev, [taskId]: false }));
      } else if (subtaskAction === 'edit') {
        setEditingSubtaskId(null);
        setEditingSubtaskTitle('');
      }
      await fetchTasksForDate(selectedDate);
      broadcastUpdate();
    } catch (err: unknown) {
      studioToast.error('Subtask Error', err instanceof Error ? err.message : 'Could not update subtask');
    } finally {
      setSubtaskBusyKey(null);
    }
  };

  // 4. Delete Task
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
      await fetchTasksForDate(selectedDate);
      broadcastUpdate();
    } catch (err: unknown) {
      studioToast.error('Delete Failed', err instanceof Error ? err.message : 'Error deleting task');
    } finally {
      setActionLoadingId(null);
    }
  };

  const getPriorityStyle = (priority: DailyTask['priority'] | string) => {
    switch ((priority || '').toLowerCase()) {
      case 'critical':
        return 'bg-rose-100 text-rose-800 border-rose-300';
      case 'urgent':
        return 'bg-red-50 text-red-700 border-red-200';
      case 'high':
        return 'bg-amber-50 text-amber-800 border-amber-200';
      default:
        return 'bg-[#72B0AB]/15 text-[#053229] border-[#72B0AB]/30';
    }
  };

  // Build calendar days for the interactive mini-calendar
  const generateCalendarDays = () => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();

    const firstDayOfWeek = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const daysInPrevMonth = new Date(year, month, 0).getDate();

    const days: { dateKey: string; dayNumber: number; isCurrentMonth: boolean }[] = [];

    for (let i = firstDayOfWeek - 1; i >= 0; i--) {
      const d = daysInPrevMonth - i;
      const prevDate = new Date(year, month - 1, d);
      days.push({
        dateKey: toLocalDateKey(prevDate),
        dayNumber: d,
        isCurrentMonth: false,
      });
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const currentDate = new Date(year, month, d);
      days.push({
        dateKey: toLocalDateKey(currentDate),
        dayNumber: d,
        isCurrentMonth: true,
      });
    }

    const totalSlots = days.length <= 35 ? 35 : 42;
    const remaining = totalSlots - days.length;
    for (let d = 1; d <= remaining; d++) {
      const nextDate = new Date(year, month + 1, d);
      days.push({
        dateKey: toLocalDateKey(nextDate),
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
    <div className="fixed inset-0 z-[120] bg-[#053229]/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 animate-in fade-in duration-150">
      <div className="bg-white border border-[#A78D78]/30 rounded-3xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150 text-[#053229]">
        {/* Header */}
        <div className="px-6 py-4.5 bg-gradient-to-r from-[#053229] to-[#074337] text-[#E1D4C2] flex items-center justify-between shrink-0 border-b border-[#A78D78]/20">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#72B0AB]/20 border border-[#72B0AB]/40 text-[#72B0AB] flex items-center justify-center shadow-xs">
              <ListTodo className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base text-[#E1D4C2]">Daily Tasks &amp; Execution Checklist</h3>
                <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-[#72B0AB]/20 text-[#BCDDDC] border border-[#72B0AB]/30 uppercase">
                  {department.replace('_', ' ')}
                </span>
              </div>

              {/* Interactive Calendar Subtitle Widget */}
              <div className="flex items-center gap-2 text-[11px] text-[#A78D78] mt-1 relative" ref={calendarRef}>
                <button
                  type="button"
                  onClick={() => {
                    setCalendarMonth(parseLocalDateKey(selectedDate));
                    setIsCalendarOpen(!isCalendarOpen);
                  }}
                  className="flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-[#355E58]/50 hover:bg-[#355E58] text-[#E1D4C2] border border-[#72B0AB]/30 hover:border-[#72B0AB] transition-all cursor-pointer group shadow-2xs"
                  title="Click to select another date from calendar"
                >
                  <Calendar className="w-3.5 h-3.5 text-[#72B0AB] group-hover:scale-110 transition-transform" />
                  <span className="font-semibold underline decoration-dotted decoration-[#72B0AB]/60 underline-offset-2">
                    {formattedSelectedDate}
                  </span>
                  <ChevronDown
                    className={`w-3 h-3 text-[#72B0AB] transition-transform duration-200 ${
                      isCalendarOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {!isSelectedDateToday && (
                  <button
                    type="button"
                    onClick={() => handleSelectDate(todayKey)}
                    className="px-1.5 py-0.5 rounded-md bg-[#72B0AB]/20 hover:bg-[#72B0AB]/40 text-[#BCDDDC] text-[9px] font-mono font-bold transition-colors cursor-pointer"
                    title="Return to today"
                  >
                    Jump to Today
                  </button>
                )}

                <span>•</span>
                <span className="font-medium text-[#E1D4C2]/85">{userName}</span>

                {/* Mini-Calendar Popover */}
                {isCalendarOpen && (
                  <div className="absolute top-full left-0 mt-2 z-50 bg-[#053229] border border-[#A78D78]/40 rounded-2xl p-3.5 shadow-2xl w-72 text-[#E1D4C2] animate-in fade-in zoom-in-95 duration-150">
                    <div className="flex items-center justify-between mb-2.5 pb-2 border-b border-[#A78D78]/25">
                      <button
                        type="button"
                        onClick={() =>
                          setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1))
                        }
                        className="p-1 rounded-lg hover:bg-[#355E58] text-[#E1D4C2] transition-colors cursor-pointer"
                        title="Previous Month"
                      >
                        <ChevronLeft className="w-4 h-4 text-[#72B0AB]" />
                      </button>
                      <span className="font-bold text-xs text-[#E1D4C2]">
                        {calendarMonth.toLocaleString('en-US', { month: 'long', year: 'numeric' })}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1))
                        }
                        className="p-1 rounded-lg hover:bg-[#355E58] text-[#E1D4C2] transition-colors cursor-pointer"
                        title="Next Month"
                      >
                        <ChevronRight className="w-4 h-4 text-[#72B0AB]" />
                      </button>
                    </div>

                    <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-[#A78D78] mb-1">
                      <span>Su</span>
                      <span>Mo</span>
                      <span>Tu</span>
                      <span>We</span>
                      <span>Th</span>
                      <span>Fr</span>
                      <span>Sa</span>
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
                            onClick={() => {
                              if (item.isCurrentMonth) {
                                handleSelectDate(item.dateKey);
                              }
                            }}
                            className={`h-7 rounded-lg flex items-center justify-center font-mono text-[11px] transition-all cursor-pointer ${
                              !item.isCurrentMonth
                                ? 'text-[#A78D78]/25 cursor-default'
                                : isSelected
                                ? 'bg-[#72B0AB] text-[#053229] font-black shadow-xs scale-105'
                                : isToday
                                ? 'bg-[#355E58] text-[#E1D4C2] font-bold border border-[#72B0AB]/60'
                                : 'hover:bg-[#355E58]/60 text-[#E1D4C2]'
                            }`}
                          >
                            {item.dayNumber}
                          </button>
                        );
                      })}
                    </div>

                    <div className="mt-3 pt-2 border-t border-[#A78D78]/20 flex items-center justify-between text-[11px]">
                      <button
                        type="button"
                        onClick={() => {
                          handleSelectDate(todayKey);
                          setCalendarMonth(new Date());
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[#355E58] hover:bg-[#72B0AB] hover:text-[#053229] text-[#72B0AB] font-bold text-[10px] transition-all cursor-pointer"
                      >
                        Today
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsCalendarOpen(false)}
                        className="text-[10px] text-[#A78D78] hover:text-[#E1D4C2] cursor-pointer"
                      >
                        Close
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-[#355E58]/50 text-[#E1D4C2] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Progress Tracker Card */}
        <div className="px-6 py-3.5 bg-[#FAF8F5] border-b border-[#A78D78]/20 shrink-0">
          <div className="flex items-center justify-between text-xs mb-2 flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <span className="font-bold text-[#053229]">
                {isSelectedDateToday ? "Today's" : "Day's"} Goal Progress:
              </span>
              <span className="font-mono text-[11px] font-bold text-[#355E58]">
                {completedTasks} Done &bull; {wipTasks} WIP &bull; {totalTasks} Total
              </span>
            </div>

            <div className="flex items-center gap-2">
              {incompleteTasks.length > 0 && (
                <button
                  type="button"
                  disabled={carryingBatch}
                  onClick={() => void handleCarryForwardTasks(incompleteTasks, carryTargetDate)}
                  className="px-2.5 py-1 rounded-lg bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] text-[10px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50 transition-colors"
                  title={`Carry forward all incomplete / WIP tasks to ${formatShortDate(carryTargetDate)}`}
                >
                  {carryingBatch ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <ArrowRight className="w-3 h-3 text-[#72B0AB]" />
                  )}
                  <span>
                    Carry Incomplete ({incompleteTasks.length}) &rarr; {carryTargetLabel}
                  </span>
                </button>
              )}
              <span className="font-mono font-extrabold text-[#053229]">{progressPercent}%</span>
            </div>
          </div>

          <div className="w-full bg-[#E1D4C2]/50 h-2 rounded-full overflow-hidden shadow-inner">
            <div
              className="bg-gradient-to-r from-[#72B0AB] to-[#053229] h-full rounded-full transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>

          {progressPercent === 100 && totalTasks > 0 && (
            <div className="mt-2 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Outstanding! All tasks for this date are checked off.</span>
            </div>
          )}
        </div>

        {/* Earlier Unfinished Tasks Banner (Carry Forward to Today) */}
        {isSelectedDateToday && priorIncompleteTasks.length > 0 && (
          <div className="px-6 py-2.5 bg-sky-50/90 border-b border-sky-200 flex items-center justify-between gap-3 text-xs text-sky-950 shrink-0">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-sky-700 shrink-0" />
              <span className="leading-snug">
                You have <strong>{priorIncompleteTasks.length} unfinished task(s)</strong> from previous days.
              </span>
            </div>
            <button
              type="button"
              disabled={carryingBatch}
              onClick={() => void handleCarryForwardTasks(priorIncompleteTasks, todayKey, true)}
              className="px-2.5 py-1 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50"
            >
              <ArrowRight className="w-3 h-3" />
              <span>Carry All to Today (WIP)</span>
            </button>
          </div>
        )}

        {/* Studio Policy Compliance Advisory */}
        <div className="px-6 py-2 bg-amber-50/80 border-b border-amber-200/80 flex items-center justify-between gap-3 text-[11px] text-amber-950 shrink-0">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span className="leading-snug">
              Mark ongoing work as <strong>WIP</strong> or click <strong>Carry &rarr; {carryTargetLabel}</strong> to roll unfinished tasks over without losing deadlines.
            </span>
          </div>
          {totalTasks === 0 && isSelectedDateToday && (
            <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-amber-200 text-amber-900 border border-amber-300 shrink-0 uppercase">
              Reminder
            </span>
          )}
        </div>

        {/* Filter Navigation */}
        <div className="flex items-center justify-between px-6 py-2.5 bg-white border-b border-[#A78D78]/15 shrink-0 text-xs">
          <div className="flex items-center gap-1 flex-wrap">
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
                      ? 'bg-sky-700 text-white shadow-2xs'
                      : 'bg-[#053229] text-[#E1D4C2] shadow-2xs'
                    : 'text-[#355E58] hover:bg-[#FAF8F5]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => fetchTasksForDate(selectedDate)}
            disabled={loadingTasks}
            className="text-[11px] font-bold text-[#355E58] hover:text-[#053229] flex items-center gap-1 cursor-pointer disabled:opacity-50"
            title="Reload tasks for this date"
          >
            <RefreshCw className={`w-3 h-3 ${loadingTasks ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>

        {/* Task List Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-2.5">
          {loadingTasks ? (
            <div className="text-center py-12 space-y-2">
              <Loader2 className="w-6 h-6 animate-spin text-[#72B0AB] mx-auto" />
              <p className="text-xs font-bold text-[#355E58]">Loading tasks for {formattedSelectedDate}...</p>
            </div>
          ) : filteredTasks.length === 0 ? (
            <div className="text-center py-12 space-y-2.5">
              <div className="w-12 h-12 rounded-2xl bg-[#FAF8F5] border border-[#A78D78]/25 text-[#355E58] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6 text-[#72B0AB]" />
              </div>
              {totalTasks === 0 ? (
                <>
                  <p className="text-xs font-bold text-[#053229]">
                    No tasks scheduled for {isSelectedDateToday ? 'today' : 'this date'}.
                  </p>
                  <p className="text-[11px] text-[#A78D78]">
                    Add your custom task below to begin your execution checklist!
                  </p>
                </>
              ) : (
                <p className="text-xs font-bold text-[#053229]">
                  {filter === 'wip'
                    ? 'No tasks currently marked Work In Progress (WIP).'
                    : filter === 'completed'
                    ? 'No completed tasks yet. Check off items as you finish them!'
                    : 'All tasks for this view are completed!'}
                </p>
              )}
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
                      ? 'bg-[#FAF8F5] border-[#053229] ring-2 ring-[#72B0AB]/30 shadow-sm'
                      : task.is_completed
                      ? 'bg-[#FAF8F5]/80 border-[#A78D78]/20 opacity-85 hover:border-[#053229]/40'
                      : isWip
                      ? 'bg-sky-50/75 border-sky-300 shadow-xs hover:border-sky-500'
                      : 'bg-white border-[#A78D78]/30 shadow-2xs hover:border-[#053229]/50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 flex-1 min-w-0">
                      <button
                        type="button"
                        disabled={actionLoadingId === task.id}
                        onClick={() => handleToggleTask(task)}
                        className="mt-0.5 cursor-pointer text-[#053229] hover:scale-110 transition-transform shrink-0 disabled:opacity-50"
                        title={task.is_completed ? 'Reopen task' : 'Mark completed'}
                      >
                        {actionLoadingId === task.id ? (
                          <Loader2 className="w-5 h-5 animate-spin text-[#72B0AB]" />
                        ) : task.is_completed ? (
                          <CheckCircle2 className="w-5 h-5 text-emerald-600 fill-emerald-100" />
                        ) : (
                          <Circle className={`w-5 h-5 ${isWip ? 'text-sky-600' : 'text-[#A78D78] hover:text-[#053229]'}`} />
                        )}
                      </button>

                      {/* Clicking anywhere on the task content opens Edit + Add Subtasks */}
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => toggleTaskPanel(task)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            toggleTaskPanel(task);
                          }
                        }}
                        className="space-y-1.5 flex-1 min-w-0 cursor-pointer group/task text-left"
                        title="Click task to edit details & add subtasks"
                      >
                        <div className="flex items-center gap-2">
                          <p
                            className={`text-xs font-bold transition-all break-words ${
                              task.is_completed
                                ? 'line-through text-[#355E58]/60'
                                : 'text-[#053229] group-hover/task:underline decoration-[#72B0AB]'
                            }`}
                          >
                            {task.title || task.task_text}
                          </p>
                          <Pencil className="w-3 h-3 text-[#A78D78] opacity-0 group-hover/task:opacity-100 transition-opacity shrink-0" />
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`px-2 py-0.2 rounded-md text-[9px] font-mono font-bold uppercase border ${getPriorityStyle(
                              task.priority
                            )}`}
                          >
                            {task.priority}
                          </span>

                          {isWip && (
                            <span className="px-2 py-0.2 rounded-md text-[9px] font-mono font-bold uppercase bg-sky-600 text-white">
                              WIP &bull; In Progress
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
                              className="px-2 py-0.2 rounded-md text-[9px] font-mono font-bold bg-[#053229]/10 text-[#053229] hover:bg-[#053229]/20 cursor-pointer inline-flex items-center gap-1"
                              title="Show or hide subtasks"
                            >
                              <span>
                                Subtasks {completedSubCount}/{subtasks.length}
                              </span>
                              <ChevronDown
                                className={`w-2.5 h-2.5 transition-transform ${
                                  isSubtasksCollapsed ? '-rotate-90' : ''
                                }`}
                              />
                            </span>
                          )}

                          {task.start_date && task.due_date && (
                            <span
                              className={`px-2 py-0.2 rounded-md text-[9px] font-mono font-bold border ${
                                isOverdue
                                  ? 'bg-rose-50 text-rose-700 border-rose-300'
                                  : 'bg-slate-50 text-slate-700 border-slate-200'
                              }`}
                            >
                              {formatShortDate(task.start_date)} &rarr; Deadline: {formatShortDate(task.due_date)}
                            </span>
                          )}

                          {!task.start_date && task.due_date && (
                            <span
                              className={`px-2 py-0.2 rounded-md text-[9px] font-mono font-bold border ${
                                isOverdue
                                  ? 'bg-rose-50 text-rose-700 border-rose-300'
                                  : 'bg-slate-50 text-slate-700 border-slate-200'
                              }`}
                            >
                              Deadline: {formatShortDate(task.due_date)}
                            </span>
                          )}

                          {task.carried_from_date && (
                            <span className="px-2 py-0.2 rounded-md text-[9px] font-mono bg-amber-50 text-amber-800 border border-amber-200">
                              Carried from {formatShortDate(task.carried_from_date)}
                            </span>
                          )}

                          {task.is_completed && task.completed_at && (
                            <span className="text-[10px] text-emerald-700 font-mono">
                              Done at {new Date(task.completed_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          )}

                          {!isTaskOpen && (
                            <span className="text-[9px] font-mono text-[#A78D78] opacity-0 group-hover/task:opacity-100 transition-opacity">
                              Click to edit / add subtasks
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Action Controls: WIP Toggle, Carry Forward, Delete */}
                    <div className="flex items-center gap-1 shrink-0">
                      {!task.is_completed && (
                        <>
                          <button
                            type="button"
                            disabled={actionLoadingId === task.id}
                            onClick={() => void handleToggleWip(task)}
                            className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-all cursor-pointer flex items-center gap-1 disabled:opacity-50 ${
                              isWip
                                ? 'bg-sky-700 text-white border-sky-700 hover:bg-sky-800'
                                : 'bg-sky-50 text-sky-800 border-sky-200 hover:bg-sky-100'
                            }`}
                            title={isWip ? 'Move from WIP back to Pending' : 'Put task into Work In Progress (WIP)'}
                          >
                            <Play className="w-2.5 h-2.5 fill-current" />
                            <span>{isWip ? 'WIP' : 'Set WIP'}</span>
                          </button>

                          <button
                            type="button"
                            disabled={actionLoadingId === task.id}
                            onClick={() => void handleCarryForwardTasks([task], carryTargetDate)}
                            className="px-2 py-1 rounded-lg text-[10px] font-bold border border-[#A78D78]/35 bg-[#FAF8F5] hover:bg-[#E1D4C2]/40 text-[#053229] transition-all cursor-pointer flex items-center gap-1 disabled:opacity-50"
                            title={`Carry forward to ${carryTargetLabel} (${formatShortDate(carryTargetDate)})`}
                          >
                            <ArrowRight className="w-2.5 h-2.5 text-[#52796F]" />
                            <span className="hidden sm:inline">{carryTargetLabel}</span>
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        disabled={actionLoadingId === task.id}
                        onClick={() => handleDeleteTask(task.id)}
                        className="text-[#A78D78] hover:text-red-600 hover:bg-red-50 p-1.5 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                        title="Delete task"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Expanded Task Editor (when clicked) */}
                  {isTaskOpen && (
                    <div className="ml-7 pl-3 border-l-2 border-[#053229]/30 bg-white/95 rounded-xl p-3 border border-[#A78D78]/25 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-mono font-bold uppercase text-[#355E58]">
                          Edit Task Details
                        </span>
                        <button
                          type="button"
                          onClick={() => setActiveEditTaskId(null)}
                          className="text-[10px] font-bold text-[#A78D78] hover:text-[#053229] cursor-pointer"
                        >
                          Close &times;
                        </button>
                      </div>

                      <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                        <input
                          type="text"
                          value={taskEditForm.title}
                          onChange={(e) => setTaskEditForm((prev) => ({ ...prev, title: e.target.value }))}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleSaveTaskEdits(task.id);
                            }
                          }}
                          className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded-lg border border-[#A78D78]/35 bg-white text-xs font-semibold text-[#053229] focus:outline-none focus:border-[#053229]"
                          placeholder="Edit task title..."
                        />
                        <select
                          value={taskEditForm.priority}
                          onChange={(e) =>
                            setTaskEditForm((prev) => ({
                              ...prev,
                              priority: e.target.value as 'Normal' | 'High' | 'Urgent',
                            }))
                          }
                          className="px-2 py-1.5 rounded-lg border border-[#A78D78]/35 bg-white text-[11px] font-bold text-[#053229] focus:outline-none cursor-pointer"
                        >
                          <option value="Normal">Normal</option>
                          <option value="High">High</option>
                          <option value="Urgent">Urgent</option>
                        </select>
                        <input
                          type="date"
                          value={taskEditForm.due_date}
                          onChange={(e) => setTaskEditForm((prev) => ({ ...prev, due_date: e.target.value }))}
                          className="px-2 py-1.5 rounded-lg border border-[#A78D78]/35 bg-white text-[11px] font-mono text-[#053229] focus:outline-none"
                          title="Deadline"
                        />
                        <button
                          type="button"
                          disabled={savingTaskEdit || !taskEditForm.title.trim()}
                          onClick={() => void handleSaveTaskEdits(task.id)}
                          className="px-3 py-1.5 rounded-lg bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50 shrink-0"
                        >
                          <Save className="w-3 h-3 text-[#72B0AB]" />
                          <span>{savingTaskEdit ? 'Saving...' : 'Save'}</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Nested Subtasks Checklist & Inline Quick-Add (shown when subtasks exist or task is clicked open) */}
                  {((subtasks.length > 0 && !isSubtasksCollapsed) || isTaskOpen) && (
                    <div className="ml-7 pl-3 border-l-2 border-[#72B0AB]/45 space-y-1.5 pt-1">
                      {subtasks.map((sub) => (
                        <div
                          key={sub.id}
                          className="flex items-center justify-between gap-2 py-1 px-2 rounded-lg bg-white border border-[#A78D78]/20"
                        >
                          {editingSubtaskId === sub.id ? (
                            <div className="flex items-center gap-1.5 flex-1 min-w-0">
                              <input
                                type="text"
                                autoFocus
                                value={editingSubtaskTitle}
                                onChange={(e) => setEditingSubtaskTitle(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    void handleSubtaskAction(task.id, 'edit', {
                                      subtaskId: sub.id,
                                      subtaskTitle: editingSubtaskTitle,
                                    });
                                  } else if (e.key === 'Escape') {
                                    setEditingSubtaskId(null);
                                  }
                                }}
                                className="flex-1 min-w-0 px-2 py-0.5 rounded border border-[#053229]/40 text-[11px] text-[#053229] bg-white focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  void handleSubtaskAction(task.id, 'edit', {
                                    subtaskId: sub.id,
                                    subtaskTitle: editingSubtaskTitle,
                                  })
                                }
                                className="px-2 py-0.5 rounded bg-[#053229] text-[#E1D4C2] text-[10px] font-bold cursor-pointer"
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
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                ) : (
                                  <Circle className="w-3.5 h-3.5 text-[#A78D78] hover:text-[#053229] shrink-0" />
                                )}
                                <span
                                  className={`text-[11px] font-medium break-words ${
                                    sub.is_completed ? 'line-through text-[#355E58]/60' : 'text-[#053229]'
                                  }`}
                                >
                                  {sub.title}
                                </span>
                              </button>
                              <div className="flex items-center gap-1 shrink-0">
                                {isTaskOpen && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingSubtaskId(sub.id);
                                      setEditingSubtaskTitle(sub.title);
                                    }}
                                    className="p-0.5 rounded text-[#A78D78] hover:text-[#053229] cursor-pointer"
                                    title="Edit subtask"
                                  >
                                    <Pencil className="w-3 h-3" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={subtaskBusyKey === `${task.id}:delete:${sub.id}`}
                                  onClick={() => void handleSubtaskAction(task.id, 'delete', { subtaskId: sub.id })}
                                  className="p-0.5 rounded text-[#A78D78] hover:text-rose-600 cursor-pointer disabled:opacity-50"
                                  title="Delete subtask"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      ))}

                      {isTaskOpen && (
                        <div className="flex items-center gap-1.5 pt-1">
                          <input
                            type="text"
                            autoFocus
                            value={inlineSubtaskTextByTaskId[task.id] || ''}
                            onChange={(e) =>
                              setInlineSubtaskTextByTaskId((prev) => ({
                                ...prev,
                                [task.id]: e.target.value,
                              }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                void handleSubtaskAction(task.id, 'add', {
                                  subtaskTitle: inlineSubtaskTextByTaskId[task.id] || '',
                                });
                              }
                            }}
                            placeholder="Add a subtask & press Enter..."
                            className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-[#A78D78]/35 bg-white text-[11px] font-medium text-[#053229] focus:outline-none focus:border-[#053229]"
                          />
                          <button
                            type="button"
                            disabled={
                              subtaskBusyKey === `${task.id}:add:new` ||
                              !(inlineSubtaskTextByTaskId[task.id] || '').trim()
                            }
                            onClick={() =>
                              void handleSubtaskAction(task.id, 'add', {
                                subtaskTitle: inlineSubtaskTextByTaskId[task.id] || '',
                              })
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] text-[10px] font-bold cursor-pointer disabled:opacity-50 shrink-0"
                          >
                            {subtaskBusyKey === `${task.id}:add:new` ? '...' : '+ Add Subtask'}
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

        {/* Add Custom Task Form Footer */}
        <form onSubmit={handleAddTask} className="p-3 sm:p-4 bg-[#FAF8F5] border-t border-[#A78D78]/20 shrink-0 space-y-2">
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

            <input
              ref={taskInputRef}
              type="text"
              required
              placeholder={
                isSelectedDateToday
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
              className="w-full sm:w-auto sm:flex-1 min-w-0 px-3.5 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] bg-white focus:outline-none focus:border-[#053229]"
            />

            <select
              value={newPriority}
              onChange={(e) => setNewPriority(e.target.value as 'Normal' | 'High' | 'Urgent')}
              className="px-2.5 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none cursor-pointer"
            >
              <option value="Normal">Normal</option>
              <option value="High">High</option>
              <option value="Urgent">Urgent</option>
            </select>

            <button
              type="submit"
              disabled={addingTask || !newTaskText.trim()}
              className="px-4 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-xs cursor-pointer disabled:opacity-50 shrink-0"
            >
              {addingTask ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5 text-[#72B0AB]" />}
              <span>+ Add</span>
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px] flex-wrap pt-0.5">
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-[#053229] font-semibold">
              <input
                type="checkbox"
                checked={newStartAsWip}
                onChange={(e) => setNewStartAsWip(e.target.checked)}
                className="rounded border-[#A78D78] accent-sky-700"
              />
              <span>Start directly as Work In Progress (WIP)</span>
            </label>

            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-mono text-[#355E58] uppercase">Deadline (Optional):</span>
              <input
                type="date"
                min={selectedDate}
                value={newDueDate}
                onChange={(e) => setNewDueDate(e.target.value)}
                className="px-2 py-0.5 rounded-lg border border-[#A78D78]/30 bg-white text-[11px] font-mono text-[#053229] focus:outline-none"
              />
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
