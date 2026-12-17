import { describe, expect, it } from 'vitest';
import {
  TimelineCycleError,
  addCalendarDays,
  computeMilestoneProgress,
  computeTimelineCascade,
  detectDependencyCycles,
  diffCalendarDays,
  inclusiveDurationDays,
  scheduleFromTemplate,
  simulateWhatIfDelay,
  wouldCreateCycle,
} from '@/lib/timeline/cascadeEngine';
import { buildDefaultSeedGraph } from '@/lib/timeline/defaultTemplates';
import type {
  CascadeDependencyInput,
  CascadeMilestoneInput,
  CascadeTrackMeta,
} from '@/lib/timeline/types';

const TEST_TRACKS: Record<string, CascadeTrackMeta> = {
  dec: {
    id: 'dec',
    track_key: 'architects_dec',
    label: 'Architects (DEC)',
    is_external_client: false,
  },
  proc: {
    id: 'proc',
    track_key: 'procurement_sampling',
    label: 'Procurement & Sampling',
    is_external_client: false,
  },
  civil: {
    id: 'civil',
    track_key: 'civil_site_mep',
    label: 'Civil & Site (MEP/Finishing)',
    is_external_client: false,
  },
  client: {
    id: 'client',
    track_key: 'client_gates',
    label: 'Client Gates',
    is_external_client: true,
  },
};

describe('Date arithmetic helpers', () => {
  it('uses inclusive UTC calendar days without timezone drift', () => {
    expect(inclusiveDurationDays('2026-01-01', '2026-01-01')).toBe(1);
    expect(inclusiveDurationDays('2026-01-01', '2026-01-03')).toBe(3);
    expect(addCalendarDays('2026-01-30', 3)).toBe('2026-02-02');
    expect(diffCalendarDays('2026-01-10', '2026-01-15')).toBe(5);
    expect(diffCalendarDays('2026-01-15', '2026-01-10')).toBe(-5);
  });
});

describe('1. Default template seeder integrity', () => {
  it('schedules all 16 default AEC turnkey stages cleanly, honors -5d lead, and supports historical overrides', () => {
    const seed = buildDefaultSeedGraph();
    expect(seed.tracks).toHaveLength(4);
    expect(seed.stages).toHaveLength(16);

    const scheduled = scheduleFromTemplate(seed.stages, '2026-03-01');
    const byCode = new Map(scheduled.milestones.map((m) => [m.stage_code, m]));

    // DEC_SURVEY: 2026-03-01..2026-03-03 (3d)
    expect(byCode.get('DEC_SURVEY')?.planned_start).toBe('2026-03-01');
    expect(byCode.get('DEC_SURVEY')?.planned_end).toBe('2026-03-03');

    // Negative lead (-5d): PROC_SAMPLING starts 5 days before DEC_DD ends
    const ddEnd = byCode.get('DEC_DD')!.planned_end;
    const procStart = byCode.get('PROC_SAMPLING')!.planned_start;
    expect(diffCalendarDays(ddEnd, procStart)).toBe(-4); // end + 1 + (-5)

    // Multi-input convergence into CIVIL_MEP_1ST
    const mepStart = byCode.get('CIVIL_MEP_1ST')!.planned_start;
    const procDeliveryEnd = byCode.get('PROC_DELIVERY')!.planned_end;
    const gfcEnd = byCode.get('DEC_GFC')!.planned_end;
    const clientFreezeEnd = byCode.get('CLIENT_GFC_FREEZE')!.planned_end;
    const mobEnd = byCode.get('CIVIL_MOB')!.planned_end;
    expect(diffCalendarDays(procDeliveryEnd, mepStart)).toBeGreaterThanOrEqual(1);
    expect(diffCalendarDays(gfcEnd, mepStart)).toBeGreaterThanOrEqual(1);
    expect(diffCalendarDays(clientFreezeEnd, mepStart)).toBeGreaterThanOrEqual(1);
    expect(diffCalendarDays(mobEnd, mepStart)).toBeGreaterThanOrEqual(1);

    // Historical average duration override shifts downstream dates
    const withHistory = scheduleFromTemplate(seed.stages, '2026-03-01', {
      historicalDurationMap: { DEC_SURVEY: 6 },
    });
    const histSurvey = withHistory.milestones.find((m) => m.stage_code === 'DEC_SURVEY');
    expect(histSurvey?.duration_days).toBe(6);
    expect(histSurvey?.planned_end).toBe('2026-03-06');
    expect(
      diffCalendarDays(scheduled.planned_project_end, withHistory.planned_project_end)
    ).toBeGreaterThan(0);
  });
});

