import { SupabaseClient } from '@supabase/supabase-js';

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

