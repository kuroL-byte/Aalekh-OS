import * as XLSX from 'xlsx';

export type NormalizedExpenseCategory = 'Material' | 'Labour' | 'Other';

export interface ParsedExpenseRow {
  rowIndex: number;
  sr_no: number;
  party_name: string;
  category: NormalizedExpenseCategory;
  description: string;
  paid_amount: number;
  remarks: string;
  isValid: boolean;
  validationError?: string;
}

export interface ParsedExpenseSheetResult {
  rows: ParsedExpenseRow[];
  totalAmount: number;
  validCount: number;
  invalidCount: number;
  detectedSheetName: string;
  warnings: string[];
}

function normalizeHeaderKey(raw: unknown): string {
  return String(raw ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export function normalizeExpenseCategory(raw: unknown): NormalizedExpenseCategory {
  const val = String(raw ?? '').trim().toLowerCase();
  if (!val) return 'Material';
  if (val.includes('labour') || val.includes('labor')) return 'Labour';
  if (val.includes('other') || val.includes('misc') || val.includes('overhead') || val.includes('service')) {
    return 'Other';
  }
  return 'Material';
}

export function parseRupeeAmount(raw: unknown): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? Number(raw.toFixed(2)) : 0;
  }
  if (raw === null || raw === undefined) return 0;
  const cleaned = String(raw).replace(/[₹$,\s]/g, '').trim();
  if (!cleaned) return 0;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? Number(parsed.toFixed(2)) : 0;
}

const SR_HEADERS = ['srno', 'sr', 'sno', 'serialno', 'no'];
const PARTY_HEADERS = ['partyname', 'party', 'vendor', 'vendorname', 'supplier'];
const CATEGORY_HEADERS = ['materiallabour', 'materialorlabour', 'category', 'type', 'material', 'labour'];
const DESCR_HEADERS = ['descr', 'description', 'particulars', 'particular', 'details', 'work'];
const AMT_HEADERS = ['paidamt', 'paidamount', 'amount', 'paid', 'amt'];
const REMARKS_HEADERS = ['remarks', 'remark', 'notes', 'note'];

function findColIndex(normalizedHeaders: string[], candidates: string[]): number {
  for (const cand of candidates) {
    const exact = normalizedHeaders.findIndex((h) => h === cand);
    if (exact !== -1) return exact;
  }
  for (const cand of candidates) {
    const partial = normalizedHeaders.findIndex((h) => h.includes(cand));
    if (partial !== -1) return partial;
  }
  return -1;
}

/**
 * Parses a standard 6-column Project Expense Excel/CSV buffer cleanly:
 * Sr. No | Party Name | Material / Labour | Descr | Paid Amt | Remarks
 */
