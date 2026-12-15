'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';
import { isExecutiveRole } from '@/lib/projectAccess';
import { studioToast } from '@/lib/toast';
import {
  AEC_PHASES,
  DependencyConflictResponse,
  PhaseGate,
  PhaseKey,
  SCRUM_COLUMNS,
  SCRUM_TASK_PRIORITIES,
  ScrumBoardResponse,
  ScrumProjectSummary,
  ScrumTaskPriority,
  ScrumTaskRecord,
  ScrumTaskStatus,
  getPhaseDefinition,
  isTaskDependencyBlocked,
} from '@/lib/scrumTypes';
import PhaseGateStepper from '@/components/scrum/PhaseGateStepper';
import ScrumTaskCard from '@/components/scrum/ScrumTaskCard';
import ScrumTaskModal, {
  ScrumTaskFormPayload,
} from '@/components/scrum/ScrumTaskModal';
import {
  AlertOctagon,
  ArrowLeft,
  ArrowUpRight,
  Building2,
  Filter,
  Kanban,
  LayoutDashboard,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';

export interface AecPhaseScrumWorkspaceProps {
  projectId: string;
  routeVariant?: 'scrum' | 'overview';
}

type RealtimeConnectionState = 'connecting' | 'live' | 'offline';

function extractTaskPayload(payload: unknown): {
  task: ScrumTaskRecord | null;
  phase_gates?: PhaseGate[];
} {
  if (!payload || typeof payload !== 'object') return { task: null };
  const record = payload as Record<string, unknown>;
  if (record.task && typeof record.task === 'object') {
    return {
      task: record.task as ScrumTaskRecord,
      phase_gates: Array.isArray(record.phase_gates)
        ? (record.phase_gates as PhaseGate[])
        : undefined,
    };
  }
  if (typeof record.id === 'string' && typeof record.title === 'string') {
    return { task: record as unknown as ScrumTaskRecord };
  }
  return { task: null };
}

function isDependencyConflict(
  payload: unknown
): payload is DependencyConflictResponse {
  if (!payload || typeof payload !== 'object') return false;
  return (payload as Record<string, unknown>).error === 'DEPENDENCY_BLOCKED';
}

function formatSyncTime(date: Date | null): string {
  if (!date) return 'Syncing…';
  return date.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export default function AecPhaseScrumWorkspace({
  projectId,
  routeVariant = 'scrum',
}: AecPhaseScrumWorkspaceProps) {
  const supabase = useMemo(() => createClient(), []);
  const { user } = useAuth();
  const isExec = isExecutiveRole(
    user?.department,
    user?.role_title,
    user?.designation,
    user?.email,
    user?.full_name
  );

  const [project, setProject] = useState<ScrumProjectSummary | null>(null);
  const [phaseGates, setPhaseGates] = useState<PhaseGate[]>([]);
  const [tasks, setTasks] = useState<ScrumTaskRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [realtimeState, setRealtimeState] =
    useState<RealtimeConnectionState>('connecting');

  const [selectedPhase, setSelectedPhase] = useState<PhaseKey | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<ScrumTaskPriority | 'all'>('all');
  const [blockedOnly, setBlockedOnly] = useState(false);

  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dragOverColumn, setDragOverColumn] = useState<ScrumTaskStatus | null>(null);
  const [savingTaskIds, setSavingTaskIds] = useState<Set<string>>(new Set());

  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('create');
  const [editingTask, setEditingTask] = useState<ScrumTaskRecord | null>(null);
  const [modalDefaultStatus, setModalDefaultStatus] =
    useState<ScrumTaskStatus>('todo');

  const realtimeDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchBoard = useCallback(
    async (opts?: { silent?: boolean }) => {
      const silent = Boolean(opts?.silent);
      if (!silent) {
        setRefreshing(true);
      }

      try {
        const res = await fetch(
          `/api/scrum/tasks?project_id=${encodeURIComponent(projectId)}`,
          {
            method: 'GET',
            credentials: 'include',
            cache: 'no-store',
          }
        );

        const body = await res.json().catch(() => null);

        if (!res.ok) {
          const msg =
            (body && typeof body === 'object' && 'error' in body && typeof body.error === 'string'
              ? body.error
              : null) ||
            (body && typeof body === 'object' && 'message' in body && typeof body.message === 'string'
              ? body.message
              : null) ||
            `Unable to load project board (${res.status})`;
          if (mountedRef.current) {
            setLoadError(msg);
          }
          return;
        }

        const data = body as ScrumBoardResponse;
        if (mountedRef.current) {
          setProject(data.project ?? null);
          setPhaseGates(Array.isArray(data.phase_gates) ? data.phase_gates : []);
          setTasks(Array.isArray(data.tasks) ? data.tasks : []);
          setLoadError(null);
          setLastSyncedAt(new Date());
        }
      } catch (err) {
        if (mountedRef.current) {
          setLoadError(
            err instanceof Error
              ? err.message
              : 'Network error while fetching AEC Scrum board'
          );
        }
      } finally {
        if (mountedRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [projectId]
  );

  useEffect(() => {
    let cancelled = false;
    const loadInitial = async () => {
      try {
        const res = await fetch(
          `/api/scrum/tasks?project_id=${encodeURIComponent(projectId)}`,
          {
            method: 'GET',
            credentials: 'include',
            cache: 'no-store',
          }
        );

        const body = await res.json().catch(() => null);
        if (cancelled || !mountedRef.current) return;

        if (!res.ok) {
          const msg =
            (body && typeof body === 'object' && 'error' in body && typeof body.error === 'string'
              ? body.error
              : null) ||
            (body && typeof body === 'object' && 'message' in body && typeof body.message === 'string'
              ? body.message
              : null) ||
            `Unable to load project board (${res.status})`;
          setLoadError(msg);
          return;
        }

        const data = body as ScrumBoardResponse;
        setProject(data.project ?? null);
        setPhaseGates(Array.isArray(data.phase_gates) ? data.phase_gates : []);
        setTasks(Array.isArray(data.tasks) ? data.tasks : []);
        setLoadError(null);
        setLastSyncedAt(new Date());
      } catch (err) {
        if (!cancelled && mountedRef.current) {
          setLoadError(
            err instanceof Error
              ? err.message
              : 'Network error while fetching AEC Scrum board'
          );
        }
      } finally {
        if (!cancelled && mountedRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    };

    void loadInitial();
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  const scheduleRealtimeRefresh = useCallback(() => {
    if (realtimeDebounceRef.current) {
      clearTimeout(realtimeDebounceRef.current);
    }
    realtimeDebounceRef.current = setTimeout(() => {
      void fetchBoard({ silent: true });
    }, 250);
  }, [fetchBoard]);

  useEffect(() => {
    if (!projectId) return;

    const channel = supabase
      .channel(`aec-scrum-live-${projectId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'scrum_tasks',
          filter: `project_id=eq.${projectId}`,
        },
        () => {
          scheduleRealtimeRefresh();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'project_phase_gates',
          filter: `project_id=eq.${projectId}`,
        },
        () => {
          scheduleRealtimeRefresh();
        }
      )
      .subscribe((status) => {
        if (!mountedRef.current) return;
        if (status === 'SUBSCRIBED') {
          setRealtimeState('live');
        } else if (
          status === 'CHANNEL_ERROR' ||
          status === 'TIMED_OUT' ||
          status === 'CLOSED'
        ) {
          setRealtimeState('offline');
        } else {
          setRealtimeState('connecting');
        }
      });

    return () => {
      if (realtimeDebounceRef.current) {
        clearTimeout(realtimeDebounceRef.current);
        realtimeDebounceRef.current = null;
      }
      void supabase.removeChannel(channel);
    };
  }, [projectId, supabase, scheduleRealtimeRefresh]);

  const draggedTask = useMemo(
    () => (draggedTaskId ? tasks.find((t) => t.id === draggedTaskId) ?? null : null),
    [draggedTaskId, tasks]
  );

  const isDraggedTaskDependencyBlocked = useMemo(
    () => (draggedTask ? isTaskDependencyBlocked(draggedTask, tasks) : false),
    [draggedTask, tasks]
  );

  const resolveUpstreamTitle = useCallback(
    (task: ScrumTaskRecord): string => {
      if (!task.depends_on_task_id) return 'Upstream Deliverable';
      const upstream = tasks.find((t) => t.id === task.depends_on_task_id);
      return (
        upstream?.title || task.depends_on_task_title || 'Upstream Deliverable'
      );
    },
    [tasks]
  );

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((t) => {
      if (selectedPhase !== 'all' && t.phase_key !== selectedPhase) {
        return false;
      }
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) {
        return false;
      }
      if (blockedOnly) {
        const depBlocked = isTaskDependencyBlocked(t, tasks);
        if (t.status !== 'blocked' && !depBlocked) return false;
      }
      if (q) {
        const haystack = [
          t.title,
          t.description ?? '',
          t.assignee_name ?? '',
          t.blocker_reason ?? '',
          t.depends_on_task_title ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [tasks, selectedPhase, priorityFilter, blockedOnly, searchQuery]);

  const tasksByColumn = useMemo(() => {
    const map: Record<ScrumTaskStatus, ScrumTaskRecord[]> = {
      todo: [],
      in_progress: [],
      in_review: [],
      blocked: [],
      done: [],
    };
    for (const task of filteredTasks) {
      map[task.status].push(task);
    }
    for (const key of Object.keys(map) as ScrumTaskStatus[]) {
      map[key].sort((a, b) => a.position - b.position);
    }
    return map;
  }, [filteredTasks]);

  const projectOwner = project?.project_owner ?? null;
  const assigneeSuggestions = useMemo(() => {
    const set = new Set<string>();
    for (const t of tasks) {
      if (t.assignee_name?.trim()) set.add(t.assignee_name.trim());
    }
    if (projectOwner?.trim()) {
      set.add(projectOwner.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [tasks, projectOwner]);

  const summaryStats = useMemo(() => {
    const total = tasks.length;
    const done = tasks.filter((t) => t.status === 'done').length;
    const blocked = tasks.filter(
      (t) => t.status === 'blocked' || isTaskDependencyBlocked(t, tasks)
    ).length;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    return { total, done, blocked, pct };
  }, [tasks]);

  const markSaving = useCallback((taskId: string, active: boolean) => {
    setSavingTaskIds((prev) => {
      const next = new Set(prev);
      if (active) next.add(taskId);
      else next.delete(taskId);
      return next;
    });
  }, []);

  const handleStatusMove = useCallback(
    async (task: ScrumTaskRecord, nextStatus: ScrumTaskStatus) => {
      if (task.status === nextStatus) return;

      if (nextStatus === 'done' && isTaskDependencyBlocked(task, tasks)) {
        const upstreamTitle = resolveUpstreamTitle(task);
        studioToast.error(
          `Blocked by ${upstreamTitle}`,
          `Complete "${upstreamTitle}" before moving "${task.title}" to Done.`
        );
        return;
      }

      const previousTasks = tasks;
      const optimisticTasks = tasks.map((item) => {
        if (item.id === task.id) {
          return {
            ...item,
            status: nextStatus,
            completed_at:
              nextStatus === 'done' ? new Date().toISOString() : null,
          };
        }
        if (item.depends_on_task_id === task.id) {
          return {
            ...item,
            depends_on_task_status: nextStatus,
          };
        }
        return item;
      });

      setTasks(optimisticTasks);
      markSaving(task.id, true);

      try {
        const res = await fetch('/api/scrum/tasks', {
          method: 'PATCH',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: task.id,
            project_id: projectId,
            status: nextStatus,
          }),
        });

        const body = await res.json().catch(() => null);

        if (res.status === 409 && isDependencyConflict(body)) {
          setTasks(previousTasks);
          const blockingTitle =
            body.blocking_task_title || resolveUpstreamTitle(task);
          studioToast.error(
            `Blocked by ${blockingTitle}`,
            body.message ||
              `Complete "${blockingTitle}" before moving "${task.title}" to Done.`
          );
          void fetchBoard({ silent: true });
          return;
        }

        if (!res.ok) {
          setTasks(previousTasks);
          const errMsg =
            (body && typeof body === 'object' && 'message' in body && typeof body.message === 'string'
              ? body.message
              : null) ||
            (body && typeof body === 'object' && 'error' in body && typeof body.error === 'string'
              ? body.error
              : null) ||
            'Could not update task status.';
          studioToast.error('Move failed', errMsg);
          return;
        }

        const extracted = extractTaskPayload(body);
        if (extracted.task && mountedRef.current) {
          const updated = extracted.task;
          setTasks((curr) =>
            curr.map((item) => {
              if (item.id === updated.id) return updated;
              if (item.depends_on_task_id === updated.id) {
                return {
                  ...item,
                  depends_on_task_title: updated.title,
                  depends_on_task_status: updated.status,
                };
              }
              return item;
            })
          );
        }
        if (extracted.phase_gates && mountedRef.current) {
          setPhaseGates(extracted.phase_gates);
        }

        const targetCol = SCRUM_COLUMNS.find((c) => c.key === nextStatus);
        studioToast.success(
          `Moved to ${targetCol?.label ?? nextStatus}`,
          task.title
        );
        void fetchBoard({ silent: true });
      } catch {
        setTasks(previousTasks);
        studioToast.error(
          'Network error',
          'Could not reach server. Task reverted to previous column.'
        );
      } finally {
        markSaving(task.id, false);
      }
    },
    [tasks, projectId, resolveUpstreamTitle, markSaving, fetchBoard]
  );

  const handleSaveTask = useCallback(
    async (
      payload: ScrumTaskFormPayload
    ): Promise<{ ok: boolean; error?: string }> => {
      const isEdit = Boolean(payload.id);
      const method = isEdit ? 'PATCH' : 'POST';
      const requestBody = isEdit
        ? {
            id: payload.id,
            project_id: projectId,
            phase_key: payload.phase_key,
            title: payload.title,
            description: payload.description,
            status: payload.status,
            priority: payload.priority,
            assignee_name: payload.assignee_name,
            due_date: payload.due_date,
            depends_on_task_id: payload.depends_on_task_id,
            blocker_reason: payload.blocker_reason,
          }
        : {
            project_id: projectId,
            phase_key: payload.phase_key,
            title: payload.title,
            description: payload.description,
            status: payload.status,
            priority: payload.priority,
            assignee_name: payload.assignee_name,
            due_date: payload.due_date,
            depends_on_task_id: payload.depends_on_task_id,
            blocker_reason: payload.blocker_reason,
          };

      try {
        const res = await fetch('/api/scrum/tasks', {
          method,
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(requestBody),
        });

        const body = await res.json().catch(() => null);

        if (res.status === 409 && isDependencyConflict(body)) {
          const blockingTitle = body.blocking_task_title || 'Upstream Deliverable';
          const msg =
            body.message ||
            `Complete "${blockingTitle}" before marking this deliverable Done.`;
          studioToast.error(`Blocked by ${blockingTitle}`, msg);
          void fetchBoard({ silent: true });
          return { ok: false, error: msg };
        }

        if (!res.ok) {
          const msg =
            (body && typeof body === 'object' && 'message' in body && typeof body.message === 'string'
              ? body.message
              : null) ||
            (body && typeof body === 'object' && 'error' in body && typeof body.error === 'string'
              ? body.error
              : null) ||
            `Failed to save deliverable (${res.status})`;
          studioToast.error('Save failed', msg);
          return { ok: false, error: msg };
        }

        const extracted = extractTaskPayload(body);
        if (extracted.task && mountedRef.current) {
          const saved = extracted.task;
          setTasks((curr) => {
            const exists = curr.some((t) => t.id === saved.id);
            if (exists) {
              return curr.map((item) => {
                if (item.id === saved.id) return saved;
                if (item.depends_on_task_id === saved.id) {
                  return {
                    ...item,
                    depends_on_task_title: saved.title,
                    depends_on_task_status: saved.status,
                  };
                }
                return item;
              });
            }
            return [...curr, saved];
          });
        }
        if (extracted.phase_gates && mountedRef.current) {
          setPhaseGates(extracted.phase_gates);
        }

        studioToast.success(
          isEdit ? 'Deliverable updated' : 'Deliverable created',
          payload.title
        );
        void fetchBoard({ silent: true });
        return { ok: true };
      } catch {
        const msg = 'Network error while saving deliverable.';
        studioToast.error('Save failed', msg);
        return { ok: false, error: msg };
      }
    },
    [projectId, fetchBoard]
  );

  const handleDeleteTask = useCallback(
    async (taskId: string): Promise<{ ok: boolean; error?: string }> => {
      const previousTasks = tasks;
      const target = tasks.find((t) => t.id === taskId);
      setTasks((curr) =>
        curr
          .filter((t) => t.id !== taskId)
          .map((t) =>
            t.depends_on_task_id === taskId
              ? {
                  ...t,
                  depends_on_task_id: null,
                  depends_on_task_title: null,
                  depends_on_task_status: null,
                }
              : t
          )
      );

      try {
        const res = await fetch(
          `/api/scrum/tasks?id=${encodeURIComponent(taskId)}`,
          {
            method: 'DELETE',
            credentials: 'include',
          }
        );

        const body = await res.json().catch(() => null);
        if (!res.ok) {
          setTasks(previousTasks);
          const msg =
            (body && typeof body === 'object' && 'error' in body && typeof body.error === 'string'
              ? body.error
              : null) || 'Could not delete deliverable.';
          studioToast.error('Delete failed', msg);
          return { ok: false, error: msg };
        }

        studioToast.success(
          'Deliverable removed',
          target?.title ?? 'Task deleted'
        );
        void fetchBoard({ silent: true });
        return { ok: true };
      } catch {
        setTasks(previousTasks);
        const msg = 'Network error while deleting deliverable.';
        studioToast.error('Delete failed', msg);
        return { ok: false, error: msg };
      }
    },
    [tasks, fetchBoard]
  );

  const openCreateModal = useCallback(
    (status: ScrumTaskStatus = 'todo') => {
      setModalMode('create');
      setEditingTask(null);
      setModalDefaultStatus(status);
      setModalOpen(true);
    },
    []
  );

  const openEditModal = useCallback((task: ScrumTaskRecord) => {
    setModalMode('edit');
    setEditingTask(task);
    setModalDefaultStatus(task.status);
    setModalOpen(true);
  }, []);

  const handleCardDragStart = useCallback(
    (e: React.DragEvent<HTMLDivElement>, task: ScrumTaskRecord) => {
      setDraggedTaskId(task.id);
      e.dataTransfer.setData('text/plain', task.id);
      e.dataTransfer.effectAllowed = 'move';
    },
    []
  );

  const handleCardDragEnd = useCallback(() => {
    setDraggedTaskId(null);
    setDragOverColumn(null);
  }, []);

  const handleColumnDragOver = useCallback(
    (e: React.DragEvent<HTMLDivElement>, columnKey: ScrumTaskStatus) => {
      e.preventDefault();
      if (columnKey === 'done' && isDraggedTaskDependencyBlocked) {
        e.dataTransfer.dropEffect = 'none';
      } else {
        e.dataTransfer.dropEffect = 'move';
      }
      if (dragOverColumn !== columnKey) {
        setDragOverColumn(columnKey);
      }
    },
    [isDraggedTaskDependencyBlocked, dragOverColumn]
  );

  const handleColumnDragLeave = useCallback(
    (e: React.DragEvent<HTMLDivElement>, columnKey: ScrumTaskStatus) => {
      const related = e.relatedTarget as Node | null;
      if (related && e.currentTarget.contains(related)) return;
      if (dragOverColumn === columnKey) {
        setDragOverColumn(null);
      }
    },
    [dragOverColumn]
  );

  const handleColumnDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>, columnKey: ScrumTaskStatus) => {
      e.preventDefault();
      const droppedId = e.dataTransfer.getData('text/plain') || draggedTaskId;
      setDraggedTaskId(null);
      setDragOverColumn(null);

      if (!droppedId) return;
      const task = tasks.find((t) => t.id === droppedId);
      if (!task) return;

      if (columnKey === 'done' && isTaskDependencyBlocked(task, tasks)) {
        const upstreamTitle = resolveUpstreamTitle(task);
        studioToast.error(
          `Blocked by ${upstreamTitle}`,
          `Cannot drop "${task.title}" into Done until "${upstreamTitle}" is completed.`
        );
        return;
      }

      void handleStatusMove(task, columnKey);
    },
    [draggedTaskId, tasks, resolveUpstreamTitle, handleStatusMove]
  );

  const hasActiveFilters =
    selectedPhase !== 'all' ||
    searchQuery.trim().length > 0 ||
    priorityFilter !== 'all' ||
    blockedOnly;

  const activePhaseDef =
    selectedPhase !== 'all' ? getPhaseDefinition(selectedPhase) : null;

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#FAF8F5] text-[#0F172A]">
      <div className="mx-auto max-w-[1600px] space-y-5 px-4 py-5 sm:px-6 lg:px-8">
        {/* Top Executive Header */}
        <header className="rounded-2xl border border-[#E7E2D9] bg-white px-5 py-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F1ECE4] pb-3.5">
            <nav
              aria-label="Project Workspace Navigation"
              className="flex flex-wrap items-center gap-2 text-xs font-medium"
            >
              {isExec && (
                <>
                  <Link
                    href="/executive/dashboard"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7E2D9] bg-[#FAF8F5] px-2.5 py-1.5 font-semibold text-[#0F172A] transition-colors hover:border-[#C85A32] hover:text-[#C85A32]"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Executive Command Center
                  </Link>
                  <Link
                    href="/dashboard"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7E2D9] bg-white px-2.5 py-1.5 text-[#475569] transition-colors hover:border-[#C85A32]/60 hover:text-[#0F172A]"
                  >
                    <LayoutDashboard className="h-3.5 w-3.5" />
                    Pipeline Matrix
                  </Link>
                </>
              )}
              {routeVariant === 'overview' ? (
                <Link
                  href={`/projects/${encodeURIComponent(projectId)}/scrum`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#F3CFC2] bg-[#FDF2EE] px-2.5 py-1.5 font-semibold text-[#C85A32] transition-colors hover:bg-[#C85A32] hover:text-white"
                >
                  <Kanban className="h-3.5 w-3.5" />
                  Dedicated Scrum View
                  <ArrowUpRight className="h-3 w-3" />
                </Link>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#F3CFC2] bg-[#FDF2EE] px-2.5 py-1.5 font-semibold text-[#C85A32]">
                  <Kanban className="h-3.5 w-3.5" />
                  Phase-Gated Scrum Board
                </span>
              )}
            </nav>

            <div className="flex flex-wrap items-center gap-2">
              <div
                title="Live Supabase Realtime subscription on scrum_tasks and project_phase_gates"
                className="inline-flex items-center gap-2 rounded-lg border border-[#E7E2D9] bg-[#FAF8F5] px-2.5 py-1.5 text-[11px] font-medium text-[#475569]"
              >
                {realtimeState === 'live' ? (
                  <>
                    <span className="relative flex h-2 w-2">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#16A34A] opacity-75" />
                      <span className="relative inline-flex h-2 w-2 rounded-full bg-[#16A34A]" />
                    </span>
                    <Wifi className="h-3 w-3 text-[#16A34A]" />
                    <span className="font-semibold text-[#15803D]">Live Sync</span>
                  </>
                ) : realtimeState === 'connecting' ? (
                  <>
                    <span className="h-2 w-2 rounded-full bg-[#D97706]" />
                    <span className="font-semibold text-[#B45309]">Connecting</span>
                  </>
                ) : (
                  <>
                    <WifiOff className="h-3 w-3 text-[#64748B]" />
                    <span className="font-semibold text-[#475569]">Standby</span>
                  </>
                )}
                <span className="text-[#CBD5E1]">|</span>
                <span className="font-mono text-[10.5px] text-[#64748B]">
                  {formatSyncTime(lastSyncedAt)}
                </span>
              </div>

              <button
                type="button"
                onClick={() => void fetchBoard({ silent: false })}
                disabled={refreshing}
                aria-label="Refresh board"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7E2D9] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#475569] transition-colors hover:border-[#C85A32]/60 hover:text-[#0F172A] disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin text-[#C85A32]' : ''}`}
                />
                Sync
              </button>

              <button
                type="button"
                onClick={() => openCreateModal('todo')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#C85A32] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#B24D28]"
              >
                <Plus className="h-3.5 w-3.5" />
                New Deliverable
              </button>
            </div>
          </div>

          <div className="mt-3.5 flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-md border border-[#E7E2D9] bg-[#FAF8F5] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#475569]">
                  <Building2 className="h-3 w-3 text-[#C85A32]" />
                  {project?.project_code || 'AEC-PRJ'}
                </span>
                {project?.status && (
                  <span className="rounded-md border border-[#E7E2D9] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#475569]">
                    {project.status}
                  </span>
                )}
                {project?.client_name && (
                  <span className="text-xs text-[#475569]">
                    Client: <strong className="font-semibold text-[#0F172A]">{project.client_name}</strong>
                  </span>
                )}
              </div>
              <h1 className="mt-1.5 truncate text-xl font-bold tracking-tight text-[#0F172A] sm:text-2xl">
                {project?.project_name || (loading ? 'Loading Project Workspace…' : 'AEC Project Board')}
              </h1>
              {project?.project_owner && (
                <p className="mt-0.5 text-xs text-[#475569]">
                  Principal / Owner: <span className="font-medium text-[#0F172A]">{project.project_owner}</span>
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="rounded-xl border border-[#E7E2D9] bg-[#FAF8F5] px-3.5 py-2">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                  Completion
                </p>
                <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-[#0F172A]">
                  {summaryStats.pct}%{' '}
                  <span className="text-xs font-normal text-[#475569]">
                    ({summaryStats.done}/{summaryStats.total})
                  </span>
                </p>
              </div>

              <div
                className={`rounded-xl border px-3.5 py-2 ${
                  summaryStats.blocked > 0
                    ? 'border-[#FECACA] bg-[#FEF2F2]'
                    : 'border-[#E7E2D9] bg-[#FAF8F5]'
                }`}
              >
                <p
                  className={`text-[10px] font-semibold uppercase tracking-wider ${
                    summaryStats.blocked > 0 ? 'text-[#DC2626]' : 'text-[#64748B]'
                  }`}
                >
                  Blocked / Locked
                </p>
                <p
                  className={`mt-0.5 font-mono text-base font-bold tabular-nums ${
                    summaryStats.blocked > 0 ? 'text-[#DC2626]' : 'text-[#0F172A]'
                  }`}
                >
                  {summaryStats.blocked}
                </p>
              </div>
            </div>
          </div>
        </header>

        {/* Horizontal AEC Phase Gate Stepper */}
        <PhaseGateStepper
          phaseGates={phaseGates}
          tasks={tasks}
          selectedPhase={selectedPhase}
          onSelectPhase={setSelectedPhase}
        />

        {/* Compact Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E7E2D9] bg-white px-4 py-2.5">
          <div className="flex flex-1 flex-wrap items-center gap-2.5">
            <div className="relative min-w-[220px] flex-1 max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search deliverables, assignees, blockers…"
                aria-label="Search deliverables"
                className="w-full rounded-lg border border-[#E7E2D9] bg-[#FAF8F5] py-1.5 pl-8 pr-3 text-xs text-[#0F172A] placeholder:text-[#94A3B8] outline-none transition-colors focus:border-[#C85A32] focus:bg-white"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1">
              <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[#64748B]">
                <Filter className="h-3 w-3" />
                Priority:
              </span>
              <button
                type="button"
                onClick={() => setPriorityFilter('all')}
                className={`rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors ${
                  priorityFilter === 'all'
                    ? 'border-[#C85A32] bg-[#FDF2EE] text-[#C85A32]'
                    : 'border-[#E7E2D9] bg-white text-[#475569] hover:bg-[#FAF8F5]'
                }`}
              >
                All
              </button>
              {SCRUM_TASK_PRIORITIES.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPriorityFilter(p)}
                  className={`rounded-md border px-2 py-1 text-[11px] font-semibold capitalize transition-colors ${
                    priorityFilter === p
                      ? 'border-[#C85A32] bg-[#FDF2EE] text-[#C85A32]'
                      : 'border-[#E7E2D9] bg-white text-[#475569] hover:bg-[#FAF8F5]'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setBlockedOnly((v) => !v)}
              aria-pressed={blockedOnly}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                blockedOnly
                  ? 'border-[#DC2626] bg-[#FEF2F2] text-[#DC2626]'
                  : 'border-[#E7E2D9] bg-white text-[#475569] hover:bg-[#FAF8F5]'
              }`}
            >
              <AlertOctagon className="h-3 w-3" />
              Blocked / Locked Only
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs text-[#475569]">
            {activePhaseDef && (
              <span className="rounded-md border border-[#F3CFC2] bg-[#FDF2EE] px-2 py-0.5 text-[11px] font-semibold text-[#C85A32]">
                Phase: {activePhaseDef.label}
              </span>
            )}
            <span className="font-mono text-[11px] tabular-nums">
              Showing {filteredTasks.length} of {tasks.length}
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setSelectedPhase('all');
                  setSearchQuery('');
                  setPriorityFilter('all');
                  setBlockedOnly(false);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-[#E7E2D9] px-2 py-0.5 text-[11px] font-semibold text-[#475569] hover:bg-[#FAF8F5] hover:text-[#0F172A]"
              >
                <X className="h-3 w-3" />
                Reset
              </button>
            )}
          </div>
        </div>

        {/* Error Banner */}
        {loadError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#DC2626]"
          >
            <div className="flex items-center gap-2 font-medium">
              <AlertOctagon className="h-4 w-4 shrink-0" />
              <span>{loadError}</span>
            </div>
            <button
              type="button"
              onClick={() => void fetchBoard({ silent: false })}
              className="rounded-lg border border-[#FECACA] bg-white px-3 py-1 text-xs font-semibold text-[#DC2626] hover:bg-[#FEE2E2]"
            >
              Retry
            </button>
          </div>
        )}

        {/* Loading Skeleton */}
        {loading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-5">
            {SCRUM_COLUMNS.map((col) => (
              <div
                key={col.key}
                className="rounded-2xl border border-[#E7E2D9] bg-white p-3.5"
              >
                <div className="h-5 w-28 rounded bg-[#F1ECE4]" />
                <div className="mt-3 space-y-3">
                  <div className="h-28 rounded-xl bg-[#FAF8F5]" />
                  <div className="h-24 rounded-xl bg-[#FAF8F5]" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          /* 5-Column AEC Phase-Gated Scrum Board */
          <section
            aria-label="Scrum Kanban Columns"
            className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-5"
          >
            {SCRUM_COLUMNS.map((col) => {
              const columnTasks = tasksByColumn[col.key];
              const isDropTarget = dragOverColumn === col.key;
              const isLockedDoneDrop =
                col.key === 'done' &&
                Boolean(draggedTask) &&
                isDraggedTaskDependencyBlocked;

              let columnSurfaceClass =
                'border-[#E7E2D9] bg-[#F5F1EA]/70';
              if (isLockedDoneDrop) {
                columnSurfaceClass = isDropTarget
                  ? 'border-[#DC2626] bg-[#FEF2F2] ring-2 ring-[#DC2626]/25'
                  : 'border-[#FCA5A5] bg-[#FEF2F2]/60';
              } else if (isDropTarget) {
                columnSurfaceClass =
                  'border-[#C85A32] bg-[#FDF8F5] ring-2 ring-[#C85A32]/20';
              }

              return (
                <div
                  key={col.key}
                  onDragOver={(e) => handleColumnDragOver(e, col.key)}
                  onDragLeave={(e) => handleColumnDragLeave(e, col.key)}
                  onDrop={(e) => handleColumnDrop(e, col.key)}
                  className={`flex min-h-[420px] flex-col rounded-2xl border p-3 transition-all ${columnSurfaceClass}`}
                >
                  <div className="mb-3 flex items-center justify-between gap-2 px-1">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: col.accentHex }}
                      />
                      <h3 className="text-xs font-bold uppercase tracking-[0.06em] text-[#0F172A]">
                        {col.label}
                      </h3>
                      <span className="rounded-md border border-[#E7E2D9] bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[#475569]">
                        {columnTasks.length}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => openCreateModal(col.key)}
                      aria-label={`Add task to ${col.label}`}
                      className="rounded-md p-1 text-[#475569] transition-colors hover:bg-white hover:text-[#C85A32]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {isLockedDoneDrop && draggedTask && (
                    <div
                      role="status"
                      className="mb-2.5 flex items-start gap-2 rounded-xl border border-[#FECACA] bg-white px-3 py-2 text-[11px] font-semibold text-[#DC2626]"
                    >
                      <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>
                        Done locked — Blocked by {resolveUpstreamTitle(draggedTask)}
                      </span>
                    </div>
                  )}

                  <div className="flex flex-1 flex-col gap-2.5">
                    {columnTasks.length === 0 ? (
                      <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-[#DDD6C9] bg-white/60 px-3 py-8 text-center">
                        <p className="text-xs font-medium text-[#64748B]">
                          No deliverables in {col.label}
                        </p>
                        <button
                          type="button"
                          onClick={() => openCreateModal(col.key)}
                          className="mt-2 inline-flex items-center gap-1 rounded-md border border-[#E7E2D9] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#475569] transition-colors hover:border-[#C85A32] hover:text-[#C85A32]"
                        >
                          <Plus className="h-3 w-3" />
                          Add Deliverable
                        </button>
                      </div>
                    ) : (
                      columnTasks.map((task) => (
                        <ScrumTaskCard
                          key={task.id}
                          task={task}
                          allTasks={tasks}
                          isDragging={draggedTaskId === task.id}
                          isSaving={savingTaskIds.has(task.id)}
                          onDragStart={handleCardDragStart}
                          onDragEnd={handleCardDragEnd}
                          onQuickStatusChange={(t, nextStatus) =>
                            void handleStatusMove(t, nextStatus)
                          }
                          onEdit={openEditModal}
                        />
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </section>
        )}
      </div>

      {modalOpen && (
        <ScrumTaskModal
          key={modalMode === 'edit' && editingTask ? `edit-${editingTask.id}` : `create-${modalDefaultStatus}-${selectedPhase}`}
          isOpen={modalOpen}
          mode={modalMode}
          task={editingTask}
          defaultPhase={selectedPhase === 'all' ? AEC_PHASES[0].key : selectedPhase}
          defaultStatus={modalDefaultStatus}
          allTasks={tasks}
          assigneeSuggestions={assigneeSuggestions}
          onClose={() => setModalOpen(false)}
          onSave={handleSaveTask}
          onDelete={handleDeleteTask}
        />
      )}
    </div>
  );
}
