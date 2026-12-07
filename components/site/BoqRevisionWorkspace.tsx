'use client';

import React, { useState, useMemo, useRef, useEffect, useCallback, memo } from 'react';
import {
  Layers,
  Search,
  Plus,
  ChevronRight,
  ChevronDown,
  ArrowLeft,
  GitCompareArrows,
  Sigma,
  FileSpreadsheet,
  Building2,
  MapPin,
  Calendar,
  User,
  Sparkles,
  X,
  CheckCircle2,
  Edit3,
  Trash2,
  Copy,
  Filter,
  ArrowUpRight,
  ArrowDownRight,
  SlidersHorizontal,
  FolderPlus,
  Eye,
  Download,
  Upload,
  Undo2,
} from 'lucide-react';
import { fetchCatalogItems } from '@/lib/finance/financeData';

// ============================================================================
// TYPES & CONSTANTS
// ============================================================================

export interface BoqCatalogItem {
  id: string;
  itemName: string;
  majorCategory: string;
  subSection: string;
  specification: string;
  brand: string;
  unit: string;
  suggestedRate?: number;
}

export interface BoqLineItem {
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
}

export interface BoqColumnHeaders {
  srNo: string;
  itemDescription: string;
  specifications: string;
  brand: string;
  qty: string;
  unit: string;
  unitPrice: string;
  totalPrice: string;
}

export interface BoqRevision {
  id: string;
  name: string;
  isMain: boolean;
  createdAt: string;
  preparedBy: string;
  notes: string;
  scopeOfWork: string;
  sectionTitle: string;
  columnHeaders: BoqColumnHeaders;
  items: BoqLineItem[];
}

export interface StudioProjectRef {
  id: string;
  project_code?: string;
  project_name?: string;
  name?: string;
  company_name?: string;
  client_name?: string;
  status?: string;
}

export interface BoqProject {
  id: string;
  linkedProjectId?: string;
  code: string;
  name: string;
  client: string;
  location: string;
  drawingRef: string;
  revisions: BoqRevision[];
}

