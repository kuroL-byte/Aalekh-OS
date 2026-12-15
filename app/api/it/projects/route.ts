import { NextRequest, NextResponse } from 'next/server';
import { readCloudJson, writeCloudJson } from '@/lib/cloudStorage';
import { requireAuthorizedActor } from '@/lib/serverSessionAuth';

export interface ItCustomColumnDef {
  id: string;
  label: string;
  minWidth: string;
  align?: 'left' | 'center' | 'right';
  locked?: boolean;
  isCustom?: boolean;
  type?: 'text' | 'number' | 'date';
}

export interface ItProjectRecord {
  id: string;
  sr_no: string;
  company_name: string;
  project_name: string;
  referred_by: string;
  probability: string;
  priority: string;
  status: string;
  segregation: string;
  typology: string;
  ticket_size: number;
  project_owner: string;
  team: string;
  team_value: number;
  target_date?: string;
  remarks?: string;
  custom_fields?: Record<string, string>;
  created_at: string;
  updated_at?: string;
  last_updated_at?: string;
  has_unread_ceo_update?: boolean;
}

export interface ItMatrixMeta {
  customColumns: ItCustomColumnDef[];
  hiddenColumns: string[];
  columnOrder: string[];
  highlights: Record<string, string>;
  customSegregationOptions?: {
    Lead: string[];
    WIP: string[];
  };
}

interface ItMatrixStore {
  projects: ItProjectRecord[];
  meta: ItMatrixMeta;
}

const IT_STORAGE_FILE = 'it_projects.json';

const createDefaultStore = (): ItMatrixStore => ({
  projects: [],
  meta: {
    customColumns: [],
    hiddenColumns: [],
    columnOrder: [],
    highlights: {},
  },
});

async function readItStore(): Promise<ItMatrixStore> {
  const data = await readCloudJson<ItMatrixStore>(IT_STORAGE_FILE, createDefaultStore());
  return {
    projects: Array.isArray(data?.projects) ? data.projects : [],
    meta: {
      customColumns: Array.isArray(data?.meta?.customColumns) ? data.meta.customColumns : [],
      hiddenColumns: Array.isArray(data?.meta?.hiddenColumns) ? data.meta.hiddenColumns : [],
      columnOrder: Array.isArray(data?.meta?.columnOrder) ? data.meta.columnOrder : [],
      highlights:
        data?.meta?.highlights && typeof data.meta.highlights === 'object'
          ? data.meta.highlights
          : {},
      customSegregationOptions: data?.meta?.customSegregationOptions,
    },
  };
}

function sanitizeProjectInput(raw: Partial<ItProjectRecord>, fallbackId?: string): ItProjectRecord {
  const now = new Date().toISOString();
  const teamStr = String(raw.team ?? '');
  const computedTeamCount =
    typeof raw.team_value === 'number' && !Number.isNaN(raw.team_value)
      ? raw.team_value
      : teamStr
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean).length;

  return {
    id: String(raw.id || fallbackId || crypto.randomUUID()),
    sr_no: String(raw.sr_no ?? ''),
    company_name: String(raw.company_name ?? ''),
    project_name: String(raw.project_name ?? ''),
    referred_by: String(raw.referred_by ?? ''),
    probability: String(raw.probability ?? 'Medium'),
    priority: String(raw.priority ?? 'Priority'),
    status: String(raw.status ?? 'WIP'),
    segregation: String(raw.segregation ?? ''),
    typology: String(raw.typology ?? 'Full Stack App'),
    ticket_size: Number(raw.ticket_size ?? 0) || 0,
    project_owner: String(raw.project_owner ?? ''),
    team: teamStr,
    team_value: computedTeamCount,
    target_date: raw.target_date ? String(raw.target_date) : '',
    remarks: raw.remarks ? String(raw.remarks) : '',
    custom_fields:
      raw.custom_fields && typeof raw.custom_fields === 'object' ? raw.custom_fields : {},
    created_at: raw.created_at ? String(raw.created_at) : now,
    updated_at: now,
    last_updated_at: now,
    has_unread_ceo_update: Boolean(raw.has_unread_ceo_update),
  };
}

