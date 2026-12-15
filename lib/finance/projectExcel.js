import * as XLSX from 'xlsx';
import { DEFAULT_FINANCE_WORKBOOKS, DEFAULT_PROJECT_DATA } from './financeData';

function normalizeHeader(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export function parseNumericCell(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : 0;
  }
  if (value === null || value === undefined || value === '') {
    return 0;
  }
  const cleaned = String(value).replace(/[₹$,\s]/g, '').trim();
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function parseCategoryAmountRows(
  rows,
  { sheetName = 'Sheet1', sheetIdx = 0, parseNumericCell: numericParser = parseNumericCell, isIncome = false }
) {
  if (!rows || rows.length < 2) return null;

  const headerRowIdx = rows.findIndex((row) => {
    const headers = row.map(normalizeHeader);
    const hasCategory = headers.some((h) =>
      ['category', 'type', 'particular', 'particulars', 'head', 'description'].some((k) => h.includes(k))
    );
    const hasAmount = headers.some((h) =>
      ['amt', 'totalamount', 'amount', 'cost', 'value', 'total', 'netamount', 'income', 'expense'].some((k) =>
        h.includes(k)
      )
    );
    return hasCategory && hasAmount;
  });

  if (headerRowIdx === -1) return null;

  const headers = rows[headerRowIdx].map(normalizeHeader);
  const categoryIdx = headers.findIndex((h) =>
    ['category', 'type', 'particular', 'particulars', 'head', 'description'].some((k) => h.includes(k))
  );

  const candidateAmountIndices = headers
    .map((header, idx) => ({ header, idx }))
    .filter(({ header }) =>
      ['amt', 'amount', 'totalamount', 'cost', 'value', 'netamount', 'income', 'expense', 'total'].some((k) =>
        header.includes(k)
      )
    )
    .map((item) => item.idx);

  const projectIdx = headers.findIndex((h) =>
    ['project', 'projectname', 'projecttitle'].includes(h)
  );

  const projectsByName = new Map();
  const isSheetIncome =
    isIncome ||
    sheetName.toLowerCase().includes('income') ||
    sheetName.toLowerCase().includes('receipt');
  const defaultProjectName = sheetName.replace(/income|expenses?|receipts?/gi, '').trim() || sheetName;

  rows.slice(headerRowIdx + 1).forEach((row) => {
    const rowProjectName = projectIdx === -1 ? '' : String(row[projectIdx] ?? '').trim();
    const projectName = rowProjectName || defaultProjectName;

    // Pick first positive candidate amount (prefers Amt, falls back to Total Amount)
    let amount = 0;
    for (const idx of candidateAmountIndices) {
      const val = numericParser(row[idx]);
      if (val > 0) {
        amount = val;
        break;
      }
    }

    if (amount === 0) return;

    const rawCategory = String(row[categoryIdx] ?? '').toLowerCase().trim();
    if (!rawCategory || rawCategory === 'total') return;

    if (!projectsByName.has(projectName)) {
      projectsByName.set(projectName, {
        income: 0,
        expense: 0,
        material: 0,
        labour: 0,
        other: 0,
        transactions: 0,
      });
    }

    const projectData = projectsByName.get(projectName);
    projectData.transactions += 1;

    // Classify into Income, Material, Labour, or Overhead/Other
    if (
      isSheetIncome ||
      rawCategory.includes('income') ||
      rawCategory.includes('revenue') ||
      rawCategory.includes('receipt') ||
      rawCategory.includes('billing') ||
      rawCategory.includes('client')
    ) {
      projectData.income += amount;
    } else if (rawCategory.includes('material')) {
      projectData.material += amount;
    } else if (rawCategory.includes('labour') || rawCategory.includes('labor')) {
      projectData.labour += amount;
    } else {
      projectData.other += amount;
    }
  });

  return [...projectsByName].map(([name, data], idx) => {
    // "expense" includes material + labour + overhead/other expenses
    const totalExpense = data.material + data.labour + data.other;
    let projectCode = `PRJ-${String(sheetIdx * 10 + idx + 1).padStart(2, '0')}`;
    const lowerName = name.toLowerCase();
    if (lowerName.includes('croda')) projectCode = 'PRJ-CRODA';
    else if (lowerName.includes('keni')) projectCode = 'PRJ-KENI';
    else if (lowerName.includes('shelly')) projectCode = 'PRJ-SHELLY';

    return {
      id: `prj-xl-${name.toLowerCase().replace(/[^a-z0-9]/g, '-')}`,
      code: projectCode,
      name,
      income: Number(data.income.toFixed(2)),
      material: Number(data.material.toFixed(2)),
      labour: Number(data.labour.toFixed(2)),
      otherExpense: Number(data.other.toFixed(2)),
      expense: Number(totalExpense.toFixed(2)),
      hasIncomeData: data.income > 0,
      totalTransactions: data.transactions,
      paymentStatus: 'Active',
    };
  });
}

export function mergeProjectFinancialLists(baseList = [], incomingList = []) {
  const byKey = new Map();

  const getMergeKey = (p) => {
    const code = String(p.code || '').toLowerCase().trim();
    if (code && code.startsWith('prj-')) return code;
    return String(p.name || p.id || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  };

  for (const item of baseList) {
    const key = getMergeKey(item);
    byKey.set(key, { ...item });
  }

  for (const inc of incomingList) {
    const key = getMergeKey(inc);
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, { ...inc });
    } else {
      const material = inc.material > 0 ? inc.material : existing.material;
      const labour = inc.labour > 0 ? inc.labour : existing.labour;
      const otherExpense =
        (inc.otherExpense || 0) > 0 ? inc.otherExpense : existing.otherExpense || 0;
      const income = inc.income > 0 ? inc.income : existing.income;
      byKey.set(key, {
        ...existing,
        ...inc,
        id: existing.id || inc.id,
        code: existing.code || inc.code,
        name: existing.name || inc.name,
        income: Number(income.toFixed(2)),
        material: Number(material.toFixed(2)),
        labour: Number(labour.toFixed(2)),
        otherExpense: Number(otherExpense.toFixed(2)),
        expense: Number((material + labour + otherExpense).toFixed(2)),
        hasIncomeData: income > 0,
        totalTransactions: (existing.totalTransactions || 0) + (inc.totalTransactions || 0),
      });
    }
  }

  return Array.from(byKey.values());
}

