import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import { getAuthenticatedActor } from '@/lib/serverSessionAuth';
import {
  AEC_PHASES,
  getPhaseDefinition,
  type BlockerBreakdownItem,
  type ExecutiveBlockerItem,
  type ExecutivePortfolioResponse,
  type ExecutiveProjectRow,
  type PhaseComparisonItem,
  type PhaseGate,
  type PhaseKey,
  type RagDistributionItem,
  type RagStatus,
  type ScrumTaskPriority,
  type ScrumTaskStatus,
} from '@/lib/scrumTypes';

export const dynamic = 'force-dynamic';

interface PortfolioAnalyticsViewRow {
  project_id: string;
  project_code: string | null;
  project_name: string | null;
  client_name: string | null;
  project_owner: string | null;
  project_status: string | null;
  total_tasks: number | null;
  completed_tasks: number | null;
  completion_pct: number | null;
  blocked_count: number | null;
  overdue_count: number | null;
  velocity_7d: number | null;
  active_phase: string | null;
  rag_status: string | null;
  updated_at: string | null;
}

interface RawBlockerTaskRow {
  id: string;
  project_id: string;
  phase_key: PhaseKey;
  title: string;
  status: ScrumTaskStatus;
  priority: ScrumTaskPriority;
  assignee_name: string | null;
  blocker_reason: string | null;
  due_date: string | null;
  depends_on_task_id: string | null;
  created_at: string;
  updated_at: string;
}

const PRIORITY_RANK: Record<ScrumTaskPriority, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

const RAG_RANK: Record<RagStatus, number> = {
  red: 0,
  amber: 1,
  green: 2,
};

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

function normalizeRag(value: string | null | undefined): RagStatus {
  if (value === 'red' || value === 'amber' || value === 'green') return value;
  return 'green';
}

function normalizePhaseKey(value: string | null | undefined): PhaseKey {
  const matched = AEC_PHASES.find((p) => p.key === value);
  return matched ? matched.key : 'concept';
}

function buildCompletePhaseGates(projectId: string, existing: PhaseGate[]): PhaseGate[] {
  const byKey = new Map<PhaseKey, PhaseGate>();
  for (const gate of existing) {
    byKey.set(gate.phase_key, gate);
  }

  return AEC_PHASES.map((phase) => {
    const found = byKey.get(phase.key);
    if (found) return found;
    return {
      id: `${projectId}-${phase.key}`,
      project_id: projectId,
      phase_key: phase.key,
      phase_label: phase.label,
      phase_order: phase.order,
      status: 'not_started',
      completion_pct: 0,
      target_date: null,
      completed_at: null,
      updated_at: new Date(0).toISOString(),
    };
  });
}

