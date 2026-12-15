import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { createClient, type PostgrestError, type SupabaseClient, type User } from '@supabase/supabase-js';
import {
  AEC_PHASES,
  UUID_PATTERN,
  createScrumTaskSchema,
  deleteScrumTaskQuerySchema,
  updateScrumTaskSchema,
  type DependencyConflictResponse,
  type PhaseGate,
  type PhaseKey,
  type ScrumProjectSummary,
  type ScrumTaskRecord,
  type ScrumTaskStatus,
} from '@/lib/scrumTypes';

export const dynamic = 'force-dynamic';

/** Type-only compatibility exports for legacy TaskDetailPopupModal consumer. */
export interface ScrumSubtask {
  id: string;
  title: string;
  is_completed: boolean;
  assigneeId?: string | null;
  assigneeName?: string | null;
  createdAt: string;
}

export interface ScrumTask {
  id: string;
  projectId: string;
  title: string;
  description?: string;
  category: 'architecture' | 'site' | 'procurement' | 'approvals' | 'commercials' | 'snag';
  status: 'backlog' | 'in_progress' | 'review' | 'blocked' | 'done';
  priority: 'Critical' | 'Urgent' | 'High' | 'Normal' | 'Low';
  storyPoints: number;
  assigneeName: string;
  assigneeRole?: string;
  startDate?: string;
  dueDate?: string;
  startTime?: string;
  endTime?: string;
  blockerReason?: string;
  completedAt?: string;
  createdAt: string;
  subtasks?: ScrumSubtask[];
}

interface RawScrumTaskRow {
  id: string;
  project_id: string;
  phase_gate_id: string | null;
  phase_key: PhaseKey;
  title: string;
  description: string | null;
  status: ScrumTaskStatus;
  priority: ScrumTaskRecord['priority'];
  assignee_id: string | null;
  assignee_name: string | null;
  depends_on_task_id: string | null;
  blocker_reason: string | null;
  due_date: string | null;
  position: number;
  completed_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

async function getSessionSupabase(req: Request): Promise<{
  supabase: SupabaseClient;
  user: User | null;
}> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key';

  const cookieStore = await cookies();
  const ssrClient = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Read-only cookie context
        }
      },
    },
  });

  const { data: cookieAuth } = await ssrClient.auth.getUser();
  if (cookieAuth?.user) {
    return { supabase: ssrClient, user: cookieAuth.user };
  }

  const authHeader = req.headers.get('authorization') || '';
  const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : '';

  if (bearerToken) {
    const tokenClient = createClient(url, anonKey, {
      global: { headers: { Authorization: `Bearer ${bearerToken}` } },
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: tokenAuth } = await tokenClient.auth.getUser(bearerToken);
    if (tokenAuth?.user) {
      return { supabase: tokenClient, user: tokenAuth.user };
    }
  }

  return { supabase: ssrClient, user: null };
}

function isDependencyBlockedError(error: PostgrestError | null): boolean {
  if (!error) return false;
  const msg = `${error.message || ''} ${error.details || ''} ${error.hint || ''}`;
  return (
    error.code === 'P0001' ||
    msg.includes('TASK_DEPENDENCY_BLOCKED') ||
    msg.includes('enforce_task_dependency')
  );
}

async function buildDependencyConflictResponse(
  supabase: SupabaseClient,
  error: PostgrestError,
  dependsOnTaskId: string | null | undefined
): Promise<NextResponse<DependencyConflictResponse>> {
  const match = (error.message || '').match(/TASK_DEPENDENCY_BLOCKED:\s*(.+)$/i);
  let blockingTitle = match?.[1]?.trim() || 'Upstream prerequisite task';
  const blockingTaskId = dependsOnTaskId || null;

  if (blockingTaskId) {
    const { data: upstream } = await supabase
      .from('scrum_tasks')
      .select('id, title')
      .eq('id', blockingTaskId)
      .maybeSingle();
    if (upstream?.title) {
      blockingTitle = String(upstream.title);
    }
  }

  return NextResponse.json(
    {
      error: 'DEPENDENCY_BLOCKED',
      message: `Cannot move task to Done until "${blockingTitle}" is completed.`,
      blocking_task_id: blockingTaskId,
      blocking_task_title: blockingTitle,
    },
    { status: 409 }
  );
}