export function parseExcelWorkbookBuffer(
  arrayBuffer,
  { fileName = '', fallbackProjectName = '', isIncome = false } = {}
) {
  const wb = XLSX.read(arrayBuffer, { type: 'array' });
  let parsedProjects = [];

  const fileSuggestsIncome =
    isIncome ||
    fileName.toLowerCase().includes('income') ||
    fileName.toLowerCase().includes('receipt');

  wb.SheetNames.forEach((sheetName, sheetIdx) => {
    const sheet = wb.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
    const effectiveSheetName =
      sheetName.toLowerCase() === 'data' && fallbackProjectName ? fallbackProjectName : sheetName;
    const result = parseCategoryAmountRows(rows, {
      sheetName: effectiveSheetName,
      sheetIdx,
      parseNumericCell,
      isIncome: fileSuggestsIncome,
    });

    if (result && result.length > 0) {
      parsedProjects = mergeProjectFinancialLists(parsedProjects, result);
    }
  });

  return parsedProjects;
}

/**
 * Loads the 5 Excel workbooks served statically from `/data/finance/<filename>.xlsx`
 */
export async function loadDefaultFinanceProjects(fallbackDefaults = DEFAULT_PROJECT_DATA) {
  let aggregated = [];

  for (const wbDef of DEFAULT_FINANCE_WORKBOOKS) {
    try {
      const res = await fetch(wbDef.url);
      if (!res.ok) continue;
      const buffer = await res.arrayBuffer();
      const parsed = parseExcelWorkbookBuffer(buffer, {
        fileName: wbDef.url,
        fallbackProjectName: wbDef.projectName,
        isIncome: wbDef.isIncome,
      });
      if (parsed.length > 0) {
        aggregated = mergeProjectFinancialLists(aggregated, parsed);
      }
    } catch (err) {
      console.warn(`[projectExcel] Failed to load ${wbDef.url}:`, err);
    }
  }

  if (aggregated.length === 0) {
    return fallbackDefaults;
  }

  return mergeProjectFinancialLists(fallbackDefaults, aggregated);
}

