/**
 * Archemist Studio OS - Robust CSV Parser & Data Normalization Engine
 * 
 * Features:
 * - RFC 4180 compliant parsing (embedded quotes, newlines, commas inside quotes)
 * - Intelligent header fuzzy-matching and alias resolution
 * - Formula error sanitization (#REF!, #VALUE!, #N/A)
 * - Smart schema mapping for:
 *   1. Projects Matrix (ceo_pipeline_projects + project_details.json)
 *   2. Staff Directory (user_profiles + employee_records.json)
 *   3. Attendance Records (attendance_records + member_attendance.json)
 *   4. Payroll Ledgers (payroll_records + payroll_records.json)
 */

export interface CsvParseResult<T = any> {
  headers: string[];
  recognizedFields: string[];
  unrecognizedHeaders: string[];
  totalRows: number;
  previewRows: T[];
  allRows: T[];
  errors: string[];
}

export type TargetModule =
  | 'ceo_pipeline_projects'
  | 'user_profiles'
  | 'attendance_records'
  | 'payroll_records';

// ---------------------------------------------------------------------------
// 1. Core RFC 4180 Parser (Zero-Dependency)
// ---------------------------------------------------------------------------

export function parseCsvRaw(csvText: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;
  let i = 0;
  const len = csvText.length;

  while (i < len) {
    const char = csvText[i];
    const nextChar = csvText[i + 1];

    if (inQuotes) {
      if (char === '"') {
        if (nextChar === '"') {
          // Escaped quote: "" -> "
          currentCell += '"';
          i += 2;
          continue;
        } else {
          // End of quoted cell
          inQuotes = false;
          i++;
          continue;
        }
      } else {
        currentCell += char;
        i++;
        continue;
      }
    } else {
      if (char === '"') {
        inQuotes = true;
        i++;
        continue;
      } else if (char === ',') {
        currentRow.push(currentCell);
        currentCell = '';
        i++;
        continue;
      } else if (char === '\r') {
        if (nextChar === '\n') {
          i++; // skip \n in CRLF
        }
        currentRow.push(currentCell);
        currentCell = '';
        if (currentRow.some((c) => c.trim().length > 0)) {
          rows.push(currentRow);
        }
        currentRow = [];
        i++;
        continue;
      } else if (char === '\n') {
        currentRow.push(currentCell);
        currentCell = '';
        if (currentRow.some((c) => c.trim().length > 0)) {
          rows.push(currentRow);
        }
        currentRow = [];
        i++;
        continue;
      } else {
        currentCell += char;
        i++;
        continue;
      }
    }
  }

  // Push final cell and row if present
  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell);
    if (currentRow.some((c) => c.trim().length > 0)) {
      rows.push(currentRow);
    }
  }

  return rows;
}

// ---------------------------------------------------------------------------
// 2. Sanitization & Normalization Helpers
// ---------------------------------------------------------------------------

export function cleanCell(val: any): string {
  if (val === null || val === undefined) return '';
  let str = String(val).trim();
  // Strip spreadsheet error indicators
  if (/^#(REF!|VALUE!|N\/A|NAME\?|NUM!|DIV\/0!|NULL!)$/i.test(str)) {
    return '';
  }
  // Trim surrounding single/double quotes if left over
  if (
    (str.startsWith('"') && str.endsWith('"')) ||
    (str.startsWith("'") && str.endsWith("'"))
  ) {
    str = str.slice(1, -1).trim();
  }
  return str;
}

export function parseNumber(val: any, fallback = 0): number {
  const cleaned = cleanCell(val);
  if (!cleaned) return fallback;
  // Remove currency signs, commas, spaces, %
  const sanitized = cleaned.replace(/[₹$,\s%]/g, '');
  const parsed = parseFloat(sanitized);
  return isNaN(parsed) ? fallback : parsed;
}

