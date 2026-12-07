'use client';

import React from 'react';
import {
  Bookmark,
  CalendarDays,
  ChevronDown,
  GanttChartSquare,
  Kanban,
  Plus,
  RotateCcw,
  Star,
  Table2,
  Trash2,
} from 'lucide-react';

export type WorkspaceViewMode = 'table' | 'board' | 'calendar' | 'gantt';

export interface SavedMatrixViewSummary {
  id: string;
  name: string;
  isDefault?: boolean;
  sortRules?: Array<unknown>;
  columnActiveFilters?: Record<string, string[]>;
}

export interface ViewTabsProps {
  activeViewMode: WorkspaceViewMode;
  onChangeViewMode: (mode: WorkspaceViewMode) => void;
  savedViews: SavedMatrixViewSummary[];
  activeSavedViewId: string | null;
  onSelectSavedView: (view: SavedMatrixViewSummary) => void;
  onResetSavedView: () => void;
  onOpenSaveViewModal: () => void;
  onDeleteSavedView: (e: React.MouseEvent, id: string, name: string) => void;
}

const VIEW_MODE_ITEMS: Array<{
  id: WorkspaceViewMode;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'table', label: 'Table', icon: Table2 },
  { id: 'board', label: 'Board', icon: Kanban },
  { id: 'calendar', label: 'Calendar', icon: CalendarDays },
  { id: 'gantt', label: 'Gantt', icon: GanttChartSquare },
];

export default function ViewTabs({
  activeViewMode,
  onChangeViewMode,
  savedViews,
  activeSavedViewId,
  onSelectSavedView,
  onResetSavedView,
  onOpenSaveViewModal,
  onDeleteSavedView,
}: ViewTabsProps) {
  const [dropdownOpen, setDropdownOpen] = React.useState(false);
  const dropdownRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const activeSavedView = savedViews.find((v) => v.id === activeSavedViewId) || null;

  return (
    <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 glass px-4 md:px-5 min-h-[44px]">
      {/* Left: ClickUp-style View Tabs + Saved View Pills */}
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
        {VIEW_MODE_ITEMS.map((tab) => {
          const Icon = tab.icon;
          const active = activeViewMode === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeViewMode(tab.id)}
              className={`relative h-[42px] px-3 flex items-center gap-1.5 text-[13px] transition-colors cursor-pointer shrink-0 ${
                active
                  ? 'font-semibold text-[var(--text)]'
                  : 'font-medium text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              <Icon
                className={`w-3.5 h-3.5 ${
                  active ? 'text-[var(--accent)]' : 'text-[var(--muted)]'
                }`}
              />
              <span>{tab.label}</span>
              {active && (
                <span className="absolute bottom-0 left-2 right-2 h-[2px] rounded-t bg-[var(--accent)]" />
              )}
            </button>
          );
        })}

        <span className="h-4 w-px bg-[var(--border)] mx-1.5 shrink-0" />

        {/* Quick Saved View Pills (up to 3 inline) */}
        {savedViews.slice(0, 3).map((sv) => {
          const isActive = sv.id === activeSavedViewId;
          return (
            <button
              key={sv.id}
              type="button"
              onClick={() => onSelectSavedView(sv)}
              className={`h-7 px-2.5 rounded-lg text-xs font-medium border flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                isActive
                  ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                  : 'bg-[var(--surface)] text-[var(--ink-secondary)] border-[var(--border)] hover:text-[var(--ink)]'
              }`}
            >
              {sv.isDefault && (
                <Star className="w-3 h-3 text-amber-400 fill-amber-400 shrink-0" />
              )}
              <span className="truncate max-w-[120px]">{sv.name}</span>
            </button>
          );
        })}
      </div>

      {/* Right: Saved Views Manager & "+ View" */}
      <div className="flex items-center gap-2 py-1.5 shrink-0">
        <div className="relative" ref={dropdownRef}>
          <button
            type="button"
            onClick={() => setDropdownOpen((p) => !p)}
            className="h-7 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] hover:border-[var(--accent)]/60 text-xs font-medium text-[var(--text)] flex items-center gap-1.5 cursor-pointer"
          >
            <Bookmark className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>{activeSavedView ? activeSavedView.name : `Views (${savedViews.length})`}</span>
            <ChevronDown className="w-3 h-3 text-[var(--muted)]" />
          </button>

          {dropdownOpen && (
            <div className="absolute right-0 mt-1.5 w-64 rounded-[20px] glass-strong z-50 overflow-hidden text-xs">
              <div className="px-3 py-2 border-b border-[var(--border)] bg-[var(--bg)] flex items-center justify-between">
                <span className="font-semibold text-[var(--text)]">Saved Views</span>
                <button
                  type="button"
                  onClick={() => {
                    onResetSavedView();
                    setDropdownOpen(false);
                  }}
                  className="text-[11px] text-[var(--muted)] hover:text-[var(--text)] flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              </div>
              <div className="max-h-56 overflow-y-auto p-1.5 space-y-0.5">
                {savedViews.length === 0 ? (
                  <p className="py-4 text-center text-[var(--muted)] text-xs">
                    No saved views yet
                  </p>
                ) : (
                  savedViews.map((sv) => {
                    const isActive = sv.id === activeSavedViewId;
                    return (
                      <div
                        key={sv.id}
                        onClick={() => {
                          onSelectSavedView(sv);
                          setDropdownOpen(false);
                        }}
                        className={`px-2.5 py-1.5 rounded-md flex items-center justify-between gap-2 cursor-pointer ${
                          isActive
                            ? 'bg-[var(--accent)] text-white'
                            : 'hover:bg-[var(--row-divider)] text-[var(--ink)]'
                        }`}
                      >
                        <span className="truncate font-medium flex items-center gap-1.5">
                          {sv.isDefault && (
                            <Star className="w-3 h-3 text-amber-400 fill-amber-400 shrink-0" />
                          )}
                          <span className="truncate">{sv.name}</span>
                        </span>
                        <button
                          type="button"
                          onClick={(e) => onDeleteSavedView(e, sv.id, sv.name)}
                          className={`p-1 rounded hover:bg-black/15 cursor-pointer ${
                            isActive ? 'text-white/70 hover:text-white' : 'text-[var(--muted)] hover:text-rose-600'
                          }`}
                          title="Delete view"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
              <div className="p-1.5 border-t border-[var(--border)] bg-[var(--bg)]">
                <button
                  type="button"
                  onClick={() => {
                    setDropdownOpen(false);
                    onOpenSaveViewModal();
                  }}
                  className="w-full h-7 rounded-md bg-[var(--accent)] text-white font-medium flex items-center justify-center gap-1.5 cursor-pointer hover:opacity-95"
                >
                  <Plus className="w-3.5 h-3.5 text-white" />
                  <span>Save current view</span>
                </button>
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenSaveViewModal}
          className="h-7 px-2.5 rounded-lg border border-dashed border-[var(--border)] hover:border-[var(--accent)] text-xs font-medium text-[var(--muted)] hover:text-[var(--text)] flex items-center gap-1 transition-colors cursor-pointer"
          title="Save current layout as a View"
        >
          <Plus className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">View</span>
        </button>
      </div>
    </div>
  );
}
