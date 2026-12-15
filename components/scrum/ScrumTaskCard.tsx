'use client';

import React from 'react';
import {
  SCRUM_COLUMNS,
  ScrumTaskPriority,
  ScrumTaskRecord,
  ScrumTaskStatus,
  getPhaseDefinition,
  isTaskDependencyBlocked,
} from '@/lib/scrumTypes';
import {
  AlertOctagon,
  Calendar,
  GripVertical,
  Link2,
  Loader2,
  Lock,
  Pencil,
  User,
} from 'lucide-react';

export interface ScrumTaskCardProps {
  task: ScrumTaskRecord;
  allTasks: ReadonlyArray<ScrumTaskRecord>;
  isDragging: boolean;
  isSaving: boolean;
  onDragStart: (e: React.DragEvent<HTMLDivElement>, task: ScrumTaskRecord) => void;
  onDragEnd: () => void;
  onQuickStatusChange: (task: ScrumTaskRecord, nextStatus: ScrumTaskStatus) => void;
  onEdit: (task: ScrumTaskRecord) => void;
}

const PRIORITY_STYLE: Record<
  ScrumTaskPriority,
  { label: string; badgeClass: string }
> = {
  critical: {
    label: 'Critical',
    badgeClass: 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]',
  },
  high: {
    label: 'High',
    badgeClass: 'bg-[#FDF2EE] text-[#C85A32] border-[#F3CFC2]',
  },
  medium: {
    label: 'Medium',
    badgeClass: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
  },
  low: {
    label: 'Low',
    badgeClass: 'bg-[#F8FAFC] text-[#475569] border-[#E2E8F0]',
  },
};