export function parseIsoDate(val: any): string | null {
  const cleaned = cleanCell(val);
  if (!cleaned) return null;

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = cleaned.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmyMatch) {
    const day = dmyMatch[1].padStart(2, '0');
    const month = dmyMatch[2].padStart(2, '0');
    const year = dmyMatch[3];
    return `${year}-${month}-${day}`;
  }

  // YYYY-MM-DD
  const ymdMatch = cleaned.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  if (ymdMatch) {
    const year = ymdMatch[1];
    const month = ymdMatch[2].padStart(2, '0');
    const day = ymdMatch[3].padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  // Try standard JS Date parsing
  const d = new Date(cleaned);
  if (!isNaN(d.getTime())) {
    return d.toISOString().split('T')[0];
  }

  return null;
}

// ---------------------------------------------------------------------------
// 3. Schema Header Dictionaries & Aliases
// ---------------------------------------------------------------------------

const PROJECT_ALIASES: Record<string, string[]> = {
  project_name: ['project', 'project name', 'commission', 'title', 'project_name', 'project '],
  notes: ['notes', 'remarks', 'description', 'comments', 'note'],
  referred_by: ['referred by', 'referred_by', 'reference', 'referral', 'source', 'referred'],
  sr_no: ['sr. no.', 'sr no', 'sr. no', 'sr_no', 'serial no', 'serial number', 'sr', 'sr. no. '],
  probability: ['probability', 'prob'],
  priority: ['priority', ' priority'],
  status: ['status', 'status '],
  typology: ['typology', 'type', 'project type', 'project_typology'],
  ticket_size: ['gross margin', 'ticket size', 'ticket_size', 'gm', 'contract value', 'budget', 'value', 'revenue per month'],
  project_owner: ['project owner', 'project_owner', 'owner', 'lead', 'architect in charge', 'manager', 'project owner '],
  team: ['team', 'team members', 'team_members', 'assigned team', 'collaborators'],
  company_name: ['company', 'company name', 'client', 'client name', 'client_name'],
  next_move: ['next move', 'next_move', 'action item', 'next step'],
  next_move_date: ['next move date', 'next_move_date', 'action date', 'target date'],
  md_intervention: ['md intervention', 'md_intervention', 'ceo intervention', 'director note'],
  cash_requirement: ['cash requirement', 'cash_requirement', 'cash flow', 'cash need'],
  notes_blocker: ['notes blocker', 'notes_blocker', 'blocker', 'blockers', 'impediments'],
  expected_start_date: ['expected start date', 'start date', 'expected start'],
  expected_completion: ['expected completion', 'expected completion date', 'end date', 'completion date'],
};

const STAFF_ALIASES: Record<string, string[]> = {
  full_name: ['full name', 'name', 'employee name', 'staff name', 'employee'],
  email: ['email', 'work email', 'email address', 'mail'],
  employee_id: ['employee id', 'emp id', 'emp code', 'staff id', 'code', 'emp no'],
  phone: ['phone', 'mobile', 'contact', 'phone number', 'contact no'],
  department: ['department', 'dept', 'division'],
  designation: ['designation', 'role', 'title', 'role title', 'position'],
  joining_date: ['joining date', 'doj', 'date of joining', 'start date'],
  employment_type: ['employment type', 'type', 'contract type'],
  work_location: ['work location', 'location', 'site/studio'],
  base_monthly_salary: ['base salary', 'monthly salary', 'salary', 'base pay', 'base_monthly_salary'],
  hourly_ot_rate: ['ot rate', 'hourly ot rate', 'overtime rate', 'hourly rate'],
  allocated_leaves_per_year: ['allocated leaves', 'leaves per year', 'leaves quota', 'annual leaves'],
  emergency_contact: ['emergency contact', 'emergency phone', 'emergency'],
  bank_name: ['bank name', 'bank'],
  bank_account_number: ['bank account number', 'account number', 'acc no', 'account no'],
  bank_ifsc_code: ['ifsc code', 'ifsc', 'bank ifsc'],
  pan_number: ['pan number', 'pan', 'pan no'],
  aadhar_number: ['aadhar number', 'aadhar', 'aadhaar'],
};

