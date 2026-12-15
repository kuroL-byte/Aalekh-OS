import * as XLSX from 'xlsx';

export const BOQ_UNITS = [
  'm2',
  'm',
  'each',
  'Point',
  'RMT',
  'Sq.m',
  'Sq.ft',
  'Nos',
  'cum',
  'kg',
  'MT',
  'Bags',
  'ltr',
  'LS',
  'set',
] as const;

export function getSelectableUnits(currentUnit?: string): string[] {
  const trimmed = (currentUnit || '').trim();
  if (!trimmed || (BOQ_UNITS as readonly string[]).includes(trimmed)) {
    return [...BOQ_UNITS];
  }
  return [trimmed, ...BOQ_UNITS];
}

export interface BoqLineItemLike {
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
  rateSource?: 'manual' | 'arc' | 'arc_custom' | 'site_proposed';
  isRateHidden?: boolean;
  siteProposedBy?: string;
}

export interface BoqRevisionLike {
  id?: string;
  name?: string;
  sectionTitle?: string;
  scopeOfWork?: string;
  items: BoqLineItemLike[];
}

export interface BoqComparisonRowResult {
  id: string;
  srNo: string;
  majorCategory: string;
  subSection: string;
  itemName: string;
  specification: string;
  brand: string;
  unit: string;
  status: 'NEW' | 'INCREASED' | 'DECREASED' | 'RATE_CHANGED' | 'UNCHANGED';
  mainQty: number;
  revQty: number;
  qtyDelta: number;
  mainRate: number;
  revRate: number;
  rateDelta: number;
  mainAmount: number;
  revAmount: number;
  amountDelta: number;
}

export function isNonEmptyBoqItem(item: Partial<BoqLineItemLike>): boolean {
  return Boolean(
    (item.itemName || '').trim() ||
      (item.specification || '').trim() ||
      (item.brand || '').trim() ||
      (item.itemCode || '').trim() ||
      (Number(item.qty) || 0) > 0 ||
      (Number(item.rate) || 0) > 0,
  );
}

/**
 * Builds deterministic scoped keys using majorCategory, subSection, itemName and
 * within-section occurrence index so identical item names in different sections
 * or repeated rows in the same section do not overwrite each other.
 */
function buildScopedKeyFactory() {
  const counts = new Map<string, number>();
  return (item: BoqLineItemLike): string | null => {
    if (!isNonEmptyBoqItem(item)) return null;
    const baseName = (item.itemName || '').trim().toLowerCase();
    if (!baseName) return null;
    const major = (item.majorCategory || '').trim().toLowerCase();
    const sub = (item.subSection || '').trim().toLowerCase();
    const baseKey = `${major}||${sub}||${baseName}`;
    const idx = counts.get(baseKey) || 0;
    counts.set(baseKey, idx + 1);
    return `${baseKey}::${idx}`;
  };
}

