export interface BoqSecurityActor {
  id?: string | null;
  email?: string | null;
  full_name?: string | null;
  department?: string | null;
  role_title?: string | null;
  designation?: string | null;
}

export type BoqRateSource = 'manual' | 'arc' | 'arc_custom' | 'site_proposed';

export interface BoqSecuredLineItem {
  id: string;
  srNo: string;
  majorId?: string;
  majorCategory: string;
  subId?: string;
  subSection: string;
  itemName: string;
  specification: string;
  brand: string;
  qty: number | '';
  unit: string;
  rate: number | '';
  itemCode?: string;
  arcRate?: number;
  advanceWithWo?: string;
  minBillableQty?: string;
  rateSource?: BoqRateSource;
  isRateHidden?: boolean;
  siteProposedBy?: string;
}

export interface BoqSecuredRevision {
  id: string;
  name: string;
  isMain?: boolean;
  status?: 'DRAFT' | 'FINALIZED' | string;
  arcAppliedAt?: string;
  items: BoqSecuredLineItem[];
}

export interface BoqSecuredProject {
  id: string;
  revisions: BoqSecuredRevision[];
}

export const HIDDEN_BOQ_PRICE_TEXT = '🔒 Hidden';

const EXECUTIVE_BOQ_EMAILS = new Set([
  'jayesh@archemist.com',
  'anagh@archemist.com',
  'rohit@archemist.com',
  'ceo@archemist.com',
  'superadmin@archemist.com',
]);

const EXECUTIVE_BOQ_NAMES = ['jayesh kulkarni', 'anagh kulkarni', 'rohit kadam', 'super admin'];

/**
 * Only CEO, Executive leadership (including Anagh, Rohit, Jayesh), Super Admin, and Procurement
 * logins may receive the monthly BOQ passkey, unlock actual BOQ/ARC prices, apply ARC rates,
 * compare rate diffs, or edit rates.
 */
export function isBoqPricingAuthorizedRole(actor?: BoqSecurityActor | null): boolean {
  if (!actor) return false;
  const dept = (actor.department || '').toLowerCase().trim();
  const role = (actor.role_title || '').toLowerCase().trim();
  const desig = (actor.designation || '').toLowerCase().trim();
  const email = (actor.email || '').toLowerCase().trim();
  const fullName = (actor.full_name || '').toLowerCase().trim();

  if (
    dept === 'ceo' ||
    dept === 'super_admin' ||
    dept === 'superadmin' ||
    dept === 'executive' ||
    dept === 'exec' ||
    dept === 'procurement'
  ) {
    return true;
  }

  if (
    role === 'ceo' ||
    role === 'super_admin' ||
    role.includes('executive') ||
    /\bexec\b/.test(role) ||
    role.includes('managing director') ||
    role.includes('founder') ||
    desig === 'ceo' ||
    desig.includes('executive') ||
    /\bexec\b/.test(desig) ||
    desig.includes('managing director') ||
    desig.includes('founder')
  ) {
    return true;
  }

  if (
    EXECUTIVE_BOQ_EMAILS.has(email) ||
    /^(anagh|jayesh|rohit)([.@]|$)/.test(email)
  ) {
    return true;
  }

  if (/\b(anagh|jayesh|rohit)\b/.test(fullName)) {
    return true;
  }

  return EXECUTIVE_BOQ_NAMES.some((n) => fullName === n || (fullName.length > 3 && fullName.includes(n)));
}

/**
 * CEO / Super Admin controls mid-month passkey rotation & custom passkey overrides.
 */
export function isBoqPasskeyRotatorRole(actor?: BoqSecurityActor | null): boolean {
  if (!actor) return false;
  const dept = (actor.department || '').toLowerCase().trim();
  const role = (actor.role_title || '').toLowerCase().trim();
  const desig = (actor.designation || '').toLowerCase().trim();
  const email = (actor.email || '').toLowerCase().trim();
  const fullName = (actor.full_name || '').toLowerCase().trim();

  return (
    dept === 'ceo' ||
    dept === 'super_admin' ||
    dept === 'superadmin' ||
    role === 'ceo' ||
    desig === 'ceo' ||
    email === 'jayesh@archemist.com' ||
    email === 'ceo@archemist.com' ||
    email === 'superadmin@archemist.com' ||
    fullName.includes('jayesh')
  );
}

