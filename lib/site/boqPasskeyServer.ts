import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import type { NextRequest } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { readCloudJson, writeCloudJsonWithStatus } from '@/lib/cloudStorage';
import { dispatchDirectEmployeeNotifications } from '@/lib/mentionNotifications';
import {
  formatPasskeyMonthLabel,
  generateMonthlyBoqPasskeyCode,
  getCurrentPasskeyMonth,
  isBoqPricingAuthorizedRole,
} from '@/lib/site/boqPricingSecurity';

export const BOQ_PASSKEY_COOKIE_NAME = 'boq_rate_unlock_v1';
const PASSKEY_STORE_FILE = 'boq_monthly_passkeys.json';

export interface BoqMonthlyPasskeyRecord {
  month_key: string;
  passkey: string;
  version: number;
  rotated_by?: string | null;
  rotated_by_name?: string | null;
  rotated_at: string;
  notified_user_ids: string[];
  created_at: string;
}

interface BoqPasskeyCloudStore {
  byMonth: Record<string, BoqMonthlyPasskeyRecord>;
  updatedAt: string;
}

interface AuthorizedProfileRow {
  id: string;
  full_name?: string | null;
  email?: string | null;
  department?: string | null;
  role_title?: string | null;
  designation?: string | null;
}

function getBoqCookieSecret(): string {
  return (
    process.env.BOQ_PASSKEY_SECRET ||
    process.env.CALENDAR_FEED_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    'dev-boq-passkey-secret'
  );
}

function sha256Buffer(input: string): Buffer {
  return createHash('sha256').update(input, 'utf8').digest();
}

export function verifySubmittedBoqPasskey(
  submitted: string | null | undefined,
  expected: string | null | undefined
): boolean {
  const s = String(submitted || '').trim();
  const e = String(expected || '').trim();
  if (!s || !e) return false;
  return timingSafeEqual(sha256Buffer(s), sha256Buffer(e));
}

export function signBoqUnlockToken(userId: string, monthKey: string, version: number): string {
  const payload = `${userId}:${monthKey}:v${version}`;
  const sig = createHmac('sha256', getBoqCookieSecret())
    .update(payload)
    .digest('hex')
    .slice(0, 32);
  return `${monthKey}.v${version}.${sig}`;
}

export function verifyBoqUnlockCookie(
  req: NextRequest,
  userId: string,
  activeRecord: BoqMonthlyPasskeyRecord
): boolean {
  const token = req.cookies.get(BOQ_PASSKEY_COOKIE_NAME)?.value;
  if (!token || !userId) return false;
  const expected = signBoqUnlockToken(userId, activeRecord.month_key, activeRecord.version);
  return timingSafeEqual(sha256Buffer(token), sha256Buffer(expected));
}

async function readPasskeyStore(
  supabaseAdmin: SupabaseClient,
  monthKey: string
): Promise<{
  store: BoqPasskeyCloudStore;
  record: BoqMonthlyPasskeyRecord | null;
}> {
  const cloudStore = await readCloudJson<BoqPasskeyCloudStore>(
    PASSKEY_STORE_FILE,
    { byMonth: {}, updatedAt: '' },
    { bypassCache: true }
  );
  let record: BoqMonthlyPasskeyRecord | null = cloudStore?.byMonth?.[monthKey] || null;

  try {
    const { data, error } = await supabaseAdmin
      .from('boq_monthly_passkeys')
      .select('*')
      .eq('month_key', monthKey)
      .maybeSingle();
    if (!error && data) {
      const dbRec = data as BoqMonthlyPasskeyRecord;
      if (
        !record ||
        (dbRec.version || 1) > (record.version || 1) ||
        new Date(dbRec.rotated_at).getTime() > new Date(record.rotated_at).getTime()
      ) {
        record = {
          ...dbRec,
          notified_user_ids: Array.isArray(dbRec.notified_user_ids)
            ? dbRec.notified_user_ids
            : [],
        };
      }
    }
  } catch {
    // Table may not exist before SQL migration; cloud JSON remains authoritative
  }

  return {
    store: cloudStore && cloudStore.byMonth ? cloudStore : { byMonth: {}, updatedAt: '' },
    record,
  };
}

