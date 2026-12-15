import { getSupabaseAdmin } from '@/lib/supabaseAdmin';

export interface ExecutiveDigestSummary {
  activeProjects: number;
  criticalProjects: number;
  pendingLeaves: number;
  unreadCeoAlerts: number;
  publishedNotificationId: string | null;
}

/**
 * Durable Executive Daily Operations Briefing Workflow:
 * 1. Gathers cross-module KPIs across Projects, Leave Governance, and CEO Alerts.
 * 2. Publishes a concise Executive Briefing card to the CEO notification feed.
 */
export async function handleExecutiveDigestWorkflow(
  triggeredBy = 'Executive Cockpit'
): Promise<ExecutiveDigestSummary> {
  'use workflow';

  const metrics = await gatherStudioMetricsStep();
  const published = await publishExecutiveDigestStep(metrics, triggeredBy);

  return {
    ...metrics,
    publishedNotificationId: published.notificationId,
  };
}

async function gatherStudioMetricsStep() {
  'use step';

  const supabaseAdmin = getSupabaseAdmin();

  const [projectsRes, leavesRes, alertsRes] = await Promise.all([
    supabaseAdmin.from('projects').select('id, status, priority, last_update_priority'),
    supabaseAdmin
      .from('leave_requests')
      .select('id', { count: 'exact', head: true })
      .in('status', ['pending', 'PENDING_DESIGNATED', 'PENDING_HR', 'hr_verified']),
    supabaseAdmin
      .from('ceo_notifications')
      .select('id', { count: 'exact', head: true })
      .eq('is_read', false),
  ]);

  const projects = (projectsRes.data as Array<{ priority?: string | null; last_update_priority?: string | null; id?: string | null }>) || [];
  const criticalProjects = projects.filter(
    (p) => String(p.last_update_priority || p.priority || '').toLowerCase() === 'critical'
  ).length;

  return {
    activeProjects: projects.length,
    criticalProjects,
    pendingLeaves: leavesRes.count || 0,
    unreadCeoAlerts: alertsRes.count || 0,
    anchorProjectId: projects[0]?.id ? String(projects[0].id) : null,
  };
}

async function publishExecutiveDigestStep(
  metrics: {
    activeProjects: number;
    criticalProjects: number;
    pendingLeaves: number;
    unreadCeoAlerts: number;
    anchorProjectId: string | null;
  },
  triggeredBy: string
) {
  'use step';

  if (!metrics.anchorProjectId) {
    return { notificationId: null };
  }

  const supabaseAdmin = getSupabaseAdmin();
  const { data } = await supabaseAdmin
    .from('ceo_notifications')
    .insert({
      project_id: metrics.anchorProjectId,
      source_module: 'WORKFLOW_BRIEFING',
      title: `Studio Executive Briefing (${metrics.activeProjects} Projects)`,
      message: `Critical: ${metrics.criticalProjects} | Unread Alerts: ${metrics.unreadCeoAlerts} | Pending Leaves: ${metrics.pendingLeaves} (Triggered by ${triggeredBy})`,
      priority: metrics.criticalProjects > 0 ? 'Urgent' : 'Normal',
      is_read: false,
      created_at: new Date().toISOString(),
    })
    .select('id')
    .maybeSingle();

  return { notificationId: data?.id ? String(data.id) : null };
}
