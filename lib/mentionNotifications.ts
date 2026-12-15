import { SupabaseClient } from '@supabase/supabase-js';
import { isExecutiveRole } from '@/lib/projectAccess';
import { resolveValidProjectsFkId } from '@/lib/projectFk';

export interface MentionableProfile {
  id: string;
  full_name: string;
  email: string;
  department?: string | null;
  role_title?: string | null;
  designation?: string | null;
}

export interface DispatchMentionParams {
  supabaseAdmin: SupabaseClient;
  text: string;
  taskTitle: string;
  dueDate?: string;
  priority?: string;
  senderId?: string | null;
  senderName: string;
  senderEmail?: string;
  linkUrl?: string;
  projectId?: string | null;
  explicitRecipientIds?: string[];
  skipCeoAlert?: boolean;
}

export interface DispatchMentionResult {
  notifiedCount: number;
  notifiedNames: string[];
  emailSentCount: number;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Extracts mentioned employee profiles from free-form text using `@Full Name`,
 * `@First Name`, and `@email` tokens, excluding the sender and deduplicating matches.
 */
export function extractMentionedEmployees(
  text: string,
  profiles: Array<{ id: string; full_name: string; email: string }>,
  senderEmail?: string,
  senderId?: string | null
): Array<{ id: string; full_name: string; email: string }> {
  const rawText = String(text || '');
  if (!rawText.trim() || !Array.isArray(profiles) || profiles.length === 0) {
    return [];
  }

  const lowerSenderEmail = (senderEmail || '').trim().toLowerCase();
  const matchedById = new Map<string, { id: string; full_name: string; email: string }>();

  // Sort longest full_name first so multi-word mentions match cleanly before first-name checks
  const sortedProfiles = [...profiles].sort(
    (a, b) => (b.full_name || '').trim().length - (a.full_name || '').trim().length
  );

  for (const profile of sortedProfiles) {
    if (!profile?.id) continue;
    const email = (profile.email || '').trim();
    const emailLower = email.toLowerCase();
    const fullName = (profile.full_name || '').trim();

    if (senderId && profile.id === senderId) continue;
    if (lowerSenderEmail && emailLower && emailLower === lowerSenderEmail) continue;

    // 1. Exact @email match
    if (emailLower) {
      const emailPattern = new RegExp(`(^|[\\s,(])@${escapeRegExp(emailLower)}(?=[\\s.,;!?)\\]]|$)`, 'i');
      if (emailPattern.test(rawText)) {
        matchedById.set(profile.id, profile);
        continue;
      }
    }

    // 2. @Full Name match (case-insensitive)
    if (fullName) {
      const fullNamePattern = new RegExp(
        `(^|[\\s,(])@${escapeRegExp(fullName)}(?=[\\s.,;!?)\\]]|$)`,
        'i'
      );
      if (fullNamePattern.test(rawText)) {
        matchedById.set(profile.id, profile);
        continue;
      }

      // 3. @First Name match (e.g., "@Rohit" matches "Rohit Kadam")
      const firstToken = fullName.split(/\s+/)[0];
      if (firstToken && firstToken.length >= 2) {
        const firstTokenPattern = new RegExp(
          `(^|[\\s,(])@${escapeRegExp(firstToken)}(?=[\\s.,;!?)\\]]|$)`,
          'i'
        );
        if (firstTokenPattern.test(rawText)) {
          matchedById.set(profile.id, profile);
        }
      }
    }
  }

  return Array.from(matchedById.values());
}

function buildMentionEmailHtml({
  recipientName,
  senderName,
  taskTitle,
  text,
  dueDate,
  priority,
  fullLinkUrl,
}: {
  recipientName: string;
  senderName: string;
  taskTitle: string;
  text: string;
  dueDate?: string;
  priority?: string;
  fullLinkUrl: string;
}): string {
  const safeRecipient = escapeHtml(recipientName || 'Team Member');
  const safeSender = escapeHtml(senderName || 'Studio Colleague');
  const safeTitle = escapeHtml(taskTitle || 'Task / Mention');
  const safeBody = escapeHtml(text || taskTitle);
  const safeDue = dueDate ? escapeHtml(dueDate) : 'Today';
  const safePriority = escapeHtml(priority || 'Normal');

  return `<!DOCTYPE html>
<html>
  <body style="margin:0;padding:24px;background-color:#040711;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#f1f5f9;">
    <div style="max-width:560px;margin:0 auto;background:#0f172a;border:1px solid rgba(56,189,248,0.28);border-radius:16px;overflow:hidden;box-shadow:0 20px 45px rgba(0,0,0,0.6);">
      <div style="padding:20px 24px;background:linear-gradient(135deg,#053229 0%,#0f172a 55%,#172554 100%);border-bottom:1px solid rgba(255,255,255,0.12);">
        <div style="font-size:11px;font-weight:700;letter-spacing:1.4px;text-transform:uppercase;color:#38bdf8;">
          Internal Tool
        </div>
        <h1 style="margin:6px 0 0;font-size:18px;font-weight:800;color:#ffffff;">
          You were mentioned in a task by ${safeSender}
        </h1>
      </div>

      <div style="padding:24px;">
        <p style="margin:0 0 14px;font-size:14px;color:#cbd5e1;">
          Hi <strong style="color:#ffffff;">${safeRecipient}</strong>,
        </p>
        <p style="margin:0 0 16px;font-size:13px;line-height:1.55;color:#cbd5e1;">
          <strong style="color:#ffffff;">${safeSender}</strong> mentioned you in Internal Tool:
        </p>

        <div style="padding:16px;background:rgba(4,8,20,0.7);border:1px solid rgba(148,163,184,0.2);border-radius:12px;margin-bottom:18px;">
          <div style="font-size:15px;font-weight:700;color:#ffffff;margin-bottom:8px;">
            ${safeTitle}
          </div>
          ${
            safeBody && safeBody !== safeTitle
              ? `<div style="font-size:13px;line-height:1.5;color:#94a3b8;margin-bottom:12px;">${safeBody}</div>`
              : ''
          }
          <div style="font-size:12px;color:#cbd5e1;">
            <span style="display:inline-block;padding:3px 9px;border-radius:999px;background:rgba(56,189,248,0.16);border:1px solid rgba(56,189,248,0.35);color:#38bdf8;font-weight:700;margin-right:8px;">
              Due: ${safeDue}
            </span>
            <span style="display:inline-block;padding:3px 9px;border-radius:999px;background:rgba(16,185,129,0.16);border:1px solid rgba(16,185,129,0.35);color:#10b981;font-weight:700;">
              Priority: ${safePriority}
            </span>
          </div>
        </div>

        <a href="${escapeHtml(fullLinkUrl)}" style="display:inline-block;padding:11px 20px;background:linear-gradient(90deg,#2563eb 0%,#0ea5e9 55%,#10b981 100%);color:#ffffff;text-decoration:none;font-size:13px;font-weight:700;border-radius:10px;">
          Open Internal Tool &rarr;
        </a>
      </div>

      <div style="padding:14px 24px;background:rgba(4,7,17,0.75);border-top:1px solid rgba(148,163,184,0.12);font-size:11px;color:#64748b;">
        Sent automatically by Internal Tool Mention &amp; Alert Engine.
      </div>
    </div>
  </body>
</html>`;
}

async function sendMentionEmail({
  toEmail,
  recipientName,
  senderName,
  taskTitle,
  text,
  dueDate,
  priority,
  linkUrl,
}: {
  toEmail: string;
  recipientName: string;
  senderName: string;
  taskTitle: string;
  text: string;
  dueDate?: string;
  priority?: string;
  linkUrl?: string;
}): Promise<boolean> {
  if (!toEmail || !toEmail.includes('@')) return false;

  const baseUrl =
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    'http://localhost:3000';
  const normalizedPath = linkUrl && linkUrl.startsWith('/') ? linkUrl : '/dashboard';
  const fullLinkUrl = linkUrl && linkUrl.startsWith('http') ? linkUrl : `${baseUrl}${normalizedPath}`;

  const subject = `You were mentioned in a task by ${senderName}: ${taskTitle.slice(0, 72)}`;
  const html = buildMentionEmailHtml({
    recipientName,
    senderName,
    taskTitle,
    text,
    dueDate,
    priority,
    fullLinkUrl,
  });

  // 1. Primary: Resend API
  if (process.env.RESEND_API_KEY) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from:
            process.env.RESEND_FROM_EMAIL ||
            process.env.NOTIFICATION_FROM_EMAIL ||
            'Internal Tool <onboarding@resend.dev>',
          to: [toEmail],
          subject,
          html,
        }),
      });
      if (res.ok) return true;
      console.warn('[Mention Email Resend] Non-OK response:', res.status);
    } catch (err) {
      console.warn('[Mention Email Resend] Error:', err);
    }
  }

  // 2. Fallback: Nodemailer SMTP
  if (process.env.SMTP_USER && process.env.SMTP_PASS) {
    try {
      const nodemailer = (await import('nodemailer')).default;
      const port = Number(process.env.SMTP_PORT || 587);
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST || 'smtp.gmail.com',
        port,
        secure: port === 465,
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS,
        },
      });

      await transporter.sendMail({
        from: process.env.SMTP_FROM || process.env.SMTP_USER,
        to: toEmail,
        subject,
        html,
      });
      return true;
    } catch (err) {
      console.warn('[Mention Email SMTP] Error:', err);
    }
  }

  return false;
}

