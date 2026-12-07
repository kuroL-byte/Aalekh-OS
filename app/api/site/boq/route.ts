import { NextRequest, NextResponse } from 'next/server';
import { readCloudJson, writeCloudJson } from '@/lib/cloudStorage';
import { requireAuthorizedActor } from '@/lib/serverSessionAuth';

const BOQ_CLOUD_FILE = 'site_boq_revisions.json';

interface CloudBoqStore {
  projects: unknown[];
  updatedAt?: string;
  updatedBy?: string;
}

const BOQ_ACCESS_POLICY = {
  allowedDepartments: ['site_engineering', 'finance', 'admin'],
  allowExecutive: true,
};

export async function GET(req: NextRequest) {
  const auth = await requireAuthorizedActor(req, BOQ_ACCESS_POLICY);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const store = await readCloudJson<CloudBoqStore>(BOQ_CLOUD_FILE, { projects: [] });
    return NextResponse.json(
      {
        projects: Array.isArray(store?.projects) ? store.projects : [],
        updatedAt: store?.updatedAt || null,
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
    const body = (await req.json()) as { projects?: unknown };
    if (!Array.isArray(body?.projects)) {
      return NextResponse.json({ error: 'Invalid projects payload.' }, { status: 400 });
    }

    const updatedAt = new Date().toISOString();
    const updatedBy =
      auth.actor.profile.full_name || auth.actor.profile.email || auth.actor.user.id;

    await writeCloudJson<CloudBoqStore>(BOQ_CLOUD_FILE, {
      projects: body.projects,
      updatedAt,
      updatedBy,
    });

    return NextResponse.json({ ok: true, updatedAt, count: body.projects.length });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to save BOQ store';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
