'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AEC_PHASES,
  PhaseKey,
  SCRUM_COLUMNS,
  SCRUM_TASK_PRIORITIES,
  ScrumTaskPriority,
  ScrumTaskRecord,
  ScrumTaskStatus,
  getPhaseDefinition,
} from '@/lib/scrumTypes';
import { AlertTriangle, Lock, Loader2, Trash2, X } from 'lucide-react';

export interface ScrumTaskFormPayload {
  id?: string;
  phase_key: PhaseKey;
  title: string;
  description: string | null;
  status: ScrumTaskStatus;
  priority: ScrumTaskPriority;
  assignee_name: string | null;
  due_date: string | null;
  depends_on_task_id: string | null;
  blocker_reason: string | null;
}

export interface ScrumTaskModalProps {
  isOpen: boolean;
  mode: 'create' | 'edit';
  task: ScrumTaskRecord | null;
  defaultPhase: PhaseKey;
  defaultStatus: ScrumTaskStatus;
  allTasks: ReadonlyArray<ScrumTaskRecord>;
  assigneeSuggestions: ReadonlyArray<string>;
  onClose: () => void;
  onSave: (payload: ScrumTaskFormPayload) => Promise<{ ok: boolean; error?: string }>;
  onDelete?: (taskId: string) => Promise<{ ok: boolean; error?: string }>;
}

