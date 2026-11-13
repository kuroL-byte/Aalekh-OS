import { createClient } from '@/lib/supabaseClient';

export type AuthEventType = 'LOGIN' | 'LOGOUT';

export interface LogAuthEventParams {
  userId: string;
  email: string;
  fullName?: string | null;
  eventType: AuthEventType;
}

/**
 * Logs authentication events (LOGIN / LOGOUT) and synchronizes daily attendance:
 * - On LOGIN: Records instant check-in in public.attendance_records for today.
 * - On LOGOUT: Records clock-out in public.attendance_records, and if between 2:00 PM
 *   and 6:30 PM, automatically converts today's attendance to Half Day (H).
 * - Always records an audit entry in public.user_login_history via secure admin endpoint.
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
    // Primary path: Server-side API endpoint with admin service role
    // This executes instant attendance check-in on LOGIN and half-day conversion on LOGOUT
    const res = await fetch('/api/auth/log-event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (res.ok) {
      return true;
    }

    console.warn('[authLogger] /api/auth/log-event returned non-ok status:', res.status);
  } catch (apiErr) {
    console.warn('[authLogger] Exception calling /api/auth/log-event, attempting direct client fallback:', apiErr);
  }

  // Fallback path: Direct client insertion into user_login_history if network/server is unreachable
  try {
    const supabase = createClient();
    const { error } = await supabase.from('user_login_history').insert(payload);
    if (error) {
      console.error('[authLogger] Direct client insert fallback failed:', error.message);
      return false;
    }
    return true;
  } catch (fallbackErr) {
    console.error('[authLogger] Direct client fallback failed completely:', fallbackErr);
    return false;
  }
}
