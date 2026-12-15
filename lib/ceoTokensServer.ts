import type { SupabaseClient } from '@supabase/supabase-js';
import crypto from 'node:crypto';
import { readCloudJson, writeCloudJsonWithStatus } from '@/lib/cloudStorage';
import { dispatchDirectEmployeeNotifications } from '@/lib/mentionNotifications';
import {
  extractMeetingAttendeeEmails,
  type ProjectMeetingItem,
} from '@/lib/projectMilestones';
import {
  canEmployeeRaiseCeoToken,
  computeEndTimeFromDuration,
  formatCeoTokenCode,
  formatTime12hLabel,
  isActiveCeoTokenStatus,
  isExcludedFromCeoTokenAuthority,
  isJayeshCeoActor,
  minutesToHHmm,
  referencesJayeshCeo,
  timeStrToMinutes,
  type CeoBusySlot,
  type CeoMeetingMode,
  type CeoMeetingTokenRecord,
  type CeoTokenPriority,
} from '@/lib/ceoTokens';

const CEO_TOKENS_STORE_FILE = 'ceo_meeting_tokens.json';

interface CeoTokenCloudStore {
  tokens: CeoMeetingTokenRecord[];
  lastTokenNumber: number;
  updatedAt: string;
}

const EMPTY_STORE: CeoTokenCloudStore = {
  tokens: [],
  lastTokenNumber: 0,
  updatedAt: '',
};

interface ProfileLookupRow {
  id: string;
  full_name?: string | null;
  email?: string | null;
  department?: string | null;
  role_title?: string | null;
  designation?: string | null;
}

function sortTokensChronological(tokens: CeoMeetingTokenRecord[]): CeoMeetingTokenRecord[] {
  return [...tokens].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
}

function mergeTokenLists(
  primary: CeoMeetingTokenRecord[],
  secondary: CeoMeetingTokenRecord[]
): CeoMeetingTokenRecord[] {
  const byId = new Map<string, CeoMeetingTokenRecord>();
  for (const row of secondary) {
    if (row?.id) byId.set(row.id, row);
  }
  for (const row of primary) {
    if (!row?.id) continue;
    const prev = byId.get(row.id);
    if (!prev) {
      byId.set(row.id, row);
    } else {
      const prevUpdated = new Date(prev.updated_at || prev.created_at).getTime();
      const currUpdated = new Date(row.updated_at || row.created_at).getTime();
      byId.set(row.id, currUpdated >= prevUpdated ? row : prev);
    }
  }
  return sortTokensChronological(Array.from(byId.values()));
}

export async function listAllCeoTokens(
  supabaseAdmin: SupabaseClient
): Promise<{ tokens: CeoMeetingTokenRecord[]; lastTokenNumber: number }> {
  const cloudStore = await readCloudJson<CeoTokenCloudStore>(CEO_TOKENS_STORE_FILE, EMPTY_STORE, {
    bypassCache: true,
  });
  const cloudTokens = Array.isArray(cloudStore?.tokens) ? cloudStore.tokens : [];
  let dbTokens: CeoMeetingTokenRecord[] = [];

  try {
    const { data, error } = await supabaseAdmin
      .from('ceo_meeting_tokens')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(500);
    if (!error && Array.isArray(data)) {
      dbTokens = data as CeoMeetingTokenRecord[];
    }
  } catch {
    // Table may not be migrated yet; cloud store fallback remains active
  }

  const merged = mergeTokenLists(dbTokens, cloudTokens);
  const maxNum = merged.reduce(
    (max, item) => Math.max(max, Number(item.token_number) || 0),
    Number(cloudStore?.lastTokenNumber) || 0
  );

  return { tokens: merged, lastTokenNumber: maxNum };
}

async function persistTokenStore(
  supabaseAdmin: SupabaseClient,
  record: CeoMeetingTokenRecord,
  allTokens: CeoMeetingTokenRecord[],
  lastTokenNumber: number,
  mode: 'insert' | 'update'
): Promise<void> {
  // 1. Best-effort sync to PostgreSQL if migration is present
  try {
    if (mode === 'insert') {
      await supabaseAdmin.from('ceo_meeting_tokens').insert(record);
    } else {
      await supabaseAdmin
        .from('ceo_meeting_tokens')
        .upsert(record, { onConflict: 'id' });
    }
  } catch {
    // Non-blocking fallback to cloud storage store
  }

  // 2. Always persist authoritative JSON backup
  await writeCloudJsonWithStatus<CeoTokenCloudStore>(CEO_TOKENS_STORE_FILE, {
    tokens: sortTokensChronological(allTokens).slice(0, 1000),
    lastTokenNumber,
    updatedAt: new Date().toISOString(),
  });
}

