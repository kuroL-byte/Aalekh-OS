import assert from 'node:assert/strict';
import fs from 'node:fs';
import Module from 'node:module';
import path from 'node:path';
import zlib from 'node:zlib';
import ts from 'typescript';
import * as XLSX from 'xlsx';

const ROOT = process.cwd();

function loadTs(relPath, extraMocks = {}) {
  const fullPath = path.resolve(ROOT, relPath);
  const src = fs.readFileSync(fullPath, 'utf8');
  const transpiled = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
      resolveJsonModule: true,
    },
  }).outputText;

  const mod = new Module(fullPath);
  mod.filename = fullPath;
  mod.paths = Module._nodeModulePaths(path.dirname(fullPath));
  const origRequire = mod.require.bind(mod);
  mod.require = (id) => (id in extraMocks ? extraMocks[id] : origRequire(id));
  mod._compile(transpiled, fullPath);
  return mod.exports;
}

const arcCatalogPublicRaw = JSON.parse(
  fs.readFileSync(path.resolve(ROOT, 'lib/site/arcCatalogPublic.json'), 'utf8')
);
const arcCatalogPublic = loadTs('lib/site/arcCatalogPublic.ts', {
  './arcCatalogPublic.json': arcCatalogPublicRaw,
});
const arcRateRaw = JSON.parse(
  fs.readFileSync(path.resolve(ROOT, 'lib/site/arcRateData.json'), 'utf8')
);
const arcCatalog = loadTs('lib/site/arcRateCatalog.ts', {
  './arcRateData.json': arcRateRaw,
  './arcCatalogPublic': arcCatalogPublic,
});
const boqSecurity = loadTs('lib/site/boqPricingSecurity.ts');
const boqUtils = loadTs('lib/site/boqUtils.ts');
const pdfBoqParser = loadTs('lib/site/pdfBoqParser.ts', {
  '@/lib/site/boqUtils': boqUtils,
});

console.log('Running BOQ & ARC Schedule Verification Suite...');

// Suite 1: Canonical 71-Item Croda ARC Schedule & Resource Integrity
assert.equal(arcCatalog.ARC_SCHEDULE_ITEMS.length, 71, 'Must have all 71 ARC Schedule items');
assert.equal(arcCatalog.ARC_RESOURCE_RATES.length, 512, 'Must have all 512 Resource Rates');

const expectedSamples = [
  ['B-01', 410],
  ['E-01', 2070],
  ['K-01', 2150],
  ['L-20', 46000],
  ['M-01', 66200],
  ['N-01', 87],
  ['S-80', 1760],
];

for (const [code, expectedRate] of expectedSamples) {
  const found = arcCatalog.ARC_SCHEDULE_ITEMS.find((i) => i.itemCode === code);
  assert.ok(found, `Missing ARC item ${code}`);
  assert.ok(found.specification.length > 20, `Missing spec on ${code}`);
  assert.equal(found.arcRate, expectedRate, `Unexpected rate for ${code}`);
}

for (const item of arcCatalog.ARC_SCHEDULE_ITEMS) {
  const computed = arcCatalog.roundArcRate(item.grossSum + item.overheads + item.profit);
  assert.equal(
    computed,
    item.arcRate,
    `Official rounding mismatch on ${item.itemCode}: expected ${item.arcRate}, got ${computed}`
  );
}
console.log('✓ Suite 1 PASS: All 71 ARC items, specs & official rounding verified');

// Suite 2: Official Loading Basis Formula Verification
const e01Item = arcCatalog.ARC_SCHEDULE_ITEMS.find((i) => i.itemCode === 'E-01');
const e01Calc = arcCatalog.calculateArcBuiltUpRate({
  rawMaterial: e01Item.materialCost,
  rawLabour: e01Item.labourCost,
  rawEquipment: e01Item.equipmentCost,
  extraWastage: e01Item.wastageMaterial,
  extraFreight: e01Item.materialLoading,
  itemCode: 'E-01',
});
assert.equal(e01Calc.arcRate, 2070, 'E-01 with 10% profit must compute to ₹2070');

