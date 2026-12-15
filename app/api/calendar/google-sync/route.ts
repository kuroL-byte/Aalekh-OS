import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { readCloudJson, writeCloudJson } from '@/lib/cloudStorage';
import { getAuthenticatedActor } from '@/lib/serverSessionAuth';
import { signCalendarFeedToken } from '@/lib/calendarFeedToken';

export const dynamic = 'force-dynamic';

interface SyncEventPayload {
  key: string;
  title: string;
  description?: string;
  date: string; // YYYY-MM-DD
  startTime?: string;
  endTime?: string;
  attendees?: string[];
}

interface SyncRequestBody {
  googleAccessToken?: string;
  userId?: string;
  events: SyncEventPayload[];
}

function getSupabaseAdmin() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      'placeholder-service-key',
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

function shiftYmd(dateStr: string, deltaDays: number): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return dateStr;
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + deltaDays));
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseTimeTo24H(timeStr?: string): { hours: number; minutes: number } | null {
  if (!timeStr) return null;
  const cleaned = timeStr.trim().toUpperCase();
  const m12 = cleaned.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$/);
  if (m12) {
    let h = parseInt(m12[1], 10);
    const m = parseInt(m12[2], 10);
    if (m12[3] === 'PM' && h < 12) h += 12;
    if (m12[3] === 'AM' && h === 12) h = 0;
    return { hours: h, minutes: m };
  }
  const m24 = cleaned.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (m24) {
    const h = parseInt(m24[1], 10);
    const m = parseInt(m24[2], 10);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) return { hours: h, minutes: m };
  }
  return null;
}

function formatGoogleDateTime(date: string, hours: number, minutes: number): string {
  const hh = String(hours).padStart(2, '0');
  const mm = String(minutes).padStart(2, '0');
  return `${date}T${hh}:${mm}:00`;
}

function normalizeAttendeeEmails(attendees?: string[]): string[] {
  if (!Array.isArray(attendees)) return [];
  return Array.from(
    new Set(
      attendees
        .filter((e): e is string => typeof e === 'string' && e.includes('@'))
        .map((e) => e.trim().toLowerCase())
    )
  );
}

function buildGoogleCalendarEventBody(ev: SyncEventPayload) {
  const startParsed = parseTimeTo24H(ev.startTime);
  const endParsed = parseTimeTo24H(ev.endTime);
  const validEmails = normalizeAttendeeEmails(ev.attendees);

  const inviteAndReminderFields = {
    attendees: validEmails.map((email: string) => ({ email })),
    reminders: {
      useDefault: false,
      overrides: [
        { method: 'email', minutes: 60 },
        { method: 'popup', minutes: 15 },
      ],
    },
  };

  if (startParsed) {
    const endH = endParsed ? endParsed.hours : Math.min(23, startParsed.hours + 1);
    const endM = endParsed ? endParsed.minutes : startParsed.minutes;
    return {
      summary: ev.title,
      description: ev.description || 'Synced from Internal Tool',
      start: {
        dateTime: formatGoogleDateTime(ev.date, startParsed.hours, startParsed.minutes),
        timeZone: 'Asia/Kolkata',
      },
      end: {
        dateTime: formatGoogleDateTime(ev.date, endH, endM),
        timeZone: 'Asia/Kolkata',
      },
      ...inviteAndReminderFields,
    };
  }

  return {
    summary: ev.title,
    description: ev.description || 'Synced from Internal Tool',
    start: { date: ev.date },
    end: { date: shiftYmd(ev.date, 1) },
    ...inviteAndReminderFields,
  };
}

