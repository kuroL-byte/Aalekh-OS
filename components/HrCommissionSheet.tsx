'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createClient } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';
import { isExecutiveRole } from '@/lib/projectAccess';
import { studioToast } from '@/lib/toast';
import type { HrProjectNote } from '@/app/api/project-details/route';
import ProjectChatBox from '@/components/ProjectChatBox';
import {
  PROJECT_HIGHLIGHTS_EVENT,
  PROJECT_HIGHLIGHT_THEMES,
  ProjectHighlightMap,
  ProjectHighlightThemeId,
  getHighlightTheme,
  getProjectHighlights,
} from '@/lib/projectHighlights';

interface ColumnDef {
  id: string;
  label: string;
  minWidth: string;
  align?: 'left' | 'center' | 'right';
  locked?: boolean;
  isCustom?: boolean;
  type?: 'text' | 'number' | 'date';
}

interface SortRule {
  columnId: string;
  field?: string;
  direction: 'asc' | 'desc';
}

const getRuleColumnId = (rule?: SortRule | null): string => rule?.columnId || rule?.field || '';

const PRIORITY_WEIGHTS: Record<string, number> = {
  critical: 40,
  urgent: 30,
  important: 20,
  other: 10,
};

const PROBABILITY_WEIGHTS: Record<string, number> = {
  high: 30,
  medium: 20,
  low: 10,
};

const STATUS_WEIGHTS: Record<string, number> = {
  wip: 60,
  lead: 50,
  enq: 40,
  ref: 30,
  completed: 20,
  shelfed: 10,
};

const SEGREGATION_WEIGHTS: Record<string, number> = {
  'hot lead': 95,
  'warm lead': 85,
  'cold lead': 75,
  design: 68,
  approval: 66,
  procurement: 64,
  execution: 62,
  interior: 60,
  wip: 55,
  lead: 50,
  enq: 40,
  ref: 30,
  completed: 20,
  shelfed: 10,
};

const TYPOLOGY_WEIGHTS: Record<string, number> = {
  turnkey: 50,
  'turn-key': 50,
  epc: 40,
  architectural: 30,
  'self redev': 20,
  'self-re-development': 20,
  'self-re-dev': 20,
  pmc: 10,
};

const DEFAULT_SORT_RULES: SortRule[] = [
  { columnId: 'company_name', field: 'company_name', direction: 'asc' },
];

const ALL_TIE_BREAKER_COLUMNS: SortRule[] = [
  { columnId: 'priority', field: 'priority', direction: 'desc' },
  { columnId: 'probability', field: 'probability', direction: 'desc' },
  { columnId: 'status', field: 'status', direction: 'desc' },
  { columnId: 'segregation', field: 'segregation', direction: 'desc' },
  { columnId: 'typology', field: 'typology', direction: 'desc' },
  { columnId: 'company_name', field: 'company_name', direction: 'asc' },
  { columnId: 'project_name', field: 'project_name', direction: 'asc' },
  { columnId: 'project_owner', field: 'project_owner', direction: 'asc' },
  { columnId: 'team_value', field: 'team_value', direction: 'desc' },
  { columnId: 'hr_notes', field: 'hr_notes', direction: 'desc' },
  { columnId: 'sr_no', field: 'sr_no', direction: 'asc' },
  { columnId: 'created_at', field: 'created_at', direction: 'desc' },
];

const HR_RESTRICTED_COLUMNS = new Set(['referred_by', 'ticket_size']);

import { formatISTTime } from '@/lib/shiftGovernance';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Building2,
  Check,
  Columns3,
  Edit2,
  FileSpreadsheet,
  Filter,
  Loader2,
  Lock,
  MessageSquare,
  Pin,
  PinOff,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  Table as TableIcon,
  Trash2,
  User,
  X,
} from 'lucide-react';

interface SheetRow {
  id: string;
  company_name: string;
  project_name: string;
  referred_by: string;
  probability: string;
  priority: string;
  status: string;
  segregation?: string;
  typology: string;
  ticket_size: number;
  project_owner: string;
  team: string;
  team_value: number;
  sr_no?: string;
  created_at: string;
  last_updated_at?: string | null;
  has_unread_ceo_update?: boolean;
}

interface SheetNote {
  id: string;
  project_id: string;
  content: string;
  author_name: string;
  category?: string;
  created_at: string;
}

const SHEET_DEFAULT_COLUMNS: ColumnDef[] = [
  { id: 'company_name', label: 'Company Name', minWidth: '170px', align: 'left', locked: true },
  { id: 'project_name', label: 'Project', minWidth: '260px', align: 'left', locked: true },
  { id: 'sr_no', label: 'Sr. No.', minWidth: '90px', align: 'center' },
  { id: 'probability', label: 'Probability', minWidth: '130px', align: 'center' },
  { id: 'priority', label: 'Priority', minWidth: '130px', align: 'center' },
  { id: 'status', label: 'Status', minWidth: '120px', align: 'center' },
  { id: 'segregation', label: 'Segregation', minWidth: '140px', align: 'center' },
  { id: 'typology', label: 'Typology', minWidth: '150px', align: 'center' },
  { id: 'project_owner', label: 'Project Owner', minWidth: '130px', align: 'center' },
  { id: 'team_value', label: 'Team', minWidth: '170px', align: 'left' },
  { id: 'hr_notes', label: 'HR Notes', minWidth: '250px', align: 'left' },
  { id: 'created_at', label: 'Date Added', minWidth: '130px', align: 'center' },
];

const INITIAL_SHEET_VISIBLE_COLS = [
  'company_name',
  'project_name',
  'probability',
  'priority',
  'status',
  'segregation',
  'typology',
  'project_owner',
  'team_value',
  'hr_notes',
];

