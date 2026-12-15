import assert from 'node:assert/strict';
import fs from 'node:fs';
import Module from 'node:module';
import path from 'node:path';
import ts from 'typescript';

const ROOT = process.cwd();

function loadTs(relPath, extraMocks = {}) {
  const fullPath = path.resolve(ROOT, relPath);
  const src = fs.readFileSync(fullPath, 'utf8');
  const transpiled = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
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

const ceoTokens = loadTs('lib/ceoTokens.ts');
const {
  isJayeshCeoActor,
  canManageCeoTokens,
  isExcludedFromCeoTokenAuthority,
  formatCeoTokenCode,
  computeEndTimeFromDuration,
  formatTime12hLabel,
  doTimeRangesOverlap,
  findCeoSlotConflicts,
  canEmployeeRaiseCeoToken,
  hasScheduledAccessToJayesh,
  referencesJayeshCeo,
} = ceoTokens;

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test('Only Jayesh Sir & HR can manage CEO tokens — Anagh & Rohit excluded despite executive clearance', () => {
  const jayesh = { email: 'jayesh@archemist.com', full_name: 'Jayesh Kulkarni', department: 'ceo' };
  const hrUser = { email: 'hr@archemist.com', full_name: 'HR Lead', department: 'hr' };
  const anagh = { email: 'anagh@archemist.com', full_name: 'Anagh Kulkarni', department: 'executive', role_title: 'Managing Director' };
  const rohit = { email: 'rohit@archemist.com', full_name: 'Rohit Kadam', department: 'it', role_title: 'Executive Partner' };
  const siteEng = { email: 'site@archemist.com', full_name: 'Amit Patil', department: 'site_engineering' };

  assert.equal(isJayeshCeoActor(jayesh), true);
  assert.equal(canManageCeoTokens(jayesh), true);
  assert.equal(canManageCeoTokens(hrUser), true);

  assert.equal(isExcludedFromCeoTokenAuthority(anagh), true);
  assert.equal(isExcludedFromCeoTokenAuthority(rohit), true);
  assert.equal(isJayeshCeoActor(anagh), false);
  assert.equal(isJayeshCeoActor(rohit), false);
  assert.equal(canManageCeoTokens(anagh), false);
  assert.equal(canManageCeoTokens(rohit), false);
  assert.equal(canManageCeoTokens(siteEng), false);
});

test('Token code & time formatting utilities compute exact ranges', () => {
  assert.equal(formatCeoTokenCode(1), 'JK-001');
  assert.equal(formatCeoTokenCode(42), 'JK-042');
  assert.equal(computeEndTimeFromDuration('11:00', 15), '11:15');
  assert.equal(computeEndTimeFromDuration('14:30', 45), '15:15');
  assert.equal(formatTime12hLabel('14:15'), '2:15 PM');
});

test('Single active token invariant allows 1 unresolved token per employee at a time', () => {
  const base = {
    id: 't1',
    token_number: 1,
    token_code: 'JK-001',
    requester_id: 'emp-1',
    requester_name: 'Amit',
    title: 'Croda BOQ review',
    priority: 'Normal',
    requested_duration_mins: 15,
    meeting_mode: 'in_office',
    created_at: '2026-12-11T09:00:00Z',
    updated_at: '2026-12-11T09:00:00Z',
  };

  for (const activeStatus of ['PENDING', 'SCHEDULED', 'IN_PROGRESS']) {
    const res = canEmployeeRaiseCeoToken([{ ...base, status: activeStatus }], 'emp-1');
    assert.equal(res.allowed, false, `Status ${activeStatus} must block 2nd token`);
    assert.equal(res.activeToken?.token_code, 'JK-001');
  }

  // Different employee is NOT blocked
  assert.equal(canEmployeeRaiseCeoToken([{ ...base, status: 'PENDING' }], 'emp-2').allowed, true);

  for (const terminalStatus of ['COMPLETED', 'DECLINED', 'CANCELLED']) {
    const res = canEmployeeRaiseCeoToken([{ ...base, status: terminalStatus }], 'emp-1');
    assert.equal(res.allowed, true, `Status ${terminalStatus} must unlock next token`);
  }
});

test('Booked slot conflict detection catches overlaps across both CEO tokens and Jayesh studio meetings', () => {
  assert.equal(doTimeRangesOverlap('11:00', '11:30', '11:15', '11:45'), true);
  assert.equal(doTimeRangesOverlap('11:00', '11:30', '11:30', '12:00'), false);

  const busySlots = [
    {
      id: 'token-t1',
      date: '2026-12-12',
      startTime: '11:00',
      endTime: '11:30',
      source: 'ceo_token',
      tokenId: 't1',
      label: 'Booked (Token)',
    },
    {
      id: 'mtg-m1',
      date: '2026-12-12',
      startTime: '15:00',
      endTime: '16:00',
      source: 'studio_meeting',
      label: 'Client Design Review',
    },
  ];

  // Overlaps studio meeting
  const conflicts1 = findCeoSlotConflicts(busySlots, {
    scheduledDate: '2026-12-12',
    startTime: '15:30',
    endTime: '15:45',
  });
  assert.equal(conflicts1.length, 1);
  assert.equal(conflicts1[0].source, 'studio_meeting');

  // Rescheduling token t1 does not conflict with itself
  const selfEdit = findCeoSlotConflicts(busySlots, {
    scheduledDate: '2026-12-12',
    startTime: '11:15',
    endTime: '11:45',
    excludeTokenId: 't1',
  });
  assert.equal(selfEdit.length, 0);

  // Free slot passes cleanly
  const free = findCeoSlotConflicts(busySlots, {
    scheduledDate: '2026-12-12',
    startTime: '12:00',
    endTime: '12:15',
  });
  assert.equal(free.length, 0);
});

test('Calendar gate unlocks Jayesh meetings only with SCHEDULED / IN_PROGRESS token & excludes Anagh/Rohit', () => {
  const pendingTok = {
    id: 't1',
    token_number: 1,
    token_code: 'JK-001',
    requester_id: 'emp-1',
    requester_name: 'Amit',
    title: 'Site Plan',
    priority: 'Normal',
    requested_duration_mins: 15,
    meeting_mode: 'in_office',
    status: 'PENDING',
    created_at: '2026-12-11T09:00:00Z',
    updated_at: '2026-12-11T09:00:00Z',
  };

  assert.equal(hasScheduledAccessToJayesh([pendingTok], 'emp-1'), null);
  assert.equal(
    hasScheduledAccessToJayesh([{ ...pendingTok, status: 'SCHEDULED' }], 'emp-1')?.token_code,
    'JK-001'
  );

  assert.equal(referencesJayeshCeo({ text: 'Sync with @Jayesh on Croda' }), true);
  assert.equal(referencesJayeshCeo({ emails: ['jayesh@archemist.com'] }), true);
  assert.equal(
    referencesJayeshCeo({
      text: 'Sync with @Anagh and @Rohit on studio sprint',
      emails: ['anagh@archemist.com', 'rohit@archemist.com'],
      names: ['Anagh Kulkarni', 'Rohit Kadam'],
    }),
    false
  );
});

console.log(`\nALL ${passed} CEO MEETING TOKEN VERIFICATION CHECKS PASSED`);