const b01Calc = arcCatalog.calculateArcBuiltUpRate({
  rawMaterial: 0,
  rawLabour: 156,
  rawEquipment: 54,
});
assert.equal(b01Calc.arcRate, 410, 'B-01 with 42% labour + 5%/15% equip + 15% OH + 18% profit must compute to ₹410');

const m01Item = arcCatalog.ARC_SCHEDULE_ITEMS.find((i) => i.itemCode === 'M-01');
const m01Calc = arcCatalog.calculateArcBuiltUpRate({
  rawMaterial: m01Item.materialCost,
  rawLabour: m01Item.labourCost,
  rawEquipment: m01Item.equipmentCost,
  extraWastage: m01Item.wastageMaterial,
  extraFreight: m01Item.materialLoading,
  itemCode: 'M-01',
});
assert.equal(m01Calc.arcRate, 66200, 'M-01 must compute to ₹66200');
console.log('✓ Suite 2 PASS: Croda Loading Basis build-up formula verified');

// Suite 3: Smart 2-Letter, Code, Initials & Word Search
const entries = arcCatalog.buildArcBoqCatalogEntries();

const byCode = arcCatalog.searchBoqCatalogSmart(entries, 'k01');
assert.equal(byCode[0].itemCode, 'K-01', 'Code query k01 must rank K-01 first');

const byInitials = arcCatalog.searchBoqCatalogSmart(entries, 'dfc');
assert.equal(byInitials[0].itemCode, 'B-01', 'Initials dfc must match Dismantling false ceiling (B-01)');

const byTwoCharPrefix = arcCatalog.searchBoqCatalogSmart(entries, 'wp');
assert.ok(
  byTwoCharPrefix.some((e) => e.itemCode === 'E-19' || e.itemCode === 'F-01'),
  '2-letter query "wp" must find Wall putty / Waterproofing'
);

const byGlassInitials = arcCatalog.searchBoqCatalogSmart(entries, 'tgp');
assert.equal(byGlassInitials[0].itemCode, 'K-09', 'Initials tgp must rank Toughened glass partition (K-09)');
console.log('✓ Suite 3 PASS: Smart 2-letter, code & initials catalog search verified');

// Suite 4: Scoped BOQ Comparison (Segregate Duplicate Items Fix)
const mainRev = {
  id: 'r1',
  name: 'Main',
  items: [
    {
      id: '1',
      srNo: '1',
      majorCategory: 'A. GROUND FLOOR',
      subSection: '1. PLASTERING',
      itemName: 'Wall putty 2 coats',
      specification: 'Birla White',
      brand: 'Birla',
      qty: 100,
      unit: 'm2',
      rate: 230,
    },
    {
      id: '2',
      srNo: '2',
      majorCategory: 'B. FIRST FLOOR',
      subSection: '1. PLASTERING',
      itemName: 'Wall putty 2 coats',
      specification: 'Birla White',
      brand: 'Birla',
      qty: 200,
      unit: 'm2',
      rate: 230,
    },
  ],
};
const targetRev = {
  id: 'r2',
  name: 'R1',
  items: [
    {
      ...mainRev.items[0],
      qty: 125,
    },
    {
      ...mainRev.items[1],
      qty: 180,
    },
  ],
};
const cmpRows = boqUtils.computeScopedBoqComparison(mainRev, targetRev);
assert.equal(cmpRows.length, 2, 'Duplicate item names in different sections must not collide');
assert.equal(cmpRows[0].status, 'INCREASED');
assert.equal(cmpRows[1].status, 'DECREASED');
console.log('✓ Suite 4 PASS: Scoped BOQ Segregate/Consolidate comparison verified');

