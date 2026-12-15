import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { createClient, type PostgrestError, type SupabaseClient, type User } from '@supabase/supabase-js';
import {
  AEC_PHASES,
  createScrumTaskSchema,
  deleteScrumTaskQuerySchema,
  getScrumTasksQuerySchema,
  updateScrumTaskSchema,
  type DependencyConflictResponse,
  type PhaseGate,
  type PhaseKey,
  type ScrumBoardResponse,
  type ScrumProjectSummary,
  type ScrumTaskRecord,
  type ScrumTaskStatus,
} from '@/lib/scrumTypes';

export const dynamic = 'force-dynamic';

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
          // Read-only cookie store during certain render/request lifecycles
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

function extractBlockedTitleFromError(error: PostgrestError): string | null {
  const match = (error.message || '').match(/TASK_DEPENDENCY_BLOCKED:\s*(.+)$/i);
  return match?.[1]?.trim() || null;
}

async function buildDependencyConflictResponse(
  supabase: SupabaseClient,
  error: PostgrestError,
  dependsOnTaskId: string | null | undefined
): Promise<NextResponse<DependencyConflictResponse>> {
  let blockingTitle = extractBlockedTitleFromError(error) || 'Upstream prerequisite task';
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

  const payload: DependencyConflictResponse = {
    error: 'DEPENDENCY_BLOCKED',
    message: `Cannot move task to Done until "${blockingTitle}" is completed.`,
    blocking_task_id: blockingTaskId,
    blocking_task_title: blockingTitle,
  };

  return NextResponse.json(payload, { status: 409 });
}

async function ensureDefaultPhaseGates(
  supabase: SupabaseClient,
  projectId: string
): Promise<PhaseGate[]> {
  const { data: existingGates, error: selectErr } = await supabase
    .from('project_phase_gates')
    .select('id, project_id, phase_key, phase_label, phase_order, status, completion_pct, target_date, completed_at, updated_at')
    .eq('project_id', projectId)
    .order('phase_order', { ascending: true });

  if (selectErr) {
    throw selectErr;
  }

  const existingKeys = new Set((existingGates || []).map((g) => g.phase_key));
  const missingPhases = AEC_PHASES.filter((phase) => !existingKeys.has(phase.key));

  if (missingPhases.length > 0) {
    const seedRows = missingPhases.map((phase) => ({
      project_id: projectId,
      phase_key: phase.key,
      phase_label: phase.label,
      phase_order: phase.order,
      status: 'not_started' as const,
      completion_pct: 0,
    }));

    const { error: upsertErr } = await supabase
      .from('project_phase_gates')
      .upsert(seedRows, { onConflict: 'project_id,phase_key', ignoreDuplicates: true });

    if (upsertErr) {
      throw upsertErr;
    }

    const { data: reloadedGates, error: reloadErr } = await supabase
      .from('project_phase_gates')
      .select('id, project_id, phase_key, phase_label, phase_order, status, completion_pct, target_date, completed_at, updated_at')
      .eq('project_id', projectId)
      .order('phase_order', { ascending: true });

    if (reloadErr) {
      throw reloadErr;
    }
    return (reloadedGates || []) as PhaseGate[];
  }

  return (existingGates || []) as PhaseGate[];
}

function hydrateTasks(rows: RawScrumTaskRow[]): ScrumTaskRecord[] {
  const byId = new Map<string, RawScrumTaskRow>();
  for (const row of rows) {
    byId.set(row.id, row);
  }

  return rows.map((row) => {
    const upstream = row.depends_on_task_id ? byId.get(row.depends_on_task_id) : undefined;
    return {
      ...row,
      depends_on_task_title: upstream ? upstream.title : null,
      depends_on_task_status: upstream ? upstream.status : null,
    };
  });
}

async function hydrateSingleTask(
  supabase: SupabaseClient,
  row: RawScrumTaskRow
): Promise<ScrumTaskRecord> {
  if (!row.depends_on_task_id) {
    return {
      ...row,
      depends_on_task_title: null,
      depends_on_task_status: null,
    };
  }

  const { data: upstream } = await supabase
    .from('scrum_tasks')
    .select('id, title, status')
    .eq('id', row.depends_on_task_id)
    .maybeSingle();

  return {
    ...row,
    depends_on_task_title: upstream?.title ? String(upstream.title) : null,
    depends_on_task_status: (upstream?.status as ScrumTaskStatus | undefined) ?? null,
  };
}