/**
 * Parses a live user-uploaded `.xlsx`, `.xls`, or `.csv` workbook (global multi-project mode)
 */
export async function parseUploadedProjectsExcel(file) {
  const buffer = await file.arrayBuffer();
  return parseExcelWorkbookBuffer(buffer, {
    fileName: file.name,
    fallbackProjectName: file.name.replace(/\.(xlsx|xls|csv)$/i, ''),
    isIncome: file.name.toLowerCase().includes('income') || file.name.toLowerCase().includes('receipt'),
  });
}

function formatExcelCellDate(val) {
  if (val === null || val === undefined || val === '') return '';
  if (typeof val === 'number' && Number.isFinite(val) && val > 25000 && val < 75000) {
    const utcMs = Math.round((val - 25569) * 86400 * 1000);
    return new Date(utcMs).toISOString().slice(0, 10);
  }
  return String(val).trim();
}

function hasNumericCellValue(val) {
  return val !== null && val !== undefined && String(val).trim() !== '';
}

/**
 * Splits an expense amount across Material, Labour, and Overhead based on description/category text.
 * Supports `[Material + Labour]` composite tags (split 50/50 cleanly).
 */
export function splitExpenseAmountByCategory(text, amount) {
  const amt = Number(amount) || 0;
  const s = String(text || '').toLowerCase();
  const hasMat = s.includes('material') || s.includes('supply');
  const hasLab = s.includes('labour') || s.includes('labor') || s.includes('wages');

  if (hasMat && hasLab) {
    return { material: amt * 0.5, labour: amt * 0.5, other: 0 };
  }
  if (hasLab) {
    return { material: 0, labour: amt, other: 0 };
  }
  if (hasMat) {
    return { material: amt, labour: 0, other: 0 };
  }
  return { material: 0, labour: 0, other: amt };
}

/**
 * Automatically parses a single `.xlsx`, `.xls`, or `.csv` workbook for a project and classifies
 * each section / tab / row into Income vs Expense in a single pass.
 * Supports combined Work / Vendor Details + PROJECT INCOME REGISTER files as well as standalone sheets.
 */
