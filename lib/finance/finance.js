import { supabase } from '@/lib/supabaseClient';

// Currency Formatter
export function formatCurrency(val) {
  const num = Number(val) || 0;
  return (
    '₹ ' +
    num.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  );
}

// Bank Badge Generator strictly for the approved banks
export function getBankBadge(bankName) {
  const badges = {
    PnB: { letter: 'P', classes: 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300' },
    Axis: { letter: 'A', classes: 'bg-pink-100 text-pink-700 dark:bg-pink-950 dark:text-pink-300' },
    Kotak: { letter: 'K', classes: 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300' },
    Bajaj: { letter: 'B', classes: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300' },
    ICICI: { letter: 'I', classes: 'bg-orange-100 text-orange-700 dark:bg-orange-950 dark:text-orange-300' },
  };
  return (
    badges[bankName] || {
      letter: bankName?.charAt(0) || 'B',
      classes: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    }
  );
}

// Compute CBB for a given record
export function calculateRecordCbb(item) {
  const amt = Number(item.amount) || 0;
  const cr = Number(item.credit) || 0;
  const dr = Number(item.debit) || 0;
  return amt + cr - dr;
}

/**
 * Mark matching project row in `public.projects` & `public.ceo_pipeline_projects`
 * so updated commissions bubble up on the CEO Executive Dashboard.
 */
export async function markProjectCeoUpdate({ projectId = '', projectName = '' }) {
  if (!projectId && !projectName) return;
  const nowIso = new Date().toISOString();

  try {
    if (projectId && !String(projectId).startsWith('prj-xl-') && !String(projectId).startsWith('prj-')) {
      await supabase
        .from('projects')
        .update({
          last_updated_at: nowIso,
          has_unread_ceo_update: true,
        })
        .eq('id', projectId);

      await supabase
        .from('ceo_pipeline_projects')
        .update({
          last_updated_at: nowIso,
          has_unread_ceo_update: true,
        })
        .eq('id', projectId);
    } else if (projectName) {
      await supabase
        .from('projects')
        .update({
          last_updated_at: nowIso,
          has_unread_ceo_update: true,
        })
        .ilike('project_name', `%${projectName.trim()}%`);

      await supabase
        .from('ceo_pipeline_projects')
        .update({
          last_updated_at: nowIso,
          has_unread_ceo_update: true,
        })
        .ilike('project_name', `%${projectName.trim()}%`);
    }
  } catch (err) {
    console.warn('[Finance -> Project Bubble-Up] Non-fatal update notice:', err);
  }
}

/**
 * Dispatch a live financial update notification to `public.ceo_notifications` (`source_module = 'FINANCE'`)
 * AND update `public.projects` (`last_updated_at`, `has_unread_ceo_update = true`)
 * so the CEO Cockpit reflects financial updates in real time.
 */
export async function notifyCeoFinanceEvent({
  title,
  message,
  eventType = 'FINANCE_UPDATE',
  severity = 'info',
  actorName = 'Finance Ops',
  actorEmail = '',
  projectId = '',
  projectName = '',
  metadata = {},
}) {
  const payload = {
    source_module: 'FINANCE',
    event_type: eventType,
    title: title || 'Finance Update',
    message: message || 'Financial workspace updated.',
    severity,
    actor_name: actorName || 'Finance Ops',
    actor_email: actorEmail || '',
    project_name: projectName || null,
    metadata: {
      ...metadata,
      project_id: projectId || metadata?.project_id || null,
      updated_at_ist: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }),
    },
    is_read: false,
  };

  try {
    await supabase.from('ceo_notifications').insert([payload]);
  } catch (err) {
    console.warn('[Finance -> CEO Notification] DB insert fallback notice:', err);
  }

  // Also bubble up project on CEO Dashboard if associated with a project
  if (projectId || projectName) {
    await markProjectCeoUpdate({ projectId, projectName });
  }

  // Persist latest notifications locally for instant UI hydration
  if (typeof window !== 'undefined') {
    try {
      const storageKey = 'archemist_ceo_finance_notifications_v1';
      const existing = JSON.parse(localStorage.getItem(storageKey) || '[]');
      const localRecord = {
        id: `fin-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        ...payload,
        created_at: new Date().toISOString(),
      };
      const next = [localRecord, ...(Array.isArray(existing) ? existing : [])].slice(0, 30);
      localStorage.setItem(storageKey, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent('archemist_ceo_notification_added', { detail: localRecord }));
    } catch {
      // ignore localStorage errors
    }
  }
}