const ATTENDANCE_ALIASES: Record<string, string[]> = {
  email: ['email', 'user email', 'employee email', 'mail'],
  user_id: ['user id', 'user_id', 'employee id', 'staff id', 'emp id'],
  full_name: ['full name', 'name', 'employee name', 'staff name'],
  work_date: ['work date', 'work_date', 'date', 'attendance date', 'day'],
  status: ['status', 'attendance status'],
  clock_in: ['clock in', 'clock_in', 'check in', 'in time', 'checkin', 'punch in', 'check-in'],
  clock_out: ['clock out', 'clock_out', 'check out', 'out time', 'checkout', 'punch out', 'check-out'],
  location: ['location', 'site', 'work location'],
  system_remarks: ['system remarks', 'system_remarks', 'remarks', 'notes', 'reason'],
};

const PAYROLL_ALIASES: Record<string, string[]> = {
  email: ['email', 'user email', 'employee email'],
  user_id: ['user id', 'user_id', 'employee id', 'staff id'],
  full_name: ['full name', 'name', 'employee name', 'staff name'],
  month: ['month', 'period', 'cycle', 'payroll month', 'payroll_month'],
  year: ['year', 'payroll year', 'payroll_year'],
  base_salary: ['base salary', 'base_salary', 'monthly salary', 'salary'],
  present_days: ['present days', 'present_days', 'payable days', 'days worked'],
  half_days: ['half days', 'half_days', 'half day'],
  absent_days: ['absent days', 'absent_days', 'absent'],
  paid_leaves: ['paid leaves', 'paid_leaves', 'leaves'],
  overtime_hours: ['overtime hours', 'overtime_hours', 'ot hours', 'ot_hours', 'ot'],
  ot_bonus_amount: ['ot bonus', 'ot_bonus_amount', 'overtime pay', 'ot payout', 'bonus'],
  deductions_amount: ['deductions', 'deductions_amount', 'deduction'],
  net_payable: ['net payable', 'net_payable', 'net payout', 'net salary', 'payable amount', 'net pay'],
  status: ['status', 'payroll status'],
};

// ---------------------------------------------------------------------------
// 4. Header Resolution
// ---------------------------------------------------------------------------

function buildColumnMap(headers: string[], aliasDict: Record<string, string[]>): Map<string, number> {
  const map = new Map<string, number>();
  const normalizedHeaders = headers.map((h) => h.toLowerCase().trim());

  // Pass 1: Exact matches only
  for (const [canonicalKey, aliases] of Object.entries(aliasDict)) {
    if (map.has(canonicalKey)) continue;
    for (const alias of aliases) {
      const idx = normalizedHeaders.findIndex((hdr) => hdr === alias);
      if (idx !== -1) {
        map.set(canonicalKey, idx);
        break;
      }
    }
  }

  // Pass 2: Prefix / Includes matches for unmatched canonical keys
  for (const [canonicalKey, aliases] of Object.entries(aliasDict)) {
    if (map.has(canonicalKey)) continue;
    for (const alias of aliases) {
      const idx = normalizedHeaders.findIndex((hdr, i) => {
        // Don't claim a column that has already been claimed by exact match
        for (const claimedIdx of map.values()) {
          if (claimedIdx === i) return false;
        }
        return hdr.startsWith(alias) || hdr.includes(alias);
      });
      if (idx !== -1) {
        map.set(canonicalKey, idx);
        break;
      }
    }
  }

  return map;
}

// ---------------------------------------------------------------------------
// 5. Target Schema Mappers
// ---------------------------------------------------------------------------

export function normalizeProbability(val: any): 'High' | 'Medium' | 'Low' {
  const str = cleanCell(val).toUpperCase();
  if (str.includes('%')) {
    const num = parseNumber(str, 50);
    if (num >= 70) return 'High';
    if (num >= 40) return 'Medium';
    return 'Low';
  }
  if (str === 'A' || str.startsWith('HIGH')) return 'High';
  if (str === 'B' || str.startsWith('MED')) return 'Medium';
  if (str === 'C' || str.startsWith('LOW')) return 'Low';
  return 'Medium';
}

