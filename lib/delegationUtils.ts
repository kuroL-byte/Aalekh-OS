/**
 * Archemist Studio OS - Leave Work Delegation Utility
 * Handles delegation metadata serialization, extraction, and fallback parsing.
 */

export interface DelegationInfo {
  delegated_to_id?: string | null;
  delegated_to_name?: string | null;
  delegation_notes?: string | null;
  delegation_status?: 'pending' | 'accepted' | 'declined' | string;
  delegated_accepted_at?: string | null;
  designated_approver_id?: string | null;
  designated_approver_name?: string | null;
  designated_approved_at?: string | null;
  designated_approver_note?: string | null;
  delegation_verified?: boolean | null;
  toId?: string | null;
  toName?: string | null;
  notes?: string | null;
  status?: 'pending' | 'accepted' | 'declined' | string;
  acceptedAt?: string | null;
  approverId?: string | null;
  approverName?: string | null;
  approvedAt?: string | null;
  approverApprovedAt?: string | null;
  approverNote?: string | null;
  delegationVerified?: boolean | null;
}

export interface DelegationPayload {
  toId?: string | null;
  toName?: string | null;
  notes?: string | null;
  status?: 'pending' | 'accepted' | 'declined' | string;
  acceptedAt?: string | null;
  delegationVerified?: boolean | null;
  delegation_verified?: boolean | null;
  approverId?: string | null;
  approverName?: string | null;
  approvedAt?: string | null;
  approverApprovedAt?: string | null;
  approverNote?: string | null;
  designated_approver_id?: string | null;
  designated_approver_name?: string | null;
  designated_approved_at?: string | null;
  designated_approver_note?: string | null;
}

const DELEGATION_TAG_PREFIX = '[[DELEGATION:';
const DELEGATION_TAG_SUFFIX = ']]';

/**
 * Parses a structured `[[DELEGATION:...]]` metadata tag from a leave reason string.
 */
export function parseDelegationNotes(reasonStr?: string | null): Partial<DelegationPayload> | null {
  if (!reasonStr) return null;
  const startIdx = reasonStr.indexOf(DELEGATION_TAG_PREFIX);
  if (startIdx === -1) return null;
  const endIdx = reasonStr.indexOf(DELEGATION_TAG_SUFFIX, startIdx);
  if (endIdx === -1) return null;

  try {
    const jsonStr = reasonStr.substring(startIdx + DELEGATION_TAG_PREFIX.length, endIdx);
    const parsed = JSON.parse(jsonStr);
    return parsed && typeof parsed === 'object' ? (parsed as Partial<DelegationPayload>) : null;
  } catch (err) {
    console.warn('Failed to parse delegation tag in reason:', err);
    return null;
  }
}

/**
 * Extracts delegation & designated approver information from a leave request record.
 * Merges direct columns over fallback structured tags inside `reason`.
 */
export function extractDelegationInfo(record: {
  delegated_to_id?: string | null;
  delegated_person_id?: string | null;
  delegated_to_name?: string | null;
  delegation_notes?: string | null;
  delegation_status?: string | null;
  delegated_accepted_at?: string | null;
  designated_approver_id?: string | null;
  designated_approver_name?: string | null;
  designated_approved_at?: string | null;
  designated_approver_note?: string | null;
  delegation_verified?: boolean | null;
  reason?: string | null;
}): DelegationInfo {
  const parsed = parseDelegationNotes(record.reason) || {};

  const delegatedToId = record.delegated_to_id ?? record.delegated_person_id ?? parsed.toId ?? null;
  const delegatedToName =
    record.delegated_to_name ?? parsed.toName ?? (delegatedToId ? 'Assigned Colleague' : null);
  const delegationNotes = record.delegation_notes ?? parsed.notes ?? null;
  const delegationStatus = record.delegation_status ?? parsed.status ?? 'pending';
  const delegatedAcceptedAt = record.delegated_accepted_at ?? parsed.acceptedAt ?? null;

  const designatedApproverId =
    record.designated_approver_id ?? parsed.designated_approver_id ?? parsed.approverId ?? null;
  const designatedApproverName =
    record.designated_approver_name ?? parsed.designated_approver_name ?? parsed.approverName ?? null;
  const designatedApprovedAt =
    record.designated_approved_at ??
    parsed.designated_approved_at ??
    parsed.approverApprovedAt ??
    parsed.approvedAt ??
    null;
  const designatedApproverNote =
    record.designated_approver_note ?? parsed.designated_approver_note ?? parsed.approverNote ?? null;
  const delegationVerified =
    record.delegation_verified ?? parsed.delegation_verified ?? parsed.delegationVerified ?? false;

  return {
    delegated_to_id: delegatedToId,
    delegated_to_name: delegatedToName,
    delegation_notes: delegationNotes,
    delegation_status: delegationStatus,
    delegated_accepted_at: delegatedAcceptedAt,
    designated_approver_id: designatedApproverId,
    designated_approver_name: designatedApproverName,
    designated_approved_at: designatedApprovedAt,
    designated_approver_note: designatedApproverNote,
    delegation_verified: delegationVerified,
    toId: delegatedToId,
    toName: delegatedToName,
    notes: delegationNotes,
    status: delegationStatus,
    acceptedAt: delegatedAcceptedAt,
    approverId: designatedApproverId,
    approverName: designatedApproverName,
    approvedAt: designatedApprovedAt,
    approverApprovedAt: designatedApprovedAt,
    approverNote: designatedApproverNote,
    delegationVerified,
  };
}

/**
 * Cleans the human-readable reason text by removing the internal delegation tag if present.
 */
export function getCleanReason(reasonStr?: string | null): string {
  if (!reasonStr) return '';
  const startIdx = reasonStr.indexOf(DELEGATION_TAG_PREFIX);
  if (startIdx === -1) return reasonStr.trim();
  const endIdx = reasonStr.indexOf(DELEGATION_TAG_SUFFIX, startIdx);
  if (endIdx === -1) return reasonStr.trim();
  return (
    reasonStr.substring(0, startIdx) + reasonStr.substring(endIdx + DELEGATION_TAG_SUFFIX.length)
  ).trim();
}

/**
 * Encodes delegation and designated-approver metadata into the reason string as a fallback.
 */
export function encodeDelegationNotes(
  userReason: string | null | undefined,
  delegation: DelegationPayload
): string {
  const clean = getCleanReason(userReason);
  const normalizedPayload: DelegationPayload = {
    toId: delegation.toId ?? null,
    toName: delegation.toName ?? null,
    notes: delegation.notes ?? '',
    status: delegation.status || 'pending',
    acceptedAt: delegation.acceptedAt ?? null,
    delegationVerified: delegation.delegationVerified ?? delegation.delegation_verified ?? false,
    approverId: delegation.approverId ?? delegation.designated_approver_id ?? null,
    approverName: delegation.approverName ?? delegation.designated_approver_name ?? null,
    approverApprovedAt:
      delegation.approverApprovedAt ??
      delegation.approvedAt ??
      delegation.designated_approved_at ??
      null,
    approverNote: delegation.approverNote ?? delegation.designated_approver_note ?? null,
  };
  const tag = `${DELEGATION_TAG_PREFIX}${JSON.stringify(normalizedPayload)}${DELEGATION_TAG_SUFFIX}`;
  return clean ? `${clean}\n\n${tag}` : tag;
}

export const formatReasonWithDelegation = encodeDelegationNotes;
