import { createClient, SupabaseClient } from '@supabase/supabase-js';

/**
 * Returns a server-side Supabase admin client using the service role key
 * (falling back to the anon key if unavailable in local test environments).
 */
export function getSupabaseAdmin(): SupabaseClient {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      'placeholder-service-key',
    {
      auth: { autoRefreshToken: false, persistSession: false },
    }
  );
}