export function normalizePriority(val: any): 'Critical' | 'Urgent' | 'Important' | 'Other' {
  const str = cleanCell(val).toUpperCase();
  if (str === 'A' || str.startsWith('CRIT')) return 'Critical';
  if (str === 'B' || str.startsWith('URG')) return 'Urgent';
  if (str === 'C' || str.startsWith('IMP')) return 'Important';
  if (str === 'D' || str.startsWith('OTH')) return 'Other';
  return 'Important';
}

export function normalizeStatus(val: any): 'ENQ' | 'WIP' | 'REF' | 'Lead' | 'Completed' | 'Shelfed' {
  const str = cleanCell(val).toUpperCase();
  if (str.startsWith('COMPLET') || str === 'D') return 'Completed';
  if (str.startsWith('WIP') || str.startsWith('WORK')) return 'WIP';
  if (str.startsWith('ENQ') || str.startsWith('ENQUIRY') || str === 'C') return 'ENQ';
  if (str.startsWith('LEAD') || str.startsWith('PIPE')) return 'Lead';
  if (str.startsWith('REF')) return 'REF';
  if (str.startsWith('SHELF') || str.startsWith('HOLD') || str.startsWith('DROP')) return 'Shelfed';
  return 'ENQ';
}

export function normalizeTypology(val: any): 'Turnkey' | 'EPC' | 'Architectural' | 'Self Redev' | 'PMC' {
  const str = cleanCell(val).toUpperCase();
  if (str.includes('TURNKEY') || str.includes('TURN-KEY') || str === 'A') return 'Turnkey';
  if (str.includes('EPC')) return 'EPC';
  if (str.includes('ARCH')) return 'Architectural';
  if (str.includes('REDEV') || str.includes('SELF')) return 'Self Redev';
  if (str.includes('PMC')) return 'PMC';
  return 'Turnkey';
}

export function deduceCompanyName(projectName: string, explicitCompany?: string): string {
  if (explicitCompany && explicitCompany.trim().length > 0) {
    return explicitCompany.trim();
  }
  const clean = cleanCell(projectName);
  if (!clean) return 'Archemist Studio';

  if (clean.includes(' - ')) {
    return clean.split(' - ')[0].trim();
  }
  if (clean.includes(' – ')) {
    return clean.split(' – ')[0].trim();
  }

  // Common known client prefix patterns
  const words = clean.split(/\s+/);
  if (words.length <= 2) {
    return clean;
  }
  return words.slice(0, 2).join(' ');
}

// ---------------------------------------------------------------------------
// 6. Master Parser Entrypoint
// ---------------------------------------------------------------------------

