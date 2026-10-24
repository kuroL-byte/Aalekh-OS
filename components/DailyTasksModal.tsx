'use client';

import React, { useState } from 'react';
import { studioToast } from '@/lib/toast';
import { DailyTask } from '@/app/api/tasks/daily/route';
import {
  CheckCircle2,
  Circle,
  Plus,
  Trash2,
  X,
  ListTodo,
  Sparkles,
  Calendar,
  AlertCircle,
  Clock,
  Check,
  RefreshCw,
  Loader2
} from 'lucide-react';

interface DailyTasksModalProps {
  isOpen: boolean;
  onClose: () => void;
  tasks: DailyTask[];
  userName: string;
  department: string;
  userId: string;
  onTasksUpdated: () => void;
}

export default function DailyTasksModal({
  isOpen,
  onClose,
  tasks,
  userName,
  department,
  userId,
  onTasksUpdated,
}: DailyTasksModalProps) {
  const [filter, setFilter] = useState<'all' | 'pending' | 'completed'>('all');
  const [newTaskText, setNewTaskText] = useState('');
  const [newPriority, setNewPriority] = useState<DailyTask['priority']>('normal');
  const [newCategory, setNewCategory] = useState<DailyTask['category']>('general');
  const [addingTask, setAddingTask] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  if (!isOpen) return null;

  const totalTasks = tasks.length;
  const completedTasks = tasks.filter((t) => t.is_completed).length;
  const progressPercent = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  const filteredTasks = tasks.filter((t) => {
    if (filter === 'pending') return !t.is_completed;
    if (filter === 'completed') return t.is_completed;
    return true;
  });

  const handleToggleTask = async (task: DailyTask) => {
    setActionLoadingId(task.id);
    const nextStatus = !task.is_completed;

    try {
      const res = await fetch('/api/tasks/daily', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId,
          taskId: task.id,
          is_completed: nextStatus,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to update task');
      }

      if (nextStatus) {
        if (completedTasks + 1 === totalTasks) {
          studioToast.success('Daily Goals Achieved! 🎉', 'All scheduled tasks for today have been completed.');
        } else {
          studioToast.success('Task Completed', task.task_text);
        }
      }

      onTasksUpdated();
    } catch (err: unknown) {
      studioToast.error('Action Failed', err instanceof Error ? err.message : 'Could not update task');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskText.trim()) return;

    setAddingTask(true);
    try {
      const res = await fetch('/api/tasks/daily', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId,
          task_text: newTaskText.trim(),
          category: newCategory,
          priority: newPriority,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to add task');
      }

      studioToast.success('Daily Task Added', newTaskText.trim());
      setNewTaskText('');
      onTasksUpdated();
    } catch (err: unknown) {
      studioToast.error('Failed to Add Task', err instanceof Error ? err.message : 'Database error');
    } finally {
      setAddingTask(false);
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    setActionLoadingId(taskId);
    try {
      const res = await fetch(`/api/tasks/daily?userId=${userId}&taskId=${taskId}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to delete task');
      }

      studioToast.info('Task Removed', 'Daily task item was cleared.');
      onTasksUpdated();
    } catch (err: unknown) {
      studioToast.error('Delete Failed', err instanceof Error ? err.message : 'Error deleting task');
    } finally {
      setActionLoadingId(null);
    }
  };

  const getPriorityStyle = (priority: DailyTask['priority']) => {
    switch (priority) {
      case 'urgent':
        return 'bg-red-50 text-red-700 border-red-200';
      case 'high':
        return 'bg-amber-50 text-amber-800 border-amber-200';
      default:
        return 'bg-[#72B0AB]/15 text-[#053229] border-[#72B0AB]/30';
    }
  };

  const todayDisplay = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date());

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
              <div className="flex items-center gap-2 text-[11px] text-[#A78D78] mt-0.5">
                <Calendar className="w-3.5 h-3.5 text-[#72B0AB]" />
                <span>{todayDisplay}</span>
                <span>•</span>
                <span>{userName}</span>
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
              <span className="font-bold text-[#053229]">Today&apos;s Goal Progress:</span>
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
              <span>Outstanding! All daily studio tasks for today are checked off.</span>
            </div>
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
                onClick={() => setFilter(tab.id as any)}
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
            onClick={onTasksUpdated}
            className="text-[11px] font-bold text-[#355E58] hover:text-[#053229] flex items-center gap-1 cursor-pointer"
            title="Reload today's tasks"
          >
            <RefreshCw className="w-3 h-3" /> Refresh
          </button>
        </div>

        {/* Task List Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-2.5">
          {filteredTasks.length === 0 ? (
            <div className="text-center py-10 space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-[#FAF8F5] border border-[#A78D78]/25 text-[#355E58] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6 text-[#72B0AB]" />
              </div>
              <p className="text-xs font-bold text-[#053229]">
                {filter === 'completed'
                  ? 'No completed tasks yet. Check off items as you finish them!'
                  : 'No tasks found in this view.'}
              </p>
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

                  <div className="space-y-1">
                    <p
                      className={`text-xs font-bold transition-all ${
                        task.is_completed
                          ? 'line-through text-[#355E58]/60'
                          : 'text-[#053229]'
                      }`}
                    >
                      {task.task_text}
                    </p>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`px-2 py-0.2 rounded-md text-[9px] font-mono font-bold uppercase border ${getPriorityStyle(
                          task.priority
                        )}`}
                      >
                        {task.priority}
                      </span>
                      <span className="px-2 py-0.2 rounded-md text-[9px] font-mono uppercase bg-zinc-100 text-zinc-700 border border-zinc-200">
                        {task.category}
                      </span>
                      {task.is_completed && task.completed_at && (
                        <span className="text-[10px] text-emerald-700 font-mono">
                          Done at {new Date(task.completed_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {task.created_by === 'user' && (
                  <button
                    type="button"
                    disabled={actionLoadingId === task.id}
                    onClick={() => handleDeleteTask(task.id)}
                    className="text-[#A78D78] hover:text-red-600 p-1 rounded-lg transition-colors cursor-pointer"
                    title="Remove custom task"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))
          )}
        </div>

        {/* Add Custom Task Form Footer */}
        <form onSubmit={handleAddTask} className="p-4 bg-[#FAF8F5] border-t border-[#A78D78]/20 shrink-0 space-y-2">
          <div className="flex items-center gap-2">
            <input
              type="text"
              required
              placeholder="Add your own custom task for today..."
              value={newTaskText}
              onChange={(e) => setNewTaskText(e.target.value)}
              className="flex-1 px-3.5 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] bg-white focus:outline-none focus:border-[#053229]"
            />

            <select
              value={newPriority}
              onChange={(e) => setNewPriority(e.target.value as any)}
              className="px-2.5 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none cursor-pointer"
            >
              <option value="normal">Normal</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </select>

            <button
              type="submit"
              disabled={addingTask || !newTaskText.trim()}
              className="px-4 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-xs cursor-pointer disabled:opacity-50 shrink-0"
            >
              {addingTask ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5 text-[#72B0AB]" />}
              <span>Add</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
