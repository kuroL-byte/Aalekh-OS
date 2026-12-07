import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { readCloudJson, writeCloudJson } from '@/lib/cloudStorage';
import type {
  ChatbotActionFieldPreview,
  ChatbotActionProposal,
  ChatbotActionStatus,
  ChatbotActionType,
} from '@/lib/chatbot/actionTypes';

export type {
  ChatbotActionFieldPreview,
  ChatbotActionProposal,
  ChatbotActionStatus,
  ChatbotActionType,
};

export interface StaffCandidateMatch {
  id: string;
  full_name: string;
  email: string;
  department: string | null;
  designation: string | null;
}

const PROPOSALS_FILE = 'chatbot_action_proposals.json';
export const PROPOSAL_TTL_MS = 30 * 60 * 1000; // 30 minutes
const MAX_STORED_PROPOSALS = 250;

function isExpiredIso(expiresAt: string, nowMs = Date.now()): boolean {
  const ts = Date.parse(expiresAt);
  return !Number.isFinite(ts) || ts <= nowMs;
}

function hydrateEffectiveProposalStatus(
  proposal: ChatbotActionProposal,
  nowMs = Date.now()
): ChatbotActionProposal {
  if (proposal.status === 'pending' && isExpiredIso(proposal.expiresAt, nowMs)) {
    return {
      ...proposal,
      status: 'expired',
    };
  }
  return proposal;
}

function pruneProposalsMap(
  rawMap: Record<string, ChatbotActionProposal>
): Record<string, ChatbotActionProposal> {
  const entries = Object.entries(rawMap || {})
    .filter(([, item]) => Boolean(item && item.id && item.actionType))
    .sort(([, a], [, b]) => {
      const ta = Date.parse(b.createdAt || '') || 0;
      const tb = Date.parse(a.createdAt || '') || 0;
      return ta - tb;
    })
    .slice(0, MAX_STORED_PROPOSALS);

  const pruned: Record<string, ChatbotActionProposal> = {};
  for (const [id, item] of entries) {
    pruned[id] = item;
  }
  return pruned;
}

export async function readProposalsMap(): Promise<
  Record<string, ChatbotActionProposal>
> {
  const raw = await readCloudJson<Record<string, ChatbotActionProposal>>(
    PROPOSALS_FILE,
    {}
  );
  return raw && typeof raw === 'object' ? raw : {};
}

export async function createActionProposal(input: {
  actionType: ChatbotActionType;
  title: string;
  description: string;
  userId: string;
  userName: string;
  sessionId: string;
  fields: ChatbotActionFieldPreview[];
  payload: Record<string, unknown>;
  ttlMs?: number;
}): Promise<ChatbotActionProposal> {
  const nowMs = Date.now();
  const id = `act-${randomUUID()}`;
  const proposal: ChatbotActionProposal = {
    id,
    actionType: input.actionType,
    title: input.title,
    description: input.description,
    userId: input.userId,
    userName: input.userName,
    sessionId: input.sessionId,
    status: 'pending',
    fields: input.fields,
    payload: input.payload,
    createdAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(nowMs + (input.ttlMs ?? PROPOSAL_TTL_MS)).toISOString(),
    resolvedAt: null,
    resultSummary: null,
    resultLink: null,
  };

  const currentMap = await readProposalsMap();
  currentMap[id] = proposal;
  await writeCloudJson(PROPOSALS_FILE, pruneProposalsMap(currentMap));
  return proposal;
}

export async function getActionProposal(
  proposalId: string
): Promise<ChatbotActionProposal | null> {
  if (!proposalId) return null;
  const map = await readProposalsMap();
  const raw = map[proposalId];
  return raw ? hydrateEffectiveProposalStatus(raw) : null;
}

export async function getProposalsByIds(
  proposalIds: string[]
): Promise<Record<string, ChatbotActionProposal>> {
  if (!Array.isArray(proposalIds) || proposalIds.length === 0) {
    return {};
  }
  const map = await readProposalsMap();
  const out: Record<string, ChatbotActionProposal> = {};
  const nowMs = Date.now();
  for (const id of proposalIds) {
    if (map[id]) {
      out[id] = hydrateEffectiveProposalStatus(map[id], nowMs);
    }
  }
  return out;
}

export type ProposalGuardErrorCode =
  | 'NOT_FOUND'
  | 'FORBIDDEN_USER'
  | 'SESSION_MISMATCH'
  | 'EXPIRED'
  | 'ALREADY_RESOLVED';

export interface ValidateProposalResult {
  ok: true;
  proposal: ChatbotActionProposal;
}

export interface ValidateProposalFailure {
  ok: false;
  code: ProposalGuardErrorCode;
  error: string;
  proposal: ChatbotActionProposal | null;
}