async function ensureDefaultPhaseGates(
  supabase: SupabaseClient,
  projectId: string
): Promise<PhaseGate[]> {
  const { data: existing, error } = await supabase
    .from('project_phase_gates')
    .select('id, project_id, phase_key, phase_label, phase_order, status, completion_pct, target_date, completed_at, updated_at')
    .eq('project_id', projectId)
    .order('phase_order', { ascending: true });

  if (error) throw error;

  const existingKeys = new Set((existing || []).map((g) => g.phase_key));
  const missing = AEC_PHASES.filter((p) => !existingKeys.has(p.key));

  if (missing.length > 0) {
    const { error: upsertErr } = await supabase
      .from('project_phase_gates')
      .upsert(
        missing.map((p) => ({
          project_id: projectId,
          phase_key: p.key,
          phase_label: p.label,
          phase_order: p.order,
          status: 'not_started' as const,
          completion_pct: 0,
        })),
        { onConflict: 'project_id,phase_key', ignoreDuplicates: true }
      );

    if (upsertErr) throw upsertErr;

    const { data: reloaded, error: reloadErr } = await supabase
      .from('project_phase_gates')
      .select('id, project_id, phase_key, phase_label, phase_order, status, completion_pct, target_date, completed_at, updated_at')
      .eq('project_id', projectId)
      .order('phase_order', { ascending: true });

    if (reloadErr) throw reloadErr;
    return (reloaded || []) as PhaseGate[];
  }

  return (existing || []) as PhaseGate[];
}

function hydrateTasks(rows: RawScrumTaskRow[]): ScrumTaskRecord[] {
  const map = new Map(rows.map((r) => [r.id, r]));
  return rows.map((row) => {
    const upstream = row.depends_on_task_id ? map.get(row.depends_on_task_id) : undefined;
    return {
      ...row,
      depends_on_task_title: upstream ? upstream.title : null,
      depends_on_task_status: upstream ? upstream.status : null,
    };
  });
}