export async function resolveJayeshAndHrProfiles(supabaseAdmin: SupabaseClient): Promise<{
  jayeshIds: string[];
  jayeshEmails: string[];
  hrIds: string[];
}> {
  const { data: profiles } = await supabaseAdmin
    .from('user_profiles')
    .select('id, full_name, email, department, role_title, designation');

  const jayeshIds: string[] = [];
  const jayeshEmails: string[] = [];
  const hrIds: string[] = [];

  for (const raw of (profiles || []) as ProfileLookupRow[]) {
    if (!raw?.id || isExcludedFromCeoTokenAuthority(raw)) continue;
    if (isJayeshCeoActor(raw)) {
      jayeshIds.push(raw.id);
      if (raw.email) jayeshEmails.push(String(raw.email).toLowerCase().trim());
    } else if ((raw.department || '').toLowerCase().trim() === 'hr') {
      hrIds.push(raw.id);
    }
  }

  return {
    jayeshIds: Array.from(new Set(jayeshIds)),
    jayeshEmails: Array.from(new Set([...jayeshEmails, 'jayesh@archemist.com', 'ceo@archemist.com'])),
    hrIds: Array.from(new Set(hrIds)),
  };
}

function normalizeMeetingEnd(startHHmm: string, rawEnd?: string | null): string {
  const parsedEnd = timeStrToMinutes(rawEnd);
  const parsedStart = timeStrToMinutes(startHHmm);
  if (parsedEnd !== null && parsedStart !== null && parsedEnd > parsedStart) {
    return minutesToHHmm(parsedEnd);
  }
  return computeEndTimeFromDuration(startHHmm, 30);
}

/**
 * Collects every busy slot on Jayesh Sir's schedule:
 *  1) Active SCHEDULED / IN_PROGRESS CEO Meeting Tokens
 *  2) Existing Studio / Project Meetings involving Jayesh Sir (never Anagh/Rohit meetings)
 */