export async function GET(req: NextRequest) {
  try {
    const { supabase, user } = await getSessionSupabase(req);
    if (!user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const parsedQuery = getScrumTasksQuerySchema.safeParse({
      project_id: req.nextUrl.searchParams.get('project_id') || '',
    });

    if (!parsedQuery.success) {
      return NextResponse.json(
        {
          error: 'VALIDATION_ERROR',
          message: 'Valid project_id UUID query parameter is required',
          issues: parsedQuery.error.issues,
        },
        { status: 400 }
      );
    }

    const { project_id: projectId } = parsedQuery.data;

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

    const [phaseGates, tasksResult] = await Promise.all([
      ensureDefaultPhaseGates(supabase, projectId),
      supabase
        .from('scrum_tasks')
        .select('*')
        .eq('project_id', projectId)
        .order('position', { ascending: true })
        .order('created_at', { ascending: true }),
    ]);

    if (tasksResult.error) {
      return NextResponse.json({ error: tasksResult.error.message }, { status: 500 });
    }

    const hydratedTasks = hydrateTasks((tasksResult.data || []) as RawScrumTaskRow[]);

    const enrichedGates: PhaseGate[] = phaseGates.map((gate) => {
      const gateTasks = hydratedTasks.filter((t) => t.phase_key === gate.phase_key);
      const completedTasks = gateTasks.filter((t) => t.status === 'done').length;
      const blockedTasks = gateTasks.filter(
        (t) =>
          t.status === 'blocked' ||
          (Boolean(t.depends_on_task_id) && t.depends_on_task_status !== 'done' && t.status !== 'done')
      ).length;

      return {
        ...gate,
        total_tasks: gateTasks.length,
        completed_tasks: completedTasks,
        blocked_tasks: blockedTasks,
      };
    });

    const project: ScrumProjectSummary = {
      id: String(projectRow.id),
      project_code: String(projectRow.project_code || projectRow.code || 'PRJ'),
      project_name: String(projectRow.project_name || projectRow.name || 'Untitled Project'),
      client_name: (projectRow.client_name || projectRow.company_name || null) as string | null,
      status: (projectRow.status || null) as string | null,
      project_owner: (projectRow.project_owner || null) as string | null,
    };

    const response: ScrumBoardResponse = {
      project,
      phase_gates: enrichedGates,
      tasks: hydratedTasks,
    };

    return NextResponse.json(response);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load Scrum board';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { supabase, user } = await getSessionSupabase(req);
    if (!user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const rawBody = await req.json().catch(() => null);
    const parsed = createScrumTaskSchema.safeParse(rawBody);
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
    const gates = await ensureDefaultPhaseGates(supabase, input.project_id);
    const matchedGate = gates.find((g) => g.phase_key === input.phase_key);

    let nextPosition = input.position;
    if (nextPosition === undefined) {
      const { count } = await supabase
        .from('scrum_tasks')
        .select('id', { count: 'exact', head: true })
        .eq('project_id', input.project_id)
        .eq('status', input.status);
      nextPosition = count ?? 0;
    }

    const insertPayload = {
      project_id: input.project_id,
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
      position: nextPosition,
      created_by: user.id,
    };

    const { data: created, error: insertErr } = await supabase
      .from('scrum_tasks')
      .insert(insertPayload)
      .select('*')
      .single();

    if (insertErr) {
      if (isDependencyBlockedError(insertErr)) {
        return buildDependencyConflictResponse(supabase, insertErr, input.depends_on_task_id);
      }
      return NextResponse.json({ error: insertErr.message }, { status: 500 });
    }

    const task = await hydrateSingleTask(supabase, created as RawScrumTaskRow);
    return NextResponse.json({ task }, { status: 201 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to create task';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { supabase, user } = await getSessionSupabase(req);
    if (!user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const rawBody = await req.json().catch(() => null);
    const parsed = updateScrumTaskSchema.safeParse(rawBody);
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
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json({ error: fetchErr.message }, { status: 500 });
    }

    if (!existing) {
      return NextResponse.json(
        { error: 'TASK_NOT_FOUND', message: 'Scrum task not found or access denied' },
        { status: 404 }
      );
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
      if (input.phase_gate_id !== undefined) {
        updatePayload.phase_gate_id = input.phase_gate_id;
      } else if (input.phase_key !== existing.phase_key) {
        const gates = await ensureDefaultPhaseGates(supabase, String(existing.project_id));
        const gate = gates.find((g) => g.phase_key === input.phase_key);
        updatePayload.phase_gate_id = gate?.id ?? null;
      }
    } else if (input.phase_gate_id !== undefined) {
      updatePayload.phase_gate_id = input.phase_gate_id;
    }

    if (Object.keys(updatePayload).length === 0) {
      return NextResponse.json(
        { error: 'VALIDATION_ERROR', message: 'No updatable fields provided' },
        { status: 400 }
      );
    }

    const { data: updated, error: updateErr } = await supabase
      .from('scrum_tasks')
      .update(updatePayload)
      .eq('id', input.id)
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

    const task = await hydrateSingleTask(supabase, updated as RawScrumTaskRow);
    return NextResponse.json({ task });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to update task';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { supabase, user } = await getSessionSupabase(req);
    if (!user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    let candidateId = req.nextUrl.searchParams.get('id') || '';
    if (!candidateId) {
      const body = await req.json().catch(() => null);
      if (body && typeof body.id === 'string') {
        candidateId = body.id;
      }
    }

    const parsed = deleteScrumTaskQuerySchema.safeParse({ id: candidateId });
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: 'VALIDATION_ERROR',
          message: 'Valid task id UUID is required',
          issues: parsed.error.issues,
        },
        { status: 400 }
      );
    }

    const { data: deleted, error: deleteErr } = await supabase
      .from('scrum_tasks')
      .delete()
      .eq('id', parsed.data.id)
      .select('id')
      .maybeSingle();

    if (deleteErr) {
      return NextResponse.json({ error: deleteErr.message }, { status: 500 });
    }

    if (!deleted) {
      return NextResponse.json(
        { error: 'TASK_NOT_FOUND', message: 'Scrum task not found or access denied' },
        { status: 404 }
      );
    }

    return NextResponse.json({ deleted: true, id: deleted.id });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to delete task';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