export function parseStandardExpenseWorkbook(buffer: ArrayBuffer): ParsedExpenseSheetResult {
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheetName = wb.SheetNames[0] || 'Expenses';
  const sheet = wb.Sheets[sheetName];
  if (!sheet) {
    return {
      rows: [],
      totalAmount: 0,
      validCount: 0,
      invalidCount: 0,
      detectedSheetName: sheetName,
      warnings: ['No readable worksheet found in uploaded file.'],
    };
  }

  const rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    blankrows: false,
  });

  if (rawRows.length === 0) {
    return {
      rows: [],
      totalAmount: 0,
      validCount: 0,
      invalidCount: 0,
      detectedSheetName: sheetName,
      warnings: ['Uploaded worksheet is empty.'],
    };
  }

  let headerRowIdx = -1;
  let colMap = { sr: 0, party: 1, category: 2, descr: 3, paidAmt: 4, remarks: 5 };

  for (let i = 0; i < Math.min(15, rawRows.length); i++) {
    const normalized = (rawRows[i] || []).map(normalizeHeaderKey);
    const partyIdx = findColIndex(normalized, PARTY_HEADERS);
    const amtIdx = findColIndex(normalized, AMT_HEADERS);
    const descrIdx = findColIndex(normalized, DESCR_HEADERS);
    if (partyIdx !== -1 || amtIdx !== -1 || descrIdx !== -1) {
      headerRowIdx = i;
      const srIdx = findColIndex(normalized, SR_HEADERS);
      const catIdx = findColIndex(normalized, CATEGORY_HEADERS);
      const remIdx = findColIndex(normalized, REMARKS_HEADERS);
      colMap = {
        sr: srIdx !== -1 ? srIdx : 0,
        party: partyIdx !== -1 ? partyIdx : 1,
        category: catIdx !== -1 ? catIdx : 2,
        descr: descrIdx !== -1 ? descrIdx : 3,
        paidAmt: amtIdx !== -1 ? amtIdx : 4,
        remarks: remIdx !== -1 ? remIdx : 5,
      };
      break;
    }
  }

  const warnings: string[] = [];
  if (headerRowIdx === -1) {
    headerRowIdx = 0;
    warnings.push(
      'Standard column headers were not explicitly matched; parsed positional columns 1-6 cleanly.'
    );
  }

  const dataRows = rawRows.slice(headerRowIdx + 1);
  const parsed: ParsedExpenseRow[] = [];

  dataRows.forEach((rawRow, idx) => {
    const cells = Array.isArray(rawRow) ? rawRow : [];
    const srRaw = String(cells[colMap.sr] ?? '').trim();
    const partyName = String(cells[colMap.party] ?? '').trim();
    const categoryRaw = cells[colMap.category];
    const description = String(cells[colMap.descr] ?? '').trim();
    const paidAmount = parseRupeeAmount(cells[colMap.paidAmt]);
    const remarks = String(cells[colMap.remarks] ?? '').trim();

    // Skip blank / summary footer rows like "Total"
    const isBlankRow = !partyName && !description && paidAmount === 0 && !remarks;
    if (isBlankRow) return;
    if (
      partyName.toLowerCase() === 'total' ||
      description.toLowerCase() === 'total' ||
      srRaw.toLowerCase() === 'total'
    ) {
      return;
    }

    const parsedSr = parseInt(srRaw.replace(/[^0-9]/g, ''), 10);
    const srNo = Number.isFinite(parsedSr) && parsedSr > 0 ? parsedSr : parsed.length + 1;
    const category = normalizeExpenseCategory(categoryRaw);

    const errors: string[] = [];
    if (!partyName) errors.push('Missing Party Name');
    if (paidAmount <= 0) errors.push('Paid Amt must be > 0');

    parsed.push({
      rowIndex: headerRowIdx + idx + 2,
      sr_no: srNo,
      party_name: partyName,
      category,
      description: description || `${category} expense (${partyName || 'Vendor'})`,
      paid_amount: paidAmount,
      remarks,
      isValid: errors.length === 0,
      validationError: errors.length > 0 ? errors.join(', ') : undefined,
    });
  });

  const validCount = parsed.filter((r) => r.isValid).length;
  const invalidCount = parsed.length - validCount;
  const totalAmount = Number(
    parsed.reduce((sum, r) => sum + (Number.isFinite(r.paid_amount) ? r.paid_amount : 0), 0).toFixed(2)
  );

  return {
    rows: parsed,
    totalAmount,
    validCount,
    invalidCount,
    detectedSheetName: sheetName,
    warnings,
  };
}

/**
 * Generates and downloads the standard 6-column expense template (.xlsx)
 * with sample Material & Labour entries.
 */
export function downloadStandardExpenseTemplate(): void {
  const sampleRows = [
    {
      'Sr. No': 1,
      'Party Name': 'Shree Infra Traders',
      'Material / Labour': 'Material',
      Descr: 'UltraTech OPC 53 Cement (120 Bags) & Steel Rebar',
      'Paid Amt': 84500,
      Remarks: 'Site gate delivery chalan #408',
    },
    {
      'Sr. No': 2,
      'Party Name': 'Patil Civil Contractors',
      'Material / Labour': 'Labour',
      Descr: 'Masonry & Plastering Labour Bill - 3rd Floor',
      'Paid Amt': 42000,
      Remarks: 'Certified by Site Lead',
    },
  ];

  const ws = XLSX.utils.json_to_sheet(sampleRows, {
    header: ['Sr. No', 'Party Name', 'Material / Labour', 'Descr', 'Paid Amt', 'Remarks'],
  });
  ws['!cols'] = [
    { wch: 8 },
    { wch: 26 },
    { wch: 18 },
    { wch: 44 },
    { wch: 14 },
    { wch: 30 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Project_Expenses');
  XLSX.writeFile(wb, 'InternalTool_Expense_Template.xlsx');
}
