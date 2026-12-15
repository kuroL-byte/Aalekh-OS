import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { readCloudJson } from '@/lib/cloudStorage';
import type { ProjectExtendedDetails } from '@/app/api/project-details/route';
import {
  formatMeetingTimeRange,
  getMeetingModeMeta,
  ProjectMeetingItem,
  ProjectMilestoneItem,
} from '@/lib/projectMilestones';
import { isApprovedLeaveStatus } from '@/lib/leaveWorkflow';
import { getAuthenticatedActor } from '@/lib/serverSessionAuth';
import { signCalendarFeedToken, verifyCalendarFeedToken } from '@/lib/calendarFeedToken';
import { listAllCeoTokens, resolveJayeshAndHrProfiles } from '@/lib/ceoTokensServer';

export const dynamic = 'force-dynamic';

function getSupabaseAdmin() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      'placeholder-service-key',
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

function escapeIcsText(raw?: string | null): string {
  return String(raw || '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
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

function parseTimeToHHMM(timeStr?: string | null): { hours: number; minutes: number } | null {
  if (!timeStr) return null;
  const cleaned = timeStr.trim().toUpperCase();
  const m12 = cleaned.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$/);
  if (m12) {
    let h = parseInt(m12[1], 10);
    const min = parseInt(m12[2], 10);
    if (m12[3] === 'PM' && h < 12) h += 12;
    if (m12[3] === 'AM' && h === 12) h = 0;
    return { hours: h, minutes: min };
  }
  const m24 = cleaned.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (m24) {
    const h = parseInt(m24[1], 10);
    const min = parseInt(m24[2], 10);
    if (h >= 0 && h <= 23 && min >= 0 && min <= 59) return { hours: h, minutes: min };
  }
  return null;
}

function toIcsDateCompact(ymd: string): string {
  return ymd.replace(/-/g, '');
}

function toIcsLocalDateTime(ymd: string, hours: number, minutes: number): string {
  const hh = String(hours).padStart(2, '0');
  const mm = String(minutes).padStart(2, '0');
  return `${toIcsDateCompact(ymd)}T${hh}${mm}00`;
}

function foldIcsLine(line: string): string {
  if (line.length <= 74) return line;
  const parts: string[] = [];
  let idx = 0;
  while (idx < line.length) {
    const chunkLen = idx === 0 ? 74 : 73;
    parts.push((idx === 0 ? '' : ' ') + line.slice(idx, idx + chunkLen));
    idx += chunkLen;
  }
  return parts.join('\r\n');
}

interface IcsVEventInput {
  uid: string;
  date: string; // YYYY-MM-DD
  endDateInclusive?: string;
  startTime?: string | null;
  endTime?: string | null;
  reminderMinutes?: number | null;
  summary: string;
  description?: string;
  location?: string;
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const download = searchParams.get('download') === 'true';
    const userIdFilter = searchParams.get('userId')?.trim() || null;
    const token = searchParams.get('token')?.trim() || null;
    const action = searchParams.get('action')?.trim() || null;

    if (action === 'signed_url') {
      const actor = await getAuthenticatedActor(req);
      if (!actor) {
        return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
      }
      const targetScope = userIdFilter && (userIdFilter === actor.user.id || actor.isExecutive)
        ? userIdFilter
        : actor.user.id;
      const feedToken = signCalendarFeedToken(targetScope);
      return NextResponse.json({
        success: true,
        subscriptionPath: `/api/calendar/ics?userId=${encodeURIComponent(targetScope)}&token=${encodeURIComponent(feedToken)}`,
      });
    }

    const tokenScope = userIdFilter || 'studio';
    const hasValidToken = verifyCalendarFeedToken(tokenScope, token);
    if (!hasValidToken) {
      const actor = await getAuthenticatedActor(req);
      if (!actor) {
        return NextResponse.json(
          { success: false, error: 'Authentication or signed calendar feed token required' },
          { status: 401 }
        );
      }
      if (userIdFilter && userIdFilter !== actor.user.id && !actor.isExecutive) {
        return NextResponse.json(
          { success: false, error: 'Forbidden: cannot access another user’s calendar feed' },
          { status: 403 }
        );
      }
    }

    const supabase = getSupabaseAdmin();

    const [projectsRes, metaRes, tasksRes, leavesRes, profilesRes, cloudDetails, ceoTokenStore, jayeshInfo] =
      await Promise.all([
        supabase.from('projects').select('*').then((r) => r, () => ({ data: null, error: true })),
        supabase
          .from('project_details_meta')
          .select('*')
          .then((r) => r, () => ({ data: null, error: true })),
        (userIdFilter
          ? supabase.from('daily_tasks').select('*').eq('user_id', userIdFilter)
          : supabase.from('daily_tasks').select('*')
        ).then((r) => r, () => ({ data: null, error: true })),
        (userIdFilter
          ? supabase.from('leave_requests').select('*').eq('user_id', userIdFilter)
          : supabase.from('leave_requests').select('*')
        ).then((r) => r, () => ({ data: null, error: true })),
        supabase
          .from('user_profiles')
          .select('id, full_name')
          .then((r) => r, () => ({ data: null, error: true })),
        readCloudJson<Record<string, ProjectExtendedDetails>>('project_details.json', {}).catch(
          () => ({})
        ),
        listAllCeoTokens(supabase).catch(() => ({ tokens: [], lastTokenNumber: 0 })),
        resolveJayeshAndHrProfiles(supabase).catch(() => ({ jayeshIds: [], jayeshEmails: [], hrIds: [] })),
      ]);

    const nameByUserId = new Map<string, string>();
    ((profilesRes.data as any[]) || []).forEach((p) => {
      if (p?.id && p?.full_name) nameByUserId.set(String(p.id), String(p.full_name));
    });

    const projectNameById = new Map<string, string>();
    const events: IcsVEventInput[] = [];
    const seenUids = new Set<string>();

    const pushEvent = (ev: IcsVEventInput) => {
      if (!ev.date || !/^\d{4}-\d{2}-\d{2}$/.test(ev.date.slice(0, 10))) return;
      const cleanDate = ev.date.slice(0, 10);
      if (seenUids.has(ev.uid)) return;
      seenUids.add(ev.uid);
      events.push({ ...ev, date: cleanDate });
    };

    // 1. Project Deadlines & Start/Due Dates from public.projects
    ((projectsRes.data as any[]) || []).forEach((p) => {
      const pName = String(p.project_name || p.name || p.company_name || `Project ${String(p.id).slice(0, 6)}`);
      if (p?.id) projectNameById.set(String(p.id), pName);

      const priority = p.priority || 'Normal';
      const status = p.status || 'Active';
      const dueRaw = p.due_date || p.deadline;
      if (dueRaw) {
        const ymd = String(dueRaw).slice(0, 10);
        pushEvent({
          uid: `project-deadline-${p.id}@archemist.studio`,
          date: ymd,
          summary: `[Deadline] ${pName}`,
          description: `Priority: ${priority} | Status: ${status}${p.company_name ? ` | Client: ${p.company_name}` : ''}`,
        });
      }

      if (p.start_date) {
        const startYmd = String(p.start_date).slice(0, 10);
        pushEvent({
          uid: `project-start-${p.id}@archemist.studio`,
          date: startYmd,
          summary: `[Kickoff] ${pName}`,
          description: `Priority: ${priority} | Status: ${status}`,
        });
      }
    });

    // 2. Project Milestones & Scheduled Meetings from public.project_details_meta + project_details.json
    const ingestProjectMetaRecord = (pid: string, meta: any) => {
      const cf = meta?.custom_fields && typeof meta.custom_fields === 'object' ? meta.custom_fields : {};
      const pName =
        meta?.project_name ||
        cf?.project_name ||
        projectNameById.get(pid) ||
        `Project ${pid.slice(0, 6)}`;

      const milestones: ProjectMilestoneItem[] = Array.isArray(meta?.milestones)
        ? meta.milestones
        : Array.isArray(cf?.milestones)
        ? cf.milestones
        : [];

      milestones.forEach((m) => {
        if (!m?.review_date) return;
        pushEvent({
          uid: `milestone-${pid}-${m.id}@archemist.studio`,
          date: String(m.review_date).slice(0, 10),
          summary: `[Milestone] ${m.title} — ${pName}`,
          description: `Status: ${m.is_completed ? 'Completed' : 'Pending Review'}${
            Array.isArray(m.tagged_users) && m.tagged_users.length > 0
              ? ` | Tagged: ${m.tagged_users.map((u) => u.full_name).join(', ')}`
              : ''
          }`,
        });
      });

      const meetings: ProjectMeetingItem[] = Array.isArray(meta?.scheduled_meetings)
        ? meta.scheduled_meetings
        : Array.isArray(cf?.scheduled_meetings)
        ? cf.scheduled_meetings
        : [];

      meetings.forEach((mtg) => {
        if (!mtg?.meeting_date) return;
        const startVal = mtg.meeting_time || mtg.start_at || null;
        const endVal = mtg.end_time || mtg.end_at || null;
        const timeRange = startVal || endVal ? formatMeetingTimeRange(startVal, endVal) : '';
        const modeMeta = getMeetingModeMeta(mtg.meeting_mode);
        const locationLabel = mtg.meeting_location
          ? `${modeMeta.label} (${mtg.meeting_location})`
          : modeMeta.label;
        pushEvent({
          uid: `meeting-${pid}-${mtg.id}@archemist.studio`,
          date: String(mtg.meeting_date).slice(0, 10),
          startTime: startVal,
          endTime: endVal,
          reminderMinutes: typeof mtg.reminder_minutes === 'number' ? mtg.reminder_minutes : 30,
          summary: `[Meeting · ${modeMeta.shortLabel}] ${mtg.title} — ${pName}`,
          location: locationLabel,
          description: `${mtg.notes ? `${mtg.notes} | ` : ''}${
            timeRange ? `Time: ${timeRange} IST | ` : ''
          }Mode: ${locationLabel}`,
        });
      });
    };

    ((metaRes.data as any[]) || []).forEach((row) => {
      const pid = String(row.project_id || row.id || '');
      if (pid) ingestProjectMetaRecord(pid, row);
    });

    Object.entries((cloudDetails as Record<string, ProjectExtendedDetails>) || {}).forEach(
      ([pid, det]) => {
        ingestProjectMetaRecord(pid, det);
      }
    );

    // 3. Personal & Studio Daily Tasks from public.daily_tasks
    ((tasksRes.data as any[]) || []).forEach((t) => {
      const d = t.task_date || t.date_assigned;
      const title = t.title || t.task_text;
      if (!d || !title) return;
      const ownerName = t.user_id ? nameByUserId.get(String(t.user_id)) : undefined;
      pushEvent({
        uid: `task-${t.id}@archemist.studio`,
        date: String(d).slice(0, 10),
        startTime: t.start_time || null,
        endTime: t.end_time || null,
        reminderMinutes: typeof t.reminder_minutes === 'number' ? t.reminder_minutes : 15,
        summary: `[Task] ${title}`,
        description: `Priority: ${t.priority || 'Normal'} | Status: ${
          t.is_completed ? 'Completed' : 'Pending'
        }${ownerName ? ` | Assignee: ${ownerName}` : ''}`,
      });
    });

    // 4. Approved Studio Leaves from public.leave_requests
    ((leavesRes.data as any[]) || []).forEach((lr) => {
      if (!isApprovedLeaveStatus(lr.status)) return;
      if (!lr.start_date) return;
      const empName =
        lr.user_name || (lr.user_id ? nameByUserId.get(String(lr.user_id)) : null) || 'Studio Staff';
      pushEvent({
        uid: `leave-${lr.id}@archemist.studio`,
        date: String(lr.start_date).slice(0, 10),
        endDateInclusive: lr.end_date ? String(lr.end_date).slice(0, 10) : String(lr.start_date).slice(0, 10),
        summary: `[On Leave] ${empName}`,
        description: `${lr.leave_type || 'Leave'} | ${lr.days_count || 1} day(s)`,
      });
    });

    // 5. Scheduled CEO Meeting Tokens (for requester & Jayesh Sir)
    const jayeshIdSet = new Set(jayeshInfo.jayeshIds);
    (ceoTokenStore.tokens || []).forEach((tok) => {
      if ((tok.status !== 'SCHEDULED' && tok.status !== 'IN_PROGRESS') || !tok.scheduled_date) {
        return;
      }
      if (
        userIdFilter &&
        tok.requester_id !== userIdFilter &&
        !jayeshIdSet.has(userIdFilter)
      ) {
        return;
      }
      pushEvent({
        uid: `ceo-token-${tok.id}@archemist.studio`,
        date: String(tok.scheduled_date).slice(0, 10),
        startTime: tok.scheduled_start_time || null,
        endTime: tok.scheduled_end_time || null,
        reminderMinutes: 15,
        summary: `[CEO Token · ${tok.token_code}] ${tok.title}`,
        location: tok.scheduled_location_or_link || 'Jayesh Sir Cabin',
        description: `With Jayesh Sir (CEO) | Requester: ${tok.requester_name}${tok.ceo_notes ? ` | Note: ${tok.ceo_notes}` : ''}`,
      });
    });

    const dtStamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
    const lines: string[] = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Internal Tool//Calendar Feed//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'X-WR-CALNAME:Internal Tool Calendar',
      'X-WR-TIMEZONE:Asia/Kolkata',
      'BEGIN:VTIMEZONE',
      'TZID:Asia/Kolkata',
      'X-LIC-LOCATION:Asia/Kolkata',
      'BEGIN:STANDARD',
      'TZOFFSETFROM:+0530',
      'TZOFFSETTO:+0530',
      'TZNAME:IST',
      'DTSTART:19700101T000000',
      'END:STANDARD',
      'END:VTIMEZONE',
    ];

    events.forEach((ev) => {
      lines.push('BEGIN:VEVENT');
      lines.push(foldIcsLine(`UID:${ev.uid}`));
      lines.push(`DTSTAMP:${dtStamp}`);

      const parsedTime = parseTimeToHHMM(ev.startTime);
      const parsedEndTime = parseTimeToHHMM(ev.endTime);
      if (parsedTime) {
        const endHours = parsedEndTime ? parsedEndTime.hours : (parsedTime.hours + 1) % 24;
        const endMins = parsedEndTime ? parsedEndTime.minutes : parsedTime.minutes;
        lines.push(`DTSTART;TZID=Asia/Kolkata:${toIcsLocalDateTime(ev.date, parsedTime.hours, parsedTime.minutes)}`);
        lines.push(`DTEND;TZID=Asia/Kolkata:${toIcsLocalDateTime(ev.date, endHours, endMins)}`);
      } else {
        const endExclusive = shiftYmd(ev.endDateInclusive || ev.date, 1);
        lines.push(`DTSTART;VALUE=DATE:${toIcsDateCompact(ev.date)}`);
        lines.push(`DTEND;VALUE=DATE:${toIcsDateCompact(endExclusive)}`);
      }

      lines.push(foldIcsLine(`SUMMARY:${escapeIcsText(ev.summary)}`));
      if (ev.location) {
        lines.push(foldIcsLine(`LOCATION:${escapeIcsText(ev.location)}`));
      }
      if (ev.description) {
        lines.push(foldIcsLine(`DESCRIPTION:${escapeIcsText(ev.description)}`));
      }
      if (typeof ev.reminderMinutes === 'number' && ev.reminderMinutes >= 0) {
        lines.push('BEGIN:VALARM');
        lines.push('ACTION:DISPLAY');
        lines.push(foldIcsLine(`DESCRIPTION:${escapeIcsText(ev.summary)}`));
        lines.push(`TRIGGER:-PT${Math.max(0, Math.round(ev.reminderMinutes))}M`);
        lines.push('END:VALARM');
      }
      lines.push('END:VEVENT');
    });

    lines.push('END:VCALENDAR');

    const icsBody = lines.join('\r\n') + '\r\n';
    const headers: Record<string, string> = {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      'Content-Disposition': download
        ? 'attachment; filename="archemist-studio-calendar.ics"'
        : 'inline; filename="archemist-studio-calendar.ics"',
    };

    return new NextResponse(icsBody, { status: 200, headers });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to generate ICS calendar feed';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
