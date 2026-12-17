import type {
  CascadeDependencyInput,
  CascadeInput,
  CascadeMilestoneInput,
  CascadeResult,
  CascadeTrackMeta,
  ComputedDependencyState,
  ComputedMilestoneState,
  CycleCheckResult,
  ProjectTimelineHealthSummary,
  ScheduleFromTemplateResult,
  ScheduledTemplateDependency,
  ScheduledTemplateMilestone,
  TimelineDeliveryHealth,
  TimelineMilestoneStatus,
  TimelineTemplateStage,
  WhatIfMilestoneDelta,
  WhatIfMilestoneOverride,
  WhatIfSimulationResult,
} from '@/lib/timeline/types';

const MS_PER_DAY = 86_400_000;
const ISO_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

export class TimelineCycleError extends Error {
  public readonly cycleNodeIds: string[];
  public readonly cycleTitles: string[];

  constructor(cycleNodeIds: string[], cycleTitles: string[]) {
    const label = cycleTitles.length > 0 ? cycleTitles.join(' -> ') : cycleNodeIds.join(' -> ');
    super(`Circular dependency detected: ${label}`);
    this.name = 'TimelineCycleError';
    this.cycleNodeIds = cycleNodeIds;
    this.cycleTitles = cycleTitles;
  }
}

// --- Pure Inclusive UTC Calendar-Day Arithmetic ---

/**
 * Parses a YYYY-MM-DD string into an integer UTC epoch day, validating calendar bounds.
 */