interface BoqComparisonRow {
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

const BOQ_STORAGE_KEY = 'archemist_site_boq_revisions_v1';

// ============================================================================
// 1. FINANCE-STYLE CATALOG DATABASE (Auto-fills Spec, Manufacturer/Brand, Unit)
// ============================================================================
const CATALOG_ITEMS_DB: BoqCatalogItem[] = [
  // Structural MS Steel Items (Croda Chemicals Staircase Format)
  {
    id: 'cat-1',
    itemName: 'Column C1 (SHS 100x100x6mm)',
    majorCategory: 'A. STRUCTURAL MS STEEL WORK',
    subSection: '1. COLUMNS (SHS 100x100x6mm)',
    specification:
      'SHS 100x100x6mm - 1 No. (As per Drg No. MS STR-01 to 07) including cutting, welding, gusset plates & erection',
    brand: 'Tata Structura / SAIL (IS 4923)',
    unit: 'RMT',
    suggestedRate: 2150,
  },
  {
    id: 'cat-2',
    itemName: 'Column C2 (SHS 100x100x6mm)',
    majorCategory: 'A. STRUCTURAL MS STEEL WORK',
    subSection: '1. COLUMNS (SHS 100x100x6mm)',
    specification: 'SHS 100x100x6mm - 1 No. full height landing column with base plate & anchor fasteners',
    brand: 'Tata Structura / SAIL (IS 4923)',
    unit: 'RMT',
    suggestedRate: 2150,
  },
  {
    id: 'cat-3',
    itemName: 'Column C3 (SHS 100x100x6mm)',
    majorCategory: 'A. STRUCTURAL MS STEEL WORK',
    subSection: '1. COLUMNS (SHS 100x100x6mm)',
    specification: 'SHS 100x100x6mm - 1 No. intermediate flight column with welded cleats',
    brand: 'Tata Structura / SAIL (IS 4923)',
    unit: 'RMT',
    suggestedRate: 2150,
  },
  {
    id: 'cat-4',
    itemName: 'Beam PB1.1 (ISMC 150)',
    majorCategory: 'A. STRUCTURAL MS STEEL WORK',
    subSection: '2. PLINTH / TIE BEAMS',
    specification: 'ISMC 150 - 2 Nos. Plinth / Tie Beams welded to column flanges with stiffener plates',
    brand: 'SAIL / Jindal (IS 2062 E250)',
    unit: 'RMT',
    suggestedRate: 1850,
  },
  {
    id: 'cat-5',
    itemName: 'Beam PB1.2 (ISMC 150)',
    majorCategory: 'A. STRUCTURAL MS STEEL WORK',
    subSection: '2. PLINTH / TIE BEAMS',
    specification: 'ISMC 150 - 3 Nos. Landing & Tie Beams with end connection angles',
    brand: 'SAIL / Jindal (IS 2062 E250)',
    unit: 'RMT',
    suggestedRate: 1850,
  },
  {
    id: 'cat-6',
    itemName: 'Beam CB1.1 (ISMC 100)',
    majorCategory: 'A. STRUCTURAL MS STEEL WORK',
    subSection: '3. CROSS / RUNG BEAMS',
    specification: 'ISMC 100 - 3 Nos. Cross / Rung Beams supporting mid-landing chequered plate',
    brand: 'SAIL / Jindal (IS 2062 E250)',
    unit: 'RMT',
    suggestedRate: 1320,
  },
  {
    id: 'cat-7',
    itemName: 'Stringer SB1 (ISMC 200)',
    majorCategory: 'A. STRUCTURAL MS STEEL WORK',
    subSection: '5. STAIR STRINGER BEAMS',
    specification: 'ISMC 200 - 1 No. Inclined Stair Stringer Beam with mitered ends and splice plates',
    brand: 'SAIL / Jindal (IS 2062 E250)',
    unit: 'RMT',
    suggestedRate: 2680,
  },
  {
    id: 'cat-8',
    itemName: 'Tread Cleat M1.1 (ISA 50x50x6mm)',
    majorCategory: 'A. STRUCTURAL MS STEEL WORK',
    subSection: '6. TREAD SUPPORT CLEATS',
    specification: 'ISA 50x50x6mm - 10 Nos. Tread Support Cleats welded to stringer inner web',
    brand: 'SAIL / Jindal (IS 2062 E250)',
    unit: 'RMT',
    suggestedRate: 640,
  },
  {
    id: 'cat-9',
    itemName: 'Tread Cleat M1.2 (ISA 50x50x6mm)',
    majorCategory: 'A. STRUCTURAL MS STEEL WORK',
    subSection: '6. TREAD SUPPORT CLEATS',
    specification: 'ISA 50x50x6mm - 56 Nos. Main Flight Tread Support Cleats welded at 250mm c/c',
    brand: 'SAIL / Jindal (IS 2062 E250)',
    unit: 'RMT',
    suggestedRate: 640,
  },
  {
    id: 'cat-10',
    itemName: 'Base Plate BP1 (250x250x16mm)',
    majorCategory: 'A. STRUCTURAL MS STEEL WORK',
    subSection: '1. COLUMNS (SHS 100x100x6mm)',
    specification: '250x250x16mm MS Base Plate with 4 Nos. M20 Hilti chemical anchor bolts & non-shrink grout',
    brand: 'Jindal / Hilti HAS-U',
    unit: 'Nos',
    suggestedRate: 1950,
  },
  {
    id: 'cat-11',
    itemName: 'Chequered Plate - Treads & Landings (6mm)',
    majorCategory: 'B. MS CHEQUERED PLATE, HANDRAIL & FINISHES',
    subSection: '1. TREADS, LANDINGS & HANDRAILS',
    specification: '6mm thick MS Chequered Plate bent to tread profile (1000x275mm) & landing deck welded to cleats',
    brand: 'SAIL / JSW Steel (IS 3502)',
    unit: 'Sq.m',
    suggestedRate: 4450,
  },
  {
    id: 'cat-12',
    itemName: 'MS Handrail & Balusters (40mm NB)',
    majorCategory: 'B. MS CHEQUERED PLATE, HANDRAIL & FINISHES',
    subSection: '1. TREADS, LANDINGS & HANDRAILS',
    specification: '40mm NB ERW MS Pipe top handrail with 25mm NB vertical balusters @ 900mm c/c & 2 mid-rails',
    brand: 'Tata Pipes / Jindal (IS 1239)',
    unit: 'RMT',
    suggestedRate: 1480,
  },
  {
    id: 'cat-13',
    itemName: 'Anti-Corrosive Epoxy Primer & PU Topcoat',
    majorCategory: 'B. MS CHEQUERED PLATE, HANDRAIL & FINISHES',
    subSection: '2. PROTECTIVE COATING & PAINTING',
    specification: 'Surface preparation by power tool cleaning, 2 coats Zinc Phosphate Epoxy Primer + 2 coats PU Industrial Enamel',
    brand: 'Asian Paints / Berger Protective',
    unit: 'Sq.m',
    suggestedRate: 380,
  },
  // Civil, Concrete & Interior Items
  {
    id: 'cat-14',
    itemName: 'OPC 53 Grade Cement',
    majorCategory: 'A. CIVIL & RCC STRUCTURAL WORKS',
    subSection: '1. CEMENT, CONCRETE & REINFORCEMENT',
    specification: 'Supply of Ordinary Portland Cement (OPC 53 Grade) in 50kg HDPE bags conforming to IS 12269',
    brand: 'UltraTech Cement',
    unit: 'Bags',
    suggestedRate: 410,
  },
  {
    id: 'cat-15',
    itemName: 'M30 Ready Mix Concrete (RMC)',
    majorCategory: 'A. CIVIL & RCC STRUCTURAL WORKS',
    subSection: '1. CEMENT, CONCRETE & REINFORCEMENT',
    specification: 'M30 Grade Ready Mix Concrete including pumping, vibrating, shuttering & curing as per IS 456',
    brand: 'UltraTech Concrete',
    unit: 'cum',
    suggestedRate: 6500,
  },
  {
    id: 'cat-16',
    itemName: 'Fe-550D TMT Steel Reinforcement Bars',
    majorCategory: 'A. CIVIL & RCC STRUCTURAL WORKS',
    subSection: '1. CEMENT, CONCRETE & REINFORCEMENT',
    specification: 'Supply, cutting, bending & binding of Fe-550D thermo-mechanically treated ribbed steel bars',
    brand: 'Tata Tiscon',
    unit: 'kg',
    suggestedRate: 74,
  },
  {
    id: 'cat-17',
    itemName: 'AAC Blocks Masonry (200mm)',
    majorCategory: 'B. MASONRY & PLASTERING',
    subSection: '1. BLOCKWORK & PLASTER',
    specification: '600x200x200mm Autoclaved Aerated Concrete blocks laid in polymer-modified thin-bed jointing mortar',
    brand: 'Magicrete',
    unit: 'cum',
    suggestedRate: 4850,
  },
  {
    id: 'cat-18',
    itemName: 'Double Charge Vitrified Tiles (600x600mm)',
    majorCategory: 'C. FLOORING & FINISHING',
    subSection: '1. TILING & WALL CLADDING',
    specification: 'Full-body double charge vitrified floor tiles laid over 20mm CM bed with polymer adhesive & epoxy grout',
    brand: 'Kajaria Eternity',
    unit: 'Sq.m',
    suggestedRate: 1350,
  },
  {
    id: 'cat-19',
    itemName: 'Gypsum False Ceiling (12.5mm)',
    majorCategory: 'A. INTERIOR PARTITIONS & CEILINGS',
    subSection: '1. FALSE CEILING & ACOUSTICS',
    specification: '12.5mm tapered-edge gypsum plasterboard fixed to GI perimeter & intermediate channel framework',
    brand: 'Saint-Gobain Gyproc',
    unit: 'Sq.m',
    suggestedRate: 920,
  },
  {
    id: 'cat-20',
    itemName: '12mm Toughened Glass Partition',
    majorCategory: 'A. INTERIOR PARTITIONS & CEILINGS',
    subSection: '2. GLAZING & DOORS',
    specification: '12mm clear toughened float glass partition fixed in slim anodized aluminum U-channels with silicone sealant',
    brand: 'Saint-Gobain / Dorma',
    unit: 'Sq.m',
    suggestedRate: 3250,
  },
];

const UNITS_LIST = ['RMT', 'Sq.m', 'Nos', 'cum', 'kg', 'Bags', 'ltr', 'set'];

const DEFAULT_COLUMN_HEADERS: BoqColumnHeaders = {
  srNo: 'Sr. No.',
  itemDescription: 'Item Description',
  specifications: 'Specifications',
  brand: 'Manufacturer/ Brand',
  qty: 'Qty.',
  unit: 'Unit',
  unitPrice: 'Unit Price (₹)',
  totalPrice: 'Total Price (₹)',
};

// ============================================================================
// 2. INITIAL MULTI-PROJECT BOQ REVISIONS DATA (Croda Chemicals + 2 Projects)
// ============================================================================
const INITIAL_PROJECTS: BoqProject[] = [
  {
    id: 'PRJ-CRODA-01',
    code: 'PRJ-104',
    name: 'Croda Chemicals — Production Office Staircase MS Structure',
    client: 'Croda Chemicals (India) Pvt. Ltd.',
    location: 'Kopar Khairane, Navi Mumbai',
    drawingRef: 'Drg No. MS STR-01 to 07',
    revisions: [
      {
        id: 'rev-croda-main',
        name: 'BOQ Main',
        isMain: true,
        createdAt: '29 Sep 2026',
        preparedBy: 'R. Deshmukh (Structural)',
        notes: 'Original Tender Issue Baseline BOQ (Drg No. MS STR-01 to 07)',
        scopeOfWork:
          'Fabrication, supply, surface preparation, anti-corrosive primer, and site erection of Structural MS Staircase & Landing Framing at Production Office, Croda Chemicals (Kopar Khairane) strictly as per Drg No. MS STR-01 to 07.',
        sectionTitle: 'i. Execution Cost',
        columnHeaders: { ...DEFAULT_COLUMN_HEADERS },
        items: [
          {
            id: 'cr-101',
            srNo: '1.01',
            majorCategory: 'A. STRUCTURAL MS STEEL WORK',
            subSection: '1. COLUMNS (SHS 100x100x6mm)',
            itemName: 'Column C1 (SHS 100x100x6mm)',
            specification: 'SHS 100x100x6mm - 1 No. (As per Drg No. MS STR-01 to 07)',
            brand: 'Tata Structura / SAIL (IS 4923)',
            qty: 5.37,
            unit: 'RMT',
            rate: 2150,
          },
          {
            id: 'cr-102',
            srNo: '1.02',
            majorCategory: 'A. STRUCTURAL MS STEEL WORK',
            subSection: '1. COLUMNS (SHS 100x100x6mm)',
            itemName: 'Column C2 (SHS 100x100x6mm)',
            specification: 'SHS 100x100x6mm - 1 No. full height landing column',
            brand: 'Tata Structura / SAIL (IS 4923)',
            qty: 6.315,
            unit: 'RMT',
            rate: 2150,
          },
          {
            id: 'cr-103',
            srNo: '1.03',
            majorCategory: 'A. STRUCTURAL MS STEEL WORK',
            subSection: '1. COLUMNS (SHS 100x100x6mm)',
            itemName: 'Column C3 (SHS 100x100x6mm)',
            specification: 'SHS 100x100x6mm - 1 No. intermediate flight column',
            brand: 'Tata Structura / SAIL (IS 4923)',
            qty: 6.114,
            unit: 'RMT',
            rate: 2150,
          },
          {
            id: 'cr-201',
            srNo: '2.01',
            majorCategory: 'A. STRUCTURAL MS STEEL WORK',
            subSection: '2. PLINTH / TIE BEAMS',
            itemName: 'Beam PB1.1 (ISMC 150)',
            specification: 'ISMC 150 - 2 Nos. Plinth / Tie Beams',
            brand: 'SAIL / Jindal (IS 2062 E250)',
            qty: 5.8,
            unit: 'RMT',
            rate: 1850,
          },
          {
            id: 'cr-202',
            srNo: '2.02',
            majorCategory: 'A. STRUCTURAL MS STEEL WORK',
            subSection: '2. PLINTH / TIE BEAMS',
            itemName: 'Beam PB1.2 (ISMC 150)',
            specification: 'ISMC 150 - 3 Nos. Landing & Tie Beams',
            brand: 'SAIL / Jindal (IS 2062 E250)',
            qty: 8.7,
            unit: 'RMT',
            rate: 1850,
          },
          {
            id: 'cr-301',
            srNo: '3.01',
            majorCategory: 'A. STRUCTURAL MS STEEL WORK',
            subSection: '3. CROSS / RUNG BEAMS',
            itemName: 'Beam CB1.1 (ISMC 100)',
            specification: 'ISMC 100 - 3 Nos. Cross / Rung Beams',
            brand: 'SAIL / Jindal (IS 2062 E250)',
            qty: 8.7,
            unit: 'RMT',
            rate: 1320,
          },
          {
            id: 'cr-501',
            srNo: '5.01',
            majorCategory: 'A. STRUCTURAL MS STEEL WORK',
            subSection: '5. STAIR STRINGER BEAMS',
            itemName: 'Stringer SB1 (ISMC 200)',
            specification: 'ISMC 200 - 1 No. Inclined Stair Stringer Beam',
            brand: 'SAIL / Jindal (IS 2062 E250)',
            qty: 2.199,
            unit: 'RMT',
            rate: 2680,
          },
          {
            id: 'cr-601',
            srNo: '6.01',
            majorCategory: 'A. STRUCTURAL MS STEEL WORK',
            subSection: '6. TREAD SUPPORT CLEATS',
            itemName: 'Tread Cleat M1.1 (ISA 50x50x6mm)',
            specification: 'ISA 50x50x6mm - 10 Nos. Tread Support Cleats',
            brand: 'SAIL / Jindal (IS 2062 E250)',
            qty: 11.0,
            unit: 'RMT',
            rate: 640,
          },
          {
            id: 'cr-602',
            srNo: '6.02',
            majorCategory: 'A. STRUCTURAL MS STEEL WORK',
            subSection: '6. TREAD SUPPORT CLEATS',
            itemName: 'Tread Cleat M1.2 (ISA 50x50x6mm)',
            specification: 'ISA 50x50x6mm - 56 Nos. Main Flight Tread Support Cleats',
            brand: 'SAIL / Jindal (IS 2062 E250)',
            qty: 61.6,
            unit: 'RMT',
            rate: 640,
          },
          {
            id: 'cr-b101',
            srNo: '1.01',
            majorCategory: 'B. MS CHEQUERED PLATE, HANDRAIL & FINISHES',
            subSection: '1. TREADS, LANDINGS & HANDRAILS',
            itemName: 'Chequered Plate - Treads & Landings (6mm)',
            specification: '6mm thick MS Chequered Plate bent to tread profile & landing deck',
            brand: 'SAIL / JSW Steel (IS 3502)',
            qty: 14.5,
            unit: 'Sq.m',
            rate: 4450,
          },
          {
            id: 'cr-b102',
            srNo: '1.02',
            majorCategory: 'B. MS CHEQUERED PLATE, HANDRAIL & FINISHES',
            subSection: '1. TREADS, LANDINGS & HANDRAILS',
            itemName: 'MS Handrail & Balusters (40mm NB)',
            specification: '40mm NB ERW MS Pipe handrail with 25mm NB vertical balusters',
            brand: 'Tata Pipes / Jindal (IS 1239)',
            qty: 18.0,
            unit: 'RMT',
            rate: 1480,
          },
        ],
      },
      {
        id: 'rev-croda-r1',
        name: 'BOQ R1',
        isMain: false,
        createdAt: '06 Oct 2026',
        preparedBy: 'R. Deshmukh (Structural)',
        notes: 'Site measurement update: Landing width extended & handrail length adjusted',
        scopeOfWork:
          'Revised site measurement BOQ R1 incorporating extended mid-landing platform (+2.5 Sq.m) and adjusted column C2 height (+0.685 RMT) at Croda Chemicals.',
        sectionTitle: 'i. Execution Cost',
        columnHeaders: { ...DEFAULT_COLUMN_HEADERS },
        items: [
          {
            id: 'cr-101',
            srNo: '1.01',
            majorCategory: 'A. STRUCTURAL MS STEEL WORK',
            subSection: '1. COLUMNS (SHS 100x100x6mm)',
            itemName: 'Column C1 (SHS 100x100x6mm)',
            specification: 'SHS 100x100x6mm - 1 No. (As per Drg No. MS STR-01 to 07)',
            brand: 'Tata Structura / SAIL (IS 4923)',
            qty: 5.37,
            unit: 'RMT',
            rate: 2150,
          },
          {
            id: 'cr-102',
            srNo: '1.02',
            majorCategory: 'A. STRUCTURAL MS STEEL WORK',
            subSection: '1. COLUMNS (SHS 100x100x6mm)',
            itemName: 'Column C2 (SHS 100x100x6mm)',
            specification: 'SHS 100x100x6mm - 1 No. full height landing column (+0.685m height)',
            brand: 'Tata Structura / SAIL (IS 4923)',
            qty: 7.0,
            unit: 'RMT',
            rate: 2150,
          },
          {
            id: 'cr-103',
            srNo: '1.03',
            majorCategory: 'A. STRUCTURAL MS STEEL WORK',
            subSection: '1. COLUMNS (SHS 100x100x6mm)',
            itemName: 'Column C3 (SHS 100x100x6mm)',
            specification: 'SHS 100x100x6mm - 1 No. intermediate flight column',
            brand: 'Tata Structura / SAIL (IS 4923)',
            qty: 6.114,
            unit: 'RMT',
            rate: 2150,
          },
          {
            id: 'cr-201',
            srNo: '2.01',
            majorCategory: 'A. STRUCTURAL MS STEEL WORK',
            subSection: '2. PLINTH / TIE BEAMS',
            itemName: 'Beam PB1.1 (ISMC 150)',
            specification: 'ISMC 150 - 2 Nos. Plinth / Tie Beams',
            brand: 'SAIL / Jindal (IS 2062 E250)',
            qty: 5.8,
            unit: 'RMT',
            rate: 1850,
          },
          {
            id: 'cr-202',
            srNo: '2.02',
            majorCategory: 'A. STRUCTURAL MS STEEL WORK',
            subSection: '2. PLINTH / TIE BEAMS',
            itemName: 'Beam PB1.2 (ISMC 150)',
            specification: 'ISMC 150 - 3 Nos. Landing & Tie Beams (Reduced span at north bay)',
            brand: 'SAIL / Jindal (IS 2062 E250)',
            qty: 7.5,
            unit: 'RMT',
            rate: 1850,
          },
          {
            id: 'cr-301',
            srNo: '3.01',
            majorCategory: 'A. STRUCTURAL MS STEEL WORK',
            subSection: '3. CROSS / RUNG BEAMS',
            itemName: 'Beam CB1.1 (ISMC 100)',
            specification: 'ISMC 100 - 3 Nos. Cross / Rung Beams',
            brand: 'SAIL / Jindal (IS 2062 E250)',
            qty: 8.7,
            unit: 'RMT',
            rate: 1320,
          },
          {
            id: 'cr-501',
            srNo: '5.01',
            majorCategory: 'A. STRUCTURAL MS STEEL WORK',
            subSection: '5. STAIR STRINGER BEAMS',
            itemName: 'Stringer SB1 (ISMC 200)',
            specification: 'ISMC 200 - 1 No. Inclined Stair Stringer Beam',
            brand: 'SAIL / Jindal (IS 2062 E250)',
            qty: 2.199,
            unit: 'RMT',
            rate: 2680,
          },
          {
            id: 'cr-601',
            srNo: '6.01',
            majorCategory: 'A. STRUCTURAL MS STEEL WORK',
            subSection: '6. TREAD SUPPORT CLEATS',
            itemName: 'Tread Cleat M1.1 (ISA 50x50x6mm)',
            specification: 'ISA 50x50x6mm - 10 Nos. Tread Support Cleats',
            brand: 'SAIL / Jindal (IS 2062 E250)',
            qty: 11.0,
            unit: 'RMT',
            rate: 640,
          },
          {
            id: 'cr-602',
            srNo: '6.02',
            majorCategory: 'A. STRUCTURAL MS STEEL WORK',
            subSection: '6. TREAD SUPPORT CLEATS',
            itemName: 'Tread Cleat M1.2 (ISA 50x50x6mm)',
            specification: 'ISA 50x50x6mm - 56 Nos. Main Flight Tread Support Cleats',
            brand: 'SAIL / Jindal (IS 2062 E250)',
            qty: 61.6,
            unit: 'RMT',
            rate: 640,
          },
          {
            id: 'cr-b101',
            srNo: '1.01',
            majorCategory: 'B. MS CHEQUERED PLATE, HANDRAIL & FINISHES',
            subSection: '1. TREADS, LANDINGS & HANDRAILS',
            itemName: 'Chequered Plate - Treads & Landings (6mm)',
            specification: '6mm thick MS Chequered Plate bent to tread profile & landing deck (+2.5 Sq.m)',
            brand: 'SAIL / JSW Steel (IS 3502)',
            qty: 17.0,
            unit: 'Sq.m',
            rate: 4450,
          },
          {
            id: 'cr-b102',
            srNo: '1.02',
            majorCategory: 'B. MS CHEQUERED PLATE, HANDRAIL & FINISHES',
            subSection: '1. TREADS, LANDINGS & HANDRAILS',
            itemName: 'MS Handrail & Balusters (40mm NB)',
            specification: '40mm NB ERW MS Pipe handrail with 25mm NB vertical balusters',
            brand: 'Tata Pipes / Jindal (IS 1239)',
            qty: 18.0,
            unit: 'RMT',
            rate: 1480,
          },
        ],
      },
      {
        id: 'rev-croda-r2',
        name: 'BOQ R2',
        isMain: false,
        createdAt: '14 Oct 2026',
        preparedBy: 'A. Kulkarni (QS Lead)',
        notes: 'Good-For-Construction (GFC) Revision: +5 RMT handrail extension, Hilti base plates & Epoxy PU paint added',
        scopeOfWork:
          'Good-For-Construction (GFC) Revision R2 including gallery handrail extension (+5 RMT), Hilti M20 chemical anchor base plates, and 2-coat Zinc Phosphate Epoxy + PU industrial finish.',
        sectionTitle: 'i. Execution Cost',
        columnHeaders: { ...DEFAULT_COLUMN_HEADERS },
        items: [
          {
            id: 'cr-101',
            srNo: '1.01',
            majorCategory: 'A. STRUCTURAL MS STEEL WORK',
            subSection: '1. COLUMNS (SHS 100x100x6mm)',
            itemName: 'Column C1 (SHS 100x100x6mm)',
            specification: 'SHS 100x100x6mm - 1 No. (As per Drg No. MS STR-01 to 07)',
            brand: 'Tata Structura / SAIL (IS 4923)',
            qty: 5.37,
            unit: 'RMT',
            rate: 2150,
          },
          {
            id: 'cr-102',
            srNo: '1.02',
            majorCategory: 'A. STRUCTURAL MS STEEL WORK',
            subSection: '1. COLUMNS (SHS 100x100x6mm)',
            itemName: 'Column C2 (SHS 100x100x6mm)',
            specification: 'SHS 100x100x6mm - 1 No. full height landing column (+0.685m height)',
            brand: 'Tata Structura / SAIL (IS 4923)',
            qty: 7.0,
            unit: 'RMT',
            rate: 2150,
          },
          {
            id: 'cr-103',
            srNo: '1.03',
            majorCategory: 'A. STRUCTURAL MS STEEL WORK',
            subSection: '1. COLUMNS (SHS 100x100x6mm)',
            itemName: 'Column C3 (SHS 100x100x6mm)',
            specification: 'SHS 100x100x6mm - 1 No. intermediate flight column',
            brand: 'Tata Structura / SAIL (IS 4923)',
            qty: 6.114,
            unit: 'RMT',
            rate: 2150,
          },
          {
            id: 'cr-104',
            srNo: '1.04',
            majorCategory: 'A. STRUCTURAL MS STEEL WORK',
            subSection: '1. COLUMNS (SHS 100x100x6mm)',
            itemName: 'Base Plate BP1 (250x250x16mm)',
            specification: '250x250x16mm MS Base Plate with 4 Nos. M20 Hilti chemical anchor bolts & non-shrink grout',
            brand: 'Jindal / Hilti HAS-U',
            qty: 6,
            unit: 'Nos',
            rate: 1950,
          },
          {
            id: 'cr-201',
            srNo: '2.01',
            majorCategory: 'A. STRUCTURAL MS STEEL WORK',
            subSection: '2. PLINTH / TIE BEAMS',
            itemName: 'Beam PB1.1 (ISMC 150)',
            specification: 'ISMC 150 - 2 Nos. Plinth / Tie Beams',
            brand: 'SAIL / Jindal (IS 2062 E250)',
            qty: 5.8,
            unit: 'RMT',
            rate: 1850,
          },
          {
            id: 'cr-202',
            srNo: '2.02',
            majorCategory: 'A. STRUCTURAL MS STEEL WORK',
            subSection: '2. PLINTH / TIE BEAMS',
            itemName: 'Beam PB1.2 (ISMC 150)',
            specification: 'ISMC 150 - 3 Nos. Landing & Tie Beams (Reduced span at north bay)',
            brand: 'SAIL / Jindal (IS 2062 E250)',
            qty: 7.5,
            unit: 'RMT',
            rate: 1850,
          },
          {
            id: 'cr-301',
            srNo: '3.01',
            majorCategory: 'A. STRUCTURAL MS STEEL WORK',
            subSection: '3. CROSS / RUNG BEAMS',
            itemName: 'Beam CB1.1 (ISMC 100)',
            specification: 'ISMC 100 - 3 Nos. Cross / Rung Beams',
            brand: 'SAIL / Jindal (IS 2062 E250)',
            qty: 8.7,
            unit: 'RMT',
            rate: 1320,
          },
          {
            id: 'cr-501',
            srNo: '5.01',
            majorCategory: 'A. STRUCTURAL MS STEEL WORK',
            subSection: '5. STAIR STRINGER BEAMS',
            itemName: 'Stringer SB1 (ISMC 200)',
            specification: 'ISMC 200 - 1 No. Inclined Stair Stringer Beam (Revised steel rate)',
            brand: 'SAIL / Jindal (IS 2062 E250)',
            qty: 2.199,
            unit: 'RMT',
            rate: 2800,
          },
          {
            id: 'cr-601',
            srNo: '6.01',
            majorCategory: 'A. STRUCTURAL MS STEEL WORK',
            subSection: '6. TREAD SUPPORT CLEATS',
            itemName: 'Tread Cleat M1.1 (ISA 50x50x6mm)',
            specification: 'ISA 50x50x6mm - 10 Nos. Tread Support Cleats',
            brand: 'SAIL / Jindal (IS 2062 E250)',
            qty: 11.0,
            unit: 'RMT',
            rate: 640,
          },
          {
            id: 'cr-602',
            srNo: '6.02',
            majorCategory: 'A. STRUCTURAL MS STEEL WORK',
            subSection: '6. TREAD SUPPORT CLEATS',
            itemName: 'Tread Cleat M1.2 (ISA 50x50x6mm)',
            specification: 'ISA 50x50x6mm - 56 Nos. Main Flight Tread Support Cleats (+4.4 RMT)',
            brand: 'SAIL / Jindal (IS 2062 E250)',
            qty: 66.0,
            unit: 'RMT',
            rate: 640,
          },
          {
            id: 'cr-b101',
            srNo: '1.01',
            majorCategory: 'B. MS CHEQUERED PLATE, HANDRAIL & FINISHES',
            subSection: '1. TREADS, LANDINGS & HANDRAILS',
            itemName: 'Chequered Plate - Treads & Landings (6mm)',
            specification: '6mm thick MS Chequered Plate bent to tread profile & landing deck (+2.5 Sq.m)',
            brand: 'SAIL / JSW Steel (IS 3502)',
            qty: 17.0,
            unit: 'Sq.m',
            rate: 4600,
          },
          {
            id: 'cr-b102',
            srNo: '1.02',
            majorCategory: 'B. MS CHEQUERED PLATE, HANDRAIL & FINISHES',
            subSection: '1. TREADS, LANDINGS & HANDRAILS',
            itemName: 'MS Handrail & Balusters (40mm NB)',
            specification: '40mm NB ERW MS Pipe handrail with 25mm NB vertical balusters (+5 RMT gallery rail)',
            brand: 'Tata Pipes / Jindal (IS 1239)',
            qty: 23.0,
            unit: 'RMT',
            rate: 1480,
          },
          {
            id: 'cr-b201',
            srNo: '2.01',
            majorCategory: 'B. MS CHEQUERED PLATE, HANDRAIL & FINISHES',
            subSection: '2. PROTECTIVE COATING & PAINTING',
            itemName: 'Anti-Corrosive Epoxy Primer & PU Topcoat',
            specification: 'Surface preparation, 2 coats Zinc Phosphate Epoxy Primer + 2 coats PU Industrial Enamel',
            brand: 'Asian Paints / Berger Protective',
            qty: 48.0,
            unit: 'Sq.m',
            rate: 380,
          },
        ],
      },
    ],
  },
  {
    id: 'PRJ-080b',
    code: 'PRJ-080b',
    name: 'PRJ-080b • Abhay Villa Civil & RCC Works',
    client: 'Mr. Abhay Kulkarni',
    location: 'Alibaug, Maharashtra',
    drawingRef: 'Drg No. ARCH-CIV-04',
    revisions: [
      {
        id: 'rev-abhay-main',
        name: 'BOQ Main',
        isMain: true,
        createdAt: '12 Oct 2026',
        preparedBy: 'S. Patil (Civil)',
        notes: 'Initial Civil & Substructure Estimate',
        scopeOfWork:
          'Substructure & RCC superstructure works including OPC 53 Grade Cement, M30 Ready Mix Concrete, and Fe-550D TMT reinforcement steel for Abhay Villa.',
        sectionTitle: 'i. Execution Cost',
        columnHeaders: { ...DEFAULT_COLUMN_HEADERS },
        items: [
          {
            id: 'ab-101',
            srNo: '1.01',
            majorCategory: 'A. CIVIL & RCC STRUCTURAL WORKS',
            subSection: '1. CEMENT, CONCRETE & REINFORCEMENT',
            itemName: 'OPC 53 Grade Cement',
            specification: 'Supply of Ordinary Portland Cement (OPC 53 Grade) in 50kg HDPE bags conforming to IS 12269',
            brand: 'UltraTech Cement',
            qty: 250,
            unit: 'Bags',
            rate: 410,
          },
          {
            id: 'ab-102',
            srNo: '1.02',
            majorCategory: 'A. CIVIL & RCC STRUCTURAL WORKS',
            subSection: '1. CEMENT, CONCRETE & REINFORCEMENT',
            itemName: 'M30 Ready Mix Concrete (RMC)',
            specification: 'M30 Grade Ready Mix Concrete including shuttering and reinforcement placement',
            brand: 'UltraTech Concrete',
            qty: 100,
            unit: 'cum',
            rate: 6500,
          },
          {
            id: 'ab-103',
            srNo: '1.03',
            majorCategory: 'A. CIVIL & RCC STRUCTURAL WORKS',
            subSection: '1. CEMENT, CONCRETE & REINFORCEMENT',
            itemName: 'Fe-550D TMT Steel Reinforcement Bars',
            specification: 'Supply, cutting, bending & binding of Fe-550D thermo-mechanically treated ribbed steel bars',
            brand: 'Tata Tiscon',
            qty: 8500,
            unit: 'kg',
            rate: 74,
          },
        ],
      },
      {
        id: 'rev-abhay-r1',
        name: 'BOQ R1',
        isMain: false,
        createdAt: '24 Oct 2026',
        preparedBy: 'S. Patil (Civil)',
        notes: 'Plinth & Retaining Wall Addition (+50 bags cement, +18 cum M30 RMC)',
        scopeOfWork:
          'Revised Civil & RCC BOQ R1 with additional retaining wall concrete (+18 cum M30 RMC) and +50 bags OPC 53 Grade Cement.',
        sectionTitle: 'i. Execution Cost',
        columnHeaders: { ...DEFAULT_COLUMN_HEADERS },
        items: [
          {
            id: 'ab-101',
            srNo: '1.01',
            majorCategory: 'A. CIVIL & RCC STRUCTURAL WORKS',
            subSection: '1. CEMENT, CONCRETE & REINFORCEMENT',
            itemName: 'OPC 53 Grade Cement',
            specification: 'Supply of Ordinary Portland Cement (OPC 53 Grade) in 50kg HDPE bags conforming to IS 12269',
            brand: 'UltraTech Cement',
            qty: 300,
            unit: 'Bags',
            rate: 410,
          },
          {
            id: 'ab-102',
            srNo: '1.02',
            majorCategory: 'A. CIVIL & RCC STRUCTURAL WORKS',
            subSection: '1. CEMENT, CONCRETE & REINFORCEMENT',
            itemName: 'M30 Ready Mix Concrete (RMC)',
            specification: 'M30 Grade Ready Mix Concrete including shuttering and reinforcement placement',
            brand: 'UltraTech Concrete',
            qty: 118,
            unit: 'cum',
            rate: 6500,
          },
          {
            id: 'ab-103',
            srNo: '1.03',
            majorCategory: 'A. CIVIL & RCC STRUCTURAL WORKS',
            subSection: '1. CEMENT, CONCRETE & REINFORCEMENT',
            itemName: 'Fe-550D TMT Steel Reinforcement Bars',
            specification: 'Supply, cutting, bending & binding of Fe-550D thermo-mechanically treated ribbed steel bars',
            brand: 'Tata Tiscon',
            qty: 8500,
            unit: 'kg',
            rate: 76,
          },
        ],
      },
    ],
  },
  {
    id: 'PRJ-092',
    code: 'PRJ-092',
    name: 'PRJ-092 • Archemist Studio Interior Fit-Out',
    client: 'Archemist Design Studio',
    location: 'Vashi, Navi Mumbai',
    drawingRef: 'Drg No. INT-ID-09',
    revisions: [
      {
        id: 'rev-arch-main',
        name: 'BOQ Main',
        isMain: true,
        createdAt: '02 Nov 2026',
        preparedBy: 'N. Joshi (Interiors)',
        notes: 'Baseline Studio Interior Fit-Out BOQ',
        scopeOfWork:
          'Turnkey interior fit-out works including Saint-Gobain Gyproc false ceiling, 12mm toughened glass partitions, and Kajaria double-charge vitrified flooring.',
        sectionTitle: 'i. Execution Cost',
        columnHeaders: { ...DEFAULT_COLUMN_HEADERS },
        items: [
          {
            id: 'ar-101',
            srNo: '1.01',
            majorCategory: 'A. INTERIOR PARTITIONS & CEILINGS',
            subSection: '1. FALSE CEILING & ACOUSTICS',
            itemName: 'Gypsum False Ceiling (12.5mm)',
            specification: '12.5mm tapered-edge gypsum plasterboard fixed to GI perimeter & intermediate channel framework',
            brand: 'Saint-Gobain Gyproc',
            qty: 145,
            unit: 'Sq.m',
            rate: 920,
          },
          {
            id: 'ar-102',
            srNo: '1.02',
            majorCategory: 'A. INTERIOR PARTITIONS & CEILINGS',
            subSection: '2. GLAZING & DOORS',
            itemName: '12mm Toughened Glass Partition',
            specification: '12mm clear toughened float glass partition fixed in slim anodized aluminum U-channels',
            brand: 'Saint-Gobain / Dorma',
            qty: 42,
            unit: 'Sq.m',
            rate: 3250,
          },
          {
            id: 'ar-201',
            srNo: '2.01',
            majorCategory: 'C. FLOORING & FINISHING',
            subSection: '1. TILING & WALL CLADDING',
            itemName: 'Double Charge Vitrified Tiles (600x600mm)',
            specification: 'Full-body double charge vitrified floor tiles laid over 20mm CM bed with polymer adhesive',
            brand: 'Kajaria Eternity',
            qty: 160,
            unit: 'Sq.m',
            rate: 1350,
          },
        ],
      },
    ],
  },
];

// ============================================================================
// 3. HELPER UTILITIES
// ============================================================================
const formatINR = (num: number | string) => {
  const val = Number(num) || 0;
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(val);
};

const formatQty = (num: number | string) => {
  const val = Number(num) || 0;
  return Number.isInteger(val) ? val.toString() : val.toFixed(3).replace(/\.?0+$/, '');
};

const formatTodayShort = () =>
  new Date().toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

const calcRevisionTotal = (rev?: BoqRevision | null) => {
  if (!rev || !rev.items) return 0;
  return rev.items.reduce(
    (sum, item) => sum + (Number(item.qty) || 0) * (Number(item.rate) || 0),
    0
  );
};

const groupItemsHierarchically = (items: BoqLineItem[]) => {
  const majorMap = new Map<
    string,
    {
      majorId: string;
      majorTitle: string;
      subMap: Map<string, { subId: string; subTitle: string; items: (BoqLineItem & { _flatIndex: number })[] }>;
    }
  >();

  items.forEach((item, idx) => {
    const majId = item.majorId || `maj-${item.majorCategory || 'default'}`;
    const majTitle = item.majorCategory !== undefined ? item.majorCategory : 'A. GENERAL WORKS';
    const subId = item.subId || `sub-${majId}-${item.subSection || 'default'}`;
    const subTitle = item.subSection !== undefined ? item.subSection : '1. GENERAL ITEMS';

    if (!majorMap.has(majId)) {
      majorMap.set(majId, {
        majorId: majId,
        majorTitle: majTitle,
        subMap: new Map(),
      });
    }
    const majorEntry = majorMap.get(majId)!;
    if (!majorEntry.subMap.has(subId)) {
      majorEntry.subMap.set(subId, {
        subId,
        subTitle,
        items: [],
      });
    }
    majorEntry.subMap.get(subId)!.items.push({ ...item, _flatIndex: idx });
  });

  const result: Array<{
    majorId: string;
    majorTitle: string;
    subSections: Array<{
      subId: string;
      subTitle: string;
      items: (BoqLineItem & { _flatIndex: number })[];
      subTotal: number;
    }>;
    majorTotal: number;
  }> = [];

  majorMap.forEach((majorEntry) => {
    const subSections: Array<{
      subId: string;
      subTitle: string;
      items: (BoqLineItem & { _flatIndex: number })[];
      subTotal: number;
    }> = [];
    let majorTotal = 0;

    majorEntry.subMap.forEach((subEntry) => {
      const subTotal = subEntry.items.reduce(
        (acc, it) => acc + (Number(it.qty) || 0) * (Number(it.rate) || 0),
        0
      );
      majorTotal += subTotal;
      subSections.push({
        subId: subEntry.subId,
        subTitle: subEntry.subTitle,
        items: subEntry.items,
        subTotal,
      });
    });

    result.push({
      majorId: majorEntry.majorId,
      majorTitle: majorEntry.majorTitle,
      subSections,
      majorTotal,
    });
  });

  return result;
};

const computeBoqComparison = (
  mainRev?: BoqRevision | null,
  targetRev?: BoqRevision | null
): BoqComparisonRow[] => {
  const mainMap = new Map<string, BoqLineItem>();
  (mainRev?.items || []).forEach((item) => {
    const key = (item.itemName || '').trim().toLowerCase();
    if (key) mainMap.set(key, item);
  });

  const rows: BoqComparisonRow[] = [];
  const processedKeys = new Set<string>();

  (targetRev?.items || []).forEach((tItem) => {
    const key = (tItem.itemName || '').trim().toLowerCase();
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

      let status: BoqComparisonRow['status'] = 'UNCHANGED';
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

  (mainRev?.items || []).forEach((mItem) => {
    const key = (mItem.itemName || '').trim().toLowerCase();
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
};

// ============================================================================
// 3B. INLINE CELL SEARCHABLE CATALOG INPUT (Memoized for Smooth Row Typing)
// ============================================================================
const InlineCatalogCellInput = memo(function InlineCatalogCellInput({
  value,
  catalog,
  onChange,
  onSelectCatalog,
}: {
  value: string;
  catalog: BoqCatalogItem[];
  onChange: (val: string) => void;
  onSelectCatalog: (item: BoqCatalogItem) => void;
}) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const matches = useMemo(() => {
    if (!open) return [];
    const q = (value || '').trim().toLowerCase();
    if (!q) return catalog.slice(0, 35);
    return catalog
      .filter(
        (it) =>
          it.itemName.toLowerCase().includes(q) ||
          it.brand.toLowerCase().includes(q) ||
          it.specification.toLowerCase().includes(q)
      )
      .slice(0, 35);
  }, [catalog, open, value]);

  return (
    <div ref={wrapperRef} className="relative w-full">
      <input
        type="text"
        value={value}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        placeholder="Enter work item description..."
        className="w-full h-8 px-2 text-xs font-medium text-slate-900 placeholder:text-slate-400 bg-transparent hover:bg-amber-50/40 focus:bg-white border border-transparent focus:border-[#E59A00] rounded outline-none transition-colors"
      />
      {open && matches.length > 0 && (
        <div className="absolute z-40 left-0 mt-1 w-80 sm:w-96 bg-white border border-slate-200 rounded-xl shadow-2xl max-h-56 overflow-y-auto divide-y divide-slate-100">
          <div className="px-3 py-1.5 bg-[#FFF8E7] text-[10px] font-bold uppercase tracking-wider text-[#9A6700] flex items-center justify-between sticky top-0">
            <span className="flex items-center gap-1">
              <Sparkles className="w-3 h-3" /> Catalog Autofill ({matches.length})
            </span>
            <span>Fills Spec, Brand &amp; Unit</span>
          </div>
          {matches.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                onSelectCatalog(cat);
                setOpen(false);
              }}
              className="w-full text-left px-3 py-2 hover:bg-amber-50/70 transition-colors cursor-pointer block"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900">{cat.itemName}</span>
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 shrink-0">
                  {cat.unit}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">{cat.specification}</p>
              <p className="text-[10px] text-slate-400">Make: {cat.brand}</p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
});

const BoqLineItemRow = memo(function BoqLineItemRow({
  item,
  rowIndex,
  catalog,
  onUpdateItem,
  onDeleteItem,
}: {
  item: BoqLineItem;
  rowIndex: number;
  catalog: BoqCatalogItem[];
  onUpdateItem: (itemId: string, patch: Partial<BoqLineItem>) => void;
  onDeleteItem: (itemId: string) => void;
}) {
  const rowTotal = (Number(item.qty) || 0) * (Number(item.rate) || 0);

  return (
    <tr className="bg-white hover:bg-slate-50/70 transition-colors">
      <td className="py-2 px-2.5 border-r border-slate-200 text-center font-semibold text-slate-700 tabular-nums">
        {rowIndex + 1}
      </td>
      <td className="py-1.5 px-2 border-r border-slate-200">
        <InlineCatalogCellInput
          value={item.itemName}
          catalog={catalog}
          onChange={(val) => onUpdateItem(item.id, { itemName: val })}
          onSelectCatalog={(cat) =>
            onUpdateItem(item.id, {
              itemName: cat.itemName,
              specification: cat.specification,
              brand: cat.brand,
              unit: cat.unit,
              rate: item.rate === '' && cat.suggestedRate ? cat.suggestedRate : item.rate,
            })
          }
        />
      </td>
      <td className="py-1.5 px-2 border-r border-slate-200">
        <input
          type="text"
          value={item.specification}
          onChange={(e) => onUpdateItem(item.id, { specification: e.target.value })}
          placeholder="Technical specs, dimensions, make, standards..."
          className="w-full h-8 px-2 text-xs text-slate-700 placeholder:text-slate-400 bg-transparent hover:bg-slate-50 focus:bg-white border border-transparent focus:border-[#3D428B] rounded outline-none"
        />
      </td>
      <td className="py-1.5 px-2 border-r border-slate-200">
        <input
          type="text"
          value={item.brand}
          onChange={(e) => onUpdateItem(item.id, { brand: e.target.value })}
          placeholder="Approved make"
          className="w-full h-8 px-2 text-xs text-slate-700 placeholder:text-slate-400 bg-transparent hover:bg-slate-50 focus:bg-white border border-transparent focus:border-[#3D428B] rounded outline-none"
        />
      </td>
      <td className="py-1.5 px-2 border-r border-slate-200">
        <input
          type="number"
          step="any"
          value={item.qty}
          onChange={(e) =>
            onUpdateItem(item.id, {
              qty: e.target.value === '' ? '' : parseFloat(e.target.value),
            })
          }
          placeholder="0"
          className="w-full h-8 px-2 text-right font-mono text-xs font-semibold text-slate-900 placeholder:text-slate-300 bg-transparent hover:bg-slate-50 focus:bg-white border border-transparent focus:border-[#3D428B] rounded tabular-nums outline-none"
        />
      </td>
      <td className="py-1.5 px-2 border-r border-slate-200">
        <input
          type="text"
          value={item.unit}
          onChange={(e) => onUpdateItem(item.id, { unit: e.target.value })}
          placeholder="Unit"
          className="w-full h-8 px-1.5 text-center text-xs font-semibold text-slate-700 placeholder:text-slate-300 bg-transparent hover:bg-slate-50 focus:bg-white border border-transparent focus:border-[#3D428B] rounded outline-none"
        />
      </td>
      <td className="py-1.5 px-2 border-r border-slate-200">
        <input
          type="number"
          step="any"
          value={item.rate}
          onChange={(e) =>
            onUpdateItem(item.id, {
              rate: e.target.value === '' ? '' : parseFloat(e.target.value),
            })
          }
          placeholder="0"
          className="w-full h-8 px-2 text-right font-mono text-xs font-semibold text-slate-900 placeholder:text-slate-300 bg-transparent hover:bg-slate-50 focus:bg-white border border-transparent focus:border-[#3D428B] rounded tabular-nums outline-none"
        />
      </td>
      <td className="py-2 px-3 text-right">
        <div className="inline-flex items-center justify-end gap-2 w-full">
          <span className="font-mono font-bold text-xs text-slate-900 tabular-nums">
            {formatINR(rowTotal)}
          </span>
          <button
            type="button"
            onClick={() => onDeleteItem(item.id)}
            title="Delete Row"
            className="p-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-600 transition-colors cursor-pointer shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </td>
    </tr>
  );
});

// ============================================================================
// 4. FINANCE-STYLE SEARCHABLE ITEM AUTOFILL COMBOBOX (For Modal)
// ============================================================================
function FinanceItemCombobox({
  value,
  catalog,
  onChange,
  onSelectCatalogItem,
}: {
  value: string;
  catalog: BoqCatalogItem[];
  onChange: (val: string) => void;
  onSelectCatalogItem: (item: BoqCatalogItem) => void;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const matches = useMemo(() => {
    const q = (value || '').trim().toLowerCase();
    if (!q) return catalog;
    return catalog.filter(
      (it) =>
        it.itemName.toLowerCase().includes(q) ||
        it.brand.toLowerCase().includes(q) ||
        it.specification.toLowerCase().includes(q) ||
        it.subSection.toLowerCase().includes(q)
    );
  }, [catalog, value]);

  return (
    <div ref={containerRef} className="relative">
      <div className="relative flex items-center">
        <input
          type="text"
          value={value}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          placeholder="Search item (e.g. Cement, Column C1, Handrail)..."
          className="w-full h-11 bg-white border border-slate-200 hover:border-slate-300 focus:border-[#3D428B] focus:ring-2 focus:ring-[#3D428B]/15 rounded-xl px-3.5 pr-9 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-all"
        />
        <ChevronDown
          onClick={() => setOpen((p) => !p)}
          className="w-4 h-4 text-slate-400 absolute right-3 cursor-pointer"
        />
      </div>
      {open && (
        <div className="absolute z-50 left-0 right-0 sm:w-[460px] mt-1.5 bg-white border border-slate-200 rounded-xl shadow-2xl max-h-64 overflow-y-auto divide-y divide-slate-100">
          <div className="px-3.5 py-2 bg-[#F8F9FA] flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500 sticky top-0">
            <span className="flex items-center gap-1.5">
              <Search className="w-3 h-3 text-[#3D428B]" />
              Finance &amp; BOQ Master Catalog ({matches.length})
            </span>
            <span className="text-[#D07A1E]">Auto-fills Spec, Brand &amp; Unit</span>
          </div>
          {matches.length === 0 ? (
            <div className="px-4 py-3 text-xs text-slate-500">
              No catalog match. Custom item <strong className="text-slate-800">&ldquo;{value}&rdquo;</strong> will be created.
            </div>
          ) : (
            matches.map((item) => (
              <button
                key={item.id}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  onSelectCatalogItem(item);
                  setOpen(false);
                }}
                className="w-full text-left px-3.5 py-2.5 hover:bg-[#3D428B]/5 transition-colors flex flex-col gap-0.5 group cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 group-hover:text-[#3D428B]">
                    {item.itemName}
                  </span>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700 shrink-0">
                    {item.unit}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 line-clamp-1">{item.specification}</p>
                <div className="text-[10px] text-slate-400 flex items-center justify-between">
                  <span>
                    Brand/Std: <strong className="text-slate-600">{item.brand}</strong>
                  </span>
                  <span className="text-slate-400">{item.subSection}</span>
                </div>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 5. CREATE BOQ WORK PACKAGE ITEM MODAL
// ============================================================================
function AddBoqItemModal({
  isOpen,
  onClose,
  projects,
  catalog,
  defaultProjectId,
  defaultRevisionId,
  onSaveItem,
}: {
  isOpen: boolean;
  onClose: () => void;
  projects: BoqProject[];
  catalog: BoqCatalogItem[];
  defaultProjectId: string;
  defaultRevisionId: string | null;
  onSaveItem: (payload: {
    projectId: string;
    revisionId: string;
    item: Omit<BoqLineItem, 'id' | 'srNo'>;
  }) => void;
}) {
  const [selectedProjId, setSelectedProjId] = useState(defaultProjectId || projects[0]?.id || '');
  const currentProject = useMemo(
    () => projects.find((p) => p.id === selectedProjId) || projects[0],
    [projects, selectedProjId]
  );
  const [selectedRevId, setSelectedRevId] = useState(
    defaultRevisionId || currentProject?.revisions[currentProject.revisions.length - 1]?.id || ''
  );

  const [itemName, setItemName] = useState('');
  const [majorCategory, setMajorCategory] = useState('A. STRUCTURAL MS STEEL WORK');
  const [subSection, setSubSection] = useState('1. COLUMNS (SHS 100x100x6mm)');
  const [specification, setSpecification] = useState('');
  const [brand, setBrand] = useState('');
  const [unit, setUnit] = useState('RMT');
  const [quantity, setQuantity] = useState('');
  const [rate, setRate] = useState('');

  if (!isOpen) return null;

  const handleSelectCatalog = (cat: BoqCatalogItem) => {
    setItemName(cat.itemName);
    setMajorCategory(cat.majorCategory);
    setSubSection(cat.subSection);
    setSpecification(cat.specification);
    setBrand(cat.brand);
    setUnit(cat.unit);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemName.trim() || !selectedProjId || !selectedRevId) return;
    onSaveItem({
      projectId: selectedProjId,
      revisionId: selectedRevId,
      item: {
        itemName: itemName.trim(),
        majorCategory: majorCategory.trim() || 'A. STRUCTURAL MS STEEL WORK',
        subSection: subSection.trim() || '1. GENERAL ITEMS',
        specification: specification.trim() || itemName.trim(),
        brand: brand.trim() || 'Standard Approved Make',
        unit,
        qty: parseFloat(quantity) || 0,
        rate: parseFloat(rate) || 0,
      },
    });
    setItemName('');
    setSpecification('');
    setBrand('');
    setQuantity('');
    setRate('');
    onClose();
  };

  const previewTotal = (parseFloat(quantity) || 0) * (parseFloat(rate) || 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[2px] p-4 overflow-y-auto">
      <div className="bg-white w-full max-w-[560px] rounded-2xl shadow-2xl border border-slate-200/80 p-6 sm:p-7 my-auto">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="text-lg font-bold text-slate-900 tracking-tight">
              Create BOQ Work Package Item
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Select an item to auto-fill technical spec, manufacturer/standard &amp; unit
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                PROJECT NAME
              </label>
              <div className="relative">
                <select
                  value={selectedProjId}
                  onChange={(e) => {
                    const nextProjId = e.target.value;
                    setSelectedProjId(nextProjId);
                    const nextProj = projects.find((p) => p.id === nextProjId);
                    setSelectedRevId(
                      nextProj?.revisions[nextProj.revisions.length - 1]?.id || ''
                    );
                  }}
                  className="w-full h-11 appearance-none bg-white border border-slate-200 hover:border-slate-300 focus:border-[#3D428B] focus:ring-2 focus:ring-[#3D428B]/15 rounded-xl px-3.5 pr-9 text-sm font-medium text-slate-800 outline-none"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-slate-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                BOQ REVISION
              </label>
              <div className="relative">
                <select
                  value={selectedRevId}
                  onChange={(e) => setSelectedRevId(e.target.value)}
                  className="w-full h-11 appearance-none bg-[#F8F9FA] border border-slate-200 hover:border-slate-300 focus:border-[#3D428B] focus:ring-2 focus:ring-[#3D428B]/15 rounded-xl px-3.5 pr-8 text-sm font-bold text-[#3D428B] outline-none"
                >
                  {(currentProject?.revisions || []).map((rev) => (
                    <option key={rev.id} value={rev.id}>
                      {rev.name}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-slate-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                <span>ITEM NAME</span>
                <span className="text-[9px] font-semibold normal-case text-[#D07A1E] flex items-center gap-0.5">
                  <Sparkles className="w-2.5 h-2.5" /> Finance Autofill
                </span>
              </label>
              <FinanceItemCombobox
                value={itemName}
                catalog={catalog}
                onChange={setItemName}
                onSelectCatalogItem={handleSelectCatalog}
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                WORK SECTION
              </label>
              <input
                type="text"
                value={subSection}
                onChange={(e) => setSubSection(e.target.value)}
                placeholder="e.g. 1. COLUMNS (SHS 100x100x6mm)"
                className="w-full h-11 bg-white border border-slate-200 hover:border-slate-300 focus:border-[#3D428B] focus:ring-2 focus:ring-[#3D428B]/15 rounded-xl px-3.5 text-sm font-medium text-slate-800 outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
              TECHNICAL DESCRIPTION / SPECIFICATION
            </label>
            <textarea
              rows={2}
              value={specification}
              onChange={(e) => setSpecification(e.target.value)}
              placeholder="SHS 100x100x6mm - 1 No. (As per Drg No. MS STR-01 to 07)..."
              className="w-full bg-white border border-slate-200 hover:border-slate-300 focus:border-[#3D428B] focus:ring-2 focus:ring-[#3D428B]/15 rounded-xl px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 outline-none resize-y leading-snug"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                BRAND / MANUFACTURER / STANDARD
              </label>
              <input
                type="text"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="e.g. Tata Structura / SAIL (IS 4923)"
                className="w-full h-11 bg-white border border-slate-200 hover:border-slate-300 focus:border-[#3D428B] focus:ring-2 focus:ring-[#3D428B]/15 rounded-xl px-3.5 text-sm text-slate-800 placeholder:text-slate-400 outline-none"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                UNIT
              </label>
              <div className="relative">
                <select
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  className="w-full h-11 appearance-none bg-white border border-slate-200 hover:border-slate-300 focus:border-[#3D428B] focus:ring-2 focus:ring-[#3D428B]/15 rounded-xl px-3.5 pr-8 text-sm font-semibold text-slate-800 outline-none"
                >
                  {UNITS_LIST.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-slate-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                QUANTITY (MANUAL)
              </label>
              <input
                type="number"
                step="any"
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                placeholder="e.g. 10"
                className="w-full h-11 bg-white border border-slate-200 hover:border-slate-300 focus:border-[#3D428B] focus:ring-2 focus:ring-[#3D428B]/15 rounded-xl px-3.5 text-sm font-semibold text-slate-900 placeholder:text-slate-400 tabular-nums outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                RATE (₹) (MANUAL)
              </label>
              <input
                type="number"
                step="any"
                min="0"
                required
                value={rate}
                onChange={(e) => setRate(e.target.value)}
                placeholder="e.g. 2150"
                className="w-full h-11 bg-white border border-slate-200 hover:border-slate-300 focus:border-[#3D428B] focus:ring-2 focus:ring-[#3D428B]/15 rounded-xl px-3.5 text-sm font-semibold text-slate-900 placeholder:text-slate-400 tabular-nums outline-none"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
            <div className="text-xs text-slate-500">
              {previewTotal > 0 ? (
                <span>
                  Calculated Amount:{' '}
                  <strong className="text-[#3D428B] font-bold tabular-nums">
                    ₹ {formatINR(previewTotal)}
                  </strong>
                </span>
              ) : (
                <span>Enter Qty &amp; Rate to compute line amount</span>
              )}
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl text-xs font-semibold text-white bg-[#3D428B] hover:bg-[#313573] shadow-sm transition-colors cursor-pointer"
              >
                Save Item
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

// ============================================================================
// 6. MAIN 4-LAYER BOQ REVISION CONTROL WORKSPACE
// ============================================================================
function buildStarterBoqForStudioProject(
  sp: StudioProjectRef,
  authorName?: string
): BoqProject {
  const code = (sp.project_code || '').trim() || sp.id.slice(0, 8).toUpperCase();
  const rawName = (sp.project_name || sp.name || code || 'Untitled Commission').trim();
  const displayName = rawName.toLowerCase().includes(code.toLowerCase())
    ? rawName
    : `${code} • ${rawName}`;
  const client = (sp.company_name || sp.client_name || 'Studio Client').trim();

  return {
    id: sp.id,
    linkedProjectId: sp.id,
    code,
    name: displayName,
    client,
    location: 'Active Site Commission',
    drawingRef: 'Drg No. BOQ-01',
    revisions: [
      {
        id: `rev-main-${sp.id}`,
        name: 'BOQ Main',
        isMain: true,
        createdAt: formatTodayShort(),
        preparedBy: authorName || 'Site Engineer',
        notes: `Linked baseline BOQ for ${displayName}`,
        scopeOfWork: '',
        sectionTitle: 'i. Execution Cost',
        columnHeaders: { ...DEFAULT_COLUMN_HEADERS },
        items: [
          {
            id: `itm-init-${sp.id}`,
            srNo: '1',
            majorId: `maj-init-${sp.id}`,
            majorCategory: 'A. CIVIL & SITE EXECUTION WORKS',
            subId: `sub-init-${sp.id}`,
            subSection: '1. GENERAL SCHEDULE OF QUANTITIES',
            itemName: '',
            specification: '',
            brand: '',
            qty: '',
            unit: '',
            rate: '',
          },
        ],
      },
    ],
  };
}

function mergeStudioProjectsIntoBoqs(
  existing: BoqProject[],
  studioProjects: StudioProjectRef[],
  authorName?: string
): BoqProject[] {
  if (!Array.isArray(studioProjects) || studioProjects.length === 0) {
    return existing;
  }

  const next = existing.map((p) => ({ ...p }));

  studioProjects.forEach((sp) => {
    if (!sp?.id) return;
    const spCode = (sp.project_code || '').trim().toLowerCase();
    const spName = (sp.project_name || sp.name || '').trim().toLowerCase();

    const matchIdx = next.findIndex(
      (p) =>
        p.linkedProjectId === sp.id ||
        p.id === sp.id ||
        (spCode !== '' && p.code.trim().toLowerCase() === spCode) ||
        (spName !== '' && p.name.trim().toLowerCase().includes(spName))
    );

    if (matchIdx > -1) {
      const current = next[matchIdx];
      next[matchIdx] = {
        ...current,
        linkedProjectId: sp.id,
        client:
          current.client && current.client !== 'Private Client'
            ? current.client
            : (sp.company_name || sp.client_name || current.client).trim(),
      };
    } else {
      next.unshift(buildStarterBoqForStudioProject(sp, authorName));
    }
  });

  return next;
}

export default function BoqRevisionWorkspace({
  studioProjects = [],
  activeStudioProjectId,
  preparedByName,
}: {
  studioProjects?: StudioProjectRef[];
  activeStudioProjectId?: string;
  preparedByName?: string;
} = {}) {
  const [projects, setProjects] = useState<BoqProject[]>(() => {
    if (typeof window === 'undefined') return INITIAL_PROJECTS;
    try {
      const raw = localStorage.getItem(BOQ_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // Fallback cleanly to initial BOQ revisions
    }
    return INITIAL_PROJECTS;
  });

  const displayProjects = useMemo(
    () => mergeStudioProjectsIntoBoqs(projects, studioProjects, preparedByName),
    [projects, studioProjects, preparedByName]
  );

  const [catalogItems, setCatalogItems] = useState<BoqCatalogItem[]>(CATALOG_ITEMS_DB);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeLayer, setActiveLayer] = useState<
    'PROJECTS' | 'BOQ_LIST' | 'BOQ_SHEET' | 'SEGREGATE' | 'CONSOLIDATE'
  >('PROJECTS');
  const [userSelectedProjectId, setUserSelectedProjectId] = useState<string | null>(null);
  const selectedProjectId =
    userSelectedProjectId || activeStudioProjectId || displayProjects[0]?.id || '';
  const setSelectedProjectId = (id: string) => setUserSelectedProjectId(id);
  const [selectedRevisionId, setSelectedRevisionId] = useState<string>('rev-croda-r2');

  const [segregateFilter, setSegregateFilter] = useState<
    'ALL' | 'INCREASED' | 'DECREASED' | 'NEW' | 'RATE_CHANGED'
  >('ALL');
  const [showUnchangedInSegregate, setShowUnchangedInSegregate] = useState(false);
  const [isExcelView, setIsExcelView] = useState(false);

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [modalDefaultRevId, setModalDefaultRevId] = useState<string | null>(null);
  const [isNewProjModalOpen, setIsNewProjModalOpen] = useState(false);
  const [newProjStudioId, setNewProjStudioId] = useState('');
  const [newProjName, setNewProjName] = useState('');
  const [newProjClient, setNewProjClient] = useState('');
  const [newProjLocation, setNewProjLocation] = useState('');

  const [editingProject, setEditingProject] = useState<{
    id: string;
    name: string;
    client: string;
    location: string;
    drawingRef: string;
  } | null>(null);
  const [editingRevision, setEditingRevision] = useState<{
    id: string;
    name: string;
    notes: string;
  } | null>(null);

  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importTargetRevId, setImportTargetRevId] = useState<string>('NEW_REV');
  const [importFileName, setImportFileName] = useState('');
  const [importParsedItems, setImportParsedItems] = useState<BoqLineItem[]>([]);

  const [deletedRevisionsStack, setDeletedRevisionsStack] = useState<
    Array<{ projectId: string; revision: BoqRevision; index: number }>
  >([]);

  const [toast, setToast] = useState<string | null>(null);
  const [cloudSyncState, setCloudSyncState] = useState<'idle' | 'saving' | 'synced'>('idle');
  const [cloudSyncTick, setCloudSyncTick] = useState(0);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const persistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cloudSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasLoadedCatalogRef = useRef(false);
  const hasLoadedCloudBoqRef = useRef(false);
  const hasLocalEditsRef = useRef(false);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3200);
  }, []);

  const updateBoqProjects = useCallback(
    (updater: (prev: BoqProject[]) => BoqProject[]) => {
      setProjects((prev) =>
        updater(mergeStudioProjectsIntoBoqs(prev, studioProjects, preparedByName))
      );
      setCloudSyncTick((n) => n + 1);
    },
    [studioProjects, preparedByName]
  );

  useEffect(() => {
    if (cloudSyncTick > 0) {
      hasLocalEditsRef.current = true;
    }
  }, [cloudSyncTick]);

  // Load cloud-synced BOQ projects once on mount
  useEffect(() => {
    if (hasLoadedCloudBoqRef.current) return;
    hasLoadedCloudBoqRef.current = true;
    let mounted = true;
    (async () => {
      try {
        const res = await fetch('/api/site/boq', { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (!mounted || hasLocalEditsRef.current) return;
        if (Array.isArray(data?.projects) && data.projects.length > 0) {
          setProjects(data.projects);
        }
      } catch {
        // Offline / localStorage fallback
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Debounced localStorage persistence outside keystroke state updaters (prevents UI freeze)
  useEffect(() => {
    if (persistTimerRef.current) clearTimeout(persistTimerRef.current);
    persistTimerRef.current = setTimeout(() => {
      try {
        localStorage.setItem(BOQ_STORAGE_KEY, JSON.stringify(projects));
      } catch (err) {
        console.warn('Could not persist BOQ workspace to localStorage:', err);
      }
    }, 400);
  }, [projects]);

  // Debounced cloud persistence after user edits (never runs on initial load or keystrokes)
  useEffect(() => {
    if (cloudSyncTick === 0 || !hasLocalEditsRef.current) return;
    if (cloudSaveTimerRef.current) clearTimeout(cloudSaveTimerRef.current);
    cloudSaveTimerRef.current = setTimeout(async () => {
      setCloudSyncState('saving');
      try {
        const res = await fetch('/api/site/boq', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ projects }),
        });
        setCloudSyncState(res.ok ? 'synced' : 'idle');
      } catch {
        setCloudSyncState('idle');
      }
    }, 1200);
    return () => {
      if (cloudSaveTimerRef.current) clearTimeout(cloudSaveTimerRef.current);
    };
  }, [cloudSyncTick, projects]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (persistTimerRef.current) clearTimeout(persistTimerRef.current);
      if (cloudSaveTimerRef.current) clearTimeout(cloudSaveTimerRef.current);
    };
  }, []);

  // Merge Supabase `public."Items"` into catalog once without blocking UI
  useEffect(() => {
    if (hasLoadedCatalogRef.current) return;
    hasLoadedCatalogRef.current = true;
    let mounted = true;
    (async () => {
      try {
        const dbItems = await fetchCatalogItems('');
        if (!mounted || !Array.isArray(dbItems) || dbItems.length === 0) return;
        setCatalogItems((prev) => {
          const seen = new Set(prev.map((it) => it.itemName.trim().toLowerCase()));
          const merged = [...prev];
          dbItems.forEach((dbIt: {
            key?: string;
            item_description?: string;
            specifications?: string;
            manufacturer_brand?: string;
            unit?: string;
          }, idx: number) => {
            const name = (dbIt.item_description || '').trim();
            if (!name || seen.has(name.toLowerCase())) return;
            seen.add(name.toLowerCase());
            merged.push({
              id: `db-${dbIt.key || idx}`,
              itemName: name,
              majorCategory: 'A. CIVIL & INTERIOR WORKS',
              subSection: '1. STUDIO MASTER CATALOG',
              specification: dbIt.specifications || name,
              brand: dbIt.manufacturer_brand || 'Standard Approved Make',
              unit: dbIt.unit || 'Nos',
            });
          });
          return merged;
        });
      } catch {
        // Silent fallback to built-in structural + civil catalog
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const activeProject = useMemo(
    () => displayProjects.find((p) => p.id === selectedProjectId) || displayProjects[0] || null,
    [displayProjects, selectedProjectId]
  );

  const mainRevision = useMemo(
    () => activeProject?.revisions.find((r) => r.isMain) || activeProject?.revisions[0] || null,
    [activeProject]
  );

  const activeRevision = useMemo(
    () =>
      activeProject?.revisions.find((r) => r.id === selectedRevisionId) ||
      activeProject?.revisions[activeProject.revisions.length - 1] ||
      null,
    [activeProject, selectedRevisionId]
  );

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return displayProjects;
    return displayProjects.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.client.toLowerCase().includes(q) ||
        p.location.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q)
    );
  }, [displayProjects, searchQuery]);

  const comparisonRows = useMemo(
    () => computeBoqComparison(mainRevision, activeRevision),
    [mainRevision, activeRevision]
  );

  const filteredSegregateRows = useMemo(() => {
    return comparisonRows.filter((row) => {
      if (!showUnchangedInSegregate && row.status === 'UNCHANGED') return false;
      if (segregateFilter === 'ALL') return true;
      return row.status === segregateFilter;
    });
  }, [comparisonRows, segregateFilter, showUnchangedInSegregate]);

  const hierarchy = useMemo(
    () => (activeRevision ? groupItemsHierarchically(activeRevision.items) : []),
    [activeRevision]
  );

  const grandTotal = useMemo(() => calcRevisionTotal(activeRevision), [activeRevision]);

  const activeProjectId = activeProject?.id || '';
  const activeRevisionId = activeRevision?.id || '';

  // ==========================================================================
  // HANDLERS
  // ==========================================================================
  const openProjectBoqList = (project: BoqProject) => {
    setSelectedProjectId(project.id);
    const latestRev = project.revisions[project.revisions.length - 1];
    if (latestRev) setSelectedRevisionId(latestRev.id);
    setActiveLayer('BOQ_LIST');
  };

  const openBoqSheet = (revId: string) => {
    setSelectedRevisionId(revId);
    setIsExcelView(false);
    setActiveLayer('BOQ_SHEET');
  };

  const handleDeleteProject = (e: React.MouseEvent, projectId: string, projectName: string) => {
    e.stopPropagation();
    const target = displayProjects.find((p) => p.id === projectId);
    if (target?.linkedProjectId) {
      notify('Studio-linked project BOQs stay synced with Commissions.');
      return;
    }
    const remaining = displayProjects.filter((p) => p.id !== projectId);
    updateBoqProjects((prev) => prev.filter((p) => p.id !== projectId));
    if (selectedProjectId === projectId) {
      setSelectedProjectId(remaining[0]?.id || '');
      setActiveLayer('PROJECTS');
    }
    notify(`Deleted project "${projectName}"`);
  };

  const handleDeleteRevision = (e: React.MouseEvent, revId: string, revName: string) => {
    e.stopPropagation();
    if (!activeProject) return;
    if (activeProject.revisions.length <= 1) {
      notify('Cannot delete the only remaining BOQ in this project');
      return;
    }
    const deletedIndex = activeProject.revisions.findIndex((r) => r.id === revId);
    const deletedRev = activeProject.revisions[deletedIndex];
    const updatedRevs = activeProject.revisions.filter((r) => r.id !== revId);

    if (!updatedRevs.some((r) => r.isMain) && updatedRevs.length > 0) {
      updatedRevs[0] = { ...updatedRevs[0], isMain: true };
    }
    if (deletedRev) {
      setDeletedRevisionsStack((prev) => [
        { projectId: activeProject.id, revision: deletedRev, index: deletedIndex },
        ...prev,
      ]);
    }
    updateBoqProjects((prev) =>
      prev.map((p) => (p.id === activeProject.id ? { ...p, revisions: updatedRevs } : p))
    );
    if (selectedRevisionId === revId) {
      setSelectedRevisionId(updatedRevs[updatedRevs.length - 1]?.id || '');
    }
    notify(`Deleted "${revName}" — Click Undo to restore`);
  };

  const handleUndoDeleteRevision = () => {
    if (!activeProject) return;
    const entryIdx = deletedRevisionsStack.findIndex(
      (entry) => entry.projectId === activeProject.id
    );
    if (entryIdx === -1) {
      notify('No deleted BOQ to restore for this project');
      return;
    }
    const entryToRestore = deletedRevisionsStack[entryIdx];
    setDeletedRevisionsStack((prev) => prev.filter((_, idx) => idx !== entryIdx));
    updateBoqProjects((prev) =>
      prev.map((p) => {
        if (p.id !== activeProject.id) return p;
        const nextRevs = [...p.revisions];
        if (entryToRestore.revision.isMain) {
          nextRevs.forEach((r, idx) => {
            nextRevs[idx] = { ...r, isMain: false };
          });
        }
        const insertAt = Math.min(Math.max(0, entryToRestore.index), nextRevs.length);
        nextRevs.splice(insertAt, 0, entryToRestore.revision);
        return { ...p, revisions: nextRevs };
      })
    );
    setSelectedRevisionId(entryToRestore.revision.id);
    notify(`Restored "${entryToRestore.revision.name}"`);
  };

  const openSegregateView = (revId?: string) => {
    if (revId) setSelectedRevisionId(revId);
    setSegregateFilter('ALL');
    setActiveLayer('SEGREGATE');
  };

  const openConsolidateView = (revId?: string) => {
    if (revId) setSelectedRevisionId(revId);
    setActiveLayer('CONSOLIDATE');
  };

  const handleCreateNewRevision = () => {
    if (!activeProject) return;
    const revCount = activeProject.revisions.length;
    const nextRevName = `BOQ R${revCount}`;
    const sourceRev = activeProject.revisions[revCount - 1];
    const newRevId = `rev-${Date.now()}`;
    const clonedItems = (sourceRev?.items || []).map((item) => ({
      ...item,
      id: `${item.id}-r${revCount}-${Math.random().toString(36).slice(2, 6)}`,
    }));
    const newRevision: BoqRevision = {
      id: newRevId,
      name: nextRevName,
      isMain: false,
      createdAt: formatTodayShort(),
      preparedBy: 'Estimator (Studio OS)',
      notes: `Revision ${revCount} branched from ${sourceRev?.name || 'BOQ Main'}`,
      scopeOfWork: sourceRev?.scopeOfWork || '',
      sectionTitle: sourceRev?.sectionTitle || 'i. Execution Cost',
      columnHeaders: { ...(sourceRev?.columnHeaders || DEFAULT_COLUMN_HEADERS) },
      items: clonedItems,
    };
    updateBoqProjects((prev) =>
      prev.map((p) =>
        p.id === activeProject.id ? { ...p, revisions: [...p.revisions, newRevision] } : p
      )
    );
    setSelectedRevisionId(newRevId);
    notify(`Created ${nextRevName} cloned from ${sourceRev?.name || 'baseline'}`);
  };

  const handleSaveItemFromModal = ({
    projectId,
    revisionId,
    item,
  }: {
    projectId: string;
    revisionId: string;
    item: Omit<BoqLineItem, 'id' | 'srNo'>;
  }) => {
    updateBoqProjects((prev) =>
      prev.map((proj) => {
        if (proj.id !== projectId) return proj;
        return {
          ...proj,
          revisions: proj.revisions.map((rev) => {
            if (rev.id !== revisionId) return rev;
            const existingIdx = rev.items.findIndex(
              (it) => it.itemName.trim().toLowerCase() === item.itemName.trim().toLowerCase()
            );
            if (existingIdx > -1) {
              const updatedItems = [...rev.items];
              updatedItems[existingIdx] = {
                ...updatedItems[existingIdx],
                specification: item.specification,
                brand: item.brand,
                unit: item.unit,
                qty: item.qty,
                rate: item.rate,
              };
              return { ...rev, items: updatedItems };
            }
            const nextSr = `${rev.items.length + 1}.01`;
            return {
              ...rev,
              items: [
                ...rev.items,
                {
                  id: `itm-${Date.now()}`,
                  srNo: nextSr,
                  ...item,
                },
              ],
            };
          }),
        };
      })
    );
    notify(`Saved "${item.itemName}" into BOQ`);
  };

  const handleUpdateRevisionMeta = useCallback(
    (updater: (rev: BoqRevision) => BoqRevision) => {
      if (!activeProjectId || !activeRevisionId) return;
      updateBoqProjects((prev) =>
        prev.map((proj) => {
          if (proj.id !== activeProjectId) return proj;
          return {
            ...proj,
            revisions: proj.revisions.map((rev) => {
              if (rev.id !== activeRevisionId) return rev;
              return updater(rev);
            }),
          };
        })
      );
    },
    [activeProjectId, activeRevisionId, updateBoqProjects]
  );

  const handleUpdateSheetItem = useCallback(
    (itemId: string, patch: Partial<BoqLineItem>) => {
      handleUpdateRevisionMeta((rev) => ({
        ...rev,
        items: rev.items.map((it) => (it.id === itemId ? { ...it, ...patch } : it)),
      }));
    },
    [handleUpdateRevisionMeta]
  );

  const handleRenameHeading = (majorId: string, oldMajorTitle: string, newMajorTitle: string) => {
    handleUpdateRevisionMeta((rev) => ({
      ...rev,
      items: rev.items.map((it) => {
        const itemMajId = it.majorId || `maj-${it.majorCategory || 'default'}`;
        if (itemMajId === majorId || (it.majorCategory ?? 'A. GENERAL WORKS') === oldMajorTitle) {
          return { ...it, majorId, majorCategory: newMajorTitle };
        }
        return it;
      }),
    }));
  };

  const handleRenameSubHeading = (
    majorId: string,
    subId: string,
    oldSubTitle: string,
    newSubTitle: string
  ) => {
    handleUpdateRevisionMeta((rev) => ({
      ...rev,
      items: rev.items.map((it) => {
        const itemMajId = it.majorId || `maj-${it.majorCategory || 'default'}`;
        const itemSubId = it.subId || `sub-${itemMajId}-${it.subSection || 'default'}`;
        if (
          itemSubId === subId ||
          (itemMajId === majorId && (it.subSection ?? '1. GENERAL ITEMS') === oldSubTitle)
        ) {
          return { ...it, majorId, subId, subSection: newSubTitle };
        }
        return it;
      }),
    }));
  };

  const handleAddRowToSubSection = (
    majorId: string,
    majorTitle: string,
    subId: string,
    subTitle: string
  ) => {
    handleUpdateRevisionMeta((rev) => {
      const siblingCount = rev.items.filter((it) => {
        const itemMajId = it.majorId || `maj-${it.majorCategory || 'default'}`;
        const itemSubId = it.subId || `sub-${itemMajId}-${it.subSection || 'default'}`;
        return itemSubId === subId;
      }).length;
      const newItem: BoqLineItem = {
        id: `itm-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        srNo: `${siblingCount + 1}`,
        majorId,
        majorCategory: majorTitle,
        subId,
        subSection: subTitle,
        itemName: '',
        specification: '',
        brand: '',
        qty: '',
        unit: '',
        rate: '',
      };
      return { ...rev, items: [...rev.items, newItem] };
    });
  };

  const handleAddSubHeadingToMajor = (majorId: string, majorTitle: string) => {
    const newSubId = `sub-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    handleAddRowToSubSection(majorId, majorTitle, newSubId, '');
    notify('Added empty Sub-Heading');
  };

  const handleAddMajorHeading = () => {
    const newMajorId = `maj-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const newSubId = `sub-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    handleAddRowToSubSection(newMajorId, '', newSubId, '');
    notify('Added empty Heading');
  };

  const handleDeleteSubHeading = (subId: string) => {
    handleUpdateRevisionMeta((rev) => ({
      ...rev,
      items: rev.items.filter((it) => {
        const itemMajId = it.majorId || `maj-${it.majorCategory || 'default'}`;
        const itemSubId = it.subId || `sub-${itemMajId}-${it.subSection || 'default'}`;
        return itemSubId !== subId;
      }),
    }));
    notify('Deleted Sub-Heading');
  };

  const handleDeleteMajorHeading = (majorId: string) => {
    handleUpdateRevisionMeta((rev) => ({
      ...rev,
      items: rev.items.filter((it) => {
        const itemMajId = it.majorId || `maj-${it.majorCategory || 'default'}`;
        return itemMajId !== majorId;
      }),
    }));
    notify('Deleted Heading');
  };

  const handleDeleteSheetItem = useCallback(
    (itemId: string) => {
      handleUpdateRevisionMeta((rev) => ({
        ...rev,
        items: rev.items.filter((it) => it.id !== itemId),
      }));
      notify('Removed line item from revision');
    },
    [handleUpdateRevisionMeta, notify]
  );

  const handleCreateNewProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjName.trim()) return;
    const matchedStudio = newProjStudioId
      ? studioProjects.find((sp) => sp.id === newProjStudioId)
      : undefined;
    const newCode =
      (matchedStudio?.project_code || '').trim() || `PRJ-${Math.floor(110 + Math.random() * 890)}`;
    const newId = matchedStudio?.id || newCode;
    const mainRevId = `rev-${Date.now()}`;
    const formattedName = newProjName.trim().toLowerCase().includes(newCode.toLowerCase())
      ? newProjName.trim()
      : `${newCode} • ${newProjName.trim()}`;
    const created: BoqProject = {
      id: newId,
      linkedProjectId: matchedStudio?.id,
      code: newCode,
      name: formattedName,
      client: newProjClient.trim() || matchedStudio?.company_name || 'Private Client',
      location: newProjLocation.trim() || 'Mumbai, MH',
      drawingRef: 'Drg No. BOQ-01',
      revisions: [
        {
          id: mainRevId,
          name: 'BOQ Main',
          isMain: true,
          createdAt: formatTodayShort(),
          preparedBy: preparedByName || 'Archemist Estimator',
          notes: 'Initial Baseline BOQ',
          scopeOfWork: '',
          sectionTitle: 'i. Execution Cost',
          columnHeaders: { ...DEFAULT_COLUMN_HEADERS },
          items: [
            {
              id: `itm-${Date.now()}`,
              srNo: '1',
              majorId: `maj-init-${Date.now()}`,
              majorCategory: '',
              subId: `sub-init-${Date.now()}`,
              subSection: '',
              itemName: '',
              specification: '',
              brand: '',
              qty: '',
              unit: '',
              rate: '',
            },
          ],
        },
      ],
    };
    updateBoqProjects((prev) => [
      created,
      ...prev.filter((p) => p.id !== created.id),
    ]);
    setNewProjStudioId('');
    setNewProjName('');
    setNewProjClient('');
    setNewProjLocation('');
    setIsNewProjModalOpen(false);
    openProjectBoqList(created);
    notify(`Created project "${created.name}"`);
  };

  const handleSaveEditedProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProject || !editingProject.name.trim()) return;
    updateBoqProjects((prev) =>
      prev.map((p) =>
        p.id === editingProject.id
          ? {
              ...p,
              name: editingProject.name.trim(),
              client: editingProject.client.trim() || 'Private Client',
              location: editingProject.location.trim() || 'Mumbai, MH',
              drawingRef: editingProject.drawingRef.trim() || 'Drg No. BOQ-01',
            }
          : p
      )
    );
    notify(`Updated project "${editingProject.name.trim()}"`);
    setEditingProject(null);
  };

  const handleSaveEditedRevision = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRevision || !editingRevision.name.trim() || !activeProject) return;
    updateBoqProjects((prev) =>
      prev.map((p) => {
        if (p.id !== activeProject.id) return p;
        return {
          ...p,
          revisions: p.revisions.map((r) =>
            r.id === editingRevision.id
              ? { ...r, name: editingRevision.name.trim(), notes: editingRevision.notes.trim() }
              : r
          ),
        };
      })
    );
    notify(`Updated "${editingRevision.name.trim()}"`);
    setEditingRevision(null);
  };

  const handleImportFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportFileName(file.name);
    const reader = new FileReader();
    reader.onload = (evt) => {
      const content = String(evt.target?.result || '');
      const parsed: BoqLineItem[] = [];
      let currentMajor = 'A. IMPORTED BOQ WORKS';
      let currentSub = '1. IMPORTED SCHEDULE';

      if (content.includes('<table') || content.includes('<tr')) {
        const parsedDoc = new DOMParser().parseFromString(content, 'text/html');
        const trs = Array.from(parsedDoc.querySelectorAll('tr'));
        trs.forEach((tr) => {
          const cells = Array.from(tr.querySelectorAll('th,td')).map((c) =>
            (c.textContent || '').replace(/\s+/g, ' ').trim()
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
            const qty = parseFloat(String(qtyRaw || '').replace(/,/g, ''));
            const rate = parseFloat(String(rateRaw || '').replace(/,/g, ''));
            parsed.push({
              id: `imp-${Date.now()}-${parsed.length}`,
              srNo: srNo || `${parsed.length + 1}`,
              majorCategory: currentMajor,
              subSection: currentSub,
              itemName,
              specification: spec || '',
              brand: brand || '',
              qty: Number.isFinite(qty) ? qty : '',
              unit: unit || 'Nos',
              rate: Number.isFinite(rate) ? rate : '',
            });
          }
        });
      } else {
        const lines = content.split(/\r?\n/).filter((l) => l.trim());
        lines.forEach((line, idx) => {
          const cols = line
            .split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/)
            .map((c) => c.replace(/^"|"$/g, '').trim());
          if (cols.length < 2) return;
          if (idx === 0 && /item|description|sr/i.test(cols[0] + cols[1])) return;
          const hasSr = cols.length >= 7;
          const srNo = hasSr ? cols[0] : `${parsed.length + 1}`;
          const itemName = hasSr ? cols[1] : cols[0];
          const spec = hasSr ? cols[2] : cols[1] || '';
          const brand = hasSr ? cols[3] : cols[2] || '';
          const qty = parseFloat(String((hasSr ? cols[4] : cols[3]) || '').replace(/,/g, ''));
          const unit = (hasSr ? cols[5] : cols[4]) || 'Nos';
          const rate = parseFloat(String((hasSr ? cols[6] : cols[5]) || '').replace(/,/g, ''));
          if (itemName) {
            parsed.push({
              id: `imp-${Date.now()}-${parsed.length}`,
              srNo,
              majorCategory: currentMajor,
              subSection: currentSub,
              itemName,
              specification: spec,
              brand,
              qty: Number.isFinite(qty) ? qty : '',
              unit,
              rate: Number.isFinite(rate) ? rate : '',
            });
          }
        });
      }
      setImportParsedItems(parsed);
    };
    reader.readAsText(file);
  };

  const handleConfirmImport = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProject || importParsedItems.length === 0) return;

    if (importTargetRevId === 'NEW_REV') {
      const revCount = activeProject.revisions.length;
      const nextRevName = `BOQ R${revCount}`;
      const newRevId = `rev-${Date.now()}`;
      const newRevision: BoqRevision = {
        id: newRevId,
        name: nextRevName,
        isMain: false,
        createdAt: formatTodayShort(),
        preparedBy: 'Imported File',
        notes: `Imported ${importParsedItems.length} items from ${importFileName || 'spreadsheet'}`,
        scopeOfWork: '',
        sectionTitle: 'i. Execution Cost',
        columnHeaders: { ...DEFAULT_COLUMN_HEADERS },
        items: importParsedItems,
      };
      updateBoqProjects((prev) =>
        prev.map((p) =>
          p.id === activeProject.id ? { ...p, revisions: [...p.revisions, newRevision] } : p
        )
      );
      setSelectedRevisionId(newRevId);
      notify(`Imported ${importParsedItems.length} items into ${nextRevName}`);
    } else {
      updateBoqProjects((prev) =>
        prev.map((p) => {
          if (p.id !== activeProject.id) return p;
          return {
            ...p,
            revisions: p.revisions.map((r) =>
              r.id === importTargetRevId ? { ...r, items: [...r.items, ...importParsedItems] } : r
            ),
          };
        })
      );
      const targetRev = activeProject.revisions.find((r) => r.id === importTargetRevId);
      notify(`Appended ${importParsedItems.length} imported items to ${targetRev?.name || 'BOQ'}`);
    }
    setIsImportModalOpen(false);
    setImportFileName('');
    setImportParsedItems([]);
  };

  const handleDownloadExcelView = () => {
    if (!activeProject || !activeRevision) return;
    const colHeaders = {
      ...DEFAULT_COLUMN_HEADERS,
      ...(activeRevision.columnHeaders || {}),
    };
    const esc = (val: string | number | undefined | null) =>
      String(val ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

    let rowsHtml = `
      <tr>
        <th colspan="8" style="background:#F1F5F9;font-size:14px;font-weight:bold;padding:10px;border:1px solid #94A3B8;text-align:left;">
          BOQ — ${esc(activeProject.name)} (${esc(activeRevision.name)})
        </th>
      </tr>
    `;

    if ((activeRevision.scopeOfWork || '').trim()) {
      rowsHtml += `
        <tr>
          <td colspan="8" style="background:#F8FAFC;padding:8px;border:1px solid #CBD5E1;">
            <strong>Scope of Work:</strong> ${esc(activeRevision.scopeOfWork)}
          </td>
        </tr>
      `;
    }

    rowsHtml += `
      <tr style="background:#E8EEF5;font-weight:bold;">
        <th style="border:1px solid #94A3B8;padding:8px;text-align:center;">${esc(colHeaders.srNo)}</th>
        <th style="border:1px solid #94A3B8;padding:8px;text-align:left;">${esc(colHeaders.itemDescription)}</th>
        <th style="border:1px solid #94A3B8;padding:8px;text-align:left;">${esc(colHeaders.specifications)}</th>
        <th style="border:1px solid #94A3B8;padding:8px;text-align:left;">${esc(colHeaders.brand)}</th>
        <th style="border:1px solid #94A3B8;padding:8px;text-align:right;">${esc(colHeaders.qty)}</th>
        <th style="border:1px solid #94A3B8;padding:8px;text-align:center;">${esc(colHeaders.unit)}</th>
        <th style="border:1px solid #94A3B8;padding:8px;text-align:right;">${esc(colHeaders.unitPrice)}</th>
        <th style="border:1px solid #94A3B8;padding:8px;text-align:right;">${esc(colHeaders.totalPrice)}</th>
      </tr>
    `;

    hierarchy.forEach((majorGroup, majorIdx) => {
      const headingLetter = String.fromCharCode(65 + (majorIdx % 26));
      const hasMajorTitle = (majorGroup.majorTitle || '').trim().length > 0;
      if (majorIdx > 0) {
        rowsHtml += `<tr><td colspan="8" style="height:18px;border:none;"></td></tr>`;
      }
      if (hasMajorTitle) {
        rowsHtml += `
          <tr style="background:#E2E8F0;font-weight:bold;">
            <td style="border:1px solid #94A3B8;padding:8px;text-align:center;"><strong>${esc(headingLetter)}</strong></td>
            <td colspan="7" style="border:1px solid #94A3B8;padding:8px;"><strong>${esc(majorGroup.majorTitle)}</strong></td>
          </tr>
        `;
      }

      majorGroup.subSections.forEach((sub, subIdx) => {
        const subNumber = `${subIdx + 1}`;
        const hasSubTitle = (sub.subTitle || '').trim().length > 0;
        const filledItems = sub.items.filter(
          (it) =>
            (it.itemName || '').trim() !== '' ||
            (it.specification || '').trim() !== '' ||
            (it.brand || '').trim() !== '' ||
            (Number(it.qty) || 0) > 0 ||
            (Number(it.rate) || 0) > 0
        );
        if (subIdx > 0) {
          rowsHtml += `<tr><td colspan="8" style="height:12px;border:none;"></td></tr>`;
        }
        if (hasSubTitle) {
          rowsHtml += `
            <tr style="background:#F1F5F9;font-weight:bold;">
              <td style="border:1px solid #CBD5E1;padding:6px;text-align:center;"><strong>${esc(subNumber)}</strong></td>
              <td colspan="7" style="border:1px solid #CBD5E1;padding:6px;"><strong>${esc(sub.subTitle)}</strong></td>
            </tr>
          `;
        }

        filledItems.forEach((item, rowIdx) => {
          const qtyNum = Number(item.qty) || 0;
          const rateNum = Number(item.rate) || 0;
          const rowTotal = qtyNum * rateNum;
          const excelSr = `${subIdx + 1}.${String(rowIdx + 1).padStart(2, '0')}`;
          rowsHtml += `
            <tr>
              <td style="border:1px solid #CBD5E1;padding:6px;text-align:center;">${esc(excelSr)}</td>
              <td style="border:1px solid #CBD5E1;padding:6px;font-weight:bold;">${esc(item.itemName)}</td>
              <td style="border:1px solid #CBD5E1;padding:6px;">${esc(item.specification)}</td>
              <td style="border:1px solid #CBD5E1;padding:6px;">${esc(item.brand)}</td>
              <td style="border:1px solid #CBD5E1;padding:6px;text-align:right;">${
                item.qty !== '' && item.qty !== null ? esc(formatQty(qtyNum)) : ''
              }</td>
              <td style="border:1px solid #CBD5E1;padding:6px;text-align:center;">${esc(item.unit)}</td>
              <td style="border:1px solid #CBD5E1;padding:6px;text-align:right;">${
                rateNum > 0 ? esc(formatINR(rateNum)) : ''
              }</td>
              <td style="border:1px solid #CBD5E1;padding:6px;text-align:right;font-weight:bold;">${esc(
                formatINR(rowTotal)
              )}</td>
            </tr>
          `;
        });
      });
    });

    rowsHtml += `
      <tr><td colspan="8" style="height:14px;border:none;"></td></tr>
      <tr style="background:#E8EEF5;font-weight:bold;">
        <td colspan="7" style="border:1px solid #94A3B8;padding:8px;text-align:right;">
          GRAND TOTAL (${esc(activeRevision.sectionTitle || 'Execution Cost')})
        </td>
        <td style="border:1px solid #94A3B8;padding:8px;text-align:right;">
          ${esc(formatINR(grandTotal))}
        </td>
      </tr>
    `;

    const htmlDoc = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
      <head><meta charset="utf-8" /></head>
      <body><table style="border-collapse:collapse;font-family:Calibri,Arial,sans-serif;font-size:11pt;">${rowsHtml}</table></body>
      </html>
    `;

    const blob = new Blob([htmlDoc], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeName = `${activeProject.code}_${activeRevision.name}`
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '');
    link.href = url;
    link.download = `${safeName || 'BOQ_Sheet'}.xls`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    notify(`Downloaded ${safeName || 'BOQ_Sheet'}.xls`);
  };

  // ==========================================================================
  // RENDER
  // ==========================================================================
  return (
    <div className="bg-[#F4F5F7] text-[#111315] rounded-2xl border border-[#A78D78]/25 overflow-hidden shadow-xs">
      {/* SUB-HEADER & BREADCRUMBS */}
      <header className="bg-white border-b border-slate-200/80 px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setActiveLayer('PROJECTS')}
            className="flex items-center gap-2.5 text-left group cursor-pointer shrink-0"
          >
            <div className="w-9 h-9 rounded-xl bg-[#053229] text-[#E1D4C2] flex items-center justify-center shadow-sm group-hover:bg-[#084539] transition-colors">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-extrabold tracking-tight text-slate-900">
                  ARCHEMIST OS
                </span>
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#D4A017]/20 text-[#966e08]">
                  BOQ 2.0
                </span>
              </div>
              <p className="text-[11px] text-slate-500 hidden sm:block">
                Quantity Surveying &amp; Revision Control
              </p>
            </div>
          </button>

          {activeLayer !== 'PROJECTS' && activeProject && (
            <nav className="hidden md:flex items-center gap-1.5 text-xs text-slate-500 pl-3 border-l border-slate-200 truncate">
              <button
                type="button"
                onClick={() => setActiveLayer('PROJECTS')}
                className="hover:text-[#3D428B] font-medium cursor-pointer"
              >
                Projects
              </button>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <button
                type="button"
                onClick={() => setActiveLayer('BOQ_LIST')}
                className={`truncate max-w-[220px] font-semibold cursor-pointer ${
                  activeLayer === 'BOQ_LIST' ? 'text-[#3D428B]' : 'hover:text-[#3D428B]'
                }`}
              >
                {activeProject.name}
              </button>
              {activeLayer !== 'BOQ_LIST' && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="font-bold text-[#D07A1E]">
                    {activeLayer === 'BOQ_SHEET' && `${activeRevision?.name} Sheet`}
                    {activeLayer === 'SEGREGATE' && `Segregate (${activeRevision?.name})`}
                    {activeLayer === 'CONSOLIDATE' && `Consolidate (${activeRevision?.name})`}
                  </span>
                </>
              )}
            </nav>
          )}
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {cloudSyncState === 'saving' && (
            <span className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-semibold">
              Syncing...
            </span>
          )}
          {cloudSyncState === 'synced' && (
            <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200/70 text-[11px] font-semibold">
              Cloud Synced
            </span>
          )}
          {activeLayer !== 'PROJECTS' && activeProject && (
            <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold">
              {activeProject.code}
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              setModalDefaultRevId(activeRevision?.id || null);
              setIsAddModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#3D428B] hover:bg-[#313573] text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Quick Add Item</span>
          </button>
        </div>
      </header>

      {/* MAIN CONTENT */}
      <div className="p-4 sm:p-6">
        {/* ==================================================================
            LAYER 0 & 1: MAIN BOQ PAGE — PROJECT DIRECTORY
        ================================================================== */}
        {activeLayer === 'PROJECTS' && (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
                  Bill of Quantities (BOQ) — Project Directory
                </h1>
                <p className="text-xs sm:text-sm text-slate-500 mt-1">
                  Select a project to inspect <strong className="text-slate-700">BOQ Main</strong>, revisions (<strong className="text-slate-700">BOQ R1, R2...</strong>), and run <strong className="text-[#D07A1E]">Segregate</strong> or <strong className="text-[#3D428B]">Consolidate</strong> comparisons.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative flex-1 sm:w-64">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search project, client, location..."
                    className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 text-xs outline-none focus:border-[#3D428B]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setIsNewProjModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 h-10 rounded-xl bg-[#111315] hover:bg-slate-800 text-white text-xs font-bold transition-colors cursor-pointer shrink-0"
                >
                  <FolderPlus className="w-4 h-4 text-[#D4A017]" />
                  <span>New Project BOQ</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredProjects.map((proj) => {
                const mainRev = proj.revisions.find((r) => r.isMain) || proj.revisions[0];
                const latestRev = proj.revisions[proj.revisions.length - 1];
                const mainTotal = calcRevisionTotal(mainRev);
                const latestTotal = calcRevisionTotal(latestRev);
                const diff = latestTotal - mainTotal;

                return (
                  <div
                    key={proj.id}
                    onClick={() => openProjectBoqList(proj)}
                    className="bg-white rounded-2xl border border-slate-200/90 hover:border-[#3D428B] p-5 shadow-2xs hover:shadow-md transition-all cursor-pointer flex flex-col justify-between group"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-[11px] font-extrabold px-2.5 py-1 rounded-lg bg-[#3D428B]/10 text-[#3D428B]">
                            {proj.code}
                          </span>
                          {proj.linkedProjectId && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200/70 shrink-0">
                              Studio Linked
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-amber-50 text-[#9A6700] border border-amber-200/60 mr-0.5">
                            {proj.revisions.length} {proj.revisions.length === 1 ? 'Version' : 'Versions'} ({latestRev?.name})
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingProject({
                                id: proj.id,
                                name: proj.name,
                                client: proj.client,
                                location: proj.location,
                                drawingRef: proj.drawingRef || '',
                              });
                            }}
                            title="Edit Project"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-[#3D428B] hover:bg-[#3D428B]/10 transition-colors cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => handleDeleteProject(e, proj.id, proj.name)}
                            title="Delete Project"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <h2 className="text-base font-extrabold text-slate-900 group-hover:text-[#3D428B] transition-colors line-clamp-2">
                        {proj.name}
                      </h2>

                      <div className="mt-3 space-y-1.5 text-xs text-slate-500">
                        <div className="flex items-center gap-2">
                          <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="truncate">{proj.client}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="truncate">{proj.location}</span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-5 pt-4 border-t border-slate-100 flex items-end justify-between">
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Latest ({latestRev?.name})
                        </div>
                        <div className="text-lg font-extrabold text-slate-900 tabular-nums">
                          ₹ {formatINR(latestTotal)}
                        </div>
                        {diff !== 0 && (
                          <div
                            className={`text-[11px] font-bold tabular-nums ${
                              diff > 0 ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {diff > 0 ? '+' : ''}₹ {formatINR(diff)} vs Main
                          </div>
                        )}
                      </div>
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-[#3D428B] group-hover:translate-x-0.5 transition-transform">
                        <span>Open BOQs</span>
                        <ChevronRight className="w-4 h-4" />
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ==================================================================
            LAYER 2: PROJECT BOQ LIST (BOQ MAIN, BOQ R1, BOQ R2...)
        ================================================================== */}
        {activeLayer === 'BOQ_LIST' && activeProject && (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6 shadow-2xs">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                  <button
                    type="button"
                    onClick={() => setActiveLayer('PROJECTS')}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-[#3D428B] mb-2 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to All Projects</span>
                  </button>
                  <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
                    {activeProject.name}
                  </h1>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 mt-1.5">
                    <span>Client: <strong className="text-slate-700">{activeProject.client}</strong></span>
                    <span>•</span>
                    <span>Location: <strong className="text-slate-700">{activeProject.location}</strong></span>
                    <span>•</span>
                    <span>Ref: <strong className="text-slate-700">{activeProject.drawingRef}</strong></span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      openSegregateView(
                        activeProject.revisions[activeProject.revisions.length - 1]?.id
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#D07A1E] hover:bg-[#b86917] text-white text-xs font-bold shadow-2xs transition-colors cursor-pointer"
                  >
                    <GitCompareArrows className="w-4 h-4" />
                    <span>Segregate (Changes +/-)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      openConsolidateView(
                        activeProject.revisions[activeProject.revisions.length - 1]?.id
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#111315] hover:bg-slate-800 text-white text-xs font-bold shadow-2xs transition-colors cursor-pointer"
                  >
                    <Sigma className="w-4 h-4 text-[#D4A017]" />
                    <span>Consolidate (Final Diff)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCreateNewRevision}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-bold transition-colors cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5 text-[#3D428B]" />
                    <span>+ Create BOQ R{activeProject.revisions.length}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setImportTargetRevId('NEW_REV');
                      setImportFileName('');
                      setImportParsedItems([]);
                      setIsImportModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#3D428B] hover:bg-[#313573] text-white text-xs font-bold shadow-2xs transition-colors cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Import</span>
                  </button>
                  {(() => {
                    const projectDeletedCount = deletedRevisionsStack.filter(
                      (entry) => entry.projectId === activeProject.id
                    ).length;
                    return (
                      <button
                        type="button"
                        onClick={handleUndoDeleteRevision}
                        disabled={projectDeletedCount === 0}
                        title={
                          projectDeletedCount > 0
                            ? `Restore last deleted BOQ (${projectDeletedCount} available)`
                            : 'No deleted BOQ to undo'
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-amber-50 hover:border-[#D07A1E] text-slate-800 disabled:opacity-45 disabled:hover:bg-white disabled:hover:border-slate-300 text-xs font-bold shadow-2xs transition-colors cursor-pointer disabled:cursor-not-allowed"
                      >
                        <Undo2 className="w-3.5 h-3.5 text-[#D07A1E]" />
                        <span>Undo</span>
                        {projectDeletedCount > 0 && (
                          <span className="px-1.5 py-0.2 rounded-full bg-[#D07A1E]/15 text-[#D07A1E] text-[10px] font-extrabold">
                            {projectDeletedCount}
                          </span>
                        )}
                      </button>
                    );
                  })()}
                </div>
              </div>
            </div>

            <div className="space-y-3.5">
              {activeProject.revisions.map((rev) => {
                const revTotal = calcRevisionTotal(rev);
                const mainTotal = calcRevisionTotal(mainRevision);
                const delta = revTotal - mainTotal;

                return (
                  <div
                    key={rev.id}
                    onClick={() => openBoqSheet(rev.id)}
                    className="bg-white rounded-2xl border border-slate-200/90 hover:border-[#3D428B] hover:shadow-md p-5 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition-all cursor-pointer group"
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span
                          className={`px-2.5 py-1 rounded-lg text-xs font-extrabold ${
                            rev.isMain
                              ? 'bg-[#3D428B] text-white'
                              : 'bg-[#FFF8E7] text-[#9A6700] border border-[#E59A00]/40'
                          }`}
                        >
                          {rev.name}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingRevision({
                              id: rev.id,
                              name: rev.name,
                              notes: rev.notes || '',
                            });
                          }}
                          title="Edit BOQ Name & Notes"
                          className="p-1 rounded-md text-slate-400 hover:text-[#3D428B] hover:bg-[#3D428B]/10 transition-colors cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        {activeProject.revisions.length > 1 && (
                          <button
                            type="button"
                            onClick={(e) => handleDeleteRevision(e, rev.id, rev.name)}
                            title={`Delete ${rev.name}`}
                            className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {rev.isMain && (
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                            Original Baseline
                          </span>
                        )}
                        <span className="text-xs text-slate-400 flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5" /> {rev.createdAt}
                        </span>
                        <span className="text-xs text-slate-400 flex items-center gap-1">
                          <User className="w-3.5 h-3.5" /> {rev.preparedBy}
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm font-medium text-slate-700 group-hover:text-slate-900 transition-colors">
                        {rev.notes}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between lg:justify-end gap-4 pt-3 lg:pt-0 border-t lg:border-t-0 border-slate-100">
                      <div className="text-left lg:text-right">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Total Execution Cost ({rev.items.length} items)
                        </div>
                        <div className="text-lg font-extrabold text-slate-900 tabular-nums">
                          ₹ {formatINR(revTotal)}
                        </div>
                        {!rev.isMain && (
                          <div
                            className={`text-[11px] font-bold tabular-nums ${
                              delta >= 0 ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {delta >= 0 ? '+' : ''}₹ {formatINR(delta)} vs {mainRevision?.name}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {!rev.isMain && (
                          <>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openSegregateView(rev.id);
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#D07A1E]/10 hover:bg-[#D07A1E] text-[#D07A1E] hover:text-white text-xs font-bold transition-colors cursor-pointer"
                            >
                              <GitCompareArrows className="w-3.5 h-3.5" />
                              <span>Segregate</span>
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openConsolidateView(rev.id);
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-[#111315] text-slate-800 hover:text-white text-xs font-bold transition-colors cursor-pointer"
                            >
                              <Sigma className="w-3.5 h-3.5" />
                              <span>Consolidate</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ==================================================================
            LAYER 2 DETAIL: STANDARD BOQ FORM & EXCEL VIEW
        ================================================================== */}
        {activeLayer === 'BOQ_SHEET' && activeProject && activeRevision && (() => {
          const colHeaders = {
            ...DEFAULT_COLUMN_HEADERS,
            ...(activeRevision.columnHeaders || {}),
          };

          return (
            <div className="space-y-4">
              <div className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div>
                  <button
                    type="button"
                    onClick={() => setActiveLayer('BOQ_LIST')}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-[#3D428B] mb-1 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to {activeProject.name} BOQ List</span>
                  </button>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight">
                      {activeRevision.name} — Standard BOQ Form
                    </h1>
                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-lg bg-amber-50 text-[#9A6700] border border-amber-200/70">
                      {isExcelView ? 'Excel Print Preview' : 'Click any column header to rename'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {isExcelView && (
                    <button
                      type="button"
                      onClick={handleDownloadExcelView}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-2xs transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Save / Download View</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsExcelView((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      isExcelView
                        ? 'bg-[#3D428B] text-white shadow-2xs'
                        : 'bg-[#FFF8E7] text-[#9A6700] border border-[#E59A00]/40 hover:bg-[#FCEAC2]'
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>{isExcelView ? 'Back to Form' : 'View'}</span>
                  </button>
                  {!activeRevision.isMain && (
                    <>
                      <button
                        type="button"
                        onClick={() => openSegregateView(activeRevision.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D07A1E]/10 text-[#D07A1E] hover:bg-[#D07A1E] hover:text-white text-xs font-bold transition-colors cursor-pointer"
                      >
                        <GitCompareArrows className="w-3.5 h-3.5" />
                        <span>Segregate</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openConsolidateView(activeRevision.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 text-slate-800 hover:bg-slate-900 hover:text-white text-xs font-bold transition-colors cursor-pointer"
                      >
                        <Sigma className="w-3.5 h-3.5" />
                        <span>Consolidate</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {isExcelView ? (
                <div className="bg-white border border-slate-300 shadow-sm overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left min-w-[920px] text-xs">
                      <thead>
                        <tr className="bg-slate-100 border-b border-slate-300">
                          <th
                            colSpan={8}
                            className="py-3 px-4 font-extrabold text-sm text-slate-900 uppercase tracking-wide"
                          >
                            BOQ — {activeProject.name} ({activeRevision.name})
                          </th>
                        </tr>
                        {(activeRevision.scopeOfWork || '').trim() && (
                          <tr className="bg-slate-50/70 border-b border-slate-300">
                            <td colSpan={8} className="py-2.5 px-4 text-xs text-slate-700">
                              <span className="font-bold text-slate-900">Scope of Work: </span>
                              {activeRevision.scopeOfWork}
                            </td>
                          </tr>
                        )}
                        <tr className="bg-[#E8EEF5] border-y-2 border-slate-400 text-slate-900 font-extrabold">
                          <th className="py-2.5 px-3 border-r border-slate-300 text-center w-20">
                            {colHeaders.srNo}
                          </th>
                          <th className="py-2.5 px-3 border-r border-slate-300 min-w-[210px]">
                            {colHeaders.itemDescription}
                          </th>
                          <th className="py-2.5 px-3 border-r border-slate-300 min-w-[260px]">
                            {colHeaders.specifications}
                          </th>
                          <th className="py-2.5 px-3 border-r border-slate-300 min-w-[165px]">
                            {colHeaders.brand}
                          </th>
                          <th className="py-2.5 px-3 border-r border-slate-300 text-right w-24">
                            {colHeaders.qty}
                          </th>
                          <th className="py-2.5 px-3 border-r border-slate-300 text-center w-20">
                            {colHeaders.unit}
                          </th>
                          <th className="py-2.5 px-3 border-r border-slate-300 text-right w-28">
                            {colHeaders.unitPrice}
                          </th>
                          <th className="py-2.5 px-3 text-right w-36">
                            {colHeaders.totalPrice}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {hierarchy.map((majorGroup, majorIdx) => {
                          const headingLetter = String.fromCharCode(65 + (majorIdx % 26));
                          const hasMajorTitle = (majorGroup.majorTitle || '').trim().length > 0;
                          return (
                            <React.Fragment key={majorGroup.majorId}>
                              {majorIdx > 0 && (
                                <tr className="h-5 bg-slate-50/70 border-y border-slate-200">
                                  <td colSpan={8} />
                                </tr>
                              )}
                              {hasMajorTitle && (
                                <tr className="bg-slate-200/80 border-b border-slate-300">
                                  <td className="py-2.5 px-3 border-r border-slate-300 text-center font-extrabold text-slate-900">
                                    {headingLetter}
                                  </td>
                                  <td
                                    colSpan={7}
                                    className="py-2.5 px-3 font-extrabold text-slate-900 uppercase tracking-wide"
                                  >
                                    {majorGroup.majorTitle}
                                  </td>
                                </tr>
                              )}

                              {majorGroup.subSections.map((sub, subIdx) => {
                                const subNumber = `${subIdx + 1}`;
                                const hasSubTitle = (sub.subTitle || '').trim().length > 0;
                                const filledItems = sub.items.filter(
                                  (it) =>
                                    (it.itemName || '').trim() !== '' ||
                                    (it.specification || '').trim() !== '' ||
                                    (it.brand || '').trim() !== '' ||
                                    (Number(it.qty) || 0) > 0 ||
                                    (Number(it.rate) || 0) > 0
                                );
                                return (
                                  <React.Fragment key={sub.subId}>
                                    {subIdx > 0 && (
                                      <tr className="h-3 bg-white border-b border-slate-200">
                                        <td colSpan={8} />
                                      </tr>
                                    )}
                                    {hasSubTitle && (
                                      <tr className="bg-slate-100/90 border-b border-slate-300">
                                        <td className="py-2 px-3 border-r border-slate-300 text-center font-bold text-slate-900">
                                          {subNumber}
                                        </td>
                                        <td colSpan={7} className="py-2 px-3 font-bold text-slate-900">
                                          {sub.subTitle}
                                        </td>
                                      </tr>
                                    )}
                                    {filledItems.map((item, rowIdx) => {
                                      const qtyNum = Number(item.qty) || 0;
                                      const rateNum = Number(item.rate) || 0;
                                      const rowTotal = qtyNum * rateNum;
                                      const excelSr = `${subIdx + 1}.${String(rowIdx + 1).padStart(
                                        2,
                                        '0'
                                      )}`;
                                      return (
                                        <tr
                                          key={item.id}
                                          className="border-b border-slate-200 hover:bg-slate-50"
                                        >
                                          <td className="py-2 px-3 border-r border-slate-200 text-center font-semibold text-slate-700 tabular-nums">
                                            {excelSr}
                                          </td>
                                          <td className="py-2 px-3 border-r border-slate-200 font-semibold text-slate-900">
                                            {item.itemName}
                                          </td>
                                          <td className="py-2 px-3 border-r border-slate-200 text-slate-700 leading-relaxed">
                                            {item.specification}
                                          </td>
                                          <td className="py-2 px-3 border-r border-slate-200 text-slate-700">
                                            {item.brand}
                                          </td>
                                          <td className="py-2 px-3 border-r border-slate-200 text-right font-mono font-semibold text-slate-900 tabular-nums">
                                            {item.qty !== '' && item.qty !== null
                                              ? formatQty(qtyNum)
                                              : '—'}
                                          </td>
                                          <td className="py-2 px-3 border-r border-slate-200 text-center font-semibold text-slate-700">
                                            {item.unit}
                                          </td>
                                          <td className="py-2 px-3 border-r border-slate-200 text-right font-mono text-slate-800 tabular-nums">
                                            {rateNum > 0 ? formatINR(rateNum) : '—'}
                                          </td>
                                          <td className="py-2 px-3 text-right font-mono font-bold text-slate-900 tabular-nums">
                                            {rowTotal > 0 ? formatINR(rowTotal) : '0.00'}
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </React.Fragment>
                                );
                              })}
                            </React.Fragment>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr className="h-4 bg-slate-50 border-t border-slate-300">
                          <td colSpan={8} />
                        </tr>
                        <tr className="bg-[#E8EEF5] border-t-2 border-slate-400 font-extrabold text-slate-900">
                          <td colSpan={7} className="py-3 px-4 text-right uppercase tracking-wider">
                            Grand Total ({activeRevision.sectionTitle || 'Execution Cost'})
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-sm tabular-nums">
                            {formatINR(grandTotal)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              ) : (
                <>
                  {/* BLOCK 1: SCOPE OF WORK */}
                  <div className="bg-white border border-slate-300 shadow-2xs overflow-hidden">
                    <div className="bg-[#E59A00] text-white text-center font-bold text-xs sm:text-sm py-2 px-4 tracking-wide">
                      Scope of Work
                    </div>
                    <textarea
                      rows={2}
                      value={activeRevision.scopeOfWork || ''}
                      onChange={(e) =>
                        handleUpdateRevisionMeta((rev) => ({
                          ...rev,
                          scopeOfWork: e.target.value,
                        }))
                      }
                      placeholder="Enter scope of work for this BOQ..."
                      className="w-full p-3.5 text-xs sm:text-sm text-slate-800 placeholder:text-slate-500 bg-white outline-none resize-y leading-relaxed"
                    />
                  </div>

                  {/* BLOCK 2: EXECUTION COST TABLE WITH EDITABLE HEADERS & HIERARCHY */}
                  <div className="bg-white border border-slate-300 shadow-2xs overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-left min-w-[980px]">
                        <thead>
                          <tr className="bg-[#E59A00] text-white">
                            <th colSpan={7} className="py-2 px-4 text-center border-r border-amber-600/40">
                              <input
                                type="text"
                                value={activeRevision.sectionTitle ?? 'i. Execution Cost'}
                                onChange={(e) =>
                                  handleUpdateRevisionMeta((rev) => ({
                                    ...rev,
                                    sectionTitle: e.target.value,
                                  }))
                                }
                                aria-label="Editable BOQ Section Title"
                                className="w-full text-center bg-transparent text-white font-bold text-xs sm:text-sm outline-none focus:bg-black/10 rounded px-2 py-0.5"
                              />
                            </th>
                            <th className="py-2 px-4 text-right font-mono font-extrabold text-xs sm:text-sm tabular-nums w-36">
                              {formatINR(grandTotal)}
                            </th>
                          </tr>

                          <tr className="bg-white border-b border-slate-300">
                            <th className="py-2.5 px-2.5 border-r border-slate-200 w-20">
                              <input
                                type="text"
                                value={colHeaders.srNo}
                                onChange={(e) =>
                                  handleUpdateRevisionMeta((rev) => ({
                                    ...rev,
                                    columnHeaders: { ...colHeaders, srNo: e.target.value },
                                  }))
                                }
                                title="Click to edit column name"
                                className="w-full text-center font-bold text-xs text-[#D98A00] bg-transparent hover:bg-amber-50/70 focus:bg-amber-50 focus:ring-1 focus:ring-[#E59A00] rounded px-1 py-1 outline-none"
                              />
                            </th>
                            <th className="py-2.5 px-3 border-r border-slate-200 min-w-[230px]">
                              <input
                                type="text"
                                value={colHeaders.itemDescription}
                                onChange={(e) =>
                                  handleUpdateRevisionMeta((rev) => ({
                                    ...rev,
                                    columnHeaders: {
                                      ...colHeaders,
                                      itemDescription: e.target.value,
                                    },
                                  }))
                                }
                                title="Click to edit column name"
                                className="w-full text-left font-bold text-xs text-[#D98A00] bg-transparent hover:bg-amber-50/70 focus:bg-amber-50 focus:ring-1 focus:ring-[#E59A00] rounded px-1.5 py-1 outline-none"
                              />
                            </th>
                            <th className="py-2.5 px-3 border-r border-slate-200 min-w-[250px]">
                              <input
                                type="text"
                                value={colHeaders.specifications}
                                onChange={(e) =>
                                  handleUpdateRevisionMeta((rev) => ({
                                    ...rev,
                                    columnHeaders: {
                                      ...colHeaders,
                                      specifications: e.target.value,
                                    },
                                  }))
                                }
                                title="Click to edit column name"
                                className="w-full text-left font-bold text-xs text-[#D98A00] bg-transparent hover:bg-amber-50/70 focus:bg-amber-50 focus:ring-1 focus:ring-[#E59A00] rounded px-1.5 py-1 outline-none"
                              />
                            </th>
                            <th className="py-2.5 px-3 border-r border-slate-200 min-w-[165px]">
                              <input
                                type="text"
                                value={colHeaders.brand}
                                onChange={(e) =>
                                  handleUpdateRevisionMeta((rev) => ({
                                    ...rev,
                                    columnHeaders: { ...colHeaders, brand: e.target.value },
                                  }))
                                }
                                title="Click to edit column name"
                                className="w-full text-left font-bold text-xs text-[#D98A00] bg-transparent hover:bg-amber-50/70 focus:bg-amber-50 focus:ring-1 focus:ring-[#E59A00] rounded px-1.5 py-1 outline-none"
                              />
                            </th>
                            <th className="py-2.5 px-2.5 border-r border-slate-200 w-24">
                              <input
                                type="text"
                                value={colHeaders.qty}
                                onChange={(e) =>
                                  handleUpdateRevisionMeta((rev) => ({
                                    ...rev,
                                    columnHeaders: { ...colHeaders, qty: e.target.value },
                                  }))
                                }
                                title="Click to edit column name"
                                className="w-full text-right font-bold text-xs text-[#D98A00] bg-transparent hover:bg-amber-50/70 focus:bg-amber-50 focus:ring-1 focus:ring-[#E59A00] rounded px-1 py-1 outline-none"
                              />
                            </th>
                            <th className="py-2.5 px-2.5 border-r border-slate-200 w-20">
                              <input
                                type="text"
                                value={colHeaders.unit}
                                onChange={(e) =>
                                  handleUpdateRevisionMeta((rev) => ({
                                    ...rev,
                                    columnHeaders: { ...colHeaders, unit: e.target.value },
                                  }))
                                }
                                title="Click to edit column name"
                                className="w-full text-center font-bold text-xs text-[#D98A00] bg-transparent hover:bg-amber-50/70 focus:bg-amber-50 focus:ring-1 focus:ring-[#E59A00] rounded px-1 py-1 outline-none"
                              />
                            </th>
                            <th className="py-2.5 px-2.5 border-r border-slate-200 w-28">
                              <input
                                type="text"
                                value={colHeaders.unitPrice}
                                onChange={(e) =>
                                  handleUpdateRevisionMeta((rev) => ({
                                    ...rev,
                                    columnHeaders: { ...colHeaders, unitPrice: e.target.value },
                                  }))
                                }
                                title="Click to edit column name"
                                className="w-full text-right font-bold text-xs text-[#D98A00] bg-transparent hover:bg-amber-50/70 focus:bg-amber-50 focus:ring-1 focus:ring-[#E59A00] rounded px-1 py-1 outline-none"
                              />
                            </th>
                            <th className="py-2.5 px-3 w-36">
                              <input
                                type="text"
                                value={colHeaders.totalPrice}
                                onChange={(e) =>
                                  handleUpdateRevisionMeta((rev) => ({
                                    ...rev,
                                    columnHeaders: { ...colHeaders, totalPrice: e.target.value },
                                  }))
                                }
                                title="Click to edit column name"
                                className="w-full text-right font-bold text-xs text-[#D98A00] bg-transparent hover:bg-amber-50/70 focus:bg-amber-50 focus:ring-1 focus:ring-[#E59A00] rounded px-1 py-1 outline-none"
                              />
                            </th>
                          </tr>
                        </thead>

                        <tbody className="divide-y divide-slate-200 text-xs">
                          {hierarchy.map((majorGroup, majorIdx) => {
                            const headingLetter = String.fromCharCode(65 + (majorIdx % 26));
                            return (
                              <React.Fragment key={majorGroup.majorId}>
                                <tr className="bg-[#FFF9EB]">
                                  <td className="py-2 px-2.5 border-r border-slate-200 text-center">
                                    <span className="inline-flex items-center justify-center px-2.5 py-0.5 rounded bg-[#FCEAC2] text-[#B87400] font-extrabold text-xs">
                                      {headingLetter}
                                    </span>
                                  </td>
                                  <td colSpan={6} className="py-1.5 px-3 border-r border-slate-200">
                                    <div className="flex items-center justify-between gap-2">
                                      <input
                                        type="text"
                                        value={majorGroup.majorTitle}
                                        onChange={(e) =>
                                          handleRenameHeading(
                                            majorGroup.majorId,
                                            majorGroup.majorTitle,
                                            e.target.value
                                          )
                                        }
                                        placeholder="Enter heading title..."
                                        className="flex-1 h-8 px-2.5 text-xs font-bold text-slate-900 placeholder:text-slate-400 bg-white/90 border border-slate-200/80 focus:border-[#E59A00] rounded-md outline-none"
                                      />
                                      <div className="flex items-center gap-1.5 shrink-0">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleAddSubHeadingToMajor(
                                              majorGroup.majorId,
                                              majorGroup.majorTitle
                                            )
                                          }
                                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#E8ECF8] hover:bg-[#dce2f5] text-[#3D428B] font-bold text-[11px] transition-colors cursor-pointer"
                                        >
                                          <Plus className="w-3 h-3" />
                                          <span>Add Sub-Heading</span>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleDeleteMajorHeading(majorGroup.majorId)
                                          }
                                          title="Delete Heading"
                                          className="p-1.5 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-600 transition-colors cursor-pointer"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    </div>
                                  </td>
                                  <td className="py-2 px-3 text-right font-mono font-extrabold text-[#B87400] tabular-nums">
                                    {formatINR(majorGroup.majorTotal)}
                                  </td>
                                </tr>

                                {majorGroup.subSections.map((sub, subIdx) => {
                                  const subCode = `${headingLetter}.${subIdx + 1}`;
                                  return (
                                    <React.Fragment key={sub.subId}>
                                      <tr className="bg-white">
                                        <td className="py-2 px-2.5 border-r border-slate-200 text-center">
                                          <span className="inline-flex items-center justify-center px-2 py-0.5 rounded bg-[#EEF0F8] text-[#3D428B] font-bold text-[11px]">
                                            {subCode}
                                          </span>
                                        </td>
                                        <td
                                          colSpan={6}
                                          className="py-1.5 px-3 border-r border-slate-200"
                                        >
                                          <div className="flex items-center justify-between gap-2">
                                            <input
                                              type="text"
                                              value={sub.subTitle}
                                              onChange={(e) =>
                                                handleRenameSubHeading(
                                                  majorGroup.majorId,
                                                  sub.subId,
                                                  sub.subTitle,
                                                  e.target.value
                                                )
                                              }
                                              placeholder="Enter sub-heading (Level 1) title..."
                                              className="flex-1 h-8 px-2.5 text-xs font-semibold text-slate-800 placeholder:text-slate-400 bg-slate-50/70 focus:bg-white border border-slate-200/70 focus:border-[#3D428B] rounded-md outline-none"
                                            />
                                            <div className="flex items-center gap-1.5 shrink-0">
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  handleAddSubHeadingToMajor(
                                                    majorGroup.majorId,
                                                    majorGroup.majorTitle
                                                  )
                                                }
                                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#E8ECF8] hover:bg-[#dce2f5] text-[#3D428B] font-bold text-[11px] transition-colors cursor-pointer"
                                              >
                                                <Plus className="w-3 h-3" />
                                                <span>Sub-Headings</span>
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  handleAddRowToSubSection(
                                                    majorGroup.majorId,
                                                    majorGroup.majorTitle,
                                                    sub.subId,
                                                    sub.subTitle
                                                  )
                                                }
                                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#FCEAC2] hover:bg-[#f7df9f] text-[#9A6700] font-bold text-[11px] transition-colors cursor-pointer"
                                              >
                                                <Plus className="w-3 h-3" />
                                                <span>Add Rows</span>
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => handleDeleteSubHeading(sub.subId)}
                                                title="Delete Sub-Heading"
                                                className="p-1.5 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-600 transition-colors cursor-pointer"
                                              >
                                                <Trash2 className="w-3.5 h-3.5" />
                                              </button>
                                            </div>
                                          </div>
                                        </td>
                                        <td className="py-2 px-3 text-right font-mono font-bold text-slate-800 tabular-nums">
                                          {formatINR(sub.subTotal)}
                                        </td>
                                      </tr>

                                      {sub.items.map((item, rowIdx) => (
                                        <BoqLineItemRow
                                          key={item.id}
                                          item={item}
                                          rowIndex={rowIdx}
                                          catalog={catalogItems}
                                          onUpdateItem={handleUpdateSheetItem}
                                          onDeleteItem={handleDeleteSheetItem}
                                        />
                                      ))}
                                    </React.Fragment>
                                  );
                                })}
                              </React.Fragment>
                            );
                          })}

                          <tr className="bg-white">
                            <td className="py-2.5 px-2.5 border-r border-slate-200" />
                            <td colSpan={7} className="py-2.5 px-3">
                              <button
                                type="button"
                                onClick={handleAddMajorHeading}
                                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#D98A00] hover:text-[#b37000] transition-colors cursor-pointer"
                              >
                                <FolderPlus className="w-4 h-4" />
                                <span>Add Heading</span>
                              </button>
                            </td>
                          </tr>
                        </tbody>

                        <tfoot>
                          <tr className="bg-white border-t-2 border-slate-300">
                            <td className="py-3 px-2.5 border-r border-slate-200 text-center font-extrabold text-xs text-[#D98A00]">
                              I
                            </td>
                            <td
                              colSpan={6}
                              className="py-3 px-4 border-r border-slate-200 font-extrabold text-xs sm:text-sm text-[#D98A00]"
                            >
                              Total Project Execution Cost : &ldquo;I&rdquo;
                            </td>
                            <td className="py-3 px-3 text-right font-mono font-extrabold text-xs sm:text-sm text-[#D98A00] tabular-nums">
                              {formatINR(grandTotal)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
                </>
              )}
            </div>
          );
        })()}

        {/* ==================================================================
            LAYER 3A: SEGREGATE VIEW (INCREASE / DECREASE DELTA ANALYSIS)
        ================================================================== */}
        {activeLayer === 'SEGREGATE' && activeProject && (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6 shadow-2xs">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                  <button
                    type="button"
                    onClick={() => setActiveLayer('BOQ_LIST')}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-[#3D428B] mb-1.5 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to {activeProject.name} BOQ List</span>
                  </button>
                  <div className="flex items-center gap-2.5">
                    <span className="p-2 rounded-xl bg-[#D07A1E]/15 text-[#D07A1E]">
                      <GitCompareArrows className="w-5 h-5" />
                    </span>
                    <div>
                      <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
                        Segregate Analysis — Increase / Decrease Deltas
                      </h1>
                      <p className="text-xs text-slate-500">
                        Isolates exact quantity additions (<strong className="text-emerald-700">+Qty</strong>), reductions (<strong className="text-rose-700">-Qty</strong>), rate revisions, and new items compared against <strong>{mainRevision?.name}</strong>.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="flex items-center gap-2 bg-[#F8F9FA] border border-slate-200 rounded-xl px-3 py-1.5">
                    <span className="text-[11px] font-bold text-slate-500">Compare:</span>
                    <span className="text-xs font-extrabold text-slate-900">
                      {mainRevision?.name}
                    </span>
                    <span className="text-xs text-slate-400">vs</span>
                    <select
                      value={activeRevision?.id || ''}
                      onChange={(e) => setSelectedRevisionId(e.target.value)}
                      className="text-xs font-extrabold text-[#D07A1E] bg-transparent outline-none cursor-pointer"
                    >
                      {activeProject.revisions.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={() => openConsolidateView(activeRevision?.id)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#111315] hover:bg-slate-800 text-white text-xs font-bold transition-colors cursor-pointer"
                  >
                    <Sigma className="w-4 h-4 text-[#D4A017]" />
                    <span>Switch to Consolidate</span>
                  </button>
                </div>
              </div>
            </div>

            {(() => {
              const mainTotal = calcRevisionTotal(mainRevision);
              const revTotal = calcRevisionTotal(activeRevision);
              const netDelta = revTotal - mainTotal;
              const increasedCount = comparisonRows.filter(
                (r) => r.status === 'INCREASED' || r.status === 'NEW'
              ).length;
              const decreasedCount = comparisonRows.filter(
                (r) => r.status === 'DECREASED'
              ).length;

              return (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="bg-white rounded-2xl border border-slate-200/80 p-4">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      {mainRevision?.name} Baseline
                    </div>
                    <div className="text-xl font-extrabold text-slate-900 mt-1 tabular-nums">
                      ₹ {formatINR(mainTotal)}
                    </div>
                  </div>
                  <div className="bg-white rounded-2xl border border-slate-200/80 p-4">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Additions / New Items
                    </div>
                    <div className="text-xl font-extrabold text-emerald-700 mt-1 flex items-center gap-1.5">
                      <ArrowUpRight className="w-5 h-5" />
                      <span>{increasedCount} items increased</span>
                    </div>
                  </div>
                  <div className="bg-white rounded-2xl border border-slate-200/80 p-4">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Reductions / Deductions
                    </div>
                    <div className="text-xl font-extrabold text-rose-700 mt-1 flex items-center gap-1.5">
                      <ArrowDownRight className="w-5 h-5" />
                      <span>{decreasedCount} items decreased</span>
                    </div>
                  </div>
                  <div className="bg-white rounded-2xl border border-slate-200/80 p-4">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Net Cost Difference ({activeRevision?.name})
                    </div>
                    <div
                      className={`text-xl font-extrabold mt-1 tabular-nums ${
                        netDelta >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {netDelta >= 0 ? '+' : ''}₹ {formatINR(netDelta)}
                    </div>
                  </div>
                </div>
              );
            })()}

            <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 mr-2">
                  <Filter className="w-3.5 h-3.5" /> Filter Deltas:
                </span>
                {(
                  [
                    { id: 'ALL', label: 'All Changes' },
                    { id: 'INCREASED', label: 'Increased (+)' },
                    { id: 'DECREASED', label: 'Decreased (-)' },
                    { id: 'NEW', label: 'Newly Added' },
                    { id: 'RATE_CHANGED', label: 'Rate Changed' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSegregateFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      segregateFilter === tab.id
                        ? 'bg-[#3D428B] text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showUnchangedInSegregate}
                  onChange={(e) => setShowUnchangedInSegregate(e.target.checked)}
                  className="rounded border-slate-300 text-[#3D428B]"
                />
                <span>Show unchanged items</span>
              </label>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#111315] text-white text-[10px] font-bold uppercase tracking-wider">
                      <th className="py-3.5 px-4 w-16">Sr. No.</th>
                      <th className="py-3.5 px-4 min-w-[220px]">Item &amp; Technical Description</th>
                      <th className="py-3.5 px-4">Change Type</th>
                      <th className="py-3.5 px-4 text-right">Main BOQ Qty</th>
                      <th className="py-3.5 px-4 text-right bg-[#D07A1E]/25 text-[#F5B041]">
                        Segregated Qty (+/-)
                      </th>
                      <th className="py-3.5 px-4 text-right">Main Rate (₹)</th>
                      <th className="py-3.5 px-4 text-right bg-[#D07A1E]/25 text-[#F5B041]">
                        Rate Diff (+/-)
                      </th>
                      <th className="py-3.5 px-4 text-right">Net Amount Diff (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {filteredSegregateRows.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-12 text-center text-slate-400">
                          No quantity or rate differences found between {mainRevision?.name} and{' '}
                          {activeRevision?.name} for the selected filter.
                        </td>
                      </tr>
                    ) : (
                      filteredSegregateRows.map((row, idx) => {
                        const prevRow = idx > 0 ? filteredSegregateRows[idx - 1] : null;
                        const majorHeading = (row.majorCategory || '').trim();
                        const subHeading = (row.subSection || '').trim();
                        const showMajorBanner =
                          majorHeading !== '' &&
                          (!prevRow || (prevRow.majorCategory || '').trim() !== majorHeading);
                        const showSubBanner =
                          subHeading !== '' &&
                          (showMajorBanner ||
                            !prevRow ||
                            (prevRow.subSection || '').trim() !== subHeading);

                        return (
                          <React.Fragment key={row.id}>
                            {showMajorBanner && (
                              <tr className="bg-[#FFF8E7] border-y border-[#E59A00]/30">
                                <td
                                  colSpan={8}
                                  className="py-2.5 px-4 text-xs font-extrabold uppercase tracking-wider text-[#9A6700]"
                                >
                                  {majorHeading}
                                </td>
                              </tr>
                            )}
                            {showSubBanner && (
                              <tr className="bg-slate-100/90 border-b border-slate-200">
                                <td
                                  colSpan={8}
                                  className="py-2 px-4 text-[11px] font-bold text-slate-800"
                                >
                                  {subHeading}
                                </td>
                              </tr>
                            )}
                            <tr className="hover:bg-slate-50/90 transition-colors">
                              <td className="py-3.5 px-4 font-bold text-slate-500 tabular-nums">
                                {row.srNo}
                              </td>
                              <td className="py-3.5 px-4">
                                <div className="font-bold text-slate-900">{row.itemName}</div>
                                <div className="text-[11px] text-slate-500 line-clamp-1">
                                  {row.specification}
                                </div>
                                <div className="text-[10px] text-slate-400 mt-0.5">{row.brand}</div>
                              </td>
                              <td className="py-3.5 px-4">
                                {row.status === 'NEW' && (
                                  <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-indigo-100 text-[#3D428B]">
                                    NEW ITEM
                                  </span>
                                )}
                                {row.status === 'INCREASED' && (
                                  <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-emerald-100 text-emerald-800">
                                    INCREASED (+)
                                  </span>
                                )}
                                {row.status === 'DECREASED' && (
                                  <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-rose-100 text-rose-800">
                                    DECREASED (-)
                                  </span>
                                )}
                                {row.status === 'RATE_CHANGED' && (
                                  <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-amber-100 text-amber-800">
                                    RATE REVISED
                                  </span>
                                )}
                                {row.status === 'UNCHANGED' && (
                                  <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-500">
                                    UNCHANGED
                                  </span>
                                )}
                              </td>
                              <td className="py-3.5 px-4 text-right font-semibold text-slate-600 tabular-nums">
                                {row.status === 'NEW' ? '0' : formatQty(row.mainQty)} {row.unit}
                              </td>
                              <td className="py-3.5 px-4 text-right font-extrabold tabular-nums bg-amber-50/40">
                                {row.qtyDelta > 0 ? (
                                  <span className="text-emerald-700">
                                    +{formatQty(row.qtyDelta)} {row.unit}
                                  </span>
                                ) : row.qtyDelta < 0 ? (
                                  <span className="text-rose-700">
                                    {formatQty(row.qtyDelta)} {row.unit}
                                  </span>
                                ) : (
                                  <span className="text-slate-400">0 {row.unit}</span>
                                )}
                              </td>
                              <td className="py-3.5 px-4 text-right text-slate-600 tabular-nums">
                                {row.status === 'NEW' ? '—' : `₹ ${formatINR(row.mainRate)}`}
                              </td>
                              <td className="py-3.5 px-4 text-right font-extrabold tabular-nums bg-amber-50/40">
                                {row.status === 'NEW' ? (
                                  <span className="text-[#3D428B]">₹ {formatINR(row.revRate)}</span>
                                ) : row.rateDelta > 0 ? (
                                  <span className="text-emerald-700">
                                    +₹ {formatINR(row.rateDelta)}
                                  </span>
                                ) : row.rateDelta < 0 ? (
                                  <span className="text-rose-700">
                                    -₹ {formatINR(Math.abs(row.rateDelta))}
                                  </span>
                                ) : (
                                  <span className="text-slate-400">₹ 0.00</span>
                                )}
                              </td>
                              <td className="py-3.5 px-4 text-right font-extrabold tabular-nums">
                                <span
                                  className={
                                    row.amountDelta > 0
                                      ? 'text-emerald-700'
                                      : row.amountDelta < 0
                                      ? 'text-rose-700'
                                      : 'text-slate-500'
                                  }
                                >
                                  {row.amountDelta > 0 ? '+' : ''}₹ {formatINR(row.amountDelta)}
                                </span>
                              </td>
                            </tr>
                          </React.Fragment>
                        );
                      })
                    )}
                  </tbody>
                  <tfoot>
                    <tr className="bg-[#F8F9FA] border-t-2 border-slate-300">
                      <td
                        colSpan={7}
                        className="py-4 px-4 text-right text-xs font-extrabold uppercase tracking-wider text-slate-700"
                      >
                        Total Net Variance ({activeRevision?.name} vs {mainRevision?.name})
                      </td>
                      <td className="py-4 px-4 text-right text-base font-extrabold text-[#D07A1E] tabular-nums">
                        {(() => {
                          const totalDelta =
                            calcRevisionTotal(activeRevision) - calcRevisionTotal(mainRevision);
                          return `${totalDelta >= 0 ? '+' : ''}₹ ${formatINR(totalDelta)}`;
                        })()}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ==================================================================
            LAYER 3B: CONSOLIDATE VIEW (FINAL MERGED QUANTITIES & TOTALS)
        ================================================================== */}
        {activeLayer === 'CONSOLIDATE' && activeProject && (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6 shadow-2xs">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                  <button
                    type="button"
                    onClick={() => setActiveLayer('BOQ_LIST')}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-[#3D428B] mb-1.5 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to {activeProject.name} BOQ List</span>
                  </button>
                  <div className="flex items-center gap-2.5">
                    <span className="p-2 rounded-xl bg-[#111315] text-[#D4A017]">
                      <Sigma className="w-5 h-5" />
                    </span>
                    <div>
                      <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
                        Consolidate Statement — Final Merged BOQ ({activeRevision?.name})
                      </h1>
                      <p className="text-xs text-slate-500">
                        Shows the final consolidated quantities &amp; totals after applying all increases/decreases to{' '}
                        <strong>{mainRevision?.name}</strong> (e.g., 10 + 5 = 15).
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="flex items-center gap-2 bg-[#F8F9FA] border border-slate-200 rounded-xl px-3 py-1.5">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400" />
                    <span className="text-[11px] font-bold text-slate-500">Target Revision:</span>
                    <select
                      value={activeRevision?.id || ''}
                      onChange={(e) => setSelectedRevisionId(e.target.value)}
                      className="text-xs font-extrabold text-[#3D428B] bg-transparent outline-none cursor-pointer"
                    >
                      {activeProject.revisions.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={() => openSegregateView(activeRevision?.id)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#D07A1E] hover:bg-[#b86917] text-white text-xs font-bold transition-colors cursor-pointer"
                  >
                    <GitCompareArrows className="w-4 h-4" />
                    <span>Switch to Segregate</span>
                  </button>
                </div>
              </div>
            </div>

            {(() => {
              const mainTotal = calcRevisionTotal(mainRevision);
              const consolidatedTotal = calcRevisionTotal(activeRevision);
              const netDiff = consolidatedTotal - mainTotal;
              return (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="bg-white rounded-2xl border border-slate-200/80 p-5">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Original {mainRevision?.name} Total
                    </div>
                    <div className="text-2xl font-extrabold text-slate-700 mt-1 tabular-nums">
                      ₹ {formatINR(mainTotal)}
                    </div>
                    <div className="text-xs text-slate-400 mt-1">
                      {mainRevision?.items.length} baseline work items
                    </div>
                  </div>
                  <div className="bg-white rounded-2xl border border-slate-200/80 p-5">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Net Adjustment Applied
                    </div>
                    <div
                      className={`text-2xl font-extrabold mt-1 tabular-nums ${
                        netDiff >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {netDiff >= 0 ? '+' : ''}₹ {formatINR(netDiff)}
                    </div>
                    <div className="text-xs text-slate-400 mt-1">
                      Merged into {activeRevision?.name}
                    </div>
                  </div>
                  <div className="bg-[#3D428B] text-white rounded-2xl p-5 shadow-md">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-200">
                      Final Consolidated Total ({activeRevision?.name})
                    </div>
                    <div className="text-2xl font-extrabold mt-1 tabular-nums text-[#D4A017]">
                      ₹ {formatINR(consolidatedTotal)}
                    </div>
                    <div className="text-xs text-indigo-200 mt-1">
                      {activeRevision?.items.length} total consolidated items
                    </div>
                  </div>
                </div>
              );
            })()}

            <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#3D428B] text-white text-[10px] font-bold uppercase tracking-wider">
                      <th className="py-3.5 px-4 w-16">Sr. No.</th>
                      <th className="py-3.5 px-4 min-w-[230px]">Item &amp; Technical Specification</th>
                      <th className="py-3.5 px-4">Manufacturer / Standard</th>
                      <th className="py-3.5 px-4 text-right">Baseline Qty ({mainRevision?.name})</th>
                      <th className="py-3.5 px-4 text-right bg-indigo-950/40 text-[#D4A017]">
                        Final Consolidated Qty
                      </th>
                      <th className="py-3.5 px-3 text-center">Unit</th>
                      <th className="py-3.5 px-4 text-right">Final Rate (₹)</th>
                      <th className="py-3.5 px-4 text-right">Consolidated Amount (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {comparisonRows.map((row, idx) => {
                      const prevRow = idx > 0 ? comparisonRows[idx - 1] : null;
                      const majorHeading = (row.majorCategory || '').trim();
                      const subHeading = (row.subSection || '').trim();
                      const showMajorBanner =
                        majorHeading !== '' &&
                        (!prevRow || (prevRow.majorCategory || '').trim() !== majorHeading);
                      const showSubBanner =
                        subHeading !== '' &&
                        (showMajorBanner ||
                          !prevRow ||
                          (prevRow.subSection || '').trim() !== subHeading);

                      return (
                        <React.Fragment key={row.id}>
                          {showMajorBanner && (
                            <tr className="bg-[#EEF0F8] border-y border-[#3D428B]/20">
                              <td
                                colSpan={8}
                                className="py-2.5 px-4 text-xs font-extrabold uppercase tracking-wider text-[#3D428B]"
                              >
                                {majorHeading}
                              </td>
                            </tr>
                          )}
                          {showSubBanner && (
                            <tr className="bg-slate-100/90 border-b border-slate-200">
                              <td
                                colSpan={8}
                                className="py-2 px-4 text-[11px] font-bold text-slate-800"
                              >
                                {subHeading}
                              </td>
                            </tr>
                          )}
                          <tr className="hover:bg-slate-50/90 transition-colors">
                            <td className="py-3.5 px-4 font-bold text-slate-500 tabular-nums">
                              {row.srNo}
                            </td>
                            <td className="py-3.5 px-4">
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-slate-900">{row.itemName}</span>
                                {row.status !== 'UNCHANGED' && (
                                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                                    Revised
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-500 line-clamp-1">
                                {row.specification}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-slate-600">{row.brand}</td>
                            <td className="py-3.5 px-4 text-right text-slate-500 tabular-nums">
                              {row.status === 'NEW' ? '0' : formatQty(row.mainQty)}
                            </td>
                            <td className="py-3.5 px-4 text-right font-extrabold text-[#3D428B] bg-indigo-50/40 tabular-nums">
                              {formatQty(row.revQty)}
                            </td>
                            <td className="py-3.5 px-3 text-center font-semibold text-slate-600">
                              {row.unit}
                            </td>
                            <td className="py-3.5 px-4 text-right font-semibold text-slate-800 tabular-nums">
                              ₹ {formatINR(row.revRate)}
                            </td>
                            <td className="py-3.5 px-4 text-right font-extrabold text-slate-900 tabular-nums">
                              ₹ {formatINR(row.revAmount)}
                            </td>
                          </tr>
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-[#111315] text-white">
                      <td
                        colSpan={7}
                        className="py-4 px-4 text-right text-xs font-extrabold uppercase tracking-wider"
                      >
                        Final Consolidated Grand Total ({activeRevision?.name})
                      </td>
                      <td className="py-4 px-4 text-right text-base font-extrabold text-[#D4A017] tabular-nums">
                        ₹ {formatINR(calcRevisionTotal(activeRevision))}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* MODAL 1: CREATE BOQ WORK PACKAGE ITEM */}
      {isAddModalOpen && (
        <AddBoqItemModal
          key={`${selectedProjectId}-${modalDefaultRevId || 'latest'}`}
          isOpen={isAddModalOpen}
          onClose={() => setIsAddModalOpen(false)}
          projects={displayProjects}
          catalog={catalogItems}
          defaultProjectId={selectedProjectId}
          defaultRevisionId={modalDefaultRevId}
          onSaveItem={handleSaveItemFromModal}
        />
      )}

      {/* MODAL 2: NEW PROJECT BOQ DIALOG */}
      {isNewProjModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[2px] p-4">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-slate-900">Create New Project BOQ</h2>
              <button
                type="button"
                onClick={() => setIsNewProjModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateNewProject} className="space-y-4">
              {studioProjects.length > 0 && (
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                    LINK STUDIO COMMISSION (OPTIONAL)
                  </label>
                  <select
                    value={newProjStudioId}
                    onChange={(e) => {
                      const spId = e.target.value;
                      setNewProjStudioId(spId);
                      const matched = studioProjects.find((sp) => sp.id === spId);
                      if (matched) {
                        setNewProjName(matched.project_name || matched.name || '');
                        setNewProjClient(matched.company_name || matched.client_name || '');
                      }
                    }}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 bg-slate-50 outline-none focus:border-[#3D428B]"
                  >
                    <option value="">Custom Project (Unlinked)</option>
                    {studioProjects.map((sp) => (
                      <option key={sp.id} value={sp.id}>
                        {sp.project_code ? `${sp.project_code} — ` : ''}
                        {sp.project_name || sp.name || sp.id}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                  PROJECT NAME
                </label>
                <input
                  type="text"
                  required
                  value={newProjName}
                  onChange={(e) => setNewProjName(e.target.value)}
                  placeholder="e.g. Zenith Commercial Tower - Structural Steel"
                  className="w-full h-10 px-3.5 rounded-xl border border-slate-200 text-sm outline-none focus:border-[#3D428B]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                  CLIENT NAME
                </label>
                <input
                  type="text"
                  value={newProjClient}
                  onChange={(e) => setNewProjClient(e.target.value)}
                  placeholder="e.g. Zenith Infra Pvt. Ltd."
                  className="w-full h-10 px-3.5 rounded-xl border border-slate-200 text-sm outline-none focus:border-[#3D428B]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                  SITE LOCATION
                </label>
                <input
                  type="text"
                  value={newProjLocation}
                  onChange={(e) => setNewProjLocation(e.target.value)}
                  placeholder="e.g. Navi Mumbai, MH"
                  className="w-full h-10 px-3.5 rounded-xl border border-slate-200 text-sm outline-none focus:border-[#3D428B]"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsNewProjModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 border border-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-[#3D428B] hover:bg-[#313573] cursor-pointer"
                >
                  Create Project BOQ
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: EDIT PROJECT DETAILS */}
      {editingProject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[2px] p-4">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-slate-900">Edit Project Details</h2>
              <button
                type="button"
                onClick={() => setEditingProject(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEditedProject} className="space-y-3.5">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                  PROJECT NAME
                </label>
                <input
                  type="text"
                  required
                  value={editingProject.name}
                  onChange={(e) =>
                    setEditingProject((prev) => (prev ? { ...prev, name: e.target.value } : null))
                  }
                  className="w-full h-10 px-3.5 rounded-xl border border-slate-200 text-sm outline-none focus:border-[#3D428B]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                  CLIENT NAME
                </label>
                <input
                  type="text"
                  value={editingProject.client}
                  onChange={(e) =>
                    setEditingProject((prev) => (prev ? { ...prev, client: e.target.value } : null))
                  }
                  className="w-full h-10 px-3.5 rounded-xl border border-slate-200 text-sm outline-none focus:border-[#3D428B]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                    SITE LOCATION
                  </label>
                  <input
                    type="text"
                    value={editingProject.location}
                    onChange={(e) =>
                      setEditingProject((prev) =>
                        prev ? { ...prev, location: e.target.value } : null
                      )
                    }
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 text-sm outline-none focus:border-[#3D428B]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                    DRAWING REF
                  </label>
                  <input
                    type="text"
                    value={editingProject.drawingRef}
                    onChange={(e) =>
                      setEditingProject((prev) =>
                        prev ? { ...prev, drawingRef: e.target.value } : null
                      )
                    }
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 text-sm outline-none focus:border-[#3D428B]"
                  />
                </div>
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingProject(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 border border-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-[#3D428B] hover:bg-[#313573] cursor-pointer"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: EDIT BOQ REVISION NAME & NOTES */}
      {editingRevision && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[2px] p-4">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-slate-900">Edit BOQ Revision</h2>
              <button
                type="button"
                onClick={() => setEditingRevision(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEditedRevision} className="space-y-3.5">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                  BOQ TITLE / REVISION NAME
                </label>
                <input
                  type="text"
                  required
                  value={editingRevision.name}
                  onChange={(e) =>
                    setEditingRevision((prev) => (prev ? { ...prev, name: e.target.value } : null))
                  }
                  className="w-full h-10 px-3.5 rounded-xl border border-slate-200 text-sm font-bold outline-none focus:border-[#3D428B]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                  REVISION NOTES / DESCRIPTION
                </label>
                <textarea
                  rows={3}
                  value={editingRevision.notes}
                  onChange={(e) =>
                    setEditingRevision((prev) => (prev ? { ...prev, notes: e.target.value } : null))
                  }
                  className="w-full p-3 rounded-xl border border-slate-200 text-sm outline-none focus:border-[#3D428B]"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingRevision(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 border border-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-[#3D428B] hover:bg-[#313573] cursor-pointer"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 5: IMPORT BOQ FILE INTO PROJECT */}
      {isImportModalOpen && activeProject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[2px] p-4">
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl border border-slate-200 p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Import BOQ into {activeProject.code}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Upload a CSV or exported Excel (.xls) BOQ sheet to import line items
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsImportModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleConfirmImport} className="space-y-4">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                  IMPORT DESTINATION
                </label>
                <select
                  value={importTargetRevId}
                  onChange={(e) => setImportTargetRevId(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs font-bold text-slate-800 outline-none focus:border-[#3D428B]"
                >
                  <option value="NEW_REV">
                    Create New Revision (BOQ R{activeProject.revisions.length})
                  </option>
                  {activeProject.revisions.map((rev) => (
                    <option key={rev.id} value={rev.id}>
                      Append to {rev.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                  SELECT FILE (.CSV OR .XLS)
                </label>
                <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 hover:border-[#3D428B] rounded-xl p-5 cursor-pointer bg-slate-50/60 transition-colors">
                  <FileSpreadsheet className="w-7 h-7 text-[#3D428B] mb-1.5" />
                  <span className="text-xs font-bold text-slate-800">
                    {importFileName || 'Click to choose a .csv or .xls BOQ file'}
                  </span>
                  <span className="text-[11px] text-slate-400 mt-0.5">
                    Columns: Sr. No., Item Description, Specifications, Brand, Qty, Unit, Rate
                  </span>
                  <input
                    type="file"
                    accept=".csv,.xls,.txt"
                    onChange={handleImportFileChange}
                    className="hidden"
                  />
                </label>
              </div>
              {importParsedItems.length > 0 && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-900">
                  Ready to import <strong>{importParsedItems.length}</strong> BOQ line items.
                </div>
              )}
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsImportModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 border border-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={importParsedItems.length === 0}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-[#3D428B] hover:bg-[#313573] disabled:opacity-40 cursor-pointer"
                >
                  Import Items ({importParsedItems.length})
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TOAST NOTIFICATION */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 bg-[#111315] text-white px-4 py-3 rounded-xl shadow-xl text-xs font-semibold border border-slate-700">
          <CheckCircle2 className="w-4 h-4 text-[#D4A017] shrink-0" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
