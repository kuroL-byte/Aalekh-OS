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
  delegation_verified?: boolean;
  designated_approver_id?: string | null;
  designated_approver_name?: string | null;
  designated_approved_at?: string | null;
  designated_approver_note?: string | null;
}

const DELEGATION_TAG_PREFIX = '[[DELEGATION:';
const DELEGATION_TAG_SUFFIX = ']]';

/**
 * Extracts delegation and designated approver metadata from a leave request record.
 * Reads direct columns first (including live `delegated_person_id` / `designated_approver_id`),
 * and merges structured metadata embedded inside `reason` as fallback.
 */
export function extractDelegationInfo(record: {
  delegated_person_id?: string | null;
  delegated_to_id?: string | null;
  delegated_to_name?: string | null;
  delegation_notes?: string | null;
  delegation_status?: string | null;
  delegated_accepted_at?: string | null;
  delegation_verified?: boolean | null;
  designated_approver_id?: string | null;
  designated_approved_at?: string | null;
  designated_approver_note?: string | null;
  designated_approver?: { full_name?: string | null } | null;
  delegated_person?: { full_name?: string | null } | null;
  reason?: string | null;
}): DelegationInfo {
  let parsed: Record<string, any> | null = null;
  const reasonStr = record.reason || '';
  const startIdx = reasonStr.indexOf(DELEGATION_TAG_PREFIX);
  if (startIdx !== -1) {
    const endIdx = reasonStr.indexOf(DELEGATION_TAG_SUFFIX, startIdx);
    if (endIdx !== -1) {
      try {
        const jsonStr = reasonStr.substring(startIdx + DELEGATION_TAG_PREFIX.length, endIdx);
        parsed = JSON.parse(jsonStr);
      } catch (err) {
        console.warn('Failed to parse delegation tag in reason:', err);
      }
    }
  }

  const directDelegateId = record.delegated_person_id || record.delegated_to_id || parsed?.toId || null;
  const directApproverId = record.designated_approver_id || parsed?.approverId || null;

  return {
    delegated_to_id: directDelegateId,
    delegated_to_name:
      record.delegated_person?.full_name ||
      record.delegated_to_name ||
      parsed?.toName ||
      (directDelegateId ? 'Assigned Colleague' : null),
    delegation_notes: record.delegation_notes || parsed?.notes || null,
    delegation_status: record.delegation_status || parsed?.status || 'pending',
    delegated_accepted_at: record.delegated_accepted_at || parsed?.acceptedAt || null,
    delegation_verified:
      typeof record.delegation_verified === 'boolean'
        ? record.delegation_verified
        : Boolean(parsed?.delegationVerified),
    designated_approver_id: directApproverId,
    designated_approver_name:
      record.designated_approver?.full_name ||
      parsed?.approverName ||
      null,
    designated_approved_at: record.designated_approved_at || parsed?.approverApprovedAt || null,
    designated_approver_note: record.designated_approver_note || parsed?.approverNote || null,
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
  const cleaned = (reasonStr.substring(0, startIdx) + reasonStr.substring(endIdx + DELEGATION_TAG_SUFFIX.length)).trim();
  return cleaned;
}

/**
 * Encodes delegation and designated approver metadata into the reason string as a fallback
 * for columns that may not yet exist on legacy schemas.
 */
export function formatReasonWithDelegation(
  userReason: string,
  delegation: {
    toId?: string | null;
    toName?: string | null;
    notes?: string | null;
    status: 'pending' | 'accepted' | 'declined';
    acceptedAt?: string | null;
    delegationVerified?: boolean;
    approverId?: string | null;
    approverName?: string | null;
    approverApprovedAt?: string | null;
    approverNote?: string | null;
  }
): string {
  const clean = getCleanReason(userReason);
  const tag = `${DELEGATION_TAG_PREFIX}${JSON.stringify(delegation)}${DELEGATION_TAG_SUFFIX}`;
  return clean ? `${clean}\n\n${tag}` : tag;
}