describe('2. Linear chain cascade', () => {
  it('propagates upstream actual_end slip across downstream milestones', () => {
    const milestones: CascadeMilestoneInput[] = [
      {
        id: 'm1',
        track_id: 'dec',
        title: 'DD Package',
        status: 'completed',
        planned_start: '2026-04-01',
        planned_end: '2026-04-05', // 5d
        actual_start: '2026-04-01',
        actual_end: '2026-04-09', // +4d slip
      },
      {
        id: 'm2',
        track_id: 'dec',
        title: 'GFC Package',
        status: 'not_started',
        planned_start: '2026-04-06',
        planned_end: '2026-04-10', // 5d
      },
      {
        id: 'm3',
        track_id: 'civil',
        title: 'Civil Start',
        status: 'not_started',
        planned_start: '2026-04-11',
        planned_end: '2026-04-15', // 5d
      },
    ];
    const deps: CascadeDependencyInput[] = [
      { predecessor_id: 'm1', successor_id: 'm2', lag_days: 0 },
      { predecessor_id: 'm2', successor_id: 'm3', lag_days: 0 },
    ];

    const res = computeTimelineCascade({
      milestones,
      dependencies: deps,
      tracksById: TEST_TRACKS,
      asOfDate: '2026-04-09',
    });

    expect(res.milestonesById.m1.delay_days).toBe(4);
    expect(res.milestonesById.m2.predicted_start).toBe('2026-04-10');
    expect(res.milestonesById.m2.predicted_end).toBe('2026-04-14');
    expect(res.milestonesById.m2.delay_days).toBe(4);
    expect(res.milestonesById.m3.predicted_start).toBe('2026-04-15');
    expect(res.milestonesById.m3.predicted_end).toBe('2026-04-19');
    expect(res.milestonesById.m3.delay_days).toBe(4);
    expect(res.summary.project_slip_days).toBe(4);
    expect(res.summary.delivery_health).toBe('at_risk');
  });
});

describe('3. Multi-input cross-department convergence', () => {
  it('picks the latest upstream finish and isolates non-driving branch slack', () => {
    const milestones: CascadeMilestoneInput[] = [
      {
        id: 'dec_gfc',
        track_id: 'dec',
        title: 'DEC GFC',
        status: 'completed',
        planned_start: '2026-05-01',
        planned_end: '2026-05-05',
        actual_end: '2026-05-05', // on time
      },
      {
        id: 'proc_deliv',
        track_id: 'proc',
        title: 'Material Delivery',
        status: 'completed',
        planned_start: '2026-05-01',
        planned_end: '2026-05-05',
        actual_end: '2026-05-07', // +2d slip (within slack vs client)
      },
      {
        id: 'client_appr',
        track_id: 'client',
        title: 'Client Execution Approval',
        status: 'completed',
        planned_start: '2026-05-01',
        planned_end: '2026-05-05',
        actual_end: '2026-05-12', // +7d slip (driving!)
      },
      {
        id: 'exec_start',
        track_id: 'civil',
        title: 'Execution Start',
        status: 'not_started',
        planned_start: '2026-05-06',
        planned_end: '2026-05-10', // 5d
      },
    ];
    const deps: CascadeDependencyInput[] = [
      { predecessor_id: 'dec_gfc', successor_id: 'exec_start', lag_days: 0 },
      { predecessor_id: 'proc_deliv', successor_id: 'exec_start', lag_days: 0 },
      { predecessor_id: 'client_appr', successor_id: 'exec_start', lag_days: 0 },
    ];

    const res = computeTimelineCascade({
      milestones,
      dependencies: deps,
      tracksById: TEST_TRACKS,
      asOfDate: '2026-05-12',
    });

    expect(res.milestonesById.exec_start.driving_predecessor_id).toBe('client_appr');
    expect(res.milestonesById.exec_start.predicted_start).toBe('2026-05-13');
    expect(res.milestonesById.exec_start.predicted_end).toBe('2026-05-17');
    expect(res.milestonesById.exec_start.delay_days).toBe(7);
    expect(res.milestonesById.exec_start.delay_owner_dept).toBe('client_gates');

    // Non-driving branches retain positive slack relative to exec_start's late_start (2026-05-13)
    expect(res.milestonesById.dec_gfc.slack_days).toBe(7);
    expect(res.milestonesById.proc_deliv.slack_days).toBe(5);
    expect(res.milestonesById.client_appr.slack_days).toBe(0);
    expect(res.summary.delivery_health).toBe('delayed'); // +7d > 5d threshold
  });
});

