'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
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
  AlertTriangle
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

export default function DailyTasksModal({
  isOpen,
  onClose,
  userName,
  department,
  userId,
  onTasksUpdated,
}: DailyTasksModalProps) {
  const supabase = createClient();
  const todayKey = toLocalDateKey(new Date());

  const [selectedDate, setSelectedDate] = useState<string>(todayKey);
  const [currentTasks, setCurrentTasks] = useState<DailyTask[]>([]);
  const [loadingTasks, setLoadingTasks] = useState(false);
  const [filter, setFilter] = useState<'all' | 'pending' | 'completed'>('all');
  const [newTaskText, setNewTaskText] = useState('');
  const [newPriority, setNewPriority] = useState<'Normal' | 'High' | 'Urgent'>('Normal');
  const [addingTask, setAddingTask] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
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

  // 1. Fetch Tasks from public.daily_tasks in Supabase
  const fetchTasksForDate = useCallback(
    async (dateKey: string) => {
      if (!userId) return;
      setLoadingTasks(true);
      try {
        const { data, error } = await supabase
          .from('daily_tasks')
          .select('*')
          .eq('user_id', userId)
          .eq('task_date', dateKey)
          .order('created_at', { ascending: true });

        if (error) {
          console.warn('Error fetching daily tasks from Supabase:', error);
          setCurrentTasks([]);
        } else {
          const mappedTasks: DailyTask[] = (data || []).map((t: any) => ({
            ...t,
            title: t.title || t.task_text || '',
            priority: t.priority || 'Normal',
            task_date: t.task_date || t.date_assigned || dateKey,
          }));
          setCurrentTasks(mappedTasks);
        }
      } catch (err) {
        console.warn('Unexpected error querying daily_tasks:', err);
        setCurrentTasks([]);
      } finally {
        setLoadingTasks(false);
      }
    },
    [userId, supabase]
  );

  // Load tasks on open or date change
  useEffect(() => {
    if (isOpen) {
      fetchTasksForDate(selectedDate);
    }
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
  const progressPercent = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  const filteredTasks = currentTasks.filter((t) => {
    if (filter === 'pending') return !t.is_completed;
    if (filter === 'completed') return t.is_completed;
    return true;
  });

  const handleSelectDate = (dateKey: string) => {
    setSelectedDate(dateKey);
    setIsCalendarOpen(false);
    fetchTasksForDate(dateKey);
  };

  // 2. Toggle Task in Supabase
  const handleToggleTask = async (task: DailyTask) => {
    setActionLoadingId(task.id);
    const nextStatus = !task.is_completed;

    try {
      const { error } = await supabase
        .from('daily_tasks')
        .update({
          is_completed: nextStatus,
          completed_at: nextStatus ? new Date().toISOString() : null,
        })
        .eq('id', task.id);

      if (error) {
        throw new Error(error.message);
      }

      if (nextStatus) {
        if (completedTasks + 1 === totalTasks) {
          studioToast.success('Daily Goals Achieved! 🎉', 'All scheduled tasks for this date have been completed.');
        } else {
          studioToast.success('Task Completed', task.title || task.task_text || 'Task');
        }
      }

      fetchTasksForDate(selectedDate);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('archemist_tasks_updated'));
      }
      if (selectedDate === todayKey && onTasksUpdated) {
        onTasksUpdated();
      }
    } catch (err: unknown) {
      studioToast.error('Action Failed', err instanceof Error ? err.message : 'Could not update task');
    } finally {
      setActionLoadingId(null);
    }
  };

  // 3. Add Custom Task to Supabase
  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskText.trim() || !userId) return;

    setAddingTask(true);
    try {
      const taskText = newTaskText.trim();
      const { error } = await supabase
        .from('daily_tasks')
        .insert([
          {
            user_id: userId,
            task_date: selectedDate,
            title: taskText,
            priority: newPriority,
            is_completed: false,
          },
        ])
        .select()
        .single();

      if (error) {
        throw new Error(error.message);
      }

      let mentionMsg = taskText;
      if (taskText.includes('@')) {
        try {
          const mRes = await fetch('/api/notifications/mention', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text: taskText,
              taskTitle: taskText,
              dueDate: selectedDate,
              priority: newPriority,
              senderId: userId,
              senderName: userName || 'Studio Colleague',
              linkUrl: '/dashboard',
            }),
          });
          const mData = await mRes.json();
          if (mData?.success && mData.notifiedCount > 0) {
            mentionMsg = `${taskText} • Mentioned: ${(mData.notifiedNames || []).join(', ')}`;
          }
        } catch {
          // non-blocking
        }
      }

      studioToast.success('Daily Task Added', mentionMsg);
      setNewTaskText('');
      setMentionToken(null);
      fetchTasksForDate(selectedDate);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('archemist_tasks_updated'));
      }
      if (selectedDate === todayKey && onTasksUpdated) {
        onTasksUpdated();
      }
    } catch (err: unknown) {
      studioToast.error('Failed to Add Task', err instanceof Error ? err.message : 'Database error');
    } finally {
      setAddingTask(false);
    }
  };

  // 4. Delete Task from Supabase
  const handleDeleteTask = async (taskId: string) => {
    setActionLoadingId(taskId);
    try {
      const { error } = await supabase
        .from('daily_tasks')
        .delete()
        .eq('id', taskId);

      if (error) {
        throw new Error(error.message);
      }

      studioToast.info('Task Removed', 'Daily task item was cleared.');
      fetchTasksForDate(selectedDate);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('archemist_tasks_updated'));
      }
      if (selectedDate === todayKey && onTasksUpdated) {
        onTasksUpdated();
      }
    } catch (err: unknown) {
      studioToast.error('Delete Failed', err instanceof Error ? err.message : 'Error deleting task');
    } finally {
      setActionLoadingId(null);
    }
  };

  const getPriorityStyle = (priority: DailyTask['priority'] | string) => {
    switch ((priority || '').toLowerCase()) {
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

    const firstDayOfWeek = new Date(year, month, 1).getDay(); // 0 is Sunday
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const daysInPrevMonth = new Date(year, month, 0).getDate();

    const days: { dateKey: string; dayNumber: number; isCurrentMonth: boolean }[] = [];

    // Leading days from previous month
    for (let i = firstDayOfWeek - 1; i >= 0; i--) {
      const d = daysInPrevMonth - i;
      const prevDate = new Date(year, month - 1, d);
      days.push({
        dateKey: toLocalDateKey(prevDate),
        dayNumber: d,
        isCurrentMonth: false,
      });
    }

    // Days in current month
    for (let d = 1; d <= daysInMonth; d++) {
      const currentDate = new Date(year, month, d);
      days.push({
        dateKey: toLocalDateKey(currentDate),
        dayNumber: d,
        isCurrentMonth: true,
      });
    }

    // Trailing days to fill standard 35 or 42 grid slots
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

              {/* Interactive Calendar Subtitle Widget - Strict Position Preserved */}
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
                    {/* Month Nav Header */}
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

                    {/* Day of Week Labels */}
                    <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-[#A78D78] mb-1">
                      <span>Su</span>
                      <span>Mo</span>
                      <span>Tu</span>
                      <span>We</span>
                      <span>Th</span>
                      <span>Fr</span>
                      <span>Sa</span>
                    </div>

                    {/* Calendar Days */}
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

                    {/* Footer Quick Action */}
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
        <div className="px-6 py-4 bg-[#FAF8F5] border-b border-[#A78D78]/20 shrink-0">
          <div className="flex items-center justify-between text-xs mb-2">
            <div className="flex items-center gap-2">
              <span className="font-bold text-[#053229]">
                {isSelectedDateToday ? "Today's" : "Day's"} Goal Progress:
              </span>
              <span className="font-mono text-[11px] font-bold text-[#355E58]">
                {completedTasks} of {totalTasks} Completed
              </span>
            </div>
            <span className="font-mono font-extrabold text-[#053229]">{progressPercent}%</span>
          </div>

          {/* Progress Bar */}
          <div className="w-full bg-[#E1D4C2]/50 h-2.5 rounded-full overflow-hidden shadow-inner">
            <div
              className="bg-gradient-to-r from-[#72B0AB] to-[#053229] h-full rounded-full transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>

          {progressPercent === 100 && totalTasks > 0 && (
            <div className="mt-2.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2 animate-in fade-in">
              <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Outstanding! All tasks for this date are checked off.</span>
            </div>
          )}
        </div>

        {/* Studio Policy Compliance Advisory */}
        <div className="px-6 py-2.5 bg-amber-50/80 border-b border-amber-200/80 flex items-center justify-between gap-3 text-xs text-amber-950 shrink-0">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span className="leading-snug">
              <strong>Daily Tasks Advisory:</strong> Please log your daily tasks for studio visibility. Your login still records attendance, while missing task entries display a <strong>Compliance Warning</strong> on your schedule.
            </span>
          </div>
          {totalTasks === 0 && isSelectedDateToday && (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-200 text-amber-900 border border-amber-300 shrink-0 uppercase">
              Reminder
            </span>
          )}
        </div>

        {/* Filter Navigation */}
        <div className="flex items-center justify-between px-6 py-2.5 bg-white border-b border-[#A78D78]/15 shrink-0 text-xs">
          <div className="flex items-center gap-1">
            {[
              { id: 'all', label: `All (${totalTasks})` },
              { id: 'pending', label: `Pending (${totalTasks - completedTasks})` },
              { id: 'completed', label: `Completed (${completedTasks})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id as 'all' | 'pending' | 'completed')}
                className={`px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  filter === tab.id
                    ? 'bg-[#053229] text-[#E1D4C2] shadow-2xs'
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
                  {filter === 'completed'
                    ? 'No completed tasks yet. Check off items as you finish them!'
                    : 'All tasks for this view are completed!'}
                </p>
              )}
            </div>
          ) : (
            filteredTasks.map((task) => (
              <div
                key={task.id}
                className={`p-3.5 rounded-2xl border transition-all flex items-start justify-between gap-3 ${
                  task.is_completed
                    ? 'bg-[#FAF8F5]/80 border-[#A78D78]/20 opacity-80'
                    : 'bg-white border-[#A78D78]/30 shadow-2xs hover:border-[#053229]/40'
                }`}
              >
                <div className="flex items-start gap-3 flex-1">
                  <button
                    type="button"
                    disabled={actionLoadingId === task.id}
                    onClick={() => handleToggleTask(task)}
                    className="mt-0.5 cursor-pointer text-[#053229] hover:scale-110 transition-transform shrink-0 disabled:opacity-50"
                  >
                    {actionLoadingId === task.id ? (
                      <Loader2 className="w-5 h-5 animate-spin text-[#72B0AB]" />
                    ) : task.is_completed ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 fill-emerald-100" />
                    ) : (
                      <Circle className="w-5 h-5 text-[#A78D78] hover:text-[#053229]" />
                    )}
                  </button>

                  <div className="space-y-1 flex-1">
                    <p
                      className={`text-xs font-bold transition-all ${
                        task.is_completed
                          ? 'line-through text-[#355E58]/60'
                          : 'text-[#053229]'
                      }`}
                    >
                      {task.title || task.task_text}
                    </p>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`px-2 py-0.2 rounded-md text-[9px] font-mono font-bold uppercase border ${getPriorityStyle(
                          task.priority
                        )}`}
                      >
                        {task.priority}
                      </span>
                      {task.is_completed && task.completed_at && (
                        <span className="text-[10px] text-emerald-700 font-mono">
                          Done at {new Date(task.completed_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Functional Delete button on every task row */}
                <button
                  type="button"
                  disabled={actionLoadingId === task.id}
                  onClick={() => handleDeleteTask(task.id)}
                  className="text-[#A78D78] hover:text-red-600 hover:bg-red-50 p-1.5 rounded-lg transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                  title="Delete task"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>

        {/* Add Custom Task Form Footer */}
        <form onSubmit={handleAddTask} className="p-4 bg-[#FAF8F5] border-t border-[#A78D78]/20 shrink-0 space-y-2">
          <div className="flex items-center gap-2 relative">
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
                  : `Add a task for ${parseLocalDateKey(selectedDate).toLocaleDateString('en-US', {
                      month: 'short',
                      day: 'numeric',
                    })} (type @ to mention)...`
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
              className="flex-1 px-3.5 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] bg-white focus:outline-none focus:border-[#053229]"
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
        </form>
      </div>
    </div>
  );
}
