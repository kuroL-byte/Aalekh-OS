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

const leaveWorkflow = loadTs('lib/leaveWorkflow.ts');
const leaveBalance = loadTs('lib/leaveBalance.ts', {
  '@/lib/leaveWorkflow': leaveWorkflow,
});

const {
  ANNUAL_DEFAULT_LEAVE_QUOTA,
  MONTHLY_PAID_LEAVE_LIMIT,
  isCompOffLeaveType,
  isUnpaidLeaveType,
  isHalfDayLeaveType,
  calculateCompOffFromExtraHours,
  estimateBasicSalaryEncashmentAmount,
  getYyyyMmFromDateStr,
  formatMonthLabel,
  computeMonthOverlapDays,
  computeEmployeeLeaveBalances,
  validateLeaveQuotaRequest,
} = leaveBalance;

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test('HR policy constants match 24/yr and 2/month', () => {
  assert.equal(ANNUAL_DEFAULT_LEAVE_QUOTA, 24);
  assert.equal(MONTHLY_PAID_LEAVE_LIMIT, 2);
});

test('leave type classifiers recognize Comp-Off, Unpaid, and Half-Day variants', () => {
  assert.equal(isCompOffLeaveType('Compensatory Off (Earned Leave)'), true);
  assert.equal(isCompOffLeaveType('Compensatory Off - Half Day (0.5d)'), true);
  assert.equal(isCompOffLeaveType('Casual Leave'), false);

  assert.equal(isUnpaidLeaveType('Unpaid Leave'), true);
  assert.equal(isUnpaidLeaveType('Sick Leave'), false);

  assert.equal(isHalfDayLeaveType('Half Day'), true);
  assert.equal(isHalfDayLeaveType('Compensatory Off - Half Day (0.5d)'), true);
  assert.equal(isHalfDayLeaveType('Privilege Leave'), false);
});

test('Late Sitting Policy extra hours convert to 0.5-day increments', () => {
  assert.equal(calculateCompOffFromExtraHours(3), 0);
  assert.equal(calculateCompOffFromExtraHours(4), 0.5);
  assert.equal(calculateCompOffFromExtraHours(8), 1);
  assert.equal(calculateCompOffFromExtraHours(10), 1);
  assert.equal(calculateCompOffFromExtraHours(12), 1.5);
});

test('Basic salary encashment calculation divides by 30 by default', () => {
  assert.equal(estimateBasicSalaryEncashmentAmount(30000, 1.5, 30), 1500);
  assert.equal(estimateBasicSalaryEncashmentAmount(26000, 2, 26), 2000);
});

test('Month overlap calculation handles single-month, half-day, and cross-month spans', () => {
  assert.equal(getYyyyMmFromDateStr('2026-12-30'), '2026-12');
  assert.equal(typeof formatMonthLabel('2026-12'), 'string');

  assert.equal(
    computeMonthOverlapDays(
      {
        start_date: '2026-12-10',
        end_date: '2026-12-11',
        days_count: 2,
        leave_type: 'Casual Leave',
      },
      '2026-12'
    ),
    2
  );

  assert.equal(
    computeMonthOverlapDays(
      {
        start_date: '2026-12-15',
        end_date: '2026-12-15',
        days_count: 0.5,
        leave_type: 'Half Day',
      },
      '2026-12'
    ),
    0.5
  );

  // 2026-12-30..2027-01-02 (4 calendar days: Dec 30, Dec 31, Jan 1, Jan 2)
  assert.equal(
    computeMonthOverlapDays(
      {
        start_date: '2026-12-30',
        end_date: '2027-01-02',
        days_count: 4,
        leave_type: 'Privilege Leave',
      },
      '2026-12'
    ),
    2
  );
  assert.equal(
    computeMonthOverlapDays(
      {
        start_date: '2026-12-30',
        end_date: '2027-01-02',
        days_count: 4,
        leave_type: 'Privilege Leave',
      },
      '2027-01'
    ),
    2
  );
});

