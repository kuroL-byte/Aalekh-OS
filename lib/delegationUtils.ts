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
}

const DELEGATION_TAG_PREFIX = '[[DELEGATION:';
const DELEGATION_TAG_SUFFIX = ']]';

/**
 * Extracts delegation information from a leave request record.
 * Checks direct columns first, then falls back to parsing structured tags inside `reason`.
 */
export function extractDelegationInfo(record: {
  delegated_to_id?: string | null;
  delegated_to_name?: string | null;
  delegation_notes?: string | null;
  delegation_status?: string | null;
  delegated_accepted_at?: string | null;
  reason?: string | null;
}): DelegationInfo {
  // If direct column exists and is populated
  if (record.delegated_to_id || record.delegation_status) {
    return {
      delegated_to_id: record.delegated_to_id || null,
      delegated_to_name: record.delegated_to_name || 'Assigned Colleague',
      delegation_notes: record.delegation_notes || record.reason || '',
      delegation_status: record.delegation_status || 'pending',
      delegated_accepted_at: record.delegated_accepted_at || null,
    };
  }

  // Fallback: check structured tag in reason string
  const reasonStr = record.reason || '';
  const startIdx = reasonStr.indexOf(DELEGATION_TAG_PREFIX);
  if (startIdx !== -1) {
    const endIdx = reasonStr.indexOf(DELEGATION_TAG_SUFFIX, startIdx);
    if (endIdx !== -1) {
      try {
        const jsonStr = reasonStr.substring(startIdx + DELEGATION_TAG_PREFIX.length, endIdx);
        const parsed = JSON.parse(jsonStr);
        return {
          delegated_to_id: parsed.toId || null,
          delegated_to_name: parsed.toName || 'Assigned Colleague',
          delegation_notes: parsed.notes || '',
          delegation_status: parsed.status || 'pending',
          delegated_accepted_at: parsed.acceptedAt || null,
        };
      } catch (err) {
        console.warn('Failed to parse delegation tag in reason:', err);
      }
    }
  }

  return {
    delegated_to_id: null,
    delegated_to_name: null,
    delegation_notes: null,
    delegation_status: 'pending',
    delegated_accepted_at: null,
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
 * Encodes delegation metadata into the reason string as a fallback.
 */
export function formatReasonWithDelegation(
  userReason: string,
  delegation: {
    toId: string;
    toName: string;
    notes: string;
    status: 'pending' | 'accepted' | 'declined';
    acceptedAt?: string | null;
  }
): string {
  const clean = getCleanReason(userReason);
  const tag = `${DELEGATION_TAG_PREFIX}${JSON.stringify(delegation)}${DELEGATION_TAG_SUFFIX}`;
  return clean ? `${clean}\n\n${tag}` : tag;
}

