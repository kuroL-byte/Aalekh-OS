import { NextRequest, NextResponse } from 'next/server';
import { getRun, start } from 'workflow/api';
import { getAuthenticatedActor } from '@/lib/serverSessionAuth';
import { handleExecutiveDigestWorkflow } from '@/workflows/executiveBriefing';
import {
  BlockerEscalationInput,
  handleBlockerEscalationWorkflow,
} from '@/workflows/blockerEscalation';
import {
  LeaveGovernanceWorkflowInput,
  handleLeaveGovernanceWorkflow,
} from '@/workflows/leaveLifecycle';

export const dynamic = 'force-dynamic';

// GET /api/workflows?runId=... - Inspect a Vercel Workflow run status
export async function GET(req: NextRequest) {
  try {
    const actor = await getAuthenticatedActor(req);
    if (!actor) {
      return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const runId = searchParams.get('runId')?.trim();

    if (!runId) {
      return NextResponse.json({
        success: true,
        availableWorkflows: [
          'executiveBriefing',
          'blockerEscalation',
          'leaveGovernance',
        ],
      });
    }

    const run = getRun(runId);
    const exists = await run.exists;
    if (!exists) {
      return NextResponse.json({ success: false, error: 'Workflow run not found' }, { status: 404 });
    }

    const [status, workflowName, createdAt] = await Promise.all([
      run.status,
      run.workflowName,
      run.createdAt,
    ]);

    let result: unknown = null;
    if (status === 'completed') {
      result = await run.returnValue.catch(() => null);
    }

    return NextResponse.json({
      success: true,
      runId: run.runId,
      workflowName,
      status,
      createdAt,
      result,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to inspect workflow run';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

// POST /api/workflows - Start a durable studio workflow asynchronously
export async function POST(req: NextRequest) {
  try {
    const actor = await getAuthenticatedActor(req);
    if (!actor) {
      return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
    }

    const body = await req.json();
    const workflow = String(body?.workflow || '').trim();

    if (workflow === 'executiveBriefing') {
      const dept = (actor.profile.department || '').toLowerCase().trim();
      if (!actor.isExecutive && dept !== 'hr' && dept !== 'it') {
        return NextResponse.json(
          { success: false, error: 'Insufficient role permissions to trigger executiveBriefing' },
          { status: 403 }
        );
      }
      const triggeredBy = actor.profile.full_name || String(body?.triggeredBy || 'Executive Cockpit');
      const run = await start(handleExecutiveDigestWorkflow, [triggeredBy]);
      return NextResponse.json({
        success: true,
        workflow,
        runId: run.runId,
        message: 'Executive briefing workflow started.',
      });
    }

    if (workflow === 'blockerEscalation') {
      const record = body?.payload as BlockerEscalationInput | undefined;
      if (!record?.title) {
        return NextResponse.json(
          { success: false, error: 'payload.title is required for blockerEscalation.' },
          { status: 400 }
        );
      }
      const run = await start(handleBlockerEscalationWorkflow, [record]);
      return NextResponse.json({
        success: true,
        workflow,
        runId: run.runId,
        message: 'Blocker escalation workflow started.',
      });
    }

    if (workflow === 'leaveGovernance') {
      const payload = body?.payload as LeaveGovernanceWorkflowInput | undefined;
      if (!payload?.leaveId || !payload?.designatedApproverId) {
        return NextResponse.json(
          {
            success: false,
            error: 'payload.leaveId and payload.designatedApproverId are required.',
          },
          { status: 400 }
        );
      }
      const run = await start(handleLeaveGovernanceWorkflow, [payload]);
      return NextResponse.json({
        success: true,
        workflow,
        runId: run.runId,
        message: 'Leave governance workflow started.',
      });
    }

    return NextResponse.json(
      {
        success: false,
        error: 'Unknown workflow name. Supported: executiveBriefing, blockerEscalation, leaveGovernance.',
      },
      { status: 400 }
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to start workflow';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