export async function GET(req: NextRequest) {
  try {
    const [{ supabase, user }, actor] = await Promise.all([
      getSessionSupabase(req),
      getAuthenticatedActor(req),
    ]);
    if (!user || !actor) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    if (!actor.isExecutive) {
      return NextResponse.json({ error: 'Executive access required' }, { status: 403 });
    }

    const now = new Date();
    const todayIsoDate = now.toISOString().slice(0, 10);
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const sevenDaysAgoIso = sevenDaysAgo.toISOString();
    const sevenDaysAgoDate = sevenDaysAgoIso.slice(0, 10);

    const [analyticsRes, phaseGatesRes, activeBlockersRes] = await Promise.all([
      supabase
        .from('ceo_portfolio_analytics')
        .select('*')
        .order('project_name', { ascending: true }),
      supabase
        .from('project_phase_gates')
        .select('id, project_id, phase_key, phase_label, phase_order, status, completion_pct, target_date, completed_at, updated_at')
        .order('phase_order', { ascending: true }),
      supabase
        .from('scrum_tasks')
        .select('id, project_id, phase_key, title, status, priority, assignee_name, blocker_reason, due_date, depends_on_task_id, created_at, updated_at')
        .or(`status.eq.blocked,and(due_date.lt.${todayIsoDate},status.neq.done)`)
        .order('updated_at', { ascending: false }),
    ]);

    if (analyticsRes.error) {
      return NextResponse.json(
        { error: `Failed loading portfolio analytics: ${analyticsRes.error.message}` },
        { status: 500 }
      );
    }
    if (phaseGatesRes.error) {
      return NextResponse.json(
        { error: `Failed loading phase gates: ${phaseGatesRes.error.message}` },
        { status: 500 }
      );
    }
    if (activeBlockersRes.error) {
      return NextResponse.json(
        { error: `Failed loading active blockers: ${activeBlockersRes.error.message}` },
        { status: 500 }
      );
    }

    const analyticsRows = (analyticsRes.data || []) as PortfolioAnalyticsViewRow[];
    const allPhaseGates = (phaseGatesRes.data || []) as PhaseGate[];
    const rawBlockers = (activeBlockersRes.data || []) as RawBlockerTaskRow[];

    // Resolve upstream dependency titles for any blocked/overdue tasks with depends_on_task_id
    const dependencyIds = Array.from(
      new Set(
        rawBlockers
          .map((b) => b.depends_on_task_id)
          .filter((id): id is string => Boolean(id))
      )
    );

    const dependencyTitleMap = new Map<string, string>();
    if (dependencyIds.length > 0) {
      const { data: upstreamRows } = await supabase
        .from('scrum_tasks')
        .select('id, title')
        .in('id', dependencyIds);
      for (const row of upstreamRows || []) {
        dependencyTitleMap.set(String(row.id), String(row.title));
      }
    }

    const gatesByProject = new Map<string, PhaseGate[]>();
    for (const gate of allPhaseGates) {
      const list = gatesByProject.get(gate.project_id) || [];
      list.push(gate);
      gatesByProject.set(gate.project_id, list);
    }

    const projectLookup = new Map<string, { name: string; code: string }>();
    const projects: ExecutiveProjectRow[] = analyticsRows.map((row) => {
      const projectId = String(row.project_id);
      const projectName = String(row.project_name || 'Untitled Project');
      const projectCode = String(row.project_code || 'PRJ');
      projectLookup.set(projectId, { name: projectName, code: projectCode });

      const activePhase = normalizePhaseKey(row.active_phase);
      const phaseMeta = getPhaseDefinition(activePhase);
      const completeGates = buildCompletePhaseGates(
        projectId,
        gatesByProject.get(projectId) || []
      );

      return {
        project_id: projectId,
        project_code: projectCode,
        project_name: projectName,
        client_name: row.client_name ?? null,
        project_owner: row.project_owner ?? null,
        rag_status: normalizeRag(row.rag_status),
        completion_pct: Number(row.completion_pct ?? 0),
        total_tasks: Number(row.total_tasks ?? 0),
        completed_tasks: Number(row.completed_tasks ?? 0),
        blocked_count: Number(row.blocked_count ?? 0),
        overdue_count: Number(row.overdue_count ?? 0),
        velocity_7d: Number(row.velocity_7d ?? 0),
        active_phase: activePhase,
        active_phase_label: phaseMeta.label,
        phase_gates: completeGates,
        updated_at: row.updated_at ?? null,
      };
    });

    projects.sort((a, b) => {
      const ragDiff = RAG_RANK[a.rag_status] - RAG_RANK[b.rag_status];
      if (ragDiff !== 0) return ragDiff;
      if (b.blocked_count !== a.blocked_count) return b.blocked_count - a.blocked_count;
      return a.project_name.localeCompare(b.project_name);
    });

    const activeProjectsTotal = projects.length;
    const ragCounts = { green: 0, amber: 0, red: 0 };
    let totalTasksAll = 0;
    let totalCompletedAll = 0;
    let totalVelocity7d = 0;
    let totalBlockedTasks = 0;
    let totalOverdueMilestones = 0;

    for (const p of projects) {
      ragCounts[p.rag_status] += 1;
      totalTasksAll += p.total_tasks;
      totalCompletedAll += p.completed_tasks;
      totalVelocity7d += p.velocity_7d;
      totalBlockedTasks += p.blocked_count;
      totalOverdueMilestones += p.overdue_count;
    }

    const portfolioCompletionPct =
      totalTasksAll > 0
        ? Math.round((totalCompletedAll / totalTasksAll) * 100)
        : activeProjectsTotal > 0
          ? Math.round(
              projects.reduce((acc, p) => acc + p.completion_pct, 0) / activeProjectsTotal
            )
          : 0;

    const portfolioCompletionDelta =
      totalTasksAll > 0 ? Math.round((totalVelocity7d / totalTasksAll) * 100) : 0;

    const blockedDelta = rawBlockers.filter(
      (b) => b.status === 'blocked' && b.updated_at >= sevenDaysAgoIso
    ).length;

    const overdueDelta = rawBlockers.filter(
      (b) =>
        b.status !== 'done' &&
        b.due_date !== null &&
        b.due_date < todayIsoDate &&
        b.due_date >= sevenDaysAgoDate
    ).length;

    const pctOfTotal = (count: number) =>
      activeProjectsTotal > 0 ? Math.round((count / activeProjectsTotal) * 100) : 0;

    const ragDistribution: RagDistributionItem[] = [
      {
        status: 'green',
        label: 'On Track',
        count: ragCounts.green,
        percentage: pctOfTotal(ragCounts.green),
        color: '#16A34A',
      },
      {
        status: 'amber',
        label: 'At Risk',
        count: ragCounts.amber,
        percentage: pctOfTotal(ragCounts.amber),
        color: '#D97706',
      },
      {
        status: 'red',
        label: 'Critical',
        count: ragCounts.red,
        percentage: pctOfTotal(ragCounts.red),
        color: '#DC2626',
      },
    ];

    const phaseComparison: PhaseComparisonItem[] = projects.map((p) => {
      const gatePct = (key: PhaseKey) =>
        p.phase_gates.find((g) => g.phase_key === key)?.completion_pct ?? 0;
      return {
        project_id: p.project_id,
        project_name: p.project_name,
        project_code: p.project_code,
        completion_pct: p.completion_pct,
        rag_status: p.rag_status,
        concept: gatePct('concept'),
        design: gatePct('design'),
        gfc: gatePct('gfc'),
        execution: gatePct('execution'),
        handover: gatePct('handover'),
      };
    });

    const blockerBreakdown: BlockerBreakdownItem[] = projects
      .map((p) => ({
        key: p.project_id,
        label: p.project_name,
        project_id: p.project_id,
        project_code: p.project_code,
        blocked_count: p.blocked_count,
        overdue_count: p.overdue_count,
        total_issues: p.blocked_count + p.overdue_count,
      }))
      .sort((a, b) => b.total_issues - a.total_issues || a.label.localeCompare(b.label))
      .slice(0, 12);

    const blockers: ExecutiveBlockerItem[] = rawBlockers
      .map((row) => {
        const proj = projectLookup.get(row.project_id);
        const phaseMeta = getPhaseDefinition(row.phase_key);
        const isOverdue = Boolean(
          row.due_date && row.due_date < todayIsoDate && row.status !== 'done'
        );

        return {
          id: row.id,
          project_id: row.project_id,
          project_code: proj?.code || 'PRJ',
          project_name: proj?.name || 'Studio Project',
          phase_key: row.phase_key,
          phase_label: phaseMeta.label,
          title: row.title,
          status: row.status,
          priority: row.priority,
          assignee_name: row.assignee_name,
          blocker_reason: row.blocker_reason,
          due_date: row.due_date,
          is_overdue: isOverdue,
          depends_on_task_id: row.depends_on_task_id,
          depends_on_task_title: row.depends_on_task_id
            ? dependencyTitleMap.get(row.depends_on_task_id) ?? null
            : null,
          updated_at: row.updated_at,
        };
      })
      .sort((a, b) => {
        const pDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
        if (pDiff !== 0) return pDiff;
        if (a.is_overdue !== b.is_overdue) return a.is_overdue ? -1 : 1;
        return b.updated_at.localeCompare(a.updated_at);
      });

    const response: ExecutivePortfolioResponse = {
      generated_at: now.toISOString(),
      kpis: {
        portfolio_completion_pct: portfolioCompletionPct,
        portfolio_completion_delta: portfolioCompletionDelta,
        active_projects_total: activeProjectsTotal,
        rag_counts: ragCounts,
        total_blocked_tasks: totalBlockedTasks,
        blocked_delta: blockedDelta,
        overdue_milestones: totalOverdueMilestones,
        overdue_delta: overdueDelta,
      },
      rag_distribution: ragDistribution,
      phase_comparison: phaseComparison,
      blocker_breakdown: blockerBreakdown,
      projects,
      blockers,
    };

    return NextResponse.json(response);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to fetch executive portfolio';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
