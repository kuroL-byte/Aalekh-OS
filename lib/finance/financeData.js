import { supabase } from '@/lib/supabaseClient';
import { ARC_SCHEDULE_ITEMS, searchBoqCatalogSmart } from '@/lib/site/arcRateCatalog';

const ARC_FINANCE_CATALOG_ITEMS = ARC_SCHEDULE_ITEMS.map((item) => ({
  key: `arc-${item.itemCode.toLowerCase()}`,
  sr_no: item.sr,
  item_code: item.itemCode,
  item_description: item.itemName,
  specifications: item.specification,
  manufacturer_brand: item.brand,
  unit: item.unit,
  arc_rate: item.arcRate,
  advance_with_wo: item.advanceWithWo,
  min_billable_qty: item.minBillableQty,
  isArcItem: true,
}));

// Strictly approved banks
export const ALLOWED_BANKS = ['PnB', 'Axis', 'Kotak', 'Bajaj'];

// Excel Workbooks served from Next.js `public/data/finance/`
export const DEFAULT_FINANCE_WORKBOOKS = [
  { url: '/data/finance/Croda-Dummy-Data-v2.xlsx', projectName: 'Croda', isIncome: false },
  { url: '/data/finance/Prj-Keni-Expense.xlsx', projectName: 'Prj-Keni', isIncome: false },
  { url: '/data/finance/Prj-Keni-Income.xlsx', projectName: 'Prj-Keni', isIncome: true },
  { url: '/data/finance/Prj-Shelly-Expense.xlsx', projectName: 'Prj-Shelly', isIncome: false },
  { url: '/data/finance/Prj-Shelly-Income.xlsx', projectName: 'Prj-Shelly', isIncome: true },
];

// Supabase constants & catalog loader for Quotation Builder (CustomModuleView)
export const QUOTATION_BUCKET = 'quotation-files';
export const QUOTATION_TABLE = 'quotation_files';
export const ITEMS_TABLE = 'Items';

