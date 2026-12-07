'use client';

export type ProjectHighlightThemeId = 'none' | 'rose' | 'amber' | 'mint';

export interface ProjectHighlightTheme {
  id: ProjectHighlightThemeId;
  label: string;
  swatchHex: string;
  rowBgHex: string;
  rowHoverBgHex: string;
  stickyIndexBgHex: string;
  accentHex: string;
  badgeTextHex: string;
}

export const PROJECT_HIGHLIGHT_THEMES: ProjectHighlightTheme[] = [
  {
    id: 'none',
    label: 'Default',
    swatchHex: '#FFFFFF',
    rowBgHex: '#FFFFFF',
    rowHoverBgHex: '#FAF8F5',
    stickyIndexBgHex: '#FAF8F5',
    accentHex: 'transparent',
    badgeTextHex: '#64748B',
  },
  {
    id: 'rose',
    label: 'Red',
    swatchHex: '#FECDD3',
    rowBgHex: '#FEECEF',
    rowHoverBgHex: '#FCDCE2',
    stickyIndexBgHex: '#FCDCE2',
    accentHex: '#E11D48',
    badgeTextHex: '#BE123C',
  },
  {
    id: 'amber',
    label: 'Amber',
    swatchHex: '#FDE68A',
    rowBgHex: '#FEF7E0',
    rowHoverBgHex: '#FDF0C8',
    stickyIndexBgHex: '#FDF0C8',
    accentHex: '#D97706',
    badgeTextHex: '#B45309',
  },
  {
    id: 'mint',
    label: 'Green',
    swatchHex: '#A7F3D0',
    rowBgHex: '#E8FAF1',
    rowHoverBgHex: '#D7F5E6',
    stickyIndexBgHex: '#D7F5E6',
    accentHex: '#059669',
    badgeTextHex: '#047857',
  },
];

export const PROJECT_HIGHLIGHTS_STORAGE_KEY = 'archemist_project_highlights_v1';
export const PROJECT_HIGHLIGHTS_EVENT = 'archemist_project_highlights_changed';

export type ProjectHighlightMap = Record<string, ProjectHighlightThemeId>;

export const COLOR_PRIORITY_ORDER: Record<ProjectHighlightThemeId, number> = {
  rose: 1,
  amber: 2,
  mint: 3,
  none: 4,
};

export const ORDERED_PROJECT_HIGHLIGHT_THEMES: ProjectHighlightTheme[] = [
  ...PROJECT_HIGHLIGHT_THEMES,
].sort((a, b) => (COLOR_PRIORITY_ORDER[a.id] ?? 99) - (COLOR_PRIORITY_ORDER[b.id] ?? 99));

export function getHighlightDisplayName(themeId?: string | null): string {
  switch (themeId) {
    case 'rose':
      return 'Red';
    case 'amber':
      return 'Amber';
    case 'mint':
      return 'Green';
    default:
      return 'Uncolored';
  }
}

export function getHighlightSortWeight(themeId?: string | null): number {
  const key = (themeId || 'none') as ProjectHighlightThemeId;
  return COLOR_PRIORITY_ORDER[key] ?? 4;
}

export function getHighlightTheme(themeId?: string | null): ProjectHighlightTheme {
  return (
    PROJECT_HIGHLIGHT_THEMES.find((t) => t.id === themeId) ||
    PROJECT_HIGHLIGHT_THEMES[0]
  );
}

export function getProjectHighlights(): ProjectHighlightMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(PROJECT_HIGHLIGHTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function syncProjectHighlightToServer(
  projectId: string | number,
  themeId: ProjectHighlightThemeId
): void {
  if (typeof window === 'undefined') return;
  const pid = String(projectId).trim();
  if (!pid) return;
  fetch('/api/project-details', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      projectId: pid,
      details: { highlight_theme: themeId === 'none' ? null : themeId },
    }),
  }).catch(() => {});
}

export function mergeServerProjectHighlights(
  allDetails: Record<string, { highlight_theme?: string | null }> | null | undefined
): ProjectHighlightMap {
  const local = getProjectHighlights();
  if (!allDetails || typeof allDetails !== 'object') return local;
  let changed = false;
  const merged: ProjectHighlightMap = { ...local };
  for (const [pid, det] of Object.entries(allDetails)) {
    const t = det?.highlight_theme as ProjectHighlightThemeId | undefined;
    if (t && t !== 'none' && !merged[pid]) {
      merged[pid] = t;
      changed = true;
    }
  }
  if (changed && typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(PROJECT_HIGHLIGHTS_STORAGE_KEY, JSON.stringify(merged));
      window.dispatchEvent(new Event(PROJECT_HIGHLIGHTS_EVENT));
    } catch {
      // ignore storage quota errors
    }
  }
  return merged;
}

export function setProjectHighlight(
  projectId: string | number,
  themeId: ProjectHighlightThemeId,
  syncServer = true
): ProjectHighlightMap {
  const key = String(projectId);
  const current = getProjectHighlights();
  if (themeId === 'none') {
    delete current[key];
  } else {
    current[key] = themeId;
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(PROJECT_HIGHLIGHTS_STORAGE_KEY, JSON.stringify(current));
      window.dispatchEvent(new Event(PROJECT_HIGHLIGHTS_EVENT));
    } catch {
      // ignore storage quota errors
    }
  }
  if (syncServer) {
    syncProjectHighlightToServer(projectId, themeId);
  }
  return current;
}

export function setCompanyProjectsHighlight(
  projectIds: Array<string | number>,
  themeId: ProjectHighlightThemeId
): ProjectHighlightMap {
  const current = getProjectHighlights();
  for (const id of projectIds) {
    const key = String(id);
    if (themeId === 'none') {
      delete current[key];
    } else {
      current[key] = themeId;
    }
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(PROJECT_HIGHLIGHTS_STORAGE_KEY, JSON.stringify(current));
      window.dispatchEvent(new Event(PROJECT_HIGHLIGHTS_EVENT));
    } catch {
      // ignore storage quota errors
    }
  }
  return current;
}