// Suite 5: Genuine .xlsx Export & Re-Import Round-Trip
const sampleWorkbook = boqUtils.buildBoqXlsxWorkbook({
  projectName: 'Croda India',
  projectCode: 'CRD-01',
  revisionName: 'BOQ R2',
  sectionTitle: 'i. Execution Cost',
  scopeOfWork: 'Civil & Interior Works',
  columnHeaders: {
    srNo: 'Sr. No.',
    itemDescription: 'Item Description',
    specifications: 'Specifications',
    brand: 'Manufacturer/ Brand',
    qty: 'Qty.',
    unit: 'Unit',
    unitPrice: 'Unit Price (₹)',
    totalPrice: 'Total Price (₹)',
  },
  hierarchy: [
    {
      majorTitle: 'B. DISMANTLING, DEMOLITION & ALTERATIONS',
      subSections: [
        {
          subTitle: '1. FALSE CEILING',
          items: [
            {
              id: 'x1',
              srNo: '1.01',
              itemCode: 'B-01',
              majorCategory: 'B. DISMANTLING, DEMOLITION & ALTERATIONS',
              subSection: '1. FALSE CEILING',
              itemName: 'Dismantling false ceiling incl. framework',
              specification: 'Dismantling gypsum / grid / POP false ceiling with framework',
              brand: 'Croda Approved / Standard',
              qty: 25,
              unit: 'm2',
              rate: 410,
            },
          ],
        },
      ],
    },
  ],
  grandTotal: 10250,
});
const xlsxBuf = XLSX.write(sampleWorkbook, { type: 'buffer', bookType: 'xlsx' });
const reimported = boqUtils.parseBoqSpreadsheetInput(xlsxBuf, 'Croda_BOQ_R2.xlsx');
assert.equal(reimported.length, 1, 'XLSX round-trip must re-import 1 BOQ line item');
assert.equal(reimported[0].itemCode, 'B-01');
assert.equal(reimported[0].qty, 25);
assert.equal(reimported[0].unit, 'm2');
assert.equal(reimported[0].rate, 410);
console.log('✓ Suite 5 PASS: Genuine .xlsx export & re-import round-trip verified');

// Suite 6: Direct Excel Workbook Ingestion Check (if present in brain artifacts)
const rowMatch = arcCatalog.matchBoqRowToArcItem({
  itemName: 'Dismantling false ceiling incl. framework',
  unit: 'm2',
});
assert.equal(rowMatch.arcItem?.itemCode, 'B-01');
assert.equal(rowMatch.arcItem?.arcRate, 410);
assert.ok(boqUtils.BOQ_UNITS.includes('m2') && boqUtils.BOQ_UNITS.includes('each') && boqUtils.BOQ_UNITS.includes('Point'));
console.log('✓ Suite 6 PASS: ARC batch matcher & standard unit support verified');

// Suite 7: Multi-sheet Excel Workbook Discovery & Tab Selection
const multiWb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(
  multiWb,
  XLSX.utils.aoa_to_sheet([['Summary Sheet'], ['Total', 50000]]),
  'Summary'
);
XLSX.utils.book_append_sheet(
  multiWb,
  XLSX.utils.aoa_to_sheet([
    ['Sr. No.', 'Item Code', 'Item Description', 'Specifications', 'Brand', 'Qty', 'Unit', 'Rate'],
    ['1', 'E-01', 'Point wiring for light & fan', 'FR-LSH copper wire', 'Polycab', 45, 'Point', 1150],
  ]),
  'Electrical Works'
);
const multiXlsxBuf = XLSX.write(multiWb, { type: 'buffer', bookType: 'xlsx' });
const detectedSheets = boqUtils.listBoqSpreadsheetSheets(multiXlsxBuf);
assert.deepEqual(detectedSheets, ['Summary', 'Electrical Works']);
const electricalItems = boqUtils.parseBoqSpreadsheetInput(
  multiXlsxBuf,
  'MultiTab_BOQ.xlsx',
  'Electrical Works'
);
assert.equal(electricalItems.length, 1);
assert.equal(electricalItems[0].itemCode, 'E-01');
assert.equal(electricalItems[0].qty, 45);
assert.equal(electricalItems[0].unit, 'Point');
assert.equal(electricalItems[0].rate, 1150);
console.log('✓ Suite 7 PASS: Multi-sheet Excel tab discovery & selection verified');