export async function POST(req: NextRequest) {
  try {
    const actor = await getAuthenticatedActor(req);
    if (!actor) {
      return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
    }

    const body = (await req.json()) as SyncRequestBody;
    const googleAccessToken = body?.googleAccessToken?.trim() || undefined;
    const requestedUserId = body?.userId?.trim();
    const effectiveUserId =
      requestedUserId && (requestedUserId === actor.user.id || actor.isExecutive)
        ? requestedUserId
        : actor.user.id;
    const events = Array.isArray(body?.events) ? body.events : [];

    const supabase = getSupabaseAdmin();
    const nowIso = new Date().toISOString();

    const totalInvites = events.reduce(
      (sum, ev) => sum + normalizeAttendeeEmails(ev?.attendees).length,
      0
    );

    // Backup store in case calendar_sync_mappings table does not exist on a given environment
    type CloudMappingStore = Record<string, { google_event_id?: string; last_synced_at: string }>;
    const cloudMappings: CloudMappingStore = await readCloudJson<CloudMappingStore>(
      'calendar_sync_mappings.json',
      {}
    ).catch((): CloudMappingStore => ({}));

    // Instant Demo / ICS Mode (no Google OAuth token provided)
    if (!googleAccessToken) {
      const mappingRows = events.slice(0, 100).map((ev) => ({
        user_id: effectiveUserId,
        internal_item_key: ev.key,
        last_synced_at: nowIso,
      }));

      if (mappingRows.length > 0) {
        try {
          await supabase
            .from('calendar_sync_mappings')
            .upsert(mappingRows, { onConflict: 'user_id,internal_item_key' });
        } catch {
          // ignore if optional table missing
        }

        mappingRows.forEach((row) => {
          const composite = `${effectiveUserId}::${row.internal_item_key}`;
          cloudMappings[composite] = {
            ...(cloudMappings[composite] || {}),
            last_synced_at: nowIso,
          };
        });
      }

      cloudMappings[`${effectiveUserId}::__last_sync__`] = { last_synced_at: nowIso };
      await writeCloudJson('calendar_sync_mappings.json', cloudMappings).catch(() => {});

      const feedToken = signCalendarFeedToken(effectiveUserId);
      const signedQuery = `?userId=${encodeURIComponent(effectiveUserId)}&token=${encodeURIComponent(feedToken)}`;
      return NextResponse.json({
        success: true,
        syncedCount: events.length,
        invitedAttendeesCount: totalInvites,
        mode: 'ICS_FEED_SYNC',
        icsUrl: `/api/calendar/ics${signedQuery}&download=true`,
        subscriptionUrl: `/api/calendar/ics${signedQuery}`,
        syncedAt: nowIso,
      });
    }

    // Direct Google Calendar API Push Mode (with ?sendUpdates=all for official RSVP emails)
    const existingMap = new Map<string, string>();
    try {
      const { data: existingRows } = await supabase
        .from('calendar_sync_mappings')
        .select('internal_item_key, google_event_id')
        .eq('user_id', effectiveUserId);

      ((existingRows as any[]) || []).forEach((row) => {
        if (row?.internal_item_key && row?.google_event_id) {
          existingMap.set(String(row.internal_item_key), String(row.google_event_id));
        }
      });
    } catch {
      // Fallback to cloud JSON cache
    }

    Object.entries(cloudMappings).forEach(([compKey, val]) => {
      if (compKey.startsWith(`${effectiveUserId}::`) && val?.google_event_id) {
        const itemKey = compKey.slice(`${effectiveUserId}::`.length);
        if (!existingMap.has(itemKey)) {
          existingMap.set(itemKey, val.google_event_id);
        }
      }
    });

    let syncedCount = 0;
    let failedCount = 0;
    let sentInvitesCount = 0;
    const upserts: {
      user_id: string;
      internal_item_key: string;
      google_event_id: string;
      last_synced_at: string;
    }[] = [];

    for (const ev of events) {
      if (!ev?.key || !ev?.title || !ev?.date) continue;
      const gcalPayload = buildGoogleCalendarEventBody(ev);
      const existingGoogleId = existingMap.get(ev.key);

      try {
        let gcalRes: Response | null = null;
        if (existingGoogleId) {
          gcalRes = await fetch(
            `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(
              existingGoogleId
            )}?sendUpdates=all`,
            {
              method: 'PATCH',
              headers: {
                Authorization: `Bearer ${googleAccessToken}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify(gcalPayload),
            }
          );

          // If deleted externally in Google Calendar, re-create via POST
          if (gcalRes.status === 404 || gcalRes.status === 410) {
            gcalRes = null;
          }
        }

        if (!gcalRes) {
          gcalRes = await fetch(
            'https://www.googleapis.com/calendar/v3/calendars/primary/events?sendUpdates=all',
            {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${googleAccessToken}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify(gcalPayload),
            }
          );
        }

        if (!gcalRes.ok) {
          failedCount += 1;
          continue;
        }

        const gcalData = (await gcalRes.json()) as { id?: string };
        const resolvedGoogleId = gcalData?.id || existingGoogleId || ev.key;
        syncedCount += 1;
        sentInvitesCount += gcalPayload.attendees.length;

        upserts.push({
          user_id: effectiveUserId,
          internal_item_key: ev.key,
          google_event_id: resolvedGoogleId,
          last_synced_at: nowIso,
        });

        cloudMappings[`${effectiveUserId}::${ev.key}`] = {
          google_event_id: resolvedGoogleId,
          last_synced_at: nowIso,
        };
      } catch {
        failedCount += 1;
      }
    }

    if (upserts.length > 0) {
      try {
        await supabase
          .from('calendar_sync_mappings')
          .upsert(upserts, { onConflict: 'user_id,internal_item_key' });
      } catch {
        // ignore if table absent
      }
    }

    cloudMappings[`${effectiveUserId}::__last_sync__`] = { last_synced_at: nowIso };
    await writeCloudJson('calendar_sync_mappings.json', cloudMappings).catch(() => {});

    return NextResponse.json({
      success: true,
      syncedCount,
      failedCount,
      invitedAttendeesCount: sentInvitesCount,
      mode: 'GOOGLE_API_DIRECT',
      syncedAt: nowIso,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to sync events to Google Calendar';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
