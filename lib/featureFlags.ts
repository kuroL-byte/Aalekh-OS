/**
 * Feature visibility flags for views temporarily hidden from the UI.
 * Underlying route and API files are intentionally preserved on disk.
 */
export const FEATURE_FLAGS = {
  /**
   * Hides the Scrum Master & Project Analytics view (/projects/[id])
   * and all buttons/double-click triggers pointing to it.
   */
  ENABLE_SCRUM_MASTER_VIEW: false,

  /**
   * Hides the Executive Dashboard (/executive/dashboard, /executive/pipeline, /executive)
   * while keeping the main CEO Pipeline Matrix (/dashboard) active.
   */
  ENABLE_EXECUTIVE_DASHBOARD: false,
} as const;