export async function parseProjectExcelAuto(file, { projectName = '' } = {}) {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const incomeRows = [];
  const expenseRows = [];

  const fileNameLower = String(file?.name || '').toLowerCase();
  const fileDefaultKind =
    fileNameLower.includes('income') ||
    fileNameLower.includes('receipt') ||
    fileNameLower.includes('billing')
      ? 'income'
      : fileNameLower.includes('expense') ||
          fileNameLower.includes('vendor') ||
          fileNameLower.includes('payout') ||
          fileNameLower.includes('loi')
        ? 'expense'
        : 'unknown';

  let totalIncome = 0;
  let totalInvoiced = 0;
  let totalPendingIncome = 0;
  let totalMaterial = 0;
  let totalLabour = 0;
  let totalOtherExpense = 0;
  let totalLoiAmt = 0;
  let totalPiBillAmt = 0;
  let totalPaidAmt = 0;
  let totalGst = 0;
  let totalTds = 0;
  let totalPiBalAmt = 0;
  let totalLoiBalAmt = 0;

  wb.SheetNames.forEach((sheetName) => {
    const sheet = wb.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
    if (!rows || rows.length < 2) return;

    const findHeaderCol = (headers, exactKeys = [], includeKeys = []) => {
      for (const ek of exactKeys) {
        const idx = headers.findIndex((h) => h === ek);
        if (idx !== -1) return idx;
      }
      for (const ik of includeKeys) {
        const idx = headers.findIndex((h) => h.includes(ik));
        if (idx !== -1) return idx;
      }
      return -1;
    };

    const detectColumns = (headerRow) => {
      const headers = headerRow.map(normalizeHeader);
      const vendorIdx = findHeaderCol(
        headers,
        ['vendorname', 'vendor', 'vendorpayee', 'supplier', 'party', 'clientcustomer', 'client', 'customer'],
        ['vendor', 'supplier', 'client', 'party']
      );
      const poDateIdx = findHeaderCol(
        headers,
        ['podate', 'date', 'txdate', 'invoicedate', 'billdate'],
        ['podate', 'date']
      );
      const workDescIdx = findHeaderCol(
        headers,
        [
          'workitemdescription',
          'workdescription',
          'itemdescription',
          'expensedescription',
          'incomedescription',
          'description',
          'particular',
          'particulars',
        ],
        ['workitem', 'description', 'particular']
      );
      const categoryIdx = findHeaderCol(
        headers,
        ['category', 'type', 'costhead', 'head'],
        ['category', 'costhead']
      );
      const loiAmtIdx = findHeaderCol(
        headers,
        ['loiamt', 'loiamount', 'loivalue', 'poamt', 'poamount'],
        ['loiamt', 'loiamount']
      );
      const amtBeforeGstIdx = findHeaderCol(
        headers,
        ['amountbeforegst', 'beforegst', 'taxablevalue', 'taxableamount', 'baseamount'],
        ['beforegst']
      );
      const invoiceTotalIdx = findHeaderCol(
        headers,
        ['invoicetotal', 'invoiceamount', 'grandtotal'],
        ['invoicetotal']
      );
      const piBillAmtIdx = findHeaderCol(
        headers,
        ['pibillamt', 'billamt', 'piamt', 'invoiceamt', 'invoicetotal', 'amountbeforegst'],
        ['pibill', 'billamt']
      );
      const paidAmtIdx = findHeaderCol(
        headers,
        ['paidamt', 'amountpaid', 'paidamount', 'amountreceived', 'receivedamt', 'paid'],
        ['paidamt', 'amountpaid', 'amountreceived']
      );
      const gstPctIdx = headerRow.findIndex((rawH, i) => {
        const rawStr = String(rawH ?? '').toLowerCase();
        const norm = headers[i];
        return (
          (rawStr.includes('%') && (norm.includes('gst') || norm.includes('tax'))) ||
          ['gstpercentage', 'gstrate', 'gstpercent', 'taxrate', 'taxpercentage'].includes(norm) ||
          ['gstpercent', 'gstrate', 'taxrate'].some((k) => norm.includes(k))
        );
      });
      const gstIdx = (() => {
        const exact = headers.findIndex(
          (h, i) => i !== gstPctIdx && ['gst', 'gstamt', 'gstamount', 'tax'].includes(h)
        );
        if (exact !== -1) return exact;
        return headers.findIndex(
          (h, i) =>
            i !== gstPctIdx &&
            !h.includes('beforegst') &&
            ['gstamt', 'gstamount', 'gst', 'tax'].some((k) => h.includes(k))
        );
      })();
      const tdsIdx = findHeaderCol(headers, ['tds', 'tdsamt', 'tdsamount'], ['tds']);
      const remarksIdx = findHeaderCol(
        headers,
        ['remarks', 'remark', 'note', 'notes', 'receiptmode', 'paymentmode'],
        ['remark', 'note']
      );
      const piBalAmtIdx = findHeaderCol(
        headers,
        ['pibalamt', 'pibalance', 'billbalance', 'outstanding'],
        ['pibal', 'outstanding']
      );
      const loiBalAmtIdx = findHeaderCol(headers, ['loibalamt', 'loibalance', 'pobalance'], ['loibal']);

      const isIncomeRegister =
        headers.includes('incomedescription') ||
        headers.includes('invoiceno') ||
        headers.includes('amountreceived') ||
        headers.includes('amountbeforegst') ||
        headers.includes('receiptstatus');

      const isWorkVendorFormat =
        !isIncomeRegister &&
        (loiAmtIdx !== -1 ||
          piBillAmtIdx !== -1 ||
          paidAmtIdx !== -1 ||
          piBalAmtIdx !== -1 ||
          loiBalAmtIdx !== -1);

      const detectedSection = isIncomeRegister
        ? 'income'
        : isWorkVendorFormat || headers.includes('expensedescription')
          ? 'expense'
          : 'unknown';

      const genericAmtIdx = headers.findIndex(
        (h) =>
          !h.includes('loi') &&
          !h.includes('bal') &&
          !h.includes('pi') &&
          !h.includes('gst') &&
          !h.includes('tds') &&
          ['amt', 'amount', 'cost', 'value'].some((k) => h.includes(k))
      );
      const genericTotalIdx = headers.findIndex(
        (h) =>
          !h.includes('loi') &&
          !h.includes('bal') &&
          ['totalamount', 'netamount', 'totalexpense', 'invoicetotal', 'subtotal', 'total'].some((k) =>
            h.includes(k)
          )
      );

      return {
        headers,
        poDateIdx,
        vendorIdx,
        workDescIdx,
        categoryIdx: categoryIdx !== -1 ? categoryIdx : workDescIdx,
        loiAmtIdx,
        amtBeforeGstIdx,
        invoiceTotalIdx,
        piBillAmtIdx,
        paidAmtIdx,
        gstPctIdx,
        gstIdx,
        tdsIdx,
        remarksIdx,
        piBalAmtIdx,
        loiBalAmtIdx,
        genericAmtIdx,
        genericTotalIdx,
        isIncomeRegister,
        isWorkVendorFormat,
        detectedSection,
      };
    };

    const isHeaderRow = (row) => {
      const h = row.map(normalizeHeader);
      const hasWorkCols =
        h.includes('vendorname') ||
        h.includes('podate') ||
        h.includes('loiamt') ||
        h.includes('pibillamt') ||
        h.includes('paidamt') ||
        h.includes('amountreceived') ||
        h.includes('amountbeforegst');
      const hasGenericAmount = h.some((cell) =>
        ['paidamt', 'pibillamt', 'loiamt', 'amountreceived', 'amt', 'amount', 'totalamount', 'invoicetotal'].some((k) =>
          cell.includes(k)
        )
      );
      const nonEmptyCount = h.filter(Boolean).length;
      return nonEmptyCount >= 3 && (hasWorkCols || hasGenericAmount);
    };

    const lowerSheetName = String(sheetName || '').toLowerCase();
    let currentSection = lowerSheetName.includes('income') || lowerSheetName.includes('receipt')
      ? 'income'
      : lowerSheetName.includes('expense') || lowerSheetName.includes('vendor')
        ? 'expense'
        : fileDefaultKind;
    let cols = null;

    rows.forEach((row, rIdx) => {
      const joinedLower = row.map((c) => String(c ?? '').toLowerCase().trim()).filter(Boolean).join(' ');
      if (!joinedLower) return;

      // Tier 1: Vertical section banners
      if (
        joinedLower.includes('project income register') ||
        joinedLower === 'income register' ||
        joinedLower.includes('client billing')
      ) {
        currentSection = 'income';
        cols = null;
        return;
      }
      if (
        joinedLower.includes('work / vendor details') ||
        joinedLower.includes('project expense register') ||
        joinedLower === 'expense register' ||
        joinedLower.includes('vendor payments')
      ) {
        currentSection = 'expense';
        cols = null;
        return;
      }

      // Tier 2: Header detection & column signature
      if (isHeaderRow(row)) {
        cols = detectColumns(row);
        if (cols.detectedSection !== 'unknown') {
          currentSection = cols.detectedSection;
        }
        return;
      }

      if (!cols) return;

      const firstCellLower = String(row[0] ?? '').toLowerCase().trim();
      const rawVendor = cols.vendorIdx !== -1 ? String(row[cols.vendorIdx] ?? '').trim() : '';
      const rawWorkDesc = cols.workDescIdx !== -1 ? String(row[cols.workDescIdx] ?? '').trim() : '';
      const rawCategory = cols.categoryIdx !== -1 ? String(row[cols.categoryIdx] ?? '').trim() : rawWorkDesc;
      const lowerVendor = rawVendor.toLowerCase();
      const lowerWork = rawWorkDesc.toLowerCase();
      const lowerCat = rawCategory.toLowerCase();

      // Skip Total rows and policy formula note rows
      if (
        firstCellLower === 'total' ||
        firstCellLower.startsWith('grand total') ||
        firstCellLower.startsWith('sub total') ||
        firstCellLower.startsWith('subtotal') ||
        lowerCat === 'total' ||
        lowerVendor === 'total' ||
        lowerWork === 'total' ||
        lowerVendor.startsWith('grand total') ||
        lowerWork.startsWith('grand total') ||
        joinedLower.includes('pi bal amt =') ||
        joinedLower.includes('outstanding =')
      ) {
        return;
      }

      // Tier 3 & 4: Resolve row kind (income vs expense, defaulting to expense when generic)
      let rowKind = currentSection;
      if (rowKind === 'unknown') {
        const textSignals = `${lowerCat} ${lowerWork} ${lowerVendor}`;
        if (
          textSignals.includes('income') ||
          textSignals.includes('revenue') ||
          textSignals.includes('receipt') ||
          textSignals.includes('billing') ||
          textSignals.includes('client advance')
        ) {
          rowKind = 'income';
        } else {
          rowKind = 'expense';
        }
      }

      let loiAmt = 0;
      let piBillAmt = 0;
      let paidAmt = 0;
      const rawGstPctCell = cols.gstPctIdx !== -1 ? row[cols.gstPctIdx] : '';
      const gstPct =
        rawGstPctCell !== '' && rawGstPctCell !== null && rawGstPctCell !== undefined
          ? parseNumericCell(String(rawGstPctCell).replace(/%/g, ''))
          : 0;
      let gstAmt = cols.gstIdx !== -1 ? parseNumericCell(row[cols.gstIdx]) : 0;
      let tdsAmt = cols.tdsIdx !== -1 ? parseNumericCell(row[cols.tdsIdx]) : 0;
      let piBalAmt = 0;
      let loiBalAmt = 0;
      let effectiveAmt = 0;

      const rawGenericAmt = cols.genericAmtIdx !== -1 ? parseNumericCell(row[cols.genericAmtIdx]) : 0;
      const rawGenericTotal = cols.genericTotalIdx !== -1 ? parseNumericCell(row[cols.genericTotalIdx]) : 0;
      const fallbackAmt = rawGenericAmt > 0 ? rawGenericAmt : rawGenericTotal;

      if (cols.isIncomeRegister) {
        const beforeGstAmt = cols.amtBeforeGstIdx !== -1 ? parseNumericCell(row[cols.amtBeforeGstIdx]) : 0;
        if (gstAmt === 0 && gstPct > 0 && beforeGstAmt > 0) {
          gstAmt = Number(((beforeGstAmt * gstPct) / 100).toFixed(2));
        }
        const invoiceTotalCell =
          cols.invoiceTotalIdx !== -1 && hasNumericCellValue(row[cols.invoiceTotalIdx])
            ? parseNumericCell(row[cols.invoiceTotalIdx])
            : beforeGstAmt + gstAmt;
        const receivedCell = cols.paidAmtIdx !== -1 ? parseNumericCell(row[cols.paidAmtIdx]) : 0;
        const outstandingCell =
          cols.piBalAmtIdx !== -1 && hasNumericCellValue(row[cols.piBalAmtIdx])
            ? parseNumericCell(row[cols.piBalAmtIdx])
            : Math.max(0, invoiceTotalCell - receivedCell);

        piBillAmt = invoiceTotalCell;
        paidAmt = receivedCell;
        piBalAmt = outstandingCell;
        effectiveAmt = paidAmt;
      } else {
        loiAmt = cols.loiAmtIdx !== -1 ? parseNumericCell(row[cols.loiAmtIdx]) : 0;
        piBillAmt = cols.piBillAmtIdx !== -1 ? parseNumericCell(row[cols.piBillAmtIdx]) : 0;
        paidAmt = cols.paidAmtIdx !== -1 ? parseNumericCell(row[cols.paidAmtIdx]) : 0;
        const gstBase = piBillAmt > 0 ? piBillAmt : paidAmt > 0 ? paidAmt : fallbackAmt;
        if (gstAmt === 0 && gstPct > 0 && gstBase > 0) {
          gstAmt = Number(((gstBase * gstPct) / 100).toFixed(2));
          if (!cols.isWorkVendorFormat && rawGenericAmt > 0 && rawGenericTotal === 0) {
            paidAmt = Number((rawGenericAmt + gstAmt).toFixed(2));
          }
        }
        piBalAmt =
          cols.piBalAmtIdx !== -1 && hasNumericCellValue(row[cols.piBalAmtIdx])
            ? parseNumericCell(row[cols.piBalAmtIdx])
            : piBillAmt > 0
              ? Math.max(0, piBillAmt + gstAmt - tdsAmt - paidAmt)
              : 0;
        loiBalAmt =
          cols.loiBalAmtIdx !== -1 && hasNumericCellValue(row[cols.loiBalAmtIdx])
            ? parseNumericCell(row[cols.loiBalAmtIdx])
            : loiAmt > 0
              ? Math.max(0, loiAmt - paidAmt)
              : 0;

        effectiveAmt = cols.isWorkVendorFormat
          ? rowKind === 'income'
            ? paidAmt > 0
              ? paidAmt
              : piBillAmt
            : paidAmt
          : paidAmt > 0
            ? paidAmt
            : fallbackAmt;
      }

      const hasAnyValue =
        loiAmt > 0 ||
        piBillAmt > 0 ||
        paidAmt > 0 ||
        gstAmt > 0 ||
        tdsAmt > 0 ||
        piBalAmt > 0 ||
        loiBalAmt > 0 ||
        fallbackAmt > 0;
      if (!hasAnyValue) return;

      let derivedStatus = 'Active';
      if (rowKind === 'income') {
        if (paidAmt > 0 && piBalAmt <= 0) derivedStatus = 'Received';
        else if (paidAmt > 0 && piBalAmt > 0) derivedStatus = 'Partially Received';
        else if (piBillAmt > 0) derivedStatus = 'Pending';

        totalIncome += effectiveAmt;
        totalInvoiced += piBillAmt > 0 ? piBillAmt : effectiveAmt;
        totalPendingIncome += piBalAmt;

        incomeRows.push({
          id: `xl-income-${Date.now()}-${rIdx}`,
          project_name: projectName || sheetName,
          date: cols.poDateIdx !== -1 ? formatExcelCellDate(row[cols.poDateIdx]) : '',
          vendor: rawVendor,
          work_description: rawWorkDesc || rawCategory,
          category: rawCategory || rawWorkDesc || 'Income',
          loi_amt: Number(loiAmt.toFixed(2)),
          pi_bill_amt: Number((piBillAmt > 0 ? piBillAmt : effectiveAmt).toFixed(2)),
          paid_amt: Number(paidAmt.toFixed(2)),
          gst: Number(gstAmt.toFixed(2)),
          tds: Number(tdsAmt.toFixed(2)),
          pi_bal_amt: Number(piBalAmt.toFixed(2)),
          loi_bal_amt: Number(loiBalAmt.toFixed(2)),
          amount: Number(effectiveAmt.toFixed(2)),
          total_amount: Number((piBillAmt > 0 ? piBillAmt : effectiveAmt).toFixed(2)),
          status: derivedStatus,
          remarks: cols.remarksIdx !== -1 ? String(row[cols.remarksIdx] ?? '').trim() : '',
        });
      } else {
        const classifySource = `${lowerCat} ${lowerWork}`.trim();
        const split = splitExpenseAmountByCategory(classifySource, effectiveAmt);
        totalMaterial += split.material;
        totalLabour += split.labour;
        totalOtherExpense += split.other;

        totalLoiAmt += loiAmt;
        totalPiBillAmt += piBillAmt;
        totalPaidAmt += paidAmt;
        totalGst += gstAmt;
        totalTds += tdsAmt;
        totalPiBalAmt += piBalAmt;
        totalLoiBalAmt += loiBalAmt;

        if (cols.isWorkVendorFormat) {
          if (paidAmt > 0 && piBalAmt <= 0) derivedStatus = 'Paid';
          else if (paidAmt > 0 && piBalAmt > 0) derivedStatus = 'Partial';
          else if (piBillAmt > 0) derivedStatus = 'Billed (Unpaid)';
          else if (loiAmt > 0) derivedStatus = 'LOI Committed';
        }

        expenseRows.push({
          id: `xl-expense-${Date.now()}-${rIdx}`,
          project_name: projectName || sheetName,
          date: cols.poDateIdx !== -1 ? formatExcelCellDate(row[cols.poDateIdx]) : '',
          vendor: rawVendor,
          work_description: rawWorkDesc || rawCategory,
          category: rawCategory || rawWorkDesc || 'Work / Vendor',
          loi_amt: Number(loiAmt.toFixed(2)),
          pi_bill_amt: Number(piBillAmt.toFixed(2)),
          paid_amt: Number(paidAmt.toFixed(2)),
          gst: Number(gstAmt.toFixed(2)),
          tds: Number(tdsAmt.toFixed(2)),
          pi_bal_amt: Number(piBalAmt.toFixed(2)),
          loi_bal_amt: Number(loiBalAmt.toFixed(2)),
          amount: Number(effectiveAmt.toFixed(2)),
          total_amount: Number((piBillAmt > 0 ? piBillAmt : effectiveAmt).toFixed(2)),
          status: derivedStatus,
          remarks: cols.remarksIdx !== -1 ? String(row[cols.remarksIdx] ?? '').trim() : '',
        });
      }
    });
  });

  return {
    incomeRows,
    expenseRows,
    summary: {
      incomeRowCount: incomeRows.length,
      expenseRowCount: expenseRows.length,
      rowCount: incomeRows.length + expenseRows.length,
      totalIncome: Number(totalIncome.toFixed(2)),
      totalInvoiced: Number(totalInvoiced.toFixed(2)),
      totalPendingIncome: Number(totalPendingIncome.toFixed(2)),
      totalMaterial: Number(totalMaterial.toFixed(2)),
      totalLabour: Number(totalLabour.toFixed(2)),
      totalOtherExpense: Number(totalOtherExpense.toFixed(2)),
      totalLoiAmt: Number(totalLoiAmt.toFixed(2)),
      totalPiBillAmt: Number(totalPiBillAmt.toFixed(2)),
      totalPaidAmt: Number(totalPaidAmt.toFixed(2)),
      totalGst: Number(totalGst.toFixed(2)),
      totalTds: Number(totalTds.toFixed(2)),
      totalPiBalAmt: Number(totalPiBalAmt.toFixed(2)),
      totalLoiBalAmt: Number(totalLoiBalAmt.toFixed(2)),
    },
  };
}

/**
 * Backwards-compatible wrapper that returns only the requested section (`income` or `expense`).
 */
export async function parseSingleProjectExcelRows(file, { sheetKind = 'expense', projectName = '' } = {}) {
  const autoRes = await parseProjectExcelAuto(file, { projectName });
  const rows = sheetKind === 'income' ? autoRes.incomeRows : autoRes.expenseRows;
  return {
    rows,
    summary: {
      ...autoRes.summary,
      rowCount: rows.length,
    },
  };
}