/**
 * Resolves mentioned and explicit recipients from `user_profiles`, creates in-app rows in
 * `employee_notifications` (plus `ceo_notifications` for executive recipients), and sends HTML emails.
 */
export async function dispatchMentionNotifications({
  supabaseAdmin,
  text,
  taskTitle,
  dueDate,
  priority = 'Normal',
  senderId,
  senderName,
  senderEmail,
  linkUrl = '/dashboard',
  projectId = null,
  explicitRecipientIds = [],
  skipCeoAlert = false,
}: DispatchMentionParams): Promise<DispatchMentionResult> {
  const { data: allProfiles } = await supabaseAdmin
    .from('user_profiles')
    .select('id, full_name, email, department, role_title, designation');

  const profiles = (allProfiles || []) as MentionableProfile[];
  if (profiles.length === 0) {
    return { notifiedCount: 0, notifiedNames: [], emailSentCount: 0 };
  }

  const fromText = extractMentionedEmployees(
    `${text || ''} ${taskTitle || ''}`,
    profiles,
    senderEmail,
    senderId
  );

  const recipientMap = new Map<string, MentionableProfile>();
  fromText.forEach((m) => {
    const full = profiles.find((p) => p.id === m.id) || m;
    recipientMap.set(full.id, full);
  });

  if (Array.isArray(explicitRecipientIds) && explicitRecipientIds.length > 0) {
    const lowerSenderEmail = (senderEmail || '').trim().toLowerCase();
    explicitRecipientIds.forEach((rid) => {
      const found = profiles.find((p) => p.id === rid);
      if (!found) return;
      if (senderId && found.id === senderId) return;
      if (lowerSenderEmail && found.email?.toLowerCase() === lowerSenderEmail) return;
      recipientMap.set(found.id, found);
    });
  }

  const recipients = Array.from(recipientMap.values());
  if (recipients.length === 0) {
    return { notifiedCount: 0, notifiedNames: [], emailSentCount: 0 };
  }

  let notifiedCount = 0;
  let emailSentCount = 0;
  const notifiedNames: string[] = [];

  for (const recipient of recipients) {
    const notifTitle = `You were mentioned by ${senderName}`;
    const notifMessage = `${senderName} mentioned you in "${taskTitle}"${dueDate ? ` (Due: ${dueDate})` : ''}.`;

    // Deduplicate identical alerts within a 15-second window to prevent repeated updates
    try {
      const recentCutoff = new Date(Date.now() - 15_000).toISOString();
      const { data: recentDup } = await supabaseAdmin
        .from('employee_notifications')
        .select('id')
        .eq('recipient_user_id', recipient.id)
        .eq('title', notifTitle)
        .eq('message', notifMessage)
        .gte('created_at', recentCutoff)
        .limit(1);
      if (Array.isArray(recentDup) && recentDup.length > 0) {
        continue;
      }
    } catch {
      // non-blocking dedupe check
    }

    let insertedRowId: string | null = null;

    // 1. Insert into public.employee_notifications
    const basePayload = {
      recipient_user_id: recipient.id,
      recipient_email: recipient.email,
      sender_name: senderName,
      type: 'TASK_MENTION',
      title: notifTitle,
      message: notifMessage,
      link_url: linkUrl || '/dashboard',
      is_read: false,
      email_sent: false,
    };

    let { data: insertedRow, error: empNotifErr } = await supabaseAdmin
      .from('employee_notifications')
      .insert({
        ...basePayload,
        priority: priority || 'Normal',
        due_date: dueDate || null,
      })
      .select('id')
      .maybeSingle();

    if (empNotifErr) {
      const retry = await supabaseAdmin
        .from('employee_notifications')
        .insert(basePayload)
        .select('id')
        .maybeSingle();
      insertedRow = retry.data;
      empNotifErr = retry.error;
    }

    if (!empNotifErr) {
      insertedRowId = insertedRow?.id ? String(insertedRow.id) : null;
      notifiedCount += 1;
      notifiedNames.push(recipient.full_name);
    } else {
      console.warn('[dispatchMentionNotifications] employee_notifications insert error:', empNotifErr.message);
    }

    // 2. Insert into public.ceo_notifications if recipient is an executive (unless caller dispatches its own CEO alert)
    if (!skipCeoAlert && isExecutiveRole(recipient.department, recipient.role_title, recipient.designation)) {
      try {
        const validProjectId = await resolveValidProjectsFkId(supabaseAdmin, projectId);
        await supabaseAdmin.from('ceo_notifications').insert({
          project_id: validProjectId,
          sender_id: senderId || null,
          source_module: 'TASK_MENTION',
          title: `Mention Alert · ${taskTitle}`,
          message: notifMessage,
          priority: priority === 'Urgent' || priority === 'High' ? priority : 'Normal',
          is_read: false,
        });
      } catch {
        // non-blocking if ceo_notifications insert differs
      }
    }

    // 3. Send HTML Email (Resend primary, Nodemailer SMTP fallback)
    const sent = await sendMentionEmail({
      toEmail: recipient.email,
      recipientName: recipient.full_name,
      senderName,
      taskTitle,
      text: text || taskTitle,
      dueDate,
      priority,
      linkUrl,
    });

    if (sent) {
      emailSentCount += 1;
      if (insertedRowId) {
        try {
          await supabaseAdmin
            .from('employee_notifications')
            .update({ email_sent: true })
            .eq('id', insertedRowId);
        } catch {
          // ignore email_sent update errors
        }
      }
    }
  }

  return {
    notifiedCount,
    notifiedNames,
    emailSentCount,
  };
}