async function resolveProjectId(
  context: { params: Promise<{ id: string }> | { id: string } }
): Promise<string> {
  const params = await Promise.resolve(context.params);
  return decodeURIComponent(params.id || '').trim();
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const { supabase, user } = await getSessionSupabase(req);
    if (!user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const projectId = await resolveProjectId(context);
    if (!UUID_PATTERN.test(projectId)) {
      return NextResponse.json(
        { error: 'VALIDATION_ERROR', message: 'Invalid project UUID' },
        { status: 400 }
      );
    }

    const { data: projectRow, error: projectErr } = await supabase
      .from('projects')
      .select('id, project_code, code, project_name, name, client_name, company_name, status, project_owner')
      .eq('id', projectId)
      .maybeSingle();

    if (projectErr) {
      return NextResponse.json({ error: projectErr.message }, { status: 500 });
    }
    if (!projectRow) {
      return NextResponse.json(
        { error: 'PROJECT_NOT_FOUND', message: 'Project not found or access denied' },
        { status: 404 }
      );
    }

    const [gates, tasksRes] = await Promise.all([
      ensureDefaultPhaseGates(supabase, projectId),
      supabase
        .from('scrum_tasks')
        .select('*')
        .eq('project_id', projectId)
        .order('position', { ascending: true })
        .order('created_at', { ascending: true }),
    ]);

    if (tasksRes.error) {
      return NextResponse.json({ error: tasksRes.error.message }, { status: 500 });
    }

    const tasks = hydrateTasks((tasksRes.data || []) as RawScrumTaskRow[]);
    const completedCount = tasks.filter((t) => t.status === 'done').length;
    const blockedCount = tasks.filter((t) => t.status === 'blocked').length;
    const inProgressCount = tasks.filter(
      (t) => t.status === 'in_progress' || t.status === 'in_review'
    ).length;

    const project: ScrumProjectSummary = {
      id: String(projectRow.id),
      project_code: String(projectRow.project_code || projectRow.code || 'PRJ'),
      project_name: String(projectRow.project_name || projectRow.name || 'Untitled Project'),
      client_name: (projectRow.client_name || projectRow.company_name || null) as string | null,
      status: (projectRow.status || null) as string | null,
      project_owner: (projectRow.project_owner || null) as string | null,
    };

    return NextResponse.json({
      success: true,
      project,
      phase_gates: gates,
      tasks,
      metrics: {
        totalTasks: tasks.length,
        completedTasks: completedCount,
        inProgressTasks: inProgressCount,
        blockedTasks: blockedCount,
        completionPercent:
          tasks.length > 0 ? Math.round((completedCount / tasks.length) * 100) : 0,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to fetch project scrum board';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const { supabase, user } = await getSessionSupabase(req);
    if (!user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const projectId = await resolveProjectId(context);
    if (!UUID_PATTERN.test(projectId)) {
      return NextResponse.json(
        { error: 'VALIDATION_ERROR', message: 'Invalid project UUID' },
        { status: 400 }
      );
    }

    const rawBody = await req.json().catch(() => null);
    const parsed = createScrumTaskSchema.safeParse({
      ...(rawBody && typeof rawBody === 'object' ? rawBody : {}),
      project_id: projectId,
    });

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: 'VALIDATION_ERROR',
          message: 'Invalid task payload',
          issues: parsed.error.issues,
        },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const gates = await ensureDefaultPhaseGates(supabase, projectId);
    const matchedGate = gates.find((g) => g.phase_key === input.phase_key);

    const { data: created, error: insertErr } = await supabase
      .from('scrum_tasks')
      .insert({
        project_id: projectId,
        phase_gate_id: input.phase_gate_id ?? matchedGate?.id ?? null,
        phase_key: input.phase_key,
        title: input.title,
        description: input.description ?? null,
        status: input.status,
        priority: input.priority,
        assignee_id: input.assignee_id ?? null,
        assignee_name: input.assignee_name ?? null,
        depends_on_task_id: input.depends_on_task_id ?? null,
        blocker_reason: input.blocker_reason ?? null,
        due_date: input.due_date ?? null,
        position: input.position ?? 0,
        created_by: user.id,
      })
      .select('*')
      .single();

    if (insertErr) {
      if (isDependencyBlockedError(insertErr)) {
        return buildDependencyConflictResponse(supabase, insertErr, input.depends_on_task_id);
      }
      return NextResponse.json({ error: insertErr.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, task: created }, { status: 201 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to create project scrum task';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const { supabase, user } = await getSessionSupabase(req);
    if (!user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const projectId = await resolveProjectId(context);
    if (!UUID_PATTERN.test(projectId)) {
      return NextResponse.json(
        { error: 'VALIDATION_ERROR', message: 'Invalid project UUID' },
        { status: 400 }
      );
    }

    const rawBody = await req.json().catch(() => null);
    const parsed = updateScrumTaskSchema.safeParse({
      ...(rawBody && typeof rawBody === 'object' ? rawBody : {}),
      project_id: projectId,
    });

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: 'VALIDATION_ERROR',
          message: 'Invalid task update payload',
          issues: parsed.error.issues,
        },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const { data: existing, error: fetchErr } = await supabase
      .from('scrum_tasks')
      .select('id, project_id, phase_key, depends_on_task_id')
      .eq('id', input.id)
      .eq('project_id', projectId)
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json({ error: fetchErr.message }, { status: 500 });
    }
    if (!existing) {
      return NextResponse.json({ error: 'TASK_NOT_FOUND' }, { status: 404 });
    }

    const updatePayload: Record<string, unknown> = {};
    if (input.title !== undefined) updatePayload.title = input.title;
    if (input.description !== undefined) updatePayload.description = input.description;
    if (input.status !== undefined) updatePayload.status = input.status;
    if (input.priority !== undefined) updatePayload.priority = input.priority;
    if (input.assignee_id !== undefined) updatePayload.assignee_id = input.assignee_id;
    if (input.assignee_name !== undefined) updatePayload.assignee_name = input.assignee_name;
    if (input.depends_on_task_id !== undefined) {
      updatePayload.depends_on_task_id = input.depends_on_task_id;
    }
    if (input.blocker_reason !== undefined) updatePayload.blocker_reason = input.blocker_reason;
    if (input.due_date !== undefined) updatePayload.due_date = input.due_date;
    if (input.position !== undefined) updatePayload.position = input.position;

    if (input.phase_key !== undefined) {
      updatePayload.phase_key = input.phase_key;
      const gates = await ensureDefaultPhaseGates(supabase, projectId);
      const gate = gates.find((g) => g.phase_key === input.phase_key);
      updatePayload.phase_gate_id = input.phase_gate_id ?? gate?.id ?? null;
    }

    const { data: updated, error: updateErr } = await supabase
      .from('scrum_tasks')
      .update(updatePayload)
      .eq('id', input.id)
      .eq('project_id', projectId)
      .select('*')
      .single();

    if (updateErr) {
      if (isDependencyBlockedError(updateErr)) {
        const effectiveDepId =
          input.depends_on_task_id !== undefined
            ? input.depends_on_task_id
            : (existing.depends_on_task_id as string | null);
        return buildDependencyConflictResponse(supabase, updateErr, effectiveDepId);
      }
      return NextResponse.json({ error: updateErr.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, task: updated });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to update project scrum task';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const { supabase, user } = await getSessionSupabase(req);
    if (!user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const projectId = await resolveProjectId(context);
    if (!UUID_PATTERN.test(projectId)) {
      return NextResponse.json(
        { error: 'VALIDATION_ERROR', message: 'Invalid project UUID' },
        { status: 400 }
      );
    }

    const taskId = req.nextUrl.searchParams.get('taskId') || req.nextUrl.searchParams.get('id') || '';
    const parsed = deleteScrumTaskQuerySchema.safeParse({ id: taskId });
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'VALIDATION_ERROR', message: 'Valid task id UUID is required' },
        { status: 400 }
      );
    }

    const { data: deleted, error: deleteErr } = await supabase
      .from('scrum_tasks')
      .delete()
      .eq('id', parsed.data.id)
      .eq('project_id', projectId)
      .select('id')
      .maybeSingle();

    if (deleteErr) {
      return NextResponse.json({ error: deleteErr.message }, { status: 500 });
    }
    if (!deleted) {
      return NextResponse.json({ error: 'TASK_NOT_FOUND' }, { status: 404 });
    }

    return NextResponse.json({ success: true, deleted: true, id: deleted.id });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to delete project scrum task';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
