import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

export interface ChatbotEmployeeProfile {
  id: string;
  full_name: string;
  email: string;
  department: string | null;
  designation?: string | null;
  role_title?: string | null;
}

let cachedClient: SupabaseClient | null = null;
let cachedConfigKey = '';

/**
 * Returns the Supabase admin client for the Chatbot store.
 * Honors CHATBOT_SUPABASE_URL / CHATBOT_SUPABASE_SERVICE_ROLE_KEY if set (Option 2B),
 * falling back to the primary project's Supabase environment variables.
 */
export function getChatbotSupabaseClient(): SupabaseClient {
  const url =
    process.env.CHATBOT_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey =
    process.env.CHATBOT_SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    throw new Error(
      'Missing Supabase URL or service role key for chatbot storage.'
    );
  }

  const configKey = `${url}::${serviceRoleKey.slice(0, 8)}`;
  if (!cachedClient || cachedConfigKey !== configKey) {
    cachedClient = createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    cachedConfigKey = configKey;
  }
  return cachedClient;
}

/**
 * Looks up a staff profile in `user_profiles` by auth user id or email.
 */
export async function getEmployeeProfile({
  userId,
  email,
}: {
  userId?: string | null;
  email?: string | null;
}): Promise<ChatbotEmployeeProfile> {
  const supabase = getChatbotSupabaseClient();
  const normalizedEmail = String(email || '').trim().toLowerCase();

  let data: ChatbotEmployeeProfile | null = null;
  let errorMessage: string | null = null;

  if (userId) {
    const res = await supabase
      .from('user_profiles')
      .select('id, full_name, email, department, designation, role_title')
      .eq('id', userId)
      .maybeSingle();
    if (res.error) errorMessage = res.error.message;
    data = (res.data as ChatbotEmployeeProfile | null) ?? null;
  }

  if (!data && normalizedEmail) {
    const res = await supabase
      .from('user_profiles')
      .select('id, full_name, email, department, designation, role_title')
      .ilike('email', normalizedEmail)
      .maybeSingle();
    if (res.error) errorMessage = res.error.message;
    data = (res.data as ChatbotEmployeeProfile | null) ?? null;
  }

  if (errorMessage && !data) {
    throw new Error(`Employee lookup failed: ${errorMessage}`);
  }
  if (!data) {
    throw new Error('Unauthorized: employee profile not found.');
  }

  return data;
}

/**
 * Resolves the authenticated Internal Tool employee from Supabase Auth cookies
 * (or Bearer token), with optional server-to-server `x-internal-bot-secret` fallback.
 */
export async function requireChatbotEmployee(
  request: Request,
  fallbackEmail?: string | null
): Promise<
  | { employee: ChatbotEmployeeProfile; supabase: SupabaseClient; errorResponse: null }
  | { employee: null; supabase: null; errorResponse: NextResponse }
> {
  try {
    const internalSecret = process.env.INTERNAL_BOT_SECRET;
    const headerSecret = request.headers.get('x-internal-bot-secret');

    if (internalSecret && headerSecret === internalSecret && fallbackEmail) {
      const employee = await getEmployeeProfile({ email: fallbackEmail });
      return {
        employee,
        supabase: getChatbotSupabaseClient(),
        errorResponse: null,
      };
    }

    const authUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!authUrl || !anonKey) {
      return {
        employee: null,
        supabase: null,
        errorResponse: NextResponse.json(
          { error: 'Supabase auth configuration missing.' },
          { status: 500 }
        ),
      };
    }

    const cookieStore = await cookies();
    const authClient = createServerClient(authUrl, anonKey, {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => {
              cookieStore.set(name, value, options);
            });
          } catch {
            // Read-only cookie context
          }
        },
      },
    });

    const {
      data: { user: cookieUser },
    } = await authClient.auth.getUser();

    let authUser = cookieUser;
    if (!authUser) {
      const authHeader = request.headers.get('authorization') || '';
      const token = authHeader.toLowerCase().startsWith('bearer ')
        ? authHeader.slice(7).trim()
        : '';
      if (token) {
        const tokenClient = createClient(authUrl, anonKey, {
          auth: { autoRefreshToken: false, persistSession: false },
          global: { headers: { Authorization: `Bearer ${token}` } },
        });
        const { data } = await tokenClient.auth.getUser(token);
        authUser = data?.user ?? null;
      }
    }

    if (!authUser) {
      return {
        employee: null,
        supabase: null,
        errorResponse: NextResponse.json(
          { error: 'Unauthorized: please sign in to Internal Tool.' },
          { status: 401 }
        ),
      };
    }

    const employee = await getEmployeeProfile({
      userId: authUser.id,
      email: authUser.email,
    });

    return {
      employee,
      supabase: getChatbotSupabaseClient(),
      errorResponse: null,
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Employee authorization failed.';
    const status = message.toLowerCase().includes('unauthorized') ? 403 : 400;
    return {
      employee: null,
      supabase: null,
      errorResponse: NextResponse.json({ error: message }, { status }),
    };
  }
}
