export type CeoPriority = 'Low' | 'Normal' | 'High' | 'Urgent' | 'Critical';

export const CEO_PRIORITIES: CeoPriority[] = ['Low', 'Normal', 'High', 'Urgent', 'Critical'];

export const PRIORITY_WEIGHT: Record<CeoPriority, number> = {
  Critical: 5,
  Urgent: 4,
  High: 3,
  Normal: 2,
  Low: 1,
};

export interface ClickUpSortableProject {
  id: string;
  has_unread_ceo_update?: boolean | null;
  last_update_priority?: string | null;
  last_updated_at?: string | null;
  updated_at?: string | null;
  created_at?: string | null;
}

export interface CeoNotificationRecord {
  id: string;
  project_id: string | null;
  sender_id: string | null;
  source_module: string;
  title: string;
  message: string;
  priority: string;
  media_urls?: string[] | null;
  is_read: boolean;
  created_at: string;
  project?: {
    id?: string;
    project_code?: string | null;
    project_name?: string | null;
    name?: string | null;
    company_name?: string | null;
  } | null;
  sender?: {
    id?: string;
    full_name?: string | null;
    department?: string | null;
    email?: string | null;
  } | null;
}

/**
 * Normalizes arbitrary string priority labels (`CRITICAL`, `important`, etc.)
 * into one of the five canonical ClickUp tiers.
 */
export function normalizeCeoPriority(val?: string | null): CeoPriority {
  const raw = (val || '').toLowerCase().trim();
  if (raw === 'critical' || raw === 'blocker' || raw === 'l1') return 'Critical';
  if (raw === 'urgent' || raw === 'immediate') return 'Urgent';
  if (raw === 'high' || raw === 'important' || raw === 'moderate') return 'High';
  if (raw === 'low' || raw === 'minor' || raw === 'cosmetic') return 'Low';
  return 'Normal';
}

export function getPriorityWeight(priority?: string | null): number {
  return PRIORITY_WEIGHT[normalizeCeoPriority(priority)];
}

/**
 * Two-tier ClickUp-style dynamic comparator:
 *   1. Unread executive updates (`has_unread_ceo_update === true`) always float above read projects.
 *   2. Priority Weight DESC (Critical: 5 > Urgent: 4 > High: 3 > Normal: 2 > Low: 1).
 *   3. Recency tie-breaker (`last_updated_at DESC`, falling back to `updated_at` / `created_at`).
 */
export function sortProjectsClickUpStyle<T extends ClickUpSortableProject>(projects: T[]): T[] {
  return [...projects].sort((a, b) => {
    const aUnread = a.has_unread_ceo_update ? 1 : 0;
    const bUnread = b.has_unread_ceo_update ? 1 : 0;
    if (aUnread !== bUnread) return bUnread - aUnread;

    const aWeight = getPriorityWeight(a.last_update_priority);
    const bWeight = getPriorityWeight(b.last_update_priority);
    if (aWeight !== bWeight) return bWeight - aWeight;

    const aTime = new Date(a.last_updated_at || a.updated_at || a.created_at || 0).getTime();
    const bTime = new Date(b.last_updated_at || b.updated_at || b.created_at || 0).getTime();
    return bTime - aTime;
  });
}

export interface PriorityVisualStyle {
  priority: CeoPriority;
  cardClass: string;
  badgeClass: string;
  badgeLabel: string;
  dotClass: string;
  pulse: boolean;
}

/**
 * Computes distinct border, ring, background glow, and badge classes
 * for project cards and notification alerts based on priority and unread status.
 */
export function getPriorityVisuals(
  priority?: string | null,
  hasUnread = true
): PriorityVisualStyle {
  const norm = normalizeCeoPriority(priority);

  if (!hasUnread) {
    return {
      priority: norm,
      cardClass: 'border-[#A78D78]/25 bg-white hover:border-[#053229]/40',
      badgeClass:
        norm === 'Critical' || norm === 'Urgent'
          ? 'bg-rose-50 text-rose-700 border-rose-200'
          : norm === 'High'
          ? 'bg-amber-50 text-amber-800 border-amber-200'
          : 'bg-[#FAF8F5] text-[#355E58] border-[#A78D78]/30',
      badgeLabel: norm.toUpperCase(),
      dotClass: 'bg-zinc-300',
      pulse: false,
    };
  }

  if (norm === 'Critical') {
    return {
      priority: norm,
      cardClass:
        'border-rose-500/70 ring-1 ring-rose-500/40 bg-rose-50/45 dark:bg-rose-950/30 shadow-[0_0_20px_rgba(239,68,68,0.28)] animate-pulse-slow',
      badgeClass: 'bg-rose-600 text-white border-rose-700 shadow-xs',
      badgeLabel: 'CRITICAL UPDATE',
      dotClass: 'bg-rose-500 animate-ping',
      pulse: true,
    };
  }

  if (norm === 'Urgent') {
    return {
      priority: norm,
      cardClass:
        'border-amber-400/70 ring-1 ring-amber-400/35 bg-gradient-to-br from-rose-50/35 to-amber-50/40 dark:from-rose-950/20 dark:to-amber-950/25 shadow-[0_0_18px_rgba(245,158,11,0.24)]',
      badgeClass: 'bg-gradient-to-r from-rose-500 to-amber-500 text-white border-amber-500/70 shadow-xs',
      badgeLabel: 'URGENT UPDATE',
      dotClass: 'bg-amber-500 animate-ping',
      pulse: true,
    };
  }

  if (norm === 'High') {
    return {
      priority: norm,
      cardClass: 'border-amber-400/50 ring-1 ring-amber-400/20 bg-amber-50/25 dark:bg-amber-950/20 shadow-sm',
      badgeClass: 'bg-amber-500 text-white border-amber-600',
      badgeLabel: 'HIGH PRIORITY',
      dotClass: 'bg-amber-500',
      pulse: false,
    };
  }

  return {
    priority: norm,
    cardClass: 'border-emerald-500/40 ring-1 ring-emerald-500/20 bg-emerald-50/20 dark:bg-emerald-950/20 shadow-xs',
    badgeClass: 'bg-[#053229] text-[#E1D4C2] border-[#10b981]/35',
    badgeLabel: 'New Activity',
    dotClass: 'bg-emerald-500',
    pulse: false,
  };
}

export function formatRelativeTime(isoDate?: string | null): string {
  if (!isoDate) return '—';
  const ts = new Date(isoDate).getTime();
  if (Number.isNaN(ts)) return '—';

  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 45) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins} min${mins === 1 ? '' : 's'} ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} hr${hrs === 1 ? '' : 's'} ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`;

  return new Date(ts).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
  });
}

export interface DispatchCeoUpdatePayload {
  projectId: string;
  senderId?: string | null;
  sourceModule: string;
  title: string;
  message: string;
  priority?: CeoPriority | string | null;
  mediaUrls?: string[];
}

/**
 * Client-side helper invoking /api/ceo-notifications so every studio workflow
 * atomically logs into public.ceo_notifications and bubbles the parent project.
 */
export async function dispatchCeoUpdate(payload: DispatchCeoUpdatePayload): Promise<{
  success: boolean;
  error?: string;
}> {
  try {
    const res = await fetch('/api/ceo-notifications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...payload,
        priority: normalizeCeoPriority(payload.priority),
        mediaUrls: Array.isArray(payload.mediaUrls) ? payload.mediaUrls : [],
      }),
    });
    const json = await res.json();
    return {
      success: Boolean(res.ok && json?.success),
      error: json?.error,
    };
  } catch (err) {
    console.warn('[CEO Notification Dispatch] Non-blocking notice:', err);
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}

