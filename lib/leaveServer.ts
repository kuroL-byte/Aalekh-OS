import { SupabaseClient } from '@supabase/supabase-js';
import { readCloudJson, writeCloudJson } from '@/lib/cloudStorage';
import {
  isCompOffLeaveType,
  isUnpaidLeaveType,
} from '@/lib/leaveBalance';

const COMP_OFF_CLOUD_FILE = 'comp_off_store.json';

export interface CompOffUserBalanceRecord {
  comp_off_allocated: number;
  comp_off_used: number;
  comp_off_encashed: number;
}

export interface CompOffLedgerEntry {
  id: string;
  user_id: string;
  entry_type: 'CREDIT' | 'ADJUSTMENT' | 'ENCASHMENT';
  delta_days: number;
  extra_hours?: number | null;
  encashment_amount?: number | null;
  payout_month?: string | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  reason?: string | null;
  work_date?: string | null;
  granted_by?: string | null;
  granted_by_name?: string | null;
  reviewed_by?: string | null;
  reviewed_by_name?: string | null;
  reviewed_at?: string | null;
  created_at: string;
}

interface CompOffCloudStore {
  balances: Record<string, CompOffUserBalanceRecord>;
  ledger: CompOffLedgerEntry[];
}

export async function readCompOffCloudStore(): Promise<CompOffCloudStore> {
  const store = await readCloudJson<CompOffCloudStore>(
    COMP_OFF_CLOUD_FILE,
    { balances: {}, ledger: [] },
    { bypassCache: true }
  );
  return {
    balances: store?.balances && typeof store.balances === 'object' ? store.balances : {},
    ledger: Array.isArray(store?.ledger) ? store.ledger : [],
  };
}

export async function writeCompOffCloudStore(store: CompOffCloudStore): Promise<void> {
  await writeCloudJson<CompOffCloudStore>(COMP_OFF_CLOUD_FILE, store);
}

/**
 * Resolves live Comp-Off counters for a user from Supabase `user_profiles`,
 * automatically falling back to `comp_off_store.json` if SQL columns are not migrated yet.
 */
export async function resolveCompOffBalance(
  supabaseAdmin: SupabaseClient,
  userId: string
): Promise<CompOffUserBalanceRecord> {
  const cloud = await readCompOffCloudStore();
  const cloudRec = cloud.balances[userId] || {
    comp_off_allocated: 0,
    comp_off_used: 0,
    comp_off_encashed: 0,
  };

  try {
    const { data, error } = await supabaseAdmin
      .from('user_profiles')
      .select('comp_off_allocated, comp_off_used, comp_off_encashed')
      .eq('id', userId)
      .maybeSingle();

    if (!error && data) {
      return {
        comp_off_allocated: Number((data as Record<string, unknown>).comp_off_allocated ?? 0),
        comp_off_used: Number((data as Record<string, unknown>).comp_off_used ?? 0),
        comp_off_encashed: Number((data as Record<string, unknown>).comp_off_encashed ?? 0),
      };
    }
  } catch {
    // Fallback cleanly to cloud store
  }

  return cloudRec;
}

export async function resolveAllCompOffBalances(
  supabaseAdmin: SupabaseClient
): Promise<Record<string, CompOffUserBalanceRecord>> {
  const cloud = await readCompOffCloudStore();
  const result: Record<string, CompOffUserBalanceRecord> = { ...cloud.balances };

  try {
    const { data, error } = await supabaseAdmin
      .from('user_profiles')
      .select('id, comp_off_allocated, comp_off_used, comp_off_encashed');

    if (!error && Array.isArray(data)) {
      for (const row of data as Array<Record<string, unknown>>) {
        const uid = String(row.id || '');
        if (!uid) continue;
        result[uid] = {
          comp_off_allocated: Number(row.comp_off_allocated ?? result[uid]?.comp_off_allocated ?? 0),
          comp_off_used: Number(row.comp_off_used ?? result[uid]?.comp_off_used ?? 0),
          comp_off_encashed: Number(row.comp_off_encashed ?? result[uid]?.comp_off_encashed ?? 0),
        };
      }
    }
  } catch {
    // Fallback cleanly to cloud store
  }

  return result;
}

export async function persistCompOffBalanceRecord(
  supabaseAdmin: SupabaseClient,
  userId: string,
  nextRec: CompOffUserBalanceRecord
): Promise<CompOffUserBalanceRecord> {
  const sanitized: CompOffUserBalanceRecord = {
    comp_off_allocated: Math.max(0, Number(nextRec.comp_off_allocated.toFixed(1))),
    comp_off_used: Math.max(0, Number(nextRec.comp_off_used.toFixed(1))),
    comp_off_encashed: Math.max(0, Number(nextRec.comp_off_encashed.toFixed(1))),
  };

  const cloud = await readCompOffCloudStore();
  cloud.balances[userId] = sanitized;
  await writeCompOffCloudStore(cloud);

  try {
    const { error } = await supabaseAdmin
      .from('user_profiles')
      .update(sanitized)
      .eq('id', userId);
    if (error && !isMissingColumnOrSchemaError(error)) {
      console.warn('[leaveServer] Failed updating SQL comp_off columns:', error.message);
    }
  } catch {
    // Cloud fallback already updated
  }

  return sanitized;
}