// Built-in Civil, Interior & BOQ fallback catalog used automatically if Supabase `public."Items"` has not been migrated or seeded yet
export const DEFAULT_CATALOG_ITEMS = [
  {
    key: 'fallback-1',
    sr_no: 1,
    item_description: 'Excavation for Foundation & Footings in All Soil Strata',
    specifications: 'Mechanical & manual excavation up to 1.5m depth including dressing sides, dewatering, and stacked disposal within 50m lead',
    manufacturer_brand: 'Studio Civil Standard',
    unit: 'cum',
  },
  {
    key: 'fallback-2',
    sr_no: 2,
    item_description: 'Plain Cement Concrete (PCC) M15 Grade Levelling Course',
    specifications: '1:2:4 volumetric / M15 design mix PCC 100mm thick consolidated with plate vibrator below footings & plinth beams',
    manufacturer_brand: 'ACC / UltraTech',
    unit: 'cum',
  },
  {
    key: 'fallback-3',
    sr_no: 3,
    item_description: 'Reinforced Cement Concrete (RCC) M25 / M30 Structural Frame',
    specifications: 'Ready Mix Concrete M25/M30 for columns, beams, and slabs including shuttering, needle compaction, and curing',
    manufacturer_brand: 'ACC / UltraTech / Ambuja',
    unit: 'cum',
  },
  {
    key: 'fallback-4',
    sr_no: 4,
    item_description: 'TMT Fe-500D Steel Reinforcement Supply, Cutting & Bending',
    specifications: 'High ductility thermo-mechanically treated steel bars tied with 18G GI binding wire as per structural bar bending schedule',
    manufacturer_brand: 'Tata Tiscon / JSW / SAIL',
    unit: 'MT',
  },
  {
    key: 'fallback-5',
    sr_no: 5,
    item_description: 'AAC Block / Solid Masonry Partition Wall Construction',
    specifications: '200mm / 100mm thick autoclaved aerated concrete blocks laid with polymer-modified block jointing mortar',
    manufacturer_brand: 'Siporex / Magicrete / Ultratech',
    unit: 'Sq.ft',
  },
  {
    key: 'fallback-6',
    sr_no: 6,
    item_description: 'Internal Cement Sand Plaster (12mm & 15mm Thick)',
    specifications: '1:4 cement plaster finished with steel trowel smooth finish, chicken mesh at RCC-masonry junctions',
    manufacturer_brand: 'ACC / Birla',
    unit: 'Sq.ft',
  },
  {
    key: 'fallback-7',
    sr_no: 7,
    item_description: 'Supply & Installation of Modular Acoustic Glass Partition System',
    specifications: '12mm toughened clear glass with anodized aluminum slim profile (100mm x 45mm), EPDM gaskets, and acoustic sealant',
    manufacturer_brand: 'Saint-Gobain / Dorma',
    unit: 'Sq.ft',
  },
  {
    key: 'fallback-8',
    sr_no: 8,
    item_description: 'Gypsum Board False Ceiling with Acoustic Mineral Fiber Grid',
    specifications: '12.5mm Gypboard with GI perimeter channels, intermediate channels, and 600x600mm mineral fiber acoustic tiles',
    manufacturer_brand: 'Saint-Gobain Gyproc / Armstrong',
    unit: 'Sq.ft',
  },
  {
    key: 'fallback-9',
    sr_no: 9,
    item_description: 'Vitrified Heavy-Duty Double Charge Flooring Tiles',
    specifications: '800x800mm anti-skid matte finish tiles laid with polymer-modified tile adhesive and epoxy grouting',
    manufacturer_brand: 'Kajaria / Somany',
    unit: 'Sq.ft',
  },
  {
    key: 'fallback-10',
    sr_no: 10,
    item_description: 'Executive Cabin & Workstation Custom Laminate Furniture',
    specifications: '18mm BWP marine plywood carcass finished with 1.0mm textured laminate, PVC edge banding, and soft-close channels',
    manufacturer_brand: 'Greenply / Merino / Hettich',
    unit: 'Nos',
  },
  {
    key: 'fallback-11',
    sr_no: 11,
    item_description: 'Low-VOC Royal Matte Acrylic Interior Emulsion Painting',
    specifications: '2 coats Birla white putty, 1 coat primer, and 2 coats premium low-VOC washable acrylic emulsion',
    manufacturer_brand: 'Asian Paints / Berger',
    unit: 'Sq.ft',
  },
  {
    key: 'fallback-12',
    sr_no: 12,
    item_description: 'Modular Electrical Point Wiring, DB & Concealed Conduiting',
    specifications: 'FRLS copper cabling in heavy-gauge PVC conduits with modular switches, MCB distribution board, and earthing',
    manufacturer_brand: 'Polycab / Schneider / Legrand',
    unit: 'Point',
  },
  {
    key: 'fallback-13',
    sr_no: 13,
    item_description: 'Concealed UPVC / CPVC Plumbing & Sanitary Fixture Installation',
    specifications: 'Astral CPVC hot/cold lines tested at 10 kg/cm2 pressure with concealed cisterns and chrome-plated brass fittings',
    manufacturer_brand: 'Astral / Kohler / Jaquar',
    unit: 'Point',
  },
  {
    key: 'fallback-14',
    sr_no: 14,
    item_description: 'Two-Coat Elastomeric Terrace & Wet-Area Waterproofing',
    specifications: '2-component acrylic polymer modified cementitious coating with fiber mesh reinforcement and 72-hour ponding test',
    manufacturer_brand: 'Dr. Fixit / Fosroc / Sika',
    unit: 'Sq.ft',
  },
  ...ARC_FINANCE_CATALOG_ITEMS,
];

let itemsTableUnavailable = false;
const inFlightCatalogRequests = new Map();

function mergeArcAndCustomItems(items) {
  const seen = new Set();
  const merged = [];
  for (const item of ARC_FINANCE_CATALOG_ITEMS) {
    const key = (item.item_description || '').trim().toLowerCase();
    if (key && !seen.has(key)) {
      seen.add(key);
      merged.push(item);
    }
  }
  for (const item of items || []) {
    const key = (item.item_description || '').trim().toLowerCase();
    if (key && !seen.has(key)) {
      seen.add(key);
      merged.push(item);
    }
  }
  return merged;
}

function filterFallbackCatalog(search = '') {
  const q = String(search || '').trim();
  const combined = mergeArcAndCustomItems(DEFAULT_CATALOG_ITEMS);
  if (!q) return combined;
  const searchable = combined.map((it) => ({
    id: it.key,
    itemName: it.item_description || '',
    itemCode: it.item_code || '',
    specification: it.specifications || '',
    brand: it.manufacturer_brand || '',
    unit: it.unit || '',
    arcRate: it.arc_rate,
    isArcItem: it.isArcItem,
    raw: it,
  }));
  return searchBoqCatalogSmart(searchable, q, 60).map((s) => s.raw);
}

function isMissingItemsTableError(err) {
  const code = String(err?.code || '').toUpperCase();
  const msg = String(err?.message || err || '').toLowerCase();
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    msg.includes('schema cache') ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  );
}

