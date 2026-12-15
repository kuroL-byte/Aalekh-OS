import arcCatalogPublicRaw from './arcCatalogPublic.json';

export interface PublicArcCatalogItem {
  sr: number;
  itemCode: string;
  segment: string;
  majorCategory: string;
  subSection: string;
  itemName: string;
  specification: string;
  brand: string;
  unit: string;
  advanceWithWo: string;
  minBillableQty: string;
  buildUpRef: string;
}

export interface ArcScheduleItem extends PublicArcCatalogItem {
  materialCost: number;
  labourCost: number;
  equipmentCost: number;
  materialLoading: number;
  labourLoading: number;
  equipmentLoading: number;
  wastageMaterial: number;
  grossSum: number;
  overheads: number;
  profit: number;
  arcRate: number;
}

export interface ArcResourceRate {
  code: string;
  name: string;
  unit: string;
  head: string;
  rate: number;
}

export interface SearchableCatalogEntry {
  id: string;
  itemName: string;
  itemCode?: string;
  brand?: string;
  specification?: string;
  unit?: string;
  rate?: number;
  arcRate?: number;
  majorCategory?: string;
  subSection?: string;
  advanceWithWo?: string;
  minBillableQty?: string;
  buildUpRef?: string;
  isArcItem?: boolean;
}

export interface ArcBuildUpInput {
  rawMaterial: number;
  rawLabour: number;
  rawEquipment: number;
  wastagePct?: number;
  extraWastage?: number;
  extraFreight?: number;
  materialLoadingPct?: number;
  overheadsPct?: number;
  profitPct?: number;
  itemCode?: string;
}

export interface ArcBuildUpResult {
  rawMaterial: number;
  rawLabour: number;
  rawEquipment: number;
  materialLoading: number;
  labourLoading: number;
  equipmentLoading: number;
  wastageAmount: number;
  grossSum: number;
  overheads: number;
  profit: number;
  unroundedTotal: number;
  arcRate: number;
}

export interface ArcRowMatch {
  arcItem: ArcScheduleItem | null;
  confidence: 'code' | 'exact_name' | 'fuzzy' | 'none';
  score: number;
}

const typedPublicRaw = arcCatalogPublicRaw as {
  meta: { title: string; totalItems: number };
  items: PublicArcCatalogItem[];
};

export const PUBLIC_ARC_CATALOG_ITEMS: PublicArcCatalogItem[] = typedPublicRaw.items;

/**
 * Official Croda ARC Loading Basis constants (from LOADING BASIS sheet).
 * - L1 (15%) + L2 (15%) + L3 (6%) + L7 (6%) = 42% on Raw labour
 * - E6 (5%) on Raw equipment
 * - E7 (6%) + E10 (6%) + E12 (3%) = 15% on Raw labour
 * - H1 (5%) + H2 (5%) + H5 (5%) = 15% Overheads on Gross sum
 * - Profit = 18% on (Gross sum + Overheads), except E-01 = 10%
 */
export const ARC_LOADING_CONSTANTS = {
  labourLoadingOnRawLabour: 0.42,
  equipmentLoadingOnRawEquip: 0.05,
  equipmentLoadingOnRawLabour: 0.15,
  overheadsOnGrossSum: 0.15,
  defaultProfitOnGrossPlusOh: 0.18,
  e01ProfitOnGrossPlusOh: 0.1,
} as const;

const round2 = (n: number): number => Math.round((Number(n) || 0) * 100) / 100;

/**
 * Official Croda ARC rounding rule (LOADING BASIS Row R):
 * Rounded UP only:
 * - below Rs.100 -> next Rs.1
 * - below Rs.10,000 -> next Rs.10
 * - below Rs.1,00,000 -> next Rs.100
 * - >= Rs.1,00,000 -> next Rs.1,000
 */
