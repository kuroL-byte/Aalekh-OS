import { NextRequest, NextResponse } from 'next/server';
import { readCloudJson, writeCloudJsonWithStatus } from '@/lib/cloudStorage';
import { requireAuthorizedActor } from '@/lib/serverSessionAuth';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import {
  isBoqPricingAuthorizedRole,
  mergeAndValidateBoqMutation,
  sanitizeBoqProjectsForViewer,
  type BoqSecuredProject,
} from '@/lib/site/boqPricingSecurity';
import {
  getOrRotateMonthlyBoqPasskey,
  verifyBoqUnlockCookie,
} from '@/lib/site/boqPasskeyServer';

const BOQ_CLOUD_FILE = 'site_boq_revisions.json';

interface ProjectRecord extends BoqSecuredProject {
  id: string;
}

interface CloudBoqStore {
  projects: ProjectRecord[];
  updatedAt?: string;
  updatedBy?: string;
}

const BOQ_ACCESS_POLICY = {
  allowedDepartments: ['site_engineering', 'finance', 'admin', 'procurement'],
  allowExecutive: true,
};

function mergeProjectsById(
  existingProjects: ProjectRecord[],
  incomingProjects: ProjectRecord[],
  deletedIds: Set<string>
): ProjectRecord[] {
  const merged = new Map<string, ProjectRecord>();
  existingProjects.forEach((p, idx) => {
    const id = typeof p?.id === 'string' && p.id ? p.id : `__legacy_${idx}`;
    if (!deletedIds.has(id)) {
      merged.set(id, p);
    }
  });
  incomingProjects.forEach((p, idx) => {
    const id = typeof p?.id === 'string' && p.id ? p.id : `__incoming_${idx}`;
    if (!deletedIds.has(id)) {
      merged.set(id, p);
    }
  });
  return Array.from(merged.values());
}

export async function GET(req: NextRequest) {
  const auth = await requireAuthorizedActor(req, BOQ_ACCESS_POLICY);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const supabaseAdmin = getSupabaseAdmin();
    const [{ record: passkeyRecord }, store] = await Promise.all([
      getOrRotateMonthlyBoqPasskey(supabaseAdmin),
      readCloudJson<CloudBoqStore>(BOQ_CLOUD_FILE, { projects: [] }, { bypassCache: true }),
    ]);

    const actorIdentity = {
      id: auth.actor.user.id,
      email: auth.actor.profile.email || auth.actor.user.email,
      full_name: auth.actor.profile.full_name,
      department: auth.actor.profile.department,
      role_title: auth.actor.profile.role_title,
      designation: auth.actor.profile.designation,
    };
    const canAccessRates = isBoqPricingAuthorizedRole(actorIdentity);
    const ratesUnlocked =
      canAccessRates && verifyBoqUnlockCookie(req, auth.actor.user.id, passkeyRecord);

    const rawProjects = Array.isArray(store?.projects) ? store.projects : [];
    const safeProjects = sanitizeBoqProjectsForViewer(rawProjects, ratesUnlocked);

    return NextResponse.json(
      {
        projects: safeProjects,
        updatedAt: store?.updatedAt || null,
        canAccessRates,
        ratesUnlocked,
        monthKey: passkeyRecord.month_key,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load BOQ store';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  const auth = await requireAuthorizedActor(req, BOQ_ACCESS_POLICY);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = (await req.json()) as {
      projects?: unknown;
      deletedProjectIds?: unknown;
    };
    if (!Array.isArray(body?.projects)) {
      return NextResponse.json({ error: 'Invalid projects payload.' }, { status: 400 });
    }

    const deletedSet = new Set<string>(
      Array.isArray(body.deletedProjectIds)
        ? body.deletedProjectIds.filter((id): id is string => typeof id === 'string')
        : []
    );

    const existing = await readCloudJson<CloudBoqStore>(
      BOQ_CLOUD_FILE,
      { projects: [] },
      { bypassCache: true }
    );
    const existingProjects = Array.isArray(existing?.projects) ? existing.projects : [];

    const supabaseAdmin = getSupabaseAdmin();
    const { record: passkeyRecord } = await getOrRotateMonthlyBoqPasskey(supabaseAdmin);
    const actorIdentity = {
      id: auth.actor.user.id,
      email: auth.actor.profile.email || auth.actor.user.email,
      full_name: auth.actor.profile.full_name,
      department: auth.actor.profile.department,
      role_title: auth.actor.profile.role_title,
      designation: auth.actor.profile.designation,
    };
    const canAccessRates = isBoqPricingAuthorizedRole(actorIdentity);
    const ratesUnlocked =
      canAccessRates && verifyBoqUnlockCookie(req, auth.actor.user.id, passkeyRecord);

    const updatedBy =
      auth.actor.profile.full_name || auth.actor.profile.email || auth.actor.user.id;

    const mutationCheck = mergeAndValidateBoqMutation({
      existingProjects,
      incomingProjects: body.projects as ProjectRecord[],
      canEditAuthorizedPricing: ratesUnlocked,
      actorName: updatedBy,
    });

    if (!mutationCheck.ok) {
      return NextResponse.json(
        { error: mutationCheck.error },
        { status: mutationCheck.status }
      );
    }

    const mergedProjects = mergeProjectsById(
      existingProjects,
      mutationCheck.projects,
      deletedSet
    );

    const updatedAt = new Date().toISOString();

    const writeRes = await writeCloudJsonWithStatus<CloudBoqStore>(BOQ_CLOUD_FILE, {
      projects: mergedProjects,
      updatedAt,
      updatedBy,
    });

    if (!writeRes.ok) {
      return NextResponse.json(
        { error: writeRes.error || 'Failed to persist BOQ store to cloud storage.' },
        { status: 502 }
      );
    }

    return NextResponse.json({
      ok: true,
      updatedAt,
      count: mergedProjects.length,
      supabaseSynced: writeRes.supabaseSynced,
      localSynced: writeRes.localSynced,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to save BOQ store';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
