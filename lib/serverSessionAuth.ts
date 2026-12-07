import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { createClient, type User } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { isExecutiveRole } from '@/lib/projectAccess';

export interface AuthenticatedActor {
  user: User;
  profile: {
    id: string;
    email: string;
    full_name: string;
    department: string;
    role_title: string;
    designation: string;
  };
  isExecutive: boolean;
}

export interface RoleCheckOptions {
  allowedDepartments?: string[];
  allowExecutive?: boolean;
}

/**
 * Resolves the signed-in Supabase user from SSR cookies (primary) or Bearer token header,
 * then loads explicit profile columns via the server admin client.
 */
export async function getAuthenticatedActor(req?: Request): Promise<AuthenticatedActor | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key';

  let authUser: User | null = null;

  try {
    const cookieStore = await cookies();
    const ssrClient = createServerClient(url, anonKey, {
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
    const { data } = await ssrClient.auth.getUser();
    authUser = data?.user || null;
  } catch {
    authUser = null;
  }

  if (!authUser && req) {
    const authHeader = req.headers.get('authorization') || '';
    const token = authHeader.toLowerCase().startsWith('bearer ')
      ? authHeader.slice(7).trim()
      : '';
    if (token) {
      const tokenClient = createClient(url, anonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { data } = await tokenClient.auth.getUser(token);
      authUser = data?.user || null;
    }
  }

  if (!authUser?.id) return null;

  const supabaseAdmin = getSupabaseAdmin();
  const { data: prof } = await supabaseAdmin
    .from('user_profiles')
    .select('id, email, full_name, department, role_title, designation')
    .eq('id', authUser.id)
    .maybeSingle();

  const department = String(prof?.department || authUser.user_metadata?.department || '')
    .toLowerCase()
    .trim();
  const roleTitle = String(prof?.role_title || '').trim();
  const designation = String(prof?.designation || '').trim();
  const fullName = String(
    prof?.full_name || authUser.user_metadata?.full_name || authUser.email?.split('@')[0] || 'Studio User'
  ).trim();
  const email = String(prof?.email || authUser.email || '').toLowerCase().trim();

  const isExecutive = isExecutiveRole(department, roleTitle, designation, email, fullName);

  return {
    user: authUser,
    profile: {
      id: authUser.id,
      email,
      full_name: fullName,
      department,
      role_title: roleTitle,
      designation,
    },
    isExecutive,
  };
}

/**
 * Enforces an authenticated Supabase JWT/SSR session and optional department/executive RBAC check.
 */
export async function requireAuthorizedActor(
  req: Request,
  options: RoleCheckOptions = {}
): Promise<
  | { actor: AuthenticatedActor; errorResponse?: never }
  | { actor?: never; errorResponse: NextResponse }
> {
  const actor = await getAuthenticatedActor(req);
  if (!actor) {
    return {
      errorResponse: NextResponse.json(
        { success: false, error: 'Authentication required' },
        { status: 401 }
      ),
    };
  }

  const { allowedDepartments, allowExecutive = true } = options;
  if (allowedDepartments && allowedDepartments.length > 0) {
    const allowedSet = new Set(allowedDepartments.map((d) => d.toLowerCase().trim()));
    const hasDeptAccess = allowedSet.has(actor.profile.department);
    const hasExecAccess = allowExecutive && actor.isExecutive;
    if (!hasDeptAccess && !hasExecAccess) {
      return {
        errorResponse: NextResponse.json(
          { success: false, error: 'Insufficient role permissions for this operation' },
          { status: 403 }
        ),
      };
    }
  }

  return { actor };
}
