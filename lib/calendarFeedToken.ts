import { createHmac, timingSafeEqual } from 'node:crypto';

function getCalendarFeedSecret(): string {
  return (
    process.env.CALENDAR_FEED_SECRET ||
    process.env.WEBHOOK_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    'dev-calendar-feed-secret'
  );
}

/**
 * Generates an HMAC-SHA256 feed token scoped to a userId (or 'studio' for global feed)
 * so external calendar clients (Google/Apple/Outlook) can subscribe without cookies.
 */
export function signCalendarFeedToken(scopeId: string): string {
  const cleanScope = String(scopeId || 'studio').trim() || 'studio';
  return createHmac('sha256', getCalendarFeedSecret())
    .update(`ics:${cleanScope}`)
    .digest('hex')
    .slice(0, 32);
}

/**
 * Verifies an HMAC-SHA256 calendar feed token in constant time.
 */
export function verifyCalendarFeedToken(scopeId: string, token: string | null | undefined): boolean {
  if (!token) return false;
  const expected = signCalendarFeedToken(scopeId);
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(String(token).trim(), 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}