describe('4. Lead & lag days (FS)', () => {
  it('supports positive lag buffer days and negative lead overlap days', () => {
    const milestones: CascadeMilestoneInput[] = [
      {
        id: 'dd',
        track_id: 'dec',
        title: 'DD',
        status: 'in_progress',
        planned_start: '2026-06-01',
        planned_end: '2026-06-14',
      },
      {
        id: 'sampling',
        track_id: 'proc',
        title: 'Sampling (-5d lead)',
        status: 'not_started',
        planned_start: '2026-06-10',
        planned_end: '2026-06-16',
      },
      {
        id: 'curing_next',
        track_id: 'civil',
        title: 'Plaster (+3d lag)',
        status: 'not_started',
        planned_start: '2026-06-20',
        planned_end: '2026-06-24',
      },
    ];
    const deps: CascadeDependencyInput[] = [
      { predecessor_id: 'dd', successor_id: 'sampling', lag_days: -5 },
      { predecessor_id: 'sampling', successor_id: 'curing_next', lag_days: 3 },
    ];

    // On time baseline check
    const base = computeTimelineCascade({
      milestones,
      dependencies: deps,
      tracksById: TEST_TRACKS,
      asOfDate: '2026-06-05',
    });
    expect(base.milestonesById.sampling.predicted_start).toBe('2026-06-10');
    expect(base.milestonesById.curing_next.predicted_start).toBe('2026-06-20'); // Jun 16 + 1 + 3 = Jun 20

    // Slip DD to 2026-06-18 (+4d): sampling (-5d lead) starts Jun 14 (active), curing (+3d lag) moves to Jun 24
    const slipped = computeTimelineCascade({
      milestones: [
        { ...milestones[0], status: 'completed', actual_end: '2026-06-18' },
        { ...milestones[1], status: 'in_progress', actual_start: '2026-06-14' },
        milestones[2],
      ],
      dependencies: deps,
      tracksById: TEST_TRACKS,
      asOfDate: '2026-06-18',
    });
    expect(slipped.milestonesById.sampling.predicted_start).toBe('2026-06-14');
    expect(slipped.milestonesById.sampling.predicted_end).toBe('2026-06-20');
    expect(slipped.milestonesById.curing_next.predicted_start).toBe('2026-06-24');
    expect(slipped.milestonesById.curing_next.delay_days).toBe(4);
  });
});