export function computeScopedBoqComparison(
  mainRev?: BoqRevisionLike | null,
  targetRev?: BoqRevisionLike | null,
): BoqComparisonRowResult[] {
  const mainMap = new Map<string, BoqLineItemLike>();
  const nextMainKey = buildScopedKeyFactory();
  (mainRev?.items || []).forEach((item) => {
    const key = nextMainKey(item);
    if (key) mainMap.set(key, item);
  });

  const rows: BoqComparisonRowResult[] = [];
  const processedKeys = new Set<string>();
  const nextTargetKey = buildScopedKeyFactory();

  (targetRev?.items || []).forEach((tItem) => {
    if (!isNonEmptyBoqItem(tItem)) return;
    const key = nextTargetKey(tItem);
    if (key) processedKeys.add(key);
    const mItem = key ? mainMap.get(key) : undefined;

    if (!mItem) {
      const revQty = Number(tItem.qty) || 0;
      const revRate = Number(tItem.rate) || 0;
      const revAmt = revQty * revRate;
      rows.push({
        id: tItem.id,
        srNo: tItem.srNo,
        majorCategory: tItem.majorCategory,
        subSection: tItem.subSection,
        itemName: tItem.itemName,
        specification: tItem.specification,
        brand: tItem.brand,
        unit: tItem.unit,
        status: 'NEW',
        mainQty: 0,
        revQty,
        qtyDelta: revQty,
        mainRate: 0,
        revRate,
        rateDelta: revRate,
        mainAmount: 0,
        revAmount: revAmt,
        amountDelta: revAmt,
      });
    } else {
      const mQty = Number(mItem.qty) || 0;
      const rQty = Number(tItem.qty) || 0;
      const mRate = Number(mItem.rate) || 0;
      const rRate = Number(tItem.rate) || 0;
      const qDelta = Number((rQty - mQty).toFixed(4));
      const rDelta = Number((rRate - mRate).toFixed(2));
      const mAmt = mQty * mRate;
      const rAmt = rQty * rRate;
      const aDelta = rAmt - mAmt;

      let status: BoqComparisonRowResult['status'] = 'UNCHANGED';
      if (qDelta > 0) status = 'INCREASED';
      else if (qDelta < 0) status = 'DECREASED';
      else if (rDelta !== 0) status = 'RATE_CHANGED';

      rows.push({
        id: tItem.id,
        srNo: tItem.srNo,
        majorCategory: tItem.majorCategory,
        subSection: tItem.subSection,
        itemName: tItem.itemName,
        specification: tItem.specification,
        brand: tItem.brand,
        unit: tItem.unit,
        status,
        mainQty: mQty,
        revQty: rQty,
        qtyDelta: qDelta,
        mainRate: mRate,
        revRate: rRate,
        rateDelta: rDelta,
        mainAmount: mAmt,
        revAmount: rAmt,
        amountDelta: aDelta,
      });
    }
  });

  const nextMainLoopKey = buildScopedKeyFactory();
  (mainRev?.items || []).forEach((mItem) => {
    if (!isNonEmptyBoqItem(mItem)) return;
    const key = nextMainLoopKey(mItem);
    if (key && !processedKeys.has(key)) {
      const mQty = Number(mItem.qty) || 0;
      const mRate = Number(mItem.rate) || 0;
      const mAmt = mQty * mRate;
      rows.push({
        id: mItem.id,
        srNo: mItem.srNo,
        majorCategory: mItem.majorCategory,
        subSection: mItem.subSection,
        itemName: mItem.itemName,
        specification: mItem.specification,
        brand: mItem.brand,
        unit: mItem.unit,
        status: 'DECREASED',
        mainQty: mQty,
        revQty: 0,
        qtyDelta: -mQty,
        mainRate: mRate,
        revRate: mRate,
        rateDelta: 0,
        mainAmount: mAmt,
        revAmount: 0,
        amountDelta: -mAmt,
      });
    }
  });

  return rows;
}

export function parseBoqNumericCell(raw: unknown): number | '' {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : '';
  const cleaned = String(raw ?? '')
    .replace(/[₹$,\s]/g, '')
    .trim();
  if (!cleaned) return '';
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : '';
}

function readSpreadsheetWorkbook(
  input: ArrayBuffer | Uint8Array | string,
): { htmlText?: string; workbook?: XLSX.WorkBook } {
  if (typeof input === 'string') {
    if (input.includes('<table') || input.includes('<tr')) {
      return { htmlText: input };
    }
    return { workbook: XLSX.read(input, { type: 'string' }) };
  }
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const headText = new TextDecoder().decode(bytes.slice(0, 512));
  if (headText.toLowerCase().includes('<table') || headText.toLowerCase().includes('<html')) {
    return { htmlText: new TextDecoder().decode(bytes) };
  }
  return { workbook: XLSX.read(bytes, { type: 'array' }) };
}

/**
 * Returns worksheet tab names present in an uploaded .xlsx/.xls/.csv file.
 */
export function listBoqSpreadsheetSheets(input: ArrayBuffer | Uint8Array | string): string[] {
  const { htmlText, workbook } = readSpreadsheetWorkbook(input);
  if (htmlText) return ['Sheet1'];
  return workbook?.SheetNames ? [...workbook.SheetNames] : [];
}

