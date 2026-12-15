import { NextRequest, NextResponse } from 'next/server';
import { readCloudJson, writeCloudJson } from '@/lib/cloudStorage';
import { createClient } from '@supabase/supabase-js';
import { getAuthenticatedActor, requireAuthorizedActor } from '@/lib/serverSessionAuth';

export interface ProcurementVendorRecord {
  id: string;
  project_id: string;
  project_code?: string;
  project_name?: string;
  name: string;
  category: string;
  work: string;
  contact: string;
  email?: string;
  contractor_id?: string;
  created_at?: string;
}

const STORAGE_FILE = 'procurement_vendors.json';

async function readAllProcurementVendors(): Promise<ProcurementVendorRecord[]> {
  return readCloudJson<ProcurementVendorRecord[]>(STORAGE_FILE, []);
}

async function writeAllProcurementVendors(data: ProcurementVendorRecord[]): Promise<void> {
  return writeCloudJson(STORAGE_FILE, data);
}

function getSupabaseAdmin() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: { autoRefreshToken: false, persistSession: false },
    }
  );
}

export async function GET(req: NextRequest) {
  try {
    const actor = await getAuthenticatedActor(req);
    if (!actor) {
      return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
    }
    const { searchParams } = new URL(req.url);
    const projectId = searchParams.get('projectId');

    // 1. Read cloud storage records
    const stored = await readAllProcurementVendors();

    // 2. Also try reading from Supabase project_vendors if any exist
    try {
      const supabaseAdmin = getSupabaseAdmin();
      const { data: sbVendors } = await supabaseAdmin.from('project_vendors').select('*');
      if (sbVendors && sbVendors.length > 0) {
        // Merge without duplicates
        const existingIds = new Set(stored.map((v) => v.id));
        for (const sb of sbVendors) {
          if (!existingIds.has(sb.id)) {
            stored.push({
              id: sb.id,
              project_id: sb.project_id,
              name: sb.name,
              category: sb.category || 'Vendor',
              work: sb.work || '',
              contact: sb.contact || '',
              email: sb.email || '',
              created_at: sb.created_at,
            });
          }
        }
      }
    } catch {
      // Ignore Supabase table errors if table not created
    }

    // Filter by project if specified (unless 'all')
    const filtered = projectId && projectId !== 'all'
      ? stored.filter((v) => v.project_id === projectId)
      : stored;

    return NextResponse.json({ success: true, vendors: filtered, allVendors: stored });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch procurement vendors';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuthorizedActor(req, {
      allowedDepartments: ['procurement', 'procure', 'site_engineering', 'site', 'civil', 'admin'],
      allowExecutive: true,
    });
    if (auth.errorResponse) return auth.errorResponse;

    const body = await req.json();
    const {
      project_ids, // array of project IDs or single project_id
      project_id,
      name,
      category = 'Vendor',
      work = '',
      contact = '',
      email = '',
      contractor_id,
    } = body;

    const targetProjectIds: string[] = Array.isArray(project_ids) && project_ids.length > 0
      ? project_ids
      : [project_id];

    if (!name?.trim()) {
      return NextResponse.json({ success: false, error: 'Vendor name is required' }, { status: 400 });
    }

    if (!targetProjectIds || targetProjectIds.length === 0 || !targetProjectIds[0]) {
      return NextResponse.json({ success: false, error: 'At least one project commission is required' }, { status: 400 });
    }

    // Fetch project names/codes for rich storage
    const supabaseAdmin = getSupabaseAdmin();
    const { data: projectsData } = await supabaseAdmin
      .from('projects')
      .select('id, project_code, project_name')
      .in('id', targetProjectIds);

    const projectMap = new Map((projectsData || []).map((p) => [p.id, p]));

    const currentVendors = await readAllProcurementVendors();
    const createdRecords: ProcurementVendorRecord[] = [];

    for (const pId of targetProjectIds) {
      const proj = projectMap.get(pId);
      const newRec: ProcurementVendorRecord = {
        id: `pv_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        project_id: pId,
        project_code: proj?.project_code || 'PRJ',
        project_name: proj?.project_name || 'Commission',
        name: name.trim(),
        category,
        work: work.trim(),
        contact: contact.trim(),
        email: email ? email.trim() : undefined,
        contractor_id: contractor_id || undefined,
        created_at: new Date().toISOString(),
      };

      createdRecords.push(newRec);

      // Also attempt write to Supabase project_vendors
      try {
        await supabaseAdmin.from('project_vendors').insert({
          id: newRec.id,
          project_id: pId,
          name: newRec.name,
          category: newRec.category,
          work: newRec.work,
          contact: newRec.contact,
        });
      } catch {
        // Fallback to cloud JSON storage
      }
    }

    const updatedVendors = [...createdRecords, ...currentVendors];
    await writeAllProcurementVendors(updatedVendors);

    return NextResponse.json({ success: true, created: createdRecords, vendors: updatedVendors });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to add vendor to project';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const auth = await requireAuthorizedActor(req, {
      allowedDepartments: ['procurement', 'procure', 'site_engineering', 'site', 'civil', 'admin'],
      allowExecutive: true,
    });
    if (auth.errorResponse) return auth.errorResponse;

    const body = await req.json();
    const { id, project_id, name, category, work, contact, email } = body;

    if (!id) {
      return NextResponse.json({ success: false, error: 'Vendor ID is required' }, { status: 400 });
    }

    const currentVendors = await readAllProcurementVendors();
    const targetProj = project_id ? await (async () => {
      const supabaseAdmin = getSupabaseAdmin();
      const { data } = await supabaseAdmin.from('projects').select('id, project_code, project_name').eq('id', project_id).maybeSingle();
      return data;
    })() : null;

    let updatedRecord: ProcurementVendorRecord | null = null;
    const nextList = currentVendors.map((v) => {
      if (v.id === id) {
        updatedRecord = {
          ...v,
          project_id: project_id || v.project_id,
          project_code: targetProj?.project_code || v.project_code,
          project_name: targetProj?.project_name || v.project_name,
          name: name !== undefined ? name.trim() : v.name,
          category: category !== undefined ? category : v.category,
          work: work !== undefined ? work.trim() : v.work,
          contact: contact !== undefined ? contact.trim() : v.contact,
          email: email !== undefined ? email.trim() : v.email,
        };
        return updatedRecord;
      }
      return v;
    });

    if (!updatedRecord) {
      return NextResponse.json({ success: false, error: 'Vendor assignment not found' }, { status: 404 });
    }

    await writeAllProcurementVendors(nextList);

    return NextResponse.json({ success: true, vendor: updatedRecord });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to update vendor';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = await requireAuthorizedActor(req, {
      allowedDepartments: ['procurement', 'procure', 'site_engineering', 'site', 'civil', 'admin'],
      allowExecutive: true,
    });
    if (auth.errorResponse) return auth.errorResponse;

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ success: false, error: 'Vendor record ID is required' }, { status: 400 });
    }

    const currentVendors = await readAllProcurementVendors();
    const nextList = currentVendors.filter((v) => v.id !== id);
    await writeAllProcurementVendors(nextList);

    try {
      const supabaseAdmin = getSupabaseAdmin();
      await supabaseAdmin.from('project_vendors').delete().eq('id', id);
    } catch {
      // Ignore
    }

    return NextResponse.json({ success: true, message: 'Vendor removed from project commission' });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to remove vendor';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