describe('5. Root-cause delay attribution (Client Gate vs internal dept)', () => {
  it('preserves client_gates attribution downstream until an internal dept adds extra slip', () => {
    const milestones: CascadeMilestoneInput[] = [
      {
        id: 'client_gate',
        track_id: 'client',
        title: 'Client Sign-Off',
        status: 'completed',
        planned_start: '2026-07-01',
        planned_end: '2026-07-03',
        actual_end: '2026-07-06', // +3d client slip
      },
      {
        id: 'proc_po',
        track_id: 'proc',
        title: 'Vendor PO',
        status: 'completed',
        planned_start: '2026-07-04',
        planned_end: '2026-07-07', // 4d
        actual_start: '2026-07-07', // started right when client cleared (+3d forced)
        actual_end: '2026-07-10', // finished within planned 4d duration -> pure client slip
      },
      {
        id: 'civil_work',
        track_id: 'civil',
        title: 'Civil Work',
        status: 'completed',
        planned_start: '2026-07-08',
        planned_end: '2026-07-12', // 5d
        actual_start: '2026-07-11',
        actual_end: '2026-07-17', // +5d total (+3d client + 2d own civil slip)
      },
      {
        id: 'handover',
        track_id: 'client',
        title: 'Handover',
        status: 'not_started',
        planned_start: '2026-07-13',
        planned_end: '2026-07-14', // 2d
      },
    ];
    const deps: CascadeDependencyInput[] = [
      { predecessor_id: 'client_gate', successor_id: 'proc_po', lag_days: 0 },
      { predecessor_id: 'proc_po', successor_id: 'civil_work', lag_days: 0 },
      { predecessor_id: 'civil_work', successor_id: 'handover', lag_days: 0 },
    ];

    const res = computeTimelineCascade({
      milestones,
      dependencies: deps,
      tracksById: TEST_TRACKS,
      asOfDate: '2026-07-17',
    });

    // Vendor PO slipped purely due to Client Gate
    expect(res.milestonesById.proc_po.delay_days).toBe(3);
    expect(res.milestonesById.proc_po.own_slip_days).toBe(0);
    expect(res.milestonesById.proc_po.delay_owner_dept).toBe('client_gates');
    expect(res.milestonesById.proc_po.root_cause_milestone_id).toBe('client_gate');

    // Civil Work added 2 extra internal days on top of client's 3 days -> Civil owns the root cause going forward
    expect(res.milestonesById.civil_work.delay_days).toBe(5);
    expect(res.milestonesById.civil_work.inherited_delay_days).toBe(3);
    expect(res.milestonesById.civil_work.own_slip_days).toBe(2);
    expect(res.milestonesById.civil_work.delay_owner_dept).toBe('civil_site_mep');

    // Handover inherits Civil's root ownership
    expect(res.milestonesById.handover.delay_days).toBe(5);
    expect(res.milestonesById.handover.delay_owner_dept).toBe('civil_site_mep');
    expect(res.summary.driving_delay_owner_dept).toBe('civil_site_mep');
  });
});

describe('6. Overdue slippage & actual_start variance', () => {
  it('slides overdue in_progress end to asOfDate, shifts unstarted start to asOfDate, and respects actual_start variance', () => {
    const milestones: CascadeMilestoneInput[] = [
      {
        id: 'active_overdue',
        track_id: 'dec',
        title: 'Active Overdue DD',
        status: 'in_progress',
        planned_start: '2026-08-01',
        planned_end: '2026-08-05',
        actual_start: '2026-08-01',
      },
      {
        id: 'unstarted_overdue',
        track_id: 'proc',
        title: 'Unstarted Past Due',
        status: 'not_started',
        planned_start: '2026-08-02',
        planned_end: '2026-08-06', // 5d duration
      },
      {
        id: 'late_actual_start',
        track_id: 'civil',
        title: 'Late Actual Start',
        status: 'in_progress',
        planned_start: '2026-08-01',
        planned_end: '2026-08-05', // 5d
        actual_start: '2026-08-04', // started 3d late
      },
    ];

    const res = computeTimelineCascade({
      milestones,
      dependencies: [],
      tracksById: TEST_TRACKS,
      asOfDate: '2026-08-08',
    });

    // In-progress overdue extends to asOfDate (Aug 8)
    expect(res.milestonesById.active_overdue.predicted_end).toBe('2026-08-08');
    expect(res.milestonesById.active_overdue.delay_days).toBe(3);
    expect(res.milestonesById.active_overdue.is_overdue_slip).toBe(true);

    // Unstarted past due slips start to Aug 8 and keeps 5d duration -> Aug 12
    expect(res.milestonesById.unstarted_overdue.predicted_start).toBe('2026-08-08');
    expect(res.milestonesById.unstarted_overdue.predicted_end).toBe('2026-08-12');
    expect(res.milestonesById.unstarted_overdue.delay_days).toBe(6);

    // Late actual_start (Aug 4 + 4 = Aug 8, equals asOfDate) -> +3d delay
    expect(res.milestonesById.late_actual_start.predicted_start).toBe('2026-08-04');
    expect(res.milestonesById.late_actual_start.predicted_end).toBe('2026-08-08');
    expect(res.milestonesById.late_actual_start.delay_days).toBe(3);
  });
});

