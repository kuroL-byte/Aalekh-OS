import type {
  DefaultTrackKey,
  TemplateDependencySpec,
  TimelineTemplateStage,
} from '@/lib/timeline/types';

export interface DefaultDepartmentTrackTemplate {
  track_key: DefaultTrackKey;
  label: string;
  short_label: string;
  color_hex: string;
  is_external_client: boolean;
  mapped_departments: string[];
  sort_order: number;
}

export const DEFAULT_DEPARTMENT_TRACKS: readonly DefaultDepartmentTrackTemplate[] = [
  {
    track_key: 'architects_dec',
    label: 'Architects (DEC)',
    short_label: 'DEC',
    color_hex: '#C85A32',
    is_external_client: false,
    mapped_departments: ['architecture', 'design'],
    sort_order: 1,
  },
  {
    track_key: 'procurement_sampling',
    label: 'Procurement & Sampling',
    short_label: 'Procurement',
    color_hex: '#0284C7',
    is_external_client: false,
    mapped_departments: ['procurement'],
    sort_order: 2,
  },
  {
    track_key: 'civil_site_mep',
    label: 'Civil & Site (MEP/Finishing)',
    short_label: 'Civil & MEP',
    color_hex: '#059669',
    is_external_client: false,
    mapped_departments: ['site_engineering'],
    sort_order: 3,
  },
  {
    track_key: 'client_gates',
    label: 'Client Gates',
    short_label: 'Client Gate',
    color_hex: '#7C3AED',
    is_external_client: true,
    mapped_departments: [],
    sort_order: 4,
  },
] as const;