export function validatePendingProposalOwnership(
  rawProposal: ChatbotActionProposal | null,
  expectedUserId: string,
  expectedSessionId: string,
  nowMs = Date.now()
): ValidateProposalResult | ValidateProposalFailure {
  if (!rawProposal) {
    return {
      ok: false,
      code: 'NOT_FOUND',
      error: 'Action proposal was not found.',
      proposal: null,
    };
  }

  const proposal = hydrateEffectiveProposalStatus(rawProposal, nowMs);

  if (proposal.userId !== expectedUserId) {
    return {
      ok: false,
      code: 'FORBIDDEN_USER',
      error: 'Unauthorized: this action belongs to another employee.',
      proposal,
    };
  }

  if (proposal.sessionId !== expectedSessionId) {
    return {
      ok: false,
      code: 'SESSION_MISMATCH',
      error: 'Session mismatch for this action proposal.',
      proposal,
    };
  }

  if (proposal.status === 'expired') {
    return {
      ok: false,
      code: 'EXPIRED',
      error: 'This confirmation card has expired. Please ask Rohit again to create a fresh one.',
      proposal,
    };
  }

  if (proposal.status !== 'pending') {
    return {
      ok: false,
      code: 'ALREADY_RESOLVED',
      error: `This action was already ${proposal.status}.`,
      proposal,
    };
  }

  return { ok: true, proposal };
}

export async function finalizeProposalStatus(input: {
  proposalId: string;
  nextStatus: 'executed' | 'cancelled';
  resultSummary: string;
  resultLink?: string | null;
}): Promise<ChatbotActionProposal | null> {
  const map = await readProposalsMap();
  const existing = map[input.proposalId];
  if (!existing) return null;

  const updated: ChatbotActionProposal = {
    ...existing,
    status: input.nextStatus,
    resolvedAt: new Date().toISOString(),
    resultSummary: input.resultSummary,
    resultLink: input.resultLink ?? existing.resultLink ?? null,
  };
  map[input.proposalId] = updated;
  await writeCloudJson(PROPOSALS_FILE, pruneProposalsMap(map));
  return updated;
}

/**
 * Resolves a staff colleague by UUID, email, full name, or first name from `user_profiles`.
 */
export async function resolveStaffMatches(
  supabaseAdmin: SupabaseClient,
  query: string,
  excludeUserId?: string
): Promise<StaffCandidateMatch[]> {
  const clean = String(query || '').trim().toLowerCase();
  if (!clean) return [];

  const { data, error } = await supabaseAdmin
    .from('user_profiles')
    .select('id, full_name, email, department, designation, is_active')
    .order('full_name', { ascending: true });

  if (error || !Array.isArray(data)) {
    return [];
  }

  const activeProfiles = data.filter(
    (p: { id?: string; is_active?: boolean }) =>
      Boolean(p?.id) &&
      p.is_active !== false &&
      (!excludeUserId || String(p.id) !== excludeUserId)
  );

  // 1. Exact ID or email match
  const exactIdOrEmail = activeProfiles.filter(
    (p: { id?: string; email?: string }) =>
      String(p.id).toLowerCase() === clean ||
      String(p.email || '').trim().toLowerCase() === clean
  );
  if (exactIdOrEmail.length > 0) {
    return exactIdOrEmail.map(toCandidate);
  }

  // 2. Exact full_name match
  const exactName = activeProfiles.filter(
    (p: { full_name?: string }) =>
      String(p.full_name || '').trim().toLowerCase() === clean
  );
  if (exactName.length > 0) {
    return exactName.map(toCandidate);
  }

  // 3. First-name or prefix token match
  const prefixMatches = activeProfiles.filter((p: { full_name?: string }) => {
    const full = String(p.full_name || '').trim().toLowerCase();
    const tokens = full.split(/\s+/);
    return tokens[0] === clean || full.startsWith(clean);
  });
  if (prefixMatches.length > 0) {
    return prefixMatches.map(toCandidate);
  }

  // 4. Substring fallback across name or email
  return activeProfiles
    .filter((p: { full_name?: string; email?: string }) => {
      const full = String(p.full_name || '').toLowerCase();
      const email = String(p.email || '').toLowerCase();
      return full.includes(clean) || email.includes(clean);
    })
    .slice(0, 5)
    .map(toCandidate);
}

function toCandidate(p: {
  id: string;
  full_name?: string | null;
  email?: string | null;
  department?: string | null;
  designation?: string | null;
}): StaffCandidateMatch {
  return {
    id: String(p.id),
    full_name: String(p.full_name || p.email || 'Studio Member'),
    email: String(p.email || ''),
    department: p.department ? String(p.department) : null,
    designation: p.designation ? String(p.designation) : null,
  };
}
