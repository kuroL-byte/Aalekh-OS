'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabaseClient';
import { useAuth, getDepartmentHome } from '@/context/AuthContext';
import { isExecutiveRole, isUserAssignedToProject } from '@/lib/projectAccess';
import { studioToast } from '@/lib/toast';
import { formatISTTime } from '@/lib/shiftGovernance';
import ProjectChatBox from '@/components/ProjectChatBox';
import {
  ArrowLeft,
  Kanban,
  Flame,
  AlertOctagon,
  Clock,
  CheckCircle2,
  ListTodo,
  TrendingUp,
  Layers,
  HardHat,
  FileText,
  DollarSign,
  Users2,
  Calendar,
  Sparkles,
  ChevronRight,
  Plus,
  RefreshCw,
  Building2,
  ShieldAlert,
  X,
  Check,
  Send,
  MoveRight,
  CheckCircle,
  Lock,
  MessageSquare,
  Circle,
} from 'lucide-react';
import { ScrumTask, ProjectScrumPayload } from '@/app/api/projects/[id]/scrum/route';

function ScrumTaskCardContent({
  task,
  isDone = false,
  isBlocked = false,
  onSubtaskAction,
  onUpdateTask,
}: {
  task: ScrumTask;
  isDone?: boolean;
  isBlocked?: boolean;
  onSubtaskAction: (
    taskId: string,
    subtaskAction: 'add' | 'toggle' | 'edit' | 'delete',
    opts?: { subtaskId?: string; subtaskTitle?: string }
  ) => Promise<void>;
  onUpdateTask: (
    taskId: string,
    updates: { title: string; description?: string; priority: ScrumTask['priority'] }
  ) => Promise<void>;
}) {
  const [panelOpen, setPanelOpen] = useState(false);
  const [editTitle, setEditTitle] = useState(task.title);
  const [editDesc, setEditDesc] = useState(task.description || '');
  const [editPriority, setEditPriority] = useState<ScrumTask['priority']>(task.priority);
  const [savingTask, setSavingTask] = useState(false);
  const [draftSubtaskTitle, setDraftSubtaskTitle] = useState('');
  const [editingSubId, setEditingSubId] = useState<string | null>(null);
  const [editingSubTitle, setEditingSubTitle] = useState('');
  const [busy, setBusy] = useState(false);

  const subtasks = Array.isArray(task.subtasks) ? task.subtasks : [];
  const doneCount = subtasks.filter((s) => s.is_completed).length;

  const openPanel = () => {
    if (!panelOpen) {
      setEditTitle(task.title);
      setEditDesc(task.description || '');
      setEditPriority(task.priority);
    }
    setPanelOpen((prev) => !prev);
  };

  const submitSaveTask = async () => {
    const clean = editTitle.trim();
    if (!clean || savingTask) return;
    setSavingTask(true);
    try {
      await onUpdateTask(task.id, {
        title: clean,
        description: editDesc,
        priority: editPriority,
      });
    } finally {
      setSavingTask(false);
    }
  };

  const submitNewSubtask = async () => {
    const clean = draftSubtaskTitle.trim();
    if (!clean || busy) return;
    setBusy(true);
    try {
      await onSubtaskAction(task.id, 'add', { subtaskTitle: clean });
      setDraftSubtaskTitle('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <div
        role="button"
        tabIndex={0}
        onClick={openPanel}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openPanel();
          }
        }}
        className="cursor-pointer space-y-1 group/cardbody"
        title="Click task to edit details & add subtasks"
      >
        <h5
          className={`text-xs font-bold leading-snug group-hover/cardbody:underline decoration-[#72B0AB] ${
            isDone
              ? 'text-gray-900 dark:text-gray-100 line-through decoration-slate-400'
              : isBlocked
              ? 'text-rose-950 dark:text-rose-200'
              : 'text-gray-900 dark:text-gray-100'
          }`}
        >
          {task.title}
        </h5>
        {task.description && !panelOpen && (
          <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
            {task.description}
          </p>
        )}
        {task.blockerReason && (
          <div className="p-2 rounded bg-rose-50 dark:bg-rose-950/50 border border-rose-200 text-[10px] text-rose-700 dark:text-rose-300 leading-relaxed">
            <strong>Blocker:</strong> {task.blockerReason}
          </div>
        )}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          {subtasks.length > 0 ? (
            <span className="text-[10px] font-mono font-bold text-[#355E58] dark:text-[#72B0AB]">
              Subtasks {doneCount}/{subtasks.length}
            </span>
          ) : (
            <span className="text-[10px] font-mono text-slate-400 opacity-0 group-hover/cardbody:opacity-100 transition-opacity">
              Click to edit / add subtasks
            </span>
          )}
        </div>
      </div>

      {panelOpen && (
        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/80 border border-[#053229]/25 space-y-2">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase text-slate-500">
            <span>Edit Task</span>
            <button
              type="button"
              onClick={() => setPanelOpen(false)}
              className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
            >
              Close &times;
            </button>
          </div>
          <input
            type="text"
            value={editTitle}
            onChange={(e) => setEditTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void submitSaveTask();
              }
            }}
            className="w-full px-2 py-1 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:border-[#053229]"
            placeholder="Task title..."
          />
          <textarea
            rows={2}
            value={editDesc}
            onChange={(e) => setEditDesc(e.target.value)}
            className="w-full px-2 py-1 text-[11px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:border-[#053229]"
            placeholder="Task description / notes..."
          />
          <div className="flex items-center justify-between gap-2">
            <select
              value={editPriority}
              onChange={(e) => setEditPriority(e.target.value as ScrumTask['priority'])}
              className="px-2 py-1 text-[10px] font-bold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none"
            >
              <option value="Normal">Normal</option>
              <option value="High">High</option>
              <option value="Urgent">Urgent</option>
              <option value="Critical">Critical</option>
            </select>
            <button
              type="button"
              disabled={savingTask || !editTitle.trim()}
              onClick={() => void submitSaveTask()}
              className="px-2.5 py-1 rounded-lg bg-[#053229] text-[#E1D4C2] text-[10px] font-bold cursor-pointer disabled:opacity-50"
            >
              {savingTask ? 'Saving...' : 'Save Task'}
            </button>
          </div>
        </div>
      )}

      {(subtasks.length > 0 || panelOpen) && (
        <div className="space-y-1 pl-2 border-l border-[#72B0AB]/40">
          {subtasks.map((sub) => (
            <div
              key={sub.id}
              className="flex items-center justify-between gap-1.5 text-[11px] bg-slate-50/80 dark:bg-slate-900/60 px-2 py-1 rounded-lg"
            >
              {editingSubId === sub.id ? (
                <div className="flex items-center gap-1 flex-1 min-w-0">
                  <input
                    type="text"
                    autoFocus
                    value={editingSubTitle}
                    onChange={(e) => setEditingSubTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void onSubtaskAction(task.id, 'edit', {
                          subtaskId: sub.id,
                          subtaskTitle: editingSubTitle,
                        }).then(() => setEditingSubId(null));
                      } else if (e.key === 'Escape') {
                        setEditingSubId(null);
                      }
                    }}
                    className="flex-1 min-w-0 px-1.5 py-0.5 text-[11px] rounded border border-[#053229]/40 bg-white dark:bg-slate-950 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      void onSubtaskAction(task.id, 'edit', {
                        subtaskId: sub.id,
                        subtaskTitle: editingSubTitle,
                      }).then(() => setEditingSubId(null))
                    }
                    className="px-1.5 py-0.5 rounded bg-[#053229] text-[#E1D4C2] text-[10px] font-bold cursor-pointer"
                  >
                    Save
                  </button>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => void onSubtaskAction(task.id, 'toggle', { subtaskId: sub.id })}
                    className="flex items-center gap-1.5 flex-1 min-w-0 text-left cursor-pointer"
                  >
                    {sub.is_completed ? (
                      <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
                    ) : (
                      <Circle className="w-3 h-3 text-slate-400 shrink-0" />
                    )}
                    <span
                      onDoubleClick={() => {
                        setEditingSubId(sub.id);
                        setEditingSubTitle(sub.title);
                      }}
                      className={`truncate ${
                        sub.is_completed ? 'line-through text-slate-400' : 'text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {sub.title}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void onSubtaskAction(task.id, 'delete', { subtaskId: sub.id })}
                    className="text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
                    title="Remove subtask"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </>
              )}
            </div>
          ))}

          {panelOpen && (
            <div className="flex items-center gap-1 pt-0.5">
              <input
                type="text"
                value={draftSubtaskTitle}
                onChange={(e) => setDraftSubtaskTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void submitNewSubtask();
                  }
                }}
                placeholder="Add subtask & press Enter..."
                className="flex-1 min-w-0 px-2 py-1 text-[11px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:border-[#053229]"
              />
              <button
                type="button"
                disabled={busy || !draftSubtaskTitle.trim()}
                onClick={() => void submitNewSubtask()}
                className="px-2 py-1 rounded-lg bg-[#053229] text-[#E1D4C2] text-[10px] font-bold cursor-pointer disabled:opacity-50"
              >
                + Add
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface ProjectInfo {
  id: string;
  project_code: string;
  project_name: string;
  client_name?: string;
  company_name?: string;
  typology: string;
  location: string;
  status: string;
  current_stage: string;
  ticket_size: number;
  priority: string;
  probability?: string;
  project_owner?: string;
  team?: string;
  created_at: string;
  updated_at?: string;
}

export default function ProjectAnalyticsScrumPage() {
  const params = useParams();
  const rawId = params?.id as string;
  const projectId = decodeURIComponent(rawId || '');
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const supabase = createClient();

  const isExec = isExecutiveRole(user?.department, user?.role_title, user?.designation);
  const isCEO = isExec;

  // State
  const [project, setProject] = useState<ProjectInfo | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<'cockpit' | 'kanban' | 'roadmap' | 'team' | 'site_dsr' | 'scope' | 'chat'>('cockpit');

  // Scrum Data
  const [scrumData, setScrumData] = useState<ProjectScrumPayload | null>(null);
  const [metrics, setMetrics] = useState<{
    totalPoints: number;
    completedPoints: number;
    inProgressPoints: number;
    blockedPoints: number;
    completionPercent: number;
    activeBlockersCount: number;
    sprintHealth: string;
  } | null>(null);

  // Modals & Forms
  const [isAddTaskModalOpen, setIsAddTaskModalOpen] = useState(false);
  const [isLogBlockerModalOpen, setIsLogBlockerModalOpen] = useState(false);
  const [newTaskForm, setNewTaskForm] = useState<{
    title: string;
    description: string;
    category: ScrumTask['category'];
    priority: ScrumTask['priority'];
    storyPoints: number;
    assigneeName: string;
    assigneeRole: string;
    dueDate: string;
  }>({
    title: '',
    description: '',
    category: 'architecture',
    priority: 'Normal',
    storyPoints: 3,
    assigneeName: 'Sarang Pramodrao Alandkar',
    assigneeRole: 'Lead Architect',
    dueDate: '',
  });
  const [newTaskSubtasks, setNewTaskSubtasks] = useState<string[]>([]);
  const [draftTaskSubtask, setDraftTaskSubtask] = useState('');

  const [newBlockerForm, setNewBlockerForm] = useState({
    title: '',
    description: '',
    severity: 'High' as 'L1 Critical' | 'High' | 'Medium',
  });

  // Category filter for Kanban
  const [kanbanFilterCategory, setKanbanFilterCategory] = useState<string>('ALL');

  // Additional connected data
  const [dsrLogs, setDsrLogs] = useState<
    Array<{
      id?: string;
      created_at: string;
      labor_count?: number;
      work_completed_notes?: string;
    }>
  >([]);
  const [projectNotes, setProjectNotes] = useState<
    Array<{
      id: string;
      author_name?: string;
      created_at?: string;
      content?: string;
    }>
  >([]);
  const [newNoteText, setNewNoteText] = useState('');
  const [isSubmittingNote, setIsSubmittingNote] = useState(false);

  // Fetch Project Details and Scrum Data
  const fetchProjectData = useCallback(async () => {
    if (!projectId) return;
    try {
      setRefreshing(true);

      // 1. Fetch project core info from Supabase (or fallback)
      let resolvedProject: ProjectInfo | null = null;

      // Try ceo_pipeline_projects
      const { data: pipelineData } = await supabase
        .from('ceo_pipeline_projects')
        .select('*')
        .eq('id', projectId)
        .maybeSingle();

      if (pipelineData) {
        resolvedProject = {
          id: pipelineData.id,
          project_code: pipelineData.sr_no || 'PRJ-PIPE',
          project_name: pipelineData.project_name || pipelineData.company_name || 'Executive Project',
          client_name: pipelineData.company_name || pipelineData.referred_by || 'Corporate Client',
          company_name: pipelineData.company_name || 'Client Account',
          typology: pipelineData.typology || 'Turnkey',
          location: 'Mumbai, MH',
          status: pipelineData.status || 'WIP',
          current_stage: pipelineData.status === 'WIP' ? 'Civil & Interior Execution' : 'Feasibility & Proposal',
          ticket_size: Number(pipelineData.ticket_size || 0),
          priority: pipelineData.priority || 'Critical',
          probability: pipelineData.probability || 'High',
          project_owner: pipelineData.project_owner || 'Sarang',
          team: pipelineData.team || 'Sarang, Minit, Sakshi, Pranil',
          created_at: pipelineData.created_at || new Date().toISOString(),
        };
      } else {
        // Try studio projects table
        const { data: studioData } = await supabase
          .from('projects')
          .select('*')
          .eq('id', projectId)
          .maybeSingle();

        if (studioData) {
          resolvedProject = {
            id: studioData.id,
            project_code: studioData.project_code || 'PRJ-ARC',
            project_name: studioData.project_name || studioData.name || 'Studio Commission',
            client_name: studioData.client_name || studioData.company_name || 'Client',
            company_name: studioData.company_name || 'Corporate',
            typology: studioData.typology || 'Architectural',
            location: studioData.location || 'Mumbai, MH',
            status: studioData.status || 'Active',
            current_stage: studioData.current_stage || 'Execution & Fitout',
            ticket_size: Number(studioData.budget || studioData.ticket_size || 4500000),
            priority: studioData.priority || 'Urgent',
            probability: studioData.probability || 'High',
            project_owner: studioData.project_owner || 'Design Lead',
            team: studioData.team || 'Architecture Studio',
            created_at: studioData.created_at || new Date().toISOString(),
          };
        }
      }

      // Fallback if not found in DB
      if (!resolvedProject) {
        resolvedProject = {
          id: projectId,
          project_code: 'PRJ-' + projectId.slice(0, 5).toUpperCase(),
          project_name: 'Studio Enterprise Project',
          client_name: 'Executive Commission Client',
          company_name: 'Studio Portfolio',
          typology: 'Turnkey Architectural',
          location: 'Mumbai, MH',
          status: 'WIP',
          current_stage: 'GFC Drawings & Site Fitout',
          ticket_size: 4800000,
          priority: 'Critical',
          probability: 'High',
          project_owner: 'Sarang Pramodrao Alandkar',
          team: 'Sarang, Minit, Pranil, Vinay',
          created_at: new Date().toISOString(),
        };
      }

      setProject(resolvedProject);

      // 2. Fetch Scrum data from API
      const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/scrum?projectName=${encodeURIComponent(resolvedProject.project_name)}`);
      if (res.ok) {
        const json = await res.json();
        if (json.success) {
          setScrumData(json.scrumData);
          setMetrics(json.metrics);
        }
      }

      // 3. Fetch connected DSR, Snags, and Notes
      try {
        const [dsrRes, notesRes] = await Promise.all([
          supabase
            .from('daily_site_reports')
            .select('id, project_id, created_at, labor_count, work_completed_notes')
            .eq('project_id', projectId)
            .order('created_at', { ascending: false })
            .limit(50),
          supabase
            .from('project_notes')
            .select('id, project_id, author_name, created_at, content')
            .eq('project_id', projectId)
            .order('created_at', { ascending: false })
            .limit(50),
        ]);

        if (dsrRes.data) {
          setDsrLogs(
            dsrRes.data as Array<{
              id?: string;
              created_at: string;
              labor_count?: number;
              work_completed_notes?: string;
            }>
          );
        }
        if (notesRes.data) {
          setProjectNotes(
            notesRes.data as Array<{
              id: string;
              author_name?: string;
              created_at?: string;
              content?: string;
            }>
          );
        }
      } catch {
        // Continue silently on auxiliary fetch
      }

    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not load project telemetry.';
      console.error('Error fetching project scrum data:', err);
      studioToast.error('Failed to sync pulse', msg);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [projectId, supabase]);

  // Access Verification & Telemetry Load (CEO/Execs OR Employees explicitly assigned to this project)
  useEffect(() => {
    if (!authLoading) {
      if (!user) {
        router.replace('/login');
        return;
      }

      if (isExec) {
        const timer = window.setTimeout(() => {
          void fetchProjectData();
        }, 0);
        return () => window.clearTimeout(timer);
      }

      let cancelled = false;
      (async () => {
        try {
          const [projRes, pipeRes, extRes] = await Promise.all([
            supabase
              .from('projects')
              .select('id, project_code, project_name, name, company_name, client_name, status, project_owner, project_manager_id, architect_id, site_lead_id, procurement_lead_id, team')
              .eq('id', projectId)
              .maybeSingle(),
            supabase
              .from('ceo_pipeline_projects')
              .select('id, sr_no, project_name, company_name, status, project_owner, team'),
            fetch('/api/project-details', { cache: 'no-store' })
              .then((r) => r.json())
              .catch(() => ({ allDetails: {} })),
          ]);

          if (cancelled) return;
          const allPipe = (pipeRes.data || []) as Array<Record<string, unknown>>;
          const pipeMatch = allPipe.find((p) => String(p.id || '') === projectId) || null;
          const baseProj = (projRes.data || pipeMatch || { id: projectId }) as Record<string, unknown>;
          const extDetails = extRes?.allDetails?.[projectId] || null;

          const hasAccess = isUserAssignedToProject(
            user,
            baseProj as { id: string },
            pipeMatch as { id: string } | null,
            extDetails
          );

          if (!hasAccess) {
            studioToast.error(
              'Access Restricted',
              'You can only view & chat on projects assigned to you.'
            );
            router.replace(getDepartmentHome(user.department));
            return;
          }

          setActiveTab('chat');
          fetchProjectData();
        } catch {
          if (!cancelled) {
            router.replace(getDepartmentHome(user.department));
          }
        }
      })();

      return () => {
        cancelled = true;
      };
    }
  }, [authLoading, user, isExec, projectId, router, supabase, fetchProjectData]);

  // Back Navigation handler
  const handleBack = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back();
    } else {
      router.push(isExec ? '/dashboard' : getDepartmentHome(user?.department));
    }
  };

  // Add Task Handler
  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskForm.title.trim()) {
      studioToast.error('Validation Error', 'Task title is required.');
      return;
    }

    try {
      const pendingDraft = draftTaskSubtask.trim();
      const combinedSubtasks = pendingDraft ? [...newTaskSubtasks, pendingDraft] : newTaskSubtasks;
      const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/scrum`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_task',
          task: { ...newTaskForm, subtasks: combinedSubtasks },
        }),
      });

      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          studioToast.success('Sprint Task Added', `"${newTaskForm.title}" added to backlog.`);
          setIsAddTaskModalOpen(false);
          setNewTaskForm({
            title: '',
            description: '',
            category: 'architecture',
            priority: 'Normal',
            storyPoints: 3,
            assigneeName: 'Sarang Pramodrao Alandkar',
            assigneeRole: 'Lead Architect',
            dueDate: '',
          });
          setNewTaskSubtasks([]);
          setDraftTaskSubtask('');
          fetchProjectData();
        }
      }
    } catch {
      studioToast.error('Failed to add task', 'Please try again.');
    }
  };

  // Subtask & Task Edit Handlers for Scrum Cards
  const handleScrumSubtaskAction = async (
    taskId: string,
    subtaskAction: 'add' | 'toggle' | 'edit' | 'delete',
    opts?: { subtaskId?: string; subtaskTitle?: string }
  ) => {
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/scrum`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_task_subtasks',
          taskUpdate: {
            taskId,
            subtaskAction,
            subtaskId: opts?.subtaskId,
            subtaskTitle: opts?.subtaskTitle,
          },
        }),
      });
      if (res.ok) {
        await fetchProjectData();
      }
    } catch {
      studioToast.error('Subtask update failed', 'Please try again.');
    }
  };

  const handleScrumTaskUpdate = async (
    taskId: string,
    updates: { title: string; description?: string; priority: ScrumTask['priority'] }
  ) => {
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/scrum`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_task',
          taskUpdate: { taskId, ...updates },
        }),
      });
      if (res.ok) {
        studioToast.success('Task Updated', updates.title);
        await fetchProjectData();
      }
    } catch {
      studioToast.error('Update failed', 'Could not update sprint task.');
    }
  };

  // Move Task Status Handler
  const handleUpdateTaskStatus = async (taskId: string, newStatus: ScrumTask['status']) => {
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/scrum`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_task_status',
          taskUpdate: { taskId, newStatus },
        }),
      });

      if (res.ok) {
        studioToast.success('Task Moved', `Status updated to ${newStatus.replace('_', ' ').toUpperCase()}`);
        fetchProjectData();
      }
    } catch {
      studioToast.error('Update failed', 'Could not transition task state.');
    }
  };

  // Log Blocker Handler
  const handleLogBlocker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBlockerForm.title.trim()) {
      studioToast.error('Validation Error', 'Blocker title is required.');
      return;
    }

    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/scrum`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'log_blocker',
          blocker: {
            ...newBlockerForm,
            loggedBy: user?.email || (isCEO ? 'CEO / Executive' : 'Scrum Master'),
          },
        }),
      });

      if (res.ok) {
        studioToast.success('Impediment Logged', 'Blocker alert broadcasted to executive feed.');
        setIsLogBlockerModalOpen(false);
        setNewBlockerForm({ title: '', description: '', severity: 'High' });
        fetchProjectData();
      }
    } catch {
      studioToast.error('Failed to log blocker', 'Please retry.');
    }
  };

  // Resolve Blocker Handler
  const handleResolveBlocker = async (blockerId: string) => {
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/scrum`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'resolve_blocker',
          blocker: { id: blockerId, resolutionNotes: 'Resolved by CEO / Scrum Master' },
        }),
      });

      if (res.ok) {
        studioToast.success('Impediment Resolved', 'Blocker cleared from active sprint watchlist.');
        fetchProjectData();
      }
    } catch {
      studioToast.error('Action Failed', 'Could not clear blocker.');
    }
  };

  // Add Project Note Handler
  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNoteText.trim()) return;
    setIsSubmittingNote(true);

    try {
      const { data, error } = await supabase
        .from('project_notes')
        .insert({
          project_id: projectId,
          content: newNoteText.trim(),
          author_name: user?.email || 'Executive Scrum Master',
          category: 'scrum_standup',
        })
        .select();

      if (error) throw error;
      if (data) {
        setProjectNotes((prev) => [data[0], ...prev]);
        setNewNoteText('');
        studioToast.success('Note Logged', 'Entry recorded in project timeline.');
      }
    } catch {
      // Local fallback
      setProjectNotes((prev) => [
        {
          id: `note_${Date.now()}`,
          project_id: projectId,
          content: newNoteText.trim(),
          author_name: user?.email || 'Executive CEO',
          created_at: new Date().toISOString(),
        },
        ...prev,
      ]);
      setNewNoteText('');
      studioToast.success('Note Stored', 'Logged to project dossier.');
    } finally {
      setIsSubmittingNote(false);
    }
  };

  // Filtered Kanban tasks
  const filteredTasks = useMemo(() => {
    if (!scrumData?.tasks) return [];
    if (kanbanFilterCategory === 'ALL') return scrumData.tasks;
    return scrumData.tasks.filter((t) => t.category === kanbanFilterCategory);
  }, [scrumData, kanbanFilterCategory]);

  const tasksByColumn = useMemo(() => {
    return {
      backlog: filteredTasks.filter((t) => t.status === 'backlog'),
      in_progress: filteredTasks.filter((t) => t.status === 'in_progress'),
      review: filteredTasks.filter((t) => t.status === 'review'),
      blocked: filteredTasks.filter((t) => t.status === 'blocked'),
      done: filteredTasks.filter((t) => t.status === 'done'),
    };
  }, [filteredTasks]);

  // Burndown points calculation
  const burndownData = useMemo(() => {
    if (!scrumData?.tasks) return [];
    const totalPts = scrumData.tasks.reduce((acc, t) => acc + (t.storyPoints || 0), 0);
    const sprintDays = 14;
    const idealStep = totalPts / sprintDays;

    return Array.from({ length: sprintDays + 1 }, (_, day) => {
      const idealRemaining = Math.max(0, Math.round(totalPts - day * idealStep));
      // Actual burned estimation
      const actualRemaining =
        day === 0
          ? totalPts
          : day <= 8
          ? Math.max(0, Math.round(totalPts - day * (idealStep * 0.95)))
          : null;

      return {
        day: `Day ${day}`,
        ideal: idealRemaining,
        actual: actualRemaining,
      };
    });
  }, [scrumData]);

  // Render Guard: Block unauthorized departments from viewing the Scrum Dashboard
  if (!authLoading && user && !isExec) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex flex-col items-center justify-center p-6 text-center">
        <div className="w-16 h-16 rounded-3xl bg-[#053229] text-[#72B0AB] flex items-center justify-center font-bold text-2xl shadow-xl mb-4">
          <Lock className="w-8 h-8 text-[#FE9179]" />
        </div>
        <h2 className="text-xl font-black text-[#053229]">Access Restricted</h2>
        <p className="text-xs text-[#355E58] max-w-sm mt-1 mb-4">
          Project Analytics &amp; Scrum Master is restricted exclusively to CEO and executive leadership. Redirecting you to your department home...
        </p>
        <div className="w-6 h-6 border-2 border-[#053229] border-t-transparent rounded-full animate-spin mx-auto" />
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] dark:bg-[#081210] flex flex-col items-center justify-center gap-3">
        <div className="w-12 h-12 rounded-2xl bg-[#053229] border border-[#72B0AB]/30 flex items-center justify-center text-[#72B0AB] font-bold text-xl shadow-lg">
          <Flame className="w-6 h-6 animate-pulse text-[#72B0AB]" />
        </div>
        <p className="text-sm font-semibold text-[#053229] dark:text-[#E1D4C2]">Syncing Project Scrum Telemetry...</p>
        <div className="w-6 h-6 border-2 border-[#053229] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF8F5] dark:bg-[#081210] text-[#053229] dark:text-[#E1D4C2] pb-16">
      
      {/* STICKY TOP NAVIGATION & HEADER */}
      <header className="sticky top-0 z-40 bg-[#FAF8F5]/95 dark:bg-[#081210]/95 backdrop-blur-md border-b border-[#A78D78]/20 px-4 sm:px-6 py-3.5">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-4">
          
          {/* Back Option & Breadcrumbs */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleBack}
              className="p-2 rounded-xl bg-white dark:bg-[#0c1815] border border-slate-200 dark:border-slate-800 hover:border-[#053229] text-[#053229] dark:text-[#E1D4C2] hover:bg-[#053229] hover:text-[#E1D4C2] transition-all shadow-xs flex items-center gap-1.5 text-xs font-bold cursor-pointer group"
              title="Return to previous dashboard"
            >
              <ArrowLeft className="w-4 h-4 transition-transform group-hover:-translate-x-0.5" />
              <span>Back</span>
            </button>

            <div className="h-5 w-[1px] bg-slate-300 dark:bg-slate-700" />

            {/* Breadcrumb path */}
            <div className="flex items-center gap-2 text-xs">
              <Link href="/dashboard" className="text-slate-400 hover:text-[#053229] dark:hover:text-[#E1D4C2] transition-colors font-medium">
                Cockpit
              </Link>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
              <Link href="/projects" className="text-slate-400 hover:text-[#053229] dark:hover:text-[#E1D4C2] transition-colors font-medium">
                Portfolio Hub
              </Link>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
              <span className="font-bold text-[#053229] dark:text-[#E1D4C2] truncate max-w-[200px] sm:max-w-xs">
                {project?.project_name}
              </span>
            </div>
          </div>

          {/* Action CTA Buttons */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setActiveTab('chat')}
              className="px-3.5 py-1.5 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-300 hover:bg-sky-100 transition-all text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>💬 Chat Room</span>
            </button>

            {isExec && (
              <>
                <button
                  type="button"
                  onClick={() => setIsLogBlockerModalOpen(true)}
                  className="px-3.5 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-400 hover:bg-rose-100 transition-all text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
                >
                  <AlertOctagon className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                  <span>Log Blocker</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsAddTaskModalOpen(true)}
                  className="px-3.5 py-1.5 rounded-xl bg-[#053229] hover:bg-[#074337] active:scale-95 text-[#E1D4C2] border border-[#A78D78]/30 transition-all text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-[#72B0AB]" />
                  <span>Add Sprint Task</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={fetchProjectData}
              disabled={refreshing}
              className="p-2 rounded-xl bg-white dark:bg-[#0c1815] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 transition-all text-xs font-bold cursor-pointer"
              title="Refresh project telemetry"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-[#72B0AB]' : ''}`} />
            </button>
          </div>

        </div>
      </header>

      {/* MAIN CONTAINER */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-6">

        {/* HERO PROJECT IDENTITY & SPRINT PULSE */}
        <div className="relative overflow-hidden bg-linear-to-br from-[#053229] via-[#074337] to-[#042820] text-[#E1D4C2] rounded-3xl p-6 sm:p-8 border border-[#A78D78]/30 shadow-xl">
          <div className="relative z-10 space-y-4">
            
            {/* Identity Tags */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-1 rounded-lg bg-[#72B0AB]/20 border border-[#72B0AB]/40 text-[#BCDDDC] text-xs font-bold font-mono">
                {project?.project_code || 'PRJ-ARC'}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-bold">
                ● {project?.status || 'Active'}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs font-semibold">
                {project?.typology || 'Turnkey'}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-300 text-xs font-bold">
                {project?.priority || 'Critical'} Priority
              </span>
              <span className="text-xs text-[#BCDDDC]/80 ml-auto flex items-center gap-1.5 font-medium">
                <Building2 className="w-3.5 h-3.5 text-[#72B0AB]" /> Client: <strong className="text-white">{project?.client_name}</strong>
              </span>
            </div>

            {/* Project Name & Stage */}
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                  {project?.project_name}
                </h1>
                <p className="text-xs sm:text-sm text-[#BCDDDC] mt-1 flex items-center gap-2">
                  <span>Current Phase: <strong className="text-white">{project?.current_stage}</strong></span>
                  <span>•</span>
                  <span>Lead: <strong className="text-white">{project?.project_owner}</strong></span>
                </p>
              </div>

              {/* Sprint Health Badge */}
              <div className="bg-black/30 backdrop-blur-xs border border-white/10 rounded-2xl p-3.5 flex items-center gap-3 self-start md:self-auto">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-sm ${
                  metrics?.sprintHealth === 'On Track'
                    ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                    : 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
                }`}>
                  <Flame className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-[10px] uppercase font-bold tracking-wider text-[#BCDDDC]">Sprint Health</div>
                  <div className="text-sm font-extrabold text-white flex items-center gap-1.5">
                    {metrics?.sprintHealth || 'On Track'}
                    <span className="text-xs font-normal text-[#BCDDDC]">({metrics?.completionPercent || 0}% Burned)</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Sprint Goal Banner */}
            {scrumData?.sprint && (
              <div className="bg-[#053229]/60 border border-[#72B0AB]/20 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#72B0AB] flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" /> {scrumData.sprint.sprintName}
                  </span>
                  <p className="text-slate-200 leading-relaxed font-medium">
                    {scrumData.sprint.sprintGoal}
                  </p>
                </div>
                <div className="shrink-0 flex items-center gap-3 text-[#BCDDDC] font-mono text-[11px] bg-black/20 px-3 py-1.5 rounded-xl border border-white/5">
                  <Calendar className="w-3.5 h-3.5 text-[#72B0AB]" />
                  <span>{scrumData.sprint.startDate} → {scrumData.sprint.endDate}</span>
                </div>
              </div>
            )}

          </div>

          {/* Background Ambient SVG */}
          <div className="absolute -right-12 -bottom-12 opacity-10 pointer-events-none">
            <Kanban className="w-72 h-72 text-white" />
          </div>
        </div>

        {/* 4 CORE SCRUM KPI CARDS */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          
          {/* Metric 1: Story Points Velocity */}
          <div className="bg-white dark:bg-[#0c1815] border border-slate-200/80 dark:border-slate-800 p-4 rounded-2xl shadow-xs">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500 mb-2">
              <span className="flex items-center gap-1.5">
                <Flame className="w-4 h-4 text-amber-500" /> Story Points Velocity
              </span>
              <span className="font-mono text-emerald-600 dark:text-emerald-400 font-bold">{metrics?.completionPercent || 0}%</span>
            </div>
            <div className="text-2xl font-bold text-[#053229] dark:text-[#E1D4C2] font-mono">
              {metrics?.completedPoints || 0} <span className="text-xs text-slate-400 font-normal">/ {metrics?.totalPoints || 0} pts</span>
            </div>
            {/* Progress bar */}
            <div className="w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden mt-2">
              <div
                className="bg-emerald-500 h-full rounded-full transition-all duration-500"
                style={{ width: `${metrics?.completionPercent || 0}%` }}
              />
            </div>
          </div>

          {/* Metric 2: Active Impediments / Blockers */}
          <div className="bg-white dark:bg-[#0c1815] border border-slate-200/80 dark:border-slate-800 p-4 rounded-2xl shadow-xs">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500 mb-2">
              <span className="flex items-center gap-1.5">
                <AlertOctagon className="w-4 h-4 text-rose-500" /> Active Impediments
              </span>
              <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                (metrics?.activeBlockersCount || 0) > 0 ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'
              }`}>
                {(metrics?.activeBlockersCount || 0) > 0 ? 'ACTION NEEDED' : 'CLEAR'}
              </span>
            </div>
            <div className="text-2xl font-bold text-rose-600 dark:text-rose-400 font-mono">
              {metrics?.activeBlockersCount || 0} <span className="text-xs text-slate-400 font-normal">Blockers</span>
            </div>
            <p className="text-[11px] text-slate-400 mt-1">Avg Resolution: <strong className="text-slate-600 dark:text-slate-300">1.8 days</strong></p>
          </div>

          {/* Metric 3: Active Task Distribution */}
          <div className="bg-white dark:bg-[#0c1815] border border-slate-200/80 dark:border-slate-800 p-4 rounded-2xl shadow-xs">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500 mb-2">
              <span className="flex items-center gap-1.5">
                <ListTodo className="w-4 h-4 text-blue-500" /> In-Flight Tasks
              </span>
              <span className="font-mono text-xs font-bold text-blue-600">
                {scrumData?.tasks?.length || 0} Total
              </span>
            </div>
            <div className="text-2xl font-bold text-[#053229] dark:text-[#E1D4C2] font-mono">
              {tasksByColumn.in_progress.length + tasksByColumn.review.length} <span className="text-xs text-slate-400 font-normal">In Progress</span>
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              {tasksByColumn.backlog.length} Backlog • {tasksByColumn.done.length} Done
            </p>
          </div>

          {/* Metric 4: Commercial Contract Scope */}
          <div className="bg-white dark:bg-[#0c1815] border border-slate-200/80 dark:border-slate-800 p-4 rounded-2xl shadow-xs">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500 mb-2">
              <span className="flex items-center gap-1.5">
                <DollarSign className="w-4 h-4 text-emerald-500" /> Contract Ticket Size
              </span>
              <span className="text-[10px] font-bold text-slate-400">TURNKEY</span>
            </div>
            <div className="text-2xl font-bold text-[#053229] dark:text-[#E1D4C2] font-mono">
              ₹{(Number(project?.ticket_size || 0) / 100000).toFixed(1)}L
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              Est. Realized: <strong className="text-emerald-600 font-mono">₹{((Number(project?.ticket_size || 0) * 0.58) / 100000).toFixed(1)}L (58%)</strong>
            </p>
          </div>

        </div>

        {/* INTERACTIVE NAVIGATION TABS */}
        <div className="flex items-center gap-1.5 border-b border-slate-200 dark:border-slate-800 overflow-x-auto pb-1">
          
          <button
            type="button"
            onClick={() => setActiveTab('cockpit')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'cockpit'
                ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
                : 'text-slate-500 hover:text-[#053229] dark:hover:text-[#E1D4C2] hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Flame className="w-4 h-4" />
            <span>1. Scrum Cockpit & Burndown</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('kanban')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'kanban'
                ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
                : 'text-slate-500 hover:text-[#053229] dark:hover:text-[#E1D4C2] hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Kanban className="w-4 h-4" />
            <span>2. Scrum Kanban Board</span>
            <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200 font-mono">
              {scrumData?.tasks?.length || 0}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('roadmap')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'roadmap'
                ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
                : 'text-slate-500 hover:text-[#053229] dark:hover:text-[#E1D4C2] hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>3. Lifecycle Milestones</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('team')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'team'
                ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
                : 'text-slate-500 hover:text-[#053229] dark:hover:text-[#E1D4C2] hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Users2 className="w-4 h-4" />
            <span>4. Team Velocity & Capacity</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('site_dsr')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'site_dsr'
                ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
                : 'text-slate-500 hover:text-[#053229] dark:hover:text-[#E1D4C2] hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <HardHat className="w-4 h-4" />
            <span>5. Site Activity & DSR</span>
            {dsrLogs.length > 0 && (
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('scope')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'scope'
                ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
                : 'text-slate-500 hover:text-[#053229] dark:hover:text-[#E1D4C2] hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>6. Scope & Dossier</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('chat')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'chat'
                ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
                : 'text-slate-500 hover:text-[#053229] dark:hover:text-[#E1D4C2] hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <MessageSquare className="w-4 h-4" />
            <span>💬 Team Chat &amp; Notes</span>
          </button>

        </div>

        {/* LIVE INTER-DEPARTMENTAL PROJECT CHAT TAB */}
        {activeTab === 'chat' && project && (
          <div className="space-y-4">
            <ProjectChatBox
              projectId={project.id}
              projectName={project.project_name}
              assignedMemberNames={(project.team || '')
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)}
              heightClass="h-[600px]"
              onTaskAssigned={fetchProjectData}
            />
          </div>
        )}

        {/* TAB 1: SCRUM COCKPIT & BURNDOWN ANALYTICS */}
        {activeTab === 'cockpit' && (
          <div className="space-y-6">
            
            {/* ACTIVE IMPEDIMENTS / BLOCKER ALERT STRIP */}
            {scrumData?.blockers && scrumData.blockers.some((b) => b.status === 'active') && (
              <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 rounded-2xl p-5 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-rose-700 dark:text-rose-400 font-bold text-sm">
                    <ShieldAlert className="w-5 h-5 text-rose-600 animate-pulse" />
                    <span>Scrum Master Watchlist: Active Critical Impediments</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsLogBlockerModalOpen(true)}
                    className="text-xs font-bold text-rose-700 dark:text-rose-400 hover:underline cursor-pointer"
                  >
                    + Log Additional Blocker
                  </button>
                </div>

                <div className="divide-y divide-rose-200/60 dark:divide-rose-900/40">
                  {scrumData.blockers
                    .filter((b) => b.status === 'active')
                    .map((blocker) => (
                      <div key={blocker.id} className="py-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-600 text-white font-mono">
                              {blocker.severity}
                            </span>
                            <h4 className="text-xs sm:text-sm font-bold text-gray-900 dark:text-gray-100">
                              {blocker.title}
                            </h4>
                          </div>
                          {blocker.description && (
                            <p className="text-xs text-rose-800/80 dark:text-rose-300/80 leading-relaxed max-w-3xl">
                              {blocker.description}
                            </p>
                          )}
                          <div className="text-[10px] text-slate-400 flex items-center gap-2">
                            <span>Reported by: <strong>{blocker.loggedBy}</strong></span>
                            <span>•</span>
                            <span>{new Date(blocker.loggedAt).toLocaleDateString()}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleResolveBlocker(blocker.id)}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Mark Resolved</span>
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            )}

            {/* SPRINT BURNDOWN VISUALIZER */}
            <div className="bg-white dark:bg-[#0c1815] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h3 className="text-base font-bold text-[#053229] dark:text-[#E1D4C2] flex items-center gap-2">
                    <TrendingUp className="w-5 h-5 text-emerald-600" />
                    Sprint Burndown Trajectory (Story Points vs Time)
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Ideal burn pace vs actual delivered story points across current sprint
                  </p>
                </div>
                <div className="flex items-center gap-4 text-xs font-mono">
                  <div className="flex items-center gap-1.5 text-slate-400">
                    <span className="w-3 h-0.5 bg-slate-400 border-dashed inline-block" /> Ideal Pace
                  </div>
                  <div className="flex items-center gap-1.5 text-emerald-600 font-bold">
                    <span className="w-3 h-2 bg-emerald-500 rounded-xs inline-block" /> Actual Delivered
                  </div>
                </div>
              </div>

              {/* Bar visualization of burndown */}
              <div className="grid grid-cols-5 sm:grid-cols-10 md:grid-cols-15 gap-1.5 pt-4">
                {burndownData.map((item, idx) => (
                  <div key={idx} className="flex flex-col items-center gap-1.5">
                    <div className="h-32 w-full bg-slate-50 dark:bg-slate-900 rounded-lg flex flex-col justify-end p-1 relative group">
                      
                      {/* Ideal line indicator */}
                      <div
                        className="w-full bg-slate-300 dark:bg-slate-700 h-0.5 absolute left-0 right-0 z-10"
                        style={{ bottom: `${Math.min(100, (item.ideal / (metrics?.totalPoints || 40)) * 100)}%` }}
                        title={`Ideal: ${item.ideal} pts`}
                      />

                      {/* Actual burned bar */}
                      {item.actual !== null && (
                        <div
                          className="w-full bg-linear-to-t from-emerald-600 to-[#72B0AB] rounded-md transition-all group-hover:brightness-110"
                          style={{ height: `${Math.min(100, (item.actual / (metrics?.totalPoints || 40)) * 100)}%` }}
                        />
                      )}

                      {/* Tooltip on hover */}
                      <div className="absolute bottom-full mb-1 hidden group-hover:flex flex-col items-center z-20 pointer-events-none">
                        <div className="bg-slate-900 text-white text-[10px] py-1 px-2 rounded-md shadow-md whitespace-nowrap font-mono">
                          {item.day}: Actual {item.actual !== null ? `${item.actual} pts` : 'Pending'} (Ideal: {item.ideal} pts)
                        </div>
                      </div>
                    </div>
                    <span className="text-[10px] text-slate-400 font-mono">{item.day.replace('Day ', 'D')}</span>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between text-xs pt-2 text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800">
                <span>Start: <strong>{scrumData?.sprint?.startDate}</strong> ({metrics?.totalPoints || 0} pts committed)</span>
                <span>Sprint Velocity: <strong className="text-emerald-600 font-mono">{(metrics?.completedPoints || 0) / 2} pts/week</strong></span>
                <span>Target Release: <strong>{scrumData?.sprint?.endDate}</strong></span>
              </div>
            </div>

            {/* AGILE METRICS & DAILY STANDUP PULSE */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              
              {/* Card 1: Flow Efficiency & Velocity Metrics */}
              <div className="bg-white dark:bg-[#0c1815] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
                <h3 className="text-sm font-bold text-[#053229] dark:text-[#E1D4C2] flex items-center gap-2">
                  <Flame className="w-4 h-4 text-amber-500" />
                  Scrum Team Velocity & Turnaround
                </h3>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/60 dark:border-slate-800">
                    <span className="text-slate-400 text-[10px] uppercase font-bold tracking-wider">Average Cycle Time</span>
                    <p className="text-lg font-bold text-[#053229] dark:text-[#E1D4C2] mt-0.5 font-mono">3.2 Days</p>
                    <span className="text-[10px] text-emerald-600">Faster than studio avg (4.1d)</span>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/60 dark:border-slate-800">
                    <span className="text-slate-400 text-[10px] uppercase font-bold tracking-wider">Task Completion Rate</span>
                    <p className="text-lg font-bold text-[#053229] dark:text-[#E1D4C2] mt-0.5 font-mono">
                      {metrics?.completionPercent || 0}%
                    </p>
                    <span className="text-[10px] text-slate-400">Target for sprint end: 95%</span>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/60 dark:border-slate-800">
                    <span className="text-slate-400 text-[10px] uppercase font-bold tracking-wider">Blocked Ratio</span>
                    <p className="text-lg font-bold text-rose-600 mt-0.5 font-mono">
                      {Math.round(((metrics?.blockedPoints || 0) / (metrics?.totalPoints || 1)) * 100)}%
                    </p>
                    <span className="text-[10px] text-slate-400">1 task currently blocked</span>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/60 dark:border-slate-800">
                    <span className="text-slate-400 text-[10px] uppercase font-bold tracking-wider">Sprint Predictability</span>
                    <p className="text-lg font-bold text-emerald-600 mt-0.5 font-mono">92%</p>
                    <span className="text-[10px] text-emerald-600">High delivery confidence</span>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-[#053229]/5 border border-[#053229]/10 text-xs text-[#053229] dark:text-[#BCDDDC]">
                  <strong>Scrum Master Recommendation:</strong> Escalate municipal HVAC dampers with the fire consultant immediately to keep civil slab pouring on track for Day 11.
                </div>
              </div>

              {/* Card 2: Daily Standup & Cross-Functional Sync */}
              <div className="bg-white dark:bg-[#0c1815] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4 flex flex-col justify-between">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-[#053229] dark:text-[#E1D4C2] flex items-center gap-2">
                      <Clock className="w-4 h-4 text-[#72B0AB]" />
                      Daily Standup & Site Pulse
                    </h3>
                    <span className="text-[10px] font-mono text-slate-400">Today, 09:30 AM IST</span>
                  </div>

                  <div className="space-y-2 text-xs">
                    <div className="p-2.5 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200/50 dark:border-emerald-900/40">
                      <span className="font-bold text-emerald-800 dark:text-emerald-400">What was completed yesterday:</span>
                      <p className="text-slate-600 dark:text-slate-300 mt-0.5">
                        Sarang finalized 3D executive renderings; Pranil validated soil testing and marked benchmark datum with civil contractor.
                      </p>
                    </div>

                    <div className="p-2.5 rounded-xl bg-blue-50/60 dark:bg-blue-950/20 border border-blue-200/50 dark:border-blue-900/40">
                      <span className="font-bold text-blue-800 dark:text-blue-400">Today&apos;s primary execution focus:</span>
                      <p className="text-slate-600 dark:text-slate-300 mt-0.5">
                        Issuing Floor 1–3 structural GFC drawings; Minit compiling VRF unit vendor comparative bids for BOQ signoff.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Quick standup note logger */}
                <form onSubmit={handleAddNote} className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2">
                  <input
                    type="text"
                    value={newNoteText}
                    onChange={(e) => setNewNoteText(e.target.value)}
                    placeholder="Log executive standup note..."
                    className="flex-1 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs focus:outline-none focus:border-[#053229]"
                  />
                  <button
                    type="submit"
                    disabled={isSubmittingNote || !newNoteText.trim()}
                    className="px-3 py-1.5 rounded-xl bg-[#053229] text-[#E1D4C2] text-xs font-bold hover:bg-[#074337] transition-all disabled:opacity-50 cursor-pointer flex items-center gap-1"
                  >
                    <Send className="w-3 h-3" />
                  </button>
                </form>
              </div>

            </div>

          </div>
        )}

        {/* TAB 2: SCRUM KANBAN TASK BOARD */}
        {activeTab === 'kanban' && (
          <div className="space-y-4">
            
            {/* Filter & Add Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-[#0c1815] border border-slate-200 dark:border-slate-800 p-3.5 rounded-2xl shadow-xs">
              
              <div className="flex items-center gap-2 overflow-x-auto text-xs">
                <span className="font-bold text-slate-400 text-[11px] uppercase tracking-wider mr-1">Filter:</span>
                {['ALL', 'architecture', 'site', 'procurement', 'approvals'].map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setKanbanFilterCategory(cat)}
                    className={`px-3 py-1 rounded-lg font-bold text-xs capitalize transition-colors cursor-pointer ${
                      kanbanFilterCategory === cat
                        ? 'bg-[#053229] text-[#E1D4C2]'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {isExec && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsAddTaskModalOpen(true)}
                    className="px-3 py-1.5 rounded-xl bg-[#053229] text-[#E1D4C2] text-xs font-bold hover:bg-[#074337] flex items-center gap-1.5 shadow-xs cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#72B0AB]" />
                    <span>New Sprint Task</span>
                  </button>
                </div>
              )}

            </div>

            {/* 5-COLUMN KANBAN BOARD */}
            <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
              
              {/* Column 1: Backlog */}
              <div className="bg-slate-100/70 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800/80 rounded-2xl p-3 flex flex-col space-y-3 min-h-[500px]">
                <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-slate-400" />
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                      Sprint Backlog
                    </h4>
                  </div>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 font-bold">
                    {tasksByColumn.backlog.length}
                  </span>
                </div>

                <div className="flex-1 space-y-2.5 overflow-y-auto">
                  {tasksByColumn.backlog.map((task) => (
                    <div
                      key={task.id}
                      className="bg-white dark:bg-[#0c1815] border border-slate-200 dark:border-slate-800 rounded-xl p-3 shadow-xs hover:border-[#053229] transition-all space-y-2 group"
                    >
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-semibold capitalize">
                          {task.category}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-600 font-bold font-mono">
                          {task.storyPoints} pts
                        </span>
                      </div>
                      <ScrumTaskCardContent
                        task={task}
                        onSubtaskAction={handleScrumSubtaskAction}
                        onUpdateTask={handleScrumTaskUpdate}
                      />
                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-[10px] text-slate-400">
                        <span className="truncate max-w-[120px] font-medium">{task.assigneeName}</span>
                        <button
                          type="button"
                          onClick={() => handleUpdateTaskStatus(task.id, 'in_progress')}
                          className="px-2 py-0.5 rounded bg-[#053229] text-[#E1D4C2] hover:bg-[#074337] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                          title="Start task (Move to In Progress)"
                        >
                          <span>Start</span>
                          <MoveRight className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Column 2: In Progress */}
              <div className="bg-blue-50/40 dark:bg-blue-950/20 border border-blue-200/60 dark:border-blue-900/40 rounded-2xl p-3 flex flex-col space-y-3 min-h-[500px]">
                <div className="flex items-center justify-between pb-2 border-b border-blue-200/60 dark:border-blue-900/40">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-blue-500 animate-pulse" />
                    <h4 className="text-xs font-bold uppercase tracking-wider text-blue-900 dark:text-blue-300">
                      In Progress
                    </h4>
                  </div>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-900/60 text-blue-800 dark:text-blue-200 font-bold">
                    {tasksByColumn.in_progress.length}
                  </span>
                </div>

                <div className="flex-1 space-y-2.5 overflow-y-auto">
                  {tasksByColumn.in_progress.map((task) => (
                    <div
                      key={task.id}
                      className="bg-white dark:bg-[#0c1815] border border-blue-200 dark:border-blue-900/40 rounded-xl p-3 shadow-xs space-y-2 group"
                    >
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-300 font-semibold capitalize">
                          {task.category}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-600 font-bold font-mono">
                          {task.storyPoints} pts
                        </span>
                      </div>
                      <ScrumTaskCardContent
                        task={task}
                        onSubtaskAction={handleScrumSubtaskAction}
                        onUpdateTask={handleScrumTaskUpdate}
                      />
                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-[10px] text-slate-400">
                        <button
                          type="button"
                          onClick={() => handleUpdateTaskStatus(task.id, 'blocked')}
                          className="px-1.5 py-0.5 rounded text-rose-600 hover:bg-rose-50 font-bold cursor-pointer"
                          title="Flag as Blocked"
                        >
                          Block
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUpdateTaskStatus(task.id, 'review')}
                          className="px-2 py-0.5 rounded bg-blue-600 text-white hover:bg-blue-700 font-bold flex items-center gap-1 cursor-pointer transition-colors"
                          title="Send for Review / QA"
                        >
                          <span>Review</span>
                          <MoveRight className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Column 3: Review & QA */}
              <div className="bg-amber-50/40 dark:bg-amber-950/20 border border-amber-200/60 dark:border-amber-900/40 rounded-2xl p-3 flex flex-col space-y-3 min-h-[500px]">
                <div className="flex items-center justify-between pb-2 border-b border-amber-200/60 dark:border-amber-900/40">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                    <h4 className="text-xs font-bold uppercase tracking-wider text-amber-900 dark:text-amber-300">
                      Review &amp; QA
                    </h4>
                  </div>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200 font-bold">
                    {tasksByColumn.review.length}
                  </span>
                </div>

                <div className="flex-1 space-y-2.5 overflow-y-auto">
                  {tasksByColumn.review.map((task) => (
                    <div
                      key={task.id}
                      className="bg-white dark:bg-[#0c1815] border border-amber-200 dark:border-amber-900/40 rounded-xl p-3 shadow-xs space-y-2 group"
                    >
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 font-semibold capitalize">
                          {task.category}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-600 font-bold font-mono">
                          {task.storyPoints} pts
                        </span>
                      </div>
                      <ScrumTaskCardContent
                        task={task}
                        onSubtaskAction={handleScrumSubtaskAction}
                        onUpdateTask={handleScrumTaskUpdate}
                      />
                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-[10px] text-slate-400">
                        <button
                          type="button"
                          onClick={() => handleUpdateTaskStatus(task.id, 'in_progress')}
                          className="px-1.5 py-0.5 rounded hover:bg-slate-100 text-slate-600 font-bold cursor-pointer"
                        >
                          Revise
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUpdateTaskStatus(task.id, 'done')}
                          className="px-2 py-0.5 rounded bg-emerald-600 text-white hover:bg-emerald-700 font-bold flex items-center gap-1 cursor-pointer transition-colors"
                          title="Approve & Mark Done"
                        >
                          <span>Signoff</span>
                          <Check className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Column 4: Blocked (Impediments) */}
              <div className="bg-rose-50/40 dark:bg-rose-950/20 border border-rose-200/60 dark:border-rose-900/40 rounded-2xl p-3 flex flex-col space-y-3 min-h-[500px]">
                <div className="flex items-center justify-between pb-2 border-b border-rose-200/60 dark:border-rose-900/40">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-ping" />
                    <h4 className="text-xs font-bold uppercase tracking-wider text-rose-900 dark:text-rose-300">
                      Blocked
                    </h4>
                  </div>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-900/60 text-rose-800 dark:text-rose-200 font-bold">
                    {tasksByColumn.blocked.length}
                  </span>
                </div>

                <div className="flex-1 space-y-2.5 overflow-y-auto">
                  {tasksByColumn.blocked.map((task) => (
                    <div
                      key={task.id}
                      className="bg-white dark:bg-[#0c1815] border border-rose-300 dark:border-rose-900/60 rounded-xl p-3 shadow-xs space-y-2 group"
                    >
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-900/40 text-rose-800 dark:text-rose-300 font-semibold capitalize">
                          {task.category}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white font-bold font-mono">
                          IMPEDIMENT
                        </span>
                      </div>
                      <ScrumTaskCardContent
                        task={task}
                        isBlocked
                        onSubtaskAction={handleScrumSubtaskAction}
                        onUpdateTask={handleScrumTaskUpdate}
                      />
                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-[10px] text-slate-400">
                        <button
                          type="button"
                          onClick={() => handleUpdateTaskStatus(task.id, 'in_progress')}
                          className="px-2 py-0.5 rounded bg-emerald-600 text-white hover:bg-emerald-700 font-bold cursor-pointer"
                          title="Unblock task"
                        >
                          Unblock
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Column 5: Done & Verified */}
              <div className="bg-emerald-50/40 dark:bg-emerald-950/20 border border-emerald-200/60 dark:border-emerald-900/40 rounded-2xl p-3 flex flex-col space-y-3 min-h-[500px]">
                <div className="flex items-center justify-between pb-2 border-b border-emerald-200/60 dark:border-emerald-900/40">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                    <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-900 dark:text-emerald-300">
                      Done &amp; Verified
                    </h4>
                  </div>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200 font-bold">
                    {tasksByColumn.done.length}
                  </span>
                </div>

                <div className="flex-1 space-y-2.5 overflow-y-auto">
                  {tasksByColumn.done.map((task) => (
                    <div
                      key={task.id}
                      className="bg-white dark:bg-[#0c1815] border border-emerald-200 dark:border-emerald-900/40 rounded-xl p-3 shadow-xs space-y-2 opacity-90 hover:opacity-100 transition-opacity"
                    >
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300 font-semibold capitalize">
                          {task.category}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-600 font-bold font-mono">
                          {task.storyPoints} pts
                        </span>
                      </div>
                      <ScrumTaskCardContent
                        task={task}
                        isDone
                        onSubtaskAction={handleScrumSubtaskAction}
                        onUpdateTask={handleScrumTaskUpdate}
                      />
                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-[10px] text-slate-400">
                        <span className="text-emerald-600 font-medium flex items-center gap-1">
                          <CheckCircle className="w-3 h-3" /> Done
                        </span>
                        <span className="truncate max-w-[100px]">{task.assigneeName}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

            </div>

          </div>
        )}

        {/* TAB 3: LIFECYCLE MILESTONES ROADMAP */}
        {activeTab === 'roadmap' && (
          <div className="bg-white dark:bg-[#0c1815] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-xs space-y-6">
            <div>
              <h3 className="text-base font-bold text-[#053229] dark:text-[#E1D4C2]">
                Architectural &amp; Site Lifecycle Roadmap
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                7-Phase End-to-End Execution Sequence from Concept to Final Handover
              </p>
            </div>

            <div className="space-y-4">
              {[
                { phase: 1, title: 'Concept & Space Planning', status: 'Completed', progress: 100, owner: 'Sarang', date: 'Oct 15 - Oct 28' },
                { phase: 2, title: 'Schematic Design & 3D Renderings', status: 'Completed', progress: 100, owner: 'Sarang / Sakshi', date: 'Oct 29 - Nov 05' },
                { phase: 3, title: 'Detailed Working Drawings & GFC Package', status: 'In Progress', progress: 70, owner: 'Sarang', date: 'Nov 06 - Nov 18' },
                { phase: 4, title: 'Civil & Structural Site Execution', status: 'In Progress', progress: 45, owner: 'Pranil (Site Lead)', date: 'Nov 12 - Dec 05' },
                { phase: 5, title: 'MEP, Electrical & HVAC Procurement', status: 'Upcoming', progress: 15, owner: 'Minit (Commercials)', date: 'Nov 20 - Dec 15' },
                { phase: 6, title: 'Interior Fitouts, Joinery & Finishes', status: 'Upcoming', progress: 0, owner: 'Akash / Vinay', date: 'Dec 10 - Jan 15' },
                { phase: 7, title: 'Snagging, Testing & Handover', status: 'Upcoming', progress: 0, owner: 'Executive Signoff', date: 'Jan 16 - Jan 31' },
              ].map((phaseItem) => (
                <div
                  key={phaseItem.phase}
                  className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/60 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3">
                    <div className={`w-8 h-8 rounded-xl flex items-center justify-center font-bold text-xs ${
                      phaseItem.status === 'Completed'
                        ? 'bg-emerald-500 text-white'
                        : phaseItem.status === 'In Progress'
                        ? 'bg-[#053229] text-[#72B0AB] border border-[#72B0AB]/40'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                    }`}>
                      {phaseItem.status === 'Completed' ? <Check className="w-4 h-4" /> : phaseItem.phase}
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                        {phaseItem.title}
                      </h4>
                      <p className="text-xs text-slate-400">
                        Lead: <strong className="text-slate-600 dark:text-slate-300">{phaseItem.owner}</strong> • Timeline: {phaseItem.date}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-4">
                    <div className="w-36 hidden sm:block">
                      <div className="flex justify-between text-[10px] text-slate-400 font-mono mb-1">
                        <span>Progress</span>
                        <span>{phaseItem.progress}%</span>
                      </div>
                      <div className="w-full bg-slate-200 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
                        <div
                          className="bg-emerald-500 h-full rounded-full"
                          style={{ width: `${phaseItem.progress}%` }}
                        />
                      </div>
                    </div>

                    <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                      phaseItem.status === 'Completed'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                        : phaseItem.status === 'In Progress'
                        ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300'
                        : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    }`}>
                      {phaseItem.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 4: SCRUM TEAM & CAPACITY */}
        {activeTab === 'team' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            
            <div className="bg-white dark:bg-[#0c1815] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-xs space-y-4">
              <h3 className="text-base font-bold text-[#053229] dark:text-[#E1D4C2]">
                Assigned Scrum Squad &amp; Workload
              </h3>

              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {[
                  { name: 'Sarang Pramodrao Alandkar', role: 'Lead Architect & Scrum Master', pts: 13, tasks: 3, capacity: 85 },
                  { name: 'Pranil (Site Lead)', role: 'Site Engineer (Civil & Structural)', pts: 9, tasks: 2, capacity: 70 },
                  { name: 'Minit (Commercials)', role: 'Procurement Specialist', pts: 6, tasks: 2, capacity: 60 },
                  { name: 'Sakshi / Akash', role: 'Architectural Working Drawings', pts: 6, tasks: 2, capacity: 50 },
                  { name: 'Jayesh (MD/CEO)', role: 'Executive Sponsor & Escalation', pts: 5, tasks: 1, capacity: 40 },
                ].map((member, idx) => (
                  <div key={idx} className="py-3 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-[#053229] text-[#72B0AB] font-bold text-sm flex items-center justify-center">
                        {member.name.split(' ')[0][0]}
                      </div>
                      <div>
                        <h4 className="text-xs sm:text-sm font-bold text-gray-900 dark:text-gray-100">
                          {member.name}
                        </h4>
                        <p className="text-[11px] text-slate-400">{member.role}</p>
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="text-xs font-mono font-bold text-[#053229] dark:text-[#E1D4C2]">
                        {member.pts} pts ({member.tasks} tasks)
                      </div>
                      <div className="text-[10px] text-emerald-600 font-semibold">{member.capacity}% Allocated</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white dark:bg-[#0c1815] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-xs space-y-4">
              <h3 className="text-base font-bold text-[#053229] dark:text-[#E1D4C2]">
                Squad Communication &amp; Delegation
              </h3>
              <p className="text-xs text-slate-400">
                Direct duty delegation and presence verification active for all colleagues assigned to this commission.
              </p>

              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                <div className="font-bold text-[#053229] dark:text-[#E1D4C2]">Active Standup Channel:</div>
                <p className="text-slate-500">
                  Telegram &amp; Studio OS live webhook syncing daily site logs and blocker alerts directly to MD / CEO cockpit.
                </p>
                <div className="pt-2">
                  <Link
                    href="/hr"
                    className="text-xs font-bold text-[#053229] dark:text-[#72B0AB] hover:underline"
                  >
                    View Staff Attendance &amp; Duty Delegation Ledger →
                  </Link>
                </div>
              </div>
            </div>

          </div>
        )}

        {/* TAB 5: SITE ACTIVITY & LIVE DSR STREAM */}
        {activeTab === 'site_dsr' && (
          <div className="bg-white dark:bg-[#0c1815] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-xs space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#053229] dark:text-[#E1D4C2]">
                  Live Daily Site Reports (DSR) &amp; Defect Snags
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Synchronized from field site engineers at the job site
                </p>
              </div>
              <Link
                href="/site"
                className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-[#053229] hover:text-[#E1D4C2] transition-colors text-xs font-bold"
              >
                Open Site Dashboard →
              </Link>
            </div>

            {dsrLogs.length === 0 ? (
              <div className="p-8 text-center bg-slate-50 dark:bg-slate-900/50 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 space-y-2">
                <HardHat className="w-8 h-8 text-slate-400 mx-auto" />
                <p className="text-xs text-slate-500 font-medium">No site reports logged for this project yet.</p>
                <Link href="/dsr" className="text-xs font-bold text-emerald-600 hover:underline">
                  Log New DSR from Field Site →
                </Link>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {dsrLogs.map((dsr, idx) => (
                  <div key={idx} className="py-4 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-gray-900 dark:text-gray-100">
                        {new Date(dsr.created_at).toLocaleDateString()} • {new Date(dsr.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-bold">
                        Labor Count: {dsr.labor_count || 0} Workers
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {dsr.work_completed_notes || 'Routine execution completed on site.'}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 6: SCOPE & DOSSIER */}
        {activeTab === 'scope' && (
          <div className="bg-white dark:bg-[#0c1815] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-xs space-y-6">
            <div>
              <h3 className="text-base font-bold text-[#053229] dark:text-[#E1D4C2]">
                Commercial Scope, Financials &amp; Timeline Notes
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Executive details preserved from original commission registration
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1">
                <span className="text-slate-400 font-bold">Client / Company</span>
                <p className="text-sm font-bold text-gray-900 dark:text-gray-100">{project?.client_name}</p>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1">
                <span className="text-slate-400 font-bold">Typology &amp; Scope</span>
                <p className="text-sm font-bold text-gray-900 dark:text-gray-100">{project?.typology}</p>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1">
                <span className="text-slate-400 font-bold">Ticket Size</span>
                <p className="text-sm font-bold text-emerald-600 font-mono">₹{Number(project?.ticket_size || 0).toLocaleString()}</p>
              </div>
            </div>

            {/* Notes history */}
            <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
              <h4 className="text-sm font-bold text-gray-900 dark:text-gray-100">Project Notes &amp; Activity Log</h4>
              
              <div className="space-y-2 max-h-64 overflow-y-auto pr-2">
                {projectNotes.length === 0 ? (
                  <p className="text-xs text-slate-400 italic">No notes recorded yet.</p>
                ) : (
                  projectNotes.map((note) => (
                    <div key={note.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs space-y-1">
                      <div className="flex justify-between text-[10px] text-slate-400">
                        <span className="font-bold">{note.author_name}</span>
                        <span>{formatISTTime(note.created_at, false)}</span>
                      </div>
                      <p className="text-slate-700 dark:text-slate-300">{note.content}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

      </main>

      {/* MODAL 1: ADD SPRINT TASK */}
      {isAddTaskModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0c1815] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 w-full max-w-lg shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-base font-bold text-[#053229] dark:text-[#E1D4C2] flex items-center gap-2">
                <Plus className="w-5 h-5 text-[#72B0AB]" />
                Add Sprint Task
              </h3>
              <button
                type="button"
                onClick={() => setIsAddTaskModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateTask} className="space-y-4 text-xs">
              <div className="space-y-1">
                <label className="font-bold text-slate-700 dark:text-slate-300">Task Title *</label>
                <input
                  type="text"
                  required
                  value={newTaskForm.title}
                  onChange={(e) => setNewTaskForm({ ...newTaskForm, title: e.target.value })}
                  placeholder="e.g. Structural GFC drawings floor 2 slab"
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-[#053229]"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-slate-700 dark:text-slate-300">Description / Scope</label>
                <textarea
                  rows={2}
                  value={newTaskForm.description}
                  onChange={(e) => setNewTaskForm({ ...newTaskForm, description: e.target.value })}
                  placeholder="Specific requirements, deliverables, or dependencies..."
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-[#053229]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-bold text-slate-700 dark:text-slate-300">Category</label>
                  <select
                    value={newTaskForm.category}
                    onChange={(e) => setNewTaskForm({ ...newTaskForm, category: e.target.value as ScrumTask['category'] })}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs focus:outline-none"
                  >
                    <option value="architecture">Architecture / Design</option>
                    <option value="site">Civil / Site Eng</option>
                    <option value="procurement">Procurement &amp; BOQ</option>
                    <option value="approvals">Approvals &amp; NOC</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-slate-700 dark:text-slate-300">Story Points (Complexity)</label>
                  <select
                    value={newTaskForm.storyPoints}
                    onChange={(e) => setNewTaskForm({ ...newTaskForm, storyPoints: Number(e.target.value) })}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs focus:outline-none font-mono"
                  >
                    <option value={1}>1 pt (Minor fix / Check)</option>
                    <option value={2}>2 pts (Standard review)</option>
                    <option value={3}>3 pts (Medium deliverable)</option>
                    <option value={5}>5 pts (Major GFC drawing / Audit)</option>
                    <option value={8}>8 pts (Critical milestone)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-bold text-slate-700 dark:text-slate-300">Assignee</label>
                  <input
                    type="text"
                    value={newTaskForm.assigneeName}
                    onChange={(e) => setNewTaskForm({ ...newTaskForm, assigneeName: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-slate-700 dark:text-slate-300">Priority</label>
                  <select
                    value={newTaskForm.priority}
                    onChange={(e) => setNewTaskForm({ ...newTaskForm, priority: e.target.value as ScrumTask['priority'] })}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs focus:outline-none"
                  >
                    <option value="Normal">Normal</option>
                    <option value="High">High</option>
                    <option value="Urgent">Urgent</option>
                    <option value="Critical">Critical</option>
                  </select>
                </div>
              </div>

              {/* Subtasks Builder inside Add Sprint Task Modal */}
              <div className="space-y-2 pt-1">
                <label className="font-bold text-slate-700 dark:text-slate-300 block">
                  Subtasks (Optional{newTaskSubtasks.length > 0 ? ` • ${newTaskSubtasks.length}` : ''})
                </label>
                {newTaskSubtasks.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {newTaskSubtasks.map((st, idx) => (
                      <span
                        key={`${st}-${idx}`}
                        className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-medium"
                      >
                        <span className="font-mono text-[10px] text-[#72B0AB]">{idx + 1}.</span>
                        <span>{st}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setNewTaskSubtasks((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-slate-400 hover:text-rose-500 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={draftTaskSubtask}
                    onChange={(e) => setDraftTaskSubtask(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const clean = draftTaskSubtask.trim();
                        if (clean) {
                          setNewTaskSubtasks((prev) => [...prev, clean]);
                          setDraftTaskSubtask('');
                        }
                      }
                    }}
                    placeholder="Add a subtask & press Enter (e.g. Check steel grade, Raise PO)..."
                    className="flex-1 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs focus:outline-none focus:border-[#053229]"
                  />
                  <button
                    type="button"
                    disabled={!draftTaskSubtask.trim()}
                    onClick={() => {
                      const clean = draftTaskSubtask.trim();
                      if (clean) {
                        setNewTaskSubtasks((prev) => [...prev, clean]);
                        setDraftTaskSubtask('');
                      }
                    }}
                    className="px-3 py-1.5 rounded-xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    + Add Subtask
                  </button>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddTaskModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#053229] hover:bg-[#074337] text-[#E1D4C2] font-bold cursor-pointer"
                >
                  Create Task
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: LOG BLOCKER */}
      {isLogBlockerModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0c1815] border border-rose-200 dark:border-rose-900/60 rounded-3xl p-6 w-full max-w-lg shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-rose-100 dark:border-rose-950">
              <h3 className="text-base font-bold text-rose-700 dark:text-rose-400 flex items-center gap-2">
                <AlertOctagon className="w-5 h-5 text-rose-600" />
                Log Site / Design Impediment (Blocker)
              </h3>
              <button
                type="button"
                onClick={() => setIsLogBlockerModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleLogBlocker} className="space-y-4 text-xs">
              <div className="space-y-1">
                <label className="font-bold text-slate-700 dark:text-slate-300">Impediment Title *</label>
                <input
                  type="text"
                  required
                  value={newBlockerForm.title}
                  onChange={(e) => setNewBlockerForm({ ...newBlockerForm, title: e.target.value })}
                  placeholder="e.g. Fire safety consultant delayed duct approval"
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-slate-700 dark:text-slate-300">Description &amp; Impact</label>
                <textarea
                  rows={3}
                  value={newBlockerForm.description}
                  onChange={(e) => setNewBlockerForm({ ...newBlockerForm, description: e.target.value })}
                  placeholder="Explain why work is stopped and who needs to intervene..."
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-slate-700 dark:text-slate-300">Severity Level</label>
                <select
                  value={newBlockerForm.severity}
                  onChange={(e) => setNewBlockerForm({ ...newBlockerForm, severity: e.target.value as 'L1 Critical' | 'High' | 'Medium' })}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs focus:outline-none font-bold"
                >
                  <option value="L1 Critical">L1 Critical (Work Halted On Site)</option>
                  <option value="High">High (Impacting Next Sprint Milestone)</option>
                  <option value="Medium">Medium (Attention Required)</option>
                </select>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsLogBlockerModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer"
                >
                  Broadcast Blocker
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}

