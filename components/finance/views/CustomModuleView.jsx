'use client';

import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import {
  Plus,
  Printer,
  RotateCcw,
  Trash2,
  FolderPlus,
  Building2,
  CheckCircle2,
  Upload,
  FileText,
  ArrowLeft,
  Pencil,
  Check,
  ChevronRight,
  Calendar,
  MapPin,
  Search,
  Loader2,
  X,
  Calculator,
} from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import {
  QUOTATION_BUCKET,
  QUOTATION_TABLE,
  ITEMS_TABLE,
  fetchCatalogItems,
} from '@/lib/finance/financeData';
import { notifyCeoFinanceEvent } from '@/lib/finance/finance';
import { matchBoqRowToArcItem, searchBoqCatalogSmart } from '@/lib/site/arcRateCatalog';

// ============================================================================
// HELPER UTILITIES & DEFAULT QUOTATION DATA
// ============================================================================

function formatIndianNumber(value) {
  const num = Number(value) || 0;
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function createQuotationRowId() {
  return `row-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
}

function formatFileSize(bytes) {
  const num = Number(bytes) || 0;
  if (num <= 0) return '0 B';
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
}

function formatCreatedDate(isoString) {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return String(isoString);
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function calculateQuotationFinancials(doc) {
  const headingTotals = {};
  const subHeadingTotals = {};
  let executionTotal = 0;

  const computeSubHeadingSum = (sub) => {
    const directRowsSum = (sub.items || []).reduce(
      (acc, row) => acc + (Number(row.qty) || 0) * (Number(row.unitPrice) || 0),
      0
    );
    const childSubSum = (sub.subHeadings || []).reduce(
      (acc, childSub) => acc + computeSubHeadingSum(childSub),
      0
    );
    const total = directRowsSum + childSubSum;
    subHeadingTotals[sub.id] = total;
    return total;
  };

  (doc.executionHeadings || []).forEach((hdg) => {
    let hdgSum = 0;
    (hdg.subHeadings || []).forEach((sub) => {
      hdgSum += computeSubHeadingSum(sub);
    });
    headingTotals[hdg.id] = hdgSum;
    executionTotal += hdgSum;
  });

  const categoryTotals = {};
  let serviceTotal = 0;

  (doc.serviceCategories || []).forEach((cat) => {
    const pct = Number(cat.percentage) || 0;
    const amt = (executionTotal * pct) / 100;
    categoryTotals[cat.id] = amt;
    serviceTotal += amt;
  });

  const grandSummaryTotal = executionTotal + serviceTotal;

  return {
    headingTotals,
    subHeadingTotals,
    executionTotal,
    categoryTotals,
    serviceTotal,
    grandSummaryTotal,
  };
}

function ArchemistLogoMark() {
  return (
    <svg
      width="56"
      height="56"
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="shrink-0"
      aria-label="Archemist Corporate Emblem"
    >
      {/* Left Precision Gear Arc */}
      <path
        d="M27 15C18.7 16.4 12.5 23.6 12.5 32.3C12.5 41.1 18.8 48.3 27.2 49.7"
        stroke="#6B7280"
        strokeWidth="6.5"
        strokeLinecap="butt"
      />
      {/* Gear Teeth */}
      <rect x="6.5" y="29.5" width="5" height="5.5" rx="0.8" fill="#6B7280" />
      <rect
        x="9.5"
        y="19.5"
        width="5"
        height="5"
        rx="0.8"
        transform="rotate(-32 9.5 19.5)"
        fill="#6B7280"
      />
      <rect
        x="11.5"
        y="40.5"
        width="5"
        height="5"
        rx="0.8"
        transform="rotate(32 11.5 40.5)"
        fill="#6B7280"
      />
      <rect
        x="19.5"
        y="48"
        width="5"
        height="5"
        rx="0.8"
        transform="rotate(62 19.5 48)"
        fill="#6B7280"
      />

      {/* Architectural Drafting Compass in Archemist Gold */}
      <circle cx="33" cy="12" r="4.2" fill="#F2A900" />
      <circle cx="33" cy="12" r="1.6" fill="#FFFFFF" />
      <path d="M31 15.5L22.5 52L26.5 53.5L33 21.5" fill="#F2A900" />
      <path d="M35 15.5L43.5 52L39.5 53.5L33 21.5" fill="#F2A900" />
      <rect x="26" y="36" width="14" height="3.2" rx="1" fill="#F2A900" />

      {/* Dashed Orbital Sweep */}
      <ellipse
        cx="33"
        cy="34"
        rx="16"
        ry="6.5"
        transform="rotate(-18 33 34)"
        stroke="#6B7280"
        strokeWidth="1.6"
        strokeDasharray="3 2.5"
      />
    </svg>
  );
}

export function createDefaultQuotation(overrides = {}) {
  const uniqueSuffix = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  return {
    id: overrides.id || `quo-${uniqueSuffix}`,
    name: overrides.name || 'Divyasai Conchem — Croda EWB Interiors',
    recipientLine1: 'Divyasai Conchem',
    recipientLine2: 'Taloja',
    recipientLine3: '',
    quoNo: 'QUO/ABCPL#261023',
    quoDate: '26.10.2026',
    scopeOfWork:
      'The scope of work encompasses the Cubical and Cabin Area , Training Area, Recreation Area , at Engineering Works Building Area at Croda Chemicals',
    executionHeadings: [
      {
        id: `hdg-1-${uniqueSuffix}`,
        code: 'A',
        title: 'Civil, Partition & Interior Execution Works',
        subHeadings: [
          {
            id: `sub-1-${uniqueSuffix}`,
            code: 'A.1',
            title: 'Cubical, Cabin & Workstation Area',
            subHeadings: [],
            items: [
              {
                id: `row-1-${uniqueSuffix}`,
                srNo: '1',
                description:
                  'Supply & Installation of Modular Acoustic Glass Partition System',
                specifications:
                  '12mm toughened clear glass with anodized aluminum slim profile (100mm x 45mm), EPDM gaskets, and acoustic sealant',
                brand: 'Saint-Gobain / Dorma',
                qty: 450,
                unit: 'Sq.ft',
                unitPrice: 1250,
              },
              {
                id: `row-2-${uniqueSuffix}`,
                srNo: '2',
                description:
                  'Gypsum Board False Ceiling with Acoustic Mineral Fiber Grid',
                specifications:
                  '12.5mm Gypboard with GI perimeter channels, intermediate channels, and 600x600mm mineral fiber acoustic tiles',
                brand: 'Saint-Gobain Gyproc / Armstrong',
                qty: 820,
                unit: 'Sq.ft',
                unitPrice: 185,
              },
            ],
          },
          {
            id: `sub-2-${uniqueSuffix}`,
            code: 'A.2',
            title: 'Training & Recreation Area Finishes',
            subHeadings: [],
            items: [
              {
                id: `row-3-${uniqueSuffix}`,
                srNo: '1',
                description:
                  'Vitrified Heavy-Duty Double Charge Flooring Tiles',
                specifications:
                  '800x800mm anti-skid matte finish tiles laid with polymer-modified tile adhesive and epoxy grouting',
                brand: 'Kajaria / Somany',
                qty: 640,
                unit: 'Sq.ft',
                unitPrice: 210,
              },
              {
                id: `row-4-${uniqueSuffix}`,
                srNo: '2',
                description:
                  'Executive Cabin & Training Room Custom Laminate Workstations',
                specifications:
                  '18mm BWP marine plywood carcass finished with 1.0mm textured laminate, PVC edge banding, and soft-close channels',
                brand: 'Greenply / Merino / Hettich',
                qty: 12,
                unit: 'Nos',
                unitPrice: 12650,
              },
            ],
          },
        ],
      },
    ],
    executionTotalLabel: 'Total Project Execution Cost : "I"',
    serviceCategories: [
      {
        id: `srv-cat-1-${uniqueSuffix}`,
        srNo: '1',
        title: 'Detailed Designing Services',
        percentage: 3.5,
        unitPriceSuffix: 'of Total project cost',
        items: [
          {
            id: `srv-1-1-${uniqueSuffix}`,
            srNo: '1.1',
            description: 'Initial Site Survey and Assessment',
            specifications:
              'Site visit, measurement, and assessment of existing conditions',
          },
          {
            id: `srv-1-2-${uniqueSuffix}`,
            srNo: '1.2',
            description: 'Architectural Design',
            specifications:
              'Preparation of architectural drawings and layouts',
          },
          {
            id: `srv-1-3-${uniqueSuffix}`,
            srNo: '1.3',
            description: 'Plumbing and Electrical Design',
            specifications: 'Design and layout of plumbing',
          },
          {
            id: `srv-1-4-${uniqueSuffix}`,
            srNo: '1.4',
            description: 'Material Specification and Procurement',
            specifications:
              'Detailed specification of materials to be used and procurement assistance',
          },
        ],
      },
      {
        id: `srv-cat-2-${uniqueSuffix}`,
        srNo: '2',
        title: 'Project Management',
        percentage: 3,
        unitPriceSuffix: 'of Total project cost',
        items: [
          {
            id: `srv-2-1-${uniqueSuffix}`,
            srNo: '2.1',
            description: 'Project Manager',
            specifications:
              'Dedicated project manager to oversee the entire project',
          },
          {
            id: `srv-2-2-${uniqueSuffix}`,
            srNo: '2.2',
            description: 'Progress Updates and Site Meetings',
            specifications:
              'Regular updates and meetings to ensure transparency and client satisfaction',
          },
        ],
      },
    ],
    serviceTotalLabel: 'Total Project Service Charges : "J"',
    summaryExecutionLabel: 'Total Project Execution Cost : "I"',
    summaryServiceLabel: 'Total Project Service Charges : "J"',
    summaryGrandLabel: 'Total Amount',
    paymentTerms: `Payment terms for the project are as follows:
a. 50% advance payment upon signing the contract and submission of design
b. 20% payment upon completion of demolition
c. 20% upon completion of Raw Carpentry Works
d. 10% upon final completion and handover.`,
    duration:
      'The estimated project duration is approximately 180 Days from the commencement of work. This includes the demolition phase, design and planning phase, construction phase, and final finishing touches.',
    termsAndConditions: `1. Permits: The client shall be responsible for obtaining all necessary permits and approvals required for the construction project, including but not limited to building permits, environmental permits, and any other relevant permits as per local regulations.
2. Site Clearing: The client shall ensure that the construction site is cleared and made ready for construction activities before the commencement of the project. This includes the removal of any existing structures, debris, or obstructions that may hinder the construction process.
3. Site Office Provision: The client shall provide a designated site office equipped with air conditioning, WIFI connectivity, water supply, and electricity. The site office shall have a seating capacity of at least four persons and shall be made available to the contractor free of cost for the duration of the project.
4. Work Hours Permit: The client shall obtain the necessary permits to allow construction activities to be carried out for 24 hours a day, if required by the project schedule. Any restrictions on work hours imposed by local authorities shall be communicated to the contractor in advance.
5. Storage Area: The client shall allocate a separate storage area with locks, totaling a minimum of 100 square feet, on the construction site. This storage area shall be provided free of cost to the contractor for the storage of tools, equipment, and materials required for the project.
6. Utilities Provision: The client shall provide water and electricity connections to the construction site at no cost to the contractor. Adequate water and electricity supply shall be maintained throughout the duration of the project to meet the needs of the contractor's team and laborers.
7. Indemnity: The client shall indemnify and hold harmless the contractor against any claims, damages, or liabilities arising from the client's failure to comply with the terms and conditions related to permits, site provisions, and utilities as specified herein.
8. Site Inspection: Prior to commencing work, the client shall conduct a thorough site inspection with the vendor to identify any existing site conditions, hazards, or obstacles that may impact the construction process. The client shall provide necessary assistance and information to ensure the safety and efficiency of the work.
9. Change Orders: Any changes to the scope of work must be documented through written change orders approved by both parties. The client shall be responsible for any additional costs or delays resulting from approved change orders.
10. Force Majeure: Neither party shall be liable for any delays or failures to perform its obligations under this agreement due to circumstances beyond its reasonable control, including but not limited to acts of God, natural disasters, war, terrorism, or government actions.
11. Insurance: The client shall maintain adequate insurance coverage, including but not limited to general liability insurance, to protect against any claims or losses arising from the construction project. The vendor shall be named as an additional insured on the client's insurance policy.
12. Payment: The client shall make timely payments to the vendor in accordance with the payment terms specified in the agreement. Failure to make payments as agreed may result in suspension of work until payment is received, and the client shall be liable for any additional costs incurred by the vendor as a result of the delay.
13. Dispute Resolution: Any disputes arising from this agreement shall be resolved through good faith negotiations between the parties. If a resolution cannot be reached, either party may seek mediation or arbitration in accordance with the laws of the jurisdiction.
14. Confidentiality: Both parties shall maintain confidentiality regarding proprietary information exchanged during the course of the project. This includes but is not limited to project plans, designs, and financial information.
15. Completion Guarantee: The vendor guarantees that the completed work will conform to the specifications and standards outlined in the agreement. Any defects or deficiencies in the workmanship shall be rectified by the vendor at no additional cost to the client.
16. Termination: Either party may terminate the agreement for cause upon written notice if the other party fails to cure a material breach of the agreement within a specified timeframe. Termination shall not relieve the parties of their obligations accrued prior to termination.`,
    closingThankYou: 'Thanking you and assuring best professional services.',
    signatureImage: null,
    signatureFileName: '',
    signatureIsImage: false,
    signatoryName: 'Ar. Jayesh Kulkarni',
    signatoryRole: 'Director',
    bankName: 'Punjab national',
    branchName: 'New Panvel',
    bankIfsc: 'PUNB0120210',
    bankAccountNo: '12021012000755',
    contactNo: '+91 - 9167 240 247',
    emailId: 'accounts@archemist.in',
    ...overrides,
  };
}

// Recursively re-index all Headings (A, B, C...), Sub-Headings (A.1, A.1.1, B.1, B.2...), and Rows (1, 2, 3...)
function recomputeExecutionCodes(headings, renumberHeadings = true) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

  const reindexSubHeadings = (subList, parentCode) =>
    (subList || []).map((sub, subIdx) => {
      const currentCode = `${parentCode}.${subIdx + 1}`;
      return {
        ...sub,
        code: currentCode,
        items: (sub.items || []).map((row, rowIdx) => ({
          ...row,
          srNo: String(rowIdx + 1),
        })),
        subHeadings: reindexSubHeadings(sub.subHeadings || [], currentCode),
      };
    });

  return (headings || []).map((hdg, hdgIdx) => {
    const fallbackCode = alphabet[hdgIdx] || `H${hdgIdx + 1}`;
    const hdgCode = renumberHeadings
      ? fallbackCode
      : (hdg.code && String(hdg.code).trim()) || fallbackCode;
    return {
      ...hdg,
      code: hdgCode,
      subHeadings: reindexSubHeadings(hdg.subHeadings || [], hdgCode),
    };
  });
}

export function createBlankQuotation(overrides = {}) {
  const uniqueSuffix = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  return {
    ...createDefaultQuotation(),
    id: overrides.id || `quo-${uniqueSuffix}`,
    name: overrides.name || 'New Quotation',
    recipientLine1: '',
    recipientLine2: '',
    recipientLine3: '',
    quoNo: '',
    quoDate: '',
    scopeOfWork: '',
    executionHeadings: recomputeExecutionCodes([
      {
        id: `hdg-1-${uniqueSuffix}`,
        code: 'A',
        title: '',
        subHeadings: [
          {
            id: `sub-1-${uniqueSuffix}`,
            code: 'A.1',
            title: '',
            subHeadings: [],
            items: [
              {
                id: `row-1-${uniqueSuffix}`,
                srNo: '1',
                description: '',
                specifications: '',
                brand: '',
                qty: '',
                unit: '',
                unitPrice: '',
              },
            ],
          },
        ],
      },
    ]),
    ...overrides,
  };
}

export const QUOTATIONS_STORAGE_KEY = 'archemist_finance_quotations_v1';

function normalizeInitialQuotations(initialData) {
  try {
    const savedRaw = localStorage.getItem(QUOTATIONS_STORAGE_KEY);
    if (savedRaw) {
      const parsed = JSON.parse(savedRaw);
      if (Array.isArray(parsed)) {
        return parsed.map((item, idx) => ({
          ...createBlankQuotation(),
          ...item,
          id: item.id || `quo-saved-${idx + 1}`,
          name: item.name || item.recipientLine1 || `Quotation #${idx + 1}`,
          executionHeadings: recomputeExecutionCodes(
            item.executionHeadings || [],
            true
          ),
        }));
      }
    }
  } catch (err) {
    console.warn('Could not read quotations from localStorage:', err);
  }

  if (Array.isArray(initialData) && initialData.length > 0) {
    return initialData.map((item, idx) => ({
      ...createDefaultQuotation(),
      ...item,
      id: item.id || `quo-init-${idx + 1}`,
      name: item.name || item.recipientLine1 || `Quotation ${idx + 1}`,
    }));
  }
  if (initialData && typeof initialData === 'object') {
    return [
      {
        ...createDefaultQuotation(),
        ...initialData,
        id: initialData.id || 'quo-default-1',
        name:
          initialData.name ||
          initialData.recipientLine1 ||
          'Divyasai Conchem — Croda EWB Interiors',
      },
    ];
  }
  return [createDefaultQuotation({ id: 'quo-default-1' })];
}