export function roundArcRate(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  const normalized = Math.round(value * 1e6) / 1e6;
  if (normalized < 100) return Math.ceil(normalized);
  if (normalized < 10000) return Math.ceil(normalized / 10) * 10;
  if (normalized < 100000) return Math.ceil(normalized / 100) * 100;
  return Math.ceil(normalized / 1000) * 1000;
}

/**
 * Calculates the official Croda ARC built-up rate from direct Material, Labour & Equipment costs.
 */
export function calculateArcBuiltUpRate(input: ArcBuildUpInput): ArcBuildUpResult {
  const rawMaterial = Math.max(0, Number(input.rawMaterial) || 0);
  const rawLabour = Math.max(0, Number(input.rawLabour) || 0);
  const rawEquipment = Math.max(0, Number(input.rawEquipment) || 0);
  const wastagePct = Math.max(0, Number(input.wastagePct) || 0);
  const extraWastage = Math.max(0, Number(input.extraWastage) || 0);
  const extraFreight = Math.max(0, Number(input.extraFreight) || 0);
  const materialLoadingPct = Math.max(0, Number(input.materialLoadingPct) || 0);
  const overheadsPct =
    input.overheadsPct !== undefined
      ? Math.max(0, Number(input.overheadsPct) || 0)
      : ARC_LOADING_CONSTANTS.overheadsOnGrossSum;
  const defaultProfit =
    input.itemCode?.trim().toUpperCase() === 'E-01'
      ? ARC_LOADING_CONSTANTS.e01ProfitOnGrossPlusOh
      : ARC_LOADING_CONSTANTS.defaultProfitOnGrossPlusOh;
  const profitPct =
    input.profitPct !== undefined
      ? Math.max(0, Number(input.profitPct) || 0)
      : defaultProfit;

  const materialLoading = rawMaterial * materialLoadingPct + extraFreight;
  const labourLoading = rawLabour * ARC_LOADING_CONSTANTS.labourLoadingOnRawLabour;
  const equipmentLoading =
    rawEquipment * ARC_LOADING_CONSTANTS.equipmentLoadingOnRawEquip +
    rawLabour * ARC_LOADING_CONSTANTS.equipmentLoadingOnRawLabour;
  const wastageAmount = rawMaterial * (wastagePct / 100) + extraWastage;

  const grossSum =
    rawMaterial +
    rawLabour +
    rawEquipment +
    materialLoading +
    labourLoading +
    equipmentLoading +
    wastageAmount;
  const overheads = grossSum * overheadsPct;
  const profit = (grossSum + overheads) * profitPct;
  const unroundedTotal = grossSum + overheads + profit;
  const arcRate = roundArcRate(unroundedTotal);

  return {
    rawMaterial: round2(rawMaterial),
    rawLabour: round2(rawLabour),
    rawEquipment: round2(rawEquipment),
    materialLoading: round2(materialLoading),
    labourLoading: round2(labourLoading),
    equipmentLoading: round2(equipmentLoading),
    wastageAmount: round2(wastageAmount),
    grossSum: round2(grossSum),
    overheads: round2(overheads),
    profit: round2(profit),
    unroundedTotal: round2(unroundedTotal),
    arcRate,
  };
}

/**
 * Parses values such as "10 m2", "3 Point", "1 each" into numeric minimum and unit.
 */
export function parseMinBillableQty(minQtyStr?: string): { minValue: number; unit: string } | null {
  if (!minQtyStr) return null;
  const match = String(minQtyStr).trim().match(/^(\d+(?:\.\d+)?)\s*(.*)$/);
  if (!match) return null;
  const minValue = Number(match[1]);
  if (!Number.isFinite(minValue) || minValue <= 0) return null;
  return { minValue, unit: (match[2] || '').trim() };
}

