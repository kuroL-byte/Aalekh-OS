import { createClient } from '@/lib/supabaseClient';

export type AuthEventType = 'LOGIN' | 'LOGOUT';

export interface LogAuthEventParams {
  userId: string;
  email: string;
  fullName?: string | null;
  eventType: AuthEventType;
}

/**
 * Inserts an audit log record into public.user_login_history.
 * 
 * Attempts direct client-side insertion using the active Supabase session.
 * Automatically falls back to the secure /api/auth/log-event endpoint if 
 * the client token has already expired or been revoked (common during sign-out).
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
    const supabase = createClient();
    const { error } = await supabase.from('user_login_history').insert(payload);

    if (error) {
      console.warn('[authLogger] Direct Supabase insert failed, attempting API fallback:', error.message);
      const res = await fetch('/api/auth/log-event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      return res.ok;
    }

    return true;
  } catch (err) {
    console.warn('[authLogger] Exception in client insert, attempting API fallback:', err);
    try {
      const res = await fetch('/api/auth/log-event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      return res.ok;
    } catch (fallbackErr) {
      console.error('[authLogger] Failed to log auth event completely:', fallbackErr);
      return false;
    }
  }
}

