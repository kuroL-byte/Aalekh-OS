import { createClient } from '@/lib/supabaseClient';

export type AuthEventType = 'LOGIN' | 'LOGOUT' | 'TAB_CLOSED' | 'SESSION_RESUME' | 'HEARTBEAT';

export const TAB_ID_STORAGE_KEY = 'archemist_tab_id';

export function getOrCreateTabId(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  let existing = sessionStorage.getItem(TAB_ID_STORAGE_KEY);
  if (!existing) {
    existing =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `tab_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    sessionStorage.setItem(TAB_ID_STORAGE_KEY, existing);
  }
  return existing;
}

export interface LogAuthEventParams {
  userId: string;
  email: string;
  fullName?: string | null;
  eventType: AuthEventType;
}

/**
 * Inserts an audit log record into public.user_login_history, public.attendance_records,
 * and public.user_session_logs via the server endpoint or client session.
 */
export async function logUserAuthEvent(
  userId: string,
  email: string,
  fullName?: string | null,
  eventType: AuthEventType = 'LOGIN',
  options?: { is_stale_cleanup?: boolean; tab_id?: string }
): Promise<boolean> {
  if (!userId || !email) {
    console.warn('[authLogger] Missing userId or email for auth event logging:', {
      userId,
      email,
      eventType,
    });
    return false;
  }

  const tabId = options?.tab_id || getOrCreateTabId();
  const payload = {
    user_id: userId,
    email: email.trim().toLowerCase(),
    full_name: fullName?.trim() || null,
    event_type: eventType,
    ...(tabId ? { tab_id: tabId } : {}),
    ...(options?.is_stale_cleanup ? { is_stale_cleanup: true } : {}),
  };

  try {
    const res = await fetch('/api/auth/log-event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return res.ok;
  } catch (err) {
    console.warn('[authLogger] Server endpoint log failed, attempting direct Supabase fallback:', err);
    if (eventType === 'HEARTBEAT' || eventType === 'SESSION_RESUME') {
      return false;
    }
    try {
      const supabase = createClient();
      await supabase.from('user_login_history').insert({
        user_id: payload.user_id,
        email: payload.email,
        full_name: payload.full_name,
        event_type: payload.event_type,
      });
      return true;
    } catch (fallbackErr) {
      console.error('[authLogger] Failed to log auth event completely:', fallbackErr);
      return false;
    }
  }
}

/**
 * Uses navigator.sendBeacon (or fetch with keepalive) to guarantee delivery
 * during window unload or tab close without blocking the browser.
 */
export function sendBeaconAuthEvent(
  userId: string,
  email: string,
  fullName?: string | null,
  eventType: AuthEventType = 'TAB_CLOSED'
): boolean {
  if (!userId || !email) return false;

  const tabId = getOrCreateTabId();
  const payload = JSON.stringify({
    user_id: userId,
    email: email.trim().toLowerCase(),
    full_name: fullName?.trim() || null,
    event_type: eventType,
    ...(tabId ? { tab_id: tabId } : {}),
    timestamp: new Date().toISOString(),
  });

  if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
    const blob = new Blob([payload], { type: 'application/json' });
    const success = navigator.sendBeacon('/api/auth/log-event', blob);
    if (success) return true;
  }

  try {
    fetch('/api/auth/log-event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
    }).catch(() => {});
    return true;
  } catch {
    return false;
  }
}
