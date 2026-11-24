import type { SupabaseClient } from '@supabase/supabase-js';

export interface CeoPipelineRowLike {
  id: string;
  project_name?: string | null;
  company_name?: string | null;
  sr_no?: string | null;
  status?: string | null;
  typology?: string | null;
  ticket_size?: number | null;
  project_owner?: string | null;
}

const normProjectKey = (val?: string | null) =>
  String(val || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

/**
 * Mirrors a single ceo_pipeline_projects row into public.projects so
 * Architecture, Civil/Site, Procurement, and Ctrl+K always stay in sync
 * with CEO Dashboard Matrix additions and updates.
 */
export async function syncCeoRowToProjects(
  supabaseAdmin: SupabaseClient,
  ceoRow: CeoPipelineRowLike
): Promise<{ ok: boolean; syncedId?: string; skipped?: boolean; error?: string }> {
  const title = String(ceoRow.project_name || ceoRow.company_name || '').trim();
  const company = String(ceoRow.company_name || '').trim();

  // Do not sync completely empty draft rows until a name/company is provided
  if (!title && !company) {
    return { ok: true, skipped: true };
  }

  try {
    const { data: existingList, error: fetchErr } = await supabaseAdmin
      .from('projects')
      .select('id, project_name, name, project_code, code, client_name, company_name, current_stage, typology, status, project_owner, total_budget');

    if (fetchErr) {
      return { ok: false, error: fetchErr.message };
    }

    const ceoKey = normProjectKey(ceoRow.project_name || ceoRow.company_name);
    const matched = (existingList || []).find((p: Record<string, any>) => {
      if (p.id === ceoRow.id) return true;
      const pKey = normProjectKey(p.project_name || p.name);
      return Boolean(ceoKey && pKey && ceoKey === pKey);
    });

    const resolvedName = title || String(matched?.project_name || matched?.name || 'Commission');
    const resolvedCompany = company || String(matched?.company_name || matched?.client_name || '');
    const resolvedCode = String(
      ceoRow.sr_no || ceoRow.typology || matched?.project_code || matched?.code || 'PRJ'
    ).trim();
    const resolvedStatus = String(ceoRow.status || matched?.status || 'Lead').trim();
    const now = new Date().toISOString();

    const payload = {
      project_code: resolvedCode || 'PRJ',
      code: resolvedCode || null,
      project_name: resolvedName,
      name: resolvedName,
      company_name: resolvedCompany || null,
      client_name: resolvedCompany || null,
      typology: ceoRow.typology || matched?.typology || 'Turnkey',
      status: resolvedStatus,
      current_stage:
        matched?.current_stage ||
        (resolvedStatus.toLowerCase() === 'wip'
          ? 'STAGE_04_WIP_EXECUTION'
          : 'STAGE_01_CLIENT_BRIEF'),
      total_budget: Number(ceoRow.ticket_size ?? matched?.total_budget ?? 0) || 0,
      project_owner: ceoRow.project_owner ?? matched?.project_owner ?? null,
      is_active: true,
      updated_at: now,
    };

    if (matched) {
      const { error: updErr } = await supabaseAdmin
        .from('projects')
        .update(payload)
        .eq('id', matched.id);
      if (updErr) return { ok: false, error: updErr.message };
      return { ok: true, syncedId: String(matched.id) };
    }

    const { error: insErr } = await supabaseAdmin.from('projects').insert({
      id: ceoRow.id,
      ...payload,
      created_at: now,
    });
    if (insErr) return { ok: false, error: insErr.message };
    return { ok: true, syncedId: ceoRow.id };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed syncing CEO project',
    };
  }
}

/**
 * Syncs all non-blank ceo_pipeline_projects rows into public.projects.
 */
export async function syncAllCeoProjectsToProjects(supabaseAdmin: SupabaseClient): Promise<{
  syncedCount: number;
  errors: string[];
}> {
  const { data: ceoRows, error } = await supabaseAdmin
    .from('ceo_pipeline_projects')
    .select('id, project_name, company_name, sr_no, status, typology, ticket_size, project_owner');

  if (error || !ceoRows) {
    return { syncedCount: 0, errors: [error?.message || 'Failed reading ceo_pipeline_projects'] };
  }

  let syncedCount = 0;
  const errors: string[] = [];

  for (const row of ceoRows as CeoPipelineRowLike[]) {
    const res = await syncCeoRowToProjects(supabaseAdmin, row);
    if (res.ok && !res.skipped) syncedCount++;
    else if (!res.ok && res.error) errors.push(`${row.project_name || row.id}: ${res.error}`);
  }

  return { syncedCount, errors };
}
