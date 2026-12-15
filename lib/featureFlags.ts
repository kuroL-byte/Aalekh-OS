/**
 * Feature visibility flags for executive & AEC Scrum views.
 */
export const FEATURE_FLAGS = {
  /**
   * Enables the AEC Phase-Gated Scrum Board view (/projects/[id]/scrum & /projects/[id]).
   */
  ENABLE_SCRUM_MASTER_VIEW: true,

  /**
   * Enables the CEO Executive Analytical Command Center (/executive/dashboard, /executive/pipeline, /executive).
   */
  ENABLE_EXECUTIVE_DASHBOARD: true,
} as const;