/**
 * Current monthly passkey bucket in IST (`YYYY-MM`).
 */
export function getCurrentPasskeyMonth(date: Date = new Date()): string {
  const ist = new Date(date.getTime() + 330 * 60 * 1000);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function formatPasskeyMonthLabel(monthKey: string): string {
  const [yStr, mStr] = String(monthKey || '').split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m || m < 1 || m > 12) return monthKey;
  const d = new Date(Date.UTC(y, m - 1, 1));
  return d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/**
 * Pure deterministic monthly code generator for predictable month rollover + tests.
 */
export function generateMonthlyBoqPasskeyCode(monthKey: string, version = 1, entropy = ''): string {
  const cleanMonth = monthKey.replace(/[^0-9]/g, '').slice(2) || '2612';
  const seed = `${monthKey}|v${version}|${entropy}`;
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const suffix = String((hash >>> 0) % 9000 + 1000);
  return `ARC-${cleanMonth}-${suffix}`;
}

/**
 * Redacts all actual/approved/ARC pricing before sending BOQ data to unauthorized or locked viewers.
 * Preserves initial Site Engineer `site_proposed` draft rate entries only on unfinalized rows, while
 * stripping every official rate, ARC rate, suggested rate, and line pricing flag.
 */
export function sanitizeBoqProjectsForViewer<T extends BoqSecuredProject>(
  projects: T[],
  canViewActualPrices: boolean
): T[] {
  if (canViewActualPrices) {
    return projects.map((proj) => ({
      ...proj,
      revisions: (proj.revisions || []).map((rev) => ({
        ...rev,
        items: (rev.items || []).map((item) => ({
          ...item,
          isRateHidden: false,
        })),
      })),
    }));
  }

  return projects.map((proj) => ({
    ...proj,
    revisions: (proj.revisions || []).map((rev) => ({
      ...rev,
      items: (rev.items || []).map((item) => {
        const numericRate = Number(item.rate) || 0;
        const isSiteDraft =
          item.rateSource === 'site_proposed' && rev.status !== 'FINALIZED';
        const hasHiddenPrice = !isSiteDraft && (numericRate > 0 || (Number(item.arcRate) || 0) > 0);

        return {
          ...item,
          rate: isSiteDraft ? item.rate : '',
          arcRate: undefined,
          suggestedRate: undefined,
          rateSource: isSiteDraft ? 'site_proposed' : item.rateSource === 'arc' || item.rateSource === 'arc_custom' ? item.rateSource : undefined,
          isRateHidden: hasHiddenPrice,
        };
      }),
    })),
  }));
}

/**
 * Validates and merges incoming BOQ saves from Site Engineers or locked users:
 * - Allows BOQ structure creation, item edits, quantity updates, and adding a NEW initial `site_proposed` rate on unpriced rows.
 * - Preserves server-held hidden actual/ARC rates on untouched rows so Site Engineer qty edits do not wipe hidden prices.
 * - Blocks applying ARC rates (`arc`/`arc_custom`) and blocks modifying any existing saved/approved/ARC rate.
 */
export function mergeAndValidateBoqMutation<T extends BoqSecuredProject>(params: {
  existingProjects: T[];
  incomingProjects: T[];
  canEditAuthorizedPricing: boolean;
  actorName?: string;
}):
  | { ok: true; projects: T[] }
  | { ok: false; status: number; error: string } {
  const { existingProjects, incomingProjects, canEditAuthorizedPricing, actorName } = params;

  if (canEditAuthorizedPricing) {
    return { ok: true, projects: incomingProjects };
  }

  const existingItemIndex = new Map<string, { item: BoqSecuredLineItem; revStatus?: string }>();
  for (const proj of existingProjects) {
    for (const rev of proj.revisions || []) {
      for (const item of rev.items || []) {
        if (item?.id) {
          existingItemIndex.set(`${proj.id}::${rev.id}::${item.id}`, {
            item,
            revStatus: rev.status,
          });
        }
      }
    }
  }

  const mergedProjects: T[] = [];

  for (const proj of incomingProjects) {
    const existingProj = existingProjects.find((p) => p.id === proj.id);
    const mergedRevs: BoqSecuredRevision[] = [];

    for (const rev of proj.revisions || []) {
      const existingRev = existingProj?.revisions?.find((r) => r.id === rev.id);
      const mergedItems: BoqSecuredLineItem[] = [];

      for (const incomingItem of rev.items || []) {
        const key = `${proj.id}::${rev.id}::${incomingItem.id}`;
        const existingEntry = existingItemIndex.get(key);
        const existingItem = existingEntry?.item;
        const incomingRateNum =
          incomingItem.rate === '' || incomingItem.rate === null || incomingItem.rate === undefined
            ? 0
            : Number(incomingItem.rate) || 0;
        const existingRateNum = existingItem ? Number(existingItem.rate) || 0 : 0;

        // Rule 1: Only authorized unlocked personnel can apply ARC / built-up rates
        const incomingIsArc =
          incomingItem.rateSource === 'arc' || incomingItem.rateSource === 'arc_custom';
        const existingIsSameArc =
          existingItem &&
          existingItem.rateSource === incomingItem.rateSource &&
          incomingItem.isRateHidden;

        if (incomingIsArc && !existingIsSameArc) {
          return {
            ok: false,
            status: 403,
            error:
              'ARC Rate application is restricted to CEO, Executive, and Procurement logins with an unlocked Monthly Passkey.',
          };
        }

        // Rule 2: Preserve hidden existing server rates when client did not decrypt them
        if (existingItem && existingRateNum > 0) {
          const isUnchangedHiddenRow =
            Boolean(incomingItem.isRateHidden) ||
            (incomingItem.rate === '' && existingItem.rateSource !== 'site_proposed');

          if (isUnchangedHiddenRow) {
            mergedItems.push({
              ...incomingItem,
              rate: existingItem.rate,
              arcRate: existingItem.arcRate,
              rateSource: existingItem.rateSource,
              advanceWithWo: existingItem.advanceWithWo ?? incomingItem.advanceWithWo,
              minBillableQty: existingItem.minBillableQty ?? incomingItem.minBillableQty,
              isRateHidden: undefined,
            });
            continue;
          }

          const sameSiteDraftValue =
            existingItem.rateSource === 'site_proposed' && incomingRateNum === existingRateNum;
          if (!sameSiteDraftValue) {
            return {
              ok: false,
              status: 403,
              error: `Modifying saved/approved BOQ rates ("${incomingItem.itemName || 'row'}") requires CEO, Executive, or Procurement authorization with the monthly passkey.`,
            };
          }
        }

        // Rule 3: New initial rate added by Site Engineer on an unpriced item -> tag as site_proposed
        if (incomingRateNum > 0) {
          if (existingRev?.status === 'FINALIZED') {
            return {
              ok: false,
              status: 403,
              error: 'Cannot add or modify rates on a Finalized BOQ revision without authorized passkey access.',
            };
          }
          mergedItems.push({
            ...incomingItem,
            rate: incomingRateNum,
            arcRate: existingItem?.arcRate,
            rateSource: 'site_proposed',
            siteProposedBy: existingItem?.siteProposedBy || actorName || 'Site Engineer',
            isRateHidden: undefined,
          });
        } else {
          mergedItems.push({
            ...incomingItem,
            rate: '',
            arcRate: existingItem?.arcRate,
            rateSource: existingItem?.rateSource === 'arc' || existingItem?.rateSource === 'arc_custom'
              ? existingItem.rateSource
              : undefined,
            isRateHidden: undefined,
          });
        }
      }

      mergedRevs.push({
        ...rev,
        arcAppliedAt: existingRev?.arcAppliedAt,
        items: mergedItems,
      });
    }

    mergedProjects.push({
      ...proj,
      revisions: mergedRevs,
    });
  }

  return { ok: true, projects: mergedProjects };
}
