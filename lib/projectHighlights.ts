'use client';

export type ProjectHighlightThemeId =
  | 'none'
  | 'blue'
  | 'mint'
  | 'amber'
  | 'rose'
  | 'lavender'
  | 'peach';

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
    id: 'blue',
    label: 'Pastel Blue',
    swatchHex: '#BAE6FD',
    rowBgHex: '#EAF5FE',
    rowHoverBgHex: '#DCEFFE',
    stickyIndexBgHex: '#DCEFFE',
    accentHex: '#0284C7',
    badgeTextHex: '#0369A1',
  },
  {
    id: 'mint',
    label: 'Pastel Mint',
    swatchHex: '#A7F3D0',
    rowBgHex: '#E8FAF1',
    rowHoverBgHex: '#D7F5E6',
    stickyIndexBgHex: '#D7F5E6',
    accentHex: '#059669',
    badgeTextHex: '#047857',
  },
  {
    id: 'amber',
    label: 'Pastel Amber',
    swatchHex: '#FDE68A',
    rowBgHex: '#FEF7E0',
    rowHoverBgHex: '#FDF0C8',
    stickyIndexBgHex: '#FDF0C8',
    accentHex: '#D97706',
    badgeTextHex: '#B45309',
  },
  {
    id: 'rose',
    label: 'Pastel Rose',
    swatchHex: '#FECDD3',
    rowBgHex: '#FEECEF',
    rowHoverBgHex: '#FCDCE2',
    stickyIndexBgHex: '#FCDCE2',
    accentHex: '#E11D48',
    badgeTextHex: '#BE123C',
  },
  {
    id: 'lavender',
    label: 'Pastel Lavender',
    swatchHex: '#DDD6FE',
    rowBgHex: '#F3EEFE',
    rowHoverBgHex: '#E9E0FE',
    stickyIndexBgHex: '#E9E0FE',
    accentHex: '#7C3AED',
    badgeTextHex: '#6D28D9',
  },
  {
    id: 'peach',
    label: 'Pastel Peach',
    swatchHex: '#FED7AA',
    rowBgHex: '#FFF2E6',
    rowHoverBgHex: '#FFE7D1',
    stickyIndexBgHex: '#FFE7D1',
    accentHex: '#EA580C',
    badgeTextHex: '#C2410C',
  },
];

export const PROJECT_HIGHLIGHTS_STORAGE_KEY = 'archemist_project_highlights_v1';
export const PROJECT_HIGHLIGHTS_EVENT = 'archemist_project_highlights_changed';

export type ProjectHighlightMap = Record<string, ProjectHighlightThemeId>;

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

export function setProjectHighlight(
  projectId: string | number,
  themeId: ProjectHighlightThemeId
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