export default function HrCommissionSheet() {
  const { user } = useAuth();
  const supabase = useMemo(() => createClient(), []);

  const isHrUser = (user?.department || '').toLowerCase().trim() === 'hr';
  const isCeoOrExec = isExecutiveRole(user?.department, user?.role_title, user?.designation);

  const [rows, setRows] = useState<SheetRow[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [columns, setColumns] = useState<ColumnDef[]>(SHEET_DEFAULT_COLUMNS);
  const [visibleColumnIds, setVisibleColumnIds] = useState<string[]>(INITIAL_SHEET_VISIBLE_COLS);
  const [customFieldValues, setCustomFieldValues] = useState<Record<string, string>>({});
  const [isColumnLocked, setIsColumnLocked] = useState<boolean>(true);

  const [sortRules, setSortRules] = useState<SortRule[]>(DEFAULT_SORT_RULES);
  const [columnFilters, setColumnFilters] = useState<Record<string, string>>({});
  const [isColumnMenuOpen, setIsColumnMenuOpen] = useState<boolean>(false);
  const columnMenuRef = useRef<HTMLDivElement | null>(null);

  const [highlights, setHighlights] = useState<ProjectHighlightMap>({});
  const [colorFilter, setColorFilter] = useState<'ALL' | 'HIGHLIGHTED' | ProjectHighlightThemeId>('ALL');

  // Synced HR Notes State
  const [hrNotesByProject, setHrNotesByProject] = useState<Record<string, HrProjectNote[]>>({});
  const [hrNoteDraft, setHrNoteDraft] = useState<string>('');
  const [savingHrNote, setSavingHrNote] = useState<boolean>(false);
  const [editingHrNoteId, setEditingHrNoteId] = useState<string | null>(null);
  const [editingHrNoteText, setEditingHrNoteText] = useState<string>('');
  const [ceoCommentDrafts, setCeoCommentDrafts] = useState<Record<string, string>>({});
  const [savingCommentNoteId, setSavingCommentNoteId] = useState<string | null>(null);

  // Viewable Project Drawer State
  const [viewProject, setViewProject] = useState<SheetRow | null>(null);
  const [drawerTab, setDrawerTab] = useState<'details' | 'chat'>('details');
  const [viewNotes, setViewNotes] = useState<SheetNote[]>([]);
  const [loadingViewNotes, setLoadingViewNotes] = useState<boolean>(false);

  // Sync pastel highlights
  useEffect(() => {
    const syncHighlights = () => setHighlights(getProjectHighlights());
    syncHighlights();
    window.addEventListener(PROJECT_HIGHLIGHTS_EVENT, syncHighlights);
    return () => window.removeEventListener(PROJECT_HIGHLIGHTS_EVENT, syncHighlights);
  }, []);

  // Sync custom columns / overrides from localStorage if present
  useEffect(() => {
    try {
      const savedDeletedRaw = localStorage.getItem('ceo_matrix_deleted_columns');
      const deletedSet = new Set<string>(savedDeletedRaw ? JSON.parse(savedDeletedRaw) : []);
      const savedOverridesRaw = localStorage.getItem('ceo_matrix_column_overrides');
      const overrides: Record<string, Partial<ColumnDef>> = savedOverridesRaw
        ? JSON.parse(savedOverridesRaw)
        : {};
      const savedColsRaw = localStorage.getItem('ceo_matrix_custom_columns');
      const customCols: ColumnDef[] = savedColsRaw ? JSON.parse(savedColsRaw) : [];

      setColumns((prev) => {
        const base = prev.filter((c) => !deletedSet.has(c.id) && !HR_RESTRICTED_COLUMNS.has(c.id));
        const existingIds = new Set(base.map((c) => c.id));
        const extra = Array.isArray(customCols)
          ? customCols.filter(
              (c) =>
                !existingIds.has(c.id) &&
                !deletedSet.has(c.id) &&
                !HR_RESTRICTED_COLUMNS.has(c.id)
            )
          : [];
        return [...base, ...extra].map((c) => (overrides[c.id] ? { ...c, ...overrides[c.id] } : c));
      });

      const savedVals = localStorage.getItem('ceo_matrix_custom_field_values');
      if (savedVals) setCustomFieldValues(JSON.parse(savedVals));

      const savedVisible = localStorage.getItem('ceo_matrix_visible_columns');
      if (savedVisible) {
        const parsed = JSON.parse(savedVisible);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const cleaned = parsed.filter(
            (id: string) => !deletedSet.has(id) && !HR_RESTRICTED_COLUMNS.has(id)
          );
          if (!cleaned.includes('hr_notes')) {
            cleaned.push('hr_notes');
          }
          const segSeeded = localStorage.getItem('hr_sheet_segregation_seeded_v1');
          if (!segSeeded && !deletedSet.has('segregation') && !cleaned.includes('segregation')) {
            const stIdx = cleaned.indexOf('status');
            if (stIdx !== -1) cleaned.splice(stIdx + 1, 0, 'segregation');
            else cleaned.push('segregation');
            localStorage.setItem('hr_sheet_segregation_seeded_v1', '1');
          }
          setVisibleColumnIds(cleaned);
        }
      }
    } catch {
      // ignore local storage errors
    }
  }, []);

  // Close column menu outside click
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (columnMenuRef.current && !columnMenuRef.current.contains(e.target as Node)) {
        setIsColumnMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const fetchSheetData = async () => {
    setLoading(true);
    try {
      const [{ data }, detailsRes] = await Promise.all([
        supabase.from('ceo_pipeline_projects').select('*').order('created_at', { ascending: true }),
        fetch('/api/project-details', { cache: 'no-store' }).catch(() => null),
      ]);

      let allDetails: Record<string, any> = {};
      if (detailsRes && detailsRes.ok) {
        const dJson = await detailsRes.json().catch(() => null);
        if (dJson?.success && dJson.allDetails) {
          allDetails = dJson.allDetails;
        }
      }

      if (data) {
        const enriched = data.map((d: any) => ({
          ...d,
          segregation:
            (d.segregation && String(d.segregation).trim()) ||
            (allDetails?.[d.id]?.segregation && String(allDetails[d.id].segregation).trim()) ||
            (d.status && String(d.status).trim()) ||
            '',
          company_name:
            d.company_name !== undefined && d.company_name !== null
              ? d.company_name
              : d.project_name?.includes('Croda')
              ? 'Croda'
              : d.project_name?.includes('MAN')
              ? 'MAN Group'
              : '',
        }));
        setRows(enriched as SheetRow[]);
      }
    } finally {
      setLoading(false);
    }
  };

  const fetchHrNotes = async () => {
    try {
      const res = await fetch('/api/hr/project-notes', { cache: 'no-store' });
      const data = await res.json();
      if (data?.success && data.hrNotesByProject) {
        setHrNotesByProject(data.hrNotesByProject);
      }
    } catch {
      // non-blocking
    }
  };

  useEffect(() => {
    fetchSheetData();
    fetchHrNotes();

    const channel = supabase
      .channel('hr_viewable_commission_sheet')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'ceo_pipeline_projects' },
        () => {
          fetchSheetData();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'project_notes' },
        () => {
          fetchHrNotes();
        }
      )
      .subscribe();

    const onHrNotesSync = () => fetchHrNotes();
    window.addEventListener('archemist_hr_notes_updated', onHrNotesSync);

    return () => {
      supabase.removeChannel(channel);
      window.removeEventListener('archemist_hr_notes_updated', onHrNotesSync);
    };
  }, [supabase]);

  const handleAddHrNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!viewProject?.id || !hrNoteDraft.trim() || !isHrUser) return;
    setSavingHrNote(true);
    try {
      const res = await fetch('/api/hr/project-notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_note',
          projectId: viewProject.id,
          projectName: viewProject.project_name,
          content: hrNoteDraft.trim(),
          userId: user?.id,
          userEmail: user?.email,
          userName: user?.full_name || user?.email,
          userDepartment: user?.department,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to add HR note');

      setHrNotesByProject((prev) => ({
        ...prev,
        [viewProject.id]: data.notes || [],
      }));
      setHrNoteDraft('');
      window.dispatchEvent(new Event('archemist_hr_notes_updated'));
      studioToast.success('HR Note Synced', 'Saved and synced live with CEO Dashboard.');
    } catch (err: any) {
      studioToast.error('Save Failed', err?.message || 'Unable to save HR note');
    } finally {
      setSavingHrNote(false);
    }
  };

  const handleSaveEditHrNote = async (noteId: string) => {
    if (!viewProject?.id || !editingHrNoteText.trim() || !isHrUser) return;
    setSavingHrNote(true);
    try {
      const res = await fetch('/api/hr/project-notes', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: viewProject.id,
          noteId,
          content: editingHrNoteText.trim(),
          userId: user?.id,
          userEmail: user?.email,
          userName: user?.full_name || user?.email,
          userDepartment: user?.department,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to edit HR note');

      setHrNotesByProject((prev) => ({
        ...prev,
        [viewProject.id]: data.notes || [],
      }));
      setEditingHrNoteId(null);
      setEditingHrNoteText('');
      window.dispatchEvent(new Event('archemist_hr_notes_updated'));
      studioToast.success('HR Note Updated', 'Updated note synced with CEO Dashboard.');
    } catch (err: any) {
      studioToast.error('Update Failed', err?.message || 'Unable to edit HR note');
    } finally {
      setSavingHrNote(false);
    }
  };

  const handleDeleteHrNote = async (noteId: string) => {
    if (!viewProject?.id || !isHrUser) return;
    try {
      const qs = new URLSearchParams({
        projectId: viewProject.id,
        noteId,
        ...(user?.id ? { userId: user.id } : {}),
        ...(user?.email ? { userEmail: user.email } : {}),
        ...(user?.department ? { userDepartment: user.department } : {}),
      });
      const res = await fetch(`/api/hr/project-notes?${qs.toString()}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Delete failed');

      setHrNotesByProject((prev) => ({
        ...prev,
        [viewProject.id]: data.notes || [],
      }));
      window.dispatchEvent(new Event('archemist_hr_notes_updated'));
      studioToast.info('HR Note Deleted', 'Removed from synced project notes.');
    } catch (err: any) {
      studioToast.error('Delete Failed', err?.message || 'Unable to delete HR note');
    }
  };

  const handlePostCeoComment = async (noteId: string) => {
    const commentText = (ceoCommentDrafts[noteId] || '').trim();
    if (!viewProject?.id || !commentText || !isCeoOrExec) return;
    setSavingCommentNoteId(noteId);
    try {
      const res = await fetch('/api/hr/project-notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'add_comment',
          projectId: viewProject.id,
          projectName: viewProject.project_name,
          noteId,
          content: commentText,
          userId: user?.id,
          userEmail: user?.email,
          userName: user?.full_name || user?.email,
          userDepartment: user?.department,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to add comment');

      setHrNotesByProject((prev) => ({
        ...prev,
        [viewProject.id]: data.notes || [],
      }));
      setCeoCommentDrafts((prev) => ({ ...prev, [noteId]: '' }));
      window.dispatchEvent(new Event('archemist_hr_notes_updated'));
      studioToast.success('Comment Posted', 'Comment synced with HR notes.');
    } catch (err: any) {
      studioToast.error('Comment Failed', err?.message || 'Unable to add comment');
    } finally {
      setSavingCommentNoteId(null);
    }
  };

  // Fetch notes when inspecting a project in the viewable drawer
  useEffect(() => {
    if (!viewProject?.id) return;
    let cancelled = false;
    async function loadNotes() {
      setLoadingViewNotes(true);
      try {
        const { data } = await supabase
          .from('project_notes')
          .select('*')
          .eq('project_id', viewProject!.id)
          .order('created_at', { ascending: false });
        if (!cancelled) {
          setViewNotes((data as SheetNote[]) || []);
        }
      } catch {
        if (!cancelled) setViewNotes([]);
      } finally {
        if (!cancelled) setLoadingViewNotes(false);
      }
    }
    loadNotes();
    return () => {
      cancelled = true;
    };
  }, [viewProject, supabase]);

  const parseTeamMembers = (teamStr?: string): string[] => {
    if (!teamStr) return [];
    return teamStr
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  };

  const visibleColumns = useMemo(() => {
    return columns.filter((col) => visibleColumnIds.includes(col.id));
  }, [columns, visibleColumnIds]);

  const uniqueValuesByCol = useMemo(() => {
    const map: Record<string, string[]> = {};
    ['probability', 'priority', 'status', 'segregation', 'typology', 'project_owner'].forEach((field) => {
      const vals = Array.from(
        new Set(rows.map((r) => String((r as any)[field] || '').trim()).filter(Boolean))
      ).sort();
      map[field] = vals;
    });
    const teamVals = Array.from(
      new Set(rows.flatMap((r) => parseTeamMembers(r.team)))
    ).sort();
    map['team_value'] = teamVals;
    return map;
  }, [rows]);

  const filteredRows = useMemo(() => {
    return rows.filter((item) => {
      if (colorFilter === 'HIGHLIGHTED') {
        if (!highlights[item.id]) return false;
      } else if (colorFilter !== 'ALL') {
        if (highlights[item.id] !== colorFilter) return false;
      }

      for (const [colKey, termRaw] of Object.entries(columnFilters)) {
        const term = termRaw.trim();
        if (!term || term === '__ALL__') continue;

        if (colKey === 'hr_notes') {
          const pNotes = hrNotesByProject[item.id] || [];
          const haystack = pNotes
            .map((n) => `${n.content} ${(n.comments || []).map((c) => c.content).join(' ')}`)
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(term.toLowerCase())) return false;
        } else if (colKey === 'team_value') {
          const members = parseTeamMembers(item.team);
          if (!members.some((m) => m.toLowerCase() === term.toLowerCase())) {
            return false;
          }
        } else if (
          colKey === 'company_name' ||
          colKey === 'project_name'
        ) {
          const val = String((item as any)[colKey] || '').toLowerCase();
          if (!val.includes(term.toLowerCase())) return false;
        } else {
          const val = String(
            (item as any)[colKey] ?? customFieldValues[`${item.id}_${colKey}`] ?? ''
          ).trim();
          if (val.toLowerCase() !== term.toLowerCase()) return false;
        }
      }
      return true;
    });
  }, [rows, columnFilters, customFieldValues, hrNotesByProject, colorFilter, highlights]);

  const getSortWeightOrValue = (columnId: string, val: any, rowId?: string): number | string => {
    if (columnId === 'hr_notes' && rowId) {
      return (hrNotesByProject[rowId] || []).length;
    }
    if (val === undefined || val === null) return '';
    const str = String(val).trim();
    if (!str) return '';
    const lower = str.toLowerCase();
    if (columnId === 'priority') return PRIORITY_WEIGHTS[lower] ?? 1;
    if (columnId === 'probability') return PROBABILITY_WEIGHTS[lower] ?? 1;
    if (columnId === 'status') return STATUS_WEIGHTS[lower] ?? 1;
    if (columnId === 'segregation') return SEGREGATION_WEIGHTS[lower] ?? 1;
    if (columnId === 'typology') return TYPOLOGY_WEIGHTS[lower] ?? 1;
    if (columnId === 'team_value') {
      return isNaN(Number(str)) ? 0 : Number(str);
    }
    if (columnId === 'created_at') return new Date(str).getTime() || 0;
    return str;
  };

  const sortedRows = useMemo(() => {
    const effectiveSortRules: SortRule[] = [
      ...sortRules,
      ...ALL_TIE_BREAKER_COLUMNS.filter(
        (tb) => !sortRules.some((sr) => getRuleColumnId(sr) === tb.columnId)
      ),
    ];

    return [...filteredRows].sort((a, b) => {
      for (const rule of effectiveSortRules) {
        const colId = getRuleColumnId(rule);
        if (!colId) continue;

        const rawA = (a as any)[colId] ?? customFieldValues[`${a.id}_${colId}`];
        const rawB = (b as any)[colId] ?? customFieldValues[`${b.id}_${colId}`];

        if (colId === 'hr_notes') {
          const cntA = (hrNotesByProject[a.id] || []).length;
          const cntB = (hrNotesByProject[b.id] || []).length;
          if (cntA !== cntB) return rule.direction === 'desc' ? cntB - cntA : cntA - cntB;
          continue;
        }

        const isEmptyA = rawA === undefined || rawA === null || String(rawA).trim() === '';
        const isEmptyB = rawB === undefined || rawB === null || String(rawB).trim() === '';

        if (isEmptyA && !isEmptyB) return 1;
        if (!isEmptyA && isEmptyB) return -1;
        if (isEmptyA && isEmptyB) continue;

        const valA = getSortWeightOrValue(colId, rawA, a.id);
        const valB = getSortWeightOrValue(colId, rawB, b.id);

        if (typeof valA === 'number' && typeof valB === 'number') {
          if (valA !== valB) return rule.direction === 'desc' ? valB - valA : valA - valB;
        } else {
          const cmp = String(valA).localeCompare(String(valB), undefined, {
            sensitivity: 'base',
            numeric: true,
          });
          if (cmp !== 0) return rule.direction === 'desc' ? -cmp : cmp;
        }
      }
      return 0;
    });
  }, [filteredRows, sortRules, customFieldValues, hrNotesByProject]);

  const handleToggleSort = (colId: string) => {
    setSortRules((prev) => {
      const current = prev[0];
      const currentId = getRuleColumnId(current);
      if (currentId === colId) {
        return [
          {
            columnId: colId,
            field: colId,
            direction: current.direction === 'asc' ? 'desc' : 'asc',
          },
        ];
      }
      return [{ columnId: colId, field: colId, direction: 'asc' }];
    });
  };

  const getColumnStickyStyle = (colId: string) => {
    if (!isColumnLocked) return { isSticky: false, left: 0, isBorder: false };
    const visibleIndex = visibleColumns.findIndex((c) => c.id === colId);
    if (visibleIndex === -1) return { isSticky: false, left: 0, isBorder: false };

    const isLockedCol = colId === 'company_name' || colId === 'project_name';
    if (!isLockedCol) return { isSticky: false, left: 0, isBorder: false };

    let leftOffset = 48;
    for (let i = 0; i < visibleIndex; i++) {
      const prevCol = visibleColumns[i];
      if (prevCol.id === 'company_name' || prevCol.id === 'project_name') {
        leftOffset += prevCol.id === 'company_name' ? 170 : 260;
      }
    }

    const nextCol = visibleColumns[visibleIndex + 1];
    const isLastLocked =
      !nextCol || !(nextCol.id === 'company_name' || nextCol.id === 'project_name');

    return { isSticky: true, left: leftOffset, isBorder: isLastLocked };
  };

  const formatINR = (val: number) =>
    new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(val || 0);

  const getProbabilityBadge = (prob: string) => {
    switch (prob) {
      case 'High':
        return 'bg-[#0f6b43] text-white border-transparent';
      case 'Medium':
        return 'bg-[#1b72e8] text-white border-transparent';
      case 'Low':
        return 'bg-[#d93025] text-white border-transparent';
      default:
        return 'bg-zinc-50 text-zinc-400 border-zinc-200';
    }
  };

  const getPriorityBadge = (prio: string) => {
    switch (prio) {
      case 'Critical':
        return 'bg-[#a50e0e] text-white';
      case 'Urgent':
        return 'bg-[#fce8e6] text-[#c5221f] border border-[#ea4335]/30 font-bold';
      case 'Important':
        return 'bg-[#fef7e0] text-[#b06000] border border-[#f9ab00]/40 font-bold';
      case 'Other':
        return 'bg-zinc-100 text-zinc-700 font-bold';
      default:
        return 'bg-zinc-50 text-zinc-400 border-zinc-200';
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'Lead':
        return 'bg-[#fef3d6] text-[#b06000] font-bold border border-[#f9ab00]/40';
      case 'WIP':
        return 'bg-[#e6f4ea] text-[#137333] font-bold border border-[#34a853]/40';
      case 'ENQ':
        return 'bg-[#f3e8fd] text-[#7627bb] font-bold border border-[#9334e6]/30';
      case 'REF':
        return 'bg-[#e0f2fe] text-[#0369a1] font-bold border border-[#0284c7]/30';
      case 'Completed':
        return 'bg-[#053229] text-[#E1D4C2] font-bold';
      case 'Shelfed':
        return 'bg-zinc-200 text-zinc-600 font-bold';
      default:
        return 'bg-zinc-50 text-zinc-400 border-zinc-200';
    }
  };

  const getSegregationBadge = (seg: string) => {
    switch ((seg || '').trim().toLowerCase()) {
      case 'hot lead':
        return 'bg-rose-100 text-rose-800 font-bold border border-rose-300';
      case 'warm lead':
        return 'bg-amber-100 text-amber-800 font-bold border border-amber-300';
      case 'cold lead':
        return 'bg-sky-100 text-sky-800 font-bold border border-sky-300';
      case 'design':
        return 'bg-violet-100 text-violet-800 font-bold border border-violet-300';
      case 'approval':
        return 'bg-cyan-100 text-cyan-800 font-bold border border-cyan-300';
      case 'procurement':
        return 'bg-orange-100 text-orange-800 font-bold border border-orange-300';
      case 'execution':
        return 'bg-emerald-100 text-emerald-800 font-bold border border-emerald-300';
      case 'interior':
        return 'bg-fuchsia-100 text-fuchsia-800 font-bold border border-fuchsia-300';
      case 'lead':
        return 'bg-[#fef3d6] text-[#b06000] font-bold border border-[#f9ab00]/40';
      case 'wip':
        return 'bg-[#e6f4ea] text-[#137333] font-bold border border-[#34a853]/40';
      case 'enq':
        return 'bg-[#f3e8fd] text-[#7627bb] font-bold border border-[#9334e6]/30';
      case 'ref':
        return 'bg-[#e0f2fe] text-[#0369a1] font-bold border border-[#0284c7]/30';
      case 'completed':
        return 'bg-[#053229] text-[#E1D4C2] font-bold';
      case 'shelfed':
        return 'bg-zinc-200 text-zinc-700 font-bold border border-zinc-300';
      case '':
        return 'bg-zinc-50 text-zinc-400 border-zinc-200';
      default:
        return 'bg-indigo-50 text-indigo-800 font-bold border border-indigo-200';
    }
  };

  const getTypologyBadge = (typ: string) => {
    switch (typ) {
      case 'Turnkey':
        return 'bg-[#e6f4ea] text-[#137333] border border-[#34a853]/30';
      case 'EPC':
        return 'bg-[#e8f0fe] text-[#1967d2] border border-[#4285f4]/30';
      case 'Architectural':
        return 'bg-[#f3e8fd] text-[#7627bb] border border-[#9334e6]/30';
      case 'Self Redev':
        return 'bg-[#fce8e6] text-[#c5221f] border border-[#ea4335]/30';
      case 'PMC':
        return 'bg-[#fef7e0] text-[#b06000] border border-[#f9ab00]/30';
      default:
        return 'bg-zinc-50 text-zinc-400 border-zinc-200';
    }
  };

  const getOwnerBadge = (owner: string) => {
    switch (owner) {
      case 'Sarang':
        return 'bg-[#0f6b43] text-white font-bold';
      case 'Jayesh':
        return 'bg-[#1a1a1a] text-white font-bold';
      case 'Anagh':
        return 'bg-[#355E58] text-[#E1D4C2] font-bold';
      default:
        return 'bg-zinc-100 text-zinc-600 border-zinc-200';
    }
  };

  const hasFilters =
    colorFilter !== 'ALL' ||
    Object.values(columnFilters).some((v) => v && v !== '__ALL__');

  const renderCell = (row: SheetRow, colId: string) => {
    switch (colId) {
      case 'company_name':
        return (
          <span className="font-bold text-[#053229] truncate block">
            {row.company_name || '—'}
          </span>
        );

      case 'project_name':
        return (
          <button
            type="button"
            onClick={() => setViewProject(row)}
            className="w-full text-left font-semibold text-[#053229] hover:text-emerald-700 hover:underline cursor-pointer truncate flex items-center justify-between gap-2"
            title="Click to inspect project details"
          >
            <span className="truncate">{row.project_name || 'Untitled Commission'}</span>
          </button>
        );

      case 'probability':
        return (
          <span
            className={`inline-block px-3 py-1 rounded-full text-[11px] font-black border ${getProbabilityBadge(
              row.probability
            )}`}
          >
            {row.probability || '—'}
          </span>
        );

      case 'priority':
        return (
          <span
            className={`inline-block px-3 py-1 rounded-md text-[11px] font-black ${getPriorityBadge(
              row.priority
            )}`}
          >
            {row.priority || '—'}
          </span>
        );

      case 'status':
        return (
          <span
            className={`inline-block px-3 py-1 rounded-md text-[11px] font-black ${getStatusBadge(
              row.status
            )}`}
          >
            {row.status || '—'}
          </span>
        );

      case 'segregation':
        return (
          <span
            className={`inline-block px-3 py-1 rounded-md text-[11px] font-black ${getSegregationBadge(
              row.segregation || row.status || ''
            )}`}
          >
            {row.segregation || row.status || '—'}
          </span>
        );

      case 'typology':
        return (
          <span
            className={`inline-block px-3 py-1 rounded-md text-[11px] font-black ${getTypologyBadge(
              row.typology
            )}`}
          >
            {row.typology || '—'}
          </span>
        );

      case 'hr_notes': {
        const pNotes = hrNotesByProject[row.id] || [];
        const latest = pNotes[0];
        const totalComments = pNotes.reduce((acc, n) => acc + (n.comments?.length || 0), 0);
        return (
          <button
            type="button"
            onClick={() => setViewProject(row)}
            className="w-full text-left group/hrnote flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border border-[#A78D78]/25 bg-[#FAF8F5]/80 hover:bg-emerald-50/70 hover:border-emerald-600/40 transition-colors cursor-pointer"
            title="Click to view or manage synced HR Notes"
          >
            {latest ? (
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-medium text-[#053229] truncate">
                  {latest.content}
                </p>
                <span className="text-[9px] font-mono text-[#355E58] block">
                  {pNotes.length} {pNotes.length === 1 ? 'note' : 'notes'}
                  {totalComments > 0 ? ` · ${totalComments} CEO ${totalComments === 1 ? 'reply' : 'replies'}` : ''}
                </span>
              </div>
            ) : (
              <span className="text-[11px] font-mono text-[#355E58]/70 group-hover/hrnote:text-[#053229]">
                {isHrUser ? '+ Add HR note' : 'No HR notes'}
              </span>
            )}
            <MessageSquare className="w-3.5 h-3.5 shrink-0 text-[#355E58] group-hover/hrnote:text-emerald-700" />
          </button>
        );
      }

      case 'project_owner':
        return (
          <span
            className={`inline-block px-3 py-1 rounded-md text-[11px] font-black ${getOwnerBadge(
              row.project_owner
            )}`}
          >
            {row.project_owner || '—'}
          </span>
        );

      case 'team_value': {
        const members = parseTeamMembers(row.team);
        const headcount = row.team_value || members.length;
        return (
          <div className="flex items-center gap-1.5">
            <span
              className={`w-5 h-5 shrink-0 rounded-full font-mono text-[10px] font-bold flex items-center justify-center ${
                members.length > 0
                  ? 'bg-[#053229] text-[#E1D4C2]'
                  : 'bg-zinc-100 border border-zinc-200 text-zinc-400'
              }`}
            >
              {headcount || 0}
            </span>
            <div className="flex items-center gap-1 flex-wrap min-w-0 max-w-[200px]">
              {members.length === 0 ? (
                <span className="text-[11px] text-zinc-400">—</span>
              ) : (
                <>
                  {members.slice(0, 2).map((mem) => (
                    <span
                      key={mem}
                      className="inline-flex items-center bg-[#FAF8F5] border border-[#A78D78]/30 text-[#053229] text-[10px] font-bold px-1.5 py-0.5 rounded-md truncate max-w-[85px]"
                      title={mem}
                    >
                      {mem}
                    </span>
                  ))}
                  {members.length > 2 && (
                    <span
                      className="text-[9px] font-mono font-bold text-[#355E58] bg-[#053229]/5 border border-[#A78D78]/20 px-1 py-0.5 rounded"
                      title={members.slice(2).join(', ')}
                    >
                      +{members.length - 2}
                    </span>
                  )}
                </>
              )}
            </div>
          </div>
        );
      }

      case 'sr_no':
        return <span className="font-mono font-bold text-zinc-700">{row.sr_no || '—'}</span>;

      case 'created_at':
        return (
          <span className="font-mono text-[11px] text-zinc-500">
            {row.created_at
              ? new Date(row.created_at).toLocaleDateString('en-IN', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                })
              : '—'}
          </span>
        );

      default: {
        const val = customFieldValues[`${row.id}_${colId}`];
        return <span className="text-xs text-zinc-800">{val || '—'}</span>;
      }
    }
  };

  return (
    <div className="space-y-4 animate-in fade-in duration-150">
      {/* SHEET HEADER & TOOLBAR */}
      <div className="glass-card rounded-2xl overflow-hidden">
        <div className="bg-white/80 dark:bg-white/5 border-b border-[#053229]/10 dark:border-white/10 p-3.5 md:px-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-wrap">
            <TableIcon className="w-4 h-4 text-[#053229] dark:text-[#10b981]" />
            <h2 className="text-sm font-bold text-[#053229] dark:text-white tracking-tight">
              Master Commission Matrix
            </h2>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[#053229] text-[#E1D4C2] dark:bg-[#10b981]/20 dark:text-[#10b981] border border-[#10b981]/30 flex items-center gap-1">
              <FileSpreadsheet className="w-3 h-3" />
              Viewable Sheet
            </span>
            <span className="text-[11px] font-mono text-[#355E58] dark:text-[#BCDDDC] bg-[#FAF8F5] dark:bg-white/10 px-2 py-0.5 rounded border border-[#A78D78]/20">
              {sortedRows.length} Rows
            </span>

            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setColumnFilters({});
                  setColorFilter('ALL');
                }}
                className="text-[11px] text-red-600 font-bold hover:underline flex items-center gap-1 cursor-pointer ml-1"
              >
                <RotateCcw className="w-3 h-3" /> Reset Filters
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={colorFilter}
              onChange={(e) =>
                setColorFilter(e.target.value as 'ALL' | 'HIGHLIGHTED' | ProjectHighlightThemeId)
              }
              className="px-2.5 py-1.5 rounded-xl text-xs font-bold border border-[#A78D78]/30 bg-white dark:bg-white/10 text-[#053229] dark:text-[#E1D4C2] cursor-pointer"
              title="Filter rows by color coding"
            >
              <option value="ALL">All Colors</option>
              <option value="HIGHLIGHTED">Any Highlighted</option>
              {PROJECT_HIGHLIGHT_THEMES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setIsColumnLocked((p) => !p)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer border skeuo-btn ${
                isColumnLocked
                  ? 'bg-[#053229] text-[#E1D4C2] border-[#053229]'
                  : 'bg-white text-[#355E58] border-[#A78D78]/30 hover:bg-[#FAF8F5]'
              }`}
              title={
                isColumnLocked
                  ? 'Frozen: Company Name & Project stay pinned horizontally'
                  : 'Unpinned: All columns scroll together'
              }
            >
              {isColumnLocked ? (
                <>
                  <Pin className="w-3.5 h-3.5 text-[#72B0AB]" />
                  <span>Columns Pinned</span>
                </>
              ) : (
                <>
                  <PinOff className="w-3.5 h-3.5 text-[#A78D78]" />
                  <span>Pin Columns</span>
                </>
              )}
            </button>

            {/* Columns Visibility Picker */}
            <div className="relative" ref={columnMenuRef}>
              <button
                type="button"
                onClick={() => setIsColumnMenuOpen((p) => !p)}
                className="px-3 py-1.5 rounded-xl text-xs font-bold border border-[#A78D78]/30 bg-white dark:bg-white/10 text-[#053229] dark:text-[#E1D4C2] hover:bg-[#FAF8F5] flex items-center gap-1.5 cursor-pointer skeuo-btn"
              >
                <Columns3 className="w-3.5 h-3.5 text-[#72B0AB]" />
                <span>
                  Columns ({visibleColumnIds.length}/{columns.length})
                </span>
              </button>

              {isColumnMenuOpen && (
                <div className="absolute right-0 top-full mt-2 w-60 glass-panel rounded-2xl shadow-2xl z-50 p-3 space-y-2">
                  <div className="text-[10px] font-mono uppercase font-bold text-[#355E58] dark:text-[#BCDDDC] border-b border-[#053229]/10 dark:border-white/10 pb-1.5">
                    Toggle Visible Sheet Columns
                  </div>
                  <div className="max-h-60 overflow-y-auto space-y-1">
                    {columns.map((col) => {
                      const checked = visibleColumnIds.includes(col.id);
                      const isLocked = col.id === 'company_name' || col.id === 'project_name';
                      return (
                        <label
                          key={col.id}
                          className="flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-xs font-semibold cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={isLocked}
                            onChange={() => {
                              if (isLocked) return;
                              setVisibleColumnIds((prev) =>
                                checked ? prev.filter((i) => i !== col.id) : [...prev, col.id]
                              );
                            }}
                            className="rounded border-zinc-300 text-[#053229]"
                          />
                          <span className="truncate">{col.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* SHEET GRID */}
        {loading ? (
          <div className="py-20 flex items-center justify-center gap-2 text-xs font-mono text-[#355E58]">
            <Loader2 className="w-5 h-5 animate-spin text-[#10b981]" />
            <span>Loading Master Commission Viewable Sheet...</span>
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[680px]">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-30">
                {/* Header Labels */}
                <tr className="bg-[#FDF4C4] border-b border-[#A78D78]/30 text-[#053229] text-[11px] font-black uppercase tracking-wider select-none">
                  <th
                    style={{ width: '48px', minWidth: '48px', maxWidth: '48px' }}
                    className="py-2.5 px-2 text-center border-r border-[#A78D78]/20 md:sticky md:left-0 z-30 bg-[#FDF4C4]"
                  >
                    #
                  </th>
                  {visibleColumns.map((colDef) => {
                    const stickyStyle = getColumnStickyStyle(colDef.id);
                    const activeRule = sortRules[0];
                    const isSorted = getRuleColumnId(activeRule) === colDef.id;
                    return (
                      <th
                        key={colDef.id}
                        style={{
                          minWidth: colDef.minWidth,
                          ...(stickyStyle.isSticky
                            ? {
                                left: `${stickyStyle.left}px`,
                                width:
                                  colDef.id === 'company_name'
                                    ? '170px'
                                    : colDef.id === 'project_name'
                                    ? '260px'
                                    : colDef.minWidth,
                              }
                            : {}),
                        }}
                        className={`py-2.5 px-3 bg-[#FDF4C4] border-r border-[#A78D78]/15 ${
                          stickyStyle.isSticky ? 'md:sticky md:z-30' : ''
                        } ${
                          stickyStyle.isBorder
                            ? 'border-r-2 border-[#A78D78]/40 shadow-[4px_0_8px_-2px_rgba(0,0,0,0.08)]'
                            : ''
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleToggleSort(colDef.id)}
                          className="w-full flex items-center justify-between gap-1.5 cursor-pointer hover:text-[#355E58]"
                        >
                          <span className="truncate">{colDef.label}</span>
                          {isSorted ? (
                            activeRule.direction === 'asc' ? (
                              <ArrowUp className="w-3 h-3 shrink-0 text-[#053229]" />
                            ) : (
                              <ArrowDown className="w-3 h-3 shrink-0 text-[#053229]" />
                            )
                          ) : (
                            <ArrowUpDown className="w-3 h-3 shrink-0 opacity-35" />
                          )}
                        </button>
                      </th>
                    );
                  })}
                </tr>

                {/* Quick Filter Row */}
                <tr className="bg-[#FAF8F5] border-b border-[#A78D78]/25 text-[11px]">
                  <th className="py-1.5 px-2 text-center border-r border-[#A78D78]/15 md:sticky md:left-0 z-30 bg-[#FAF8F5]">
                    <Filter className="w-3 h-3 text-[#A78D78] mx-auto" />
                  </th>
                  {visibleColumns.map((colDef) => {
                    const stickyStyle = getColumnStickyStyle(colDef.id);
                    const val = columnFilters[colDef.id] || '';
                    const isSelectCol = [
                      'probability',
                      'priority',
                      'status',
                      'segregation',
                      'typology',
                      'project_owner',
                      'team_value',
                    ].includes(colDef.id);

                    return (
                      <th
                        key={`filter-${colDef.id}`}
                        style={{
                          minWidth: colDef.minWidth,
                          ...(stickyStyle.isSticky ? { left: `${stickyStyle.left}px` } : {}),
                        }}
                        className={`py-1.5 px-2 bg-[#FAF8F5] border-r border-[#A78D78]/15 font-normal ${
                          stickyStyle.isSticky ? 'md:sticky md:z-30' : ''
                        } ${stickyStyle.isBorder ? 'border-r-2 border-[#A78D78]/40' : ''}`}
                      >
                        {isSelectCol ? (
                          <select
                            value={val}
                            onChange={(e) =>
                              setColumnFilters((prev) => ({
                                ...prev,
                                [colDef.id]: e.target.value,
                              }))
                            }
                            className="w-full px-2 py-1 rounded-lg border border-[#A78D78]/25 bg-white text-[11px] font-semibold text-[#053229] focus:outline-none cursor-pointer"
                          >
                            <option value="">All</option>
                            {(uniqueValuesByCol[colDef.id] || []).map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type="text"
                            value={val}
                            onChange={(e) =>
                              setColumnFilters((prev) => ({
                                ...prev,
                                [colDef.id]: e.target.value,
                              }))
                            }
                            placeholder="Filter..."
                            className="w-full px-2 py-1 rounded-lg border border-[#A78D78]/25 bg-white text-[11px] text-[#053229] focus:outline-none placeholder:text-zinc-400"
                          />
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>

              <tbody className="divide-y divide-[#A78D78]/15 bg-white">
                {sortedRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={visibleColumns.length + 1}
                      className="py-12 text-center text-xs text-[#355E58]"
                    >
                      No project commissions match your current filter.
                    </td>
                  </tr>
                ) : (
                  sortedRows.map((row, rIdx) => {
                    const hlId = highlights[String(row.id)] || 'none';
                    const hlTheme = getHighlightTheme(hlId);
                    const isHighlighted = hlId !== 'none';

                    return (
                      <tr
                        key={row.id}
                        data-highlighted={isHighlighted ? 'true' : undefined}
                        style={isHighlighted ? { backgroundColor: hlTheme.rowBgHex } : undefined}
                        className={`transition-colors group ${
                          isHighlighted ? '' : 'hover:bg-[#FAF8F5]'
                        }`}
                      >
                        <td
                          style={{
                            width: '48px',
                            minWidth: '48px',
                            maxWidth: '48px',
                            ...(isHighlighted
                              ? {
                                  backgroundColor: hlTheme.stickyIndexBgHex,
                                  color: hlTheme.badgeTextHex,
                                  borderLeft: `3px solid ${hlTheme.accentHex}`,
                                }
                              : {}),
                          }}
                          className={`py-2 px-2 text-center border-r border-[#A78D78]/15 font-mono text-[11px] font-bold md:sticky md:left-0 z-20 ${
                            isHighlighted
                              ? ''
                              : 'bg-[#FAF8F5] text-[#355E58] group-hover:bg-[#E1D4C2]/40'
                          }`}
                        >
                          {rIdx + 1}
                        </td>

                        {visibleColumns.map((colDef) => {
                          const stickyStyle = getColumnStickyStyle(colDef.id);
                          return (
                            <td
                              key={colDef.id}
                              style={{
                                minWidth: colDef.minWidth,
                                ...(isHighlighted ? { backgroundColor: hlTheme.rowBgHex } : {}),
                                ...(stickyStyle.isSticky
                                  ? {
                                      left: `${stickyStyle.left}px`,
                                      width:
                                        colDef.id === 'company_name'
                                          ? '170px'
                                          : colDef.id === 'project_name'
                                          ? '260px'
                                          : colDef.minWidth,
                                    }
                                  : {}),
                              }}
                              className={`py-2 px-3 ${
                                isHighlighted ? '' : 'bg-white group-hover:bg-[#FAF8F5]'
                              } ${stickyStyle.isSticky ? 'md:sticky md:z-15' : ''} ${
                                stickyStyle.isBorder
                                  ? 'border-r-2 border-[#A78D78]/40 shadow-[4px_0_8px_-2px_rgba(0,0,0,0.08)]'
                                  : ''
                              } ${
                                colDef.align === 'center'
                                  ? 'text-center'
                                  : colDef.align === 'right'
                                  ? 'text-right'
                                  : 'text-left'
                              }`}
                            >
                              {renderCell(row, colDef.id)}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* VIEWABLE PROJECT SUMMARY SLIDE-OVER (No Editing Controls) */}
      {viewProject && (
        <div
          onClick={() => setViewProject(null)}
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex justify-end animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg glass-panel h-full shadow-2xl flex flex-col border-l border-white/25 animate-in slide-in-from-right duration-200"
          >
            <div className="p-5 border-b border-[#053229]/10 dark:border-white/10 flex items-start justify-between gap-4 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-11 h-10 rounded-xl bg-[#053229] text-[#BCDDDC] font-black text-xs font-mono flex items-center justify-center shrink-0">
                  {viewProject.sr_no || 'PRJ'}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg font-extrabold text-[#053229] dark:text-white leading-tight">
                      {viewProject.project_name}
                    </h3>
                    <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-[#053229]/10 text-[#053229] dark:bg-[#10b981]/20 dark:text-[#10b981]">
                      Viewable Sheet
                    </span>
                  </div>
                  <p className="text-xs text-[#355E58] dark:text-[#BCDDDC]/80 mt-0.5 flex items-center gap-1">
                    <Building2 className="w-3 h-3" />
                    {viewProject.company_name || 'Client Commission'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setViewProject(null)}
                className="p-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-5 py-2 border-b border-[#053229]/10 dark:border-white/10 bg-[#FAF8F5]/70 dark:bg-white/5 flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setDrawerTab('details')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  drawerTab === 'details'
                    ? 'bg-[#053229] text-[#E1D4C2]'
                    : 'bg-white dark:bg-white/10 text-[#355E58] dark:text-[#BCDDDC] border border-[#A78D78]/25'
                }`}
              >
                Details &amp; HR Notes
              </button>
              <button
                type="button"
                onClick={() => setDrawerTab('chat')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  drawerTab === 'chat'
                    ? 'bg-gradient-to-r from-[#0f172a] via-[#1e3a8a] to-[#0d9488] text-white'
                    : 'bg-white dark:bg-white/10 text-[#355E58] dark:text-[#BCDDDC] border border-[#A78D78]/25'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>💬 Live Chat Room</span>
              </button>
            </div>

            {drawerTab === 'chat' ? (
              <div className="flex-1 overflow-hidden p-4 bg-slate-50/70 dark:bg-slate-950/50">
                <ProjectChatBox
                  projectId={viewProject.id}
                  projectName={viewProject.project_name}
                  assignedMemberNames={parseTeamMembers(viewProject.team)}
                  heightClass="h-full"
                />
              </div>
            ) : (
            <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-2xl skeuo-well">
                  <span className="text-[10px] font-mono uppercase text-[#355E58] block">Priority</span>
                  <div className="text-xs font-extrabold text-[#053229] dark:text-white mt-1">
                    {viewProject.priority || '—'}
                  </div>
                </div>
                <div className="p-3 rounded-2xl skeuo-well">
                  <span className="text-[10px] font-mono uppercase text-[#355E58] block">Status</span>
                  <div className="text-xs font-extrabold text-emerald-700 dark:text-emerald-400 mt-1">
                    {viewProject.status || '—'}
                  </div>
                </div>
              </div>

              <div className="glass-card rounded-2xl p-4 space-y-2">
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#355E58] block">
                  Commission Summary
                </span>
                <div className="flex justify-between">
                  <span className="text-slate-500">Project Owner:</span>
                  <strong className="text-[#053229] dark:text-white flex items-center gap-1">
                    <User className="w-3 h-3 text-[#72B0AB]" />
                    {viewProject.project_owner || '—'}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Typology:</span>
                  <strong className="text-[#053229] dark:text-white">{viewProject.typology || '—'}</strong>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500 shrink-0">Assigned Team:</span>
                  <strong className="text-[#053229] dark:text-white text-right">
                    {viewProject.team || '—'}
                  </strong>
                </div>
              </div>

              {/* HR NOTES SECTION (HR-ONLY AUTHORING, SYNCED WITH CEO DASHBOARD) */}
              <div className="p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-700/20 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#0f6b43] dark:text-[#10b981]" />
                    <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#053229] dark:text-emerald-200">
                      HR Notes ({(hrNotesByProject[viewProject.id] || []).length})
                    </span>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-[#053229] text-[#E1D4C2]">
                    Synced with CEO Dashboard
                  </span>
                </div>

                {isHrUser ? (
                  <form onSubmit={handleAddHrNote} className="space-y-2">
                    <textarea
                      value={hrNoteDraft}
                      onChange={(e) => setHrNoteDraft(e.target.value)}
                      rows={2}
                      placeholder="Add HR note for this project (synced to CEO Dashboard popup)..."
                      className="w-full rounded-xl bg-white dark:bg-slate-900 border border-[#053229]/20 px-3 py-2 text-xs text-[#053229] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#053229]/20 resize-none"
                    />
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={savingHrNote || !hrNoteDraft.trim()}
                        className="px-3 py-1.5 rounded-xl bg-[#053229] text-[#E1D4C2] text-[11px] font-bold hover:bg-[#053229]/90 disabled:opacity-40 cursor-pointer flex items-center gap-1.5"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        {savingHrNote ? 'Syncing...' : 'Add HR Note'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex items-center gap-1.5 text-[10px] font-mono text-[#355E58] bg-white/70 dark:bg-white/5 px-2.5 py-1.5 rounded-xl border border-[#A78D78]/20">
                    <Lock className="w-3 h-3 shrink-0" />
                    <span>HR Notes authoring is restricted to HR team members.</span>
                  </div>
                )}

                {(hrNotesByProject[viewProject.id] || []).length === 0 ? (
                  <div className="py-4 text-center text-slate-400 border border-dashed border-[#053229]/20 rounded-xl bg-white/40 dark:bg-white/5">
                    No HR notes recorded yet for this project.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {(hrNotesByProject[viewProject.id] || []).map((hrNote) => {
                      const isEditing = editingHrNoteId === hrNote.id;
                      const comments = hrNote.comments || [];
                      const draftComment = ceoCommentDrafts[hrNote.id] || '';
                      const isPostingComment = savingCommentNoteId === hrNote.id;

                      return (
                        <div
                          key={hrNote.id}
                          className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-[#053229]/15 space-y-2 shadow-2xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <strong className="text-xs text-[#053229] dark:text-white">
                                {hrNote.author_name}
                              </strong>
                              <span className="text-[10px] font-mono text-slate-400">
                                {formatISTTime(hrNote.updated_at || hrNote.created_at, false)}
                                {hrNote.updated_at && hrNote.updated_at !== hrNote.created_at ? ' (edited)' : ''}
                              </span>
                            </div>

                            {isHrUser && !isEditing && (
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingHrNoteId(hrNote.id);
                                    setEditingHrNoteText(hrNote.content);
                                  }}
                                  className="p-1 rounded hover:bg-emerald-50 text-slate-500 hover:text-[#053229] cursor-pointer"
                                  title="Edit HR note"
                                >
                                  <Edit2 className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteHrNote(hrNote.id)}
                                  className="p-1 rounded hover:bg-red-50 text-slate-500 hover:text-red-600 cursor-pointer"
                                  title="Delete HR note"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </div>

                          {isEditing ? (
                            <div className="space-y-1.5">
                              <textarea
                                value={editingHrNoteText}
                                onChange={(e) => setEditingHrNoteText(e.target.value)}
                                rows={2}
                                className="w-full rounded-lg bg-[#FAF8F5] dark:bg-slate-950 border border-[#053229]/30 px-2.5 py-1.5 text-xs text-[#053229] dark:text-white focus:outline-none"
                              />
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingHrNoteId(null);
                                    setEditingHrNoteText('');
                                  }}
                                  className="px-2 py-1 rounded text-[10px] font-bold text-slate-500 hover:bg-slate-100 cursor-pointer"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  disabled={savingHrNote || !editingHrNoteText.trim()}
                                  onClick={() => handleSaveEditHrNote(hrNote.id)}
                                  className="px-2.5 py-1 rounded bg-[#053229] text-[#E1D4C2] text-[10px] font-bold hover:bg-[#053229]/90 disabled:opacity-40 cursor-pointer flex items-center gap-1"
                                >
                                  <Check className="w-3 h-3" />
                                  Save
                                </button>
                              </div>
                            </div>
                          ) : (
                            <p className="text-xs text-slate-700 dark:text-slate-200 whitespace-pre-wrap">
                              {hrNote.content}
                            </p>
                          )}

                          {comments.length > 0 && (
                            <div className="pl-3 border-l-2 border-amber-400/70 space-y-1.5 pt-1">
                              {comments.map((c) => (
                                <div
                                  key={c.id}
                                  className="p-2 rounded-lg bg-amber-50/80 dark:bg-amber-950/20 border border-amber-200/70 text-[11px]"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-bold text-amber-950 dark:text-amber-200 flex items-center gap-1">
                                      <MessageSquare className="w-2.5 h-2.5 text-amber-600" />
                                      {c.author_name}
                                      <span className="text-[9px] font-mono uppercase px-1 rounded bg-amber-200/70 text-amber-900">
                                        {c.author_role || 'CEO'}
                                      </span>
                                    </span>
                                    <span className="text-[9px] font-mono text-slate-400">
                                      {formatISTTime(c.created_at, false)}
                                    </span>
                                  </div>
                                  <p className="text-slate-700 dark:text-slate-200 mt-0.5 whitespace-pre-wrap">
                                    {c.content}
                                  </p>
                                </div>
                              ))}
                            </div>
                          )}

                          {isCeoOrExec && (
                            <div className="flex items-center gap-1.5 pt-1">
                              <input
                                type="text"
                                value={draftComment}
                                onChange={(e) =>
                                  setCeoCommentDrafts((prev) => ({
                                    ...prev,
                                    [hrNote.id]: e.target.value,
                                  }))
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' && !e.shiftKey) {
                                    e.preventDefault();
                                    handlePostCeoComment(hrNote.id);
                                  }
                                }}
                                placeholder="Reply / comment as CEO..."
                                className="flex-1 rounded-lg bg-[#FAF8F5] dark:bg-slate-950 border border-[#A78D78]/30 px-2.5 py-1.5 text-[11px] text-[#053229] dark:text-white focus:outline-none"
                              />
                              <button
                                type="button"
                                disabled={isPostingComment || !draftComment.trim()}
                                onClick={() => handlePostCeoComment(hrNote.id)}
                                className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[10px] font-bold disabled:opacity-40 cursor-pointer flex items-center gap-1 shrink-0"
                              >
                                <Send className="w-3 h-3" />
                                {isPostingComment ? '...' : 'Reply'}
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#355E58]">
                    Recorded Project Timeline ({viewNotes.length})
                  </span>
                </div>
                {loadingViewNotes ? (
                  <div className="py-6 text-center text-[#355E58] font-mono text-[11px]">
                    Loading recorded timeline...
                  </div>
                ) : viewNotes.length === 0 ? (
                  <div className="py-6 text-center text-slate-400 border border-dashed border-[#A78D78]/30 rounded-2xl">
                    No timeline entries recorded for this commission.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {viewNotes.map((n) => (
                      <div
                        key={n.id}
                        className="p-3 rounded-2xl bg-white/80 dark:bg-white/5 border border-[#A78D78]/20 space-y-1"
                      >
                        <div className="flex items-center justify-between text-[11px]">
                          <strong className="text-[#053229] dark:text-white">{n.author_name}</strong>
                          <span className="text-[10px] font-mono text-slate-400">
                            {formatISTTime(n.created_at, false)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                          {n.content}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