export function parseCsvForTarget(csvText: string, target: TargetModule): CsvParseResult {
  const rawRows = parseCsvRaw(csvText);
  if (rawRows.length === 0) {
    return {
      headers: [],
      recognizedFields: [],
      unrecognizedHeaders: [],
      totalRows: 0,
      previewRows: [],
      allRows: [],
      errors: ['The uploaded CSV file is empty.'],
    };
  }

  const rawHeaders = rawRows[0];
  const dataRows = rawRows.slice(1);
  const errors: string[] = [];

  let aliasDict = PROJECT_ALIASES;
  if (target === 'user_profiles') aliasDict = STAFF_ALIASES;
  if (target === 'attendance_records') aliasDict = ATTENDANCE_ALIASES;
  if (target === 'payroll_records') aliasDict = PAYROLL_ALIASES;

  const colMap = buildColumnMap(rawHeaders, aliasDict);
  const recognizedFields = Array.from(colMap.keys());
  const recognizedColIndices = new Set(Array.from(colMap.values()));
  const unrecognizedHeaders = rawHeaders.filter((_, idx) => !recognizedColIndices.has(idx) && _?.trim());

  const getVal = (row: string[], field: string): string => {
    const idx = colMap.get(field);
    if (idx === undefined || idx >= row.length) return '';
    return cleanCell(row[idx]);
  };

  const allRows: any[] = [];

  dataRows.forEach((row, rowIndex) => {
    // Skip empty lines
    if (!row.some((cell) => cell.trim().length > 0)) return;

    if (target === 'ceo_pipeline_projects') {
      const projectName = getVal(row, 'project_name');
      if (!projectName) {
        // Skip row if it doesn't even have a project name
        return;
      }

      const explicitCompany = getVal(row, 'company_name');
      const companyName = deduceCompanyName(projectName, explicitCompany);
      const srNo = getVal(row, 'sr_no') || `${rowIndex + 1}c`;
      const probability = normalizeProbability(getVal(row, 'probability'));
      const priority = normalizePriority(getVal(row, 'priority'));
      const status = normalizeStatus(getVal(row, 'status'));
      const typology = normalizeTypology(getVal(row, 'typology'));
      const ticketSize = parseNumber(getVal(row, 'ticket_size'), 0);
      const projectOwner = getVal(row, 'project_owner') || 'Unassigned';
      const team = getVal(row, 'team') || projectOwner;
      const referredBy = getVal(row, 'referred_by') || '';
      const notes = getVal(row, 'notes');
      const nextMove = getVal(row, 'next_move');
      const nextMoveDate = parseIsoDate(getVal(row, 'next_move_date'));
      const mdIntervention = getVal(row, 'md_intervention');
      const cashRequirement = getVal(row, 'cash_requirement');
      const notesBlocker = getVal(row, 'notes_blocker');

      allRows.push({
        sr_no: srNo,
        project_name: projectName,
        company_name: companyName,
        referred_by: referredBy,
        probability,
        priority,
        status,
        typology,
        ticket_size: ticketSize,
        project_owner: projectOwner,
        team,
        team_value: ticketSize,
        // Extended metadata
        notes,
        next_move: nextMove,
        next_move_date: nextMoveDate,
        md_intervention: mdIntervention,
        cash_requirement: cashRequirement,
        notes_blocker: notesBlocker,
      });
    } else if (target === 'user_profiles') {
      const email = getVal(row, 'email').toLowerCase();
      const fullName = getVal(row, 'full_name');
      if (!email && !fullName) return;

      const employeeId = getVal(row, 'employee_id') || `ARC-${String(rowIndex + 1).padStart(3, '0')}`;
      const department = (getVal(row, 'department') || 'architecture').toLowerCase().replace(/\s+/g, '_');
      const designation = getVal(row, 'designation') || 'Architect';
      const phone = getVal(row, 'phone');
      const joiningDate = parseIsoDate(getVal(row, 'joining_date')) || new Date().toISOString().split('T')[0];
      const employmentType = getVal(row, 'employment_type').toLowerCase() || 'full_time';
      const workLocation = getVal(row, 'work_location').toLowerCase() || 'studio';
      const baseSalary = parseNumber(getVal(row, 'base_monthly_salary'), 0);
      const hourlyOtRate = parseNumber(getVal(row, 'hourly_ot_rate'), 0);
      const allocatedLeaves = parseNumber(getVal(row, 'allocated_leaves_per_year'), 18);

      allRows.push({
        employee_id: employeeId,
        email: email || `${fullName.toLowerCase().replace(/\s+/g, '.')}@archemiststudio.com`,
        full_name: fullName,
        department,
        designation,
        phone,
        joining_date: joiningDate,
        employment_type: employmentType,
        work_location: workLocation,
        base_monthly_salary: baseSalary,
        hourly_ot_rate: hourlyOtRate,
        allocated_leaves_per_year: allocatedLeaves,
        emergency_contact: getVal(row, 'emergency_contact'),
        bank_name: getVal(row, 'bank_name'),
        bank_account_number: getVal(row, 'bank_account_number'),
        bank_ifsc_code: getVal(row, 'bank_ifsc_code'),
        pan_number: getVal(row, 'pan_number'),
        aadhar_number: getVal(row, 'aadhar_number'),
        is_active: true,
      });
    } else if (target === 'attendance_records') {
      const dateVal = parseIsoDate(getVal(row, 'work_date')) || parseIsoDate(getVal(row, 'date')) || new Date().toISOString().split('T')[0];
      const email = getVal(row, 'email').toLowerCase();
      const userId = getVal(row, 'user_id');
      const fullName = getVal(row, 'full_name');
      const statusRaw = getVal(row, 'status').toLowerCase();

      let status = 'present';
      if (statusRaw.includes('half') || statusRaw === 'h') status = 'half_day';
      else if (statusRaw.includes('leave') || statusRaw === 'cl' || statusRaw === 'sl') status = 'leave';
      else if (statusRaw.includes('absent') || statusRaw === 'a') status = 'absent';
      else if (statusRaw.includes('site')) status = 'site';
      else if (statusRaw.includes('wfh')) status = 'wfh';
      else if (statusRaw.includes('holiday')) status = 'holiday';
      else if (statusRaw.includes('ot')) status = 'ot';

      const clockIn = getVal(row, 'clock_in') || getVal(row, 'check_in') || '09:30';
      const clockOut = getVal(row, 'clock_out') || getVal(row, 'check_out') || '18:30';
      const remarks = getVal(row, 'system_remarks') || getVal(row, 'notes') || '';

      allRows.push({
        work_date: dateVal,
        date: dateVal,
        email,
        user_id: userId,
        full_name: fullName,
        status,
        clock_in: clockIn,
        clock_out: clockOut,
        check_in: clockIn,
        check_out: clockOut,
        location: getVal(row, 'location') || 'Studio',
        system_remarks: remarks,
        notes: remarks,
      });
    } else if (target === 'payroll_records') {
      const email = getVal(row, 'email').toLowerCase();
      const userId = getVal(row, 'user_id');
      const fullName = getVal(row, 'full_name');
      
      const rawMonth = getVal(row, 'month');
      let pMonth = new Date().getMonth() + 1;
      let pYear = new Date().getFullYear();

      if (rawMonth) {
        if (/^\d{4}-\d{1,2}$/.test(rawMonth)) {
          const parts = rawMonth.split('-');
          pYear = parseInt(parts[0], 10);
          pMonth = parseInt(parts[1], 10);
        } else if (!isNaN(parseInt(rawMonth, 10))) {
          pMonth = parseInt(rawMonth, 10);
        }
      }
      const rawYear = getVal(row, 'year');
      if (rawYear && !isNaN(parseInt(rawYear, 10))) {
        pYear = parseInt(rawYear, 10);
      }

      const baseSalary = parseNumber(getVal(row, 'base_salary'), 0);
      const presentDays = parseNumber(getVal(row, 'present_days'), 25);
      const halfDays = parseNumber(getVal(row, 'half_days'), 0);
      const absentDays = parseNumber(getVal(row, 'absent_days'), 0);
      const paidLeaves = parseNumber(getVal(row, 'paid_leaves'), 0);
      const otHours = parseNumber(getVal(row, 'overtime_hours'), 0);
      const otBonus = parseNumber(getVal(row, 'ot_bonus_amount'), 0);
      const deductions = parseNumber(getVal(row, 'deductions_amount'), 0);
      const netPayable = parseNumber(getVal(row, 'net_payable'), baseSalary);
      const status = (getVal(row, 'status') || 'DRAFT').toUpperCase();

      allRows.push({
        payroll_month: pMonth,
        payroll_year: pYear,
        month: `${pYear}-${String(pMonth).padStart(2, '0')}`,
        email,
        user_id: userId,
        full_name: fullName,
        base_salary: baseSalary,
        present_days: presentDays,
        half_days: halfDays,
        absent_days: absentDays,
        paid_leaves: paidLeaves,
        overtime_hours: otHours,
        ot_bonus_amount: otBonus,
        deductions_amount: deductions,
        net_payable: netPayable,
        status,
      });
    }
  });

  return {
    headers: rawHeaders,
    recognizedFields,
    unrecognizedHeaders,
    totalRows: allRows.length,
    previewRows: allRows.slice(0, 5),
    allRows,
    errors,
  };
}