export const DEFAULT_TEMPLATE_STAGES: readonly TimelineTemplateStage[] = [
  // Architects (DEC)
  {
    track_key: 'architects_dec',
    stage_code: 'DEC_SURVEY',
    title: 'Site Survey & Measurements',
    description:
      'As-built laser/physical site measurement, photo documentation, and existing MEP audit.',
    default_duration_days: 3,
    sort_order: 1,
    phase_key: 'concept',
    default_dependencies: [],
    default_bifurcation_items: [
      { title: 'Physical dimensions & ceiling heights verified', department_key: 'architects_dec' },
      { title: 'Existing plumbing/electrical shafts mapped', department_key: 'architects_dec' },
    ],
  },
  {
    track_key: 'architects_dec',
    stage_code: 'DEC_CONCEPT',
    title: 'Concept Design & Layout',
    description: 'Space planning options, zoning, moodboards, and preliminary 3D massing.',
    default_duration_days: 10,
    sort_order: 2,
    phase_key: 'concept',
    default_dependencies: [{ predecessor_stage_code: 'DEC_SURVEY', lag_days: 0 }],
    default_bifurcation_items: [
      { title: 'Furniture & zoning layout options finalized', department_key: 'architects_dec' },
      { title: 'Moodboard & initial look-and-feel deck ready', department_key: 'architects_dec' },
    ],
  },
  {
    track_key: 'architects_dec',
    stage_code: 'DEC_DD',
    title: 'Design Development (DD)',
    description: 'Detailed 3D renders, elevations, lighting intent, and material palette lock.',
    default_duration_days: 14,
    sort_order: 3,
    phase_key: 'design',
    default_dependencies: [{ predecessor_stage_code: 'CLIENT_CONCEPT', lag_days: 0 }],
    default_bifurcation_items: [
      { title: '3D views & key wall elevations complete', department_key: 'architects_dec' },
      { title: 'Preliminary BOQ & finish schedule aligned', department_key: 'architects_dec' },
    ],
  },
  {
    track_key: 'architects_dec',
    stage_code: 'DEC_GFC',
    title: 'GFC Drawings Package',
    description:
      'Good-for-Construction architectural, RCP, joinery, and coordinated MEP working drawings.',
    default_duration_days: 14,
    sort_order: 4,
    phase_key: 'gfc',
    default_dependencies: [{ predecessor_stage_code: 'DEC_DD', lag_days: 0 }],
    default_bifurcation_items: [
      { title: 'Civil, masonry & partition GFC sheets issued', department_key: 'architects_dec' },
      { title: 'Electrical, HVAC & plumbing MEP overlay coordinated', department_key: 'architects_dec' },
      { title: 'Joinery & millwork shop details checked', department_key: 'architects_dec' },
    ],
  },

  // Client Gates
  {
    track_key: 'client_gates',
    stage_code: 'CLIENT_CONCEPT',
    title: 'Client Concept Sign-Off',
    description: 'Formal client approval on space plan, concept direction, and initial budget bracket.',
    default_duration_days: 3,
    sort_order: 1,
    phase_key: 'concept',
    default_dependencies: [{ predecessor_stage_code: 'DEC_CONCEPT', lag_days: 0 }],
    default_bifurcation_items: [
      { title: 'Concept layout presentation conducted', department_key: 'client_gates' },
      { title: 'Written email/sign-off recorded', department_key: 'client_gates' },
    ],
  },
  {
    track_key: 'client_gates',
    stage_code: 'CLIENT_SAMPLES',
    title: 'Client Material & Sample Sign-Off',
    description: 'Client approval on physical veneer, stone, tile, fabric, and hardware swatches.',
    default_duration_days: 4,
    sort_order: 2,
    phase_key: 'design',
    default_dependencies: [{ predecessor_stage_code: 'PROC_SAMPLING', lag_days: 0 }],
    default_bifurcation_items: [
      { title: 'Physical sample board reviewed with client', department_key: 'client_gates' },
      { title: 'Swatch selections signed off without alternates', department_key: 'client_gates' },
    ],
  },
  {
    track_key: 'client_gates',
    stage_code: 'CLIENT_GFC_FREEZE',
    title: 'Client GFC & Budget Freeze',
    description: 'Final client sign-off on frozen BOQ, execution schedule, and GFC release.',
    default_duration_days: 4,
    sort_order: 3,
    phase_key: 'gfc',
    default_dependencies: [{ predecessor_stage_code: 'DEC_GFC', lag_days: 0 }],
    default_bifurcation_items: [
      { title: 'Commercial BOQ freeze approved by client', department_key: 'client_gates' },
      { title: 'Execution mobilization advance cleared', department_key: 'client_gates' },
    ],
  },
  {
    track_key: 'client_gates',
    stage_code: 'CLIENT_HANDOVER',
    title: 'Client Final Handover Sign-Off',
    description: 'Joint walkthrough, snag closure verification, and project handover certificate.',
    default_duration_days: 3,
    sort_order: 4,
    phase_key: 'handover',
    default_dependencies: [{ predecessor_stage_code: 'CIVIL_FINISH', lag_days: 0 }],
    default_bifurcation_items: [
      { title: 'Zero open critical snags confirmed', department_key: 'client_gates' },
      { title: 'As-built drawings & warranties handed over', department_key: 'client_gates' },
    ],
  },

  // Procurement & Sampling
  {
    track_key: 'procurement_sampling',
    stage_code: 'PROC_SAMPLING',
    title: 'Material Sourcing & Sampling',
    description: 'Vendor shortlisting and physical sample curation (fast-tracked during late DD).',
    default_duration_days: 7,
    sort_order: 1,
    phase_key: 'design',
    default_dependencies: [{ predecessor_stage_code: 'DEC_DD', lag_days: -5 }],
    default_bifurcation_items: [
      { title: 'Primary stone, tile & laminate swatches sourced', department_key: 'procurement_sampling' },
      { title: 'Long-lead fixture lead times verified with vendors', department_key: 'procurement_sampling' },
    ],
  },
  {
    track_key: 'procurement_sampling',
    stage_code: 'PROC_SAMPLE_APPR',
    title: 'Technical Sample & Rate Approval',
    description: 'Verify technical specs, warranty, and commercial rates post client swatch selection.',
    default_duration_days: 5,
    sort_order: 2,
    phase_key: 'design',
    default_dependencies: [{ predecessor_stage_code: 'CLIENT_SAMPLES', lag_days: 0 }],
    default_bifurcation_items: [
      { title: 'Vendor technical submittals vetted by DEC', department_key: 'architects_dec' },
      { title: 'Final commercial quotes locked', department_key: 'procurement_sampling' },
    ],
  },
  {
    track_key: 'procurement_sampling',
    stage_code: 'PROC_PO',
    title: 'Vendor PO Issuance & Advances',
    description: 'Release purchase orders and vendor mobilization advances for approved items.',
    default_duration_days: 4,
    sort_order: 3,
    phase_key: 'gfc',
    default_dependencies: [
      { predecessor_stage_code: 'PROC_SAMPLE_APPR', lag_days: 0 },
      { predecessor_stage_code: 'CLIENT_GFC_FREEZE', lag_days: 0 },
    ],
    default_bifurcation_items: [
      { title: 'POs issued for long-lead MEP & finish items', department_key: 'procurement_sampling' },
      { title: 'Vendor delivery schedule committed', department_key: 'procurement_sampling' },
    ],
  },
  {
    track_key: 'procurement_sampling',
    stage_code: 'PROC_DELIVERY',
    title: 'Site Material Delivery (Long-Lead)',
    description: 'Fabrication, QC inspection, and delivery of 1st-fix & long-lead materials to site.',
    default_duration_days: 14,
    sort_order: 4,
    phase_key: 'execution',
    default_dependencies: [{ predecessor_stage_code: 'PROC_PO', lag_days: 0 }],
    default_bifurcation_items: [
      { title: 'Factory QC / dispatch photos verified', department_key: 'procurement_sampling' },
      { title: 'Site engineer GRN & quantity check logged', department_key: 'civil_site_mep' },
    ],
  },

  // Civil & Site (MEP/Finishing)
  {
    track_key: 'civil_site_mep',
    stage_code: 'CIVIL_MOB',
    title: 'Site Mobilization & Demolition',
    description: 'Society NOCs, site protection, stripping/demolition, and line-out marking.',
    default_duration_days: 5,
    sort_order: 1,
    phase_key: 'execution',
    default_dependencies: [{ predecessor_stage_code: 'DEC_GFC', lag_days: -5 }],
    default_bifurcation_items: [
      { title: 'Society / building work permits secured', department_key: 'civil_site_mep' },
      { title: 'Site safety hoarding & debris disposal set up', department_key: 'civil_site_mep' },
    ],
  },
  {
    track_key: 'civil_site_mep',
    stage_code: 'CIVIL_MEP_1ST',
    title: 'Masonry & MEP 1st Fix',
    description:
      'Core execution start: blockwork, concealed plumbing, electrical conduits, HVAC ducting.',
    default_duration_days: 18,
    sort_order: 2,
    phase_key: 'execution',
    default_dependencies: [
      { predecessor_stage_code: 'DEC_GFC', lag_days: 0 },
      { predecessor_stage_code: 'PROC_DELIVERY', lag_days: 0 },
      { predecessor_stage_code: 'CLIENT_GFC_FREEZE', lag_days: 0 },
      { predecessor_stage_code: 'CIVIL_MOB', lag_days: 0 },
    ],
    default_bifurcation_items: [
      { title: 'DEC GFC set & line-out approved on site', department_key: 'architects_dec' },
      { title: '1st-fix MEP materials & conduits on site', department_key: 'procurement_sampling' },
      { title: 'Hydro-testing & conduit pressure checks passed', department_key: 'civil_site_mep' },
      { title: 'Client execution gate cleared', department_key: 'client_gates' },
    ],
  },
  {
    track_key: 'civil_site_mep',
    stage_code: 'CIVIL_CEIL_FLOOR',
    title: 'False Ceiling & Flooring',
    description: 'POP/gypsum framing, stone/tile laying, waterproofing checks, and level verification.',
    default_duration_days: 15,
    sort_order: 3,
    phase_key: 'execution',
    default_dependencies: [{ predecessor_stage_code: 'CIVIL_MEP_1ST', lag_days: 0 }],
    default_bifurcation_items: [
      { title: 'Concealed MEP clearance signed before ceiling close', department_key: 'civil_site_mep' },
      { title: 'Flooring levels & grout joints inspected', department_key: 'civil_site_mep' },
    ],
  },
  {
    track_key: 'civil_site_mep',
    stage_code: 'CIVIL_FINISH',
    title: 'Finishing, Joinery & Snagging',
    description:
      'Fixed furniture installation, final paint coats, MEP 2nd-fix, deep clean, and snagging.',
    default_duration_days: 12,
    sort_order: 4,
    phase_key: 'handover',
    default_dependencies: [{ predecessor_stage_code: 'CIVIL_CEIL_FLOOR', lag_days: 0 }],
    default_bifurcation_items: [
      { title: '2nd-fix lighting, sanitary & hardware installed', department_key: 'civil_site_mep' },
      { title: 'Internal DEC + Site snag list cleared', department_key: 'architects_dec' },
    ],
  },
] as const;