function normalizeCode(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function tokenizeWords(value: string): string[] {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Smart BOQ catalog search supporting codes, acronyms/initials, 2-letter prefixes, and multi-word tokens.
 */
export function searchBoqCatalogSmart<T extends SearchableCatalogEntry>(
  catalog: T[],
  rawQuery: string,
  limit = 20,
): T[] {
  const trimmed = (rawQuery || '').trim();
  if (!trimmed) {
    return catalog.slice(0, limit);
  }

  const qLower = trimmed.toLowerCase();
  const qNorm = normalizeCode(trimmed);
  const qTokens = tokenizeWords(trimmed);

  const scored: Array<{ entry: T; score: number; index: number }> = [];

  for (let i = 0; i < catalog.length; i++) {
    const entry = catalog[i];
    const code = (entry.itemCode || '').trim();
    const codeLower = code.toLowerCase();
    const codeNorm = normalizeCode(code);
    const nameLower = (entry.itemName || '').toLowerCase();
    const specLower = (entry.specification || '').toLowerCase();
    const brandLower = (entry.brand || '').toLowerCase();
    const majorLower = (entry.majorCategory || '').toLowerCase();
    const subLower = (entry.subSection || '').toLowerCase();

    const nameWords = tokenizeWords(entry.itemName || '');
    const initials = nameWords.map((w) => w[0]).join('');
    const categoryPlusNameInitials = tokenizeWords(
      `${entry.subSection || ''} ${entry.itemName || ''}`,
    )
      .map((w) => w[0])
      .join('');

    let score = 0;

    if (codeLower && (codeLower === qLower || codeNorm === qNorm)) {
      score += 1200;
    } else if (codeLower && (codeLower.startsWith(qLower) || (qNorm.length >= 2 && codeNorm.startsWith(qNorm)))) {
      score += 850;
    } else if (qNorm.length >= 2 && codeNorm.includes(qNorm)) {
      score += 500;
    }

    if (nameLower === qLower) {
      score += 1100;
    } else if (nameLower.startsWith(qLower)) {
      score += 750;
    } else if (nameLower.includes(qLower)) {
      score += 460;
    }

    if (qTokens.length === 1 && qNorm.length >= 2) {
      if (initials.startsWith(qNorm)) {
        score += 680;
      } else if (initials.includes(qNorm)) {
        score += 520;
      } else if (categoryPlusNameInitials.includes(qNorm)) {
        score += 360;
      } else if (qNorm.length === 2) {
        const twoLetterWordHit = nameWords.some((w) => w.startsWith(qNorm));
        if (twoLetterWordHit) score += 480;
      }
    }

    if (qTokens.length > 0) {
      const haystack = `${codeLower} ${nameLower} ${specLower} ${brandLower} ${majorLower} ${subLower}`;
      const hayWords = tokenizeWords(`${entry.itemName || ''} ${entry.specification || ''} ${entry.brand || ''}`);
      let allMatched = true;
      let tokenScore = 0;

      for (const tok of qTokens) {
        if (nameWords.some((w) => w === tok)) {
          tokenScore += 160;
        } else if (nameWords.some((w) => w.startsWith(tok))) {
          tokenScore += 120;
        } else if (hayWords.some((w) => w.startsWith(tok))) {
          tokenScore += 70;
        } else if (haystack.includes(tok)) {
          tokenScore += 45;
        } else {
          allMatched = false;
        }
      }

      if (allMatched) {
        score += 220 + tokenScore;
      } else if (tokenScore > 0 && qTokens.length > 1) {
        score += Math.round(tokenScore * 0.35);
      }
    }

    if (qLower.length >= 2) {
      if (specLower.includes(qLower)) score += 200;
      if (brandLower.includes(qLower)) score += 160;
    }

    if (score > 0) {
      if (entry.isArcItem || entry.arcRate) score += 15;
      scored.push({ entry, score, index: i });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.index - b.index;
  });

  return scored.slice(0, limit).map((s) => s.entry);
}

/**
 * Matches a BOQ line row against a provided list of ARC schedule items (empty by default on locked clients).
 */
export function matchBoqRowAgainstSchedule(
  row: { itemCode?: string; itemName?: string; specification?: string; unit?: string },
  arcItems: ArcScheduleItem[],
): ArcRowMatch {
  if (!Array.isArray(arcItems) || arcItems.length === 0) {
    return { arcItem: null, confidence: 'none', score: 0 };
  }

  const rowCodeNorm = normalizeCode(row.itemCode || '');
  const rowName = (row.itemName || '').trim();
  const rowNameLower = rowName.toLowerCase();

  if (rowCodeNorm) {
    const byCode = arcItems.find((item) => normalizeCode(item.itemCode) === rowCodeNorm);
    if (byCode) {
      return { arcItem: byCode, confidence: 'code', score: 1000 };
    }
  }

  const embeddedCode = rowName.match(/^\s*([A-Za-z]-\d{1,3})\b/);
  if (embeddedCode) {
    const embNorm = normalizeCode(embeddedCode[1]);
    const byEmbedded = arcItems.find((item) => normalizeCode(item.itemCode) === embNorm);
    if (byEmbedded) {
      return { arcItem: byEmbedded, confidence: 'code', score: 950 };
    }
  }

  if (rowNameLower) {
    const exactName = arcItems.find((item) => item.itemName.trim().toLowerCase() === rowNameLower);
    if (exactName) {
      return { arcItem: exactName, confidence: 'exact_name', score: 900 };
    }
  }

  if (!rowName && !row.specification) {
    return { arcItem: null, confidence: 'none', score: 0 };
  }

  const rowTokens = new Set([
    ...tokenizeWords(row.itemName || ''),
    ...tokenizeWords(row.specification || '').slice(0, 14),
  ]);
  if (rowTokens.size === 0) {
    return { arcItem: null, confidence: 'none', score: 0 };
  }

  let bestItem: ArcScheduleItem | null = null;
  let bestScore = 0;

  for (const arc of arcItems) {
    const arcNameTokens = tokenizeWords(arc.itemName);
    const arcSpecTokens = tokenizeWords(arc.specification);
    let hits = 0;
    for (const tok of arcNameTokens) {
      if (tok.length >= 2 && rowTokens.has(tok)) hits += 2;
    }
    for (const tok of arcSpecTokens.slice(0, 14)) {
      if (tok.length >= 3 && rowTokens.has(tok)) hits += 0.5;
    }
    const overlapRatio = arcNameTokens.length > 0 ? hits / (arcNameTokens.length * 2) : 0;
    let score = Math.round(overlapRatio * 100);
    if (
      row.unit &&
      arc.unit &&
      row.unit.trim().toLowerCase() === arc.unit.trim().toLowerCase()
    ) {
      score += 15;
    }
    if (score > bestScore) {
      bestScore = score;
      bestItem = arc;
    }
  }

  if (bestItem && bestScore >= 52) {
    return { arcItem: bestItem, confidence: 'fuzzy', score: bestScore };
  }

  return { arcItem: null, confidence: 'none', score: 0 };
}

/**
 * Rate-free ARC metadata entries for safe client-side 2-letter/initials item generation.
 */
export function buildPublicArcCatalogEntries(): Array<
  SearchableCatalogEntry & {
    id: string;
    itemCode: string;
    brand: string;
    unit: string;
    specification: string;
    majorCategory: string;
    subSection: string;
    advanceWithWo: string;
    minBillableQty: string;
    buildUpRef: string;
    isArcItem: true;
  }
> {
  return PUBLIC_ARC_CATALOG_ITEMS.map((item) => ({
    id: `arc-${item.itemCode.toLowerCase()}`,
    itemCode: item.itemCode,
    itemName: item.itemName,
    brand: item.brand,
    unit: item.unit,
    specification: item.specification,
    majorCategory: item.majorCategory,
    subSection: item.subSection,
    advanceWithWo: item.advanceWithWo,
    minBillableQty: item.minBillableQty,
    buildUpRef: item.buildUpRef,
    isArcItem: true as const,
  }));
}