describe('7. CPM critical path & delivery health classification', () => {
  it('anchors critical path to predicted project end and classifies on_time / at_risk / delayed', () => {
    const baseMilestones: CascadeMilestoneInput[] = [
      {
        id: 'fast',
        track_id: 'proc',
        title: 'Fast Branch',
        status: 'in_progress',
        planned_start: '2026-09-01',
        planned_end: '2026-09-03', // 3d
      },
      {
        id: 'slow',
        track_id: 'dec',
        title: 'Slow Critical Branch',
        status: 'in_progress',
        planned_start: '2026-09-01',
        planned_end: '2026-09-10', // 10d
      },
      {
        id: 'final',
        track_id: 'civil',
        title: 'Final Execution',
        status: 'not_started',
        planned_start: '2026-09-11',
        planned_end: '2026-09-15', // 5d
      },
    ];
    const deps: CascadeDependencyInput[] = [
      { predecessor_id: 'fast', successor_id: 'final', lag_days: 0 },
      { predecessor_id: 'slow', successor_id: 'final', lag_days: 0 },
    ];

    const onTime = computeTimelineCascade({
      milestones: baseMilestones,
      dependencies: deps,
      tracksById: TEST_TRACKS,
      asOfDate: '2026-09-02',
    });
    expect(onTime.summary.delivery_health).toBe('on_time');
    expect(onTime.milestonesById.slow.is_critical_path).toBe(true);
    expect(onTime.milestonesById.final.is_critical_path).toBe(true);
    expect(onTime.milestonesById.fast.is_critical_path).toBe(false);
    expect(onTime.milestonesById.fast.slack_days).toBe(7);

    // Non-driving branch is actively overdue by 2 days (still <= Sep 10), so overall project stays Sep 15,
    // while active delay flags delivery health as At Risk
    const nonDrivingSlip = computeTimelineCascade({
      milestones: [
        { ...baseMilestones[0], status: 'in_progress' },
        baseMilestones[1],
        baseMilestones[2],
      ],
      dependencies: deps,
      tracksById: TEST_TRACKS,
      asOfDate: '2026-09-05',
    });
    expect(nonDrivingSlip.summary.project_slip_days).toBe(0);
    expect(nonDrivingSlip.summary.delivery_health).toBe('at_risk');
    expect(nonDrivingSlip.milestonesById.fast.slack_days).toBe(5);
    expect(nonDrivingSlip.milestonesById.fast.is_critical_path).toBe(false);

    // Critical branch slips 6 days (> 5d threshold) -> Delayed
    const delayed = computeTimelineCascade({
      milestones: [
        baseMilestones[0],
        { ...baseMilestones[1], status: 'completed', actual_end: '2026-09-16' },
        baseMilestones[2],
      ],
      dependencies: deps,
      tracksById: TEST_TRACKS,
      asOfDate: '2026-09-16',
    });
    expect(delayed.summary.project_slip_days).toBe(6);
    expect(delayed.summary.delivery_health).toBe('delayed');
  });
});

