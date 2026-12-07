'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowUp,
  CheckSquare,
  ChevronDown,
  Clock,
  ExternalLink,
  Filter,
  GripHorizontal,
  GripVertical,
  Pencil,
  Plus,
  Search,
  Square,
  Trash2,
  Users,
} from 'lucide-react';
import StatusPill from '@/components/StatusPill';
import PriorityFlag from '@/components/PriorityFlag';
import ProbabilityMeter from '@/components/ProbabilityMeter';
import AvatarStack from '@/components/AvatarStack';
import GroupHeader from '@/components/GroupHeader';
import {
  ORDERED_PROJECT_HIGHLIGHT_THEMES,
  ProjectHighlightMap,
  ProjectHighlightThemeId,
  getHighlightDisplayName,
  getHighlightSortWeight,
  getHighlightTheme,
  setProjectHighlight,
} from '@/lib/projectHighlights';

export type GroupByOption =
  | 'status'
  | 'priority'
  | 'color'
  | 'segregation'
  | 'typology'
  | 'project_owner'
  | 'none';

export interface GroupedColumnDef {
  id: string;
  label: string;
  minWidth: string;
  align?: 'left' | 'center' | 'right';
  locked?: boolean;
  isCustom?: boolean;
  type?: 'text' | 'number' | 'date';
}

export interface GroupedSortRule {
  columnId: string;
  field?: string;
  direction: 'asc' | 'desc';
}

export interface GroupedTableProject {
  id: string;
  project_name: string;
  company_name: string;
  referred_by?: string;
  probability: string;
  priority: string;
  status: string;
  segregation?: string;
  typology?: string;
  ticket_size: number;
  project_owner: string;
  team: string;
  team_value?: number;
  sr_no?: string;
  created_at: string;
  updated_at?: string | null;
  last_updated_at?: string | null;
}

export interface ProjectExtraMeta {
  next_action?: string;
  next_action_due?: string;
  next_milestone?: string;
  due_date?: string;
}

export interface GroupedTableProps {
  rows: GroupedTableProject[];
  loading: boolean;
  groupBy: GroupByOption;
  columns: GroupedColumnDef[];
  sortRules: GroupedSortRule[];
  columnActiveFilters: Record<string, string[]>;
  getUniqueValuesForColumn: (field: string) => {
    values: string[];
    counts: Record<string, number>;
  };
  onSetSingleFilter: (colKey: string, val: string) => void;
  onRemoveFilter: (colKey: string) => void;
  onToggleColumnValue: (colKey: string, val: string, allVals: string[]) => void;
  onSelectAllColumn: (colKey: string) => void;
  onClearAllColumn: (colKey: string) => void;
  onSelectMatchingColumn: (colKey: string, matchingVals: string[], allVals: string[]) => void;
  onClearMatchingColumn: (colKey: string, matchingVals: string[]) => void;
  onSortCommand: (colId: string, dir: 'asc' | 'desc') => void;
  onClearSort: (colId: string) => void;
  onColumnReorder?: (fromColId: string, toColId: string) => void;
  onEditColumn?: (col: GroupedColumnDef) => void;
  onDeleteColumn?: (colId: string) => void;
  showInlineFilterRow: boolean;
  segregationOptions: string[];
  customFieldValues: Record<string, string>;
  onCustomFieldUpdate: (rowId: string, colId: string, val: string) => void;
  isValueUnlocked: boolean;
  isValueHidden: boolean;
  canManageCRUD: boolean;
  selectedIds: string[];
  onToggleSelectId: (id: string) => void;
  onToggleSelectAll: (ids: string[]) => void;
  onClearSelection: () => void;
  onBulkUpdate: (ids: string[], updates: Record<string, string>) => Promise<void>;
  onBulkDelete?: (ids: string[]) => Promise<void>;
  onInlineUpdate: (id: string, field: string, value: string | number) => Promise<void>;
  onOpenDetail: (project: GroupedTableProject) => void;
  onQuickAddInGroup: (groupKey: string) => void;
  onOpenTeamPopover: (rowId: string, anchorEl: HTMLElement) => void;
  onDeleteRow: (id: string, name: string) => void;
  projectExtrasMap: Record<string, ProjectExtraMeta>;
  projectHighlights?: ProjectHighlightMap;
  formatINR: (val: number) => string;
}

const STATUS_GROUP_ORDER = ['WIP', 'Lead', 'ENQ', 'REF', 'Completed', 'Shelfed', 'Uncategorized'];
const PRIORITY_GROUP_ORDER = ['Critical', 'Urgent', 'Important', 'Other', 'Unset'];

const QUICK_FILTER_SELECT_LABELS: Record<string, string> = {
  priority: 'All Priority',
  probability: 'All Prob.',
  typology: 'All Typology',
  status: 'All Status',
  segregation: 'All Segr.',
  project_owner: 'All Owners',
  team_value: 'All Team',
};

