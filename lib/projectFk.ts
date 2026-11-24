import type { SupabaseClient } from '@supabase/supabase-js';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Verifies whether a candidate ID exists as a row in `public.projects` before using it
 * in a foreign-key constrained insert such as `ceo_notifications.project_id`.
 * Returns the verified UUID, or `null` for pipeline-only / general notifications.
 */
export async function resolveValidProjectsFkId(
  supabase: SupabaseClient,
  candidateId?: string | null
): Promise<string | null> {
  const clean = String(candidateId || '').trim();
  if (!clean || !UUID_REGEX.test(clean)) {
    return null;
  }

  try {
    const { data, error } = await supabase
      .from('projects')
      .select('id')
      .eq('id', clean)
      .maybeSingle();

    if (error || !data?.id) {
      return null;
    }
    return String(data.id);
  } catch {
    return null;
  }
}
