import { z } from 'zod';

export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const PHASE_KEYS = ['concept', 'design', 'gfc', 'execution', 'handover'] as const;
export type PhaseKey = (typeof PHASE_KEYS)[number];

export const PHASE_GATE_STATUSES = [
  'not_started',
  'in_progress',
  'blocked',
  'completed',
] as const;
export type PhaseGateStatus = (typeof PHASE_GATE_STATUSES)[number];

export const SCRUM_TASK_STATUSES = [
  'todo',
  'in_progress',
  'in_review',
  'blocked',
  'done',
] as const;
export type ScrumTaskStatus = (typeof SCRUM_TASK_STATUSES)[number];

export const SCRUM_TASK_PRIORITIES = ['critical', 'high', 'medium', 'low'] as const;
export type ScrumTaskPriority = (typeof SCRUM_TASK_PRIORITIES)[number];

export type RagStatus = 'green' | 'amber' | 'red';

export interface AecPhaseDefinition {
  key: PhaseKey;
  label: string;
  shortLabel: string;
  order: number;
  description: string;
}

export const AEC_PHASES: readonly AecPhaseDefinition[] = [
  {
    key: 'concept',
    label: 'Concept',
    shortLabel: 'Concept',
    order: 1,
    description: 'Client brief, feasibility, massing & concept sign-off',
  },
  {
    key: 'design',
    label: 'Design',
    shortLabel: 'Design',
    order: 2,
    description: 'Schematic design, 3D renders, MEP coordination & statutory NOCs',
  },
  {
    key: 'gfc',
    label: 'GFC',
    shortLabel: 'GFC',
    order: 3,
    description: 'Good-for-Construction drawings, BOQ freeze & vendor tenders',
  },
  {
    key: 'execution',
    label: 'Execution',
    shortLabel: 'Execution',
    order: 4,
    description: 'Civil works, MEP installation, site audits & DPR milestones',
  },
  {
    key: 'handover',
    label: 'Handover',
    shortLabel: 'Handover',
    order: 5,
    description: 'Snag rectification, commissioning, as-built drawings & client handover',
  },
] as const;

export interface ScrumColumnDefinition {
  key: ScrumTaskStatus;
  label: string;
  shortLabel: string;
  accentHex: string;
}

export const SCRUM_COLUMNS: readonly ScrumColumnDefinition[] = [
  { key: 'todo', label: 'To Do', shortLabel: 'To Do', accentHex: '#64748B' },
  { key: 'in_progress', label: 'In Progress', shortLabel: 'In Progress', accentHex: '#C85A32' },
  { key: 'in_review', label: 'In Review', shortLabel: 'In Review', accentHex: '#D97706' },
  { key: 'blocked', label: 'Blocked', shortLabel: 'Blocked', accentHex: '#DC2626' },
  { key: 'done', label: 'Done', shortLabel: 'Done', accentHex: '#16A34A' },
] as const;

export interface PhaseGate {
  id: string;
  project_id: string;
  phase_key: PhaseKey;
  phase_label: string;
  phase_order: number;
  status: PhaseGateStatus;
  completion_pct: number;
  target_date: string | null;
  completed_at: string | null;
  updated_at: string;
  total_tasks?: number;
  completed_tasks?: number;
  blocked_tasks?: number;
}