function formatRelative(dateInput?: string | null): string {
  if (!dateInput) return '—';
  const ts = new Date(dateInput).getTime();
  if (Number.isNaN(ts)) return '—';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(dateInput).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function isOverdueDate(dueStr?: string): boolean {
  if (!dueStr) return false;
  const due = new Date(dueStr);
  if (Number.isNaN(due.getTime())) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return due.getTime() < today.getTime();
}

export default function GroupedTable({
  rows,
  loading,
  groupBy,
  columns,
  sortRules,
  columnActiveFilters,
  getUniqueValuesForColumn,
  onSetSingleFilter,
  onRemoveFilter,
  onToggleColumnValue,
  onSelectAllColumn,
  onClearAllColumn,
  onSelectMatchingColumn,
  onClearMatchingColumn,
  onSortCommand,
  onClearSort,
  onColumnReorder,
  onEditColumn,
  onDeleteColumn,
  showInlineFilterRow,
  segregationOptions,
  customFieldValues,
  onCustomFieldUpdate,
  isValueUnlocked,
  isValueHidden,
  canManageCRUD,
  selectedIds,
  onToggleSelectId,
  onToggleSelectAll,
  onClearSelection,
  onBulkUpdate,
  onBulkDelete,
  onInlineUpdate,
  onOpenDetail,
  onQuickAddInGroup,
  onOpenTeamPopover,
  onDeleteRow,
  projectExtrasMap,
  projectHighlights,
  formatINR,
}: GroupedTableProps) {
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [editingNextActionId, setEditingNextActionId] = useState<string | null>(null);
  const [nextActionDraft, setNextActionDraft] = useState('');
  const [dragColId, setDragColId] = useState<string | null>(null);
  const [draggedRowId, setDraggedRowId] = useState<string | null>(null);
  const [dropTargetStatusKey, setDropTargetStatusKey] = useState<string | null>(null);
  const tableScrollRef = useRef<HTMLDivElement | null>(null);
  const dragPointerYRef = useRef<number | null>(null);

  const isDraggableGrouping = groupBy === 'status' || groupBy === 'color';

  useEffect(() => {
    if (!draggedRowId || !canManageCRUD || !isDraggableGrouping) {
      dragPointerYRef.current = null;
      return;
    }

    const handleWindowDragOver = (e: DragEvent) => {
      dragPointerYRef.current = e.clientY;
    };
    const clearDragPointer = () => {
      dragPointerYRef.current = null;
    };

    window.addEventListener('dragover', handleWindowDragOver);
    window.addEventListener('drop', clearDragPointer);
    window.addEventListener('dragend', clearDragPointer);

    let rafId = 0;
    const stepAutoScroll = () => {
      const pointerY = dragPointerYRef.current;
      const el = tableScrollRef.current;
      if (pointerY !== null && el) {
        const rect = el.getBoundingClientRect();
        const zone = 88;
        let deltaY = 0;

        if (pointerY < rect.top + zone) {
          const intensity = Math.min(1, Math.max(0.15, (rect.top + zone - pointerY) / zone));
          deltaY = -Math.round(6 + intensity * 18);
        } else if (pointerY > rect.bottom - zone) {
          const intensity = Math.min(1, Math.max(0.15, (pointerY - (rect.bottom - zone)) / zone));
          deltaY = Math.round(6 + intensity * 18);
        }

        if (deltaY !== 0) {
          if (el.scrollHeight > el.clientHeight + 2) {
            el.scrollTop += deltaY;
          } else {
            const mainEl = el.closest('main');
            if (mainEl && mainEl.scrollHeight > mainEl.clientHeight + 2) {
              mainEl.scrollTop += deltaY;
            } else {
              window.scrollBy({ top: deltaY });
            }
          }
        }
      }
      rafId = window.requestAnimationFrame(stepAutoScroll);
    };

    rafId = window.requestAnimationFrame(stepAutoScroll);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('dragover', handleWindowDragOver);
      window.removeEventListener('drop', clearDragPointer);
      window.removeEventListener('dragend', clearDragPointer);
    };
  }, [draggedRowId, canManageCRUD, isDraggableGrouping]);

  const handleGroupDrop = async (targetGroupKey: string, e: React.DragEvent) => {
    e.preventDefault();
    setDropTargetStatusKey(null);
    if (!canManageCRUD || !isDraggableGrouping) return;
    if (!targetGroupKey || targetGroupKey === 'Uncategorized') return;
    const droppedId = draggedRowId || e.dataTransfer.getData('text/plain');
    setDraggedRowId(null);
    if (!droppedId) return;
    const row = rows.find((r) => r.id === droppedId);
    if (!row) return;
    if (groupBy === 'status') {
      if ((row.status || '').trim() === targetGroupKey) return;
      await onInlineUpdate(droppedId, 'status', targetGroupKey);
    } else if (groupBy === 'color') {
      const currentColor = getHighlightTheme(projectHighlights?.[droppedId]).id;
      if (currentColor === targetGroupKey) return;
      setProjectHighlight(droppedId, targetGroupKey as ProjectHighlightThemeId, true);
    }
  };

  // Viewport-anchored portal for column Excel filter popover
  const [openHeaderCol, setOpenHeaderCol] = useState<GroupedColumnDef | null>(null);
  const [headerPopoverRect, setHeaderPopoverRect] = useState<{
    left: number;
    bottom: number;
  } | null>(null);
  const [headerSearchTerm, setHeaderSearchTerm] = useState('');

  const groupedSections = useMemo(() => {
    if (groupBy === 'none') {
      return [{ key: 'All Projects', items: rows }];
    }

    const map = new Map<string, GroupedTableProject[]>();
    for (const row of rows) {
      let key = 'Uncategorized';
      if (groupBy === 'status') {
        key = (row.status || '').trim() || 'Uncategorized';
      } else if (groupBy === 'priority') {
        key = (row.priority || '').trim() || 'Unset';
      } else if (groupBy === 'color') {
        key = getHighlightTheme(projectHighlights?.[row.id]).id;
      } else if (groupBy === 'segregation') {
        key = (row.segregation || '').trim() || 'Uncategorized';
      } else if (groupBy === 'typology') {
        key = (row.typology || '').trim() || 'Uncategorized';
      } else if (groupBy === 'project_owner') {
        key = (row.project_owner || '').trim() || 'Unassigned';
      }
      const list = map.get(key) || [];
      list.push(row);
      map.set(key, list);
    }

    const entries = Array.from(map.entries());
    if (groupBy === 'status') {
      entries.sort((a, b) => {
        const idxA = STATUS_GROUP_ORDER.indexOf(a[0]);
        const idxB = STATUS_GROUP_ORDER.indexOf(b[0]);
        return (idxA === -1 ? 99 : idxA) - (idxB === -1 ? 99 : idxB);
      });
    } else if (groupBy === 'priority') {
      entries.sort((a, b) => {
        const idxA = PRIORITY_GROUP_ORDER.indexOf(a[0]);
        const idxB = PRIORITY_GROUP_ORDER.indexOf(b[0]);
        return (idxA === -1 ? 99 : idxA) - (idxB === -1 ? 99 : idxB);
      });
    } else if (groupBy === 'color') {
      entries.sort((a, b) => getHighlightSortWeight(a[0]) - getHighlightSortWeight(b[0]));
    } else {
      entries.sort((a, b) => a[0].localeCompare(b[0]));
    }

    return entries.map(([key, items]) => ({ key, items }));
  }, [rows, groupBy, projectHighlights]);

  const toggleGroup = (key: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const displayedColumns = useMemo(
    () => (groupBy === 'status' ? columns.filter((col) => col.id !== 'status') : columns),
    [columns, groupBy]
  );

  const allRowIds = useMemo(() => rows.map((r) => r.id), [rows]);
  const allSelected = allRowIds.length > 0 && selectedIds.length === allRowIds.length;
  const totalColsSpan = displayedColumns.length + 1;

  const renderInlineFilterCell = (col: GroupedColumnDef) => {
    const activeVals = columnActiveFilters[col.id] || [];
    const activeVal = activeVals[0] || '';
    const isFiltered = activeVals.length > 0 && activeVal !== '__ALL__';

    if (col.id in QUICK_FILTER_SELECT_LABELS) {
      const { values: availableValues, counts: valueCounts } = getUniqueValuesForColumn(col.id);
      return (
        <select
          value={activeVal || '__ALL__'}
          onChange={(e) => onSetSingleFilter(col.id, e.target.value)}
          className={`w-full h-7 px-1.5 rounded-md text-[11px] font-medium border cursor-pointer focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/30 ${
            isFiltered
              ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
              : 'bg-[var(--surface)] text-[var(--ink)] border-[var(--border)]'
          }`}
        >
          <option value="__ALL__" className="bg-[var(--surface)] text-[var(--ink)]">
            {QUICK_FILTER_SELECT_LABELS[col.id]}
          </option>
          {availableValues.map((val) => (
            <option key={val} value={val} className="bg-[var(--surface)] text-[var(--ink)]">
              {val} ({valueCounts[val] ?? 0})
            </option>
          ))}
        </select>
      );
    }

    if (col.id === 'next_action' || col.id === 'last_activity') {
      return <span className="text-[11px] text-[var(--ink-secondary)] px-1">—</span>;
    }

    return (
      <div className="relative flex items-center">
        <input
          type="text"
          placeholder="Filter..."
          value={activeVal === '__ALL__' || activeVal === '__NONE__' ? '' : activeVal}
          onChange={(e) => onSetSingleFilter(col.id, e.target.value)}
          className={`w-full h-7 pl-2 pr-5 rounded-md text-[11px] border focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/30 ${
            isFiltered
              ? 'bg-[var(--accent)] text-white border-[var(--accent)] placeholder:text-white/75'
              : 'bg-[var(--surface)] text-[var(--ink)] border-[var(--border)] placeholder:text-[var(--ink-secondary)]'
          }`}
        />
        {isFiltered && (
          <button
            type="button"
            onClick={() => onRemoveFilter(col.id)}
            className="absolute right-1 text-[11px] text-white/85 hover:text-white cursor-pointer"
            title="Clear column filter"
          >
            ×
          </button>
        )}
      </div>
    );
  };

  const renderCell = (row: GroupedTableProject, col: GroupedColumnDef) => {
    switch (col.id) {
      case 'project_name': {
        const titleClean = (row.project_name || '').trim();
        const companyClean = (row.company_name || '').trim();
        const showCompanySubtext =
          Boolean(companyClean) &&
          companyClean.toLowerCase() !== titleClean.toLowerCase();
        return (
          <div className="flex items-center justify-between gap-2 min-w-0">
            <button
              type="button"
              onClick={() => onOpenDetail(row)}
              className="min-w-0 text-left flex-1 cursor-pointer group/name"
            >
              <div className="font-medium text-[var(--ink)] group-hover/name:text-[var(--accent)] truncate leading-tight">
                {titleClean || 'Untitled Project'}
              </div>
              {showCompanySubtext && (
                <div className="text-[12px] text-[var(--ink-secondary)] truncate leading-tight mt-0.5">
                  {companyClean}
                </div>
              )}
            </button>
            <div className="opacity-0 group-hover:opacity-100 flex items-center gap-1 shrink-0 transition-opacity">
              <button
                type="button"
                onClick={() => onOpenDetail(row)}
                title="Open detail drawer"
                className="p-1 rounded hover:bg-[var(--row-divider)] text-[var(--ink-secondary)] hover:text-[var(--ink)] cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
              {canManageCRUD && (
                <button
                  type="button"
                  onClick={() => onDeleteRow(row.id, row.project_name)}
                  title="Delete project"
                  className="p-1 rounded hover:bg-rose-500/10 text-[var(--ink-secondary)] hover:text-[var(--priority-critical)] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        );
      }

      case 'company_name':
        return (
          <input
            type="text"
            defaultValue={row.company_name || ''}
            readOnly={!canManageCRUD}
            placeholder="Company..."
            onBlur={(e) => {
              if (canManageCRUD && e.target.value !== (row.company_name || '')) {
                void onInlineUpdate(row.id, 'company_name', e.target.value);
              }
            }}
            className="w-full h-7 px-1.5 rounded bg-transparent hover:bg-[var(--bg)] border border-transparent focus:border-[var(--accent)] text-xs font-medium text-[var(--text)] focus:outline-none truncate"
          />
        );

      case 'referred_by':
        return (
          <input
            type="text"
            defaultValue={row.referred_by || ''}
            readOnly={!canManageCRUD}
            placeholder="—"
            onBlur={(e) => {
              if (canManageCRUD && e.target.value !== (row.referred_by || '')) {
                void onInlineUpdate(row.id, 'referred_by', e.target.value);
              }
            }}
            className="w-full h-7 px-1.5 rounded bg-transparent hover:bg-[var(--bg)] border border-transparent focus:border-[var(--accent)] text-xs text-[var(--muted)] focus:text-[var(--text)] focus:outline-none truncate"
          />
        );

      case 'sr_no':
        return (
          <input
            type="text"
            defaultValue={row.sr_no || ''}
            readOnly={!canManageCRUD}
            placeholder="—"
            onBlur={(e) => {
              if (canManageCRUD && e.target.value !== (row.sr_no || '')) {
                void onInlineUpdate(row.id, 'sr_no', e.target.value);
              }
            }}
            className="w-full h-7 px-1.5 text-center rounded bg-transparent hover:bg-[var(--bg)] border border-transparent focus:border-[var(--accent)] font-mono text-xs text-[var(--text)] focus:outline-none"
          />
        );

      case 'status':
        return (
          <div className="relative inline-flex items-center">
            <StatusPill status={row.status} className="pointer-events-none" />
            <select
              value={row.status || ''}
              onChange={(e) => void onInlineUpdate(row.id, 'status', e.target.value)}
              aria-label="Change status"
              className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
            >
              <option value="Lead">LEAD</option>
              <option value="WIP">WIP</option>
              <option value="ENQ">ENQ</option>
              <option value="REF">REF</option>
              <option value="Completed">Completed</option>
              <option value="Shelfed">Shelved</option>
            </select>
          </div>
        );

      case 'segregation':
        return (
          <select
            value={row.segregation || ''}
            onChange={(e) => void onInlineUpdate(row.id, 'segregation', e.target.value)}
            className="h-7 px-2 rounded-md border border-[var(--border)] bg-transparent text-xs font-medium text-[var(--ink)] cursor-pointer max-w-[130px] focus:outline-none focus:border-[var(--accent)]"
          >
            <option value="">—</option>
            {segregationOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        );

      case 'typology':
        return (
          <select
            value={row.typology || ''}
            onChange={(e) => void onInlineUpdate(row.id, 'typology', e.target.value)}
            className="h-7 px-2 rounded-md border border-[var(--border)] bg-transparent text-xs font-medium text-[var(--ink)] cursor-pointer max-w-[135px] focus:outline-none focus:border-[var(--accent)]"
          >
            <option value="">—</option>
            <option value="Turnkey">Turnkey</option>
            <option value="EPC">EPC</option>
            <option value="Architectural">Architectural</option>
            <option value="Self Redev">Self Redev</option>
            <option value="PMC">PMC</option>
          </select>
        );

      case 'priority':
        return (
          <div className="relative inline-flex items-center">
            <PriorityFlag priority={row.priority} className="pointer-events-none" />
            <select
              value={row.priority || ''}
              onChange={(e) => void onInlineUpdate(row.id, 'priority', e.target.value)}
              aria-label="Change priority"
              className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
            >
              <option value="">Unset</option>
              <option value="Critical">Critical</option>
              <option value="Urgent">Urgent</option>
              <option value="Important">Important</option>
              <option value="Other">Other</option>
            </select>
          </div>
        );

      case 'probability':
        return (
          <div className="relative inline-flex items-center">
            <ProbabilityMeter probability={row.probability} className="pointer-events-none" />
            <select
              value={row.probability || ''}
              onChange={(e) => void onInlineUpdate(row.id, 'probability', e.target.value)}
              aria-label="Change probability"
              className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
            >
              <option value="">—</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </select>
          </div>
        );

      case 'ticket_size':
        return (
          <div className="text-right font-mono text-xs font-medium text-[var(--ink)]">
            {!isValueUnlocked || isValueHidden ? (
              <span className="text-[var(--ink-secondary)]">₹ •••••</span>
            ) : (
              formatINR(Number(row.ticket_size) || 0)
            )}
          </div>
        );

      case 'project_owner':
        return (
          <select
            value={row.project_owner || ''}
            onChange={(e) => void onInlineUpdate(row.id, 'project_owner', e.target.value)}
            className="h-7 px-2 rounded-md border border-[var(--border)] bg-transparent text-xs font-medium text-[var(--ink)] cursor-pointer max-w-[120px] focus:outline-none focus:border-[var(--accent)]"
          >
            <option value="">Unassigned</option>
            <option value="Sarang">Sarang</option>
            <option value="Jayesh">Jayesh</option>
            <option value="Anagh">Anagh</option>
          </select>
        );

      case 'next_action': {
        const extra = projectExtrasMap[row.id];
        const nextActionText = extra?.next_action || extra?.next_milestone || '';
        const dueDateText = extra?.next_action_due || extra?.due_date || '';
        const overdue = isOverdueDate(dueDateText);

        return editingNextActionId === row.id ? (
          <input
            type="text"
            autoFocus
            value={nextActionDraft}
            onChange={(e) => setNextActionDraft(e.target.value)}
            onBlur={() => {
              setEditingNextActionId(null);
              if (nextActionDraft !== nextActionText) {
                void fetch('/api/project-details', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    projectId: row.id,
                    details: { next_action: nextActionDraft },
                  }),
                }).catch(() => {});
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              if (e.key === 'Escape') setEditingNextActionId(null);
            }}
            className="w-full h-7 px-2 rounded border border-[var(--accent)] bg-[var(--surface)] text-xs text-[var(--ink)] focus:outline-none"
          />
        ) : (
          <button
            type="button"
            onClick={() => {
              setEditingNextActionId(row.id);
              setNextActionDraft(nextActionText);
            }}
            className="w-full text-left flex items-center justify-between gap-2 cursor-pointer"
          >
            <span
              className={`truncate text-xs ${
                nextActionText ? 'text-[var(--ink)]' : 'text-[var(--ink-secondary)]'
              }`}
            >
              {nextActionText || 'Add next step...'}
            </span>
            {dueDateText && (
              <span
                className={`shrink-0 font-mono text-[11px] ${
                  overdue
                    ? 'text-[var(--priority-critical)] font-semibold'
                    : 'text-[var(--ink-secondary)]'
                }`}
              >
                {dueDateText}
              </span>
            )}
          </button>
        );
      }

      case 'team_value': {
        const teamMembers = (row.team || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        return (
          <button
            type="button"
            data-team-popover-trigger="true"
            onClick={(e) => onOpenTeamPopover(row.id, e.currentTarget)}
            className="inline-flex items-center cursor-pointer"
            title={
              teamMembers.length > 0 ? teamMembers.join(', ') : 'Assign team members'
            }
          >
            <AvatarStack
              members={teamMembers}
              maxVisible={3}
              emptySlot={
                <span className="h-6 px-2 rounded-full border border-dashed border-[var(--border)] text-[var(--ink-secondary)] text-xs inline-flex items-center gap-1 hover:border-[var(--accent)]">
                  <Users className="w-3 h-3" />
                  <span>Assign</span>
                </span>
              }
            />
          </button>
        );
      }

      case 'created_at':
        return (
          <span className="font-mono text-xs text-[var(--ink-secondary)] whitespace-nowrap">
            {row.created_at
              ? new Date(row.created_at).toLocaleDateString('en-IN', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                })
              : '—'}
          </span>
        );

      case 'last_activity':
        return (
          <div className="text-right font-mono text-xs text-[var(--ink-secondary)] whitespace-nowrap">
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3 h-3 opacity-60" />
              {formatRelative(row.last_updated_at || row.updated_at || row.created_at)}
            </span>
          </div>
        );

      default: {
        const val = customFieldValues[`${row.id}_${col.id}`] ?? '';
        return (
          <input
            type={col.type === 'number' ? 'number' : col.type === 'date' ? 'date' : 'text'}
            value={val}
            placeholder="—"
            onChange={(e) => onCustomFieldUpdate(row.id, col.id, e.target.value)}
            className="w-full h-7 px-1.5 rounded bg-transparent hover:bg-[var(--bg)] border border-transparent focus:border-[var(--accent)] text-xs text-[var(--text)] focus:outline-none"
          />
        );
      }
    }
  };

  return (
    <div className="relative flex-1 min-h-0 flex flex-col rounded-[20px] glass-strong overflow-hidden">
      {/* Sticky Quick Drop Dock when dragging a row in Status or Color grouping */}
      {draggedRowId && canManageCRUD && isDraggableGrouping && (
        <div
          onDragOver={(e) => e.preventDefault()}
          className="px-3 py-2 border-b border-[var(--row-divider)] bg-[var(--surface)] flex flex-wrap items-center gap-2 z-30 shadow-xs"
        >
          <span className="text-[11px] font-mono font-semibold text-[var(--ink-secondary)]">
            {groupBy === 'color'
              ? 'Drop on color (or drag near top/bottom edge to scroll):'
              : 'Drop on status (or drag near top/bottom edge to scroll):'}
          </span>
          {groupBy === 'color'
            ? ORDERED_PROJECT_HIGHLIGHT_THEMES.map((theme) => {
                const active = dropTargetStatusKey === theme.id;
                return (
                  <div
                    key={theme.id}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (dropTargetStatusKey !== theme.id) setDropTargetStatusKey(theme.id);
                    }}
                    onDragLeave={() => {
                      if (dropTargetStatusKey === theme.id) setDropTargetStatusKey(null);
                    }}
                    onDrop={(e) => void handleGroupDrop(theme.id, e)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border transition-all cursor-copy ${
                      active
                        ? 'bg-[var(--accent)] text-white border-[var(--accent)] scale-105 shadow-xs'
                        : 'bg-black/5 dark:bg-white/10 text-[var(--ink)] border-[var(--border)] hover:border-[var(--accent)]'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full border border-black/20 shrink-0"
                      style={{
                        backgroundColor: theme.id === 'none' ? 'transparent' : theme.accentHex,
                      }}
                    />
                    <span>{getHighlightDisplayName(theme.id)}</span>
                  </div>
                );
              })
            : (['WIP', 'Lead', 'ENQ', 'REF', 'Completed', 'Shelfed'] as const).map((statusTarget) => {
                const active = dropTargetStatusKey === statusTarget;
                return (
                  <div
                    key={statusTarget}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (dropTargetStatusKey !== statusTarget) setDropTargetStatusKey(statusTarget);
                    }}
                    onDragLeave={() => {
                      if (dropTargetStatusKey === statusTarget) setDropTargetStatusKey(null);
                    }}
                    onDrop={(e) => void handleGroupDrop(statusTarget, e)}
                    className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition-all cursor-copy ${
                      active
                        ? 'bg-[var(--accent)] text-white border-[var(--accent)] scale-105 shadow-xs'
                        : 'bg-black/5 dark:bg-white/10 text-[var(--ink)] border-[var(--border)] hover:border-[var(--accent)]'
                    }`}
                  >
                    {statusTarget}
                  </div>
                );
              })}
        </div>
      )}

      {/* Scrollable Table Container (Only table body scrolls; NO blur on individual rows/cells for 60fps) */}
      <div
        ref={tableScrollRef}
        onDragOver={(e) => {
          if (draggedRowId && isDraggableGrouping) {
            dragPointerYRef.current = e.clientY;
          }
        }}
        className="flex-1 min-h-0 overflow-auto"
      >
        <table className="w-full text-left border-collapse min-w-[1160px]">
          {/* Sticky Header (7% accent tint over surface) */}
          <thead
            style={{
              backgroundColor: 'color-mix(in srgb, var(--accent) 7%, var(--surface))',
            }}
            className="sticky top-0 z-20 border-b border-[var(--row-divider)]"
          >
            <tr className="h-9 text-[12px] font-medium text-[var(--ink-header)] select-none">
              <th className="w-10 px-3 text-center">
                <button
                  type="button"
                  onClick={() => onToggleSelectAll(allRowIds)}
                  className="inline-flex items-center justify-center text-[var(--ink-header)] hover:text-[var(--ink)] cursor-pointer"
                  aria-label="Select all visible rows"
                >
                  {allSelected ? (
                    <CheckSquare className="w-4 h-4 text-[var(--accent)]" />
                  ) : (
                    <Square className="w-4 h-4" />
                  )}
                </button>
              </th>

              {displayedColumns.map((col) => {
                const sortRule = sortRules.find((r) => (r.columnId || r.field) === col.id);
                const hasFilter = Boolean(columnActiveFilters[col.id]);
                const isMenuActive = openHeaderCol?.id === col.id;

                return (
                  <th
                    key={col.id}
                    draggable={Boolean(onColumnReorder)}
                    onDragStart={() => setDragColId(col.id)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragColId && dragColId !== col.id && onColumnReorder) {
                        onColumnReorder(dragColId, col.id);
                      }
                      setDragColId(null);
                    }}
                    style={{ minWidth: col.minWidth }}
                    className={`px-2.5 whitespace-nowrap ${
                      col.align === 'right'
                        ? 'text-right'
                        : col.align === 'center'
                        ? 'text-center'
                        : 'text-left'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (isMenuActive) {
                          setOpenHeaderCol(null);
                          setHeaderPopoverRect(null);
                        } else {
                          const rect = e.currentTarget.getBoundingClientRect();
                          setHeaderPopoverRect({ left: rect.left, bottom: rect.bottom });
                          setOpenHeaderCol(col);
                          setHeaderSearchTerm('');
                        }
                      }}
                      title="Drag to reorder • Click for Filter & Sort"
                      className={`w-full px-1.5 py-1 rounded-md inline-flex items-center justify-between gap-1 text-[12px] font-medium transition-colors cursor-pointer ${
                        hasFilter
                          ? 'bg-[var(--accent)] text-white'
                          : 'hover:bg-[var(--row-divider)] text-[var(--ink-header)] hover:text-[var(--ink)]'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1 truncate">
                        <GripHorizontal className="w-3 h-3 opacity-40 shrink-0" />
                        <span className="truncate">{col.label}</span>
                      </span>
                      <span className="inline-flex items-center gap-0.5 shrink-0">
                        {hasFilter && (
                          <Filter className="w-3 h-3 text-white fill-white" />
                        )}
                        {sortRule ? (
                          sortRule.direction === 'desc' ? (
                            <ArrowDown
                              className={`w-3 h-3 ${
                                hasFilter ? 'text-white' : 'text-[var(--accent)]'
                              }`}
                            />
                          ) : (
                            <ArrowUp
                              className={`w-3 h-3 ${
                                hasFilter ? 'text-white' : 'text-[var(--accent)]'
                              }`}
                            />
                          )
                        ) : (
                          <ChevronDown className="w-3 h-3 opacity-50" />
                        )}
                      </span>
                    </button>
                  </th>
                );
              })}
            </tr>

            {/* Optional Sub-Header Live Inline Filter Strip */}
            {showInlineFilterRow && (
              <tr className="h-9 bg-[var(--surface)] border-t border-[var(--row-divider)]">
                <th className="px-2 text-center font-mono text-[10px] text-[var(--ink-secondary)]">
                  FLT
                </th>
                {displayedColumns.map((col) => (
                  <th key={`flt-${col.id}`} className="px-2 py-1 font-normal">
                    {renderInlineFilterCell(col)}
                  </th>
                ))}
              </tr>
            )}
          </thead>

          <tbody className="divide-y divide-[var(--row-divider)] text-[13px] text-[var(--ink)]">
            {loading && rows.length === 0 ? (
              <tr>
                <td colSpan={totalColsSpan} className="py-14 text-center text-xs text-[var(--ink-secondary)]">
                  Loading workspace pipeline...
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={totalColsSpan} className="py-14 text-center text-xs text-[var(--ink-secondary)]">
                  No projects match the current filters.
                </td>
              </tr>
            ) : (
              groupedSections.map((section) => {
                const isCollapsed = Boolean(collapsedGroups[section.key]);
                const groupSum = section.items.reduce(
                  (sum, p) => sum + (Number(p.ticket_size) || 0),
                  0
                );

                return (
                  <React.Fragment key={section.key}>
                    {groupBy !== 'none' && (
                      <GroupHeader
                        groupKey={section.key}
                        groupBy={groupBy}
                        count={section.items.length}
                        isCollapsed={isCollapsed}
                        colSpan={totalColsSpan}
                        onToggle={() => toggleGroup(section.key)}
                        formattedTotal={
                          isValueUnlocked && !isValueHidden && groupSum > 0
                            ? formatINR(groupSum)
                            : null
                        }
                        isDropTarget={isDraggableGrouping && dropTargetStatusKey === section.key}
                        onDragOver={
                          canManageCRUD && isDraggableGrouping && section.key !== 'Uncategorized'
                            ? (e) => {
                                e.preventDefault();
                                if (dropTargetStatusKey !== section.key) {
                                  setDropTargetStatusKey(section.key);
                                }
                              }
                            : undefined
                        }
                        onDragLeave={
                          isDraggableGrouping
                            ? () => {
                                if (dropTargetStatusKey === section.key) {
                                  setDropTargetStatusKey(null);
                                }
                              }
                            : undefined
                        }
                        onDrop={(e) => void handleGroupDrop(section.key, e)}
                      />
                    )}

                    {!isCollapsed &&
                      section.items.map((row) => {
                        const isSelected = selectedIds.includes(row.id);
                        const isCritical =
                          String(row.priority || '').trim().toLowerCase() === 'critical';
                        const highlightTheme = getHighlightTheme(projectHighlights?.[row.id]);
                        const hasHighlight = highlightTheme.id !== 'none';
                        const canDragRow = canManageCRUD && isDraggableGrouping;
                        const isBeingDragged = draggedRowId === row.id;

                        return (
                          <tr
                            key={row.id}
                            draggable={canDragRow}
                            onDragStart={
                              canDragRow
                                ? (e) => {
                                    setDraggedRowId(row.id);
                                    e.dataTransfer.setData('text/plain', row.id);
                                    e.dataTransfer.effectAllowed = 'move';
                                  }
                                : undefined
                            }
                            onDragEnd={() => {
                              setDraggedRowId(null);
                              setDropTargetStatusKey(null);
                            }}
                            onDragOver={
                              canDragRow && section.key !== 'Uncategorized'
                                ? (e) => {
                                    e.preventDefault();
                                    if (dropTargetStatusKey !== section.key) {
                                      setDropTargetStatusKey(section.key);
                                    }
                                  }
                                : undefined
                            }
                            onDrop={
                              canDragRow
                                ? (e) => void handleGroupDrop(section.key, e)
                                : undefined
                            }
                            style={{
                              backgroundColor: isSelected
                                ? undefined
                                : hasHighlight
                                ? `color-mix(in srgb, ${highlightTheme.swatchHex} 22%, transparent)`
                                : undefined,
                              boxShadow: hasHighlight
                                ? `inset 4px 0 0 ${highlightTheme.accentHex}`
                                : isCritical
                                ? 'inset 2px 0 0 var(--priority-critical)'
                                : undefined,
                            }}
                            className={`h-10 group transition-colors ${
                              isBeingDragged ? 'opacity-45' : ''
                            } ${
                              isSelected
                                ? 'bg-[color-mix(in_srgb,var(--accent)_12%,transparent)]'
                                : 'bg-transparent hover:bg-[color-mix(in_srgb,var(--accent)_7%,transparent)]'
                            }`}
                          >
                            <td className="px-3 text-center">
                              <div className="inline-flex items-center justify-center gap-1">
                                {canDragRow && (
                                  <span
                                    title="Drag row to another status group"
                                    className="text-[var(--ink-secondary)] opacity-35 group-hover:opacity-100 cursor-grab active:cursor-grabbing"
                                  >
                                    <GripVertical className="w-3.5 h-3.5" />
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => onToggleSelectId(row.id)}
                                  className="inline-flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--ink)] cursor-pointer"
                                  aria-label={`Select ${row.project_name || 'project'}`}
                                >
                                  {isSelected ? (
                                    <CheckSquare className="w-4 h-4 text-[var(--accent)]" />
                                  ) : (
                                    <Square className="w-4 h-4 opacity-50 group-hover:opacity-100" />
                                  )}
                                </button>
                              </div>
                            </td>

                            {displayedColumns.map((col) => (
                              <td key={`${row.id}-${col.id}`} className="px-2.5 max-w-[260px]">
                                {renderCell(row, col)}
                              </td>
                            ))}
                          </tr>
                        );
                      })}

                    {!isCollapsed && groupBy !== 'none' && (
                      <tr className="h-8 bg-transparent hover:bg-[color-mix(in_srgb,var(--accent)_7%,transparent)]">
                        <td />
                        <td colSpan={displayedColumns.length} className="px-3">
                          <button
                            type="button"
                            onClick={() => onQuickAddInGroup(section.key)}
                            className="inline-flex items-center gap-1.5 text-xs text-[var(--ink-secondary)] hover:text-[var(--accent)] font-medium cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Add project in {section.key}</span>
                          </button>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Portal-anchored Excel Header Filter & Sort Popover */}
      {openHeaderCol &&
        headerPopoverRect &&
        typeof document !== 'undefined' &&
        (() => {
          const { values: allValues, counts: valueCounts } = getUniqueValuesForColumn(
            openHeaderCol.id
          );
          const currentlySelected = columnActiveFilters[openHeaderCol.id] ?? allValues;
          const visibleOptions = allValues.filter((v) =>
            v.toLowerCase().includes(headerSearchTerm.toLowerCase())
          );
          const hasFilter = Boolean(columnActiveFilters[openHeaderCol.id]);
          const activeSort = sortRules.find(
            (r) => (r.columnId || r.field) === openHeaderCol.id
          );

          return createPortal(
            <div
              className="fixed inset-0 z-[9990]"
              onClick={() => {
                setOpenHeaderCol(null);
                setHeaderPopoverRect(null);
              }}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                style={{
                  position: 'fixed',
                  top: Math.min(window.innerHeight - 420, headerPopoverRect.bottom + 6),
                  left: Math.max(12, Math.min(headerPopoverRect.left, window.innerWidth - 320)),
                  width: '300px',
                }}
                className="rounded-[20px] glass-strong p-3 space-y-2.5 text-xs text-[var(--text)]"
              >
                <div className="flex items-center justify-between pb-1.5 border-b border-[var(--border)]">
                  <span className="font-semibold">{openHeaderCol.label}</span>
                  {activeSort && (
                    <button
                      type="button"
                      onClick={() => onClearSort(openHeaderCol.id)}
                      className="text-[11px] text-rose-500 hover:underline cursor-pointer"
                    >
                      Clear sort
                    </button>
                  )}
                </div>

                {/* Sort Buttons */}
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onSortCommand(openHeaderCol.id, 'asc');
                      setOpenHeaderCol(null);
                    }}
                    className={`h-7 px-2 rounded-md border flex items-center justify-center gap-1 cursor-pointer ${
                      activeSort?.direction === 'asc'
                        ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                        : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)]'
                    }`}
                  >
                    <ArrowUp className="w-3 h-3" />
                    <span>Sort Asc</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSortCommand(openHeaderCol.id, 'desc');
                      setOpenHeaderCol(null);
                    }}
                    className={`h-7 px-2 rounded-md border flex items-center justify-center gap-1 cursor-pointer ${
                      activeSort?.direction === 'desc'
                        ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                        : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)]'
                    }`}
                  >
                    <ArrowDown className="w-3 h-3" />
                    <span>Sort Desc</span>
                  </button>
                </div>

                {/* Value Search + Checkboxes */}
                {allValues.length > 0 && (
                  <div className="space-y-2 pt-1 border-t border-[var(--border)]">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[var(--muted)] font-mono">
                        Values ({allValues.length})
                      </span>
                      <div className="flex items-center gap-2 font-medium">
                        {headerSearchTerm.trim() ? (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                onSelectMatchingColumn(
                                  openHeaderCol.id,
                                  visibleOptions,
                                  allValues
                                )
                              }
                              className="text-[var(--accent)] hover:underline cursor-pointer"
                            >
                              Select Match
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onClearMatchingColumn(openHeaderCol.id, visibleOptions)
                              }
                              className="text-rose-500 hover:underline cursor-pointer"
                            >
                              Clear Match
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => onSelectAllColumn(openHeaderCol.id)}
                              className="text-[var(--accent)] hover:underline cursor-pointer"
                            >
                              Select All
                            </button>
                            <button
                              type="button"
                              onClick={() => onClearAllColumn(openHeaderCol.id)}
                              className="text-rose-500 hover:underline cursor-pointer"
                            >
                              Clear
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-[var(--muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        placeholder="Search values..."
                        value={headerSearchTerm}
                        onChange={(e) => setHeaderSearchTerm(e.target.value)}
                        autoFocus
                        className="w-full h-8 pl-8 pr-2.5 rounded-md border border-[var(--border)] bg-[var(--bg)] text-xs focus:outline-none focus:border-[var(--accent)]"
                      />
                    </div>

                    <div className="max-h-44 overflow-y-auto space-y-0.5 border border-[var(--border)] rounded-md p-1.5 bg-[var(--bg)]">
                      {visibleOptions.length === 0 ? (
                        <div className="py-4 text-center text-[var(--muted)]">No matches</div>
                      ) : (
                        visibleOptions.map((optVal) => {
                          const checked = currentlySelected.includes(optVal);
                          return (
                            <label
                              key={optVal}
                              className="flex items-center justify-between gap-2 px-2 py-1 rounded hover:bg-[var(--card)] cursor-pointer"
                            >
                              <span className="flex items-center gap-2 truncate">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    onToggleColumnValue(openHeaderCol.id, optVal, allValues)
                                  }
                                  className="w-3.5 h-3.5 cursor-pointer"
                                />
                                <span
                                  className={`truncate ${
                                    optVal === '(Blanks)' ? 'italic text-[var(--muted)]' : ''
                                  }`}
                                >
                                  {optVal}
                                </span>
                              </span>
                              <span className="font-mono text-[11px] text-[var(--muted)] shrink-0">
                                {valueCounts[optVal] ?? 0}
                              </span>
                            </label>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between pt-2 border-t border-[var(--border)]">
                  {hasFilter ? (
                    <button
                      type="button"
                      onClick={() => onSelectAllColumn(openHeaderCol.id)}
                      className="text-rose-500 hover:underline font-medium cursor-pointer"
                    >
                      Reset Filter
                    </button>
                  ) : (
                    <span className="text-[11px] text-[var(--muted)]">Cascading filter</span>
                  )}

                  {canManageCRUD && onEditColumn && onDeleteColumn && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const target = openHeaderCol;
                          setOpenHeaderCol(null);
                          onEditColumn(target);
                        }}
                        className="p-1.5 rounded border border-[var(--border)] hover:bg-[var(--bg)] cursor-pointer"
                        title="Edit Column"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const id = openHeaderCol.id;
                          setOpenHeaderCol(null);
                          onDeleteColumn(id);
                        }}
                        className="p-1.5 rounded border border-rose-500/30 text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                        title="Delete Column"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>,
            document.body
          );
        })()}

      {/* Floating Bulk Action Bar when >=1 rows checked */}
      {selectedIds.length > 0 && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 flex flex-wrap items-center gap-2 px-3.5 py-2 rounded-lg bg-[var(--accent-strong)] text-white border border-white/15 shadow-lg text-xs">
          <span className="font-mono font-semibold text-white">
            {selectedIds.length} selected
          </span>
          <span className="h-4 w-px bg-white/15" />

          <select
            defaultValue=""
            onChange={(e) => {
              if (!e.target.value) return;
              void onBulkUpdate(selectedIds, { status: e.target.value });
              e.target.value = '';
            }}
            className="h-7 px-2 rounded bg-white/10 border border-white/15 text-xs text-white cursor-pointer focus:outline-none"
          >
            <option value="" className="text-black">
              Set Status...
            </option>
            <option value="Lead" className="text-black">
              LEAD
            </option>
            <option value="WIP" className="text-black">
              WIP
            </option>
            <option value="ENQ" className="text-black">
              ENQ
            </option>
            <option value="REF" className="text-black">
              REF
            </option>
            <option value="Completed" className="text-black">
              Completed
            </option>
            <option value="Shelfed" className="text-black">
              Shelved
            </option>
          </select>

          <select
            defaultValue=""
            onChange={(e) => {
              if (!e.target.value) return;
              void onBulkUpdate(selectedIds, { priority: e.target.value });
              e.target.value = '';
            }}
            className="h-7 px-2 rounded bg-white/10 border border-white/15 text-xs text-white cursor-pointer focus:outline-none"
          >
            <option value="" className="text-black">
              Set Priority...
            </option>
            <option value="Critical" className="text-black">
              Critical
            </option>
            <option value="Urgent" className="text-black">
              Urgent
            </option>
            <option value="Important" className="text-black">
              Important
            </option>
            <option value="Other" className="text-black">
              Other
            </option>
          </select>

          {canManageCRUD && onBulkDelete && (
            <button
              type="button"
              onClick={() => void onBulkDelete(selectedIds)}
              className="h-7 px-2.5 rounded bg-rose-500/20 hover:bg-rose-500/35 text-rose-200 font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              <span>Delete</span>
            </button>
          )}

          <button
            type="button"
            onClick={onClearSelection}
            className="h-7 px-2 rounded text-white/70 hover:text-white cursor-pointer"
          >
            Clear
          </button>
        </div>
      )}
    </div>
  );
}