// Suite 8: Real FlateDecode PDF Content Stream Extraction & BOQ Table Parsing
const contentStreamText = [
  'BT',
  '/F1 10 Tf',
  '1 0 0 1 40 760 Tm (Sr. No.) Tj',
  '1 0 0 1 100 760 Tm (Item Description) Tj',
  '1 0 0 1 360 760 Tm (Qty) Tj',
  '1 0 0 1 410 760 Tm (Unit) Tj',
  '1 0 0 1 460 760 Tm (Rate) Tj',
  '1 0 0 1 40 740 Tm (A. CIVIL & MASONRY WORKS) Tj',
  '1 0 0 1 40 720 Tm (1) Tj',
  '1 0 0 1 90 720 Tm (B-01) Tj',
  '1 0 0 1 140 720 Tm (Dismantling false ceiling incl. framework) Tj',
  '1 0 0 1 360 720 Tm (120) Tj',
  '1 0 0 1 410 720 Tm (m2) Tj',
  '1 0 0 1 460 720 Tm (410) Tj',
  '1 0 0 1 40 700 Tm (2) Tj',
  '1 0 0 1 140 700 Tm [(Gypsum) -250 (partition work)] TJ',
  '1 0 0 1 360 700 Tm (55.5) Tj',
  '1 0 0 1 410 700 Tm (Sq.m) Tj',
  '1 0 0 1 460 700 Tm (1,850) Tj',
  '1 0 0 1 40 680 Tm (Grand Total: 151875) Tj',
  'ET',
].join('\n');
const compressedStream = zlib.deflateSync(Buffer.from(contentStreamText, 'latin1'));
const fakePdfBuffer = Buffer.concat([
  Buffer.from('%PDF-1.4\n1 0 obj\n<< /Length ' + compressedStream.length + ' /Filter /FlateDecode >>\nstream\n', 'ascii'),
  compressedStream,
  Buffer.from('\nendstream\nendobj\n%%EOF\n', 'ascii'),
]);
const pdfRes = pdfBoqParser.parseBoqFromPdfBuffer(fakePdfBuffer, 'Vendor_Tender_BOQ.pdf');
assert.equal(pdfRes.items.length, 2, 'PDF extractor must parse both BOQ table rows and ignore Grand Total');
assert.equal(pdfRes.items[0].itemCode, 'B-01');
assert.equal(pdfRes.items[0].majorCategory, 'A. CIVIL & MASONRY WORKS');
assert.equal(pdfRes.items[0].itemName, 'Dismantling false ceiling incl. framework');
assert.equal(pdfRes.items[0].qty, 120);
assert.equal(pdfRes.items[0].unit, 'm2');
assert.equal(pdfRes.items[0].rate, 410);
assert.equal(pdfRes.items[1].itemName, 'Gypsum partition work');
assert.equal(pdfRes.items[1].qty, 55.5);
assert.equal(pdfRes.items[1].unit, 'Sq.m');
assert.equal(pdfRes.items[1].rate, 1850);

const aiNorm = pdfBoqParser.normalizeAiExtractedBoqItems([
  { srNo: '1', itemName: 'Brickwork in CM 1:6', qty: '15.5', unit: 'cum', rate: '6,200' },
  { srNo: '', itemName: 'Grand Total', qty: '', unit: '', rate: '96100' },
]);
assert.equal(aiNorm.length, 1);
assert.equal(aiNorm[0].qty, 15.5);
assert.equal(aiNorm[0].rate, 6200);
console.log('✓ Suite 8 PASS: PDF content-stream extraction & AI BOQ normalization verified');

// Suite 9: Public Catalog Price-Free Check, Role Gating, Monthly Passkey, Mutation Guard & Excel Masking
// 9A. Ensure client-safe public ARC catalog contains all 71 items and zero prices
assert.equal(arcCatalogPublic.PUBLIC_ARC_CATALOG_ITEMS.length, 71, 'Public catalog must still expose all 71 items');
for (const pubItem of arcCatalogPublic.PUBLIC_ARC_CATALOG_ITEMS) {
  assert.equal('arcRate' in pubItem, false, `Public catalog item ${pubItem.itemCode} leaked arcRate`);
  assert.equal('materialCost' in pubItem, false, `Public catalog item ${pubItem.itemCode} leaked materialCost`);
}
const pubEntries = arcCatalogPublic.buildPublicArcCatalogEntries();
assert.equal(pubEntries.length, 71);
assert.equal(pubEntries[0].arcRate, undefined);