function normalizeRowStrings(row: unknown[]): string[] {
  return row.map((cell) => String(cell ?? '').replace(/\s+/g, ' ').trim());
}

/**
 * Parses BOQ items from CSV, HTML table exports, or genuine .xlsx / .xls ArrayBuffers.
 */
export function parseBoqSpreadsheetInput(
  input: ArrayBuffer | Uint8Array | string,
  fileName = 'import.xlsx',
  targetSheetName?: string,
): BoqLineItemLike[] {
  const parsed: BoqLineItemLike[] = [];
  let currentMajor = 'A. IMPORTED BOQ WORKS';
  let currentSub = '1. IMPORTED SCHEDULE';
  const ts = Date.now();

  const { htmlText, workbook } = readSpreadsheetWorkbook(input);

  if (htmlText) {
    if (typeof DOMParser !== 'undefined') {
      const doc = new DOMParser().parseFromString(htmlText, 'text/html');
      const trs = Array.from(doc.querySelectorAll('tr'));
      trs.forEach((tr) => {
        const cells = Array.from(tr.querySelectorAll('th,td')).map((c) =>
          (c.textContent || '').replace(/\s+/g, ' ').trim(),
        );
        if (cells.length >= 2 && cells.length <= 3 && cells[0].length <= 3 && cells[1]) {
          if (/^[A-Z]$/i.test(cells[0])) currentMajor = cells[1];
          else if (/^\d+$/.test(cells[0])) currentSub = cells[1];
        } else if (cells.length >= 6) {
          const [srNo, itemName, spec, brand, qtyRaw, unit, rateRaw] = cells;
          if (
            !itemName ||
            /item description|sr\.?\s*no|grand total|scope of work/i.test(itemName) ||
            /sr\.?\s*no/i.test(srNo)
          ) {
            return;
          }
          parsed.push({
            id: `imp-${ts}-${parsed.length}`,
            srNo: srNo || `${parsed.length + 1}`,
            majorCategory: currentMajor,
            subSection: currentSub,
            itemName,
            specification: spec || '',
            brand: brand || '',
            qty: parseBoqNumericCell(qtyRaw),
            unit: unit || 'Nos',
            rate: parseBoqNumericCell(rateRaw),
          });
        }
      });
      return parsed;
    }
    return parsed;
  }

  if (!workbook) return [];

  const preferredSheetName =
    (targetSheetName && workbook.SheetNames.includes(targetSheetName) ? targetSheetName : undefined) ||
    workbook.SheetNames.find((name) => /arc rate schedule|boq/i.test(name)) ||
    workbook.SheetNames[0];
  if (!preferredSheetName) return [];

  const rows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[preferredSheetName], {
    header: 1,
    defval: '',
  });

  type SpreadsheetColMap = {
    sr?: number;
    code?: number;
    item?: number;
    spec?: number;
    brand?: number;
    qty?: number;
    unit?: number;
    rate?: number;
    advance?: number;
    minQty?: number;
  };

  // Detect column layout from header row if present
  let colMap: SpreadsheetColMap | null = null;

  for (const rawRow of rows) {
    const cells = normalizeRowStrings(rawRow);
    const nonEmpty = cells.filter(Boolean);
    if (nonEmpty.length === 0) continue;

    // Detect header row
    const joinedLower = cells.join(' | ').toLowerCase();
    if (
      !colMap &&
      (joinedLower.includes('item description') ||
        joinedLower.includes('item code') ||
        joinedLower.includes('particulars') ||
        (joinedLower.includes('description') &&
          (joinedLower.includes('unit') || joinedLower.includes('uom') || joinedLower.includes('qty'))) ||
        (joinedLower.includes('item') && joinedLower.includes('unit')))
    ) {
      const nextMap: SpreadsheetColMap = {};
      cells.forEach((cell, idx) => {
        const c = cell.toLowerCase().replace(/\./g, '').trim();
        if (c === 'sr' || c === 'sr no' || c === 's no' || c === 'sl no' || c.startsWith('sr no')) nextMap.sr = idx;
        else if (c === 'item code' || c === 'code' || c === 'arc code') nextMap.code = idx;
        else if (
          c.includes('item description') ||
          c === 'item' ||
          c === 'item name' ||
          c === 'description' ||
          c === 'particulars' ||
          c.includes('work description')
        ) {
          nextMap.item = idx;
        } else if (c.includes('specification') || c === 'spec' || c === 'specs') nextMap.spec = idx;
        else if (c.includes('brand') || c.includes('make')) nextMap.brand = idx;
        else if (c === 'qty' || c.startsWith('qty') || c.includes('quantity')) nextMap.qty = idx;
        else if (c === 'unit' || c === 'uom') nextMap.unit = idx;
        else if (
          c.includes('arc rate') ||
          c.includes('unit price') ||
          c.includes('unit rate') ||
          c.includes('basic rate') ||
          c === 'rate'
        ) {
          nextMap.rate = idx;
        } else if (c.includes('advance')) nextMap.advance = idx;
        else if (c.includes('min billable')) nextMap.minQty = idx;
      });
      if (nextMap.item !== undefined) {
        colMap = nextMap;
        continue;
      }
    }

    // Major category or sub-section heading detection
    if (nonEmpty.length === 1 && /^[A-Z]\.\s+/.test(nonEmpty[0])) {
      currentMajor = nonEmpty[0];
      currentSub = nonEmpty[0].replace(/^[A-Z]\.\s*/, '').trim();
      continue;
    }
    if (nonEmpty.length === 2 && /^[A-Z]$/i.test(nonEmpty[0]) && nonEmpty[1]) {
      currentMajor = nonEmpty[1];
      continue;
    }
    if (nonEmpty.length === 2 && /^\d+$/.test(nonEmpty[0]) && nonEmpty[1]) {
      currentSub = nonEmpty[1];
      continue;
    }

    if (colMap && colMap.item !== undefined) {
      const itemName = cells[colMap.item] || '';
      if (
        !itemName ||
        /grand total|scope of work|item description/i.test(itemName) ||
        /^sub\s*total/i.test(itemName)
      ) {
        continue;
      }
      const srNo = colMap.sr !== undefined && cells[colMap.sr] ? cells[colMap.sr] : `${parsed.length + 1}`;
      const itemCode = colMap.code !== undefined ? cells[colMap.code] : '';
      const specification = colMap.spec !== undefined ? cells[colMap.spec] : '';
      const brand = colMap.brand !== undefined ? cells[colMap.brand] : '';
      const qty = colMap.qty !== undefined ? parseBoqNumericCell(cells[colMap.qty]) : '';
      const unit = colMap.unit !== undefined && cells[colMap.unit] ? cells[colMap.unit] : 'Nos';
      const rate = colMap.rate !== undefined ? parseBoqNumericCell(cells[colMap.rate]) : '';
      const advanceWithWo = colMap.advance !== undefined ? cells[colMap.advance] : undefined;
      const minBillableQty = colMap.minQty !== undefined ? cells[colMap.minQty] : undefined;

      parsed.push({
        id: `imp-${ts}-${parsed.length}`,
        srNo,
        itemCode: itemCode || undefined,
        majorCategory: currentMajor,
        subSection: currentSub,
        itemName,
        specification,
        brand,
        qty,
        unit,
        rate,
        advanceWithWo: advanceWithWo || undefined,
        minBillableQty: minBillableQty || undefined,
        arcRate: typeof rate === 'number' && colMap.code !== undefined ? rate : undefined,
        rateSource: colMap.code !== undefined && typeof rate === 'number' ? 'arc' : undefined,
      });
      continue;
    }

    // Generic CSV / sheet fallback without header row
    if (nonEmpty.length >= 2) {
      const hasSr = cells.length >= 7;
      const srNo = hasSr ? cells[0] : `${parsed.length + 1}`;
      const itemName = hasSr ? cells[1] : cells[0];
      if (!itemName || /item|description|sr\.?\s*no|grand total/i.test(`${cells[0]} ${itemName}`)) {
        continue;
      }
      const spec = hasSr ? cells[2] : cells[1] || '';
      const brand = hasSr ? cells[3] : cells[2] || '';
      const qty = parseBoqNumericCell(hasSr ? cells[4] : cells[3]);
      const unit = (hasSr ? cells[5] : cells[4]) || 'Nos';
      const rate = parseBoqNumericCell(hasSr ? cells[6] : cells[5]);

      parsed.push({
        id: `imp-${ts}-${parsed.length}`,
        srNo,
        majorCategory: currentMajor,
        subSection: currentSub,
        itemName,
        specification: spec,
        brand,
        qty,
        unit,
        rate,
      });
    }
  }

  void fileName;
  return parsed;
}