export interface DefaultSeedGraph {
  tracks: DefaultDepartmentTrackTemplate[];
  stages: TimelineTemplateStage[];
  dependencies: Array<{
    predecessor_stage_code: string;
    successor_stage_code: string;
    lag_days: number;
  }>;
}

/**
 * Returns a fresh copy of the default 4-department tracks, 16 AEC turnkey stages,
 * and flattened dependency edges ready for `scheduleFromTemplate()`.
 */
export function buildDefaultSeedGraph(): DefaultSeedGraph {
  const tracks = DEFAULT_DEPARTMENT_TRACKS.map((t) => ({
    ...t,
    mapped_departments: [...t.mapped_departments],
  }));

  const stages: TimelineTemplateStage[] = DEFAULT_TEMPLATE_STAGES.map((s) => ({
    ...s,
    default_dependencies: s.default_dependencies.map((d: TemplateDependencySpec) => ({ ...d })),
    default_bifurcation_items: s.default_bifurcation_items.map((b) => ({ ...b })),
  }));

  const dependencies: DefaultSeedGraph['dependencies'] = [];
  for (const stage of stages) {
    for (const dep of stage.default_dependencies) {
      dependencies.push({
        predecessor_stage_code: dep.predecessor_stage_code,
        successor_stage_code: stage.stage_code,
        lag_days: dep.lag_days,
      });
    }
  }

  return { tracks, stages, dependencies };
}
