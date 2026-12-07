'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Briefcase,
  CheckCircle2,
  Circle,
  Clock,
  Keyboard,
  ListTodo,
  Loader2,
  Plus,
  Save,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import TimePicker12h from '@/components/TimePicker12h';
import { formatMeetingTimeRange } from '@/lib/projectMilestones';
import type { DailySubtask, DailyTask, DailyTaskStatus } from '@/app/api/tasks/daily/route';
import type { ScrumSubtask, ScrumTask } from '@/app/api/projects/[id]/scrum/route';

export interface StaffAssigneeOption {
  id: string;
  full_name: string;
  email?: string;
  department?: string | null;
}

export interface ProjectOption {
  id: string;
  name: string;
}

export interface TaskPopupUnifiedSubtask {
  id: string;
  title: string;
  is_completed: boolean;
  assignee_id?: string | null;
  assignee_name?: string | null;
}

export interface TaskDetailPopupModalProps {
  isOpen: boolean;
  mode: 'daily' | 'scrum';
  dailyTask?: DailyTask | null;
  scrumTask?: ScrumTask | null;
  staffList: StaffAssigneeOption[];
  projectsList?: ProjectOption[];
  onClose: () => void;
  onSaveDaily?: (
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
  ) => Promise<void>;
  onSaveScrum?: (
    taskId: string,
    updates: {
      title: string;
      description?: string;
      priority: ScrumTask['priority'];
      status?: ScrumTask['status'];
      assigneeName?: string;
      category?: ScrumTask['category'];
      storyPoints?: number;
      dueDate?: string;
      startTime?: string;
      endTime?: string;
    }
  ) => Promise<void>;
  onDeleteTask?: (taskId: string) => Promise<void>;
  onSubtaskAction: (
    taskId: string,
    subtaskAction: 'add' | 'toggle' | 'edit' | 'assign' | 'delete',
    opts?: {
      subtaskId?: string;
      subtaskTitle?: string;
      subtaskAssigneeId?: string | null;
      subtaskAssigneeName?: string | null;
    }
  ) => Promise<void>;
}

export default function TaskDetailPopupModal(props: TaskDetailPopupModalProps) {
  const activeTaskId = props.mode === 'daily' ? props.dailyTask?.id : props.scrumTask?.id;
  if (!props.isOpen || !activeTaskId) return null;
  return (
    <TaskDetailPopupInner
      key={`${props.mode}:${activeTaskId}`}
      {...props}
      activeTaskId={activeTaskId}
    />
  );
}