export async function getJayeshBusySlots(
  supabaseAdmin: SupabaseClient,
  params: {
    tokens: CeoMeetingTokenRecord[];
    requesterId?: string | null;
    includeDetails?: boolean;
  }
): Promise<CeoBusySlot[]> {
  const { tokens, requesterId, includeDetails = false } = params;
  const slots: CeoBusySlot[] = [];

  // 1. Scheduled / In-Progress CEO Tokens
  for (const tok of tokens) {
    if (tok.status !== 'SCHEDULED' && tok.status !== 'IN_PROGRESS') continue;
    if (!tok.scheduled_date || !tok.scheduled_start_time) continue;
    const startMins = timeStrToMinutes(tok.scheduled_start_time);
    if (startMins === null) continue;
    const startHHmm = minutesToHHmm(startMins);
    const endHHmm = normalizeMeetingEnd(
      startHHmm,
      tok.scheduled_end_time || computeEndTimeFromDuration(startHHmm, tok.requested_duration_mins || 15)
    );
    const isOwn = Boolean(requesterId && tok.requester_id === requesterId);

    slots.push({
      id: `token-${tok.id}`,
      date: String(tok.scheduled_date).slice(0, 10),
      startTime: startHHmm,
      endTime: endHHmm,
      source: 'ceo_token',
      tokenId: tok.id,
      tokenCode: tok.token_code,
      projectName: includeDetails || isOwn ? tok.project_name || null : null,
      isOwnToken: isOwn,
      label:
        includeDetails || isOwn
          ? `${tok.token_code} • ${tok.requester_name}: ${tok.title}`
          : `Booked (CEO Token • ${formatTime12hLabel(startHHmm)}–${formatTime12hLabel(endHHmm)})`,
    });
  }

  // 2. Existing Project / Studio Calendar Meetings involving Jayesh Sir
  const { jayeshIds, jayeshEmails } = await resolveJayeshAndHrProfiles(supabaseAdmin);
  const jayeshIdSet = new Set(jayeshIds);
  const jayeshEmailSet = new Set(jayeshEmails);

  const [detailsJson, metaRes] = await Promise.all([
    readCloudJson<Record<string, { project_name?: string; scheduled_meetings?: ProjectMeetingItem[] }>>(
      'project_details.json',
      {},
      { bypassCache: true }
    ),
    supabaseAdmin
      .from('project_details_meta')
      .select('project_id, project_name, scheduled_meetings, custom_fields'),
  ]);

  const seenMeetingKeys = new Set<string>();
  const ingestMeetings = (projName: string, list: ProjectMeetingItem[]) => {
    for (const mtg of list) {
      if (!mtg?.meeting_date) continue;
      const dateStr = String(mtg.meeting_date).slice(0, 10);
      const rawStart = mtg.meeting_time || mtg.start_at || '';
      const startMins = timeStrToMinutes(rawStart);
      if (startMins === null) continue;
      const startHHmm = minutesToHHmm(startMins);
      const endHHmm = normalizeMeetingEnd(startHHmm, mtg.end_time || mtg.end_at || '');

      const attendeeIds = Array.isArray(mtg.attendee_ids) ? mtg.attendee_ids : [];
      const attendeesTextList = Array.isArray(mtg.attendees)
        ? mtg.attendees
        : typeof mtg.attendees === 'string'
        ? [mtg.attendees]
        : [];
      const attendeeEmails = [
        ...(Array.isArray(mtg.attendee_emails) ? mtg.attendee_emails : []),
        ...extractMeetingAttendeeEmails(mtg.attendees || ''),
      ].map((e) => e.toLowerCase().trim());

      const involvesJayesh =
        Boolean(mtg.created_by_id && jayeshIdSet.has(mtg.created_by_id)) ||
        attendeeIds.some((id) => jayeshIdSet.has(id)) ||
        attendeeEmails.some((em) => jayeshEmailSet.has(em)) ||
        referencesJayeshCeo({
          text: `${mtg.title || ''} ${attendeesTextList.join(' ')} ${mtg.notes || ''}`,
          emails: attendeeEmails,
          names: [mtg.created_by_name, ...attendeesTextList],
        });

      if (!involvesJayesh) continue;

      const dedupKey = `${mtg.id || ''}||${dateStr}||${startHHmm}||${(mtg.title || '').toLowerCase()}`;
      if (seenMeetingKeys.has(dedupKey)) continue;
      seenMeetingKeys.add(dedupKey);

      slots.push({
        id: `mtg-${mtg.id || seenMeetingKeys.size}`,
        date: dateStr,
        startTime: startHHmm,
        endTime: endHHmm,
        source: 'studio_meeting',
        projectName: includeDetails ? projName : null,
        label: includeDetails
          ? `${mtg.title || 'Studio Meeting'}${projName ? ` (${projName})` : ''}`
          : `Booked (Jayesh Sir Meeting • ${formatTime12hLabel(startHHmm)}–${formatTime12hLabel(endHHmm)})`,
      });
    }
  };

  if (detailsJson && typeof detailsJson === 'object') {
    for (const [pid, detail] of Object.entries(detailsJson)) {
      const list = Array.isArray(detail?.scheduled_meetings) ? detail.scheduled_meetings : [];
      if (list.length > 0) {
        ingestMeetings(detail?.project_name || `Project ${pid.slice(0, 6)}`, list);
      }
    }
  }

  if (!metaRes.error && Array.isArray(metaRes.data)) {
    for (const row of metaRes.data as Array<{
      project_id?: string;
      project_name?: string;
      scheduled_meetings?: ProjectMeetingItem[];
      custom_fields?: { project_name?: string; scheduled_meetings?: ProjectMeetingItem[] };
    }>) {
      const cf = row.custom_fields && typeof row.custom_fields === 'object' ? row.custom_fields : {};
      const pName = row.project_name || cf.project_name || 'Studio Project';
      const list = Array.isArray(row.scheduled_meetings)
        ? row.scheduled_meetings
        : Array.isArray(cf.scheduled_meetings)
        ? cf.scheduled_meetings
        : [];
      if (list.length > 0) ingestMeetings(pName, list);
    }
  }

  return slots.sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return (timeStrToMinutes(a.startTime) ?? 0) - (timeStrToMinutes(b.startTime) ?? 0);
  });
}

