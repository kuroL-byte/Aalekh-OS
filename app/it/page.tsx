'use client';

import React, { useEffect, useState, useMemo, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabaseClient';
import { useAuth, getDepartmentHome } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { studioToast } from '@/lib/toast';
import { canAccessItCommandDashboard, isExecutiveRole } from '@/lib/projectAccess';
import { FEATURE_FLAGS } from '@/lib/featureFlags';
import type { ItCustomColumnDef, ItProjectRecord, ItMatrixMeta } from '@/app/api/it/projects/route';
import {
  PROJECT_HIGHLIGHT_THEMES,
  ProjectHighlightThemeId,
  getHighlightTheme,
  getProjectHighlights,
  setProjectHighlight,
  PROJECT_HIGHLIGHTS_EVENT,
} from '@/lib/projectHighlights';
import DailyTasksModal from '@/components/DailyTasksModal';
import ExecutiveNotificationCenter, {
  CeoFinanceNotificationItem,
} from '@/components/ExecutiveNotificationCenter';
import LeaveDetailsModal, { LeaveRequestRecord } from '@/components/LeaveDetailsModal';
import CeoNotificationDrawer from '@/components/CeoNotificationDrawer';
import ProjectDossierDrawer, { ProjectDossierData } from '@/components/ProjectDossierDrawer';
import ProjectChatBox from '@/components/ProjectChatBox';
import {
  Terminal,
  Plus,
  Trash2,
  Filter,
  RotateCcw,
  Search,
  X,
  Loader2,
  ChevronDown,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  Download,
  Upload,
  Columns3,
  MessageSquare,
  ListTodo,
  Bell,
  LayoutDashboard,
  Compass,
  HardHat,
  Truck,
  Users2,
  Wallet,
  Landmark,
  LogOut,
  Menu,
  Check,
  Palette,
  FileSpreadsheet,
  FolderKanban,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';

interface EmployeeOption {
  id: string;
  full_name: string;
  email: string;
  department?: string;
  designation?: string;
}

interface SortRule {
  field: string;
  direction: 'asc' | 'desc';
}

const DEFAULT_LEAD_SEGREGATION = ['Hot Lead', 'Warm Lead', 'Cold Lead'];
const DEFAULT_WIP_SEGREGATION = [
  'Architecture',
  'Backend API',
  'Frontend UI',
  'QA & Security',
  'Deployment',
  'Maintenance',
];

const STATUS_OPTIONS = ['WIP', 'Lead', 'Testing', 'Live', 'On Hold', 'Closed'];
const PRIORITY_OPTIONS = ['Priority', 'Urgent', 'Standard', 'Backlog'];
const PROBABILITY_OPTIONS = ['High', 'Medium', 'Low', 'Critical'];
const TYPOLOGY_OPTIONS = [
  'Internal OS',
  'Full Stack App',
  'API & Database',
  'Mobile App',
  'AI / Automation',
  'Cloud & DevOps',
  'Security & Audit',
];

const BASE_COLUMNS: ItCustomColumnDef[] = [
  { id: 'company_name', label: 'Client / Dept', minWidth: '155px', align: 'left', locked: true },
  { id: 'project_name', label: 'IT Project / System', minWidth: '240px', align: 'left', locked: true },
  { id: 'sr_no', label: 'Code', minWidth: '88px', align: 'center' },
  { id: 'priority', label: 'Priority', minWidth: '125px', align: 'center' },
  { id: 'probability', label: 'Probability', minWidth: '120px', align: 'center' },
  { id: 'status', label: 'Status', minWidth: '120px', align: 'center' },
  { id: 'segregation', label: 'Segregation', minWidth: '155px', align: 'center' },
  { id: 'typology', label: 'Tech Stack / Type', minWidth: '155px', align: 'center' },
  { id: 'ticket_size', label: 'Value / Budget', minWidth: '140px', align: 'right' },
  { id: 'project_owner', label: 'Tech Lead', minWidth: '145px', align: 'center' },
  { id: 'team', label: 'Assigned Team', minWidth: '195px', align: 'left' },
  { id: 'referred_by', label: 'Requester / Sponsor', minWidth: '150px', align: 'left' },
  { id: 'target_date', label: 'Target Deadline', minWidth: '140px', align: 'center' },
  { id: 'remarks', label: 'Remarks', minWidth: '210px', align: 'left' },
];

const formatINR = (num: number) => {
  const val = Number(num || 0);
  if (!val) return '₹0';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(val);
};

export default function ItCommandMatrixPage() {
  const router = useRouter();
  const { user, loading: authLoading, signOut } = useAuth();
  const { openSettings } = useTheme();
  const supabase = useMemo(() => createClient(), []);

  // Core IT Matrix state (starts cleanly empty - zero CEO data copied)
  const [projects, setProjects] = useState<ItProjectRecord[]>([]);
  const [meta, setMeta] = useState<ItMatrixMeta>({
    customColumns: [],
    hiddenColumns: [],
    columnOrder: [],
    highlights: {},
  });
  const [loading, setLoading] = useState(true);
  const [savingRowId, setSavingRowId] = useState<string | null>(null);

  // Studio Menu & Modals
  const [isStudioMenuOpen, setIsStudioMenuOpen] = useState(false);
  const studioMenuRef = useRef<HTMLDivElement | null>(null);
  const [isBudgetHidden, setIsBudgetHidden] = useState(false);
  const [isDailyTasksOpen, setIsDailyTasksOpen] = useState(false);
  const [isChatDrawerOpen, setIsChatDrawerOpen] = useState(false);
  const [chatProjectId, setChatProjectId] = useState<string>('');
  const [drawerProject, setDrawerProject] = useState<ProjectDossierData | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  // Executive Notifications & Pending Leaves
  const [pendingLeaves, setPendingLeaves] = useState<LeaveRequestRecord[]>([]);
  const [financeAlerts, setFinanceAlerts] = useState<CeoFinanceNotificationItem[]>([]);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [selectedLeaveForModal, setSelectedLeaveForModal] = useState<LeaveRequestRecord | null>(null);
  const [isLeaveDetailsModalOpen, setIsLeaveDetailsModalOpen] = useState(false);

  // HR Employees for Team / Owner / @mentions
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);

  // Filtering, Search, Sorting & Excel Popovers
  const [globalSearch, setGlobalSearch] = useState('');
  const [quickFilter, setQuickFilter] = useState<'ALL' | 'WIP' | 'LEAD' | 'PRIORITY'>('ALL');
  const [colorFilter, setColorFilter] = useState<'ALL' | 'HIGHLIGHTED' | ProjectHighlightThemeId>('ALL');
  const [columnFilters, setColumnFilters] = useState<Record<string, string[]>>({});
  const [sortRule, setSortRule] = useState<SortRule | null>(null);
  const [openFilterColId, setOpenFilterColId] = useState<string | null>(null);
  const [filterSearchTerm, setFilterSearchTerm] = useState('');

  // Column Management & Custom Column Modal
  const [isColumnPickerOpen, setIsColumnPickerOpen] = useState(false);
  const [isAddColumnOpen, setIsAddColumnOpen] = useState(false);
  const [newColName, setNewColName] = useState('');
  const [newColType, setNewColType] = useState<'text' | 'number' | 'date'>('text');

  // Row Highlight & Team Picker Popovers
  const [highlights, setHighlights] = useState<Record<string, string>>({});
  const [highlightPickerRowId, setHighlightPickerRowId] = useState<string | null>(null);
  const [teamPickerRowId, setTeamPickerRowId] = useState<string | null>(null);
  const [teamPickerRect, setTeamPickerRect] = useState<{
    top: number;
    bottom: number;
    left: number;
  } | null>(null);
  const [customItTeamDraft, setCustomItTeamDraft] = useState('');
  const [segPickerRowId, setSegPickerRowId] = useState<string | null>(null);
  const [customSegInput, setCustomSegInput] = useState('');

  // Add Project Modal
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newForm, setNewForm] = useState({
    company_name: '',
    project_name: '',
    sr_no: '',
    referred_by: '',
    probability: 'High',
    priority: 'Priority',
    status: 'WIP',
    segregation: 'Architecture',
    typology: 'Internal OS',
    ticket_size: '',
    project_owner: '',
    team: [] as string[],
    target_date: '',
    remarks: '',
  });
  const [creatingProject, setCreatingProject] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const hasAccess = canAccessItCommandDashboard(user);
  const isExec = isExecutiveRole(
    user?.department,
    user?.role_title,
    user?.designation,
    user?.email,
    user?.full_name
  );

  // Close menus on outside click / escape
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (studioMenuRef.current && !studioMenuRef.current.contains(e.target as Node)) {
        setIsStudioMenuOpen(false);
      }
      if (
        !target?.closest?.('[data-it-team-popover="true"]') &&
        !target?.closest?.('[data-team-popover-trigger="true"]')
      ) {
        setTeamPickerRowId(null);
        setTeamPickerRect(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsStudioMenuOpen(false);
        setOpenFilterColId(null);
        setIsColumnPickerOpen(false);
        setHighlightPickerRowId(null);
        setTeamPickerRowId(null);
        setSegPickerRowId(null);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  // Sync row highlights from shared helper + store meta
  useEffect(() => {
    const syncLocalHighlights = () => {
      const localMap = getProjectHighlights();
      setHighlights((prev) => ({ ...prev, ...localMap }));
    };
    syncLocalHighlights();
    window.addEventListener(PROJECT_HIGHLIGHTS_EVENT, syncLocalHighlights);
    return () => window.removeEventListener(PROJECT_HIGHLIGHTS_EVENT, syncLocalHighlights);
  }, []);

  const fetchItProjects = useCallback(async () => {
    try {
      const res = await fetch('/api/it/projects', { cache: 'no-store' });
      const data = await res.json();
      if (data?.success) {
        setProjects(Array.isArray(data.projects) ? data.projects : []);
        if (data.meta) {
          setMeta(data.meta);
          if (data.meta.highlights) {
            setHighlights((prev) => ({ ...data.meta.highlights, ...prev }));
          }
        }
      }
    } catch (err) {
      console.error('Failed loading IT command matrix:', err);
      studioToast.error('Load Error', 'Could not fetch IT workspace projects.');
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchEmployees = useCallback(async () => {
    try {
      const res = await fetch('/api/hr/employees');
      const data = await res.json();
      if (data?.success && Array.isArray(data.employees)) {
        setEmployees(
          data.employees
            .filter((e: EmployeeOption & { is_active?: boolean }) => e.is_active !== false)
            .map((e: EmployeeOption) => ({
              id: e.id,
              full_name: e.full_name || e.email?.split('@')[0] || 'Member',
              email: e.email || '',
              department: e.department || '',
              designation: e.designation || '',
            }))
        );
        return;
      }
    } catch {
      // fallback below
    }

    const { data } = await supabase
      .from('user_profiles')
      .select('id, full_name, email, department, designation')
      .order('full_name', { ascending: true });
    if (Array.isArray(data)) {
      setEmployees(data as EmployeeOption[]);
    }
  }, [supabase]);

  const fetchPendingLeaves = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('leave_requests')
        .select(`
          id, user_id, leave_type, start_date, end_date, days_count, reason, status, created_at, reviewed_by,
          user:user_profiles!leave_requests_user_id_fkey(*)
        `)
        .in('status', ['pending', 'PENDING_DESIGNATED', 'hr_verified'])
        .order('created_at', { ascending: false });

      if (!error && data) {
        setPendingLeaves(data as unknown as LeaveRequestRecord[]);
      }
    } catch {
      // ignore
    }
  }, [supabase]);

  const fetchFinanceAlerts = useCallback(async () => {
    try {
      const res = await fetch('/api/ceo-notifications?unreadOnly=true&limit=20', {
        cache: 'no-store',
      });
      const json = await res.json();
      if (res.ok && json?.success && Array.isArray(json.notifications)) {
        setFinanceAlerts(json.notifications as CeoFinanceNotificationItem[]);
        return;
      }
    } catch {
      // fallback to supabase client
    }

    try {
      const { data, error } = await supabase
        .from('ceo_notifications')
        .select('*')
        .eq('is_read', false)
        .order('created_at', { ascending: false })
        .limit(20);
      if (!error && Array.isArray(data)) {
        setFinanceAlerts(data as CeoFinanceNotificationItem[]);
      }
    } catch {
      // ignore
    }
  }, [supabase]);

  // Access check & initial data bootstrap
  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace('/login');
      return;
    }
    if (!hasAccess) {
      studioToast.error(
        'Access Restricted',
        'IT Command Matrix is restricted to IT & Executive leadership (Rohit Kadam, Anagh Kulkarni, Jayesh Kulkarni, Root Super Admin).'
      );
      router.replace(getDepartmentHome(user.department));
      return;
    }

    const timer = window.setTimeout(() => {
      void fetchItProjects();
      void fetchEmployees();
      void fetchPendingLeaves();
      void fetchFinanceAlerts();
    }, 0);

    const itMatrixCh = supabase
      .channel('it-matrix-realtime-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'leave_requests' }, () =>
        fetchPendingLeaves()
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ceo_notifications' }, () =>
        fetchFinanceAlerts()
      )
      .subscribe();

    return () => {
      window.clearTimeout(timer);
      supabase.removeChannel(itMatrixCh);
    };
  }, [
    user,
    authLoading,
    hasAccess,
    router,
    fetchItProjects,
    fetchEmployees,
    fetchPendingLeaves,
    fetchFinanceAlerts,
    supabase,
  ]);

  const handleMarkFinanceRead = async (alertId: string) => {
    setFinanceAlerts((prev) => prev.filter((a) => a.id !== alertId));
    try {
      await fetch('/api/ceo-notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notificationId: alertId }),
        keepalive: true,
      });
    } catch {
      try {
        await supabase.from('ceo_notifications').update({ is_read: true }).eq('id', alertId);
      } catch {
        // ignore
      }
    }
  };

  const handleLeaveDecision = async (
    leaveId: string,
    decision: 'approved' | 'rejected',
    daysCount: number,
    targetUserId: string
  ) => {
    try {
      const actionType = decision === 'approved' ? 'ceo_approve' : 'reject';
      const res = await fetch('/api/hr/leave', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          leaveId,
          action: actionType,
          actorId: user?.id,
          note: `${decision === 'approved' ? 'Approved' : 'Declined'} via IT Command Hub`,
        }),
      });
      const json = await res.json();
      if (json?.success) {
        studioToast.success(
          decision === 'approved' ? 'Leave Approved' : 'Leave Declined',
          `Decision recorded (${daysCount}d).`
        );
        fetchPendingLeaves();
        return;
      }

      // Direct fallback update
      await supabase
        .from('leave_requests')
        .update({ status: decision, reviewed_by: user?.id || null })
        .eq('id', leaveId);
      if (decision === 'approved' && targetUserId) {
        const { data: prof } = await supabase
          .from('user_profiles')
          .select('leaves_taken')
          .eq('id', targetUserId)
          .maybeSingle();
        await supabase
          .from('user_profiles')
          .update({ leaves_taken: Number(prof?.leaves_taken || 0) + Number(daysCount || 0) })
          .eq('id', targetUserId);
      }
      fetchPendingLeaves();
    } catch (err) {
      console.error('Leave decision error:', err);
      studioToast.error('Error', 'Unable to record leave decision.');
    }
  };

  // Columns combined (Base + Custom)
  const allColumns = useMemo(() => {
    return [...BASE_COLUMNS, ...(meta.customColumns || [])];
  }, [meta.customColumns]);

  const visibleColumns = useMemo(() => {
    const hiddenSet = new Set(meta.hiddenColumns || []);
    return allColumns.filter((c) => !hiddenSet.has(c.id));
  }, [allColumns, meta.hiddenColumns]);

  // Cell value helper
  const getCellValue = useCallback((row: ItProjectRecord, colId: string): string => {
    if (colId.startsWith('custom_')) {
      return String(row.custom_fields?.[colId] ?? '');
    }
    const val = (row as unknown as Record<string, unknown>)[colId];
    if (val === null || val === undefined) return '';
    return String(val);
  }, []);

  // Filtered & sorted rows
  const filteredRows = useMemo(() => {
    let list = [...projects];

    if (quickFilter === 'WIP') {
      list = list.filter((p) => (p.status || '').toLowerCase() === 'wip');
    } else if (quickFilter === 'LEAD') {
      list = list.filter((p) => (p.status || '').toLowerCase() === 'lead');
    } else if (quickFilter === 'PRIORITY') {
      list = list.filter((p) => ['priority', 'urgent'].includes((p.priority || '').toLowerCase()));
    }

    if (colorFilter === 'HIGHLIGHTED') {
      list = list.filter((p) => Boolean(highlights[p.id]));
    } else if (colorFilter !== 'ALL') {
      list = list.filter((p) => highlights[p.id] === colorFilter);
    }

    const q = globalSearch.trim().toLowerCase();
    if (q) {
      list = list.filter((row) => {
        const haystack = [
          row.company_name,
          row.project_name,
          row.sr_no,
          row.typology,
          row.project_owner,
          row.team,
          row.segregation,
          row.status,
          row.referred_by,
          row.remarks,
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(q);
      });
    }

    Object.entries(columnFilters).forEach(([colId, selected]) => {
      if (!selected || selected.length === 0) return;
      const selSet = new Set(selected);
      list = list.filter((row) => {
        const cellVal = getCellValue(row, colId).trim() || '(Blank)';
        return selSet.has(cellVal);
      });
    });

    if (sortRule) {
      const { field, direction } = sortRule;
      const mult = direction === 'asc' ? 1 : -1;
      list.sort((a, b) => {
        if (field === 'ticket_size' || field === 'team_value') {
          return (Number(a[field] || 0) - Number(b[field] || 0)) * mult;
        }
        const strA = getCellValue(a, field).toLowerCase();
        const strB = getCellValue(b, field).toLowerCase();
        return strA.localeCompare(strB) * mult;
      });
    }

    return list;
  }, [projects, quickFilter, colorFilter, highlights, globalSearch, columnFilters, sortRule, getCellValue]);

  const metrics = useMemo(() => {
    const total = projects.length;
    const wipCount = projects.filter((p) => (p.status || '').toLowerCase() === 'wip').length;
    const leadCount = projects.filter((p) => (p.status || '').toLowerCase() === 'lead').length;
    const priorityCount = projects.filter((p) =>
      ['priority', 'urgent'].includes((p.priority || '').toLowerCase())
    ).length;
    const totalBudget = projects.reduce((sum, p) => sum + Number(p.ticket_size || 0), 0);
    return { total, wipCount, leadCount, priorityCount, totalBudget };
  }, [projects]);

  const hasActiveFilter =
    Boolean(globalSearch.trim()) ||
    quickFilter !== 'ALL' ||
    colorFilter !== 'ALL' ||
    Boolean(sortRule) ||
    Object.values(columnFilters).some((arr) => arr.length > 0);

  const handleResetFilters = () => {
    setGlobalSearch('');
    setQuickFilter('ALL');
    setColorFilter('ALL');
    setSortRule(null);
    setColumnFilters({});
    setOpenFilterColId(null);
  };

  // Inline update handler
  const handleInlineUpdate = async (rowId: string, field: string, value: unknown) => {
    const isCustom = field.startsWith('custom_');
    setSavingRowId(rowId);

    setProjects((prev) =>
      prev.map((row) => {
        if (row.id !== rowId) return row;
        if (isCustom) {
          return {
            ...row,
            custom_fields: { ...(row.custom_fields || {}), [field]: String(value ?? '') },
          };
        }
        const nextRow: ItProjectRecord = { ...row, [field]: value };
        if (field === 'team') {
          nextRow.team_value = String(value || '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean).length;
        }
        return nextRow;
      })
    );

    const payloadUpdates = isCustom
      ? { custom_fields: { [field]: String(value ?? '') } }
      : { [field]: value };

    try {
      const res = await fetch('/api/it/projects', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: rowId, updates: payloadUpdates }),
      });
      const json = await res.json();
      if (!json?.success) {
        studioToast.error('Save Failed', json?.error || 'Could not update IT project cell.');
      }
    } catch {
      studioToast.error('Network Error', 'Failed saving cell edit.');
    } finally {
      setSavingRowId(null);
    }
  };

  // Quick Blank Row directly into matrix
  const handleQuickBlankRow = async () => {
    const nextIdx = projects.length + 1;
    const draft = {
      sr_no: `IT-${String(nextIdx).padStart(2, '0')}`,
      company_name: '',
      project_name: 'New IT Project',
      referred_by: user?.full_name || '',
      probability: 'High',
      priority: 'Priority',
      status: 'WIP',
      segregation: 'Architecture',
      typology: 'Internal OS',
      ticket_size: 0,
      project_owner: user?.full_name || 'Anagh Kulkarni',
      team: '',
      team_value: 0,
      target_date: '',
      remarks: '',
    };

    try {
      const res = await fetch('/api/it/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ project: draft }),
      });
      const json = await res.json();
      if (json?.success && json.project) {
        setProjects((prev) => [json.project, ...prev]);
        studioToast.success('Blank Row Added', `${draft.sr_no} ready for inline Excel entry.`);
      }
    } catch {
      studioToast.error('Error', 'Unable to insert blank row.');
    }
  };

  // Create Project via Modal
  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newForm.project_name.trim()) {
      studioToast.error('Project Name Required', 'Please provide an IT project or system name.');
      return;
    }

    setCreatingProject(true);
    try {
      const res = await fetch('/api/it/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          project: {
            company_name: newForm.company_name.trim() || 'Internal Systems',
            project_name: newForm.project_name.trim(),
            sr_no: newForm.sr_no.trim() || `IT-${String(projects.length + 1).padStart(2, '0')}`,
            referred_by: newForm.referred_by.trim() || user?.full_name || '',
            probability: newForm.probability,
            priority: newForm.priority,
            status: newForm.status,
            segregation: newForm.segregation,
            typology: newForm.typology,
            ticket_size: Number(newForm.ticket_size || 0) || 0,
            project_owner: newForm.project_owner.trim() || user?.full_name || 'Anagh Kulkarni',
            team: newForm.team.join(', '),
            team_value: newForm.team.length,
            target_date: newForm.target_date,
            remarks: newForm.remarks.trim(),
          },
        }),
      });
      const json = await res.json();
      if (json?.success && json.project) {
        setProjects((prev) => [json.project, ...prev]);
        setIsAddModalOpen(false);
        setNewForm({
          company_name: '',
          project_name: '',
          sr_no: '',
          referred_by: '',
          probability: 'High',
          priority: 'Priority',
          status: 'WIP',
          segregation: 'Architecture',
          typology: 'Internal OS',
          ticket_size: '',
          project_owner: '',
          team: [],
          target_date: '',
          remarks: '',
        });
        studioToast.success('IT Project Created', `${json.project.project_name} added to IT Matrix.`);
      } else {
        studioToast.error('Error', json?.error || 'Could not create IT project.');
      }
    } catch {
      studioToast.error('Error', 'Network error creating IT project.');
    } finally {
      setCreatingProject(false);
    }
  };

  const handleDeleteRow = async (row: ItProjectRecord) => {
    const label = row.project_name || row.company_name || 'this IT row';
    if (!window.confirm(`Remove "${label}" from the IT Command Matrix?`)) return;
    setProjects((prev) => prev.filter((p) => p.id !== row.id));
    try {
      await fetch(`/api/it/projects?id=${encodeURIComponent(row.id)}`, { method: 'DELETE' });
      studioToast.success('Removed', `${label} deleted.`);
    } catch {
      studioToast.error('Delete Failed', 'Could not delete project row.');
      fetchItProjects();
    }
  };

  // Highlight handler
  const handleSelectHighlight = async (rowId: string, themeId: ProjectHighlightThemeId) => {
    setProjectHighlight(rowId, themeId);
    const nextMap = { ...highlights };
    if (themeId === 'none') delete nextMap[rowId];
    else nextMap[rowId] = themeId;
    setHighlights(nextMap);
    setHighlightPickerRowId(null);

    try {
      await fetch('/api/it/projects', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ meta: { highlights: nextMap } }),
      });
    } catch {
      // localStorage already updated
    }
  };

  // Add Custom Column
  const handleAddCustomColumn = async (e: React.FormEvent) => {
    e.preventDefault();
    const label = newColName.trim();
    if (!label) return;
    const newCol: ItCustomColumnDef = {
      id: `custom_${Date.now()}`,
      label,
      minWidth: '150px',
      align: newColType === 'number' ? 'right' : 'left',
      isCustom: true,
      type: newColType,
    };
    const nextMeta: ItMatrixMeta = {
      ...meta,
      customColumns: [...(meta.customColumns || []), newCol],
    };
    setMeta(nextMeta);
    setNewColName('');
    setIsAddColumnOpen(false);
    await fetch('/api/it/projects', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ meta: nextMeta }),
    });
    studioToast.success('Column Added', `"${label}" added to IT Matrix.`);
  };

  // Toggle Column Visibility
  const handleToggleColumn = async (colId: string) => {
    const current = meta.hiddenColumns || [];
    const nextHidden = current.includes(colId)
      ? current.filter((c) => c !== colId)
      : [...current, colId];
    const nextMeta = { ...meta, hiddenColumns: nextHidden };
    setMeta(nextMeta);
    await fetch('/api/it/projects', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ meta: nextMeta }),
    });
  };

  // Export CSV
  const handleExportCsv = () => {
    if (filteredRows.length === 0) {
      studioToast.info('Empty Matrix', 'Add IT project rows before exporting CSV.');
      return;
    }
    const headers = visibleColumns.map((c) => c.label);
    const lines = [
      headers.map((h) => `"${h.replace(/"/g, '""')}"`).join(','),
      ...filteredRows.map((row) =>
        visibleColumns
          .map((col) => {
            const val = getCellValue(row, col.id);
            return `"${String(val).replace(/"/g, '""')}"`;
          })
          .join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `it-command-matrix-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Import CSV into IT Matrix
  const handleImportCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const rows = text
        .split(/\r?\n/)
        .map((r) => r.trim())
        .filter(Boolean);
      if (rows.length < 2) {
        studioToast.error('Invalid CSV', 'CSV must have a header row and at least one project row.');
        return;
      }

      const splitCsvLine = (line: string) => {
        const result: string[] = [];
        let curr = '';
        let inQuotes = false;
        for (let i = 0; i < line.length; i++) {
          const ch = line[i];
          if (ch === '"') {
            if (inQuotes && line[i + 1] === '"') {
              curr += '"';
              i++;
            } else {
              inQuotes = !inQuotes;
            }
          } else if (ch === ',' && !inQuotes) {
            result.push(curr.trim());
            curr = '';
          } else {
            curr += ch;
          }
        }
        result.push(curr.trim());
        return result;
      };

      const headers = splitCsvLine(rows[0]).map((h) => h.toLowerCase());
      const findIdx = (keywords: string[]) =>
        headers.findIndex((h) => keywords.some((k) => h.includes(k)));

      const idxCompany = findIdx(['company', 'client', 'dept']);
      const idxProject = findIdx(['project', 'system', 'title']);
      const idxCode = findIdx(['code', 'sr', 'id']);
      const idxPriority = findIdx(['priority']);
      const idxProb = findIdx(['prob']);
      const idxStatus = findIdx(['status', 'stage']);
      const idxSeg = findIdx(['segregat', 'track']);
      const idxType = findIdx(['typolog', 'stack', 'type']);
      const idxTicket = findIdx(['value', 'ticket', 'budget', 'cost']);
      const idxOwner = findIdx(['owner', 'lead']);
      const idxTeam = findIdx(['team', 'member']);
      const idxTarget = findIdx(['target', 'deadline', 'date']);
      const idxRemarks = findIdx(['remark', 'note']);

      const parsedRows = rows.slice(1).map((line, i) => {
        const cols = splitCsvLine(line);
        const valNum =
          idxTicket >= 0 ? Number(String(cols[idxTicket] || '').replace(/[^0-9.-]/g, '')) || 0 : 0;
        return {
          sr_no: idxCode >= 0 && cols[idxCode] ? cols[idxCode] : `IT-${String(i + 1).padStart(2, '0')}`,
          company_name: idxCompany >= 0 ? cols[idxCompany] || '' : '',
          project_name: idxProject >= 0 ? cols[idxProject] || `Imported Row ${i + 1}` : cols[0] || `Row ${i + 1}`,
          priority: idxPriority >= 0 && cols[idxPriority] ? cols[idxPriority] : 'Priority',
          probability: idxProb >= 0 && cols[idxProb] ? cols[idxProb] : 'High',
          status: idxStatus >= 0 && cols[idxStatus] ? cols[idxStatus] : 'WIP',
          segregation: idxSeg >= 0 ? cols[idxSeg] || '' : '',
          typology: idxType >= 0 && cols[idxType] ? cols[idxType] : 'Internal OS',
          ticket_size: valNum,
          project_owner: idxOwner >= 0 ? cols[idxOwner] || '' : user?.full_name || '',
          team: idxTeam >= 0 ? cols[idxTeam] || '' : '',
          target_date: idxTarget >= 0 ? cols[idxTarget] || '' : '',
          remarks: idxRemarks >= 0 ? cols[idxRemarks] || '' : '',
        };
      });

      const res = await fetch('/api/it/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'bulk_import', rows: parsedRows }),
      });
      const json = await res.json();
      if (json?.success) {
        setProjects(json.projects || []);
        studioToast.success('CSV Imported', `${json.importedCount || parsedRows.length} IT rows imported.`);
      }
    } catch {
      studioToast.error('Import Error', 'Unable to parse CSV file.');
    } finally {
      e.target.value = '';
    }
  };

  // Open Dossier Drawer for IT Project
  const handleOpenDossier = (row: ItProjectRecord) => {
    setDrawerProject({
      id: row.id,
      project_code: row.sr_no || 'IT',
      project_name: row.project_name || row.company_name || 'IT Project',
      company_name: row.company_name || 'IT Department',
      client_name: row.referred_by || row.company_name || 'Internal',
      ticket_size: Number(row.ticket_size || 0),
      current_stage: row.status || 'WIP',
      status: row.status || 'WIP',
      project_owner: row.project_owner || user?.full_name || 'Anagh Kulkarni',
      team: row.team || 'IT Engineering',
      location: 'IT Command Hub',
      priority: row.priority || 'Priority',
    });
    setIsDrawerOpen(true);
  };

  // Add custom segregation sub-option
  const handleAddCustomSegOption = async (row: ItProjectRecord) => {
    const label = customSegInput.trim();
    if (!label) return;
    const groupKey: 'Lead' | 'WIP' = (row.status || '').toLowerCase() === 'lead' ? 'Lead' : 'WIP';
    const existingCustom = meta.customSegregationOptions || { Lead: [], WIP: [] };
    const updatedGroup = Array.from(new Set([...(existingCustom[groupKey] || []), label]));
    const nextMeta: ItMatrixMeta = {
      ...meta,
      customSegregationOptions: {
        ...existingCustom,
        [groupKey]: updatedGroup,
      },
    };
    setMeta(nextMeta);
    setCustomSegInput('');
    handleInlineUpdate(row.id, 'segregation', label);
    setSegPickerRowId(null);
    await fetch('/api/it/projects', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ meta: nextMeta }),
    });
  };

  if (authLoading || loading) {
    return (
      <div className="min-h-screen bg-[var(--studio-bg)] flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-8 h-8 text-[#053229] dark:text-[#72B0AB] animate-spin" />
        <p className="text-xs font-mono uppercase tracking-widest text-[var(--studio-text-muted)]">
          Initializing IT Command Matrix...
        </p>
      </div>
    );
  }

  if (user && !hasAccess) {
    return null;
  }

  const activeChatProject =
    projects.find((p) => p.id === chatProjectId) || projects[0] || null;
  const alertsCount = pendingLeaves.length + financeAlerts.length;

  return (
    <div className="min-h-[100dvh] overflow-x-hidden bg-[var(--studio-bg)] text-[var(--studio-text)] font-sans pb-[calc(4rem+env(safe-area-inset-bottom))]">
      {/* Top Command Header */}
      <div className="bg-[var(--studio-card)] border-b border-[var(--studio-border)] px-4 sm:px-6 lg:px-8 py-4 pt-[calc(1rem+env(safe-area-inset-top))] flex flex-col lg:flex-row lg:items-center justify-between gap-4 sticky top-0 z-40 shadow-2xs">
        <div className="flex items-center gap-3.5">
          {/* Dynamic Left Studio Menu */}
          <div className="relative" ref={studioMenuRef}>
            <button
              type="button"
              onClick={() => setIsStudioMenuOpen(!isStudioMenuOpen)}
              className="p-2.5 rounded-2xl bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] border border-[#A78D78]/30 shadow-md transition-all flex items-center gap-2 cursor-pointer"
              title="Open Internal Tool Navigation"
            >
              <Menu className="w-5 h-5" />
              <span className="hidden md:inline font-bold text-xs tracking-wide">
                Internal Tool
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-[#72B0AB] transition-transform duration-200 ${
                  isStudioMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {isStudioMenuOpen && (
              <div className="absolute top-14 left-0 w-72 bg-[#053229] border border-[#A78D78]/40 rounded-3xl shadow-2xl p-4 z-50 text-[#E1D4C2] space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-[#A78D78]/20">
                  <div>
                    <p className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#72B0AB]">
                      Active Executive Identity
                    </p>
                    <h4 className="font-bold text-sm text-[#E1D4C2] truncate">
                      {user?.full_name || 'IT Lead'}
                    </h4>
                    <span className="inline-block mt-0.5 text-[10px] font-mono bg-[#355E58] px-2 py-0.5 rounded text-[#E1D4C2] uppercase">
                      IT COMMAND &amp; EXECUTIVE
                    </span>
                  </div>
                  <div className="w-10 h-10 rounded-full bg-[#355E58] border border-[#A78D78]/40 flex items-center justify-center font-black text-sm text-[#E1D4C2]">
                    {user?.full_name?.[0]?.toUpperCase() || 'IT'}
                  </div>
                </div>

                <div className="space-y-1">
                  <p className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#A78D78] px-2 mb-1">
                    Department Hubs
                  </p>

                  <Link
                    href="/it"
                    onClick={() => setIsStudioMenuOpen(false)}
                    className="w-full px-3 py-2 rounded-xl text-xs font-bold bg-[#355E58] text-[#E1D4C2] border border-[#A78D78]/30 flex items-center gap-2.5 transition-all"
                  >
                    <Terminal className="w-4 h-4 text-cyan-300" />
                    <span>IT Command Matrix</span>
                  </Link>

                  {isExec && (
                    <>
                      <Link
                        href="/dashboard"
                        onClick={() => setIsStudioMenuOpen(false)}
                        className="w-full px-3 py-2 rounded-xl text-xs font-semibold hover:bg-[#355E58]/50 text-[#E1D4C2]/90 flex items-center gap-2.5 transition-all"
                      >
                        <LayoutDashboard className="w-4 h-4 text-[#72B0AB]" />
                        <span>Executive Cockpit (CEO)</span>
                      </Link>

                      {FEATURE_FLAGS.ENABLE_EXECUTIVE_DASHBOARD && (
                        <Link
                          href="/executive/dashboard"
                          onClick={() => setIsStudioMenuOpen(false)}
                          className="w-full px-3 py-2 rounded-xl text-xs font-semibold hover:bg-[#355E58]/50 text-[#E1D4C2]/90 flex items-center gap-2.5 transition-all"
                        >
                          <FolderKanban className="w-4 h-4 text-[#FE9179]" />
                          <span>Executive Overview</span>
                        </Link>
                      )}
                    </>
                  )}

                  <Link
                    href="/architecture"
                    onClick={() => setIsStudioMenuOpen(false)}
                    className="w-full px-3 py-2 rounded-xl text-xs font-semibold hover:bg-[#355E58]/50 text-[#E1D4C2]/80 hover:text-[#E1D4C2] flex items-center gap-2.5 transition-all"
                  >
                    <Compass className="w-4 h-4 text-[#72B0AB]" />
                    <span>Architecture &amp; Design</span>
                  </Link>

                  <Link
                    href="/site"
                    onClick={() => setIsStudioMenuOpen(false)}
                    className="w-full px-3 py-2 rounded-xl text-xs font-semibold hover:bg-[#355E58]/50 text-[#E1D4C2]/80 hover:text-[#E1D4C2] flex items-center gap-2.5 transition-all"
                  >
                    <HardHat className="w-4 h-4 text-[#B89D47]" />
                    <span>Civil &amp; Site Operations</span>
                  </Link>

                  <Link
                    href="/procurement"
                    onClick={() => setIsStudioMenuOpen(false)}
                    className="w-full px-3 py-2 rounded-xl text-xs font-semibold hover:bg-[#355E58]/50 text-[#E1D4C2]/80 hover:text-[#E1D4C2] flex items-center gap-2.5 transition-all"
                  >
                    <Truck className="w-4 h-4 text-[#72B0AB]" />
                    <span>Procurement &amp; Trades</span>
                  </Link>

                  <Link
                    href="/hr"
                    onClick={() => setIsStudioMenuOpen(false)}
                    className="w-full px-3 py-2 rounded-xl text-xs font-semibold hover:bg-[#355E58]/50 text-[#E1D4C2]/80 hover:text-[#E1D4C2] flex items-center gap-2.5 transition-all"
                  >
                    <Users2 className="w-4 h-4 text-[#FE9179]" />
                    <span>People &amp; HR Governance</span>
                  </Link>

                  <Link
                    href="/admin"
                    onClick={() => setIsStudioMenuOpen(false)}
                    className="w-full px-3 py-2 rounded-xl text-xs font-semibold hover:bg-[#355E58]/50 text-[#E1D4C2]/80 hover:text-[#E1D4C2] flex items-center gap-2.5 transition-all"
                  >
                    <Wallet className="w-4 h-4 text-[#72B0AB]" />
                    <span>Office Admin &amp; Petty Cash</span>
                  </Link>

                  <Link
                    href="/finance"
                    onClick={() => setIsStudioMenuOpen(false)}
                    className="w-full px-3 py-2 rounded-xl text-xs font-semibold hover:bg-[#355E58]/50 text-[#E1D4C2]/80 hover:text-[#E1D4C2] flex items-center gap-2.5 transition-all"
                  >
                    <Landmark className="w-4 h-4 text-[#BCDDDC]" />
                    <span>Finance &amp; Treasury</span>
                  </Link>
                </div>

                <div className="pt-2 border-t border-[#A78D78]/20 flex items-center justify-between gap-2 px-1">
                  <button
                    type="button"
                    onClick={() => {
                      setIsStudioMenuOpen(false);
                      openSettings();
                    }}
                    className="px-2.5 py-1 rounded-xl text-[11px] font-bold text-[#72B0AB] hover:bg-[#355E58]/50 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Palette className="w-3.5 h-3.5" />
                    Appearance
                  </button>
                  <button
                    type="button"
                    onClick={() => signOut()}
                    className="px-2.5 py-1 rounded-xl text-xs font-bold text-[#FE9179] hover:bg-[#355E58]/50 flex items-center gap-1.5 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" /> Sign Out
                  </button>
                </div>
              </div>
            )}
          </div>

          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider bg-[#053229] text-[#E1D4C2] px-2 py-0.5 rounded">
                IT Command
              </span>
              <span className="text-xs text-[var(--studio-text-muted)] font-mono">
                Internal Tool
              </span>
            </div>
            <h1 className="text-base sm:text-xl font-black tracking-tight text-[var(--studio-text)] mt-0.5">
              IT Software &amp; Systems Pipeline Matrix
            </h1>
          </div>
        </div>

        {/* Right Header Action Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (!chatProjectId && projects.length > 0) {
                setChatProjectId(projects[0].id);
              }
              setIsChatDrawerOpen(true);
            }}
            className="px-3.5 py-1.5 rounded-xl border border-sky-400/40 bg-gradient-to-r from-[#0f172a] via-[#1e3a8a] to-[#0d9488] hover:brightness-110 text-white text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-sm"
            title="Open live IT Project Chat Room"
          >
            <MessageSquare className="w-3.5 h-3.5 text-[#38bdf8]" />
            <span>Chat Room</span>
          </button>

          <button
            type="button"
            onClick={() => setIsDailyTasksOpen(true)}
            className="px-3.5 py-1.5 rounded-xl border border-[#A78D78]/30 bg-white hover:bg-[#FAF8F5] text-[#053229] text-xs font-bold transition-all flex items-center gap-2 cursor-pointer shadow-2xs"
          >
            <ListTodo className="w-3.5 h-3.5 text-[#72B0AB]" />
            <span>Daily Tasks</span>
          </button>

          <CeoNotificationDrawer
            theme="light"
            onSelectProjectId={(projectId) => {
              const found = projects.find((p) => p.id === projectId);
              if (found) {
                handleOpenDossier(found);
              } else {
                router.push(
                  FEATURE_FLAGS.ENABLE_SCRUM_MASTER_VIEW
                    ? `/projects/${projectId}`
                    : `/dashboard?project=${encodeURIComponent(projectId)}`
                );
              }
            }}
          />

          <div className="relative">
            <button
              id="it-executive-alerts-bell"
              data-notification-bell="true"
              type="button"
              onClick={() => setIsNotificationsOpen((prev) => !prev)}
              className={`relative px-3.5 py-1.5 rounded-xl border text-xs font-bold transition-all flex items-center gap-2 cursor-pointer shadow-2xs ${
                isNotificationsOpen
                  ? 'bg-[#053229] text-[#E1D4C2] border-[#72B0AB]/50 shadow-md ring-2 ring-[#72B0AB]/30'
                  : alertsCount > 0
                  ? 'bg-amber-50 text-[#053229] border-amber-300 hover:bg-amber-100'
                  : 'bg-white text-[#053229] border-[#A78D78]/30 hover:bg-[#FAF8F5]'
              }`}
              title="Leave Approval Requests & System Notifications"
            >
              <Bell
                className={`w-3.5 h-3.5 ${
                  alertsCount > 0 ? 'text-[#FE9179] animate-bounce' : 'text-[#355E58]'
                }`}
              />
              <span>Alerts</span>
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono font-black ${
                  alertsCount > 0
                    ? 'bg-red-600 text-white'
                    : 'text-[#355E58] bg-[#FAF8F5] border border-[#A78D78]/20'
                }`}
              >
                {alertsCount}
              </span>
            </button>

            <ExecutiveNotificationCenter
              isOpen={isNotificationsOpen}
              onClose={() => setIsNotificationsOpen(false)}
              pendingLeaves={pendingLeaves}
              financeAlerts={financeAlerts}
              onMarkFinanceRead={handleMarkFinanceRead}
              onQuickApprove={(leave: LeaveRequestRecord) =>
                handleLeaveDecision(
                  leave.id,
                  'approved',
                  leave.days_count,
                  leave.user_id || leave.user?.id || ''
                )
              }
              onQuickDeny={(leave: LeaveRequestRecord) =>
                handleLeaveDecision(
                  leave.id,
                  'rejected',
                  leave.days_count,
                  leave.user_id || leave.user?.id || ''
                )
              }
              onSelectLeave={(leave: LeaveRequestRecord) => {
                setSelectedLeaveForModal(leave);
                setIsLeaveDetailsModalOpen(true);
              }}
            />
          </div>

          <button
            type="button"
            onClick={() => setIsBudgetHidden(!isBudgetHidden)}
            className="px-3 py-1.5 bg-white border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] hover:bg-[#FAF8F5] transition-all flex items-center gap-1.5 shadow-2xs cursor-pointer"
          >
            {isBudgetHidden ? (
              <>
                <Eye className="w-3.5 h-3.5 text-[#72B0AB]" />
                <span className="hidden sm:inline">Show Value</span>
              </>
            ) : (
              <>
                <EyeOff className="w-3.5 h-3.5 text-[#A78D78]" />
                <span className="hidden sm:inline">Hide Value</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setIsAddModalOpen(true)}
            className="px-4 py-1.5 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-full text-xs font-bold transition-all flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-[#72B0AB]" />
            <span>+ Add Project</span>
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-[1780px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 space-y-5">
        {/* KPI Summary Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-[var(--studio-card)] border border-[var(--studio-border)] rounded-3xl p-5 shadow-xs flex items-center justify-between">
            <div>
              <p className="text-[10px] font-mono uppercase tracking-widest text-[var(--studio-text-muted)]">
                IT Projects Registry
              </p>
              <div className="flex items-baseline gap-2.5 mt-1">
                <span className="text-3xl font-black text-[var(--studio-text)]">
                  {metrics.total}
                </span>
                <span className="text-xs font-bold text-amber-600 dark:text-amber-300">
                  {metrics.priorityCount} Priority
                </span>
              </div>
              <p className="text-[11px] text-[var(--studio-text-muted)] mt-1">
                Clean IT workspace — isolated from CEO Studio sheet
              </p>
            </div>
            <div className="w-12 h-12 rounded-2xl bg-[#053229]/10 dark:bg-white/10 flex items-center justify-center">
              <FileSpreadsheet className="w-6 h-6 text-[#053229] dark:text-[#72B0AB]" />
            </div>
          </div>

          <div className="bg-[var(--studio-card)] border border-[var(--studio-border)] rounded-3xl p-5 shadow-xs flex items-center justify-between">
            <div>
              <p className="text-[10px] font-mono uppercase tracking-widest text-[var(--studio-text-muted)]">
                Active Sprints vs Pipeline Leads
              </p>
              <div className="flex items-baseline gap-3 mt-1">
                <span className="text-3xl font-black text-emerald-700 dark:text-emerald-300">
                  {metrics.wipCount} <span className="text-sm font-bold">WIP</span>
                </span>
                <span className="text-lg font-black text-sky-700 dark:text-sky-300">
                  {metrics.leadCount} <span className="text-xs font-bold">Leads</span>
                </span>
              </div>
              <p className="text-[11px] text-[var(--studio-text-muted)] mt-1">
                Click any project name to open Dossier, Schedule Task &amp; Chat
              </p>
            </div>
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 flex items-center justify-center">
              <Terminal className="w-6 h-6 text-emerald-600 dark:text-emerald-300" />
            </div>
          </div>

          <div className="bg-[#053229] text-[#E1D4C2] rounded-3xl p-5 shadow-md flex items-center justify-between border border-[#A78D78]/30">
            <div>
              <p className="text-[10px] font-mono uppercase tracking-widest text-[#72B0AB]">
                Total IT Pipeline / Budget Value
              </p>
              <div className="text-2xl sm:text-3xl font-black mt-1 tracking-tight">
                {isBudgetHidden ? '₹ ••••••••' : formatINR(metrics.totalBudget)}
              </div>
              <p className="text-[11px] text-[#E1D4C2]/70 mt-1">
                Executive access: Rohit, Anagh, Jayesh &amp; Super Admin
              </p>
            </div>
            <div className="w-12 h-12 rounded-2xl bg-[#355E58] flex items-center justify-center">
              <Sparkles className="w-6 h-6 text-[#FE9179]" />
            </div>
          </div>
        </div>

        {/* Excel Toolbar */}
        <div className="bg-[var(--studio-card)] border border-[var(--studio-border)] rounded-3xl p-4 shadow-xs space-y-3">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            {/* Search + Quick Pills */}
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search className="w-4 h-4 text-[var(--studio-text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={globalSearch}
                  onChange={(e) => setGlobalSearch(e.target.value)}
                  placeholder="Search IT project, client, code, stack, lead..."
                  className="w-full pl-9 pr-8 py-2 rounded-2xl border border-[#A78D78]/30 bg-white text-xs text-[#053229] focus:outline-none focus:ring-2 focus:ring-[#72B0AB]/40"
                />
                {globalSearch && (
                  <button
                    type="button"
                    onClick={() => setGlobalSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(['ALL', 'WIP', 'LEAD', 'PRIORITY'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setQuickFilter(tab)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      quickFilter === tab
                        ? 'bg-[#053229] text-[#E1D4C2] shadow-2xs'
                        : 'bg-white border border-[#A78D78]/30 text-[#053229] hover:bg-[#FAF8F5]'
                    }`}
                  >
                    {tab === 'ALL'
                      ? `All (${projects.length})`
                      : tab === 'WIP'
                      ? `WIP (${metrics.wipCount})`
                      : tab === 'LEAD'
                      ? `Leads (${metrics.leadCount})`
                      : `Priority (${metrics.priorityCount})`}
                  </button>
                ))}
              </div>
            </div>

            {/* Excel Actions */}
            <div className="flex flex-wrap items-center gap-2">
              {savingRowId && (
                <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-300 flex items-center gap-1 mr-1">
                  <Loader2 className="w-3 h-3 animate-spin" /> Syncing...
                </span>
              )}

              <button
                type="button"
                onClick={handleQuickBlankRow}
                className="px-3 py-1.5 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Quick Blank Row</span>
              </button>

              <button
                type="button"
                onClick={() => setIsAddColumnOpen(true)}
                className="px-3 py-1.5 rounded-xl border border-[#A78D78]/30 bg-white hover:bg-[#FAF8F5] text-[#053229] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#72B0AB]" />
                <span>+ Custom Column</span>
              </button>

              {/* Column Visibility Dropdown */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setIsColumnPickerOpen((prev) => !prev)}
                  className="px-3 py-1.5 rounded-xl border border-[#A78D78]/30 bg-white hover:bg-[#FAF8F5] text-[#053229] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Columns3 className="w-3.5 h-3.5 text-[#72B0AB]" />
                  <span>Columns ({visibleColumns.length})</span>
                </button>
                {isColumnPickerOpen && (
                  <div className="absolute right-0 mt-2 w-60 bg-white border border-[#A78D78]/30 rounded-2xl shadow-xl p-3 z-50 space-y-1.5 max-h-80 overflow-y-auto">
                    <p className="text-[10px] font-mono font-bold uppercase tracking-wider text-zinc-500 px-1 pb-1 border-b border-zinc-100">
                      Visible Matrix Columns
                    </p>
                    {allColumns.map((col) => {
                      const isShown = !(meta.hiddenColumns || []).includes(col.id);
                      return (
                        <label
                          key={col.id}
                          className="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-zinc-50 text-xs font-medium text-zinc-800 cursor-pointer"
                        >
                          <span>{col.label}</span>
                          <input
                            type="checkbox"
                            checked={isShown}
                            disabled={col.locked}
                            onChange={() => handleToggleColumn(col.id)}
                            className="accent-[#053229]"
                          />
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept=".csv"
                onChange={handleImportCsv}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-1.5 rounded-xl border border-[#A78D78]/30 bg-white hover:bg-[#FAF8F5] text-[#053229] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-[#72B0AB]" />
                <span>Import CSV</span>
              </button>

              <button
                type="button"
                onClick={handleExportCsv}
                className="px-3 py-1.5 rounded-xl border border-[#A78D78]/30 bg-white hover:bg-[#FAF8F5] text-[#053229] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#72B0AB]" />
                <span>Export CSV</span>
              </button>

              <select
                value={colorFilter}
                onChange={(e) =>
                  setColorFilter(e.target.value as 'ALL' | 'HIGHLIGHTED' | ProjectHighlightThemeId)
                }
                className="px-2.5 py-1.5 rounded-xl border border-[#A78D78]/30 bg-white hover:bg-[#FAF8F5] text-[#053229] text-xs font-bold cursor-pointer"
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

              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="px-3 py-1.5 rounded-xl border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Excel-Style Spreadsheet Table */}
        <div className="bg-[var(--studio-card)] border border-[var(--studio-border)] rounded-3xl shadow-xs overflow-hidden">
          <div className="overflow-x-auto max-h-[72vh] overflow-y-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-30">
                <tr className="bg-[#FFF8D6] border-b border-[#A78D78]/30 text-[#053229] font-bold">
                  <th className="sticky left-0 z-30 bg-[#FDF4C4] border-r border-[#A78D78]/25 px-3 py-3 text-center w-14 min-w-[56px]">
                    #
                  </th>
                  {visibleColumns.map((col, cIdx) => {
                    const isSorted = sortRule?.field === col.id;
                    const activeCount = (columnFilters[col.id] || []).length;
                    const uniqueValues = Array.from(
                      new Set(projects.map((r) => getCellValue(r, col.id).trim() || '(Blank)'))
                    ).sort();

                    return (
                      <th
                        key={col.id}
                        style={{ minWidth: col.minWidth }}
                        className={`relative border-r border-[#A78D78]/20 px-3 py-2.5 select-none ${
                          cIdx === 0 ? 'sticky left-14 z-20 bg-[#FDF4C4]' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setSortRule((prev) =>
                                prev?.field === col.id
                                  ? prev.direction === 'asc'
                                    ? { field: col.id, direction: 'desc' }
                                    : null
                                  : { field: col.id, direction: 'asc' }
                              )
                            }
                            className="flex items-center gap-1 text-left font-bold hover:underline cursor-pointer truncate"
                          >
                            <span>{col.label}</span>
                            {isSorted &&
                              (sortRule?.direction === 'asc' ? (
                                <ArrowUp className="w-3 h-3 shrink-0" />
                              ) : (
                                <ArrowDown className="w-3 h-3 shrink-0" />
                              ))}
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setFilterSearchTerm('');
                              setOpenFilterColId(openFilterColId === col.id ? null : col.id);
                            }}
                            className={`p-1 rounded hover:bg-black/10 cursor-pointer shrink-0 ${
                              activeCount > 0 ? 'text-emerald-700 bg-emerald-100' : ''
                            }`}
                            title={`Filter ${col.label}`}
                          >
                            <Filter className="w-3 h-3" />
                          </button>
                        </div>

                        {openFilterColId === col.id && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="absolute left-0 top-full mt-1 w-60 bg-white border border-[#A78D78]/30 rounded-2xl shadow-2xl p-3 z-50 text-zinc-800 font-normal space-y-2"
                          >
                            <div className="flex items-center justify-between border-b border-zinc-100 pb-1.5">
                              <span className="text-[11px] font-bold">{col.label} Filter</span>
                              <button
                                type="button"
                                onClick={() => {
                                  setColumnFilters((prev) => {
                                    const copy = { ...prev };
                                    delete copy[col.id];
                                    return copy;
                                  });
                                  setOpenFilterColId(null);
                                }}
                                className="text-[10px] font-bold text-red-600 hover:underline cursor-pointer"
                              >
                                Clear
                              </button>
                            </div>
                            <input
                              type="text"
                              value={filterSearchTerm}
                              onChange={(e) => setFilterSearchTerm(e.target.value)}
                              placeholder="Search values..."
                              className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 text-xs focus:outline-none"
                            />
                            <div className="max-h-44 overflow-y-auto space-y-1">
                              {uniqueValues
                                .filter((v) =>
                                  v.toLowerCase().includes(filterSearchTerm.trim().toLowerCase())
                                )
                                .map((val) => {
                                  const checked = (columnFilters[col.id] || []).includes(val);
                                  return (
                                    <label
                                      key={val}
                                      className="flex items-center gap-2 px-1.5 py-1 rounded hover:bg-zinc-50 cursor-pointer text-xs"
                                    >
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() => {
                                          setColumnFilters((prev) => {
                                            const curr = prev[col.id] || [];
                                            const next = checked
                                              ? curr.filter((x) => x !== val)
                                              : [...curr, val];
                                            return { ...prev, [col.id]: next };
                                          });
                                        }}
                                        className="accent-[#053229]"
                                      />
                                      <span className="truncate">{val}</span>
                                    </label>
                                  );
                                })}
                            </div>
                          </div>
                        )}
                      </th>
                    );
                  })}
                  <th className="border-l border-[#A78D78]/20 px-3 py-2.5 text-center min-w-[110px]">
                    Actions
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-[var(--studio-border)]">
                {filteredRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={visibleColumns.length + 2}
                      className="py-16 px-6 text-center"
                    >
                      <div className="max-w-md mx-auto space-y-3">
                        <div className="w-12 h-12 mx-auto rounded-2xl bg-[#053229]/10 dark:bg-white/10 flex items-center justify-center">
                          <Terminal className="w-6 h-6 text-[#053229] dark:text-[#72B0AB]" />
                        </div>
                        <h3 className="text-sm font-black text-[var(--studio-text)]">
                          {projects.length === 0
                            ? 'IT Command Matrix is Clean & Empty'
                            : 'No IT Projects Match Your Active Filters'}
                        </h3>
                        <p className="text-xs text-[var(--studio-text-muted)]">
                          {projects.length === 0
                            ? 'No CEO dashboard rows were copied here. Add your IT projects, tasks, values, and owners using "+ Add Project", "Quick Blank Row", or "Import CSV".'
                            : 'Adjust your search query or reset filters to see your IT project rows.'}
                        </p>
                        <div className="flex items-center justify-center gap-2 pt-2">
                          <button
                            type="button"
                            onClick={() => setIsAddModalOpen(true)}
                            className="px-4 py-2 rounded-full bg-[#053229] text-[#E1D4C2] text-xs font-bold hover:bg-[#355E58] cursor-pointer"
                          >
                            + Add First IT Project
                          </button>
                          <button
                            type="button"
                            onClick={handleQuickBlankRow}
                            className="px-4 py-2 rounded-full border border-[#A78D78]/30 bg-white text-[#053229] text-xs font-bold hover:bg-[#FAF8F5] cursor-pointer"
                          >
                            + Quick Blank Row
                          </button>
                        </div>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((row, rIdx) => {
                    const hlId = highlights[row.id] || 'none';
                    const hlTheme = getHighlightTheme(hlId);
                    const isHighlighted = hlId !== 'none';
                    const segGroup: 'Lead' | 'WIP' =
                      (row.status || '').toLowerCase() === 'lead' ? 'Lead' : 'WIP';
                    const segChoices = Array.from(
                      new Set([
                        ...(segGroup === 'Lead'
                          ? DEFAULT_LEAD_SEGREGATION
                          : DEFAULT_WIP_SEGREGATION),
                        ...(meta.customSegregationOptions?.[segGroup] || []),
                      ])
                    );

                    return (
                      <tr
                        key={row.id}
                        data-highlighted={isHighlighted ? 'true' : undefined}
                        style={isHighlighted ? { backgroundColor: hlTheme.rowBgHex } : undefined}
                        className={`transition-colors group ${
                          isHighlighted ? '' : 'hover:bg-[#FAF8F5]'
                        }`}
                      >
                        {/* Sticky Row Number + Highlight Theme Trigger */}
                        <td
                          style={
                            isHighlighted
                              ? { backgroundColor: hlTheme.stickyIndexBgHex }
                              : undefined
                          }
                          className="sticky left-0 z-10 bg-inherit border-r border-[#A78D78]/20 px-2 py-2 text-center font-mono text-[11px] font-bold relative"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setHighlightPickerRowId(
                                highlightPickerRowId === row.id ? null : row.id
                              )
                            }
                            className="w-7 h-7 rounded-lg hover:bg-black/10 inline-flex items-center justify-center cursor-pointer"
                            title="Highlight row color"
                          >
                            {rIdx + 1}
                          </button>

                          {highlightPickerRowId === row.id && (
                            <div className="absolute left-2 top-full mt-1 w-48 bg-white border border-zinc-200 rounded-2xl shadow-2xl p-2 z-50 text-left space-y-1">
                              <p className="text-[10px] font-mono font-bold uppercase text-zinc-500 px-1.5">
                                Highlight Theme
                              </p>
                              {PROJECT_HIGHLIGHT_THEMES.map((themeOption) => (
                                <button
                                  key={themeOption.id}
                                  type="button"
                                  onClick={() => handleSelectHighlight(row.id, themeOption.id)}
                                  className="w-full flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-zinc-100 text-xs text-zinc-800 cursor-pointer"
                                >
                                  <span
                                    className="w-3.5 h-3.5 rounded-full border border-zinc-300"
                                    style={{ backgroundColor: themeOption.swatchHex }}
                                  />
                                  <span className="flex-1 truncate">{themeOption.label}</span>
                                  {hlId === themeOption.id && <Check className="w-3 h-3" />}
                                </button>
                              ))}
                            </div>
                          )}
                        </td>

                        {/* Matrix Columns */}
                        {visibleColumns.map((col, cIdx) => {
                          const cellVal = getCellValue(row, col.id);
                          const stickyCompanyCls =
                            cIdx === 0 ? 'sticky left-14 z-10 bg-inherit font-semibold' : '';

                          if (col.id === 'project_name') {
                            return (
                              <td
                                key={col.id}
                                className="border-r border-[#A78D78]/20 px-2.5 py-2"
                              >
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    defaultValue={row.project_name}
                                    onBlur={(e) => {
                                      if (e.target.value !== row.project_name) {
                                        handleInlineUpdate(row.id, 'project_name', e.target.value);
                                      }
                                    }}
                                    className="flex-1 min-w-0 bg-transparent font-bold focus:outline-none focus:bg-amber-50/60 px-1.5 py-1 rounded"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleOpenDossier(row)}
                                    className="px-2 py-0.5 rounded-lg bg-[#053229]/10 hover:bg-[#053229] hover:text-white text-[10px] font-bold cursor-pointer shrink-0 transition-colors"
                                    title="Open Dossier, Notes, Schedule Task & Chat"
                                  >
                                    Dossier
                                  </button>
                                </div>
                              </td>
                            );
                          }

                          if (col.id === 'probability') {
                            return (
                              <td
                                key={col.id}
                                className="border-r border-[#A78D78]/20 px-2 py-2 text-center"
                              >
                                <select
                                  value={row.probability || 'Medium'}
                                  onChange={(e) =>
                                    handleInlineUpdate(row.id, 'probability', e.target.value)
                                  }
                                  className="px-2 py-1 rounded-lg border border-[#A78D78]/30 bg-white text-zinc-900 text-xs font-semibold cursor-pointer"
                                >
                                  {PROBABILITY_OPTIONS.map((opt) => (
                                    <option key={opt} value={opt}>
                                      {opt}
                                    </option>
                                  ))}
                                </select>
                              </td>
                            );
                          }

                          if (col.id === 'priority') {
                            return (
                              <td
                                key={col.id}
                                className="border-r border-[#A78D78]/20 px-2 py-2 text-center"
                              >
                                <select
                                  value={row.priority || 'Priority'}
                                  onChange={(e) =>
                                    handleInlineUpdate(row.id, 'priority', e.target.value)
                                  }
                                  className="px-2 py-1 rounded-lg border border-[#A78D78]/30 bg-white text-zinc-900 text-xs font-semibold cursor-pointer"
                                >
                                  {PRIORITY_OPTIONS.map((opt) => (
                                    <option key={opt} value={opt}>
                                      {opt}
                                    </option>
                                  ))}
                                </select>
                              </td>
                            );
                          }

                          if (col.id === 'status') {
                            return (
                              <td
                                key={col.id}
                                className="border-r border-[#A78D78]/20 px-2 py-2 text-center"
                              >
                                <select
                                  value={row.status || 'WIP'}
                                  onChange={(e) =>
                                    handleInlineUpdate(row.id, 'status', e.target.value)
                                  }
                                  className="px-2 py-1 rounded-lg border border-[#A78D78]/30 bg-white text-zinc-900 text-xs font-bold cursor-pointer"
                                >
                                  {STATUS_OPTIONS.map((opt) => (
                                    <option key={opt} value={opt}>
                                      {opt}
                                    </option>
                                  ))}
                                </select>
                              </td>
                            );
                          }

                          if (col.id === 'segregation') {
                            return (
                              <td
                                key={col.id}
                                className="relative border-r border-[#A78D78]/20 px-2 py-2 text-center"
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSegPickerRowId(segPickerRowId === row.id ? null : row.id)
                                  }
                                  className="px-2.5 py-1 rounded-lg border border-[#A78D78]/30 bg-white text-zinc-900 text-xs font-semibold hover:bg-zinc-50 cursor-pointer w-full truncate"
                                >
                                  {row.segregation || 'Select track...'}
                                </button>

                                {segPickerRowId === row.id && (
                                  <div className="absolute left-1 top-full mt-1 w-56 bg-white border border-zinc-200 rounded-2xl shadow-2xl p-2.5 z-50 text-left space-y-2 text-zinc-900">
                                    <p className="text-[10px] font-mono font-bold uppercase text-zinc-500">
                                      {segGroup} Segregation Track
                                    </p>
                                    <div className="flex flex-wrap gap-1">
                                      {segChoices.map((choice) => (
                                        <button
                                          key={choice}
                                          type="button"
                                          onClick={() => {
                                            handleInlineUpdate(row.id, 'segregation', choice);
                                            setSegPickerRowId(null);
                                          }}
                                          className={`px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                                            row.segregation === choice
                                              ? 'bg-[#053229] text-white'
                                              : 'bg-zinc-100 text-zinc-800 hover:bg-zinc-200'
                                          }`}
                                        >
                                          {choice}
                                        </button>
                                      ))}
                                    </div>
                                    <div className="flex gap-1 pt-1 border-t border-zinc-100">
                                      <input
                                        type="text"
                                        value={customSegInput}
                                        onChange={(e) => setCustomSegInput(e.target.value)}
                                        placeholder="Custom track..."
                                        className="flex-1 min-w-0 px-2 py-1 rounded-lg border border-zinc-200 text-[11px]"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => handleAddCustomSegOption(row)}
                                        className="px-2 py-1 rounded-lg bg-[#053229] text-white text-[11px] font-bold cursor-pointer"
                                      >
                                        Add
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </td>
                            );
                          }

                          if (col.id === 'typology') {
                            return (
                              <td
                                key={col.id}
                                className="border-r border-[#A78D78]/20 px-2 py-2 text-center"
                              >
                                <input
                                  type="text"
                                  list={`it-typologies-${row.id}`}
                                  defaultValue={row.typology}
                                  onBlur={(e) => {
                                    if (e.target.value !== row.typology) {
                                      handleInlineUpdate(row.id, 'typology', e.target.value);
                                    }
                                  }}
                                  className="w-full px-2 py-1 rounded-lg border border-transparent hover:border-[#A78D78]/30 focus:border-[#72B0AB] bg-transparent text-xs text-center focus:outline-none"
                                />
                                <datalist id={`it-typologies-${row.id}`}>
                                  {TYPOLOGY_OPTIONS.map((t) => (
                                    <option key={t} value={t} />
                                  ))}
                                </datalist>
                              </td>
                            );
                          }

                          if (col.id === 'ticket_size') {
                            return (
                              <td
                                key={col.id}
                                className="border-r border-[#A78D78]/20 px-2.5 py-2 text-right font-mono font-bold"
                              >
                                {isBudgetHidden ? (
                                  <span>₹ •••••</span>
                                ) : (
                                  <input
                                    type="number"
                                    defaultValue={row.ticket_size || 0}
                                    onBlur={(e) => {
                                      const nextVal = Number(e.target.value || 0) || 0;
                                      if (nextVal !== Number(row.ticket_size || 0)) {
                                        handleInlineUpdate(row.id, 'ticket_size', nextVal);
                                      }
                                    }}
                                    className="w-full text-right bg-transparent font-mono font-bold focus:outline-none focus:bg-amber-50/60 px-1.5 py-1 rounded"
                                  />
                                )}
                              </td>
                            );
                          }

                          if (col.id === 'project_owner') {
                            return (
                              <td
                                key={col.id}
                                className="border-r border-[#A78D78]/20 px-2 py-2 text-center"
                              >
                                <select
                                  value={row.project_owner || ''}
                                  onChange={(e) =>
                                    handleInlineUpdate(row.id, 'project_owner', e.target.value)
                                  }
                                  className="w-full px-2 py-1 rounded-lg border border-[#A78D78]/30 bg-white text-zinc-900 text-xs font-semibold cursor-pointer"
                                >
                                  <option value="">Select Lead</option>
                                  {Array.from(
                                    new Set([
                                      'Anagh Kulkarni',
                                      'Rohit Kadam',
                                      'Jayesh Kulkarni',
                                      ...employees.map((e) => e.full_name),
                                    ])
                                  ).map((name) => (
                                    <option key={name} value={name}>
                                      {name}
                                    </option>
                                  ))}
                                </select>
                              </td>
                            );
                          }

                          if (col.id === 'team') {
                            const members = (row.team || '')
                              .split(',')
                              .map((m) => m.trim())
                              .filter(Boolean);
                            const openAbove =
                              teamPickerRect && typeof window !== 'undefined'
                                ? window.innerHeight - teamPickerRect.bottom < 300 &&
                                  teamPickerRect.top > 300
                                : false;
                            return (
                              <td
                                key={col.id}
                                className="relative border-r border-[#A78D78]/20 px-2.5 py-2"
                              >
                                <button
                                  type="button"
                                  data-team-popover-trigger="true"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (teamPickerRowId === row.id) {
                                      setTeamPickerRowId(null);
                                      setTeamPickerRect(null);
                                    } else {
                                      const rect = e.currentTarget.getBoundingClientRect();
                                      setTeamPickerRect({
                                        top: rect.top,
                                        bottom: rect.bottom,
                                        left: rect.left,
                                      });
                                      setTeamPickerRowId(row.id);
                                      setCustomItTeamDraft('');
                                    }
                                  }}
                                  className="w-full text-left flex flex-wrap gap-1 items-center min-h-[26px] cursor-pointer"
                                >
                                  {members.length === 0 ? (
                                    <span className="text-[11px] opacity-60">+ Assign team</span>
                                  ) : (
                                    members.map((m) => (
                                      <span
                                        key={m}
                                        className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-[10px] font-bold"
                                      >
                                        {m}
                                      </span>
                                    ))
                                  )}
                                </button>

                                {teamPickerRowId === row.id &&
                                  typeof document !== 'undefined' &&
                                  teamPickerRect &&
                                  createPortal(
                                    <div
                                      data-it-team-popover="true"
                                      onClick={(e) => e.stopPropagation()}
                                      style={{
                                        position: 'fixed',
                                        left: Math.max(
                                          12,
                                          Math.min(teamPickerRect.left, window.innerWidth - 280)
                                        ),
                                        ...(openAbove
                                          ? { bottom: Math.max(12, window.innerHeight - teamPickerRect.top + 6) }
                                          : { top: Math.min(window.innerHeight - 320, teamPickerRect.bottom + 6) }),
                                        width: '264px',
                                      }}
                                      className="bg-white border border-zinc-200 rounded-2xl shadow-2xl p-3 z-[9999] text-zinc-900 space-y-2"
                                    >
                                      <div className="flex items-center justify-between border-b border-zinc-100 pb-1">
                                        <span className="text-[10px] font-mono font-bold uppercase text-zinc-500">
                                          Assign IT Members ({members.length})
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setTeamPickerRowId(null);
                                            setTeamPickerRect(null);
                                          }}
                                          className="text-xs font-bold text-[#053229] cursor-pointer"
                                        >
                                          Done
                                        </button>
                                      </div>
                                      <div className="max-h-48 overflow-y-auto space-y-1">
                                        {Array.from(
                                          new Set([
                                            'Anagh Kulkarni',
                                            'Rohit Kadam',
                                            'Jayesh Kulkarni',
                                            ...employees.map((e) => e.full_name.trim()).filter(Boolean),
                                          ])
                                        ).map((memberName) => {
                                          const isAssigned = members.some(
                                            (x) => x.toLowerCase() === memberName.toLowerCase()
                                          );
                                          return (
                                            <label
                                              key={memberName}
                                              className="flex items-center gap-2 px-1.5 py-1 rounded hover:bg-zinc-50 text-xs cursor-pointer"
                                            >
                                              <input
                                                type="checkbox"
                                                checked={isAssigned}
                                                onChange={() => {
                                                  const next = isAssigned
                                                    ? members.filter(
                                                        (x) => x.toLowerCase() !== memberName.toLowerCase()
                                                      )
                                                    : [...members, memberName];
                                                  handleInlineUpdate(row.id, 'team', next.join(', '));
                                                }}
                                                className="accent-[#053229]"
                                              />
                                              <span className="truncate">{memberName}</span>
                                            </label>
                                          );
                                        })}
                                      </div>
                                      <div className="flex gap-1 pt-1 border-t border-zinc-100">
                                        <input
                                          type="text"
                                          value={customItTeamDraft}
                                          onChange={(e) => setCustomItTeamDraft(e.target.value)}
                                          placeholder="+ Custom member..."
                                          className="flex-1 min-w-0 px-2 py-1 rounded-lg border border-zinc-200 text-[11px]"
                                        />
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const name = customItTeamDraft.trim();
                                            if (!name) return;
                                            const exists = members.some(
                                              (x) => x.toLowerCase() === name.toLowerCase()
                                            );
                                            const next = exists ? members : [...members, name];
                                            handleInlineUpdate(row.id, 'team', next.join(', '));
                                            setCustomItTeamDraft('');
                                          }}
                                          className="px-2 py-1 rounded-lg bg-[#053229] text-white text-[11px] font-bold cursor-pointer"
                                        >
                                          Add
                                        </button>
                                      </div>
                                    </div>,
                                    document.body
                                  )}
                              </td>
                            );
                          }

                          const inputType =
                            col.id === 'target_date' || col.type === 'date'
                              ? 'date'
                              : col.type === 'number'
                              ? 'number'
                              : 'text';

                          return (
                            <td
                              key={col.id}
                              className={`border-r border-[#A78D78]/20 px-2.5 py-2 ${stickyCompanyCls}`}
                            >
                              <input
                                type={inputType}
                                defaultValue={cellVal}
                                onBlur={(e) => {
                                  if (e.target.value !== cellVal) {
                                    handleInlineUpdate(row.id, col.id, e.target.value);
                                  }
                                }}
                                className="w-full bg-transparent focus:outline-none focus:bg-amber-50/60 px-1.5 py-1 rounded text-xs"
                              />
                            </td>
                          );
                        })}

                        {/* Row Quick Actions */}
                        <td className="px-2.5 py-2 text-center">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setChatProjectId(row.id);
                                setIsChatDrawerOpen(true);
                              }}
                              className="p-1.5 rounded-lg hover:bg-sky-100 text-sky-700 cursor-pointer"
                              title="Open IT Project Chat Room"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteRow(row)}
                              className="p-1.5 rounded-lg hover:bg-red-100 text-red-600 cursor-pointer"
                              title="Delete row"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Add IT Project Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#053229]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#A78D78]/30 rounded-3xl w-full max-w-2xl p-6 shadow-2xl space-y-5 max-h-[90dvh] overflow-y-auto text-[#053229]">
            <div className="flex items-center justify-between border-b border-zinc-200 pb-3">
              <div>
                <p className="text-[10px] font-mono uppercase tracking-widest text-[#355E58]">
                  IT Command Matrix Entry
                </p>
                <h2 className="text-lg font-black">Add New IT Project</h2>
              </div>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="p-1.5 rounded-xl hover:bg-zinc-100 text-zinc-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateProject} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="text-[11px] font-bold uppercase text-zinc-600">
                    IT Project / System Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={newForm.project_name}
                    onChange={(e) => setNewForm({ ...newForm, project_name: e.target.value })}
                    placeholder="e.g. Internal Tool v3"
                    className="w-full mt-1 px-3 py-2 rounded-xl border border-zinc-300 text-xs focus:outline-none focus:ring-2 focus:ring-[#72B0AB]"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold uppercase text-zinc-600">
                    Client / Internal Dept
                  </label>
                  <input
                    type="text"
                    value={newForm.company_name}
                    onChange={(e) => setNewForm({ ...newForm, company_name: e.target.value })}
                    placeholder="e.g. Internal IT / Studio"
                    className="w-full mt-1 px-3 py-2 rounded-xl border border-zinc-300 text-xs focus:outline-none focus:ring-2 focus:ring-[#72B0AB]"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold uppercase text-zinc-600">Code / Ref</label>
                  <input
                    type="text"
                    value={newForm.sr_no}
                    onChange={(e) => setNewForm({ ...newForm, sr_no: e.target.value })}
                    placeholder={`IT-${String(projects.length + 1).padStart(2, '0')}`}
                    className="w-full mt-1 px-3 py-2 rounded-xl border border-zinc-300 text-xs"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold uppercase text-zinc-600">
                    Budget / Value (INR)
                  </label>
                  <input
                    type="number"
                    value={newForm.ticket_size}
                    onChange={(e) => setNewForm({ ...newForm, ticket_size: e.target.value })}
                    placeholder="0"
                    className="w-full mt-1 px-3 py-2 rounded-xl border border-zinc-300 text-xs"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold uppercase text-zinc-600">Status</label>
                  <select
                    value={newForm.status}
                    onChange={(e) => setNewForm({ ...newForm, status: e.target.value })}
                    className="w-full mt-1 px-3 py-2 rounded-xl border border-zinc-300 text-xs"
                  >
                    {STATUS_OPTIONS.map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-bold uppercase text-zinc-600">Priority</label>
                  <select
                    value={newForm.priority}
                    onChange={(e) => setNewForm({ ...newForm, priority: e.target.value })}
                    className="w-full mt-1 px-3 py-2 rounded-xl border border-zinc-300 text-xs"
                  >
                    {PRIORITY_OPTIONS.map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-bold uppercase text-zinc-600">
                    Segregation Track
                  </label>
                  <select
                    value={newForm.segregation}
                    onChange={(e) => setNewForm({ ...newForm, segregation: e.target.value })}
                    className="w-full mt-1 px-3 py-2 rounded-xl border border-zinc-300 text-xs"
                  >
                    {[...DEFAULT_WIP_SEGREGATION, ...DEFAULT_LEAD_SEGREGATION].map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-bold uppercase text-zinc-600">
                    Tech Stack / Typology
                  </label>
                  <select
                    value={newForm.typology}
                    onChange={(e) => setNewForm({ ...newForm, typology: e.target.value })}
                    className="w-full mt-1 px-3 py-2 rounded-xl border border-zinc-300 text-xs"
                  >
                    {TYPOLOGY_OPTIONS.map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-bold uppercase text-zinc-600">
                    Tech Lead / Owner
                  </label>
                  <input
                    type="text"
                    value={newForm.project_owner}
                    onChange={(e) => setNewForm({ ...newForm, project_owner: e.target.value })}
                    placeholder="e.g. Anagh Kulkarni / Rohit Kadam"
                    className="w-full mt-1 px-3 py-2 rounded-xl border border-zinc-300 text-xs"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold uppercase text-zinc-600">
                    Target Deadline
                  </label>
                  <input
                    type="date"
                    value={newForm.target_date}
                    onChange={(e) => setNewForm({ ...newForm, target_date: e.target.value })}
                    className="w-full mt-1 px-3 py-2 rounded-xl border border-zinc-300 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold uppercase text-zinc-600">Remarks</label>
                <textarea
                  rows={2}
                  value={newForm.remarks}
                  onChange={(e) => setNewForm({ ...newForm, remarks: e.target.value })}
                  placeholder="Scope summary, stack details, or blockers..."
                  className="w-full mt-1 px-3 py-2 rounded-xl border border-zinc-300 text-xs"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-100">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 rounded-full border border-zinc-300 text-xs font-bold text-zinc-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingProject}
                  className="px-5 py-2 rounded-full bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {creatingProject && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Create IT Project</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Custom Column Modal */}
      {isAddColumnOpen && (
        <div className="fixed inset-0 z-50 bg-[#053229]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#A78D78]/30 rounded-3xl w-full max-w-sm p-6 shadow-2xl space-y-4 text-[#053229]">
            <div className="flex items-center justify-between border-b border-zinc-200 pb-3">
              <h3 className="font-bold text-sm">Add Custom Matrix Column</h3>
              <button
                type="button"
                onClick={() => setIsAddColumnOpen(false)}
                className="text-zinc-500 hover:text-zinc-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddCustomColumn} className="space-y-3">
              <div>
                <label className="text-[11px] font-bold uppercase text-zinc-600">Column Name</label>
                <input
                  type="text"
                  required
                  value={newColName}
                  onChange={(e) => setNewColName(e.target.value)}
                  placeholder="e.g. Repo URL / Sprint #"
                  className="w-full mt-1 px-3 py-2 rounded-xl border border-zinc-300 text-xs"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold uppercase text-zinc-600">Data Type</label>
                <select
                  value={newColType}
                  onChange={(e) => setNewColType(e.target.value as 'text' | 'number' | 'date')}
                  className="w-full mt-1 px-3 py-2 rounded-xl border border-zinc-300 text-xs"
                >
                  <option value="text">Text</option>
                  <option value="number">Number</option>
                  <option value="date">Date</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddColumnOpen(false)}
                  className="px-3 py-1.5 rounded-xl border border-zinc-300 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-xl bg-[#053229] text-[#E1D4C2] text-xs font-bold cursor-pointer"
                >
                  Add Column
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Leave Details Modal */}
      <LeaveDetailsModal
        isOpen={isLeaveDetailsModalOpen}
        leave={selectedLeaveForModal}
        onClose={() => {
          setIsLeaveDetailsModalOpen(false);
          setSelectedLeaveForModal(null);
          fetchPendingLeaves();
        }}
        onDecisionMade={() => {
          setIsLeaveDetailsModalOpen(false);
          setSelectedLeaveForModal(null);
          fetchPendingLeaves();
        }}
        onLeaveDeleted={() => {
          setIsLeaveDetailsModalOpen(false);
          setSelectedLeaveForModal(null);
          fetchPendingLeaves();
        }}
      />

      {/* Daily Tasks Modal (with WIP & Carry Forward support) */}
      <DailyTasksModal
        isOpen={isDailyTasksOpen}
        onClose={() => setIsDailyTasksOpen(false)}
        userName={user?.full_name || 'IT Lead'}
        department={user?.department || 'it'}
        userId={user?.id || ''}
      />

      {/* Project Dossier Drawer (Notes, Schedule Task w/ Start & End Deadline, Schedule Meeting, Chat Tab) */}
      <ProjectDossierDrawer
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        project={drawerProject}
      />

      {/* Slide-Over Live IT Project Chat Room Drawer */}
      {isChatDrawerOpen && (
        <div
          onClick={() => setIsChatDrawerOpen(false)}
          className="fixed inset-0 z-[110] bg-black/50 backdrop-blur-xs flex justify-end"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl bg-white dark:bg-[#0c1815] h-full shadow-2xl flex flex-col border-l border-white/20 p-4 sm:p-5 space-y-3"
          >
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#053229]/10 dark:border-white/10">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <MessageSquare className="w-4 h-4 text-[#38bdf8] shrink-0" />
                <span className="text-xs font-mono font-bold uppercase tracking-wider text-[#053229] dark:text-white shrink-0">
                  IT Chat Room:
                </span>
                <select
                  value={activeChatProject?.id || 'it-department-general'}
                  onChange={(e) => setChatProjectId(e.target.value)}
                  className="flex-1 min-w-0 rounded-xl px-3 py-1.5 text-xs font-bold bg-[#FAF8F5] dark:bg-slate-900 border border-[#A78D78]/30 dark:border-sky-400/30 text-[#053229] dark:text-white focus:outline-none"
                >
                  <option value="it-department-general">IT Department General Lounge</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.project_name || p.company_name || p.id}
                      {p.sr_no ? ` (${p.sr_no})` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => setIsChatDrawerOpen(false)}
                className="p-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-slate-500 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 min-h-0">
              <ProjectChatBox
                projectId={activeChatProject?.id || 'it-department-general'}
                projectName={activeChatProject?.project_name || 'IT Department General Lounge'}
                assignedMemberNames={(activeChatProject?.team || '')
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean)}
                heightClass="h-full"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