async function savePasskeyRecord(
  supabaseAdmin: SupabaseClient,
  store: BoqPasskeyCloudStore,
  record: BoqMonthlyPasskeyRecord
): Promise<void> {
  const nextStore: BoqPasskeyCloudStore = {
    byMonth: {
      ...(store.byMonth || {}),
      [record.month_key]: record,
    },
    updatedAt: new Date().toISOString(),
  };

  try {
    await supabaseAdmin
      .from('boq_monthly_passkeys')
      .upsert(record, { onConflict: 'month_key' });
  } catch {
    // Non-blocking fallback
  }

  await writeCloudJsonWithStatus(PASSKEY_STORE_FILE, nextStore);
}

/**
 * Resolves ONLY CEO, Executive, Super Admin, and Procurement logins for BOQ passkey reminders.
 */
export async function resolveAuthorizedBoqPasskeyUsers(
  supabaseAdmin: SupabaseClient
): Promise<AuthorizedProfileRow[]> {
  const { data: profiles } = await supabaseAdmin
    .from('user_profiles')
    .select('id, full_name, email, department, role_title, designation');

  return ((profiles || []) as AuthorizedProfileRow[]).filter((prof) =>
    Boolean(prof?.id && isBoqPricingAuthorizedRole(prof))
  );
}

/**
 * Sends a monthly passkey reminder notification ONLY to authorized CEO, Exec & Procurement logins
 * who have not yet received a reminder for this month/version.
 */
export async function dispatchMonthlyBoqPasskeyReminders(
  supabaseAdmin: SupabaseClient,
  store: BoqPasskeyCloudStore,
  record: BoqMonthlyPasskeyRecord,
  options?: { forceAll?: boolean; senderName?: string; senderId?: string | null }
): Promise<BoqMonthlyPasskeyRecord> {
  const authorizedUsers = await resolveAuthorizedBoqPasskeyUsers(supabaseAdmin);
  if (authorizedUsers.length === 0) return record;

  const alreadyNotified = new Set<string>(
    options?.forceAll
      ? []
      : (Array.isArray(record.notified_user_ids) ? record.notified_user_ids : []).map((id) =>
          String(id)
        )
  );

  const pendingUsers = authorizedUsers.filter((u) => !alreadyNotified.has(u.id));
  if (pendingUsers.length === 0) return record;

  const monthLabel = formatPasskeyMonthLabel(record.month_key);
  const procurementIds = pendingUsers
    .filter((u) => (u.department || '').toLowerCase().trim() === 'procurement')
    .map((u) => u.id);
  const execCeoIds = pendingUsers
    .filter((u) => (u.department || '').toLowerCase().trim() !== 'procurement')
    .map((u) => u.id);

  const title = `Monthly BOQ Rate Passkey Reminder (${monthLabel})`;
  const message =
    `BOQ rates & ARC passkey has updated for ${monthLabel} (Key v${record.version}: ${record.passkey}). ` +
    `Previous month passkeys have expired. Use this passkey in BOQ 2.0 to unlock actual prices, apply ARC rates, or compare/change rates.`;

  if (procurementIds.length > 0) {
    await dispatchDirectEmployeeNotifications({
      supabaseAdmin,
      recipientIds: procurementIds,
      type: 'boq_passkey',
      title,
      message,
      senderName: options?.senderName || 'BOQ Security Desk',
      senderId: options?.senderId || null,
      linkUrl: '/procurement?tab=boq&boqPasskey=1',
      priority: 'High',
      alsoNotifyCeoDrawer: false,
    });
  }

  if (execCeoIds.length > 0) {
    await dispatchDirectEmployeeNotifications({
      supabaseAdmin,
      recipientIds: execCeoIds,
      type: 'boq_passkey',
      title,
      message,
      senderName: options?.senderName || 'BOQ Security Desk',
      senderId: options?.senderId || null,
      linkUrl: '/site?boqPasskey=1',
      priority: 'High',
      alsoNotifyCeoDrawer: false,
    });
  }

  const updatedRecord: BoqMonthlyPasskeyRecord = {
    ...record,
    notified_user_ids: Array.from(
      new Set([
        ...(Array.isArray(record.notified_user_ids) ? record.notified_user_ids : []),
        ...pendingUsers.map((u) => u.id),
      ])
    ),
  };

  await savePasskeyRecord(supabaseAdmin, store, updatedRecord);
  return updatedRecord;
}

