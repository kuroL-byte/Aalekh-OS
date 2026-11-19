import { NextResponse } from 'next/server';
import { start } from 'workflow/api';
import { handleBlockerEscalationWorkflow } from '@/workflows/blockerEscalation';

export async function POST(request: Request) {
  try {
    const payload = await request.json();
    const { record } = payload; // Contains the newly inserted row from blocker_alerts

    if (!record) {
      return NextResponse.json({ error: 'No record payload provided' }, { status: 400 });
    }

    const alertMessage =
      `🚨 *L1 CRITICAL BLOCKER ALERT* 🚨\n\n` +
      `*Title:* ${record.title}\n` +
      `*Priority:* ${record.priority || 'CRITICAL'}\n` +
      `*Details:* ${record.description || 'See CEO Cockpit'}\n` +
      `*Photo Proof:* ${record.photo_proof_url || 'N/A'}\n\n` +
      `Please inspect immediately in the CEO Cockpit.`;

    let runId: string | null = null;
    try {
      const run = await start(handleBlockerEscalationWorkflow, [
        {
          id: record.id ? String(record.id) : undefined,
          project_id: record.project_id || null,
          reported_by: record.reported_by || null,
          title: String(record.title || 'Critical Site Blocker'),
          description: record.description || null,
          priority: record.priority || 'CRITICAL',
          photo_proof_url: record.photo_proof_url || null,
        },
      ]);
      runId = run.runId;
    } catch (wfErr) {
      console.warn('[L1 Blocker Workflow Fallback]:', wfErr);
    }

    return NextResponse.json({
      success: true,
      dispatched: true,
      runId,
      message: alertMessage,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Webhook dispatch failed';
    console.error('Webhook error:', msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
