import { z } from 'zod';
import { PHASE_KEYS, UUID_PATTERN, type PhaseKey } from '@/lib/scrumTypes';

export const DEFAULT_TRACK_KEYS = [
  'architects_dec',
  'procurement_sampling',
  'civil_site_mep',
  'client_gates',
] as const;
export type DefaultTrackKey = (typeof DEFAULT_TRACK_KEYS)[number];

export const TIMELINE_MILESTONE_STATUSES = [
  'not_started',
  'in_progress',
  'completed',
  'blocked',
] as const;
export type TimelineMilestoneStatus = (typeof TIMELINE_MILESTONE_STATUSES)[number];

export const TIMELINE_DELIVERY_HEALTH = ['on_time', 'at_risk', 'delayed'] as const;
export type TimelineDeliveryHealth = (typeof TIMELINE_DELIVERY_HEALTH)[number];

export const DEPENDENCY_TYPES = ['FS'] as const;
export type TimelineDependencyType = (typeof DEPENDENCY_TYPES)[number];

export interface TimelineTrackRecord {
  id: string;
  project_id: string;
  track_key: string;
  label: string;
  short_label: string | null;
  color_hex: string;
  is_external_client: boolean;
  mapped_departments: string[];
  sort_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface TemplateDependencySpec {
  predecessor_stage_code: string;
  lag_days: number;
}

export interface TemplateBifurcationSpec {
  title: string;
  department_key?: string | null;
}

export interface TimelineTemplateStage {
  id?: string;
  track_key: string;
  stage_code: string;
  title: string;
  description: string | null;
  default_duration_days: number;
  sort_order: number;
  phase_key: PhaseKey | null;
  default_dependencies: TemplateDependencySpec[];
  default_bifurcation_items: TemplateBifurcationSpec[];
  is_active?: boolean;
}

export interface TimelineMilestoneRecord {
  id: string;
  project_id: string;
  track_id: string;
  stage_code: string | null;
  title: string;
  description: string | null;
  sort_order: number;
  phase_key: PhaseKey | null;
  owner_id: string | null;
  owner_name: string | null;
  status: TimelineMilestoneStatus;
  planned_start: string;
  planned_end: string;
  baseline_locked: boolean;
  baseline_locked_at: string | null;
  baseline_locked_by: string | null;
  predicted_start: string;
  predicted_end: string;
  actual_start: string | null;
  actual_end: string | null;
  delay_days: number;
  delay_owner_dept: string | null;
  delay_reason: string | null;
  is_critical_path: boolean;
  slack_days: number;
  progress_pct: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface TimelineDependencyRecord {
  id: string;
  project_id: string;
  predecessor_id: string;
  successor_id: string;
  dependency_type: TimelineDependencyType;
  lag_days: number;
  created_at: string;
}

export interface TimelineBifurcationItem {
  id: string;
  project_id: string;
  milestone_id: string;
  title: string;
  department_key: string | null;
  owner_id: string | null;
  owner_name: string | null;
  is_checked: boolean;
  checked_at: string | null;
  checked_by: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface TimelineHistoryLogRecord {
  id: string;
  project_id: string | null;
  project_name: string | null;
  project_typology: string | null;
  milestone_id: string | null;
  snapshot_type: 'milestone_completed' | 'project_archived';
  track_key: string;
  stage_code: string | null;
  milestone_title: string;
  planned_start: string | null;
  planned_end: string | null;
  actual_start: string | null;
  actual_end: string | null;
  planned_duration_days: number;
  actual_duration_days: number;
  variance_days: number;
  delay_owner_dept: string | null;
  delay_reason: string | null;
  logged_at: string;
  logged_by: string | null;
}

export interface HistoricalStageBenchmark {
  track_key: string;
  stage_code: string;
  sample_count: number;
  avg_planned_duration_days: number;
  avg_actual_duration_days: number;
  avg_variance_days: number;
  top_delay_owner_dept: string | null;
}

// --- Pure Cascading Delay Engine Types ---

export interface CascadeTrackMeta {
  id: string;
  track_key: string;
  label: string;
  is_external_client: boolean;
}

export interface CascadeMilestoneInput {
  id: string;
  track_id: string;
  title: string;
  status: TimelineMilestoneStatus;
  planned_start: string;
  planned_end: string;
  actual_start?: string | null;
  actual_end?: string | null;
  forecast_end_override?: string | null;
  sort_order?: number;
}

export interface CascadeDependencyInput {
  id?: string;
  predecessor_id: string;
  successor_id: string;
  dependency_type?: TimelineDependencyType;
  lag_days: number;
}

export interface CycleCheckResult {
  hasCycle: boolean;
  cycleNodeIds: string[];
  cycleTitles: string[];
}

export interface ComputedMilestoneState {
  id: string;
  track_id: string;
  track_key: string;
  title: string;
  status: TimelineMilestoneStatus;
  planned_start: string;
  planned_end: string;
  planned_duration_days: number;
  predicted_start: string;
  predicted_end: string;
  actual_start: string | null;
  actual_end: string | null;
  delay_days: number;
  delay_owner_dept: string | null;
  root_cause_milestone_id: string | null;
  driving_predecessor_id: string | null;
  inherited_delay_days: number;
  own_slip_days: number;
  is_cascaded_delay: boolean;
  is_overdue_slip: boolean;
  late_start: string;
  late_end: string;
  slack_days: number;
  is_critical_path: boolean;
}

export interface ComputedDependencyState {
  id?: string;
  predecessor_id: string;
  successor_id: string;
  dependency_type: TimelineDependencyType;
  lag_days: number;
  is_driving: boolean;
  is_critical: boolean;
}

export interface ProjectTimelineHealthSummary {
  planned_project_end: string | null;
  predicted_project_end: string | null;
  target_deadline: string | null;
  project_slip_days: number;
  delivery_health: TimelineDeliveryHealth;
  driving_delay_owner_dept: string | null;
  critical_path_ids: string[];
  delayed_milestone_count: number;
  cascaded_milestone_ids: string[];
}

export interface CascadeInput {
  milestones: ReadonlyArray<CascadeMilestoneInput>;
  dependencies: ReadonlyArray<CascadeDependencyInput>;
  tracksById: ReadonlyMap<string, CascadeTrackMeta> | Record<string, CascadeTrackMeta>;
  asOfDate: string;
  projectDeadline?: string | null;
  atRiskThresholdDays?: number;
}

export interface CascadeResult {
  topologicalOrder: string[];
  milestonesById: Record<string, ComputedMilestoneState>;
  milestones: ComputedMilestoneState[];
  dependencies: ComputedDependencyState[];
  summary: ProjectTimelineHealthSummary;
}

export interface ScheduledTemplateMilestone {
  track_key: string;
  stage_code: string;
  title: string;
  description: string | null;
  phase_key: PhaseKey | null;
  sort_order: number;
  duration_days: number;
  planned_start: string;
  planned_end: string;
  predicted_start: string;
  predicted_end: string;
  default_bifurcation_items: TemplateBifurcationSpec[];
}

export interface ScheduledTemplateDependency {
  predecessor_stage_code: string;
  successor_stage_code: string;
  dependency_type: TimelineDependencyType;
  lag_days: number;
}

export interface ScheduleFromTemplateResult {
  milestones: ScheduledTemplateMilestone[];
  dependencies: ScheduledTemplateDependency[];
  project_start_date: string;
  planned_project_end: string;
}

export interface WhatIfMilestoneOverride {
  milestone_id: string;
  status?: TimelineMilestoneStatus;
  planned_start?: string;
  planned_end?: string;
  actual_start?: string | null;
  actual_end?: string | null;
  shift_end_days?: number;
}

export interface WhatIfMilestoneDelta {
  milestone_id: string;
  title: string;
  track_key: string;
  baseline_predicted_end: string;
  simulated_predicted_end: string;
  delta_end_days: number;
  baseline_delay_days: number;
  simulated_delay_days: number;
  newly_delayed: boolean;
  delay_owner_dept: string | null;
}

export interface WhatIfSimulationResult {
  baseline: CascadeResult;
  simulated: CascadeResult;
  deltasById: Record<string, WhatIfMilestoneDelta>;
  impacted_downstream_ids: string[];
  project_delta_days: number;
}

// --- Zod Validation Schemas ---

const uuidField = z.string().trim().regex(UUID_PATTERN, 'Must be a valid UUID');

export const isoDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be YYYY-MM-DD');

const nullableIsoDateSchema = z
  .union([isoDateSchema, z.literal(''), z.null()])
  .transform((v) => (v === '' ? null : v));

const nullableUuidSchema = z
  .union([uuidField, z.literal(''), z.null()])
  .transform((v) => (v === '' ? null : v));

const nullableText = (maxLen: number) =>
  z
    .union([z.string().trim().max(maxLen), z.null()])
    .transform((v) => (v === '' ? null : v));

export const createTimelineTrackSchema = z.object({
  track_key: z
    .string()
    .trim()
    .min(2)
    .max(64)
    .regex(/^[a-z0-9_]+$/, 'track_key must be lowercase alphanumeric/underscore'),
  label: z.string().trim().min(1).max(120),
  short_label: nullableText(40).optional(),
  color_hex: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default('#C85A32'),
  is_external_client: z.boolean().default(false),
  mapped_departments: z.array(z.string().trim().min(1)).default([]),
  sort_order: z.number().int().min(0).max(1000).default(0),
});

export const createTimelineMilestoneSchema = z
  .object({
    track_id: uuidField,
    stage_code: nullableText(80).optional(),
    title: z.string().trim().min(1, 'Milestone title is required').max(200),
    description: nullableText(2000).optional(),
    sort_order: z.number().int().min(0).max(10000).optional(),
    phase_key: z.enum(PHASE_KEYS).nullable().optional(),
    owner_id: nullableUuidSchema.optional(),
    owner_name: nullableText(160).optional(),
    status: z.enum(TIMELINE_MILESTONE_STATUSES).default('not_started'),
    planned_start: isoDateSchema,
    planned_end: isoDateSchema,
    actual_start: nullableIsoDateSchema.optional(),
    actual_end: nullableIsoDateSchema.optional(),
    delay_reason: nullableText(1000).optional(),
  })
  .refine((d) => d.planned_end >= d.planned_start, {
    message: 'planned_end must be on or after planned_start',
    path: ['planned_end'],
  });

export const updateTimelineMilestoneSchema = z.object({
  id: uuidField,
  track_id: uuidField.optional(),
  title: z.string().trim().min(1).max(200).optional(),
  description: nullableText(2000).optional(),
  sort_order: z.number().int().min(0).max(10000).optional(),
  phase_key: z.enum(PHASE_KEYS).nullable().optional(),
  owner_id: nullableUuidSchema.optional(),
  owner_name: nullableText(160).optional(),
  status: z.enum(TIMELINE_MILESTONE_STATUSES).optional(),
  planned_start: isoDateSchema.optional(),
  planned_end: isoDateSchema.optional(),
  baseline_locked: z.boolean().optional(),
  actual_start: nullableIsoDateSchema.optional(),
  actual_end: nullableIsoDateSchema.optional(),
  delay_reason: nullableText(1000).optional(),
});

export const createTimelineDependencySchema = z
  .object({
    predecessor_id: uuidField,
    successor_id: uuidField,
    dependency_type: z.enum(DEPENDENCY_TYPES).default('FS'),
    lag_days: z.number().int().min(-365).max(365).default(0),
  })
  .refine((d) => d.predecessor_id !== d.successor_id, {
    message: 'A milestone cannot depend on itself',
    path: ['successor_id'],
  });

export const createBifurcationItemSchema = z.object({
  milestone_id: uuidField,
  title: z.string().trim().min(1).max(240),
  department_key: nullableText(64).optional(),
  owner_id: nullableUuidSchema.optional(),
  owner_name: nullableText(160).optional(),
  sort_order: z.number().int().min(0).max(1000).optional(),
});

export const updateBifurcationItemSchema = z.object({
  id: uuidField,
  title: z.string().trim().min(1).max(240).optional(),
  department_key: nullableText(64).optional(),
  owner_id: nullableUuidSchema.optional(),
  owner_name: nullableText(160).optional(),
  is_checked: z.boolean().optional(),
  sort_order: z.number().int().min(0).max(1000).optional(),
});

export const seedTimelineSchema = z.object({
  project_start_date: isoDateSchema,
  use_historical_averages: z.boolean().default(false),
  lock_baseline: z.boolean().default(false),
  stage_duration_overrides: z.record(z.string(), z.number().int().min(1).max(365)).optional(),
});
