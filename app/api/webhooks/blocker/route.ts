import { NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { start } from 'workflow/api';
import { handleBlockerEscalationWorkflow } from '@/workflows/blockerEscalation';
import { getAuthenticatedActor } from '@/lib/serverSessionAuth';

function hasValidWebhookSecret(request: Request): boolean {
  const configured = (process.env.WEBHOOK_SECRET || '').trim();
  if (!configured) return false;
  const headerSecret =
    request.headers.get('x-webhook-secret') ||
    (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!headerSecret) return false;
  const a = Buffer.from(configured, 'utf8');
  const b = Buffer.from(headerSecret.trim(), 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  try {
    const secretOk = hasValidWebhookSecret(request);
    if (!secretOk) {
      const actor = await getAuthenticatedActor(request);
      if (!actor) {
        return NextResponse.json({ error: 'Unauthorized webhook caller' }, { status: 401 });
      }
    }

    const payload = await request.json();
    const { record } = payload; // Contains the newly inserted row from blocker_alerts

    if (!record) {
      return NextResponse.json({ error: 'No record payload provided' }, { status: 400 });
    }

    const blockerTitle = String(
      record.title || record.category || record.description || 'Critical Site Blocker'
    ).slice(0, 120);

    const alertMessage =
      `🚨 *L1 CRITICAL BLOCKER ALERT* 🚨\n\n` +
      `*Title:* ${blockerTitle}\n` +
      `*Priority:* ${record.priority || record.severity || 'CRITICAL'}\n` +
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
          title: blockerTitle,
          description: record.description || null,
          priority: record.priority || record.severity || 'CRITICAL',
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