function TaskDetailPopupInner({
  mode,
  dailyTask,
  scrumTask,
  staffList,
  projectsList = [],
  onClose,
  onSaveDaily,
  onSaveScrum,
  onDeleteTask,
  onSubtaskAction,
  activeTaskId,
}: TaskDetailPopupModalProps & { activeTaskId: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const newSubtaskInputRef = useRef<HTMLInputElement>(null);

  const initialMatchedStaff =
    mode === 'daily' && dailyTask
      ? staffList.find((s) => s.id === dailyTask.user_id)
      : mode === 'scrum' && scrumTask
        ? staffList.find(
            (s) =>
              s.full_name.toLowerCase().trim() ===
              (scrumTask.assigneeName || '').toLowerCase().trim()
          )
        : undefined;

  const [title, setTitle] = useState(() =>
    mode === 'daily' && dailyTask
      ? dailyTask.title || dailyTask.task_text || ''
      : scrumTask?.title || ''
  );
  const [description, setDescription] = useState(() =>
    mode === 'scrum' && scrumTask ? scrumTask.description || '' : ''
  );
  const [priority, setPriority] = useState(() =>
    mode === 'daily' && dailyTask
      ? dailyTask.priority || 'Normal'
      : scrumTask?.priority || 'Normal'
  );
  const [dailyStatus, setDailyStatus] = useState<DailyTaskStatus>(() =>
    mode === 'daily' && dailyTask
      ? dailyTask.is_completed
        ? 'completed'
        : dailyTask.status === 'wip'
          ? 'wip'
          : 'pending'
      : 'pending'
  );
  const [scrumStatus, setScrumStatus] = useState<ScrumTask['status']>(() =>
    mode === 'scrum' && scrumTask ? scrumTask.status || 'backlog' : 'backlog'
  );
  const [assigneeId, setAssigneeId] = useState(() =>
    mode === 'daily' && dailyTask
      ? dailyTask.user_id || ''
      : initialMatchedStaff?.id || ''
  );
  const [assigneeName, setAssigneeName] = useState(() =>
    mode === 'daily' && dailyTask
      ? dailyTask.assignee_name || initialMatchedStaff?.full_name || ''
      : scrumTask?.assigneeName || ''
  );
  const [projectId, setProjectId] = useState(() =>
    mode === 'daily' && dailyTask ? dailyTask.project_id || '' : ''
  );
  const [category, setCategory] = useState<ScrumTask['category']>(() =>
    mode === 'scrum' && scrumTask ? scrumTask.category || 'architecture' : 'architecture'
  );
  const [storyPoints, setStoryPoints] = useState<number>(() =>
    mode === 'scrum' && scrumTask ? scrumTask.storyPoints || 3 : 3
  );
  const [dueDate, setDueDate] = useState(() =>
    mode === 'daily' && dailyTask
      ? dailyTask.due_date || ''
      : scrumTask?.dueDate || ''
  );
  const [startTime, setStartTime] = useState(() =>
    mode === 'daily' && dailyTask
      ? dailyTask.start_time || ''
      : scrumTask?.startTime || ''
  );
  const [endTime, setEndTime] = useState(() =>
    mode === 'daily' && dailyTask
      ? dailyTask.end_time || ''
      : scrumTask?.endTime || ''
  );
  const [reminderMinutes, setReminderMinutes] = useState(() =>
    mode === 'daily' &&
    dailyTask &&
    dailyTask.reminder_minutes !== null &&
    dailyTask.reminder_minutes !== undefined
      ? String(dailyTask.reminder_minutes)
      : ''
  );
  const [saving, setSaving] = useState(false);

  const [subtaskDrafts, setSubtaskDrafts] = useState<Record<string, string>>(() => {
    const drafts: Record<string, string> = {};
    if (mode === 'daily' && dailyTask) {
      (dailyTask.subtasks || []).forEach((s) => {
        drafts[s.id] = s.title;
      });
    } else if (mode === 'scrum' && scrumTask) {
      (scrumTask.subtasks || []).forEach((s) => {
        drafts[s.id] = s.title;
      });
    }
    return drafts;
  });
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [newSubtaskAssigneeId, setNewSubtaskAssigneeId] = useState('');
  const [subtaskBusy, setSubtaskBusy] = useState<string | null>(null);

  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [onClose]);

  const normalizedSubtasks: TaskPopupUnifiedSubtask[] = useMemo(() => {
    if (mode === 'daily' && dailyTask) {
      return (dailyTask.subtasks || []).map((s: DailySubtask) => ({
        id: s.id,
        title: s.title,
        is_completed: Boolean(s.is_completed),
        assignee_id: s.assignee_id || null,
        assignee_name: s.assignee_name || null,
      }));
    }
    if (mode === 'scrum' && scrumTask) {
      return (scrumTask.subtasks || []).map((s: ScrumSubtask) => ({
        id: s.id,
        title: s.title,
        is_completed: Boolean(s.is_completed),
        assignee_id: s.assigneeId || null,
        assignee_name: s.assigneeName || null,
      }));
    }
    return [];
  }, [mode, dailyTask, scrumTask]);

  const completedSubCount = normalizedSubtasks.filter((s) => s.is_completed).length;

  const focusNextBlock = (currentEl: HTMLElement | null, reverse = false) => {
    if (!containerRef.current || !currentEl) return;
    const focusables = Array.from(
      containerRef.current.querySelectorAll<HTMLElement>(
        '[data-block-field="true"]:not([disabled])'
      )
    );
    const idx = focusables.indexOf(currentEl);
    if (idx === -1) return;
    const nextIdx = reverse ? idx - 1 : idx + 1;
    if (nextIdx >= 0 && nextIdx < focusables.length) {
      focusables[nextIdx].focus();
    }
  };

  const handleSaveMain = async () => {
    const cleanTitle = title.trim();
    if (!cleanTitle || saving) return;
    if (startTime && endTime && endTime < startTime) {
      return;
    }
    setSaving(true);
    try {
      if (mode === 'daily' && onSaveDaily) {
        const pickedProj = projectsList.find((p) => p.id === projectId);
        await onSaveDaily(activeTaskId, {
          title: cleanTitle,
          priority,
          status: dailyStatus,
          userId: assigneeId || undefined,
          due_date: dueDate || null,
          project_id: pickedProj?.id || null,
          project_name: pickedProj?.name || null,
          start_time: startTime || null,
          end_time: endTime || null,
          reminder_minutes: reminderMinutes ? Number(reminderMinutes) : null,
        });
      } else if (mode === 'scrum' && onSaveScrum) {
        const resolvedAssignee =
          staffList.find((s) => s.id === assigneeId)?.full_name || assigneeName.trim() || 'Unassigned';
        await onSaveScrum(activeTaskId, {
          title: cleanTitle,
          description,
          priority: priority as ScrumTask['priority'],
          status: scrumStatus,
          assigneeName: resolvedAssignee,
          category,
          storyPoints,
          dueDate: dueDate || undefined,
          startTime: startTime || undefined,
          endTime: endTime || undefined,
        });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleAddSubtask = async (refocusNew = true) => {
    const clean = newSubtaskTitle.trim();
    if (!clean || subtaskBusy) return;
    const pickedStaff = staffList.find((s) => s.id === newSubtaskAssigneeId);
    setSubtaskBusy('add');
    try {
      await onSubtaskAction(activeTaskId, 'add', {
        subtaskTitle: clean,
        subtaskAssigneeId: pickedStaff?.id || null,
        subtaskAssigneeName: pickedStaff?.full_name || null,
      });
      setNewSubtaskTitle('');
      setNewSubtaskAssigneeId('');
      if (refocusNew) {
        window.setTimeout(() => newSubtaskInputRef.current?.focus(), 0);
      }
    } finally {
      setSubtaskBusy(null);
    }
  };

  const handleCommitSubtaskEdit = async (sub: TaskPopupUnifiedSubtask) => {
    const draft = (subtaskDrafts[sub.id] ?? sub.title).trim();
    if (!draft || draft === sub.title) return;
    setSubtaskBusy(`edit:${sub.id}`);
    try {
      await onSubtaskAction(activeTaskId, 'edit', {
        subtaskId: sub.id,
        subtaskTitle: draft,
        subtaskAssigneeId: sub.assignee_id || null,
        subtaskAssigneeName: sub.assignee_name || null,
      });
    } finally {
      setSubtaskBusy(null);
    }
  };

  const handleAssignSubtask = async (sub: TaskPopupUnifiedSubtask, nextStaffId: string) => {
    const picked = staffList.find((s) => s.id === nextStaffId) || null;
    setSubtaskBusy(`assign:${sub.id}`);
    try {
      await onSubtaskAction(activeTaskId, 'assign', {
        subtaskId: sub.id,
        subtaskTitle: sub.title,
        subtaskAssigneeId: picked?.id || null,
        subtaskAssigneeName: picked?.full_name || null,
      });
    } finally {
      setSubtaskBusy(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[150] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        ref={containerRef}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[92dvh] bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl flex flex-col overflow-hidden text-slate-900 dark:text-slate-100"
      >
        {/* Top Bar */}
        <div className="px-5 py-3.5 bg-slate-900 text-white border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-sky-500/20 border border-sky-400/35 text-sky-300 flex items-center justify-center shrink-0">
              <ListTodo className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-800 text-sky-300 border border-slate-700">
                  {mode === 'scrum' ? 'Sprint Task • View & Edit' : 'Task & Subtasks • View & Edit'}
                </span>
                {(startTime || endTime) && (
                  <span className="text-[10px] font-mono text-emerald-300 flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {formatMeetingTimeRange(startTime, endTime)}
                  </span>
                )}
                {normalizedSubtasks.length > 0 && (
                  <span className="text-[10px] font-mono text-slate-300">
                    Subtasks {completedSubCount}/{normalizedSubtasks.length}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onDeleteTask && (
              <button
                type="button"
                onClick={async () => {
                  await onDeleteTask(activeTaskId);
                  onClose();
                }}
                className="px-2.5 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                title="Delete task"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Delete</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl hover:bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
              title="Close popup (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* One-Page View + Edit + Subtasks Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {/* Task Title & Status */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
              <input
                type="text"
                data-block-field="true"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Tab' && !e.shiftKey) {
                    e.preventDefault();
                    focusNextBlock(e.currentTarget, false);
                  } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                    e.preventDefault();
                    void handleSaveMain();
                  }
                }}
                placeholder="Task title..."
                className="flex-1 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-bold text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
              />

              {mode === 'daily' ? (
                <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shrink-0">
                  {(['pending', 'wip', 'completed'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setDailyStatus(st)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase cursor-pointer transition-colors ${
                        dailyStatus === st
                          ? st === 'completed'
                            ? 'bg-emerald-600 text-white'
                            : st === 'wip'
                            ? 'bg-sky-600 text-white'
                            : 'bg-slate-900 text-white dark:bg-slate-700'
                          : 'text-slate-500 hover:text-slate-800 dark:hover:text-white'
                      }`}
                    >
                      {st === 'wip' ? 'WIP' : st}
                    </button>
                  ))}
                </div>
              ) : (
                <select
                  data-block-field="true"
                  value={scrumStatus}
                  onChange={(e) => setScrumStatus(e.target.value as ScrumTask['status'])}
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-bold cursor-pointer"
                >
                  <option value="backlog">Sprint Backlog</option>
                  <option value="in_progress">In Progress</option>
                  <option value="review">Review &amp; QA</option>
                  <option value="blocked">Blocked</option>
                  <option value="done">Done &amp; Verified</option>
                </select>
              )}
            </div>

            {mode === 'scrum' && (
              <textarea
                rows={2}
                data-block-field="true"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Scope, deliverables, or acceptance notes..."
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
              />
            )}

            {/* Metadata Grid: Assignee, Priority, Project/Category, Dates, AM/PM Timings */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 text-xs">
              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-slate-500 block mb-1">
                  Assignee
                </label>
                <select
                  data-block-field="true"
                  value={assigneeId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setAssigneeId(nextId);
                    const found = staffList.find((s) => s.id === nextId);
                    setAssigneeName(found?.full_name || '');
                  }}
                  className="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold"
                >
                  <option value="">{assigneeName || 'Select Assignee...'}</option>
                  {staffList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.full_name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-slate-500 block mb-1">
                  Priority
                </label>
                <select
                  data-block-field="true"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-bold"
                >
                  <option value="Normal">Normal</option>
                  <option value="High">High</option>
                  <option value="Urgent">Urgent</option>
                  {mode === 'scrum' && <option value="Critical">Critical</option>}
                </select>
              </div>

              {mode === 'daily' ? (
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-slate-500 block mb-1">
                    Linked Project
                  </label>
                  <select
                    data-block-field="true"
                    value={projectId}
                    onChange={(e) => setProjectId(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold truncate"
                  >
                    <option value="">No Project Link</option>
                    {projectsList.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-slate-500 block mb-1">
                    Category &amp; Points
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      data-block-field="true"
                      value={category}
                      onChange={(e) => setCategory(e.target.value as ScrumTask['category'])}
                      className="px-2 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px] font-bold"
                    >
                      <option value="architecture">Arch</option>
                      <option value="site">Site</option>
                      <option value="procurement">Procure</option>
                      <option value="approvals">Approvals</option>
                      <option value="commercials">Comm</option>
                      <option value="snag">Snag</option>
                    </select>
                    <select
                      data-block-field="true"
                      value={storyPoints}
                      onChange={(e) => setStoryPoints(Number(e.target.value))}
                      className="px-2 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px] font-mono font-bold"
                    >
                      {[1, 2, 3, 5, 8].map((pt) => (
                        <option key={pt} value={pt}>
                          {pt} pts
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-slate-500 block mb-1">
                  Due Date
                </label>
                <input
                  type="date"
                  data-block-field="true"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
                />
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-slate-500 block mb-1">
                  Start Time (AM/PM)
                </label>
                <TimePicker12h
                  value={startTime}
                  onChange={setStartTime}
                  ariaLabel="Start Time"
                  className="w-full justify-between"
                />
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-slate-500 block mb-1">
                  End Time (AM/PM)
                </label>
                <TimePicker12h
                  value={endTime}
                  onChange={setEndTime}
                  ariaLabel="End Time"
                  className="w-full justify-between"
                />
              </div>

              {mode === 'daily' && (
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-slate-500 block mb-1">
                    Reminder Alert
                  </label>
                  <select
                    data-block-field="true"
                    value={reminderMinutes}
                    onChange={(e) => setReminderMinutes(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
                  >
                    <option value="">No Reminder</option>
                    <option value="10">10m before</option>
                    <option value="15">15m before</option>
                    <option value="30">30m before</option>
                    <option value="60">1h before</option>
                  </select>
                </div>
              )}

              <div className="flex items-end justify-end">
                <button
                  type="button"
                  data-block-field="true"
                  disabled={saving || !title.trim()}
                  onClick={() => void handleSaveMain()}
                  className="w-full px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-xs"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>{saving ? 'Saving...' : 'Save Task Details'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Subtasks Section with Per-Subtask Assignee & Keyboard Shortcuts */}
          <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                  <Briefcase className="w-3.5 h-3.5 text-sky-500" />
                  <span>
                    Subtasks ({completedSubCount}/{normalizedSubtasks.length})
                  </span>
                </h3>
              </div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[10px] font-mono text-slate-600 dark:text-slate-300">
                <Keyboard className="w-3 h-3 text-sky-500" />
                <span>Ctrl+Enter: Add / Save &amp; Next Block • Tab: Next Field</span>
              </span>
            </div>

            {normalizedSubtasks.length === 0 ? (
              <div className="p-4 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500">
                No subtasks yet. Type below and press <kbd className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 font-mono text-[10px]">Ctrl+Enter</kbd> to add &amp; jump to the next block.
              </div>
            ) : (
              <div className="space-y-2">
                {normalizedSubtasks.map((sub, idx) => (
                  <div
                    key={sub.id}
                    className="flex flex-wrap sm:flex-nowrap items-center gap-2 p-2 rounded-xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800"
                  >
                    <button
                      type="button"
                      disabled={subtaskBusy === `toggle:${sub.id}`}
                      onClick={() => void onSubtaskAction(activeTaskId, 'toggle', { subtaskId: sub.id })}
                      className="cursor-pointer shrink-0 disabled:opacity-50"
                      title={sub.is_completed ? 'Mark incomplete' : 'Mark complete'}
                    >
                      {sub.is_completed ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                      ) : (
                        <Circle className="w-4 h-4 text-slate-400 hover:text-emerald-500" />
                      )}
                    </button>

                    <span className="text-[10px] font-mono text-slate-400 w-5 shrink-0">
                      #{idx + 1}
                    </span>

                    <input
                      type="text"
                      data-block-field="true"
                      value={subtaskDrafts[sub.id] ?? sub.title}
                      onChange={(e) =>
                        setSubtaskDrafts((prev) => ({ ...prev, [sub.id]: e.target.value }))
                      }
                      onBlur={() => void handleCommitSubtaskEdit(sub)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                          e.preventDefault();
                          void handleCommitSubtaskEdit(sub);
                          focusNextBlock(e.currentTarget, false);
                        } else if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleCommitSubtaskEdit(sub);
                          focusNextBlock(e.currentTarget, false);
                        } else if (e.key === 'Tab') {
                          e.preventDefault();
                          void handleCommitSubtaskEdit(sub);
                          focusNextBlock(e.currentTarget, e.shiftKey);
                        }
                      }}
                      className={`flex-1 min-w-[160px] px-2.5 py-1 rounded-lg border border-transparent hover:border-slate-300 dark:hover:border-slate-700 focus:border-sky-500 bg-white dark:bg-slate-950 text-xs font-medium focus:outline-none ${
                        sub.is_completed ? 'line-through text-slate-400' : 'text-slate-900 dark:text-white'
                      }`}
                    />

                    <div className="flex items-center gap-1.5 shrink-0">
                      <UserCheck className="w-3.5 h-3.5 text-violet-500 shrink-0" />
                      <select
                        data-block-field="true"
                        value={
                          sub.assignee_id ||
                          staffList.find(
                            (st) =>
                              st.full_name.toLowerCase().trim() ===
                              (sub.assignee_name || '').toLowerCase().trim()
                          )?.id ||
                          ''
                        }
                        onChange={(e) => void handleAssignSubtask(sub, e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Tab') {
                            e.preventDefault();
                            focusNextBlock(e.currentTarget, e.shiftKey);
                          }
                        }}
                        aria-label={`Assignee for subtask ${idx + 1}`}
                        className="max-w-[160px] px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px] font-semibold"
                      >
                        <option value="">{sub.assignee_name || 'Unassigned'}</option>
                        {staffList.map((st) => (
                          <option key={st.id} value={st.id}>
                            {st.full_name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <button
                      type="button"
                      disabled={subtaskBusy === `delete:${sub.id}`}
                      onClick={() => void onSubtaskAction(activeTaskId, 'delete', { subtaskId: sub.id })}
                      className="p-1 rounded-lg text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
                      title="Delete subtask"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Add New Subtask Block */}
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 p-2.5 rounded-2xl bg-sky-50/70 dark:bg-sky-950/20 border border-sky-200 dark:border-sky-800/40">
              <input
                ref={newSubtaskInputRef}
                type="text"
                data-block-field="true"
                value={newSubtaskTitle}
                onChange={(e) => setNewSubtaskTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                    e.preventDefault();
                    void handleAddSubtask(true);
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleAddSubtask(true);
                  } else if (e.key === 'Tab') {
                    e.preventDefault();
                    focusNextBlock(e.currentTarget, e.shiftKey);
                  }
                }}
                placeholder="New subtask title (Ctrl+Enter to add & stay for next, Tab for assignee)..."
                className="flex-1 min-w-[180px] px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium focus:outline-none focus:border-sky-500"
              />

              <select
                data-block-field="true"
                value={newSubtaskAssigneeId}
                onChange={(e) => setNewSubtaskAssigneeId(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                    e.preventDefault();
                    void handleAddSubtask(true);
                  } else if (e.key === 'Tab') {
                    e.preventDefault();
                    focusNextBlock(e.currentTarget, e.shiftKey);
                  }
                }}
                aria-label="New subtask assignee"
                className="max-w-[170px] px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px] font-semibold"
              >
                <option value="">Assign Subtask...</option>
                {staffList.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.full_name}
                  </option>
                ))}
              </select>

              <button
                type="button"
                data-block-field="true"
                disabled={subtaskBusy === 'add' || !newSubtaskTitle.trim()}
                onClick={() => void handleAddSubtask(true)}
                className="px-3 py-1.5 rounded-xl bg-[#053229] dark:bg-sky-600 hover:opacity-95 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-45 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{subtaskBusy === 'add' ? 'Adding...' : 'Add Subtask'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