export interface BoqExportHierarchyGroup {
  majorTitle: string;
  subSections: Array<{
    subTitle: string;
    items: BoqLineItemLike[];
  }>;
}

export function buildBoqXlsxWorkbook(params: {
  projectName: string;
  projectCode: string;
  revisionName: string;
  sectionTitle?: string;
  scopeOfWork?: string;
  columnHeaders: {
    srNo: string;
    itemDescription: string;
    specifications: string;
    brand: string;
    qty: string;
    unit: string;
    unitPrice: string;
    totalPrice: string;
  };
  hierarchy: BoqExportHierarchyGroup[];
  grandTotal: number;
  hidePrices?: boolean;
}): XLSX.WorkBook {
  const {
    projectName,
    revisionName,
    sectionTitle,
    scopeOfWork,
    columnHeaders,
    hierarchy,
    grandTotal,
    hidePrices = false,
  } = params;

  const aoa: Array<Array<string | number>> = [];
  aoa.push([`BOQ — ${projectName} (${revisionName})${hidePrices ? ' [PRICES HIDDEN]' : ''}`]);
  if ((scopeOfWork || '').trim()) {
    aoa.push([`Scope of Work: ${scopeOfWork}`]);
  }
  aoa.push([]);
  aoa.push([
    columnHeaders.srNo,
    'Code',
    columnHeaders.itemDescription,
    columnHeaders.specifications,
    columnHeaders.brand,
    columnHeaders.qty,
    columnHeaders.unit,
    columnHeaders.unitPrice,
    columnHeaders.totalPrice,
  ]);

  hierarchy.forEach((majorGroup, majorIdx) => {
    const headingLetter = String.fromCharCode(65 + (majorIdx % 26));
    if (majorIdx > 0) aoa.push([]);
    if ((majorGroup.majorTitle || '').trim()) {
      aoa.push([headingLetter, '', majorGroup.majorTitle]);
    }
    majorGroup.subSections.forEach((sub, subIdx) => {
      if ((sub.subTitle || '').trim()) {
        aoa.push([`${subIdx + 1}`, '', sub.subTitle]);
      }
      const filledItems = sub.items.filter((it) => isNonEmptyBoqItem(it));
      filledItems.forEach((item, rowIdx) => {
        const qtyNum = Number(item.qty) || 0;
        const rateNum = Number(item.rate) || 0;
        const excelSr = `${subIdx + 1}.${String(rowIdx + 1).padStart(2, '0')}`;
        aoa.push([
          excelSr,
          item.itemCode || '',
          item.itemName,
          item.specification,
          item.brand,
          item.qty !== '' && item.qty !== null ? qtyNum : '',
          item.unit,
          hidePrices ? '🔒 Hidden' : rateNum > 0 ? rateNum : '',
          hidePrices ? '🔒 Hidden' : qtyNum * rateNum,
        ]);
      });
    });
  });

  aoa.push([]);
  aoa.push([
    '',
    '',
    `GRAND TOTAL (${sectionTitle || 'Execution Cost'})`,
    '',
    '',
    '',
    '',
    '',
    hidePrices ? '🔒 Hidden' : grandTotal,
  ]);

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [
    { wch: 10 },
    { wch: 10 },
    { wch: 36 },
    { wch: 52 },
    { wch: 24 },
    { wch: 12 },
    { wch: 10 },
    { wch: 16 },
    { wch: 18 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'BOQ');
  return wb;
}