export interface ScrumTaskRecord {
  id: string;
  project_id: string;
  phase_gate_id: string | null;
  phase_key: PhaseKey;
  title: string;
  description: string | null;
  status: ScrumTaskStatus;
  priority: ScrumTaskPriority;
  assignee_id: string | null;
  assignee_name: string | null;
  depends_on_task_id: string | null;
  depends_on_task_title: string | null;
  depends_on_task_status: ScrumTaskStatus | null;
  blocker_reason: string | null;
  due_date: string | null;
  position: number;
  completed_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ScrumProjectSummary {
  id: string;
  project_code: string;
  project_name: string;
  client_name: string | null;
  status: string | null;
  project_owner: string | null;
}

export interface ScrumBoardResponse {
  project: ScrumProjectSummary;
  phase_gates: PhaseGate[];
  tasks: ScrumTaskRecord[];
}

export interface DependencyConflictResponse {
  error: 'DEPENDENCY_BLOCKED';
  message: string;
  blocking_task_id: string | null;
  blocking_task_title: string;
}

export interface ExecutiveKpis {
  portfolio_completion_pct: number;
  portfolio_completion_delta: number;
  active_projects_total: number;
  rag_counts: {
    green: number;
    amber: number;
    red: number;
  };
  total_blocked_tasks: number;
  blocked_delta: number;
  overdue_milestones: number;
  overdue_delta: number;
}

export interface RagDistributionItem {
  status: RagStatus;
  label: string;
  count: number;
  percentage: number;
  color: string;
}

export interface PhaseComparisonItem {
  project_id: string;
  project_name: string;
  project_code: string;
  completion_pct: number;
  rag_status: RagStatus;
  concept: number;
  design: number;
  gfc: number;
  execution: number;
  handover: number;
}

export interface BlockerBreakdownItem {
  key: string;
  label: string;
  project_id: string;
  project_code: string;
  blocked_count: number;
  overdue_count: number;
  total_issues: number;
}

export interface ExecutiveProjectRow {
  project_id: string;
  project_code: string;
  project_name: string;
  client_name: string | null;
  project_owner: string | null;
  rag_status: RagStatus;
  completion_pct: number;
  total_tasks: number;
  completed_tasks: number;
  blocked_count: number;
  overdue_count: number;
  velocity_7d: number;
  active_phase: PhaseKey;
  active_phase_label: string;
  phase_gates: PhaseGate[];
  updated_at: string | null;
}

export interface ExecutiveBlockerItem {
  id: string;
  project_id: string;
  project_code: string;
  project_name: string;
  phase_key: PhaseKey;
  phase_label: string;
  title: string;
  status: ScrumTaskStatus;
  priority: ScrumTaskPriority;
  assignee_name: string | null;
  blocker_reason: string | null;
  due_date: string | null;
  is_overdue: boolean;
  depends_on_task_id: string | null;
  depends_on_task_title: string | null;
  updated_at: string;
}

export interface ExecutivePortfolioResponse {
  generated_at: string;
  kpis: ExecutiveKpis;
  rag_distribution: RagDistributionItem[];
  phase_comparison: PhaseComparisonItem[];
  blocker_breakdown: BlockerBreakdownItem[];
  projects: ExecutiveProjectRow[];
  blockers: ExecutiveBlockerItem[];
}

const uuidField = z
  .string()
  .trim()
  .regex(UUID_PATTERN, 'Must be a valid UUID');

const nullableDateField = z
  .union([
    z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be YYYY-MM-DD'),
    z.literal(''),
    z.null(),
  ])
  .transform((v) => (v === '' ? null : v));

const nullableUuidField = z
  .union([uuidField, z.literal(''), z.null()])
  .transform((v) => (v === '' ? null : v));

const nullableShortText = (maxLen: number) =>
  z
    .union([z.string().trim().max(maxLen), z.null()])
    .transform((v) => (v === '' ? null : v));

export const phaseKeySchema = z.enum(PHASE_KEYS);
export const phaseGateStatusSchema = z.enum(PHASE_GATE_STATUSES);
export const scrumTaskStatusSchema = z.enum(SCRUM_TASK_STATUSES);
export const scrumTaskPrioritySchema = z.enum(SCRUM_TASK_PRIORITIES);

export const getScrumTasksQuerySchema = z.object({
  project_id: uuidField,
});

export const createScrumTaskSchema = z.object({
  project_id: uuidField,
  phase_gate_id: nullableUuidField.optional(),
  phase_key: phaseKeySchema.default('concept'),
  title: z.string().trim().min(1, 'Task title is required').max(240),
  description: nullableShortText(4000).optional(),
  status: scrumTaskStatusSchema.default('todo'),
  priority: scrumTaskPrioritySchema.default('medium'),
  assignee_id: nullableUuidField.optional(),
  assignee_name: nullableShortText(160).optional(),
  depends_on_task_id: nullableUuidField.optional(),
  blocker_reason: nullableShortText(1000).optional(),
  due_date: nullableDateField.optional(),
  position: z.number().int().min(0).max(100000).optional(),
});

export const updateScrumTaskSchema = z
  .object({
    id: uuidField,
    project_id: uuidField.optional(),
    phase_gate_id: nullableUuidField.optional(),
    phase_key: phaseKeySchema.optional(),
    title: z.string().trim().min(1, 'Task title cannot be empty').max(240).optional(),
    description: nullableShortText(4000).optional(),
    status: scrumTaskStatusSchema.optional(),
    priority: scrumTaskPrioritySchema.optional(),
    assignee_id: nullableUuidField.optional(),
    assignee_name: nullableShortText(160).optional(),
    depends_on_task_id: nullableUuidField.optional(),
    blocker_reason: nullableShortText(1000).optional(),
    due_date: nullableDateField.optional(),
    position: z.number().int().min(0).max(100000).optional(),
  })
  .refine((data) => !data.depends_on_task_id || data.depends_on_task_id !== data.id, {
    message: 'A task cannot depend on itself',
    path: ['depends_on_task_id'],
  });

export const deleteScrumTaskQuerySchema = z.object({
  id: uuidField,
});

export type CreateScrumTaskInput = z.infer<typeof createScrumTaskSchema>;
export type UpdateScrumTaskInput = z.infer<typeof updateScrumTaskSchema>;

export function getPhaseDefinition(key: PhaseKey | string): AecPhaseDefinition {
  return AEC_PHASES.find((p) => p.key === key) ?? AEC_PHASES[0];
}

export function isTaskDependencyBlocked(
  task: Pick<ScrumTaskRecord, 'depends_on_task_id' | 'depends_on_task_status'>,
  allTasks?: ReadonlyArray<Pick<ScrumTaskRecord, 'id' | 'status'>>
): boolean {
  if (!task.depends_on_task_id) return false;
  if (allTasks) {
    const upstream = allTasks.find((t) => t.id === task.depends_on_task_id);
    if (upstream) return upstream.status !== 'done';
  }
  return task.depends_on_task_status !== 'done';
}