function getInitials(name: string | null): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatShortDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const dt = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (Number.isNaN(dt.getTime())) return isoDate;
  return dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export default function ScrumTaskCard({
  task,
  allTasks,
  isDragging,
  isSaving,
  onDragStart,
  onDragEnd,
  onQuickStatusChange,
  onEdit,
}: ScrumTaskCardProps) {
  const phase = getPhaseDefinition(task.phase_key);
  const priority = PRIORITY_STYLE[task.priority] ?? PRIORITY_STYLE.medium;

  const upstreamTask = task.depends_on_task_id
    ? allTasks.find((t) => t.id === task.depends_on_task_id)
    : undefined;
  const dependencyBlocked = isTaskDependencyBlocked(task, allTasks);
  const upstreamTitle =
    upstreamTask?.title || task.depends_on_task_title || 'Upstream Deliverable';

  const todayIso = new Date().toISOString().slice(0, 10);
  const isOverdue = Boolean(
    task.due_date && task.status !== 'done' && task.due_date < todayIso
  );

  const cardBorderClass = dependencyBlocked
    ? 'border-[#FCA5A5] hover:border-[#EF4444]'
    : task.status === 'blocked'
      ? 'border-[#FECACA] hover:border-[#F87171]'
      : 'border-[#E7E2D9] hover:border-[#C85A32]/50';

  return (
    <div
      draggable={!isSaving}
      onDragStart={(e) => onDragStart(e, task)}
      onDragEnd={onDragEnd}
      className={`group relative rounded-xl border bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all ${cardBorderClass} ${
        isDragging ? 'opacity-45 scale-[0.98]' : 'opacity-100'
      } ${isSaving ? 'pointer-events-none opacity-75' : 'cursor-grab active:cursor-grabbing'}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <GripVertical
            aria-hidden="true"
            className="h-3.5 w-3.5 shrink-0 text-[#94A3B8] group-hover:text-[#475569]"
          />
          <span className="inline-flex items-center rounded-md border border-[#E7E2D9] bg-[#FAF8F5] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#475569]">
            {phase.shortLabel}
          </span>
          <span
            className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${priority.badgeClass}`}
          >
            {priority.label}
          </span>
        </div>

        <div className="flex items-center gap-1">
          {isSaving && (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#C85A32]" />
          )}
          <button
            type="button"
            onClick={() => onEdit(task)}
            aria-label={`Edit task ${task.title}`}
            className="rounded-md p-1 text-[#64748B] transition-colors hover:bg-[#FAF8F5] hover:text-[#0F172A]"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <button
        type="button"
        onClick={() => onEdit(task)}
        className="mt-2 block w-full text-left"
      >
        <h4 className="text-[13.5px] font-semibold leading-snug text-[#0F172A] group-hover:text-[#C85A32] transition-colors">
          {task.title}
        </h4>
        {task.description && (
          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#475569]">
            {task.description}
          </p>
        )}
      </button>

      {dependencyBlocked && (
        <div
          role="status"
          data-testid="dependency-locked-badge"
          className="mt-2.5 flex items-start gap-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-1.5 text-[11px] font-semibold text-[#DC2626]"
        >
          <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span className="leading-snug">Blocked by {upstreamTitle}</span>
        </div>
      )}

      {!dependencyBlocked && task.depends_on_task_id && (
        <div className="mt-2.5 flex items-center gap-1.5 rounded-lg border border-[#DCFCE7] bg-[#F0FDF4] px-2.5 py-1 text-[11px] font-medium text-[#15803D]">
          <Link2 className="h-3 w-3 shrink-0" />
          <span className="truncate">Cleared: {upstreamTitle}</span>
        </div>
      )}

      {task.blocker_reason && (
        <div className="mt-2 flex items-start gap-1.5 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-1.5 text-[11px] text-[#92400E]">
          <AlertOctagon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#D97706]" />
          <span className="line-clamp-2 leading-snug">{task.blocker_reason}</span>
        </div>
      )}

      <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#F1ECE4] pt-2.5 text-[11px] text-[#475569]">
        <div className="flex min-w-0 items-center gap-1.5">
          {task.assignee_name ? (
            <>
              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[#E7E2D9] bg-[#FAF8F5] text-[9px] font-bold text-[#0F172A]">
                {getInitials(task.assignee_name)}
              </span>
              <span className="truncate font-medium text-[#0F172A]">
                {task.assignee_name}
              </span>
            </>
          ) : (
            <span className="inline-flex items-center gap-1 text-[#64748B]">
              <User className="h-3 w-3" />
              Unassigned
            </span>
          )}
        </div>

        {task.due_date && (
          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-[10.5px] font-medium ${
              isOverdue
                ? 'bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA]'
                : 'bg-[#FAF8F5] text-[#475569] border border-[#E7E2D9]'
            }`}
          >
            <Calendar className="h-3 w-3" />
            {formatShortDate(task.due_date)}
          </span>
        )}
      </div>

      <div className="mt-2.5 flex items-center justify-between gap-2">
        <label
          htmlFor={`move-task-${task.id}`}
          className="text-[10px] font-semibold uppercase tracking-wide text-[#64748B]"
        >
          Stage
        </label>
        <div className="flex items-center gap-1.5">
          {dependencyBlocked && (
            <span
              title={`Cannot move to Done until "${upstreamTitle}" is completed`}
              className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#DC2626]"
            >
              <Lock className="h-3 w-3" />
              Done locked
            </span>
          )}
          <select
            id={`move-task-${task.id}`}
            aria-label={`Change status for ${task.title}`}
            value={task.status}
            disabled={isSaving}
            onChange={(e) =>
              onQuickStatusChange(task, e.target.value as ScrumTaskStatus)
            }
            className="rounded-lg border border-[#E7E2D9] bg-[#FAF8F5] px-2 py-1 text-[11px] font-semibold text-[#0F172A] outline-none transition-colors focus:border-[#C85A32] hover:border-[#C85A32]/60"
          >
            {SCRUM_COLUMNS.map((col) => {
              const lockDoneOption = col.key === 'done' && dependencyBlocked;
              return (
                <option
                  key={col.key}
                  value={col.key}
                  disabled={lockDoneOption}
                >
                  {lockDoneOption ? `${col.label} (Locked)` : col.label}
                </option>
              );
            })}
          </select>
        </div>
      </div>
    </div>
  );
}