export async function createCeoMeetingToken(
  supabaseAdmin: SupabaseClient,
  input: {
    requesterId: string;
    requesterName: string;
    requesterEmail?: string | null;
    requesterDepartment?: string | null;
    title: string;
    agenda?: string | null;
    projectId?: string | null;
    projectName?: string | null;
    priority?: CeoTokenPriority;
    requestedDurationMins?: number;
    preferredDate?: string | null;
    preferredWindow?: string | null;
    meetingMode?: CeoMeetingMode;
  }
): Promise<{ ok: true; token: CeoMeetingTokenRecord } | { ok: false; status: number; error: string; activeToken?: CeoMeetingTokenRecord | null }> {
  const { tokens, lastTokenNumber } = await listAllCeoTokens(supabaseAdmin);

  const gate = canEmployeeRaiseCeoToken(tokens, input.requesterId);
  if (!gate.allowed) {
    return {
      ok: false,
      status: 409,
      error:
        gate.reason ||
        'You already have an active CEO meeting token. Wait until it is completed or declined before raising another.',
      activeToken: gate.activeToken,
    };
  }

  const nextNum = lastTokenNumber + 1;
  const nowIso = new Date().toISOString();
  const safeDuration = ([15, 30, 45, 60].includes(Number(input.requestedDurationMins))
    ? Number(input.requestedDurationMins)
    : 15) as 15 | 30 | 45 | 60;
  const safeMode: CeoMeetingMode =
    input.meetingMode === 'online' || input.meetingMode === 'on_site' ? input.meetingMode : 'in_office';
  const safePriority: CeoTokenPriority =
    input.priority === 'High' || input.priority === 'Urgent' ? input.priority : 'Normal';

  const newRecord: CeoMeetingTokenRecord = {
    id: crypto.randomUUID(),
    token_number: nextNum,
    token_code: formatCeoTokenCode(nextNum),
    requester_id: input.requesterId,
    requester_name: input.requesterName,
    requester_email: input.requesterEmail || null,
    requester_department: input.requesterDepartment || null,
    title: input.title.trim(),
    agenda: (input.agenda || '').trim() || null,
    project_id: input.projectId || null,
    project_name: (input.projectName || '').trim() || null,
    priority: safePriority,
    requested_duration_mins: safeDuration,
    preferred_date: input.preferredDate ? String(input.preferredDate).slice(0, 10) : null,
    preferred_window: (input.preferredWindow || '').trim() || 'Flexible',
    meeting_mode: safeMode,
    status: 'PENDING',
    created_at: nowIso,
    updated_at: nowIso,
  };

  const nextAll = [newRecord, ...tokens];
  await persistTokenStore(supabaseAdmin, newRecord, nextAll, nextNum, 'insert');

  // Notify Jayesh Sir + HR (strictly excluding Anagh & Rohit)
  const { jayeshIds, hrIds } = await resolveJayeshAndHrProfiles(supabaseAdmin);
  const recipientIds = Array.from(new Set([...jayeshIds, ...hrIds])).filter(
    (id) => id !== input.requesterId
  );
  if (recipientIds.length > 0) {
    await dispatchDirectEmployeeNotifications({
      supabaseAdmin,
      recipientIds,
      type: 'ceo_token',
      title: `CEO Token ${newRecord.token_code}: ${newRecord.title}`,
      message: `${newRecord.requester_name} (${(newRecord.requester_department || 'Staff').toUpperCase()}) requested ${newRecord.requested_duration_mins} mins with Jayesh Sir${newRecord.preferred_date ? ` around ${newRecord.preferred_date}` : ''}. Assign a slot in the CEO Token Queue to grant time.`,
      senderName: newRecord.requester_name,
      senderId: newRecord.requester_id,
      linkUrl: '/?ceoToken=1',
      priority: safePriority === 'Urgent' ? 'Urgent' : safePriority === 'High' ? 'High' : 'Normal',
      alsoNotifyCeoDrawer: false,
    });
  }

  return { ok: true, token: newRecord };
}

export async function updateCeoMeetingTokenRecord(
  supabaseAdmin: SupabaseClient,
  params: {
    token: CeoMeetingTokenRecord;
    allTokens: CeoMeetingTokenRecord[];
    lastTokenNumber: number;
    patch: Partial<CeoMeetingTokenRecord>;
    notifyRecipientIds?: string[];
    notificationTitle?: string;
    notificationMessage?: string;
    senderName: string;
    senderId: string;
    notificationPriority?: string;
  }
): Promise<CeoMeetingTokenRecord> {
  const updated: CeoMeetingTokenRecord = {
    ...params.token,
    ...params.patch,
    updated_at: new Date().toISOString(),
  };

  const nextAll = params.allTokens.map((t) => (t.id === updated.id ? updated : t));
  await persistTokenStore(supabaseAdmin, updated, nextAll, params.lastTokenNumber, 'update');

  if (
    params.notifyRecipientIds &&
    params.notifyRecipientIds.length > 0 &&
    params.notificationTitle &&
    params.notificationMessage
  ) {
    await dispatchDirectEmployeeNotifications({
      supabaseAdmin,
      recipientIds: params.notifyRecipientIds,
      type: 'ceo_token',
      title: params.notificationTitle,
      message: params.notificationMessage,
      senderName: params.senderName,
      senderId: params.senderId,
      linkUrl: '/?ceoToken=1',
      priority: params.notificationPriority || 'Normal',
      alsoNotifyCeoDrawer: false,
    });
  }

  return updated;
}

export function getQueuePositionForToken(
  tokens: CeoMeetingTokenRecord[],
  targetToken: CeoMeetingTokenRecord | null
): number | null {
  if (!targetToken || !isActiveCeoTokenStatus(targetToken.status)) return null;
  if (targetToken.status !== 'PENDING') return null;

  const weight = (p: CeoTokenPriority) => (p === 'Urgent' ? 3 : p === 'High' ? 2 : 1);
  const pendingSorted = tokens
    .filter((t) => t.status === 'PENDING')
    .sort((a, b) => {
      const diff = weight(b.priority) - weight(a.priority);
      if (diff !== 0) return diff;
      return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
    });

  const idx = pendingSorted.findIndex((t) => t.id === targetToken.id);
  return idx >= 0 ? idx + 1 : null;
}