export async function fetchCatalogItems(search = '') {
  const trimmed = String(search || '').trim();

  if (itemsTableUnavailable) {
    return filterFallbackCatalog(trimmed);
  }

  if (inFlightCatalogRequests.has(trimmed)) {
    return inFlightCatalogRequests.get(trimmed);
  }

  const requestPromise = (async () => {
    try {
      let query = supabase
        .from(ITEMS_TABLE)
        .select('id, sr_no, item_description, specifications, manufacturer_brand, unit')
        .order('sr_no', { ascending: true })
        .limit(100);

      if (trimmed) {
        query = query.or(
          `item_description.ilike.%${trimmed}%,specifications.ilike.%${trimmed}%,manufacturer_brand.ilike.%${trimmed}%`
        );
      }

      const { data, error } = await query;
      if (error) {
        throw error;
      }

      const mapped = (data || []).map((item, idx) => ({
        key: item.id || `${item.sr_no || idx}::${item.item_description || ''}`,
        sr_no: item.sr_no ?? idx + 1,
        item_description: item.item_description || '',
        specifications: item.specifications || '',
        manufacturer_brand: item.manufacturer_brand || '',
        unit: item.unit || 'Nos',
      }));

      // Merge canonical 71 ARC Schedule items with `public."Items"` rows
      const combined = mergeArcAndCustomItems(mapped);
      if (trimmed) {
        return filterFallbackCatalog(trimmed).length > mapped.length
          ? mergeArcAndCustomItems([...mapped, ...filterFallbackCatalog(trimmed)])
          : combined;
      }

      return combined;
    } catch (err) {
      if (isMissingItemsTableError(err)) {
        if (!itemsTableUnavailable) {
          itemsTableUnavailable = true;
          console.info(
            `[financeData] Using built-in BOQ catalog fallback (Supabase table public."${ITEMS_TABLE}" not yet migrated).`
          );
        }
      } else {
        console.warn(`[financeData] Notice loading ${ITEMS_TABLE}:`, err?.message || err);
      }
      return filterFallbackCatalog(trimmed);
    } finally {
      inFlightCatalogRequests.delete(trimmed);
    }
  })();

  inFlightCatalogRequests.set(trimmed, requestPromise);
  return requestPromise;
}

// Default initial bank data
export const DEFAULT_BANK_DATA = [
  { srNo: 1, bankName: 'PnB', amount: 10000.0, credit: 5000.0, debit: 2000.0 },
  { srNo: 2, bankName: 'Axis', amount: 980000.0, credit: 154000.0, debit: 62000.0 },
  { srNo: 3, bankName: 'Kotak', amount: 720000.0, credit: 85000.0, debit: 41000.0 },
  { srNo: 4, bankName: 'Bajaj', amount: 650000.0, credit: 110000.0, debit: 55000.0 },
];

// Initial Google Pay Styled Transaction History Data
export const DEFAULT_TRANSACTION_HISTORY = [
  {
    id: 'tx-1001',
    bankName: 'PnB',
    type: 'CREDIT',
    amount: 5000.0,
    note: 'Client settlement receipt',
    timestamp: new Date('2026-10-23T11:45:00'),
    monthKey: 'October 2026',
  },
  {
    id: 'tx-1002',
    bankName: 'PnB',
    type: 'DEBIT',
    amount: 2000.0,
    note: 'Office operational utility expense',
    timestamp: new Date('2026-10-22T14:15:00'),
    monthKey: 'October 2026',
  },
  {
    id: 'tx-1004',
    bankName: 'Axis',
    type: 'DEBIT',
    amount: 62000.0,
    note: 'Vendor software licensing run',
    timestamp: new Date('2026-10-18T16:05:00'),
    monthKey: 'October 2026',
  },
  {
    id: 'tx-1005',
    bankName: 'Kotak',
    type: 'CREDIT',
    amount: 85000.0,
    note: 'Retainer disbursement',
    timestamp: new Date('2026-09-28T09:40:00'),
    monthKey: 'September 2026',
  },
  {
    id: 'tx-1006',
    bankName: 'Bajaj',
    type: 'DEBIT',
    amount: 55000.0,
    note: 'Quarterly equipment lease payout',
    timestamp: new Date('2026-09-15T15:20:00'),
    monthKey: 'September 2026',
  },
];

// Default Projects Data (Expense strictly = Total Material + Total Labour)
export const DEFAULT_PROJECT_DATA = [
  {
    id: 'prj-croda',
    code: 'PRJ-CRODA',
    name: 'Croda',
    income: 0,
    material: 264100,
    labour: 345000,
    expense: 609100, // material (264,100) + labour (345,000)
    hasIncomeData: false,
    totalTransactions: 30,
    paymentStatus: '100% Settled',
  },
  {
    id: 'prj-keni',
    code: 'PRJ-KENI',
    name: 'Prj-Keni',
    income: 1950045.66,
    material: 346847.68,
    labour: 327252.5,
    expense: 674100.18, // material (346,847.68) + labour (327,252.50)
    hasIncomeData: true,
    totalTransactions: 80,
    paymentStatus: 'Active',
  },
  {
    id: 'prj-shelly',
    code: 'PRJ-SHELLY',
    name: 'Prj-Shelly',
    income: 2089426.55,
    material: 553163.88,
    labour: 464394.52,
    expense: 1017558.4, // material (553,163.88) + labour (464,394.52)
    hasIncomeData: true,
    totalTransactions: 80,
    paymentStatus: 'Active',
  },
];

