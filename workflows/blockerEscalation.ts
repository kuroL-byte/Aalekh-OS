import { FatalError, sleep } from 'workflow';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';

export interface BlockerEscalationInput {
  id?: string;
  project_id?: string | null;
  reported_by?: string | null;
  title: string;
  description?: string | null;
  priority?: string | null;
  photo_proof_url?: string | null;
}

/**
 * Durable L1 Blocker Escalation & SLA Workflow:
 * 1. Persists a prioritized Critical CEO notification & marks project unread.
 * 2. Dispatches optional external webhook (WhatsApp / Slack) with automatic step retries.
 * 3. Sleeps for 15 minutes without holding compute, then checks if still unread and logs an SLA reminder.
 */
export async function handleBlockerEscalationWorkflow(record: BlockerEscalationInput) {
  'use workflow';

  if (!record || !record.title) {
    throw new FatalError('Blocker payload requires a title.');
  }

  const persisted = await persistCeoBlockerNotificationStep(record);
  const webhookResult = await dispatchExternalBlockerWebhookStep(record);

  await sleep('15m');

  const escalationResult = persisted.notificationId
    ? await escalateIfUnreadBlockerStep(persisted.notificationId, record)
    : { escalated: false, reason: 'No persisted CEO notification row id' };

  return {
    notificationId: persisted.notificationId,
    webhookDispatched: webhookResult.dispatched,
    escalated: escalationResult.escalated,
  };
}

async function persistCeoBlockerNotificationStep(record: BlockerEscalationInput) {
  'use step';

  const supabaseAdmin = getSupabaseAdmin();
  const projectId = record.project_id || null;
  const nowIso = new Date().toISOString();

  if (!projectId) {
    return { notificationId: null };
  }

  const message =
    `${record.description || 'Immediate site inspection requested.'}` +
    (record.photo_proof_url ? `\nPhoto Proof: ${record.photo_proof_url}` : '');

  const { data: notifRow, error: notifErr } = await supabaseAdmin
    .from('ceo_notifications')
    .insert({
      project_id: projectId,
      sender_id: record.reported_by || null,
      source_module: 'SITE_BLOCKER',
      title: `L1 Blocker: ${record.title}`,
      message,
      priority: 'Critical',
      media_urls: record.photo_proof_url ? [record.photo_proof_url] : [],
      is_read: false,
      created_at: nowIso,
    })
    .select('id')
    .maybeSingle();

  if (notifErr) {
    throw new Error(`Failed to persist CEO blocker notification: ${notifErr.message}`);
  }

  const { error: projErr } = await supabaseAdmin
    .from('projects')
    .update({
      has_unread_ceo_update: true,
      last_update_priority: 'Critical',
      last_updated_at: nowIso,
    })
    .eq('id', projectId);

  if (projErr) {
    console.warn('[Blocker Workflow] Failed updating project unread marker:', projErr.message);
  }

  return { notificationId: notifRow?.id ? String(notifRow.id) : null };
}

async function dispatchExternalBlockerWebhookStep(record: BlockerEscalationInput) {
  'use step';

  const alertMessage =
    `🚨 *L1 CRITICAL BLOCKER ALERT* 🚨\n\n` +
    `*Title:* ${record.title}\n` +
    `*Priority:* ${record.priority || 'CRITICAL'}\n` +
    `*Details:* ${record.description || 'See CEO Cockpit'}\n` +
    `*Photo Proof:* ${record.photo_proof_url || 'N/A'}\n\n` +
    `Please inspect immediately in the CEO Cockpit.`;

  const webhookUrl =
    process.env.WHATSAPP_WEBHOOK_URL || process.env.SLACK_WEBHOOK_URL || '';

  if (webhookUrl) {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: alertMessage, record }),
    });

    if (!res.ok) {
      throw new Error(`External webhook responded with status ${res.status}`);
    }

    return { dispatched: true, channel: 'webhook' };
  }

  const waToken = process.env.WHATSAPP_ACCESS_TOKEN;
  const waPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const waRecipient = process.env.WHATSAPP_ALERT_RECIPIENT;
  if (waToken && waPhoneId && waRecipient) {
    const res = await fetch(`https://graph.facebook.com/v20.0/${encodeURIComponent(waPhoneId)}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${waToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: waRecipient,
        type: 'text',
        text: { body: alertMessage },
      }),
    });

    if (!res.ok) {
      throw new Error(`WhatsApp Cloud API responded with status ${res.status}`);
    }

    return { dispatched: true, channel: 'whatsapp_cloud' };
  }

  console.log('[Blocker Workflow Dispatch]:', alertMessage);
  return { dispatched: false, channel: 'console' };
}

async function escalateIfUnreadBlockerStep(
  notificationId: string,
  record: BlockerEscalationInput
) {
  'use step';

  const supabaseAdmin = getSupabaseAdmin();
  const { data: existing } = await supabaseAdmin
    .from('ceo_notifications')
    .select('id, is_read, project_id')
    .eq('id', notificationId)
    .maybeSingle();

  if (!existing || existing.is_read) {
    return { escalated: false, reason: 'Already acknowledged by CEO' };
  }

  if (existing.project_id) {
    await supabaseAdmin.from('ceo_notifications').insert({
      project_id: existing.project_id,
      source_module: 'WORKFLOW_SLA',
      title: `SLA Reminder (15m Unread): ${record.title}`,
      message: 'Critical blocker alert has remained unread for 15 minutes.',
      priority: 'Critical',
      is_read: false,
      created_at: new Date().toISOString(),
    });
  }

  return { escalated: true };
}
