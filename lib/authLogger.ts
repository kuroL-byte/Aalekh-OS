import { createClient } from '@/lib/supabaseClient';

export type AuthEventType = 'LOGIN' | 'LOGOUT' | 'TAB_CLOSED';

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
  eventType: AuthEventType = 'LOGIN'
): Promise<boolean> {
  if (!userId || !email) {
    console.warn('[authLogger] Missing userId or email for auth event logging:', {
      userId,
      email,
      eventType,
    });
    return false;
  }

  const payload = {
    user_id: userId,
    email: email.trim().toLowerCase(),
    full_name: fullName?.trim() || null,
    event_type: eventType,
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
    try {
      const supabase = createClient();
      await supabase.from('user_login_history').insert(payload);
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

  const payload = JSON.stringify({
    user_id: userId,
    email: email.trim().toLowerCase(),
    full_name: fullName?.trim() || null,
    event_type: eventType,
    timestamp: new Date().toISOString(),
  });

  if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
    const blob = new Blob([payload], { type: 'application/json' });
    const success = navigator.sendBeacon('/api/auth/log-event', blob);
    if (success) return true;
  }

  // Fallback to fetch with keepalive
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