const PRIORITY_LABELS: Record<ScrumTaskPriority, string> = {
  critical: 'Critical',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

export default function ScrumTaskModal({
  isOpen,
  mode,
  task,
  defaultPhase,
  defaultStatus,
  allTasks,
  assigneeSuggestions,
  onClose,
  onSave,
  onDelete,
}: ScrumTaskModalProps) {
  const isEditWithTask = mode === 'edit' && Boolean(task);
  const [title, setTitle] = useState(isEditWithTask && task ? task.title : '');
  const [description, setDescription] = useState(
    isEditWithTask && task ? task.description ?? '' : ''
  );
  const [phaseKey, setPhaseKey] = useState<PhaseKey>(
    isEditWithTask && task ? task.phase_key : defaultPhase
  );
  const [status, setStatus] = useState<ScrumTaskStatus>(
    isEditWithTask && task ? task.status : defaultStatus
  );
  const [priority, setPriority] = useState<ScrumTaskPriority>(
    isEditWithTask && task ? task.priority : 'medium'
  );
  const [assigneeName, setAssigneeName] = useState(
    isEditWithTask && task ? task.assignee_name ?? '' : ''
  );
  const [dueDate, setDueDate] = useState(
    isEditWithTask && task ? task.due_date ?? '' : ''
  );
  const [dependsOnTaskId, setDependsOnTaskId] = useState(
    isEditWithTask && task ? task.depends_on_task_id ?? '' : ''
  );
  const [blockerReason, setBlockerReason] = useState(
    isEditWithTask && task ? task.blocker_reason ?? '' : ''
  );
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting && !deleting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, submitting, deleting, onClose]);

  const candidateDependencies = useMemo(() => {
    return allTasks
      .filter((candidate) => {
        if (task && candidate.id === task.id) return false;
        if (task && candidate.depends_on_task_id === task.id) return false;
        return true;
      })
      .sort((a, b) => {
        const orderA = getPhaseDefinition(a.phase_key).order;
        const orderB = getPhaseDefinition(b.phase_key).order;
        if (orderA !== orderB) return orderA - orderB;
        return a.title.localeCompare(b.title);
      });
  }, [allTasks, task]);

  const selectedUpstream = useMemo(() => {
    if (!dependsOnTaskId) return null;
    return allTasks.find((t) => t.id === dependsOnTaskId) ?? null;
  }, [allTasks, dependsOnTaskId]);

  const isSelectedDependencyOpen = Boolean(
    selectedUpstream && selectedUpstream.status !== 'done'
  );

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setFormError('Deliverable title is required.');
      return;
    }

    if (task && dependsOnTaskId && dependsOnTaskId === task.id) {
      setFormError('A task cannot depend on itself.');
      return;
    }

    if (status === 'done' && isSelectedDependencyOpen && selectedUpstream) {
      setFormError(
        `Blocked by "${selectedUpstream.title}". Complete the upstream deliverable before marking this task Done.`
      );
      return;
    }

    setSubmitting(true);
    try {
      const result = await onSave({
        id: mode === 'edit' && task ? task.id : undefined,
        phase_key: phaseKey,
        title: trimmedTitle,
        description: description.trim() ? description.trim() : null,
        status,
        priority,
        assignee_name: assigneeName.trim() ? assigneeName.trim() : null,
        due_date: dueDate.trim() ? dueDate.trim() : null,
        depends_on_task_id: dependsOnTaskId || null,
        blocker_reason: blockerReason.trim() ? blockerReason.trim() : null,
      });

      if (result.ok) {
        onClose();
      } else if (result.error) {
        setFormError(result.error);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!task || !onDelete) return;
    setFormError(null);
    setDeleting(true);
    try {
      const result = await onDelete(task.id);
      if (result.ok) {
        onClose();
      } else if (result.error) {
        setFormError(result.error);
        setConfirmDelete(false);
      }
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="scrum-task-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/45 p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting && !deleting) {
          onClose();
        }
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[#E7E2D9] bg-white text-[#0F172A] shadow-xl">
        <div className="flex items-center justify-between border-b border-[#E7E2D9] bg-[#FAF8F5] px-5 py-4">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[#C85A32]">
              {mode === 'edit' ? 'Update Deliverable' : 'New AEC Deliverable'}
            </p>
            <h3
              id="scrum-task-modal-title"
              className="mt-0.5 text-base font-semibold text-[#0F172A]"
            >
              {mode === 'edit' ? task?.title : 'Create Phase-Gated Task'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting || deleting}
            aria-label="Close modal"
            className="rounded-lg border border-transparent p-1.5 text-[#475569] transition-colors hover:border-[#E7E2D9] hover:bg-white hover:text-[#0F172A]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex flex-1 flex-col overflow-y-auto px-5 py-4"
        >
          {formError && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-medium text-[#DC2626]"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="space-y-4">
            <div>
              <label
                htmlFor="scrum-task-title"
                className="mb-1.5 block text-xs font-semibold text-[#0F172A]"
              >
                Deliverable Title <span className="text-[#DC2626]">*</span>
              </label>
              <input
                id="scrum-task-title"
                type="text"
                required
                maxLength={240}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Issue Structural GFC Slab Drawings — Tower A"
                className="w-full rounded-lg border border-[#E7E2D9] bg-[#FAF8F5] px-3 py-2 text-sm text-[#0F172A] placeholder:text-[#94A3B8] outline-none transition-colors focus:border-[#C85A32] focus:bg-white"
              />
            </div>

            <div>
              <label
                htmlFor="scrum-task-desc"
                className="mb-1.5 block text-xs font-semibold text-[#0F172A]"
              >
                Scope & Acceptance Notes
              </label>
              <textarea
                id="scrum-task-desc"
                rows={3}
                maxLength={4000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Drawing revisions, BOQ freeze checklist, or site handover criteria..."
                className="w-full resize-none rounded-lg border border-[#E7E2D9] bg-[#FAF8F5] px-3 py-2 text-sm text-[#0F172A] placeholder:text-[#94A3B8] outline-none transition-colors focus:border-[#C85A32] focus:bg-white"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="scrum-task-phase"
                  className="mb-1.5 block text-xs font-semibold text-[#0F172A]"
                >
                  AEC Phase Gate
                </label>
                <select
                  id="scrum-task-phase"
                  value={phaseKey}
                  onChange={(e) => setPhaseKey(e.target.value as PhaseKey)}
                  className="w-full rounded-lg border border-[#E7E2D9] bg-[#FAF8F5] px-2.5 py-2 text-sm font-medium text-[#0F172A] outline-none transition-colors focus:border-[#C85A32] focus:bg-white"
                >
                  {AEC_PHASES.map((phase) => (
                    <option key={phase.key} value={phase.key}>
                      0{phase.order} · {phase.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="scrum-task-status"
                  className="mb-1.5 block text-xs font-semibold text-[#0F172A]"
                >
                  Workflow Stage
                </label>
                <select
                  id="scrum-task-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ScrumTaskStatus)}
                  className="w-full rounded-lg border border-[#E7E2D9] bg-[#FAF8F5] px-2.5 py-2 text-sm font-medium text-[#0F172A] outline-none transition-colors focus:border-[#C85A32] focus:bg-white"
                >
                  {SCRUM_COLUMNS.map((col) => {
                    const locked = col.key === 'done' && isSelectedDependencyOpen;
                    return (
                      <option key={col.key} value={col.key} disabled={locked}>
                        {locked ? `${col.label} (Locked)` : col.label}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label
                  htmlFor="scrum-task-priority"
                  className="mb-1.5 block text-xs font-semibold text-[#0F172A]"
                >
                  Priority
                </label>
                <select
                  id="scrum-task-priority"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as ScrumTaskPriority)}
                  className="w-full rounded-lg border border-[#E7E2D9] bg-[#FAF8F5] px-2.5 py-2 text-sm font-medium text-[#0F172A] outline-none transition-colors focus:border-[#C85A32] focus:bg-white"
                >
                  {SCRUM_TASK_PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {PRIORITY_LABELS[p]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="scrum-task-assignee"
                  className="mb-1.5 block text-xs font-semibold text-[#0F172A]"
                >
                  Assignee
                </label>
                <input
                  id="scrum-task-assignee"
                  type="text"
                  list="scrum-assignee-suggestions"
                  maxLength={160}
                  value={assigneeName}
                  onChange={(e) => setAssigneeName(e.target.value)}
                  placeholder="Architect / Site Engineer name"
                  className="w-full rounded-lg border border-[#E7E2D9] bg-[#FAF8F5] px-3 py-2 text-sm text-[#0F172A] placeholder:text-[#94A3B8] outline-none transition-colors focus:border-[#C85A32] focus:bg-white"
                />
                <datalist id="scrum-assignee-suggestions">
                  {assigneeSuggestions.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </div>

              <div>
                <label
                  htmlFor="scrum-task-due"
                  className="mb-1.5 block text-xs font-semibold text-[#0F172A]"
                >
                  Target Due Date
                </label>
                <input
                  id="scrum-task-due"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full rounded-lg border border-[#E7E2D9] bg-[#FAF8F5] px-3 py-2 text-sm text-[#0F172A] outline-none transition-colors focus:border-[#C85A32] focus:bg-white"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="scrum-task-dependency"
                className="mb-1.5 block text-xs font-semibold text-[#0F172A]"
              >
                Upstream Dependency (Hard Gate)
              </label>
              <select
                id="scrum-task-dependency"
                value={dependsOnTaskId}
                onChange={(e) => {
                  const nextDepId = e.target.value;
                  setDependsOnTaskId(nextDepId);
                  if (nextDepId) {
                    const dep = allTasks.find((t) => t.id === nextDepId);
                    if (dep && dep.status !== 'done' && status === 'done') {
                      setStatus('blocked');
                    }
                  }
                }}
                className="w-full rounded-lg border border-[#E7E2D9] bg-[#FAF8F5] px-3 py-2 text-sm text-[#0F172A] outline-none transition-colors focus:border-[#C85A32] focus:bg-white"
              >
                <option value="">No upstream dependency</option>
                {candidateDependencies.map((candidate) => {
                  const candidatePhase = getPhaseDefinition(candidate.phase_key);
                  const statusLabel =
                    SCRUM_COLUMNS.find((c) => c.key === candidate.status)?.label ??
                    candidate.status;
                  return (
                    <option key={candidate.id} value={candidate.id}>
                      [{candidatePhase.shortLabel}] {candidate.title} ({statusLabel})
                    </option>
                  );
                })}
              </select>

              {isSelectedDependencyOpen && selectedUpstream && (
                <div className="mt-2 flex items-start gap-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-[11px] font-medium text-[#DC2626]">
                  <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    Locked: this task cannot be marked <strong>Done</strong> until{' '}
                    <strong>{selectedUpstream.title}</strong> is completed.
                  </span>
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor="scrum-task-blocker"
                className="mb-1.5 block text-xs font-semibold text-[#0F172A]"
              >
                Blocker Reason / Escalation Note
              </label>
              <textarea
                id="scrum-task-blocker"
                rows={2}
                maxLength={1000}
                value={blockerReason}
                onChange={(e) => setBlockerReason(e.target.value)}
                placeholder="e.g., Awaiting municipal fire NOC sign-off or client finish approval"
                className="w-full resize-none rounded-lg border border-[#E7E2D9] bg-[#FAF8F5] px-3 py-2 text-sm text-[#0F172A] placeholder:text-[#94A3B8] outline-none transition-colors focus:border-[#C85A32] focus:bg-white"
              />
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#E7E2D9] pt-4">
            <div>
              {mode === 'edit' && task && onDelete && (
                <>
                  {!confirmDelete ? (
                    <button
                      type="button"
                      disabled={submitting || deleting}
                      onClick={() => setConfirmDelete(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs font-semibold text-[#DC2626] transition-colors hover:bg-[#FEE2E2]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={deleting}
                        onClick={handleDelete}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#DC2626] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#B91C1C]"
                      >
                        {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        disabled={deleting}
                        onClick={() => setConfirmDelete(false)}
                        className="rounded-lg border border-[#E7E2D9] px-2.5 py-2 text-xs font-medium text-[#475569] hover:bg-[#FAF8F5]"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting || deleting}
                className="rounded-lg border border-[#E7E2D9] bg-white px-4 py-2 text-xs font-semibold text-[#475569] transition-colors hover:bg-[#FAF8F5] hover:text-[#0F172A]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || deleting}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#C85A32] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#B24D28] disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {mode === 'edit' ? 'Save Changes' : 'Create Deliverable'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