export function parseIsoDateUtc(isoDate: string): number {
  const match = ISO_DATE_REGEX.exec(String(isoDate || '').trim());
  if (!match) {
    throw new Error(`Invalid ISO date "${isoDate}". Expected YYYY-MM-DD.`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcMs = Date.UTC(year, month - 1, day);
  const check = new Date(utcMs);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new Error(`Calendar date "${isoDate}" does not exist.`);
  }
  return Math.floor(utcMs / MS_PER_DAY);
}

export function formatIsoDateUtc(epochDay: number): string {
  return new Date(epochDay * MS_PER_DAY).toISOString().slice(0, 10);
}

export function addCalendarDays(isoDate: string, deltaDays: number): string {
  return formatIsoDateUtc(parseIsoDateUtc(isoDate) + Math.trunc(deltaDays));
}

/**
 * Returns signed calendar-day difference: `toIso - fromIso`.
 */
export function diffCalendarDays(fromIso: string, toIso: string): number {
  return parseIsoDateUtc(toIso) - parseIsoDateUtc(fromIso);
}

/**
 * Returns inclusive calendar-day duration (minimum 1 day when start == end).
 */
export function inclusiveDurationDays(startIso: string, endIso: string): number {
  return Math.max(1, diffCalendarDays(startIso, endIso) + 1);
}

export function maxIsoDate(a: string, b: string): string {
  return parseIsoDateUtc(a) >= parseIsoDateUtc(b) ? a : b;
}

export function minIsoDate(a: string, b: string): string {
  return parseIsoDateUtc(a) <= parseIsoDateUtc(b) ? a : b;
}

// --- Graph Helpers & Cycle Detection ---

interface MinimalGraphNode {
  id: string;
  title: string;
  sort_order?: number;
  planned_start?: string;
}

function compareNodesDeterministic(a: MinimalGraphNode, b: MinimalGraphNode): number {
  const startA = a.planned_start ?? '';
  const startB = b.planned_start ?? '';
  if (startA !== startB) return startA.localeCompare(startB);
  const orderA = a.sort_order ?? 0;
  const orderB = b.sort_order ?? 0;
  if (orderA !== orderB) return orderA - orderB;
  return a.id.localeCompare(b.id);
}

function computeTopologicalOrder(
  nodes: ReadonlyArray<MinimalGraphNode>,
  edges: ReadonlyArray<{ predecessor_id: string; successor_id: string }>
): { order: string[]; cycle: CycleCheckResult } {
  const nodeMap = new Map<string, MinimalGraphNode>();
  for (const node of nodes) {
    nodeMap.set(node.id, node);
  }

  // Immediate self-loop guard
  for (const edge of edges) {
    if (edge.predecessor_id === edge.successor_id && nodeMap.has(edge.predecessor_id)) {
      const node = nodeMap.get(edge.predecessor_id)!;
      return {
        order: [],
        cycle: {
          hasCycle: true,
          cycleNodeIds: [node.id, node.id],
          cycleTitles: [node.title, node.title],
        },
      };
    }
  }

  const adj = new Map<string, string[]>();
  const inDegree = new Map<string, number>();
  for (const node of nodes) {
    adj.set(node.id, []);
    inDegree.set(node.id, 0);
  }

  const seenEdge = new Set<string>();
  for (const edge of edges) {
    if (!nodeMap.has(edge.predecessor_id) || !nodeMap.has(edge.successor_id)) continue;
    const key = `${edge.predecessor_id}=>${edge.successor_id}`;
    if (seenEdge.has(key)) continue;
    seenEdge.add(key);
    adj.get(edge.predecessor_id)!.push(edge.successor_id);
    inDegree.set(edge.successor_id, (inDegree.get(edge.successor_id) ?? 0) + 1);
  }

  const ready: MinimalGraphNode[] = [];
  for (const node of nodes) {
    if ((inDegree.get(node.id) ?? 0) === 0) {
      ready.push(node);
    }
  }
  ready.sort(compareNodesDeterministic);

  const order: string[] = [];
  while (ready.length > 0) {
    const current = ready.shift()!;
    order.push(current.id);
    for (const nextId of adj.get(current.id) ?? []) {
      const nextDeg = (inDegree.get(nextId) ?? 0) - 1;
      inDegree.set(nextId, nextDeg);
      if (nextDeg === 0) {
        ready.push(nodeMap.get(nextId)!);
        ready.sort(compareNodesDeterministic);
      }
    }
  }

  if (order.length === nodes.length) {
    return {
      order,
      cycle: { hasCycle: false, cycleNodeIds: [], cycleTitles: [] },
    };
  }

  // Reconstruct concrete cycle path using 3-color DFS on remaining nodes
  const color = new Map<string, 0 | 1 | 2>();
  for (const node of nodes) color.set(node.id, 0);
  const stack: string[] = [];
  let cycleIds: string[] = [];

  const dfs = (u: string): boolean => {
    color.set(u, 1);
    stack.push(u);
    for (const v of adj.get(u) ?? []) {
      const c = color.get(v) ?? 0;
      if (c === 1) {
        const idx = stack.indexOf(v);
        cycleIds = [...stack.slice(idx), v];
        return true;
      }
      if (c === 0 && dfs(v)) {
        return true;
      }
    }
    stack.pop();
    color.set(u, 2);
    return false;
  };

  const sortedNodes = [...nodes].sort(compareNodesDeterministic);
  for (const node of sortedNodes) {
    if ((color.get(node.id) ?? 0) === 0 && dfs(node.id)) {
      break;
    }
  }

  const cycleTitles = cycleIds.map((id) => nodeMap.get(id)?.title ?? id);
  return {
    order: [],
    cycle: {
      hasCycle: true,
      cycleNodeIds: cycleIds,
      cycleTitles,
    },
  };
}

/**
 * Validates whether the given milestones and dependency edges contain any cycle.
 */
export function detectDependencyCycles(
  milestones: ReadonlyArray<Pick<CascadeMilestoneInput, 'id' | 'title' | 'sort_order' | 'planned_start'>>,
  dependencies: ReadonlyArray<Pick<CascadeDependencyInput, 'predecessor_id' | 'successor_id'>>
): CycleCheckResult {
  return computeTopologicalOrder(milestones, dependencies).cycle;
}

/**
 * Checks whether adding a single candidate edge would introduce a cycle.
 */
export function wouldCreateCycle(
  milestones: ReadonlyArray<Pick<CascadeMilestoneInput, 'id' | 'title' | 'sort_order' | 'planned_start'>>,
  existingDependencies: ReadonlyArray<Pick<CascadeDependencyInput, 'predecessor_id' | 'successor_id'>>,
  candidateEdge: Pick<CascadeDependencyInput, 'predecessor_id' | 'successor_id'>
): CycleCheckResult {
  return detectDependencyCycles(milestones, [...existingDependencies, candidateEdge]);
}

// --- Template Seeder Scheduler ---

export interface ScheduleFromTemplateOptions {
  historicalDurationMap?: ReadonlyMap<string, number> | Record<string, number>;
  clampToProjectStart?: boolean;
}

/**
 * Schedules a list of department template stages forward from `projectStartDate`
 * using an unclamped topological pass that honors negative lead days and positive lag days.
 */
export function scheduleFromTemplate(
  stages: ReadonlyArray<TimelineTemplateStage>,
  projectStartDate: string,
  options: ScheduleFromTemplateOptions = {}
): ScheduleFromTemplateResult {
  parseIsoDateUtc(projectStartDate);
  const clampToProjectStart = options.clampToProjectStart ?? true;

  const getHistoricalOverride = (stageCode: string): number | undefined => {
    const map = options.historicalDurationMap;
    if (!map) return undefined;
    if (map instanceof Map) return map.get(stageCode);
    return (map as Record<string, number>)[stageCode];
  };

  const stageByCode = new Map<string, TimelineTemplateStage>();
  for (const stage of stages) {
    stageByCode.set(stage.stage_code, stage);
  }

  const graphNodes: MinimalGraphNode[] = stages.map((s) => ({
    id: s.stage_code,
    title: s.title,
    sort_order: s.sort_order,
  }));

  const flatDeps: ScheduledTemplateDependency[] = [];
  for (const stage of stages) {
    for (const dep of stage.default_dependencies) {
      if (!stageByCode.has(dep.predecessor_stage_code)) continue;
      flatDeps.push({
        predecessor_stage_code: dep.predecessor_stage_code,
        successor_stage_code: stage.stage_code,
        dependency_type: 'FS',
        lag_days: dep.lag_days,
      });
    }
  }

  const { order, cycle } = computeTopologicalOrder(
    graphNodes,
    flatDeps.map((d) => ({
      predecessor_id: d.predecessor_stage_code,
      successor_id: d.successor_stage_code,
    }))
  );

  if (cycle.hasCycle) {
    throw new TimelineCycleError(cycle.cycleNodeIds, cycle.cycleTitles);
  }

  const incomingByCode = new Map<string, ScheduledTemplateDependency[]>();
  for (const dep of flatDeps) {
    const list = incomingByCode.get(dep.successor_stage_code) ?? [];
    list.push(dep);
    incomingByCode.set(dep.successor_stage_code, list);
  }

  const scheduledMap = new Map<string, ScheduledTemplateMilestone>();
  let plannedProjectEnd = projectStartDate;

  for (const stageCode of order) {
    const stage = stageByCode.get(stageCode)!;
    const override = getHistoricalOverride(stageCode);
    const durationDays = Math.max(
      1,
      Math.round(
        typeof override === 'number' && Number.isFinite(override) && override > 0
          ? override
          : stage.default_duration_days
      )
    );

    const incoming = incomingByCode.get(stageCode) ?? [];
    let plannedStart = projectStartDate;

    if (incoming.length > 0) {
      let latestCandidate: string | null = null;
      for (const edge of incoming) {
        const pred = scheduledMap.get(edge.predecessor_stage_code);
        if (!pred) continue;
        const candidate = addCalendarDays(pred.planned_end, 1 + edge.lag_days);
        latestCandidate = latestCandidate ? maxIsoDate(latestCandidate, candidate) : candidate;
      }
      if (latestCandidate) {
        plannedStart = clampToProjectStart
          ? maxIsoDate(projectStartDate, latestCandidate)
          : latestCandidate;
      }
    }

    const plannedEnd = addCalendarDays(plannedStart, durationDays - 1);
    if (diffCalendarDays(plannedProjectEnd, plannedEnd) > 0) {
      plannedProjectEnd = plannedEnd;
    }

    scheduledMap.set(stageCode, {
      track_key: stage.track_key,
      stage_code: stage.stage_code,
      title: stage.title,
      description: stage.description,
      phase_key: stage.phase_key,
      sort_order: stage.sort_order,
      duration_days: durationDays,
      planned_start: plannedStart,
      planned_end: plannedEnd,
      predicted_start: plannedStart,
      predicted_end: plannedEnd,
      default_bifurcation_items: stage.default_bifurcation_items.map((b) => ({ ...b })),
    });
  }

  const milestones = stages.map((s) => scheduledMap.get(s.stage_code)!);
  return {
    milestones,
    dependencies: flatDeps,
    project_start_date: projectStartDate,
    planned_project_end: plannedProjectEnd,
  };
}

// --- Core Auto-Cascading Delay & CPM Engine ---

function resolveTrackMeta(
  tracksById: ReadonlyMap<string, CascadeTrackMeta> | Record<string, CascadeTrackMeta>,
  trackId: string
): CascadeTrackMeta {
  const found =
    tracksById instanceof Map
      ? tracksById.get(trackId)
      : (tracksById as Record<string, CascadeTrackMeta>)[trackId];
  if (found) return found;
  return {
    id: trackId,
    track_key: trackId,
    label: trackId,
    is_external_client: false,
  };
}

/**
 * Pure topological forward-pass + CPM backward-pass cascade calculator.
 * Propagates upstream slips & overdue tasks across multi-input FS+lag dependencies,
 * attributes root-cause delay ownership (internal dept vs. Client Gates),
 * computes critical path slack, and determines project delivery health.
 */
export function computeTimelineCascade(input: CascadeInput): CascadeResult {
  parseIsoDateUtc(input.asOfDate);
  const atRiskThreshold = input.atRiskThresholdDays ?? 5;

  if (input.milestones.length === 0) {
    return {
      topologicalOrder: [],
      milestonesById: {},
      milestones: [],
      dependencies: [],
      summary: {
        planned_project_end: null,
        predicted_project_end: null,
        target_deadline: input.projectDeadline ?? null,
        project_slip_days: 0,
        delivery_health: 'on_time',
        driving_delay_owner_dept: null,
        critical_path_ids: [],
        delayed_milestone_count: 0,
        cascaded_milestone_ids: [],
      },
    };
  }

  const milestoneById = new Map<string, CascadeMilestoneInput>();
  for (const m of input.milestones) {
    milestoneById.set(m.id, m);
  }

  const { order, cycle } = computeTopologicalOrder(input.milestones, input.dependencies);
  if (cycle.hasCycle) {
    throw new TimelineCycleError(cycle.cycleNodeIds, cycle.cycleTitles);
  }

  const incomingEdges = new Map<string, CascadeDependencyInput[]>();
  const outgoingEdges = new Map<string, CascadeDependencyInput[]>();
  for (const m of input.milestones) {
    incomingEdges.set(m.id, []);
    outgoingEdges.set(m.id, []);
  }
  for (const dep of input.dependencies) {
    if (!milestoneById.has(dep.predecessor_id) || !milestoneById.has(dep.successor_id)) continue;
    incomingEdges.get(dep.successor_id)!.push(dep);
    outgoingEdges.get(dep.predecessor_id)!.push(dep);
  }

  const computedMap = new Map<string, ComputedMilestoneState>();
  const drivingEdgeKeySet = new Set<string>();

  let plannedProjectEnd: string | null = null;
  let predictedProjectEnd: string | null = null;

  // 1. Topological Forward Pass
  for (const id of order) {
    const m = milestoneById.get(id)!;
    const track = resolveTrackMeta(input.tracksById, m.track_id);
    const plannedDuration = inclusiveDurationDays(m.planned_start, m.planned_end);

    if (!plannedProjectEnd || diffCalendarDays(plannedProjectEnd, m.planned_end) > 0) {
      plannedProjectEnd = m.planned_end;
    }

    const incoming = incomingEdges.get(id) ?? [];
    let depStart: string | null = null;
    let drivingPred: ComputedMilestoneState | null = null;
    let drivingEdge: CascadeDependencyInput | null = null;

    for (const edge of incoming) {
      const predState = computedMap.get(edge.predecessor_id);
      if (!predState) continue;
      const predEffectiveEnd =
        predState.status === 'completed' && predState.actual_end
          ? predState.actual_end
          : predState.predicted_end;
      const candidateStart = addCalendarDays(predEffectiveEnd, 1 + edge.lag_days);

      if (!depStart) {
        depStart = candidateStart;
        drivingPred = predState;
        drivingEdge = edge;
      } else {
        const cmp = diffCalendarDays(depStart, candidateStart);
        if (cmp > 0) {
          depStart = candidateStart;
          drivingPred = predState;
          drivingEdge = edge;
        } else if (cmp === 0 && drivingPred) {
          // Deterministic tie-break: delayed predecessor -> external client gate -> ID
          const predIsDelayed = predState.delay_days > drivingPred.delay_days;
          const sameDelay = predState.delay_days === drivingPred.delay_days;
          const predIsClient = resolveTrackMeta(input.tracksById, predState.track_id).is_external_client;
          const currIsClient = resolveTrackMeta(input.tracksById, drivingPred.track_id).is_external_client;
          if (
            predIsDelayed ||
            (sameDelay && predIsClient && !currIsClient) ||
            (sameDelay && predIsClient === currIsClient && predState.id < drivingPred.id)
          ) {
            drivingPred = predState;
            drivingEdge = edge;
          }
        }
      }
    }

    if (drivingEdge) {
      drivingEdgeKeySet.add(`${drivingEdge.predecessor_id}=>${drivingEdge.successor_id}`);
    }

    const actualStart = m.actual_start ?? null;
    const actualEnd = m.actual_end ?? null;
    let isOverdueSlip = false;

    let predictedStart: string;
    if (actualStart) {
      predictedStart = actualStart;
    } else {
      const baseFloor = depStart ? maxIsoDate(m.planned_start, depStart) : m.planned_start;
      if (m.status === 'not_started' && diffCalendarDays(baseFloor, input.asOfDate) > 0) {
        predictedStart = input.asOfDate;
        isOverdueSlip = true;
      } else {
        predictedStart = baseFloor;
      }
    }

    let predictedEnd: string;
    if (m.status === 'completed' && actualEnd) {
      predictedEnd = actualEnd;
      if (diffCalendarDays(predictedStart, predictedEnd) < 0) {
        predictedStart = predictedEnd;
      }
    } else if (m.forecast_end_override) {
      predictedEnd = maxIsoDate(predictedStart, m.forecast_end_override);
    } else {
      const rawEnd = addCalendarDays(predictedStart, plannedDuration - 1);
      if (
        (m.status === 'in_progress' || m.status === 'blocked') &&
        diffCalendarDays(rawEnd, input.asOfDate) > 0
      ) {
        predictedEnd = input.asOfDate;
        isOverdueSlip = true;
      } else {
        predictedEnd = rawEnd;
      }
    }

    if (!predictedProjectEnd || diffCalendarDays(predictedProjectEnd, predictedEnd) > 0) {
      predictedProjectEnd = predictedEnd;
    }

    const delayDays = diffCalendarDays(m.planned_end, predictedEnd);
    const depForcedSlip =
      depStart && drivingPred && drivingPred.delay_days > 0
        ? Math.max(0, diffCalendarDays(m.planned_start, depStart))
        : 0;

    let inheritedDelayDays = 0;
    let ownSlipDays = 0;
    let delayOwnerDept: string | null = null;
    let rootCauseMilestoneId: string | null = null;
    let isCascadedDelay = false;

    if (delayDays > 0) {
      inheritedDelayDays = Math.min(delayDays, depForcedSlip);
      ownSlipDays = Math.max(0, delayDays - depForcedSlip);

      if (ownSlipDays === 0 && drivingPred && drivingPred.delay_days > 0) {
        delayOwnerDept = drivingPred.delay_owner_dept ?? drivingPred.track_key;
        rootCauseMilestoneId = drivingPred.root_cause_milestone_id ?? drivingPred.id;
        isCascadedDelay = true;
      } else {
        delayOwnerDept = track.track_key;
        rootCauseMilestoneId = m.id;
        isCascadedDelay = inheritedDelayDays > 0;
      }
    }

    computedMap.set(id, {
      id: m.id,
      track_id: m.track_id,
      track_key: track.track_key,
      title: m.title,
      status: m.status,
      planned_start: m.planned_start,
      planned_end: m.planned_end,
      planned_duration_days: plannedDuration,
      predicted_start: predictedStart,
      predicted_end: predictedEnd,
      actual_start: actualStart,
      actual_end: actualEnd,
      delay_days: delayDays,
      delay_owner_dept: delayOwnerDept,
      root_cause_milestone_id: rootCauseMilestoneId,
      driving_predecessor_id: drivingPred?.id ?? null,
      inherited_delay_days: inheritedDelayDays,
      own_slip_days: ownSlipDays,
      is_cascaded_delay: isCascadedDelay,
      is_overdue_slip: isOverdueSlip,
      late_start: predictedStart,
      late_end: predictedEnd,
      slack_days: 0,
      is_critical_path: false,
    });
  }

  // 2. Reverse-Topological CPM Backward Pass (anchored to projectPredictedEnd)
  const anchorEnd = predictedProjectEnd!;
  for (let idx = order.length - 1; idx >= 0; idx--) {
    const id = order[idx];
    const state = computedMap.get(id)!;
    const outgoing = outgoingEdges.get(id) ?? [];

    let lateEnd: string;
    if (outgoing.length === 0) {
      lateEnd = anchorEnd;
    } else {
      let minLateEnd: string | null = null;
      for (const edge of outgoing) {
        const succ = computedMap.get(edge.successor_id);
        if (!succ) continue;
        const candidateLateEnd = addCalendarDays(succ.late_start, -(1 + edge.lag_days));
        minLateEnd = minLateEnd ? minIsoDate(minLateEnd, candidateLateEnd) : candidateLateEnd;
      }
      lateEnd = minLateEnd ?? anchorEnd;
    }

    const effectiveDuration = inclusiveDurationDays(state.predicted_start, state.predicted_end);
    const lateStart = addCalendarDays(lateEnd, -(effectiveDuration - 1));
    const slackDays = Math.max(0, diffCalendarDays(state.predicted_start, lateStart));
    const isCriticalPath = slackDays === 0 && state.status !== 'completed';

    state.late_end = lateEnd;
    state.late_start = lateStart;
    state.slack_days = slackDays;
    state.is_critical_path = isCriticalPath;
  }

  const computedMilestones = input.milestones.map((m) => computedMap.get(m.id)!);
  const milestonesById: Record<string, ComputedMilestoneState> = {};
  for (const state of computedMilestones) {
    milestonesById[state.id] = state;
  }

  const computedDeps: ComputedDependencyState[] = input.dependencies.map((dep) => {
    const pred = milestonesById[dep.predecessor_id];
    const succ = milestonesById[dep.successor_id];
    const isDriving = drivingEdgeKeySet.has(`${dep.predecessor_id}=>${dep.successor_id}`);
    const isCritical = Boolean(
      pred &&
        succ &&
        pred.slack_days === 0 &&
        succ.slack_days === 0 &&
        addCalendarDays(
          pred.status === 'completed' && pred.actual_end ? pred.actual_end : pred.predicted_end,
          1 + dep.lag_days
        ) === succ.predicted_start
    );

    return {
      id: dep.id,
      predecessor_id: dep.predecessor_id,
      successor_id: dep.successor_id,
      dependency_type: dep.dependency_type ?? 'FS',
      lag_days: dep.lag_days,
      is_driving: isDriving,
      is_critical: isCritical,
    };
  });

  // 3. Project Delivery Health Summary
  const targetDeadline = input.projectDeadline || plannedProjectEnd;
  const projectSlipDays =
    targetDeadline && predictedProjectEnd
      ? diffCalendarDays(targetDeadline, predictedProjectEnd)
      : 0;

  const criticalPathIds = computedMilestones
    .filter((s) => s.is_critical_path)
    .map((s) => s.id);
  const cascadedIds = computedMilestones
    .filter((s) => s.is_cascaded_delay)
    .map((s) => s.id);
  const delayedStates = computedMilestones.filter((s) => s.delay_days > 0);
  const hasActiveDelay = computedMilestones.some(
    (s) => s.status !== 'completed' && s.delay_days > 0
  );
  const hasBlockedCritical = computedMilestones.some(
    (s) => s.is_critical_path && s.status === 'blocked'
  );

  let deliveryHealth: TimelineDeliveryHealth = 'on_time';
  if (projectSlipDays > atRiskThreshold) {
    deliveryHealth = 'delayed';
  } else if (projectSlipDays > 0 || hasActiveDelay || hasBlockedCritical) {
    deliveryHealth = 'at_risk';
  }

  // Primary driver of final project end
  let drivingDelayOwnerDept: string | null = null;
  if (projectSlipDays > 0 && predictedProjectEnd) {
    const terminalDrivers = computedMilestones
      .filter((s) => s.predicted_end === predictedProjectEnd && s.delay_days > 0)
      .sort((a, b) => b.delay_days - a.delay_days);
    drivingDelayOwnerDept = terminalDrivers[0]?.delay_owner_dept ?? null;
  }

  const summary: ProjectTimelineHealthSummary = {
    planned_project_end: plannedProjectEnd,
    predicted_project_end: predictedProjectEnd,
    target_deadline: targetDeadline,
    project_slip_days: projectSlipDays,
    delivery_health: deliveryHealth,
    driving_delay_owner_dept: drivingDelayOwnerDept,
    critical_path_ids: criticalPathIds,
    delayed_milestone_count: delayedStates.length,
    cascaded_milestone_ids: cascadedIds,
  };

  return {
    topologicalOrder: order,
    milestonesById,
    milestones: computedMilestones,
    dependencies: computedDeps,
    summary,
  };
}

// --- Client-Side What-If / Simulate Delay Engine ---

/**
 * Runs baseline vs. simulated cascade in memory so the Gantt UI can preview
 * downstream shifts before committing changes.
 */
export function simulateWhatIfDelay(
  input: CascadeInput,
  overrides: ReadonlyArray<WhatIfMilestoneOverride>
): WhatIfSimulationResult {
  const baseline = computeTimelineCascade(input);

  const overrideById = new Map<string, WhatIfMilestoneOverride>();
  for (const ov of overrides) {
    overrideById.set(ov.milestone_id, ov);
  }

  const patchedMilestones: CascadeMilestoneInput[] = input.milestones.map((m) => {
    const ov = overrideById.get(m.id);
    if (!ov) return m;

    const nextStatus: TimelineMilestoneStatus = ov.status ?? m.status;
    const nextPlannedStart = ov.planned_start ?? m.planned_start;
    const nextPlannedEnd = ov.planned_end ?? m.planned_end;
    const nextActualStart = ov.actual_start !== undefined ? ov.actual_start : m.actual_start;
    let nextActualEnd = ov.actual_end !== undefined ? ov.actual_end : m.actual_end;
    let forecastEndOverride = m.forecast_end_override ?? null;

    if (typeof ov.shift_end_days === 'number' && ov.shift_end_days !== 0) {
      if (nextStatus === 'completed' && nextActualEnd) {
        nextActualEnd = maxIsoDate(
          nextActualStart ?? nextPlannedStart,
          addCalendarDays(nextActualEnd, ov.shift_end_days)
        );
      } else {
        const basePredictedEnd =
          baseline.milestonesById[m.id]?.predicted_end ?? nextPlannedEnd;
        const shiftedTarget = addCalendarDays(basePredictedEnd, ov.shift_end_days);
        const minValidEnd = nextActualStart ?? nextPlannedStart;
        forecastEndOverride = maxIsoDate(minValidEnd, shiftedTarget);
      }
    }

    return {
      ...m,
      status: nextStatus,
      planned_start: nextPlannedStart,
      planned_end: nextPlannedEnd,
      actual_start: nextActualStart,
      actual_end: nextActualEnd,
      forecast_end_override: forecastEndOverride,
    };
  });

  const simulated = computeTimelineCascade({
    ...input,
    milestones: patchedMilestones,
  });

  const deltasById: Record<string, WhatIfMilestoneDelta> = {};
  const impactedDownstreamIds: string[] = [];

  for (const simState of simulated.milestones) {
    const baseState = baseline.milestonesById[simState.id];
    const deltaEndDays = baseState
      ? diffCalendarDays(baseState.predicted_end, simState.predicted_end)
      : 0;
    const newlyDelayed = Boolean(
      baseState && baseState.delay_days <= 0 && simState.delay_days > 0
    );

    if (deltaEndDays !== 0 && !overrideById.has(simState.id)) {
      impactedDownstreamIds.push(simState.id);
    }

    deltasById[simState.id] = {
      milestone_id: simState.id,
      title: simState.title,
      track_key: simState.track_key,
      baseline_predicted_end: baseState?.predicted_end ?? simState.predicted_end,
      simulated_predicted_end: simState.predicted_end,
      delta_end_days: deltaEndDays,
      baseline_delay_days: baseState?.delay_days ?? 0,
      simulated_delay_days: simState.delay_days,
      newly_delayed: newlyDelayed,
      delay_owner_dept: simState.delay_owner_dept,
    };
  }

  const projectDeltaDays =
    baseline.summary.predicted_project_end && simulated.summary.predicted_project_end
      ? diffCalendarDays(
          baseline.summary.predicted_project_end,
          simulated.summary.predicted_project_end
        )
      : 0;

  return {
    baseline,
    simulated,
    deltasById,
    impacted_downstream_ids: impactedDownstreamIds,
    project_delta_days: projectDeltaDays,
  };
}

// --- Progress Rollup Helper (Mirrors SQL Trigger) ---

export interface MilestoneProgressInput {
  doneTasks: number;
  totalTasks: number;
  checkedBifurcations: number;
  totalBifurcations: number;
  status: TimelineMilestoneStatus;
}

/**
 * Equal-weight completion percentage across linked Scrum tasks + Bifurcation Checklist items,
 * mirroring `public.recalculate_timeline_milestone_progress`.
 */
export function computeMilestoneProgress(input: MilestoneProgressInput): number {
  const totalItems = Math.max(0, input.totalTasks) + Math.max(0, input.totalBifurcations);
  if (totalItems === 0) {
    return input.status === 'completed' ? 100 : 0;
  }
  const doneItems = Math.max(0, input.doneTasks) + Math.max(0, input.checkedBifurcations);
  return Math.min(100, Math.max(0, Math.round((doneItems / totalItems) * 100)));
}