export interface DirectEmployeeNotificationInput {
  supabaseAdmin: SupabaseClient;
  recipientIds: string[];
  type: string;
  title: string;
  message: string;
  senderName: string;
  senderId?: string | null;
  linkUrl?: string;
  priority?: string;
  projectId?: string | null;
  alsoNotifyCeoDrawer?: boolean;
}

/**
 * Sends direct in-app bell & realtime notifications via `public.employee_notifications`
 * (and optionally `public.ceo_notifications`) without requiring `@` mention parsing.
 */
export async function dispatchDirectEmployeeNotifications({
  supabaseAdmin,
  recipientIds,
  type,
  title,
  message,
  senderName,
  senderId = null,
  linkUrl = '/dashboard',
  priority = 'Normal',
  projectId = null,
  alsoNotifyCeoDrawer = false,
}: DirectEmployeeNotificationInput): Promise<number> {
  const uniqueIds = Array.from(
    new Set(recipientIds.map((id) => String(id || '').trim()).filter((id) => id && id !== senderId))
  );
  if (uniqueIds.length === 0) return 0;

  const { data: profiles } = await supabaseAdmin
    .from('user_profiles')
    .select('id, email, department, role_title, designation')
    .in('id', uniqueIds);

  let sentCount = 0;
  let ceoDrawerLogged = false;

  for (const prof of profiles || []) {
    const basePayload = {
      recipient_user_id: prof.id,
      recipient_email: prof.email || null,
      sender_name: senderName || 'Internal Tool',
      type,
      title,
      message,
      link_url: linkUrl || '/dashboard',
      is_read: false,
      email_sent: false,
    };

    let { error } = await supabaseAdmin.from('employee_notifications').insert({
      ...basePayload,
      priority: priority || 'Normal',
    });

    if (error) {
      const retry = await supabaseAdmin.from('employee_notifications').insert(basePayload);
      error = retry.error;
    }

    if (!error) sentCount += 1;

    if (
      alsoNotifyCeoDrawer &&
      !ceoDrawerLogged &&
      isExecutiveRole(prof.department, prof.role_title, prof.designation)
    ) {
      ceoDrawerLogged = true;
      try {
        const validProjectId = await resolveValidProjectsFkId(supabaseAdmin, projectId);
        await supabaseAdmin.from('ceo_notifications').insert({
          project_id: validProjectId,
          sender_id: senderId || null,
          source_module: type,
          title,
          message,
          priority: priority === 'Critical' || priority === 'Urgent' || priority === 'High' ? priority : 'Normal',
          is_read: false,
        });
      } catch {
        // non-blocking if ceo_notifications schema differs
      }
    }
  }

  return sentCount;
}