/**
 * Loads the active month's BOQ passkey, automatically rotating when a new month begins
 * and triggering monthly reminders to CEO, Executive, and Procurement accounts.
 */
export async function getOrRotateMonthlyBoqPasskey(
  supabaseAdmin: SupabaseClient
): Promise<{
  record: BoqMonthlyPasskeyRecord;
  store: BoqPasskeyCloudStore;
}> {
  const monthKey = getCurrentPasskeyMonth();
  const { store, record } = await readPasskeyStore(supabaseAdmin, monthKey);

  if (record) {
    const synced = await dispatchMonthlyBoqPasskeyReminders(supabaseAdmin, store, record);
    return { record: synced, store };
  }

  const nowIso = new Date().toISOString();
  const freshRecord: BoqMonthlyPasskeyRecord = {
    month_key: monthKey,
    passkey: generateMonthlyBoqPasskeyCode(monthKey, 1, randomUUID().slice(0, 8)),
    version: 1,
    rotated_by: null,
    rotated_by_name: 'Monthly Auto-Rotation',
    rotated_at: nowIso,
    notified_user_ids: [],
    created_at: nowIso,
  };

  await savePasskeyRecord(supabaseAdmin, store, freshRecord);
  const notified = await dispatchMonthlyBoqPasskeyReminders(
    supabaseAdmin,
    store,
    freshRecord,
    { forceAll: true, senderName: 'BOQ Security Desk' }
  );

  return { record: notified, store };
}

/**
 * Allows CEO / Super Admin to manually rotate or set a custom passkey for the current month
 * and immediately re-notify CEO, Executive, and Procurement users.
 */
export async function rotateCurrentMonthBoqPasskey(
  supabaseAdmin: SupabaseClient,
  params: {
    actorId: string;
    actorName: string;
    customPasskey?: string;
  }
): Promise<BoqMonthlyPasskeyRecord> {
  const monthKey = getCurrentPasskeyMonth();
  const { store, record } = await readPasskeyStore(supabaseAdmin, monthKey);
  const nextVersion = (record?.version || 0) + 1;
  const trimmedCustom = String(params.customPasskey || '').trim();
  const nextKey =
    trimmedCustom.length >= 4
      ? trimmedCustom
      : generateMonthlyBoqPasskeyCode(monthKey, nextVersion, randomUUID().slice(0, 8));
  const nowIso = new Date().toISOString();

  const updatedRecord: BoqMonthlyPasskeyRecord = {
    month_key: monthKey,
    passkey: nextKey,
    version: nextVersion,
    rotated_by: params.actorId,
    rotated_by_name: params.actorName,
    rotated_at: nowIso,
    notified_user_ids: [],
    created_at: record?.created_at || nowIso,
  };

  await savePasskeyRecord(supabaseAdmin, store, updatedRecord);
  return dispatchMonthlyBoqPasskeyReminders(supabaseAdmin, store, updatedRecord, {
    forceAll: true,
    senderName: params.actorName,
    senderId: params.actorId,
  });
}