// GET /api/it/projects - Completely isolated IT workspace (starts empty by design)
export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthorizedActor(req, {
      allowedDepartments: ['it', 'software', 'tech'],
      allowExecutive: true,
    });
    if (auth.errorResponse) return auth.errorResponse;

    const store = await readItStore();
    return NextResponse.json({
      success: true,
      projects: store.projects,
      meta: store.meta,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load IT projects';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

// POST /api/it/projects - Create an IT project row or import rows
export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuthorizedActor(req, {
      allowedDepartments: ['it', 'software', 'tech'],
      allowExecutive: true,
    });
    if (auth.errorResponse) return auth.errorResponse;

    const body = await req.json();
    const store = await readItStore();

    if (body?.action === 'update_meta' && body?.meta) {
      const nextStore: ItMatrixStore = {
        projects: store.projects,
        meta: {
          ...store.meta,
          ...body.meta,
        },
      };
      await writeCloudJson(IT_STORAGE_FILE, nextStore);
      return NextResponse.json({ success: true, meta: nextStore.meta });
    }

    if (body?.action === 'bulk_import' && Array.isArray(body?.rows)) {
      const imported = body.rows.map((r: Partial<ItProjectRecord>) => sanitizeProjectInput(r));
      const nextStore: ItMatrixStore = {
        ...store,
        projects: [...imported, ...store.projects],
      };
      await writeCloudJson(IT_STORAGE_FILE, nextStore);
      return NextResponse.json({
        success: true,
        importedCount: imported.length,
        projects: nextStore.projects,
      });
    }

    const input = (body?.project || body) as Partial<ItProjectRecord>;
    const created = sanitizeProjectInput(input);
    const nextStore: ItMatrixStore = {
      ...store,
      projects: [created, ...store.projects],
    };
    await writeCloudJson(IT_STORAGE_FILE, nextStore);

    return NextResponse.json({
      success: true,
      project: created,
      projects: nextStore.projects,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to save IT project';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

// PATCH /api/it/projects - Update IT project row or matrix meta settings
export async function PATCH(req: NextRequest) {
  try {
    const auth = await requireAuthorizedActor(req, {
      allowedDepartments: ['it', 'software', 'tech'],
      allowExecutive: true,
    });
    if (auth.errorResponse) return auth.errorResponse;

    const body = await req.json();
    const store = await readItStore();

    if (body?.meta) {
      const nextStore: ItMatrixStore = {
        ...store,
        meta: {
          ...store.meta,
          ...body.meta,
        },
      };
      await writeCloudJson(IT_STORAGE_FILE, nextStore);
      return NextResponse.json({ success: true, meta: nextStore.meta });
    }

    const id = String(body?.id || '').trim();
    const updates = (body?.updates || {}) as Partial<ItProjectRecord>;
    if (!id) {
      return NextResponse.json({ success: false, error: 'Missing project id' }, { status: 400 });
    }

    let updatedProject: ItProjectRecord | null = null;
    const nextProjects = store.projects.map((p) => {
      if (p.id !== id) return p;
      const merged: ItProjectRecord = {
        ...p,
        ...updates,
        custom_fields:
          updates.custom_fields !== undefined
            ? { ...(p.custom_fields || {}), ...updates.custom_fields }
            : p.custom_fields,
        updated_at: new Date().toISOString(),
        last_updated_at: new Date().toISOString(),
      };
      if (updates.team !== undefined && updates.team_value === undefined) {
        merged.team_value = String(updates.team || '')
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean).length;
      }
      updatedProject = merged;
      return merged;
    });

    if (!updatedProject) {
      return NextResponse.json({ success: false, error: 'IT project not found' }, { status: 404 });
    }

    const nextStore: ItMatrixStore = {
      ...store,
      projects: nextProjects,
    };
    await writeCloudJson(IT_STORAGE_FILE, nextStore);

    return NextResponse.json({
      success: true,
      project: updatedProject,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to update IT project';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

// DELETE /api/it/projects - Remove an IT project row
export async function DELETE(req: NextRequest) {
  try {
    const auth = await requireAuthorizedActor(req, {
      allowedDepartments: ['it', 'software', 'tech'],
      allowExecutive: true,
    });
    if (auth.errorResponse) return auth.errorResponse;

    const idFromQuery = req.nextUrl.searchParams.get('id');
    let id = idFromQuery || '';
    if (!id) {
      try {
        const body = await req.json();
        id = String(body?.id || '');
      } catch {
        // ignore missing json body
      }
    }

    if (!id.trim()) {
      return NextResponse.json({ success: false, error: 'Missing project id' }, { status: 400 });
    }

    const store = await readItStore();
    const filtered = store.projects.filter((p) => p.id !== id.trim());
    const nextHighlights = { ...(store.meta.highlights || {}) };
    delete nextHighlights[id.trim()];

    const nextStore: ItMatrixStore = {
      projects: filtered,
      meta: {
        ...store.meta,
        highlights: nextHighlights,
      },
    };
    await writeCloudJson(IT_STORAGE_FILE, nextStore);

    return NextResponse.json({
      success: true,
      deletedId: id.trim(),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to delete IT project';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