describe('8. Cycle detection & validation', () => {
  const nodes: CascadeMilestoneInput[] = [
    { id: 'a', track_id: 'dec', title: 'A', status: 'not_started', planned_start: '2026-10-01', planned_end: '2026-10-02' },
    { id: 'b', track_id: 'proc', title: 'B', status: 'not_started', planned_start: '2026-10-03', planned_end: '2026-10-04' },
    { id: 'c', track_id: 'civil', title: 'C', status: 'not_started', planned_start: '2026-10-05', planned_end: '2026-10-06' },
  ];

  it('rejects self-loops, 2-node cycles, and 3-node cross-department cycles', () => {
    const selfLoop = detectDependencyCycles(nodes, [{ predecessor_id: 'a', successor_id: 'a' }]);
    expect(selfLoop.hasCycle).toBe(true);
    expect(selfLoop.cycleNodeIds).toEqual(['a', 'a']);

    const twoNode = wouldCreateCycle(
      nodes,
      [{ predecessor_id: 'a', successor_id: 'b' }],
      { predecessor_id: 'b', successor_id: 'a' }
    );
    expect(twoNode.hasCycle).toBe(true);
    expect(twoNode.cycleTitles).toEqual(['A', 'B', 'A']);

    const threeNodeEdges: CascadeDependencyInput[] = [
      { predecessor_id: 'a', successor_id: 'b', lag_days: 0 },
      { predecessor_id: 'b', successor_id: 'c', lag_days: 0 },
      { predecessor_id: 'c', successor_id: 'a', lag_days: 0 },
    ];
    expect(() =>
      computeTimelineCascade({
        milestones: nodes,
        dependencies: threeNodeEdges,
        tracksById: TEST_TRACKS,
        asOfDate: '2026-10-01',
      })
    ).toThrow(TimelineCycleError);
  });
});

describe('9. What-If simulation & progress rollup', () => {
  it('simulates downstream impact without mutating baseline and rolls up tasks + bifurcations', () => {
    const milestones: CascadeMilestoneInput[] = [
      {
        id: 'm1',
        track_id: 'dec',
        title: 'GFC',
        status: 'in_progress',
        planned_start: '2026-11-01',
        planned_end: '2026-11-05',
      },
      {
        id: 'm2',
        track_id: 'civil',
        title: 'Execution',
        status: 'not_started',
        planned_start: '2026-11-06',
        planned_end: '2026-11-10',
      },
    ];
    const deps: CascadeDependencyInput[] = [
      { predecessor_id: 'm1', successor_id: 'm2', lag_days: 0 },
    ];

    const sim = simulateWhatIfDelay(
      {
        milestones,
        dependencies: deps,
        tracksById: TEST_TRACKS,
        asOfDate: '2026-11-03',
      },
      [{ milestone_id: 'm1', shift_end_days: 6 }]
    );

    expect(sim.baseline.summary.predicted_project_end).toBe('2026-11-10');
    expect(sim.simulated.summary.predicted_project_end).toBe('2026-11-16');
    expect(sim.project_delta_days).toBe(6);
    expect(sim.impacted_downstream_ids).toEqual(['m2']);
    expect(sim.deltasById.m2.delta_end_days).toBe(6);
    expect(sim.deltasById.m2.newly_delayed).toBe(true);
    expect(sim.deltasById.m2.delay_owner_dept).toBe('architects_dec');

    // Progress rollup formula matching SQL trigger
    expect(
      computeMilestoneProgress({
        doneTasks: 2,
        totalTasks: 4,
        checkedBifurcations: 1,
        totalBifurcations: 2,
        status: 'in_progress',
      })
    ).toBe(50);
    expect(
      computeMilestoneProgress({
        doneTasks: 0,
        totalTasks: 0,
        checkedBifurcations: 3,
        totalBifurcations: 4,
        status: 'in_progress',
      })
    ).toBe(75);
    expect(
      computeMilestoneProgress({
        doneTasks: 0,
        totalTasks: 0,
        checkedBifurcations: 0,
        totalBifurcations: 0,
        status: 'completed',
      })
    ).toBe(100);
    expect(
      computeMilestoneProgress({
        doneTasks: 0,
        totalTasks: 0,
        checkedBifurcations: 0,
        totalBifurcations: 0,
        status: 'not_started',
      })
    ).toBe(0);
  });
});
