import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import { NextRequest } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { isExecutiveRole } from '@/lib/projectAccess';
import { syncCeoRowToProjects } from '@/lib/projectSync';

export interface FinanceActorContext {
  user: User;
  profile: {
    id: string;
    full_name: string;
    email: string;
    department: string;
    role_title: string;
    designation: string;
  };
  isExecutive: boolean;
  isFinanceHead: boolean;
  isFinanceDept: boolean;
  canAccessFinance: boolean;
  canVerifyExpenses: boolean;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getFinanceActorContext(
  req?: NextRequest
): Promise<FinanceActorContext | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key';

  let authUser: User | null = null;

  // 1. Primary: SSR cookie session via supabase.auth.getUser()
  try {
    const cookieStore = await cookies();
    const supabase = createServerClient(url, anonKey, {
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
            // ignore cookie write errors in read-only contexts
          }
        },
      },
    });
    const { data } = await supabase.auth.getUser();
    authUser = data?.user || null;
  } catch {
    authUser = null;
  }

  // 2. Fallback: Bearer access_token header if SSR cookie unavailable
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
    .select('id, full_name, email, department, role_title, designation')
    .eq('id', authUser.id)
    .maybeSingle();

  const department = String(prof?.department || '').toLowerCase().trim();
  const roleTitle = String(prof?.role_title || '').toLowerCase().trim();
  const designation = String(prof?.designation || '').toLowerCase().trim();
  const fullName = String(
    prof?.full_name || authUser.user_metadata?.full_name || authUser.email?.split('@')[0] || 'Finance User'
  ).trim();
  const email = String(prof?.email || authUser.email || '').toLowerCase().trim();

  const isExecutive = isExecutiveRole(department, roleTitle, designation, email, fullName);
  const isFinanceDept =
    isExecutive ||
    department === 'finance' ||
    department.includes('finance') ||
    department.includes('account') ||
    roleTitle.includes('finance') ||
    designation.includes('finance') ||
    designation.includes('account');

  const isFinanceHead =
    isExecutive ||
    email === 'finance@archemist.com' ||
    (isFinanceDept &&
      (/head|lead|cfo|vp|director|chief|manager/i.test(roleTitle) ||
        /head|lead|cfo|vp|director|chief|manager/i.test(designation) ||
        /finance\s*(head|lead)/i.test(fullName)));

  return {
    user: authUser,
    profile: {
      id: authUser.id,
      full_name: fullName,
      email,
      department,
      role_title: roleTitle,
      designation,
    },
    isExecutive,
    isFinanceHead,
    isFinanceDept,
    canAccessFinance: isFinanceDept || department === 'super_admin' || department === 'admin',
    canVerifyExpenses: isFinanceHead || isExecutive,
  };
}

/**
 * Ensures the given projectId resolves to an existing `public.projects(id)` UUID
 * before inserting FK-constrained Finance expense or income rows.
 */
export async function resolveOrEnsureProjectUuid(
  supabaseAdmin: SupabaseClient,
  candidateId: string
): Promise<{ projectId: string | null; projectName: string }> {
  const clean = String(candidateId || '').trim();
  if (!clean || !UUID_RE.test(clean)) {
    return { projectId: null, projectName: '' };
  }

  const { data: existingProj } = await supabaseAdmin
    .from('projects')
    .select('id, project_name, name')
    .eq('id', clean)
    .maybeSingle();

  if (existingProj?.id) {
    return {
      projectId: String(existingProj.id),
      projectName: String(existingProj.project_name || existingProj.name || 'Studio Project'),
    };
  }

  // Fallback: look up in ceo_pipeline_projects & mirror cleanly into public.projects
  const { data: pipeRow } = await supabaseAdmin
    .from('ceo_pipeline_projects')
    .select('id, project_name, company_name, sr_no, status, typology, ticket_size, project_owner')
    .eq('id', clean)
    .maybeSingle();

  if (!pipeRow) {
    return { projectId: null, projectName: '' };
  }

  const syncRes = await syncCeoRowToProjects(supabaseAdmin, pipeRow);
  if (syncRes.ok && syncRes.syncedId) {
    return {
      projectId: syncRes.syncedId,
      projectName: String(pipeRow.project_name || pipeRow.company_name || 'Studio Project'),
    };
  }

  return { projectId: null, projectName: '' };
}