// ============================================================================
// MAIN MULTI-QUOTATION DIRECTORY + INLINE-EDITABLE QUOTATION COMPONENT
// ============================================================================

/**
 * @param {{ initialData?: any, onSave?: ((next: any) => void) | null, onPrint?: ((doc: any, fin: any) => void) | null }} props
 */
export function QuotationPage({ initialData = null, onSave = null, onPrint = null }) {
  const [quotations, setQuotations] = useState(() =>
    normalizeInitialQuotations(initialData)
  );
  // Default view is the Quotations Directory List (activeQuotationId === null)
  const [activeQuotationId, setActiveQuotationId] = useState(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [autosaveState, setAutosaveState] = useState('idle'); // 'idle' | 'saving' | 'saved'

  // Inline name editing state (used both in Directory list and in Open Editor bar)
  const [editingNameId, setEditingNameId] = useState(null);
  const [editingNameDraft, setEditingNameDraft] = useState('');

  // Search & Autofill dropdown state for Quotations Directory
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchDropdownOpen, setIsSearchDropdownOpen] = useState(false);
  const [highlightedSuggestionIdx, setHighlightedSuggestionIdx] = useState(0);

  // Supabase `public."Items"` catalog state & active line-item search/select picker state
  const [catalogItems, setCatalogItems] = useState([]);
  const [isLoadingCatalogItems, setIsLoadingCatalogItems] = useState(false);
  const [catalogItemsError, setCatalogItemsError] = useState(null);
  const [activeItemPickerRowId, setActiveItemPickerRowId] = useState(null);
  const [itemPickerQuery, setItemPickerQuery] = useState('');
  const [highlightedCatalogIdx, setHighlightedCatalogIdx] = useState(0);
  const itemPickerContainerRef = useRef(null);
  const hasFetchedCatalogRef = useRef(false);

  const loadCatalogItems = useCallback(async (search = '') => {
    setIsLoadingCatalogItems(true);
    setCatalogItemsError(null);
    try {
      const items = await fetchCatalogItems(search);
      setCatalogItems((prev) => {
        if (!String(search || '').trim()) {
          return items;
        }
        // Merge search results into existing catalog items without duplicates
        const map = new Map();
        prev.forEach((it) =>
          map.set(`${it.sr_no}::${it.item_description}`, it)
        );
        items.forEach((it) =>
          map.set(`${it.sr_no}::${it.item_description}`, it)
        );
        return Array.from(map.values()).sort(
          (a, b) => (Number(a.sr_no) || 0) - (Number(b.sr_no) || 0)
        );
      });
    } catch (err) {
      console.warn(`Error loading ${ITEMS_TABLE} from Supabase:`, err);
      setCatalogItemsError(err?.message || `Failed to load ${ITEMS_TABLE}`);
    } finally {
      setIsLoadingCatalogItems(false);
    }
  }, []);

  // Load `public."Items"` once on mount (or when opening a quotation if not yet attempted)
  useEffect(() => {
    if (hasFetchedCatalogRef.current) return;
    hasFetchedCatalogRef.current = true;
    loadCatalogItems('');
  }, [loadCatalogItems]);

  useEffect(() => {
    if (activeQuotationId && !hasFetchedCatalogRef.current && catalogItems.length === 0) {
      hasFetchedCatalogRef.current = true;
      loadCatalogItems('');
    }
  }, [activeQuotationId, catalogItems.length, loadCatalogItems]);

  // Debounced live Supabase search when typing inside an open line-item picker
  useEffect(() => {
    if (!activeItemPickerRowId) return;
    const trimmed = itemPickerQuery.trim();
    if (!trimmed) return;
    const timer = setTimeout(() => {
      loadCatalogItems(trimmed);
    }, 220);
    return () => clearTimeout(timer);
  }, [activeItemPickerRowId, itemPickerQuery, loadCatalogItems]);

  // Close active line-item picker when clicking outside
  useEffect(() => {
    if (!activeItemPickerRowId) return;
    const handleOutsideMouseDown = (e) => {
      if (
        itemPickerContainerRef.current &&
        !itemPickerContainerRef.current.contains(e.target)
      ) {
        setActiveItemPickerRowId(null);
      }
    };
    document.addEventListener('mousedown', handleOutsideMouseDown);
    return () => document.removeEventListener('mousedown', handleOutsideMouseDown);
  }, [activeItemPickerRowId]);

  // Filtered `public."Items"` + ARC schedule matching 2-letter prefixes, initials, item codes, and words
  const filteredCatalogItems = useMemo(() => {
    const q = itemPickerQuery.trim();
    if (!q) return catalogItems;
    const searchable = catalogItems.map((item) => ({
      id: item.key,
      itemName: item.item_description || '',
      itemCode: item.item_code || '',
      specification: item.specifications || '',
      brand: item.manufacturer_brand || '',
      unit: item.unit || '',
      arcRate: item.arc_rate,
      isArcItem: item.isArcItem,
      raw: item,
    }));
    return searchBoqCatalogSmart(searchable, q, 50).map((s) => s.raw);
  }, [catalogItems, itemPickerQuery]);

  // Track in-flight Supabase autosave per quotation ID to prevent duplicate inserts
  const inFlightSaveRef = useRef({});
  const dirtyDocIdsRef = useRef(new Set());
  const [editTick, setEditTick] = useState(0);
  const autosaveClearTimerRef = useRef(null);
  const localPersistTimerRef = useRef(null);
  const latestQuotationsRef = useRef(quotations);
  const onSaveRef = useRef(onSave);
  const hasSyncedSupabaseRef = useRef(false);

  useEffect(() => {
    onSaveRef.current = onSave;
  }, [onSave]);

  useEffect(() => {
    latestQuotationsRef.current = quotations;
  }, [quotations]);

  useEffect(() => {
    return () => {
      if (localPersistTimerRef.current) clearTimeout(localPersistTimerRef.current);
      if (autosaveClearTimerRef.current) clearTimeout(autosaveClearTimerRef.current);
    };
  }, []);

  const scheduleLocalStoragePersist = useCallback((nextList) => {
    if (localPersistTimerRef.current) {
      clearTimeout(localPersistTimerRef.current);
    }
    localPersistTimerRef.current = setTimeout(() => {
      try {
        localStorage.setItem(QUOTATIONS_STORAGE_KEY, JSON.stringify(nextList));
      } catch (err) {
        console.warn('Could not save quotations to localStorage:', err);
      }
    }, 450);
  }, []);

  // Helper to update the active quotation (or any quotation by ID), debounced persist to localStorage, and trigger onSave
  const updateQuotationsList = useCallback(
    (updater, { markDirtyId = null, immediatePersist = false } = {}) => {
      if (markDirtyId) {
        dirtyDocIdsRef.current.add(markDirtyId);
        setEditTick((n) => n + 1);
      }
      setQuotations((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        if (immediatePersist) {
          if (localPersistTimerRef.current) clearTimeout(localPersistTimerRef.current);
          try {
            localStorage.setItem(QUOTATIONS_STORAGE_KEY, JSON.stringify(next));
          } catch (err) {
            console.warn('Could not save quotations to localStorage:', err);
          }
        } else {
          scheduleLocalStoragePersist(next);
        }
        if (onSaveRef.current) onSaveRef.current(next);
        return next;
      });
    },
    [scheduleLocalStoragePersist]
  );

  // On mount (runs once), sync with Supabase `quotation_files` so any DB records are reflected on the main Quotation page
  useEffect(() => {
    if (hasSyncedSupabaseRef.current) return;
    hasSyncedSupabaseRef.current = true;
    let isMounted = true;
    (async () => {
      try {
        const { data: dbRows, error } = await supabase
          .from(QUOTATION_TABLE)
          .select('id, title, file_name, file_path, file_url, file_size_bytes, created_at')
          .order('created_at', { ascending: false });

        if (error || !Array.isArray(dbRows) || !isMounted) return;

        // Try loading companion JSON data for any DB row that isn't already in localStorage
        const currentLocal = normalizeInitialQuotations(initialData);
        const merged = [...currentLocal];

        for (const row of dbRows) {
          const matchIdx = merged.findIndex(
            (q) =>
              q.supabaseId === row.id ||
              (row.file_path && q.file_path === row.file_path) ||
              (row.title &&
                `${(q.quoNo || '').trim()} - ${(q.recipientLine1 || q.name || '').trim()}` ===
                  row.title)
          );

          if (matchIdx !== -1) {
            merged[matchIdx] = {
              ...merged[matchIdx],
              supabaseId: row.id,
              file_path: row.file_path || merged[matchIdx].file_path,
              file_url: row.file_url || merged[matchIdx].file_url,
            };
          } else {
            // Attempt to restore full JSON snapshot if stored in `quotation-files` bucket
            let restoredQuo = null;
            if (row.file_path) {
              const jsonPath = row.file_path.replace(/\.pdf$/i, '.json');
              try {
                const { data: jsonBlob, error: dlErr } = await supabase.storage
                  .from(QUOTATION_BUCKET)
                  .download(jsonPath);
                if (!dlErr && jsonBlob) {
                  const text = await jsonBlob.text();
                  const parsedJson = JSON.parse(text);
                  if (parsedJson && typeof parsedJson === 'object') {
                    restoredQuo = {
                      ...createBlankQuotation(),
                      ...parsedJson,
                      supabaseId: row.id,
                      file_path: row.file_path,
                      file_url: row.file_url,
                    };
                  }
                }
              } catch {
                // Ignore if companion JSON does not exist for legacy PDF rows
              }
            }

            if (!restoredQuo) {
              const rawTitle = (row.title || '').trim();
              const parts = rawTitle.split(' - ');
              const parsedQuoNo = parts.length > 1 ? parts[0].trim() : '';
              const parsedClient =
                parts.length > 1
                  ? parts.slice(1).join(' - ').trim()
                  : rawTitle || 'Saved Quotation';
              restoredQuo = createBlankQuotation({
                id: `quo-db-${row.id}`,
                supabaseId: row.id,
                name: rawTitle || parsedClient,
                quoNo: parsedQuoNo,
                recipientLine1: parsedClient,
                quoDate: row.created_at
                  ? new Date(row.created_at).toLocaleDateString('en-IN')
                  : '',
                file_path: row.file_path,
                file_url: row.file_url,
              });
            }

            merged.push(restoredQuo);
          }
        }

        if (isMounted) {
          updateQuotationsList(merged, { immediatePersist: true });
        }
      } catch (err) {
        console.warn('Supabase initial sync warning:', err);
      }
    })();

    return () => {
      isMounted = false;
    };
  }, [initialData, updateQuotationsList]);

  // Filter quotations matching the typed search query for both the autofill dropdown and list
  const matchingQuotations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return quotations;
    return quotations.filter((quo) => {
      const displayName = (
        quo.name ||
        quo.recipientLine1 ||
        'Untitled Quotation'
      ).toLowerCase();
      const quoNo = (quo.quoNo || '').toLowerCase();
      const client = (quo.recipientLine1 || '').toLowerCase();
      const location = (quo.recipientLine2 || '').toLowerCase();
      const date = (quo.quoDate || '').toLowerCase();
      const scope = (quo.scopeOfWork || '').toLowerCase();
      return (
        displayName.includes(q) ||
        quoNo.includes(q) ||
        client.includes(q) ||
        location.includes(q) ||
        date.includes(q) ||
        scope.includes(q)
      );
    });
  }, [quotations, searchQuery]);

  const handleSelectSearchSuggestion = (quo) => {
    const dispName = quo.name || quo.recipientLine1 || quo.quoNo || 'Quotation';
    setSearchQuery(dispName);
    setIsSearchDropdownOpen(false);
    setActiveQuotationId(quo.id);
  };

  // Currently active quotation object (when editor is open)
  const doc = useMemo(
    () => quotations.find((q) => q.id === activeQuotationId) || null,
    [quotations, activeQuotationId]
  );

  const setActiveDoc = (updater) => {
    if (!activeQuotationId) return;
    updateQuotationsList(
      (prev) =>
        prev.map((q) => {
          if (q.id !== activeQuotationId) return q;
          return typeof updater === 'function' ? updater(q) : { ...q, ...updater };
        }),
      { markDirtyId: activeQuotationId }
    );
  };

  // Start inline editing a quotation's display name
  const startEditingName = (quo, e) => {
    if (e) e.stopPropagation();
    setEditingNameId(quo.id);
    setEditingNameDraft(quo.name || quo.recipientLine1 || 'Untitled Quotation');
  };

  // Commit inline name change and sync to Supabase if already stored in DB
  const saveEditingName = async (quoId, e) => {
    if (e) e.stopPropagation();
    const trimmed = editingNameDraft.trim();
    setEditingNameId(null);
    setEditingNameDraft('');

    let targetQuo = null;
    updateQuotationsList(
      (prev) =>
        prev.map((q) => {
          if (q.id !== quoId) return q;
          const updated = {
            ...q,
            name: trimmed || q.recipientLine1 || 'Untitled Quotation',
          };
          targetQuo = updated;
          return updated;
        }),
      { immediatePersist: true, markDirtyId: quoId }
    );

    if (targetQuo?.supabaseId && trimmed) {
      const newTitle = targetQuo.quoNo
        ? `${targetQuo.quoNo} - ${trimmed}`
        : trimmed;
      try {
        await supabase
          .from(QUOTATION_TABLE)
          .update({ title: newTitle })
          .eq('id', targetQuo.supabaseId);
      } catch (err) {
        console.warn('Could not update title in Supabase:', err);
      }
    }
  };

  // Create a brand new blank quotation template and open it immediately on the same page
  const handleAddNewQuotation = () => {
    const nextIndex = quotations.length + 1;
    const newQuo = createBlankQuotation({
      id: `quo-${Date.now()}`,
      name: `Quotation #${nextIndex}`,
    });
    updateQuotationsList((prev) => [newQuo, ...prev], {
      immediatePersist: true,
      markDirtyId: newQuo.id,
    });
    setActiveQuotationId(newQuo.id);
  };

  // Delete a quotation from local state AND from Supabase (`quotation-files` bucket + `quotation_files` table)
  const handleDeleteQuotation = async (quoId, e) => {
    if (e) e.stopPropagation();
    const targetQuo = quotations.find((q) => q.id === quoId);

    updateQuotationsList((prev) => prev.filter((q) => q.id !== quoId), {
      immediatePersist: true,
    });
    if (activeQuotationId === quoId) {
      setActiveQuotationId(null);
    }
    if (editingNameId === quoId) {
      setEditingNameId(null);
    }

    if (targetQuo) {
      try {
        const pdfPath = targetQuo.file_path || `quotations/${targetQuo.id}.pdf`;
        const jsonPath = pdfPath.replace(/\.pdf$/i, '.json');
        await supabase.storage
          .from(QUOTATION_BUCKET)
          .remove([pdfPath, jsonPath]);

        if (targetQuo.supabaseId) {
          await supabase
            .from(QUOTATION_TABLE)
            .delete()
            .eq('id', targetQuo.supabaseId);
        } else {
          await supabase
            .from(QUOTATION_TABLE)
            .delete()
            .eq('file_path', pdfPath);
        }
      } catch (err) {
        console.warn('Error removing quotation from Supabase:', err);
      }
    }
  };

  // Update top-level document field inside the open quotation
  const updateField = (field, value) => {
    setActiveDoc((prev) => ({ ...prev, [field]: value }));
  };

  // Recursive helper to update sub-headings at up to 4 levels deep
  const mapSubHeadingsDeep = (list, targetId, updater) =>
    (list || []).map((sub) => {
      if (sub.id === targetId) {
        return updater(sub);
      }
      if (sub.subHeadings && sub.subHeadings.length > 0) {
        return {
          ...sub,
          subHeadings: mapSubHeadingsDeep(sub.subHeadings, targetId, updater),
        };
      }
      return sub;
    });

  // Recursive helper to remove a sub-heading at any depth
  const filterSubHeadingsDeep = (list, targetId) =>
    (list || [])
      .filter((sub) => sub.id !== targetId)
      .map((sub) => ({
        ...sub,
        subHeadings: filterSubHeadingsDeep(sub.subHeadings, targetId),
      }));

  // Execution Heading handlers (under Part i. Execution Cost)
  const updateHeadingField = (hdgId, field, value) => {
    setActiveDoc((prev) => {
      const updated = prev.executionHeadings.map((hdg) =>
        hdg.id === hdgId ? { ...hdg, [field]: value } : hdg
      );
      return {
        ...prev,
        executionHeadings:
          field === 'code' ? recomputeExecutionCodes(updated, false) : updated,
      };
    });
  };

  const addHeading = () => {
    if (!doc) return;
    const newHeading = {
      id: `hdg-${Date.now()}`,
      code: '',
      title: '',
      subHeadings: [
        {
          id: `sub-${Date.now()}-1`,
          code: '',
          title: '',
          subHeadings: [],
          items: [
            {
              id: `row-${Date.now()}-1`,
              srNo: '1',
              description: '',
              specifications: '',
              brand: '',
              qty: '',
              unit: '',
              unitPrice: '',
            },
          ],
        },
      ],
    };
    setActiveDoc((prev) => ({
      ...prev,
      executionHeadings: recomputeExecutionCodes(
        [...prev.executionHeadings, newHeading],
        true
      ),
    }));
  };

  const removeHeading = (hdgId) => {
    if (!doc || doc.executionHeadings.length <= 1) return;
    setActiveDoc((prev) => ({
      ...prev,
      executionHeadings: recomputeExecutionCodes(
        prev.executionHeadings.filter((hdg) => hdg.id !== hdgId),
        true
      ),
    }));
  };

  // Add a Sub-Heading directly under a Heading (Level 1) or under another Sub-Heading (Levels 2, 3, 4)
  const addSubHeading = (hdgId, parentSubId = null) => {
    setActiveDoc((prev) => {
      const updated = prev.executionHeadings.map((hdg) => {
        if (hdg.id !== hdgId) return hdg;
        if (!parentSubId) {
          return {
            ...hdg,
            subHeadings: [
              ...hdg.subHeadings,
              {
                id: `sub-${Date.now()}`,
                code: '',
                title: '',
                subHeadings: [],
                items: [
                  {
                    id: `row-${Date.now()}-1`,
                    srNo: '1',
                    description: '',
                    specifications: '',
                    brand: '',
                    qty: '',
                    unit: '',
                    unitPrice: '',
                  },
                ],
              },
            ],
          };
        }
        return {
          ...hdg,
          subHeadings: mapSubHeadingsDeep(hdg.subHeadings, parentSubId, (parentSub) => {
            const children = parentSub.subHeadings || [];
            const hasOnlyBlankItems =
              (parentSub.items || []).length > 0 &&
              (parentSub.items || []).every(
                (r) =>
                  !r.description &&
                  !r.specifications &&
                  !r.brand &&
                  !r.qty &&
                  !r.unitPrice
              );
            return {
              ...parentSub,
              items: hasOnlyBlankItems ? [] : parentSub.items,
              subHeadings: [
                ...children,
                {
                  id: `sub-${Date.now()}`,
                  code: '',
                  title: '',
                  subHeadings: [],
                  items: [
                    {
                      id: `row-${Date.now()}-1`,
                      srNo: '1',
                      description: '',
                      specifications: '',
                      brand: '',
                      qty: '',
                      unit: '',
                      unitPrice: '',
                    },
                  ],
                },
              ],
            };
          }),
        };
      });

      return {
        ...prev,
        executionHeadings: recomputeExecutionCodes(updated, false),
      };
    });
  };

  const updateSubHeadingField = (hdgId, subId, field, value) => {
    setActiveDoc((prev) => ({
      ...prev,
      executionHeadings: prev.executionHeadings.map((hdg) => {
        if (hdg.id !== hdgId) return hdg;
        return {
          ...hdg,
          subHeadings: mapSubHeadingsDeep(hdg.subHeadings, subId, (sub) => ({
            ...sub,
            [field]: value,
          })),
        };
      }),
    }));
  };

  const removeSubHeading = (hdgId, subId) => {
    setActiveDoc((prev) => {
      const updated = prev.executionHeadings.map((hdg) => {
        if (hdg.id !== hdgId) return hdg;
        return {
          ...hdg,
          subHeadings: filterSubHeadingsDeep(hdg.subHeadings, subId),
        };
      });
      return {
        ...prev,
        executionHeadings: recomputeExecutionCodes(updated, false),
      };
    });
  };

  // Row item handlers under any Sub-Heading depth
  const addRowToSubHeading = (hdgId, subId) => {
    const newRowId = createQuotationRowId();
    setActiveDoc((prev) => {
      const updated = prev.executionHeadings.map((hdg) => {
        if (hdg.id !== hdgId) return hdg;
        return {
          ...hdg,
          subHeadings: mapSubHeadingsDeep(hdg.subHeadings, subId, (sub) => ({
            ...sub,
            items: [
              ...sub.items,
              {
                id: newRowId,
                srNo: String(sub.items.length + 1),
                description: '',
                specifications: '',
                brand: '',
                qty: '',
                unit: '',
                unitPrice: '',
              },
            ],
          })),
        };
      });
      return {
        ...prev,
        executionHeadings: recomputeExecutionCodes(updated, false),
      };
    });
    // Automatically open the `public."Items"` search & select dropdown on the newly added row
    setActiveItemPickerRowId(newRowId);
    setItemPickerQuery('');
    setHighlightedCatalogIdx(0);
    if (catalogItems.length === 0) {
      loadCatalogItems('');
    }
  };

  // Auto-fill item_description, specifications, manufacturer_brand, and unit from catalog into a line item row
  const selectCatalogItemForRow = (hdgId, subId, rowId, catalogItem) => {
    if (!catalogItem) return;
    setActiveDoc((prev) => ({
      ...prev,
      executionHeadings: prev.executionHeadings.map((hdg) => {
        if (hdg.id !== hdgId) return hdg;
        return {
          ...hdg,
          subHeadings: mapSubHeadingsDeep(hdg.subHeadings, subId, (sub) => ({
            ...sub,
            items: sub.items.map((row) =>
              row.id === rowId
                ? {
                    ...row,
                    itemCode: catalogItem.item_code || row.itemCode,
                    arcRate: catalogItem.arc_rate ?? row.arcRate,
                    description: catalogItem.item_description ?? '',
                    specifications: catalogItem.specifications ?? '',
                    brand: catalogItem.manufacturer_brand ?? '',
                    unit: catalogItem.unit ?? '',
                  }
                : row
            ),
          })),
        };
      }),
    }));
    setActiveItemPickerRowId(null);
    setItemPickerQuery('');
    setHighlightedCatalogIdx(0);
    setTimeout(() => {
      syncAllTextareas();
    }, 0);
  };

  // Batch-apply matching Croda ARC rates onto all matched Quotation line items
  const applyArcRatesToQuotation = () => {
    if (!doc) return;
    let updatedCount = 0;

    const patchSubHeadingItems = (subs) =>
      (subs || []).map((sub) => ({
        ...sub,
        items: (sub.items || []).map((row) => {
          const match = matchBoqRowToArcItem({
            itemCode: row.itemCode,
            itemName: row.description,
            specification: row.specifications,
            unit: row.unit,
          });
          const targetRate = row.arcRate || match.arcItem?.arcRate;
          if (!targetRate) return row;
          const existingRate = Number(row.unitPrice) || 0;
          if (existingRate > 0 && row.rateSource !== 'arc') return row;
          updatedCount += 1;
          return {
            ...row,
            itemCode: row.itemCode || match.arcItem?.itemCode,
            arcRate: targetRate,
            unitPrice: targetRate,
            rateSource: 'arc',
          };
        }),
        subHeadings: patchSubHeadingItems(sub.subHeadings),
      }));

    setActiveDoc((prev) => ({
      ...prev,
      executionHeadings: (prev.executionHeadings || []).map((hdg) => ({
        ...hdg,
        subHeadings: patchSubHeadingItems(hdg.subHeadings),
      })),
    }));

    setSavedNotice(
      updatedCount > 0 ? `Applied ARC rates (${updatedCount} row${updatedCount === 1 ? '' : 's'})` : 'No blank rows matched ARC schedule'
    );
    setTimeout(() => setSavedNotice(false), 2800);
  };

  const updateRowField = (hdgId, subId, rowId, field, value) => {
    setActiveDoc((prev) => ({
      ...prev,
      executionHeadings: prev.executionHeadings.map((hdg) => {
        if (hdg.id !== hdgId) return hdg;
        return {
          ...hdg,
          subHeadings: mapSubHeadingsDeep(hdg.subHeadings, subId, (sub) => ({
            ...sub,
            items: sub.items.map((row) =>
              row.id === rowId ? { ...row, [field]: value } : row
            ),
          })),
        };
      }),
    }));
  };

  const deleteRowFromSubHeading = (hdgId, subId, rowId) => {
    setActiveDoc((prev) => {
      const updated = prev.executionHeadings.map((hdg) => {
        if (hdg.id !== hdgId) return hdg;
        return {
          ...hdg,
          subHeadings: mapSubHeadingsDeep(hdg.subHeadings, subId, (sub) => ({
            ...sub,
            items: sub.items.filter((row) => row.id !== rowId),
          })),
        };
      });
      return {
        ...prev,
        executionHeadings: recomputeExecutionCodes(updated, false),
      };
    });
  };

  // Service Charges (Part ii) handlers
  const updateServiceCategoryField = (catId, field, value) => {
    setActiveDoc((prev) => ({
      ...prev,
      serviceCategories: prev.serviceCategories.map((cat) =>
        cat.id === catId ? { ...cat, [field]: value } : cat
      ),
    }));
  };

  const updateServiceItemField = (catId, itemId, field, value) => {
    setActiveDoc((prev) => ({
      ...prev,
      serviceCategories: prev.serviceCategories.map((cat) => {
        if (cat.id !== catId) return cat;
        return {
          ...cat,
          items: cat.items.map((item) =>
            item.id === itemId ? { ...item, [field]: value } : item
          ),
        };
      }),
    }));
  };

  const addServiceItem = (catId) => {
    setActiveDoc((prev) => ({
      ...prev,
      serviceCategories: prev.serviceCategories.map((cat) => {
        if (cat.id !== catId) return cat;
        const nextSubSr = `${cat.srNo}.${cat.items.length + 1}`;
        return {
          ...cat,
          items: [
            ...cat.items,
            {
              id: `srv-${Date.now()}`,
              srNo: nextSubSr,
              description: '',
              specifications: '',
            },
          ],
        };
      }),
    }));
  };

  const deleteServiceItem = (catId, itemId) => {
    setActiveDoc((prev) => ({
      ...prev,
      serviceCategories: prev.serviceCategories.map((cat) => {
        if (cat.id !== catId) return cat;
        return {
          ...cat,
          items: cat.items.filter((item) => item.id !== itemId),
        };
      }),
    }));
  };

  // Financial Totals Calculation for the open quotation
  const financials = useMemo(() => {
    if (!doc) {
      return {
        headingTotals: {},
        subHeadingTotals: {},
        executionTotal: 0,
        categoryTotals: {},
        serviceTotal: 0,
        grandSummaryTotal: 0,
      };
    }
    return calculateQuotationFinancials(doc);
  }, [doc]);

  const handleSignatureUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isImage =
      (file.type && file.type.startsWith('image/')) ||
      /\.(png|jpe?g|gif|webp|svg|bmp|ico)$/i.test(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setActiveDoc((prev) => ({
        ...prev,
        signatureImage: reader.result,
        signatureFileName: file.name,
        signatureIsImage: isImage,
      }));
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleRemoveSignature = () => {
    setActiveDoc((prev) => ({
      ...prev,
      signatureImage: null,
      signatureFileName: '',
      signatureIsImage: false,
    }));
  };

  const handleReset = () => {
    if (!doc) return;
    setActiveDoc((prev) =>
      createBlankQuotation({
        id: prev.id,
        name: prev.name,
      })
    );
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  // Auto-resize all textareas in a two-pass batch so multi-line content never clips without layout thrashing
  const syncAllTextareas = useCallback(() => {
    const textareas = Array.from(document.querySelectorAll('.print-sheet textarea'));
    if (textareas.length === 0) return;
    // Pass 1: reset height
    textareas.forEach((ta) => {
      ta.style.height = 'auto';
    });
    // Pass 2: read all scrollHeights in one batch before writing
    const heights = textareas.map((ta) => ta.scrollHeight);
    // Pass 3: apply heights
    textareas.forEach((ta, i) => {
      ta.style.height = `${heights[i]}px`;
    });
  }, []);

  // Only batch-resize textareas when opening a quotation (keystroke edits resize only the active textarea via handleTextareaInput)
  useEffect(() => {
    if (!activeQuotationId) return;
    const rafId = requestAnimationFrame(() => {
      syncAllTextareas();
    });
    return () => cancelAnimationFrame(rafId);
  }, [activeQuotationId, syncAllTextareas]);

  // Explicit background PDF snapshot upload (only triggered on Print / Save PDF click, never on keystroke autosave)
  const syncPdfSnapshotToSupabase = useCallback(async (quotationToSave) => {
    if (!quotationToSave?.id) return;
    const sheetElement = document.getElementById('quotation-printable-sheet');
    if (!sheetElement) return;
    try {
      const quoNo = (quotationToSave.quoNo || '').trim() || 'QUO-NEW';
      const clientName =
        (quotationToSave.recipientLine1 || '').trim() ||
        (quotationToSave.name || '').trim() ||
        'Untitled Client';
      const quotationTitle = `${quoNo} - ${clientName}`;
      const safeSlug = quotationTitle
        .replace(/[^a-zA-Z0-9._-]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 80);
      const fileName = `${safeSlug || 'Quotation'}.pdf`;
      const pdfFilePath = quotationToSave.file_path || `quotations/${quotationToSave.id}.pdf`;

      const html2pdfMod = await import('html2pdf.js');
      const html2pdf = html2pdfMod.default || html2pdfMod;
      const pdfOptions = {
        margin: [4, 4, 4, 4],
        filename: fileName,
        image: { type: 'jpeg', quality: 0.95 },
        html2canvas: {
          scale: 1.5,
          useCORS: true,
          logging: false,
          backgroundColor: '#ffffff',
          windowWidth: 1220,
          onclone: (clonedDoc) => {
            const safeStyle = clonedDoc.createElement('style');
            safeStyle.textContent = `
              #quotation-printable-sheet, #quotation-printable-sheet * {
                outline-color: #cbd5e1 !important;
                text-decoration-color: currentColor !important;
              }
            `;
            clonedDoc.head?.appendChild(safeStyle);
            const clonedSheet = clonedDoc.getElementById('quotation-printable-sheet');
            if (!clonedSheet) return;
            clonedSheet.querySelectorAll('.no-print').forEach((el) => el.remove());
            clonedSheet
              .querySelectorAll('textarea, input[type="text"], input[type="number"]')
              .forEach((field) => {
                const span = clonedDoc.createElement('div');
                span.textContent = field.value || '';
                span.style.whiteSpace = 'pre-wrap';
                span.style.wordBreak = 'break-word';
                span.style.minHeight = '1.2em';
                if (field.parentNode) {
                  field.parentNode.replaceChild(span, field);
                }
              });
          },
        },
        jsPDF: {
          unit: 'mm',
          format: 'a4',
          orientation: 'portrait',
        },
        pagebreak: { mode: ['css', 'legacy'] },
      };

      const pdfBlob = await html2pdf()
        .set(pdfOptions)
        .from(sheetElement)
        .outputPdf('blob');

      if (pdfBlob) {
        await supabase.storage
          .from(QUOTATION_BUCKET)
          .upload(pdfFilePath, pdfBlob, {
            contentType: 'application/pdf',
            upsert: true,
          });

        if (quotationToSave.supabaseId) {
          await supabase
            .from(QUOTATION_TABLE)
            .update({ file_size_bytes: pdfBlob.size })
            .eq('id', quotationToSave.supabaseId);
        }
      }

      notifyCeoFinanceEvent({
        title: `Quotation Saved: ${quotationTitle}`,
        message: `Quotation / Custom Sheet (${quoNo}) for ${clientName} was saved & exported.`,
        eventType: 'QUOTATION_SAVED',
        severity: 'info',
        projectName: clientName,
        metadata: { quotationId: quotationToSave.id, quoNo, clientName },
      });
    } catch {
      // Non-blocking explicit PDF sync
    }
  }, []);

  const handlePrint = () => {
    syncAllTextareas();
    if (doc) {
      void syncPdfSnapshotToSupabase(doc);
    }
    if (onPrint && doc) {
      onPrint(doc, financials);
    } else {
      window.print();
    }
  };

  // Background autosave to Supabase (`quotation-files` bucket + `quotation_files` table)
  const autosaveQuotationToSupabase = useCallback(
    async (quotationToSave) => {
      if (!quotationToSave?.id) return;

      const qId = quotationToSave.id;
      if (inFlightSaveRef.current[qId]) {
        try {
          await inFlightSaveRef.current[qId];
        } catch {
          // continue
        }
      }

      const savePromise = (async () => {
        try {
          const quoNo = (quotationToSave.quoNo || '').trim() || 'QUO-NEW';
          const clientName =
            (quotationToSave.recipientLine1 || '').trim() ||
            (quotationToSave.name || '').trim() ||
            'Untitled Client';
          const quotationTitle = `${quoNo} - ${clientName}`;
          const safeSlug = quotationTitle
            .replace(/[^a-zA-Z0-9._-]+/g, '_')
            .replace(/^_+|_+$/g, '')
            .slice(0, 80);
          const fileName = `${safeSlug || 'Quotation'}.pdf`;
          const pdfFilePath =
            quotationToSave.file_path || `quotations/${qId}.pdf`;
          const jsonFilePath = pdfFilePath.replace(/\.pdf$/i, '.json');

          // 1. Fast upload of companion JSON snapshot to `quotation-files` bucket
          const jsonBlob = new Blob([JSON.stringify(quotationToSave)], {
            type: 'application/json',
          });
          await supabase.storage
            .from(QUOTATION_BUCKET)
            .upload(jsonFilePath, jsonBlob, {
              contentType: 'application/json',
              upsert: true,
            });

          // 2. Get public URL from `quotation-files` bucket
          const { data: publicUrlData } = supabase.storage
            .from(QUOTATION_BUCKET)
            .getPublicUrl(pdfFilePath);
          const fileUrl = publicUrlData?.publicUrl || '';

          // 3. Upsert metadata row into `quotation_files` table immediately
          let existingDbId = quotationToSave.supabaseId || null;
          if (!existingDbId) {
            const { data: existingRows } = await supabase
              .from(QUOTATION_TABLE)
              .select('id')
              .eq('file_path', pdfFilePath)
              .limit(1);
            if (Array.isArray(existingRows) && existingRows.length > 0) {
              existingDbId = existingRows[0].id;
            }
          }

          if (existingDbId) {
            await supabase
              .from(QUOTATION_TABLE)
              .update({
                title: quotationTitle,
                file_name: fileName,
                file_path: pdfFilePath,
                file_url: fileUrl,
              })
              .eq('id', existingDbId);
          } else {
            const { data: insertedRows, error: insertError } = await supabase
              .from(QUOTATION_TABLE)
              .insert([
                {
                  title: quotationTitle,
                  file_name: fileName,
                  file_path: pdfFilePath,
                  file_url: fileUrl,
                  file_size_bytes: jsonBlob.size,
                },
              ])
              .select('id');

            if (!insertError && Array.isArray(insertedRows) && insertedRows[0]?.id) {
              existingDbId = insertedRows[0].id;
            }
          }

          // 4. Persist JSON snapshot metadata to state without re-marking dirty
          if (
            existingDbId &&
            (quotationToSave.supabaseId !== existingDbId ||
              quotationToSave.file_path !== pdfFilePath ||
              quotationToSave.file_url !== fileUrl)
          ) {
            updateQuotationsList(
              (prev) =>
                prev.map((q) =>
                  q.id === qId
                    ? {
                        ...q,
                        supabaseId: existingDbId,
                        file_path: pdfFilePath,
                        file_url: fileUrl,
                      }
                    : q
                ),
              { markDirtyId: null }
            );
          }
        } catch (err) {
          console.warn('Autosave to Supabase warning:', err);
          setAutosaveState('idle');
        } finally {
          delete inFlightSaveRef.current[qId];
        }
      })();

      inFlightSaveRef.current[qId] = savePromise;
      await savePromise;
    },
    [updateQuotationsList]
  );

  // Automatically save active quotation JSON snapshot to Supabase only after real user edits (debounced 1.5s, no PDF/canvas on keystrokes)
  useEffect(() => {
    if (!doc || !dirtyDocIdsRef.current.has(doc.id)) {
      setAutosaveState('idle');
      return;
    }

    setAutosaveState('saving');
    if (autosaveClearTimerRef.current) {
      clearTimeout(autosaveClearTimerRef.current);
    }
    autosaveClearTimerRef.current = setTimeout(() => {
      setAutosaveState('idle');
    }, 2200);

    const targetDoc = doc;
    const timer = setTimeout(() => {
      dirtyDocIdsRef.current.delete(targetDoc.id);
      void autosaveQuotationToSupabase(targetDoc);
    }, 1500);

    return () => clearTimeout(timer);
  }, [editTick, doc, autosaveQuotationToSupabase]);

  // Auto-resize helper for inline textareas
  const handleTextareaInput = (e) => {
    e.target.style.height = 'auto';
    e.target.style.height = `${e.target.scrollHeight}px`;
  };

  // Recursive Renderer for up to 4 levels of nested Sub-Headings (Depth 1 to 4)
  const renderSubHeadingTree = (heading, subHeading, depth = 1) => {
    const subHeadingTotal = financials.subHeadingTotals[subHeading.id] || 0;
    const depthBgMap = {
      1: 'bg-[#FAFAFA]',
      2: 'bg-[#F4F5F8]',
      3: 'bg-[#ECEEF3]',
      4: 'bg-[#E5E8EF]',
    };
    const depthPaddingMap = {
      1: 'pl-3',
      2: 'pl-6',
      3: 'pl-9',
      4: 'pl-12',
    };

    return (
      <React.Fragment key={subHeading.id}>
        {/* Sub-Heading Row (Level 1..4) */}
        <tr className={`${depthBgMap[depth] || 'bg-[#FAFAFA]'} font-semibold text-[#1F2937]`}>
          <td className="border border-[#9CA3AF] py-1 px-1 text-center">
            <input
              type="text"
              value={subHeading.code}
              onChange={(e) =>
                updateSubHeadingField(heading.id, subHeading.id, 'code', e.target.value)
              }
              placeholder="A.1"
              aria-label={`Sub-Heading Level ${depth} Code`}
              className="editable-field w-full text-center text-[12px] font-semibold text-[#3D428B]"
            />
          </td>
          <td
            colSpan={6}
            className={`border border-[#9CA3AF] py-1 px-2 ${depthPaddingMap[depth] || 'pl-3'}`}
          >
            <div className="flex items-center justify-between gap-2">
              <input
                type="text"
                value={subHeading.title}
                onChange={(e) =>
                  updateSubHeadingField(heading.id, subHeading.id, 'title', e.target.value)
                }
                placeholder={`Enter sub-heading (Level ${depth}) title...`}
                aria-label={`Sub-Heading Level ${depth} Title`}
                className="editable-field flex-1 text-[12px] font-semibold text-[#1F2937] px-1"
              />
              <div className="no-print flex items-center gap-1.5 shrink-0">
                {depth < 4 && (
                  <button
                    type="button"
                    onClick={() => addSubHeading(heading.id, subHeading.id)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#3D428B]/10 hover:bg-[#3D428B]/20 text-[#3D428B] text-[11px] font-bold cursor-pointer transition-colors"
                  >
                    <Plus className="w-3 h-3" /> Sub-Headings
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => addRowToSubHeading(heading.id, subHeading.id)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#F2A900]/15 hover:bg-[#F2A900]/25 text-[#B47B00] text-[11px] font-bold cursor-pointer transition-colors"
                >
                  <Plus className="w-3 h-3" /> Add Rows
                </button>
                <button
                  type="button"
                  onClick={() => removeSubHeading(heading.id, subHeading.id)}
                  title="Delete Sub-Heading"
                  aria-label="Delete Sub-Heading"
                  className="inline-flex items-center justify-center w-5 h-5 rounded bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white cursor-pointer transition-colors"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </div>
          </td>
          {/* Reflected Sum of all direct & nested items under this Sub-Heading */}
          <td className="border border-[#9CA3AF] py-1 px-2 text-right font-mono font-semibold text-[12px] text-[#374151]">
            {formatIndianNumber(subHeadingTotal)}
          </td>
        </tr>

        {/* Direct Line Items under this Sub-Heading (Every row has Delete button) */}
        {(subHeading.items || []).map((row) => {
          const rowTotal = (Number(row.qty) || 0) * (Number(row.unitPrice) || 0);
          const isItemPickerOpen = activeItemPickerRowId === row.id;

          return (
            <tr key={row.id} className="group align-top">
              {/* Sr. No. */}
              <td className="border border-[#9CA3AF] p-1 text-center">
                <input
                  type="text"
                  value={row.srNo}
                  onChange={(e) =>
                    updateRowField(heading.id, subHeading.id, row.id, 'srNo', e.target.value)
                  }
                  placeholder="1"
                  aria-label="Serial Number"
                  className="editable-field w-full text-center text-[12px] font-medium py-1 px-0.5"
                />
              </td>

              {/* Item Description + Items Search & Select Auto-Fill */}
              <td
                ref={isItemPickerOpen ? itemPickerContainerRef : null}
                className={`border border-[#9CA3AF] p-1 relative ${depthPaddingMap[depth] || ''}`}
              >
                {/* Inline editable Item Description textarea (supports live autocomplete from Items) */}
                <textarea
                  rows={2}
                  value={row.description}
                  onFocus={() => {
                    if (!isItemPickerOpen) {
                      setActiveItemPickerRowId(row.id);
                      setItemPickerQuery('');
                      setHighlightedCatalogIdx(0);
                      if (catalogItems.length === 0) {
                        loadCatalogItems('');
                      }
                    }
                  }}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    updateRowField(
                      heading.id,
                      subHeading.id,
                      row.id,
                      'description',
                      nextVal
                    );
                    handleTextareaInput(e);
                    setActiveItemPickerRowId(row.id);
                    setItemPickerQuery(nextVal);
                    setHighlightedCatalogIdx(0);
                  }}
                  onKeyDown={(e) => {
                    if (!isItemPickerOpen || filteredCatalogItems.length === 0) return;
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setHighlightedCatalogIdx(
                        (prev) => (prev + 1) % filteredCatalogItems.length
                      );
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setHighlightedCatalogIdx(
                        (prev) =>
                          (prev - 1 + filteredCatalogItems.length) %
                          filteredCatalogItems.length
                      );
                    } else if (e.key === 'Enter' && !e.shiftKey) {
                      const chosen =
                        filteredCatalogItems[highlightedCatalogIdx] ||
                        filteredCatalogItems[0];
                      if (chosen) {
                        e.preventDefault();
                        selectCatalogItemForRow(
                          heading.id,
                          subHeading.id,
                          row.id,
                          chosen
                        );
                      }
                    } else if (e.key === 'Escape') {
                      setActiveItemPickerRowId(null);
                    }
                  }}
                  placeholder="Enter item description..."
                  aria-label="Item Description"
                  className="editable-field w-full text-[12px] font-medium py-1 px-1.5 resize-none leading-[1.45]"
                />

                {/* Floating Items Search & Auto-Fill Dropdown */}
                {isItemPickerOpen && (
                  <div className="no-print absolute left-0 top-full mt-1 w-[520px] max-w-[90vw] bg-white text-[#1F2937] rounded-xl shadow-2xl border border-[#3D428B]/30 z-50 overflow-hidden">
                    {/* Search input header inside dropdown */}
                    <div className="p-2 bg-[#F8FAFC] border-b border-gray-200 flex items-center gap-1.5">
                      <div className="relative flex-1 flex items-center">
                        <Search className="w-3.5 h-3.5 text-[#3D428B] absolute left-2.5 pointer-events-none" />
                        <input
                          type="text"
                          value={itemPickerQuery}
                          onChange={(e) => {
                            setItemPickerQuery(e.target.value);
                            setHighlightedCatalogIdx(0);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'ArrowDown') {
                              e.preventDefault();
                              setHighlightedCatalogIdx((prev) =>
                                filteredCatalogItems.length > 0
                                  ? (prev + 1) % filteredCatalogItems.length
                                  : 0
                              );
                            } else if (e.key === 'ArrowUp') {
                              e.preventDefault();
                              setHighlightedCatalogIdx((prev) =>
                                filteredCatalogItems.length > 0
                                  ? (prev - 1 + filteredCatalogItems.length) %
                                    filteredCatalogItems.length
                                  : 0
                              );
                            } else if (
                              e.key === 'Enter' &&
                              filteredCatalogItems.length > 0
                            ) {
                              e.preventDefault();
                              const chosen =
                                filteredCatalogItems[highlightedCatalogIdx] ||
                                filteredCatalogItems[0];
                              if (chosen) {
                                selectCatalogItemForRow(
                                  heading.id,
                                  subHeading.id,
                                  row.id,
                                  chosen
                                );
                              }
                            } else if (e.key === 'Escape') {
                              e.preventDefault();
                              setActiveItemPickerRowId(null);
                            }
                          }}
                          placeholder="Search items..."
                          aria-label="Search Items"
                          className="w-full pl-8 pr-6 py-1.5 rounded-lg text-[11px] font-medium bg-white border border-gray-300 focus:border-[#3D428B] outline-none text-[#111827] placeholder:text-gray-400"
                        />
                        {itemPickerQuery && (
                          <button
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              setItemPickerQuery('');
                              setHighlightedCatalogIdx(0);
                            }}
                            title="Clear filter"
                            className="absolute right-2 text-gray-400 hover:text-gray-700 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Items list */}
                    <div className="max-h-80 overflow-y-auto divide-y divide-gray-100">
                      {isLoadingCatalogItems && filteredCatalogItems.length === 0 ? (
                        <div className="px-4 py-6 text-center text-xs text-gray-500 flex items-center justify-center gap-2">
                          <Loader2 className="w-4 h-4 animate-spin text-[#3D428B]" />
                          <span>Loading items...</span>
                        </div>
                      ) : catalogItemsError ? (
                        <div className="px-4 py-4 text-xs text-rose-600 bg-rose-50">
                          <div className="mt-0.5">{catalogItemsError}</div>
                        </div>
                      ) : filteredCatalogItems.length === 0 ? (
                        <div className="px-4 py-4 text-center text-xs text-gray-500">
                          {itemPickerQuery.trim()
                            ? `No items match "${itemPickerQuery}"`
                            : 'No items found'}
                        </div>
                      ) : (
                        filteredCatalogItems.map((catItem, idx) => {
                          const isHighlighted = idx === highlightedCatalogIdx;
                          return (
                            <button
                              key={catItem.key}
                              type="button"
                              onMouseEnter={() => setHighlightedCatalogIdx(idx)}
                              onMouseDown={(e) => {
                                e.preventDefault();
                                selectCatalogItemForRow(
                                  heading.id,
                                  subHeading.id,
                                  row.id,
                                  catItem
                                );
                              }}
                              className={`w-full text-left px-3 py-2.5 transition-colors cursor-pointer flex items-start justify-between gap-2.5 ${
                                isHighlighted ? 'bg-[#FFF8E6]' : 'hover:bg-gray-50'
                              }`}
                            >
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex items-center flex-wrap gap-1.5">
                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-[#3D428B]/10 text-[#3D428B] shrink-0">
                                    {catItem.item_code || `#${catItem.sr_no}`}
                                  </span>
                                  <span className="text-[12px] font-bold text-[#111827]">
                                    {catItem.item_description || 'Untitled Item'}
                                  </span>
                                </div>
                                {catItem.specifications && (
                                  <div className="text-[11px] text-[#4B5563] whitespace-normal break-words leading-relaxed">
                                    {catItem.specifications}
                                  </div>
                                )}
                                {catItem.manufacturer_brand && (
                                  <div className="text-[10px] font-semibold text-[#B47B00]">
                                    Brand / Make: {catItem.manufacturer_brand}
                                  </div>
                                )}
                              </div>

                              <div className="flex flex-col items-end gap-1 shrink-0">
                                {catItem.unit && (
                                  <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-[#F2A900]/15 text-[#B47B00] border border-[#F2A900]/30">
                                    {catItem.unit}
                                  </span>
                                )}
                                {catItem.arc_rate ? (
                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                    ARC ₹{catItem.arc_rate}
                                  </span>
                                ) : null}
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </td>

              {/* Specifications */}
              <td className="border border-[#9CA3AF] p-1">
                <textarea
                  rows={2}
                  value={row.specifications}
                  onChange={(e) => {
                    updateRowField(
                      heading.id,
                      subHeading.id,
                      row.id,
                      'specifications',
                      e.target.value
                    );
                    handleTextareaInput(e);
                  }}
                  placeholder="Enter technical specifications..."
                  aria-label="Specifications"
                  className="editable-field w-full text-[12px] text-[#374151] py-1 px-1.5 resize-none leading-[1.45]"
                />
              </td>

              {/* Manufacturer / Brand */}
              <td className="border border-[#9CA3AF] p-1">
                <textarea
                  rows={2}
                  value={row.brand}
                  onChange={(e) => {
                    updateRowField(
                      heading.id,
                      subHeading.id,
                      row.id,
                      'brand',
                      e.target.value
                    );
                    handleTextareaInput(e);
                  }}
                  placeholder="Brand / Make"
                  aria-label="Manufacturer or Brand"
                  className="editable-field w-full text-[12px] text-[#374151] py-1 px-1.5 resize-none leading-[1.45]"
                />
              </td>

              {/* Qty. */}
              <td className="border border-[#9CA3AF] p-1">
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={row.qty}
                  onChange={(e) =>
                    updateRowField(heading.id, subHeading.id, row.id, 'qty', e.target.value)
                  }
                  placeholder="0"
                  aria-label="Quantity"
                  className="editable-field w-full text-right text-[12px] font-mono font-medium py-1 px-1"
                />
              </td>

              {/* Unit */}
              <td className="border border-[#9CA3AF] p-1">
                <input
                  type="text"
                  value={row.unit}
                  onChange={(e) =>
                    updateRowField(heading.id, subHeading.id, row.id, 'unit', e.target.value)
                  }
                  placeholder="Unit"
                  aria-label="Unit"
                  className="editable-field w-full text-center text-[12px] font-medium py-1 px-1"
                />
              </td>

              {/* Unit Price (₹) */}
              <td className="border border-[#9CA3AF] p-1">
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={row.unitPrice}
                  onChange={(e) =>
                    updateRowField(
                      heading.id,
                      subHeading.id,
                      row.id,
                      'unitPrice',
                      e.target.value
                    )
                  }
                  placeholder="0.00"
                  aria-label="Unit Price in Rupees"
                  className="editable-field w-full text-right text-[12px] font-mono font-medium py-1 px-1.5"
                />
              </td>

              {/* Total Price (₹) + Delete Row Option */}
              <td className="border border-[#9CA3AF] py-2 px-2 text-right text-[12px] font-mono font-semibold text-[#111827]">
                <div className="flex items-center justify-end gap-1.5">
                  <span>{formatIndianNumber(rowTotal)}</span>
                  <button
                    type="button"
                    onClick={() =>
                      deleteRowFromSubHeading(heading.id, subHeading.id, row.id)
                    }
                    title="Delete Row"
                    aria-label="Delete Row"
                    className="no-print inline-flex items-center justify-center w-5 h-5 rounded bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white transition-colors shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </td>
            </tr>
          );
        })}

        {/* Recursively render Child Sub-Headings up to Depth 4 */}
        {(subHeading.subHeadings || []).map((childSub) =>
          renderSubHeadingTree(heading, childSub, depth + 1)
        )}
      </React.Fragment>
    );
  };

  // ==========================================================================
  // VIEW A: DEFAULT DIRECTORY VIEW (QUOTATION HEADINGS LIST)
  // ==========================================================================
  if (!doc) {
    return (
      <div className="min-h-screen bg-[#ECEEF2] text-[#1F2937] font-sans antialiased pb-12 rounded-2xl border border-slate-200 dark:border-slate-800">
        {/* Top Directory Header Bar */}
        <header className="relative z-30 bg-[#053229] text-[#E1D4C2] shadow-md border-b border-[#A78D78]/30 rounded-t-2xl">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#F2A900] text-[#1F2937] flex items-center justify-center shrink-0 shadow-xs">
                <Building2 className="w-4 h-4 stroke-[2.5]" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-sm sm:text-base font-bold tracking-tight leading-tight">
                    Archemist Finance OS — Quotations Directory
                  </h1>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-white/15 text-[#F2A900]">
                    {quotations.length} {quotations.length === 1 ? 'Quotation' : 'Quotations'}
                  </span>
                </div>
                <p className="text-[11px] text-indigo-200 mt-0.5">
                  Click any quotation heading below to open its full inline-editable sheet, or click the pencil icon to rename
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto justify-end">
              {/* Search Quotation with Autofill Suggestions Dropdown */}
              <div className="relative flex-1 sm:flex-initial sm:w-72">
                <div className="relative flex items-center">
                  <Search className="w-3.5 h-3.5 text-indigo-200 absolute left-3 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onFocus={() => {
                      setIsSearchDropdownOpen(true);
                      setHighlightedSuggestionIdx(0);
                    }}
                    onBlur={() => {
                      setTimeout(() => setIsSearchDropdownOpen(false), 180);
                    }}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setIsSearchDropdownOpen(true);
                      setHighlightedSuggestionIdx(0);
                    }}
                    onKeyDown={(e) => {
                      if (!isSearchDropdownOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
                        setIsSearchDropdownOpen(true);
                        return;
                      }
                      if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        setHighlightedSuggestionIdx((prev) =>
                          matchingQuotations.length > 0
                            ? (prev + 1) % matchingQuotations.length
                            : 0
                        );
                      } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        setHighlightedSuggestionIdx((prev) =>
                          matchingQuotations.length > 0
                            ? (prev - 1 + matchingQuotations.length) % matchingQuotations.length
                            : 0
                        );
                      } else if (e.key === 'Enter' && matchingQuotations.length > 0) {
                        e.preventDefault();
                        const chosen =
                          matchingQuotations[highlightedSuggestionIdx] || matchingQuotations[0];
                        if (chosen) handleSelectSearchSuggestion(chosen);
                      } else if (e.key === 'Escape') {
                        setIsSearchDropdownOpen(false);
                      }
                    }}
                    placeholder="Search Quotation..."
                    aria-label="Search Quotation"
                    className="w-full pl-8 pr-7 py-2 rounded-lg text-xs font-medium bg-white/15 hover:bg-white/20 focus:bg-white text-white focus:text-[#111827] placeholder:text-indigo-200 focus:placeholder:text-gray-400 border border-white/25 focus:border-[#F2A900] outline-none transition-colors"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setSearchQuery('');
                        setIsSearchDropdownOpen(false);
                      }}
                      title="Clear Search"
                      className="absolute right-2 text-indigo-200 hover:text-white focus:text-gray-500 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Autofill Suggestions Dropdown */}
                {isSearchDropdownOpen && searchQuery.trim().length > 0 && (
                  <div className="absolute left-0 right-0 mt-1.5 bg-white text-[#1F2937] rounded-xl shadow-xl border border-gray-200 overflow-hidden z-50 max-h-72 overflow-y-auto">
                    <div className="px-3 py-1.5 bg-gray-50 border-b border-gray-200 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-gray-500">
                      <span>Matching Quotations ({matchingQuotations.length})</span>
                      <span>Click to Select</span>
                    </div>
                    {matchingQuotations.length === 0 ? (
                      <div className="px-3.5 py-4 text-xs text-gray-500 text-center">
                        No quotations match &ldquo;{searchQuery}&rdquo;
                      </div>
                    ) : (
                      matchingQuotations.map((quo, idx) => {
                        const quoFin = calculateQuotationFinancials(quo);
                        const dispName =
                          quo.name || quo.recipientLine1 || 'Untitled Quotation';
                        const isHighlighted = idx === highlightedSuggestionIdx;
                        return (
                          <button
                            key={quo.id}
                            type="button"
                            onMouseEnter={() => setHighlightedSuggestionIdx(idx)}
                            onMouseDown={(e) => {
                              e.preventDefault();
                              handleSelectSearchSuggestion(quo);
                            }}
                            className={`w-full text-left px-3.5 py-2.5 border-b last:border-b-0 border-gray-100 flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                              isHighlighted ? 'bg-[#FFF8E6]' : 'hover:bg-gray-50'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-[#3D428B]/10 text-[#3D428B] shrink-0">
                                  {quo.quoNo || 'QUO/NEW'}
                                </span>
                                <span className="text-xs font-bold text-[#111827] truncate">
                                  {dispName}
                                </span>
                              </div>
                              <div className="text-[11px] text-gray-500 truncate mt-0.5">
                                {quo.recipientLine1 || 'No client specified'}
                                {quo.recipientLine2 ? ` • ${quo.recipientLine2}` : ''}
                                {quo.quoDate ? ` • ${quo.quoDate}` : ''}
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="text-xs font-mono font-bold text-[#111827]">
                                ₹ {formatIndianNumber(quoFin.grandSummaryTotal)}
                              </div>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={handleAddNewQuotation}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-[#F2A900] hover:bg-[#E09B00] text-[#111827] shadow-sm transition-colors cursor-pointer shrink-0"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
                New Quotation
              </button>
            </div>
          </div>
        </header>

        {/* Quotations Headings List */}
        <div className="max-w-[1220px] mx-auto px-4 sm:px-6 pt-6 space-y-3">
          {matchingQuotations.length === 0 ? (
            <div className="bg-white rounded-xl border border-gray-300 p-10 text-center shadow-xs">
              <FileText className="w-10 h-10 text-[#F2A900] mx-auto mb-2.5" />
              <h2 className="text-sm font-bold text-[#1F2937]">
                {searchQuery.trim()
                  ? `No Quotations Matching "${searchQuery}"`
                  : 'No Quotations Found'}
              </h2>
              <p className="text-xs text-gray-500 mt-1 mb-4">
                {searchQuery.trim()
                  ? 'Try a different search keyword or clear the search filter.'
                  : 'Create a new quotation to begin drafting an outbound Archemist proposal.'}
              </p>
              {searchQuery.trim() ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-[#3D428B] hover:bg-[#2E326B] text-white transition-colors cursor-pointer"
                >
                  Clear Search
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleAddNewQuotation}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-[#3D428B] hover:bg-[#2E326B] text-white transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  New Quotation
                </button>
              )}
            </div>
          ) : (
            matchingQuotations.map((quo) => {
              const quoFinancials = calculateQuotationFinancials(quo);
              const isEditingThisName = editingNameId === quo.id;
              const displayName =
                quo.name || quo.recipientLine1 || 'Untitled Quotation';

              return (
                <div
                  key={quo.id}
                  onClick={() => {
                    if (!isEditingThisName) {
                      setActiveQuotationId(quo.id);
                    }
                  }}
                  className="group bg-white hover:bg-[#FFFDF7] rounded-xl border border-gray-300 hover:border-[#F2A900] shadow-xs hover:shadow-md transition-all px-4 sm:px-5 py-3.5 cursor-pointer flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  {/* Left & Middle: Quo No., Editable Heading Name, Client/Location, Date & Scope Preview */}
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {/* Quo No. Badge */}
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-mono font-bold bg-[#3D428B]/10 text-[#3D428B] border border-[#3D428B]/20 shrink-0">
                        {quo.quoNo || 'QUO/NEW'}
                      </span>

                      {/* Quotation Name + Small Edit Icon */}
                      {isEditingThisName ? (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1.5 flex-1 min-w-[220px] max-w-md"
                        >
                          <input
                            type="text"
                            autoFocus
                            value={editingNameDraft}
                            onChange={(e) => setEditingNameDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') saveEditingName(quo.id, e);
                              if (e.key === 'Escape') {
                                e.stopPropagation();
                                setEditingNameId(null);
                              }
                            }}
                            onBlur={(e) => saveEditingName(quo.id, e)}
                            className="flex-1 px-2 py-0.5 text-sm font-bold text-[#111827] bg-[#FFF8E6] border border-[#E5A000] rounded outline-none"
                            aria-label="Edit Quotation Name"
                          />
                          <button
                            type="button"
                            onMouseDown={(e) => saveEditingName(quo.id, e)}
                            title="Save Name"
                            className="inline-flex items-center justify-center w-6 h-6 rounded bg-emerald-600 hover:bg-emerald-700 text-white shrink-0 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1.5 min-w-0">
                          <h2 className="text-sm sm:text-[15px] font-bold text-[#111827] group-hover:text-[#3D428B] truncate transition-colors">
                            {displayName}
                          </h2>
                          <button
                            type="button"
                            onClick={(e) => startEditingName(quo, e)}
                            title="Edit Quotation Name"
                            aria-label="Edit Quotation Name"
                            className="inline-flex items-center justify-center w-6 h-6 rounded-md text-gray-400 hover:text-[#B47B00] hover:bg-[#F2A900]/15 transition-colors shrink-0 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Client / Vendor Name, Location & Date Row */}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#4B5563]">
                      <span className="font-semibold text-[#1F2937]">
                        Client: {quo.recipientLine1 || '—'}
                      </span>
                      {quo.recipientLine2 && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-[#E5A000]" />
                          {quo.recipientLine2}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                        <Calendar className="w-3 h-3 text-[#3D428B]" />
                        {quo.quoDate || '—'}
                      </span>
                    </div>

                    {/* Scope of Work Preview */}
                    <p className="text-xs text-gray-500 line-clamp-1">
                      {quo.scopeOfWork || 'No scope of work specified.'}
                    </p>
                  </div>

                  {/* Right: Calculated Grand Total Amount in ₹ + Del Quotation + Open Chevron */}
                  <div className="flex items-center justify-between lg:justify-end gap-4 pt-2 lg:pt-0 border-t lg:border-t-0 border-gray-100 shrink-0">
                    <div className="text-left lg:text-right">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                        Grand Total Amount
                      </div>
                      <div className="text-sm sm:text-base font-mono font-extrabold text-[#111827]">
                        ₹ {formatIndianNumber(quoFinancials.grandSummaryTotal)}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => handleDeleteQuotation(quo.id, e)}
                        title="Delete Quotation"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white border border-rose-200 hover:border-rose-600 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Del Quotation</span>
                      </button>

                      <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-gray-100 group-hover:bg-[#3D428B] text-gray-500 group-hover:text-white transition-colors">
                        <ChevronRight className="w-4 h-4" />
                      </span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  // ==========================================================================
  // VIEW B: OPEN QUOTATION INLINE EDITOR (FULL ARCHEMIST QUOTATION SHEET)
  // ==========================================================================
  return (
    <div className="min-h-screen bg-[#ECEEF2] text-[#1F2937] font-sans antialiased pb-12 print:bg-white print:pb-0">
      {/* Print-specific styling for crisp A4 border-to-border output */}
      <style>{`
        @media print {
          @page {
            size: A4;
            margin: 0mm;
          }
          html, body {
            width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .no-print {
            display: none !important;
          }
          .print-sheet {
            box-shadow: none !important;
            margin: 0 !important;
            padding: 0 !important;
            max-width: 100% !important;
            width: 100% !important;
            border: 1.5px solid #6B7280 !important;
            box-sizing: border-box !important;
          }
          .print-sheet .overflow-x-auto {
            overflow: visible !important;
          }
          .print-sheet table {
            min-width: 0 !important;
            width: 100% !important;
          }
          .print-edge-flush {
            padding-left: 0 !important;
            padding-right: 0 !important;
          }
          input, textarea, select {
            border: none !important;
            background: transparent !important;
            outline: none !important;
            resize: none !important;
            box-shadow: none !important;
            overflow: hidden !important;
          }
          input::placeholder, textarea::placeholder {
            color: transparent !important;
          }
        }
        .editable-field {
          transition: background-color 0.15s ease, box-shadow 0.15s ease;
        }
        .editable-field:hover {
          background-color: rgba(242, 169, 0, 0.08);
          box-shadow: inset 0 0 0 1px rgba(242, 169, 0, 0.45);
        }
        .editable-field:focus {
          background-color: rgba(242, 169, 0, 0.12);
          box-shadow: inset 0 0 0 1.5px #E5A000;
          outline: none;
        }
        .editable-gold-header:hover {
          background-color: rgba(255, 255, 255, 0.15);
        }
        .editable-gold-header:focus {
          background-color: rgba(255, 255, 255, 0.22);
          outline: 1px solid #ffffff;
        }
      `}</style>

      {/* ====================================================================
          1. TOP TOOLBAR (HIDDEN DURING PRINT)
      ==================================================================== */}
      <header className="no-print sticky top-0 z-30 bg-[#053229] text-[#E1D4C2] shadow-md border-b border-[#A78D78]/30">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {/* Back to All Quotations Directory Button */}
            <button
              type="button"
              onClick={() => {
                if (doc) {
                  autosaveQuotationToSupabase(doc);
                }
                setEditingNameId(null);
                setActiveQuotationId(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold bg-white/15 hover:bg-white/25 text-white border border-white/20 transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              All Quotations
            </button>

            <div className="min-w-0">
              {editingNameId === doc.id ? (
                <div className="inline-flex items-center gap-1.5">
                  <input
                    type="text"
                    autoFocus
                    value={editingNameDraft}
                    onChange={(e) => setEditingNameDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') saveEditingName(doc.id, e);
                      if (e.key === 'Escape') setEditingNameId(null);
                    }}
                    onBlur={(e) => saveEditingName(doc.id, e)}
                    className="px-2 py-0.5 text-sm font-bold text-[#111827] bg-white border border-[#F2A900] rounded outline-none"
                    aria-label="Edit Quotation Name"
                  />
                  <button
                    type="button"
                    onMouseDown={(e) => saveEditingName(doc.id, e)}
                    className="inline-flex items-center justify-center w-6 h-6 rounded bg-[#F2A900] text-[#111827] cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 min-w-0">
                  <h1 className="text-sm sm:text-base font-bold tracking-tight leading-tight truncate">
                    {doc.name || doc.recipientLine1 || 'Quotation'}
                  </h1>
                  <button
                    type="button"
                    onClick={(e) => startEditingName(doc, e)}
                    title="Edit Quotation Name"
                    aria-label="Edit Quotation Name"
                    className="inline-flex items-center justify-center w-6 h-6 rounded hover:bg-white/15 text-[#F2A900] transition-colors shrink-0 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
              <p className="text-[11px] text-indigo-200">
                Click any text, number, or cell directly on the form below to edit inline
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {autosaveState === 'saving' && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-indigo-200 mr-1">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Auto-saving...
              </span>
            )}
            {savedNotice && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-300 mr-2">
                <CheckCircle2 className="w-3.5 h-3.5" />{' '}
                {typeof savedNotice === 'string' ? savedNotice : 'Reset to default'}
              </span>
            )}

            <button
              type="button"
              onClick={(e) => handleDeleteQuotation(doc.id, e)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-rose-500/20 hover:bg-rose-600 text-rose-100 hover:text-white border border-rose-400/30 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Del Quotation
            </button>

            <button
              type="button"
              onClick={applyArcRatesToQuotation}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white border border-emerald-400/40 transition-colors cursor-pointer"
            >
              <Calculator className="w-3.5 h-3.5" />
              Apply ARC Rates
            </button>

            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-white/10 hover:bg-white/20 text-white border border-white/20 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Default
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md text-xs font-bold bg-[#F2A900] hover:bg-[#E09B00] text-[#111827] shadow-xs transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / Save PDF
            </button>
          </div>
        </div>
      </header>

      {/* ====================================================================
          2. OFFICIAL ARCHEMIST QUOTATION PAPER SHEET
      ==================================================================== */}
      <main className="px-3 sm:px-6 pt-6 print:p-0">
        <div
          id="quotation-printable-sheet"
          className="print-sheet max-w-[1220px] mx-auto bg-white shadow-xl border border-gray-300 text-[12px] leading-[1.45]"
        >
          {/* ------------------------------------------------------------------
              PERMANENT CORPORATE LETTERHEAD HEADER (NON-EDITABLE)
          ------------------------------------------------------------------ */}
          <div className="px-5 pt-4 pb-2 flex flex-col md:flex-row md:items-start justify-between gap-4 select-none">
            {/* Header Left: Logo + Company Name + Subtitle + Tagline */}
            <div className="flex items-center gap-3.5">
              <ArchemistLogoMark />
              <div className="flex flex-col">
                <div className="text-2xl sm:text-[32px] font-black tracking-[0.08em] text-[#222222] leading-none uppercase">
                  ARCHEMIST
                </div>
                <div className="text-[13px] font-semibold tracking-[0.06em] text-[#222222] mt-1">
                  Business Consultancy Pvt. Ltd.
                </div>
                {/* Crisp Horizontal Divider Rule directly below Pvt. Ltd. */}
                <div className="h-[1.5px] bg-[#222222] w-full my-1" />
                <div className="text-[13px] font-medium tracking-[0.06em] text-[#222222]">
                  Turning Concepts Into Reality
                </div>
              </div>
            </div>

            {/* Header Right: Bold Gold QUOTATION + Permanent CIN / GST / PAN */}
            <div className="flex flex-col md:items-end justify-between">
              <div className="text-3xl sm:text-[38px] font-extrabold tracking-wide text-[#F2A900] leading-none">
                QUOTATION
              </div>

              <div className="mt-2.5 flex flex-col md:items-end space-y-0.5 text-[12px] font-medium text-[#222222]">
                <div>CIN: U74900PN2014PTC152978</div>
                <div>GST: 27AANCA0050A2ZA</div>
                <div>PAN: AANCA0050A</div>
              </div>
            </div>
          </div>

          {/* ------------------------------------------------------------------
              PERMANENT FULL-WIDTH OFFICE ADDRESS BAR WITH BOTTOM BORDER
          ------------------------------------------------------------------ */}
          <div className="px-5 py-1.5 border-b border-[#6B7280] select-none">
            <div className="w-full text-[12px] font-medium text-[#222222]">
              Office #410 &amp; 411, Hilton Center, Sector 11, CBD Belapur
            </div>
          </div>

          {/* ------------------------------------------------------------------
              RECIPIENT (KIND ATTENTION) & QUOTATION METADATA SPLIT ROW
          ------------------------------------------------------------------ */}
          <div className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-4 text-[12px]">
            {/* Left Block: Kind Attention + Editable Client Lines */}
            <div className="flex-1 max-w-md flex flex-col">
              <div className="text-[13px] font-bold text-[#E5A000] mb-0.5">
                Kind Attention:
              </div>
              <input
                type="text"
                value={doc.recipientLine1}
                onChange={(e) => updateField('recipientLine1', e.target.value)}
                placeholder="Client / Company Name"
                aria-label="Recipient Company Name"
                className="editable-field text-[12px] font-medium text-[#222222] px-1 -ml-1 py-0.5"
              />
              <input
                type="text"
                value={doc.recipientLine2}
                onChange={(e) => updateField('recipientLine2', e.target.value)}
                placeholder="Location / City"
                aria-label="Recipient Location"
                className="editable-field text-[12px] font-medium text-[#222222] px-1 -ml-1 py-0.5"
              />
              <input
                type="text"
                value={doc.recipientLine3}
                onChange={(e) => updateField('recipientLine3', e.target.value)}
                placeholder="+ Add contact person / GSTIN / address line (optional)"
                aria-label="Recipient Additional Line"
                className={`editable-field text-[12px] text-[#374151] px-1 -ml-1 py-0.5 placeholder:text-gray-400 placeholder:italic ${
                  !doc.recipientLine3 ? 'print:hidden' : ''
                }`}
              />
            </div>

            {/* Right Block: Quo No. & Quo Date */}
            <div className="sm:min-w-[290px] flex flex-col space-y-1 text-[12px]">
              <div className="flex items-center justify-between gap-4">
                <span className="font-bold text-[#E5A000] shrink-0">Quo No.:</span>
                <input
                  type="text"
                  value={doc.quoNo}
                  onChange={(e) => updateField('quoNo', e.target.value)}
                  placeholder="Enter Quo No."
                  aria-label="Quotation Number"
                  className="editable-field text-[12px] font-medium text-[#222222] text-left sm:w-44 px-1"
                />
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="font-bold text-[#E5A000] shrink-0">Quo Date :</span>
                <input
                  type="text"
                  value={doc.quoDate}
                  onChange={(e) => updateField('quoDate', e.target.value)}
                  placeholder="DD.MM.YYYY"
                  aria-label="Quotation Date"
                  className="editable-field text-[12px] font-medium text-[#222222] text-left sm:w-44 px-1"
                />
              </div>
            </div>
          </div>

          {/* ------------------------------------------------------------------
              SCOPE OF WORK BANNER & EDITABLE BOX
          ------------------------------------------------------------------ */}
          <div className="px-2 sm:px-3 pb-2 print-edge-flush">
            <div className="border border-[#9CA3AF]">
              {/* Full-width Solid Gold Header Bar */}
              <div className="bg-[#F2A900] py-1 px-3 text-center border-b border-[#9CA3AF]">
                <span className="text-[13px] font-bold text-white tracking-wide">
                  Scope of Work
                </span>
              </div>

              {/* Editable Scope Description Box */}
              <div className="p-1.5 bg-white">
                <textarea
                  rows={2}
                  value={doc.scopeOfWork}
                  onChange={(e) => {
                    updateField('scopeOfWork', e.target.value);
                    handleTextareaInput(e);
                  }}
                  placeholder="Enter scope of work..."
                  aria-label="Scope of Work Description"
                  className="editable-field w-full text-[12px] font-medium text-[#222222] leading-[1.45] px-1.5 py-0.5 resize-none overflow-hidden"
                />
              </div>
            </div>
          </div>

          {/* ------------------------------------------------------------------
              PART I: i. EXECUTION COST TABLE & TOTAL EXECUTION ROW ("I")
          ------------------------------------------------------------------ */}
          <div className="px-2 sm:px-3 pb-4 space-y-4 print-edge-flush">
            <div className="overflow-x-auto lg:overflow-visible">
              <table className="w-full border-collapse border border-[#9CA3AF] text-[12px] table-fixed min-w-[920px] print:min-w-0">
                <colgroup>
                  <col className="w-[54px] print:w-[5%]" />
                  <col className="w-[21%] print:w-[20%]" />
                  <col className="w-[33%] print:w-[29%]" />
                  <col className="w-[14%] print:w-[13%]" />
                  <col className="w-[68px] print:w-[7%]" />
                  <col className="w-[64px] print:w-[6%]" />
                  <col className="w-[105px] print:w-[10%]" />
                  <col className="w-[120px] print:w-[10%]" />
                </colgroup>

                <thead>
                  {/* Standardized Gold Section Banner: i. Execution Cost + Reflected Total in 8th Column */}
                  <tr className="bg-[#F2A900] text-white">
                    <th
                      colSpan={7}
                      className="border border-[#9CA3AF] py-1 px-3 text-center font-bold text-[13px]"
                    >
                      i. Execution Cost
                    </th>
                    <th className="border border-[#9CA3AF] py-1 px-2 text-right font-mono font-bold text-[13px] text-white">
                      {formatIndianNumber(financials.executionTotal)}
                    </th>
                  </tr>

                  {/* Column Header Row: White Background + Bold Gold Labels */}
                  <tr className="bg-white text-[#E5A000] font-bold text-[12px] leading-tight">
                    <th className="border border-[#9CA3AF] py-2 px-1.5 text-center">
                      Sr. No.
                    </th>
                    <th className="border border-[#9CA3AF] py-2 px-2 text-left">
                      Item Description
                    </th>
                    <th className="border border-[#9CA3AF] py-2 px-2 text-left">
                      Specifications
                    </th>
                    <th className="border border-[#9CA3AF] py-2 px-2 text-left">
                      Manufacturer/
                      <br />
                      Brand
                    </th>
                    <th className="border border-[#9CA3AF] py-2 px-1.5 text-right">
                      Qty.
                    </th>
                    <th className="border border-[#9CA3AF] py-2 px-1.5 text-center">
                      Unit
                    </th>
                    <th className="border border-[#9CA3AF] py-2 px-2 text-right">
                      Unit Price
                      <br />
                      (₹)
                    </th>
                    <th className="border border-[#9CA3AF] py-2 px-2 text-right">
                      Total Price (₹)
                    </th>
                  </tr>
                </thead>

                <tbody className="bg-white text-[#1F2937] text-[12px]">
                  {doc.executionHeadings.map((heading) => {
                    const headingTotal = financials.headingTotals[heading.id] || 0;

                    return (
                      <React.Fragment key={heading.id}>
                        {/* Heading Row: Editable Heading under Item Description + Reflected Heading Total in Total Price (₹) */}
                        <tr className="bg-[#FFF8E6] font-bold text-[#111827]">
                          <td className="border border-[#9CA3AF] py-1.5 px-1 text-center">
                            <input
                              type="text"
                              value={heading.code}
                              onChange={(e) =>
                                updateHeadingField(heading.id, 'code', e.target.value)
                              }
                              placeholder="A"
                              aria-label="Heading Code"
                              className="editable-field w-full text-center text-[12px] font-bold text-[#E5A000]"
                            />
                          </td>
                          <td colSpan={6} className="border border-[#9CA3AF] py-1.5 px-2">
                            <div className="flex items-center justify-between gap-2">
                              <input
                                type="text"
                                value={heading.title}
                                onChange={(e) =>
                                  updateHeadingField(heading.id, 'title', e.target.value)
                                }
                                placeholder="Enter heading title..."
                                aria-label="Heading Title"
                                className="editable-field flex-1 text-[12px] font-bold text-[#111827] px-1"
                              />
                              <div className="no-print flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => addSubHeading(heading.id)}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#3D428B]/10 hover:bg-[#3D428B]/20 text-[#3D428B] text-[11px] font-bold cursor-pointer transition-colors"
                                >
                                  <Plus className="w-3 h-3" /> Add Sub-Heading
                                </button>
                                {doc.executionHeadings.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => removeHeading(heading.id)}
                                    title="Delete Heading"
                                    aria-label="Delete Heading"
                                    className="inline-flex items-center justify-center w-5 h-5 rounded bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white cursor-pointer transition-colors"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            </div>
                          </td>
                          {/* Reflected Sum of Sub-Headings under this Heading */}
                          <td className="border border-[#9CA3AF] py-1.5 px-2 text-right font-mono font-bold text-[12px] text-[#E5A000]">
                            {formatIndianNumber(headingTotal)}
                          </td>
                        </tr>

                        {/* Sub-Headings (up to 4 nested levels) & Child Line Items under this Heading */}
                        {heading.subHeadings.map((subHeading) =>
                          renderSubHeadingTree(heading, subHeading, 1)
                        )}
                      </React.Fragment>
                    );
                  })}

                  {/* Add Heading Action Row under Item Description */}
                  <tr className="bg-[#FAFAFA] no-print">
                    <td className="border border-[#9CA3AF] py-1.5 px-1 text-center" />
                    <td
                      colSpan={7}
                      className="border border-[#9CA3AF] py-1.5 px-2.5 text-left"
                    >
                      <button
                        type="button"
                        onClick={addHeading}
                        className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[#E5A000] hover:text-[#B47B00] cursor-pointer"
                      >
                        <FolderPlus className="w-3.5 h-3.5" /> Add Heading
                      </button>
                    </td>
                  </tr>

                  {/* Part I Total Bar: I | Total Project Execution Cost : "I" */}
                  <tr className="bg-white font-bold text-[#E5A000]">
                    <td className="border border-[#9CA3AF] py-1.5 px-1 text-center text-[13px]">
                      I
                    </td>
                    <td colSpan={6} className="border border-[#9CA3AF] py-1.5 px-2">
                      <input
                        type="text"
                        value={doc.executionTotalLabel}
                        onChange={(e) =>
                          updateField('executionTotalLabel', e.target.value)
                        }
                        aria-label="Total Project Execution Cost Label"
                        className="editable-field w-full text-[13px] font-bold text-[#E5A000] px-1"
                      />
                    </td>
                    <td className="border border-[#9CA3AF] py-1.5 px-2 text-right font-mono font-bold text-[13px] text-[#E5A000]">
                      {formatIndianNumber(financials.executionTotal)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* ----------------------------------------------------------------
                PART II: ii. SERVICE CHARGES TABLE & TOTAL SERVICE ROW ("J")
            ---------------------------------------------------------------- */}
            <div className="overflow-x-auto">
              <table className="w-full border-collapse border border-[#9CA3AF] text-[12px] table-fixed min-w-[920px] print:min-w-0">
                <colgroup>
                  <col className="w-[54px] print:w-[5%]" />
                  <col className="w-[21%] print:w-[22%]" />
                  <col className="w-[47%] print:w-[43%]" />
                  <col className="w-[237px] print:w-[20%]" />
                  <col className="w-[120px] print:w-[10%]" />
                </colgroup>

                <thead>
                  {/* Standardized Gold Section Banner: ii. Service Charges */}
                  <tr className="bg-[#F2A900] text-white">
                    <th
                      colSpan={4}
                      className="border border-[#9CA3AF] py-1 px-3 text-center font-bold text-[13px]"
                    >
                      ii. Service Charges
                    </th>
                    <th className="border border-[#9CA3AF] py-1 px-2 text-right font-mono font-bold text-[13px] text-white">
                      {formatIndianNumber(financials.serviceTotal)}
                    </th>
                  </tr>

                  {/* Column Headers Matching Uploaded Service Charges Sheet */}
                  <tr className="bg-white text-[#E5A000] font-bold text-[12px] leading-tight">
                    <th className="border border-[#9CA3AF] py-2 px-1.5 text-center" />
                    <th className="border border-[#9CA3AF] py-2 px-2 text-left">
                      Item Description
                    </th>
                    <th className="border border-[#9CA3AF] py-2 px-2 text-left">
                      Specifications
                    </th>
                    <th className="border border-[#9CA3AF] py-2 px-2 text-right">
                      Unit Price (₹)
                    </th>
                    <th className="border border-[#9CA3AF] py-2 px-2 text-right">
                      Total Price (₹)
                    </th>
                  </tr>
                </thead>

                <tbody className="bg-white text-[#1F2937] text-[12px]">
                  {doc.serviceCategories.map((cat) => {
                    const catAmount = financials.categoryTotals[cat.id] || 0;

                    return (
                      <React.Fragment key={cat.id}>
                        {/* Category Sub-Header Row (e.g. 1 Detailed Designing Services) */}
                        <tr className="bg-[#FAFAFA] font-bold text-[#111827]">
                          <td className="border border-[#9CA3AF] py-1.5 px-1 text-center">
                            <input
                              type="text"
                              value={cat.srNo}
                              onChange={(e) =>
                                updateServiceCategoryField(
                                  cat.id,
                                  'srNo',
                                  e.target.value
                                )
                              }
                              aria-label="Service Category Number"
                              className="editable-field w-full text-center text-[12px] font-bold"
                            />
                          </td>
                          <td colSpan={3} className="border border-[#9CA3AF] py-1.5 px-2">
                            <div className="flex items-center justify-between gap-2">
                              <input
                                type="text"
                                value={cat.title}
                                onChange={(e) =>
                                  updateServiceCategoryField(
                                    cat.id,
                                    'title',
                                    e.target.value
                                  )
                                }
                                aria-label="Service Category Title"
                                className="editable-field flex-1 text-[12px] font-bold text-[#111827] px-1"
                              />
                              <button
                                type="button"
                                onClick={() => addServiceItem(cat.id)}
                                className="no-print inline-flex items-center gap-1 text-[11px] font-bold text-[#E5A000] hover:text-[#B47B00] shrink-0 cursor-pointer"
                              >
                                <Plus className="w-3 h-3" /> Add Item
                              </button>
                            </div>
                          </td>
                          <td className="border border-[#9CA3AF] py-1.5 px-2" />
                        </tr>

                        {/* Category Line Items with Merged Unit Price (%) & Total Price (₹) */}
                        {cat.items.map((item, idx) => (
                          <tr key={item.id} className="group align-middle">
                            {/* Sub-Sr. No. (1.1, 1.2...) */}
                            <td className="border border-[#9CA3AF] p-1 text-center">
                              <input
                                type="text"
                                value={item.srNo}
                                onChange={(e) =>
                                  updateServiceItemField(
                                    cat.id,
                                    item.id,
                                    'srNo',
                                    e.target.value
                                  )
                                }
                                aria-label="Service Item Number"
                                className="editable-field w-full text-center text-[12px] font-medium py-1 px-0.5"
                              />
                            </td>

                            {/* Item Description */}
                            <td className="border border-[#9CA3AF] p-1">
                              <textarea
                                rows={2}
                                value={item.description}
                                onChange={(e) => {
                                  updateServiceItemField(
                                    cat.id,
                                    item.id,
                                    'description',
                                    e.target.value
                                  );
                                  handleTextareaInput(e);
                                }}
                                placeholder="Service item title..."
                                aria-label="Service Item Description"
                                className="editable-field w-full text-[12px] font-medium py-1 px-1.5 resize-none leading-[1.45]"
                              />
                            </td>
                            {/* Specifications + Delete Row Option */}
                            <td className="border border-[#9CA3AF] p-1">
                              <div className="flex items-start gap-1">
                                <textarea
                                  rows={2}
                                  value={item.specifications}
                                  onChange={(e) => {
                                    updateServiceItemField(
                                      cat.id,
                                      item.id,
                                      'specifications',
                                      e.target.value
                                    );
                                    handleTextareaInput(e);
                                  }}
                                  placeholder="Service item scope & deliverables..."
                                  aria-label="Service Item Specifications"
                                  className="editable-field flex-1 text-[12px] text-[#374151] py-1 px-1.5 resize-none leading-[1.45]"
                                />
                                <button
                                  type="button"
                                  onClick={() => deleteServiceItem(cat.id, item.id)}
                                  title="Delete Service Row"
                                  aria-label="Delete Service Row"
                                  className="no-print mt-1 inline-flex items-center justify-center w-5 h-5 rounded bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white transition-colors shrink-0 cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </td>

                            {/* Row-Spanned Unit Price (% of Total project cost) */}
                            {idx === 0 && (
                              <td
                                rowSpan={cat.items.length}
                                className="border border-[#9CA3AF] p-2 text-right align-middle bg-white"
                              >
                                <div className="flex flex-col items-end justify-center">
                                  <div className="inline-flex items-center justify-end">
                                    <input
                                      type="number"
                                      min="0"
                                      max="100"
                                      step="any"
                                      value={cat.percentage}
                                      onChange={(e) =>
                                        updateServiceCategoryField(
                                          cat.id,
                                          'percentage',
                                          e.target.value
                                        )
                                      }
                                      aria-label={`${cat.title} Percentage`}
                                      className="editable-field w-14 text-right font-mono font-bold text-[12px] text-[#111827] px-1 py-0.5"
                                    />
                                    <span className="font-bold text-[12px] text-[#111827]">
                                      %
                                    </span>
                                  </div>
                                  <input
                                    type="text"
                                    value={cat.unitPriceSuffix}
                                    onChange={(e) =>
                                      updateServiceCategoryField(
                                        cat.id,
                                        'unitPriceSuffix',
                                        e.target.value
                                      )
                                    }
                                    aria-label="Percentage Basis Label"
                                    className="editable-field w-full text-right text-[12px] text-[#374151] px-1 py-0.5 mt-0.5"
                                  />
                                </div>
                              </td>
                            )}

                            {/* Row-Spanned Total Price (₹) Calculated from Execution Cost */}
                            {idx === 0 && (
                              <td
                                rowSpan={cat.items.length}
                                className="border border-[#9CA3AF] py-2 px-2 text-right align-middle font-mono font-semibold text-[12px] text-[#111827] bg-white"
                              >
                                {formatIndianNumber(catAmount)}
                              </td>
                            )}
                          </tr>
                        ))}
                      </React.Fragment>
                    );
                  })}

                  {/* Part II Total Row: J | Total Project Service Charges : "J" */}
                  <tr className="bg-white font-bold text-[#E5A000]">
                    <td className="border border-[#9CA3AF] py-1.5 px-1 text-center text-[13px]">
                      J
                    </td>
                    <td colSpan={3} className="border border-[#9CA3AF] py-1.5 px-2">
                      <input
                        type="text"
                        value={doc.serviceTotalLabel}
                        onChange={(e) =>
                          updateField('serviceTotalLabel', e.target.value)
                        }
                        aria-label="Total Project Service Charges Label"
                        className="editable-field w-full text-[13px] font-bold text-[#E5A000] px-1"
                      />
                    </td>
                    <td className="border border-[#9CA3AF] py-1.5 px-2 text-right font-mono font-bold text-[13px] text-[#E5A000]">
                      {formatIndianNumber(financials.serviceTotal)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* ----------------------------------------------------------------
                PART III: iii. SUMMARY TABLE (COMBINING PART I "I" + PART II "J")
            ---------------------------------------------------------------- */}
            <div className="overflow-x-auto">
              <table className="w-full border-collapse border border-[#9CA3AF] text-[12px] table-fixed min-w-[920px] print:min-w-0">
                <colgroup>
                  <col className="w-[54px] print:w-[5%]" />
                  <col className="w-[68%] print:w-[65%]" />
                  <col className="w-[237px] print:w-[20%]" />
                  <col className="w-[120px] print:w-[10%]" />
                </colgroup>

                <thead>
                  <tr className="bg-[#F2A900] text-white">
                    <th
                      colSpan={4}
                      className="border border-[#9CA3AF] py-1 px-3 text-center font-bold text-[13px]"
                    >
                      iii. Summary
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {/* Row 1: Total Project Execution Cost : "I" */}
                  <tr className="bg-white font-bold text-[#111827]">
                    <td className="border border-[#9CA3AF] py-1.5 px-1 text-center">
                      1
                    </td>
                    <td colSpan={2} className="border border-[#9CA3AF] py-1.5 px-2">
                      <input
                        type="text"
                        value={doc.summaryExecutionLabel}
                        onChange={(e) =>
                          updateField('summaryExecutionLabel', e.target.value)
                        }
                        aria-label="Summary Execution Cost Label"
                        className="editable-field w-full text-[12px] font-bold text-[#111827] px-1"
                      />
                    </td>
                    <td className="border border-[#9CA3AF] py-1.5 px-2 text-right font-mono font-bold text-[12px] text-[#111827]">
                      {formatIndianNumber(financials.executionTotal)}
                    </td>
                  </tr>

                  {/* Row 2: Total Project Service Charges : "J" */}
                  <tr className="bg-white font-bold text-[#111827]">
                    <td className="border border-[#9CA3AF] py-1.5 px-1 text-center">
                      2
                    </td>
                    <td colSpan={2} className="border border-[#9CA3AF] py-1.5 px-2">
                      <input
                        type="text"
                        value={doc.summaryServiceLabel}
                        onChange={(e) =>
                          updateField('summaryServiceLabel', e.target.value)
                        }
                        aria-label="Summary Service Charges Label"
                        className="editable-field w-full text-[12px] font-bold text-[#111827] px-1"
                      />
                    </td>
                    <td className="border border-[#9CA3AF] py-1.5 px-2 text-right font-mono font-bold text-[12px] text-[#111827]">
                      {formatIndianNumber(financials.serviceTotal)}
                    </td>
                  </tr>

                  {/* Row 3: Total Amount (Gold Highlight Row = I + J) */}
                  <tr className="bg-[#F2A900] text-white font-bold">
                    <td className="border border-[#9CA3AF] py-1.5 px-1 text-center text-[13px]">
                      3
                    </td>
                    <td colSpan={2} className="border border-[#9CA3AF] py-1.5 px-2">
                      <input
                        type="text"
                        value={doc.summaryGrandLabel}
                        onChange={(e) =>
                          updateField('summaryGrandLabel', e.target.value)
                        }
                        aria-label="Summary Total Amount Label"
                        className="editable-gold-header w-full text-[13px] font-bold text-white px-1 bg-transparent"
                      />
                    </td>
                    <td className="border border-[#9CA3AF] py-1.5 px-2 text-right font-mono font-bold text-[13px] text-white">
                      {formatIndianNumber(financials.grandSummaryTotal)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* ----------------------------------------------------------------
                PAYMENT TERMS, DURATION & 16-CLAUSE TERMS AND CONDITIONS
            ---------------------------------------------------------------- */}
            <div className="pt-2 space-y-2.5 text-[12px] leading-[1.45]">
              {/* Payment Terms Block */}
              <div className="border border-[#9CA3AF]">
                <div className="bg-[#FAFAFA] border-b border-[#9CA3AF] px-2.5 py-1 text-[13px] font-bold text-[#E5A000]">
                  Payment Terms
                </div>
                <div className="p-1.5 bg-white">
                  <textarea
                    rows={5}
                    value={doc.paymentTerms}
                    onChange={(e) => {
                      updateField('paymentTerms', e.target.value);
                      handleTextareaInput(e);
                    }}
                    aria-label="Payment Terms"
                    className="editable-field w-full text-[12px] text-[#222222] leading-[1.45] px-1.5 py-0.5 resize-none"
                  />
                </div>
              </div>

              {/* Duration Block */}
              <div className="border border-[#9CA3AF]">
                <div className="bg-[#FAFAFA] border-b border-[#9CA3AF] px-2.5 py-1 text-[13px] font-bold text-[#E5A000]">
                  Duration
                </div>
                <div className="p-1.5 bg-white">
                  <textarea
                    rows={2}
                    value={doc.duration}
                    onChange={(e) => {
                      updateField('duration', e.target.value);
                      handleTextareaInput(e);
                    }}
                    aria-label="Duration"
                    className="editable-field w-full text-[12px] text-[#222222] leading-[1.45] px-1.5 py-0.5 resize-none"
                  />
                </div>
              </div>

              {/* Terms and Conditions Block (16 Clauses - Permanent Non-Editable) */}
              <div className="border border-[#9CA3AF] select-none">
                <div className="bg-[#FAFAFA] border-b border-[#9CA3AF] px-2.5 py-1 text-[13px] font-bold text-[#E5A000]">
                  Terms and Conditions:
                </div>
                <div className="px-3 py-2 bg-white text-[12px] text-[#222222] leading-[1.45] whitespace-pre-line">
                  {doc.termsAndConditions}
                </div>
                {/* Closing Thank You Line */}
                <div className="border-t border-[#9CA3AF] px-2.5 py-1.5 bg-white">
                  <div className="w-full text-[12px] italic font-bold text-[#E5A000] px-1 py-0.5">
                    {doc.closingThankYou}
                  </div>
                </div>
              </div>
            </div>

            {/* ----------------------------------------------------------------
                SIGNATORY, BANK PAYMENT DETAILS & GOLD CONTACT FOOTER
            ---------------------------------------------------------------- */}
            <div className="pt-4 flex flex-col md:flex-row md:items-end justify-between gap-6 text-[12px]">
              {/* Left: Signature Upload + Authorized Signatory Block */}
              <div className="flex-1 flex flex-col items-center justify-end pt-4 pb-2">
                {doc.signatureImage || doc.signatureFileName ? (
                  <div className="relative group mb-1.5 flex flex-col items-center">
                    {doc.signatureIsImage !== false &&
                    typeof doc.signatureImage === 'string' &&
                    doc.signatureImage.startsWith('data:image/') ? (
                      <img
                        src={doc.signatureImage}
                        alt={doc.signatureFileName || 'Authorized Signature'}
                        className="max-h-20 max-w-[220px] object-contain"
                      />
                    ) : (
                      <div className="inline-flex items-center gap-2 px-3 py-2 rounded border border-[#9CA3AF] bg-[#FAFAFA] text-[#1F2937] text-[11px] font-semibold">
                        <FileText className="w-4 h-4 text-[#E5A000] shrink-0" />
                        <span className="max-w-[200px] truncate">{doc.signatureFileName}</span>
                      </div>
                    )}
                    <div className="no-print mt-1 flex items-center gap-2">
                      <label className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-gray-100 hover:bg-gray-200 text-[#374151] text-[10px] font-semibold cursor-pointer transition-colors">
                        <Upload className="w-3 h-3 text-[#E5A000]" />
                        <span>Change File</span>
                        <input
                          type="file"
                          onChange={handleSignatureUpload}
                          className="hidden"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={handleRemoveSignature}
                        title="Remove Uploaded File"
                        className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white text-[10px] font-semibold transition-colors cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                        <span>Remove</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <label className="no-print mb-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-dashed border-[#9CA3AF] hover:border-[#F2A900] hover:bg-[#FFFDF5] text-[#4B5563] hover:text-[#B47B00] text-[11px] font-semibold cursor-pointer transition-colors">
                    <Upload className="w-3.5 h-3.5 text-[#E5A000]" />
                    <span>Upload File (Signature / Stamp)</span>
                    <input
                      type="file"
                      onChange={handleSignatureUpload}
                      className="hidden"
                    />
                  </label>
                )}

                <input
                  type="text"
                  value={doc.signatoryName}
                  onChange={(e) => updateField('signatoryName', e.target.value)}
                  aria-label="Signatory Name"
                  className="editable-field text-center text-[13px] font-bold text-[#E5A000] px-2 py-0.5 w-64"
                />
                <input
                  type="text"
                  value={doc.signatoryRole}
                  onChange={(e) => updateField('signatoryRole', e.target.value)}
                  aria-label="Signatory Designation"
                  className="editable-field text-center text-[12px] font-semibold text-[#E5A000] px-2 py-0.5 w-48"
                />
              </div>

              {/* Right: Payment Method Bank Details + Gold Contact Box */}
              <div className="w-full md:w-[340px] border border-[#9CA3AF] bg-white">
                <div className="px-3 py-2 space-y-1">
                  <div className="text-[13px] font-bold text-[#E5A000] mb-1">
                    Payment Method :
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#222222] shrink-0">
                      Bank Name :
                    </span>
                    <input
                      type="text"
                      value={doc.bankName}
                      onChange={(e) => updateField('bankName', e.target.value)}
                      aria-label="Bank Name"
                      className="editable-field text-[12px] text-[#222222] text-left w-44 px-1"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#222222] shrink-0">
                      Branch Name:
                    </span>
                    <input
                      type="text"
                      value={doc.branchName}
                      onChange={(e) => updateField('branchName', e.target.value)}
                      aria-label="Branch Name"
                      className="editable-field text-[12px] text-[#222222] text-left w-44 px-1"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#222222] shrink-0">
                      Bank IFSC Code :
                    </span>
                    <input
                      type="text"
                      value={doc.bankIfsc}
                      onChange={(e) => updateField('bankIfsc', e.target.value)}
                      aria-label="Bank IFSC Code"
                      className="editable-field text-[12px] font-mono text-[#222222] text-left w-44 px-1"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#222222] shrink-0">
                      Bank Account No. :
                    </span>
                    <input
                      type="text"
                      value={doc.bankAccountNo}
                      onChange={(e) => updateField('bankAccountNo', e.target.value)}
                      aria-label="Bank Account Number"
                      className="editable-field text-[12px] font-mono text-[#222222] text-left w-44 px-1"
                    />
                  </div>
                </div>

                {/* Solid Gold Contact No. & Email ID Footer Bar */}
                <div className="bg-[#F2A900] text-white px-3 py-2 border-t border-[#9CA3AF] space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold shrink-0">Contact No.:</span>
                    <input
                      type="text"
                      value={doc.contactNo}
                      onChange={(e) => updateField('contactNo', e.target.value)}
                      aria-label="Contact Number"
                      className="editable-gold-header text-[12px] font-bold text-white text-left w-44 px-1 bg-transparent"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold shrink-0">Email ID:</span>
                    <input
                      type="text"
                      value={doc.emailId}
                      onChange={(e) => updateField('emailId', e.target.value)}
                      aria-label="Email ID"
                      className="editable-gold-header text-[12px] font-bold text-white text-left w-44 px-1 bg-transparent"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

export default QuotationPage;
