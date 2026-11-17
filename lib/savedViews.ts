/**
 * Archemist Studio OS - CEO Matrix Saved Views Schema & Helpers
 */

export interface SavedViewSortRule {
  columnId: string;
  field?: string;
  direction: 'asc' | 'desc';
}

export interface SavedMatrixView {
  id: string;
  name: string;
  createdAt: string;
  updatedAt?: string;
  createdBy?: string;
  sortRules: SavedViewSortRule[];
  columnActiveFilters: Record<string, string[]>;
  visibleColumnIds?: string[];
  isProjectLocked?: boolean;
  isTicketSizeHidden?: boolean;
  searchQuery?: string;
  isDefault?: boolean;
}

export const STORAGE_KEY_SAVED_VIEWS = 'ceo_matrix_saved_views_v2';
export const STORAGE_KEY_ACTIVE_VIEW_ID = 'ceo_matrix_active_view_id';