// 9B. Role gating (CEO, Executive [incl. Anagh/Rohit], Super Admin & Procurement only; Site Engineer / HR / Design excluded)
assert.equal(boqSecurity.isBoqPricingAuthorizedRole({ department: 'ceo', email: 'jayesh@archemist.com' }), true);
assert.equal(boqSecurity.isBoqPricingAuthorizedRole({ department: 'executive', email: 'anagh@archemist.com' }), true);
assert.equal(boqSecurity.isBoqPricingAuthorizedRole({ department: 'exec', full_name: 'Anagh' }), true);
assert.equal(boqSecurity.isBoqPricingAuthorizedRole({ department: 'architectural_design', full_name: 'Anagh' }), true);
assert.equal(boqSecurity.isBoqPricingAuthorizedRole({ department: 'procurement', email: 'proc@archemist.com' }), true);
assert.equal(boqSecurity.isBoqPricingAuthorizedRole({ department: 'site_engineering', email: 'site@archemist.com' }), false);
assert.equal(boqSecurity.isBoqPricingAuthorizedRole({ department: 'hr', email: 'hr@archemist.com' }), false);
assert.equal(boqSecurity.isBoqPricingAuthorizedRole({ department: 'architectural_design' }), false);

assert.equal(boqSecurity.isBoqPasskeyRotatorRole({ department: 'ceo', email: 'jayesh@archemist.com' }), true);
assert.equal(boqSecurity.isBoqPasskeyRotatorRole({ department: 'procurement', email: 'proc@archemist.com' }), false);

// 9C. Monthly Passkey format & rollover change across months
const pkDec = boqSecurity.generateMonthlyBoqPasskeyCode('2026-12', 1, 'salt');
const pkJan = boqSecurity.generateMonthlyBoqPasskeyCode('2027-01', 1, 'salt');
assert.ok(pkDec.startsWith('ARC-2612-'));
assert.ok(pkJan.startsWith('ARC-2701-'));
assert.notEqual(pkDec, pkJan, 'Passkey must rotate across months');

// 9D. Server redaction & write guard (Site Engineer draft rate vs official/ARC protection)
const serverProjects = [
  {
    id: 'p1',
    revisions: [
      {
        id: 'r1',
        name: 'BOQ Main',
        status: 'DRAFT',
        items: [
          {
            id: 'i-official',
            srNo: '1',
            majorCategory: 'A',
            subSection: '1',
            itemName: 'Partition',
            specification: 'Spec',
            brand: 'Gyproc',
            qty: 100,
            unit: 'm2',
            rate: 1850,
            arcRate: 1850,
            rateSource: 'arc',
          },
          {
            id: 'i-open',
            srNo: '2',
            majorCategory: 'A',
            subSection: '1',
            itemName: 'Skirting',
            specification: 'Spec',
            brand: 'Standard',
            qty: 50,
            unit: 'rm',
            rate: '',
          },
        ],
      },
    ],
  },
];

const masked = boqSecurity.sanitizeBoqProjectsForViewer(serverProjects, false);
assert.equal(masked[0].revisions[0].items[0].rate, '');
assert.equal(masked[0].revisions[0].items[0].arcRate, undefined);
assert.equal(masked[0].revisions[0].items[0].isRateHidden, true);