test('Standard leaves consume Monthly 2 while Comp-Off & Unpaid remain independent', () => {
  const balances = computeEmployeeLeaveBalances({
    profile: {
      allocated_leaves_per_year: 24,
      leaves_taken: 4,
      comp_off_allocated: 3,
      comp_off_used: 1,
      comp_off_encashed: 0.5,
    },
    leaveRequests: [
      {
        id: 'l-1',
        leave_type: 'Casual Leave',
        start_date: '2026-12-03',
        end_date: '2026-12-03',
        days_count: 1,
        status: 'APPROVED',
      },
      {
        id: 'l-2',
        leave_type: 'Compensatory Off (Earned Leave)',
        start_date: '2026-12-05',
        end_date: '2026-12-05',
        days_count: 1,
        status: 'APPROVED',
      },
      {
        id: 'l-3',
        leave_type: 'Unpaid Leave',
        start_date: '2026-12-06',
        end_date: '2026-12-06',
        days_count: 1,
        status: 'APPROVED',
      },
    ],
    targetMonth: '2026-12',
  });

  assert.equal(balances.monthlyLimit, 2);
  assert.equal(balances.monthlyUsed, 1);
  assert.equal(balances.monthlyRemaining, 1);
  assert.equal(balances.annualAllocated, 24);
  assert.equal(balances.annualTaken, 4);
  assert.equal(balances.annualRemaining, 20);
  assert.equal(balances.compOffRemaining, 1.5);
  assert.equal(balances.compOffAvailableForNewRequest, 1.5);

  const validStd = validateLeaveQuotaRequest({
    balances,
    leaveType: 'Sick Leave',
    requestedDays: 1,
  });
  assert.equal(validStd.ok, true);
  assert.equal(validStd.bucket, 'standard');

  const blockedStd = validateLeaveQuotaRequest({
    balances,
    leaveType: 'Casual Leave',
    requestedDays: 2,
  });
  assert.equal(blockedStd.ok, false);
  assert.equal(blockedStd.bucket, 'standard');
  assert.match(blockedStd.error ?? '', /comp-?off|unpaid/i);

  const validCompOff = validateLeaveQuotaRequest({
    balances,
    leaveType: 'Compensatory Off (Earned Leave)',
    requestedDays: 1.5,
  });
  assert.equal(validCompOff.ok, true);
  assert.equal(validCompOff.bucket, 'comp_off');

  const validUnpaid = validateLeaveQuotaRequest({
    balances,
    leaveType: 'Unpaid Leave',
    requestedDays: 5,
  });
  assert.equal(validUnpaid.ok, true);
  assert.equal(validUnpaid.bucket, 'unpaid');
});

test('Pending Comp-Off leave + pending encashment prevent double-spend', () => {
  const balances = computeEmployeeLeaveBalances({
    profile: {
      allocated_leaves_per_year: 24,
      leaves_taken: 0,
      comp_off_allocated: 2,
      comp_off_used: 0,
      comp_off_encashed: 0,
    },
    leaveRequests: [
      {
        id: 'pending-co',
        leave_type: 'Compensatory Off (Earned Leave)',
        start_date: '2026-12-10',
        end_date: '2026-12-10',
        days_count: 1,
        status: 'PENDING_HR',
      },
    ],
    targetMonth: '2026-12',
    pendingEncashmentDays: 0.5,
  });

  assert.equal(balances.compOffRemaining, 2);
  assert.equal(balances.pendingCompOffLeaveDays, 1);
  assert.equal(balances.pendingEncashmentDays, 0.5);
  assert.equal(balances.compOffAvailableForNewRequest, 0.5);

  const blockedOver = validateLeaveQuotaRequest({
    balances,
    leaveType: 'Compensatory Off (Earned Leave)',
    requestedDays: 1,
  });
  assert.equal(blockedOver.ok, false);
  assert.equal(blockedOver.bucket, 'comp_off');

  const allowedHalf = validateLeaveQuotaRequest({
    balances,
    leaveType: 'Compensatory Off - Half Day (0.5d)',
    requestedDays: 0.5,
  });
  assert.equal(allowedHalf.ok, true);
  assert.equal(allowedHalf.bucket, 'comp_off');
});

test('Exhausted Monthly 2 blocks further standard leave even with annual quota remaining', () => {
  const balances = computeEmployeeLeaveBalances({
    profile: {
      allocated_leaves_per_year: 24,
      leaves_taken: 2,
      comp_off_allocated: 1,
      comp_off_used: 0,
      comp_off_encashed: 0,
    },
    leaveRequests: [
      {
        id: 'm-1',
        leave_type: 'Casual Leave',
        start_date: '2026-12-01',
        end_date: '2026-12-02',
        days_count: 2,
        status: 'APPROVED',
      },
    ],
    targetMonth: '2026-12',
  });

  assert.equal(balances.monthlyRemaining, 0);
  const blockedStd = validateLeaveQuotaRequest({
    balances,
    leaveType: 'Privilege Leave',
    requestedDays: 0.5,
  });
  assert.equal(blockedStd.ok, false);
  assert.equal(blockedStd.bucket, 'standard');
  assert.match(blockedStd.error ?? '', /comp-?off|unpaid/i);

  const allowedCompOff = validateLeaveQuotaRequest({
    balances,
    leaveType: 'Compensatory Off (Earned Leave)',
    requestedDays: 1,
  });
  assert.equal(allowedCompOff.ok, true);
  assert.equal(allowedCompOff.bucket, 'comp_off');
});

console.log(`\nALL ${passed} COMP-OFF & MONTHLY LEAVE CHECKS PASSED`);