// Approved Priority Levels for Budget tables
export const BUDGET_PRIORITIES = ['Critical', 'Urgent', 'Important', 'Others'];

// Status options for Budget Income & Expense tables
export const BUDGET_STATUS_OPTIONS = ['Received', 'Paid', 'Pending'];
export const INCOME_STATUS_OPTIONS = ['Received', 'Paid', 'Pending'];
export const EXPENSE_STATUS_OPTIONS = ['Received', 'Paid', 'Pending'];

// Default Budget Incomes & Expenses (from reference Excel sheet)
export const DEFAULT_BUDGET_INCOMES = [
  {
    id: 'inc-1',
    particular: 'Tushar Kulkarni interior',
    categoryProject: 'Other Income',
    amount: 0,
    priority: 'Critical',
    status: 'Received',
    date: 'Received Cash',
  },
  {
    id: 'inc-2',
    particular: 'NDR Awesome GST',
    categoryProject: 'Other Income',
    amount: 0,
    priority: 'Critical',
    status: 'Received',
    date: '5/12/25',
  },
  {
    id: 'inc-3',
    particular: 'Ferrite Structural Return Amt',
    categoryProject: 'Croda',
    amount: 0,
    priority: 'Critical',
    status: 'Received',
    date: '10-12-25 Received',
  },
];

export const DEFAULT_BUDGET_EXPENSES = [
  {
    id: 'exp-grp-1',
    heading: 'Croda EWB',
    category: 'Project expenses',
    items: [
      {
        id: 'exp-1',
        particular: 'Akhilesh 35 K',
        amount: 0,
        priority: 'Critical',
        status: 'Paid',
        project: 'Croda',
        remarks: 'As per budger 80K but we have trf 30k pending',
      },
    ],
  },
  {
    id: 'exp-grp-2',
    heading: 'Tushar Kulkarni site',
    category: 'Project expenses',
    items: [
      {
        id: 'exp-2',
        particular: 'Mohammad azeem (31.5k-20 adv =bal 10500)',
        amount: 0,
        priority: 'Critical',
        status: 'Paid',
        project: 'Other Expenses',
        remarks: '',
      },
      {
        id: 'exp-3',
        particular: 'Vinay reimbursement transport and labour for waste 1000',
        amount: 0,
        priority: 'Critical',
        status: 'Paid',
        project: 'Other Expenses',
        remarks: 'Cash',
      },
      {
        id: 'exp-4',
        particular: 'Ravi Electrician 2700',
        amount: 0,
        priority: 'Critical',
        status: 'Paid',
        project: 'Other Expenses',
        remarks: 'Cash',
      },
    ],
  },
  {
    id: 'exp-grp-3',
    heading: 'Loans',
    category: 'Loans',
    items: [
      {
        id: 'exp-5',
        particular: 'Bajaj OD Interest',
        amount: 0,
        priority: 'Critical',
        status: 'Paid',
        project: 'Other Expenses',
        remarks: '',
      },
      {
        id: 'exp-6',
        particular: 'Car EMI',
        amount: 0,
        priority: 'Critical',
        status: 'Paid',
        project: 'Other Expenses',
        remarks: '',
      },
    ],
  },
  {
    id: 'exp-grp-4',
    heading: 'Govt Taxes',
    category: 'Govt Taxes',
    items: [
      {
        id: 'exp-7',
        particular: 'TDS Nov-25',
        amount: 0,
        priority: 'Critical',
        status: 'Paid',
        project: 'Other Expenses',
        remarks: '',
      },
    ],
  },
  {
    id: 'exp-grp-5',
    heading: 'Office Expenses',
    category: 'Office Expenses',
    items: [
      {
        id: 'exp-8',
        particular: 'Petty cash',
        amount: 0,
        priority: 'Critical',
        status: 'Paid',
        project: 'Other Expenses',
        remarks: 'Payment done',
      },
      {
        id: 'exp-9',
        particular: 'Electricity chrgs Nov-25',
        amount: 0,
        priority: 'Critical',
        status: 'Paid',
        project: 'Other Expenses',
        remarks: '',
      },
    ],
  },
];