// Site Engineer edits qty on masked row AND adds an initial site_proposed rate on unpriced row
const siteSavePayload = [
  {
    ...masked[0],
    revisions: [
      {
        ...masked[0].revisions[0],
        items: [
          { ...masked[0].revisions[0].items[0], qty: 140 },
          { ...masked[0].revisions[0].items[1], rate: 320, rateSource: 'site_proposed' },
        ],
      },
    ],
  },
];
const validSiteMerge = boqSecurity.mergeAndValidateBoqMutation({
  existingProjects: serverProjects,
  incomingProjects: siteSavePayload,
  canEditAuthorizedPricing: false,
  actorName: 'Site Eng',
});
assert.equal(validSiteMerge.ok, true, 'Site engineer qty update + initial draft rate must succeed');
assert.equal(validSiteMerge.projects[0].revisions[0].items[0].rate, 1850, 'Server must preserve hidden rate on untouched item');
assert.equal(validSiteMerge.projects[0].revisions[0].items[0].qty, 140, 'Updated qty must persist');
assert.equal(validSiteMerge.projects[0].revisions[0].items[1].rate, 320);
assert.equal(validSiteMerge.projects[0].revisions[0].items[1].rateSource, 'site_proposed');

// Site Engineer tries to apply ARC rate -> must be rejected with 403
const arcTamper = boqSecurity.mergeAndValidateBoqMutation({
  existingProjects: validSiteMerge.projects,
  incomingProjects: [
    {
      ...siteSavePayload[0],
      revisions: [
        {
          ...siteSavePayload[0].revisions[0],
          items: [
            { ...siteSavePayload[0].revisions[0].items[0] },
            { ...siteSavePayload[0].revisions[0].items[1], rate: 410, rateSource: 'arc' },
          ],
        },
      ],
    },
  ],
  canEditAuthorizedPricing: false,
  actorName: 'Site Eng',
});
assert.equal(arcTamper.ok, false);
assert.equal(arcTamper.status, 403);

// Site Engineer tries to modify previously saved site_proposed rate -> must be rejected with 403
const draftModifyTamper = boqSecurity.mergeAndValidateBoqMutation({
  existingProjects: validSiteMerge.projects,
  incomingProjects: [
    {
      ...siteSavePayload[0],
      revisions: [
        {
          ...siteSavePayload[0].revisions[0],
          items: [
            { ...masked[0].revisions[0].items[0] },
            { ...masked[0].revisions[0].items[1], rate: 999, rateSource: 'site_proposed' },
          ],
        },
      ],
    },
  ],
  canEditAuthorizedPricing: false,
  actorName: 'Site Eng',
});
assert.equal(draftModifyTamper.ok, false);
assert.equal(draftModifyTamper.status, 403);

// 9E. Excel Workbook Price Masking
const hiddenWb = boqUtils.buildBoqXlsxWorkbook({
  projectName: 'Croda Test',
  projectCode: 'PRJ-01',
  revisionName: 'BOQ Main',
  sectionTitle: 'i. Execution Cost',
  scopeOfWork: 'Civil work',
  columnHeaders: {
    srNo: 'Sr.No',
    itemDescription: 'Item Description',
    specifications: 'Specifications',
    brand: 'Make / Brand',
    qty: 'Qty',
    unit: 'Unit',
    unitPrice: 'Unit Price (₹)',
    totalPrice: 'Total Price (₹)',
  },
  hierarchy: [
    {
      majorId: 'maj-1',
      majorTitle: 'A. CIVIL',
      majorTotal: 185000,
      subSections: [
        {
          subId: 'sub-1',
          subTitle: '1. PARTITIONS',
          subTotal: 185000,
          items: [
            {
              srNo: '1.1',
              itemName: 'Gypsum Partition',
              specification: '12.5mm',
              brand: 'Gyproc',
              qty: 100,
              unit: 'm2',
              rate: 1850,
            },
          ],
        },
      ],
    },
  ],
  grandTotal: 185000,
  hidePrices: true,
});
const sheetText = JSON.stringify(XLSX.utils.sheet_to_json(hiddenWb.Sheets[hiddenWb.SheetNames[0]], { header: 1 }));
assert.equal(sheetText.includes('1850'), false, 'Masked Excel must not contain unit rate 1850');
assert.equal(sheetText.includes('185000'), false, 'Masked Excel must not contain total 185000');
assert.ok(sheetText.includes('Hidden'), 'Masked Excel must show Hidden marker');

console.log('✓ Suite 9 PASS: Public catalog isolation, monthly passkey rollover, RBAC guards & Excel masking verified');

console.log('\nALL 9 BOQ VERIFICATION SUITES PASSED SUCCESSFULLY.');