export async function listCompOffLedgerEntries(
  supabaseAdmin: SupabaseClient,
  userId?: string
): Promise<CompOffLedgerEntry[]> {
  try {
    let query = supabaseAdmin
      .from('comp_off_ledger')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200);
    if (userId) {
      query = query.eq('user_id', userId);
    }
    const { data, error } = await query;
    if (!error && Array.isArray(data)) {
      return data as CompOffLedgerEntry[];
    }
  } catch {
    // Fallback to cloud ledger if table not migrated yet
  }

  const cloud = await readCompOffCloudStore();
  return (userId ? cloud.ledger.filter((e) => e.user_id === userId) : cloud.ledger).sort((a, b) =>
    b.created_at.localeCompare(a.created_at)
  );
}

export async function appendCompOffLedgerEntry(
  supabaseAdmin: SupabaseClient,
  entry: Omit<CompOffLedgerEntry, 'id' | 'created_at'>
): Promise<CompOffLedgerEntry> {
  const record: CompOffLedgerEntry = {
    ...entry,
    id:
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `comp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    created_at: new Date().toISOString(),
  };

  const cloud = await readCompOffCloudStore();
  cloud.ledger = [record, ...cloud.ledger].slice(0, 500);
  await writeCompOffCloudStore(cloud);

  try {
    const { data, error } = await supabaseAdmin
      .from('comp_off_ledger')
      .insert(record)
      .select()
      .maybeSingle();
    if (!error && data) {
      return data as CompOffLedgerEntry;
    }
  } catch {
    // Fallback stored in cloud ledger
  }

  return record;
}

export async function updateCompOffLedgerEntry(
  supabaseAdmin: SupabaseClient,
  entryId: string,
  patch: Partial<CompOffLedgerEntry>
): Promise<CompOffLedgerEntry | null> {
  const cloud = await readCompOffCloudStore();
  let updatedCloud: CompOffLedgerEntry | null = null;
  cloud.ledger = cloud.ledger.map((item) => {
    if (item.id !== entryId) return item;
    updatedCloud = { ...item, ...patch };
    return updatedCloud;
  });
  await writeCompOffCloudStore(cloud);

  try {
    const { data, error } = await supabaseAdmin
      .from('comp_off_ledger')
      .update(patch)
      .eq('id', entryId)
      .select()
      .maybeSingle();
    if (!error && data) {
      return data as CompOffLedgerEntry;
    }
  } catch {
    // Fallback already updated
  }

  return updatedCloud;
}

/**
 * Safely adjusts `user_profiles.leaves_taken` by `deltaDays` (positive for deduction,
 * negative for refund), clamped at 0 with integer-column (`22P02`) fallback.
 */
export async function adjustUserLeaveQuota(
  supabaseAdmin: SupabaseClient,
  userId: string,
  deltaDays: number
): Promise<number> {
  if (!userId || !deltaDays) return 0;

  const { data: prof } = await supabaseAdmin
    .from('user_profiles')
    .select('leaves_taken')
    .eq('id', userId)
    .maybeSingle();

  const currentTaken = Number(prof?.leaves_taken ?? 0);
  const newTaken = Math.max(0, Number((currentTaken + deltaDays).toFixed(2)));

  const { error } = await supabaseAdmin
    .from('user_profiles')
    .update({ leaves_taken: newTaken })
    .eq('id', userId);

  if (error && (error as { code?: string }).code === '22P02') {
    const rounded = Math.max(0, Math.ceil(newTaken));
    await supabaseAdmin
      .from('user_profiles')
      .update({ leaves_taken: rounded })
      .eq('id', userId);
    return rounded;
  }

  if (error) throw error;
  return newTaken;
}

/**
 * Safely adjusts `comp_off_used` by `deltaDays` (positive on approval, negative on refund).
 */
export async function adjustUserCompOffQuota(
  supabaseAdmin: SupabaseClient,
  userId: string,
  deltaDays: number
): Promise<CompOffUserBalanceRecord> {
  const current = await resolveCompOffBalance(supabaseAdmin, userId);
  const nextUsed = Math.max(0, Number((current.comp_off_used + deltaDays).toFixed(1)));
  return persistCompOffBalanceRecord(supabaseAdmin, userId, {
    ...current,
    comp_off_used: nextUsed,
  });
}

/**
 * Single authoritative leave quota router:
 * - Unpaid Leave -> deducts 0
 * - Compensatory Off / Earned Leave -> adjusts `comp_off_used` only
 * - Casual / Sick / Privilege / Half Day -> adjusts `leaves_taken`
 */
export async function applyApprovedLeaveDeduction(
  supabaseAdmin: SupabaseClient,
  userId: string,
  leaveType: string | null | undefined,
  deltaDays: number
): Promise<{ bucket: 'unpaid' | 'comp_off' | 'standard'; newValue: number | null }> {
  if (!userId || !deltaDays) {
    return { bucket: 'standard', newValue: null };
  }
  if (isUnpaidLeaveType(leaveType)) {
    return { bucket: 'unpaid', newValue: null };
  }
  if (isCompOffLeaveType(leaveType)) {
    const nextCompOff = await adjustUserCompOffQuota(supabaseAdmin, userId, deltaDays);
    return { bucket: 'comp_off', newValue: nextCompOff.comp_off_used };
  }
  const newTaken = await adjustUserLeaveQuota(supabaseAdmin, userId, deltaDays);
  return { bucket: 'standard', newValue: newTaken };
}

/**
 * Resolves a leave_requests mutation cleanly, falling back to core live columns
 * if newly added optional workflow columns are not yet present in Postgres.
 */
export function isMissingColumnOrSchemaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; message?: string };
  return (
    e.code === 'PGRST204' ||
    e.code === '42703' ||
    Boolean(e.message?.toLowerCase().includes('column'))
  );
}
