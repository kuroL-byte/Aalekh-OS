'use client';

import React, { useEffect, useState, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import ViewTabs, { WorkspaceViewMode } from '@/components/ViewTabs';
import KpiStrip from '@/components/KpiStrip';
import GroupedTable, { GroupByOption, ProjectExtraMeta } from '@/components/GroupedTable';
import DetailDrawer from '@/components/DetailDrawer';
import StatusPill, { getStatusMeta } from '@/components/StatusPill';
import PriorityFlag from '@/components/PriorityFlag';
import ProbabilityMeter from '@/components/ProbabilityMeter';
import AvatarStack from '@/components/AvatarStack';
import { createClient } from '@/lib/supabaseClient';
import { useAuth, getDepartmentHome } from '@/context/AuthContext';
import { studioToast } from '@/lib/toast';
import { isExecutiveRole, canAccessItCommandDashboard } from '@/lib/projectAccess';
import {
  Table as TableIcon,
  Lock,
  Unlock,
  Eye,
  EyeOff,
  ArrowUp,
  ArrowDown,
  Plus,
  Trash2,
  Filter,
  RotateCcw,
  Search,
  X,
  Loader2,
  ChevronDown,
  GripHorizontal,
  ArrowUpCircle,
  Compass,
  HardHat,
  Truck,
  Users2,
  Terminal,
  LayoutDashboard,
  LogOut,
  ExternalLink,
  Sparkles,
  SlidersHorizontal,
  Pin,
  PinOff,
  Columns3,
  Award,
  Crown,
  Link2,
  ArrowUpDown,
  Bell,
  User,
  Check,
  Wallet,
  Landmark,
  ListTodo,
  BookmarkPlus,
  Bookmark,
  Star,
  FileSpreadsheet,
  Kanban,
  Pencil,
  Palette,
  MessageSquare,
} from 'lucide-react';
import GrantCompOffModal from '@/components/GrantCompOffModal';
import { isCompOffLeaveType, isUnpaidLeaveType } from '@/lib/leaveBalance';
import { canManageCeoTokens } from '@/lib/ceoTokens';
import DailyTasksModal from '@/components/DailyTasksModal';
import ProjectChatBox from '@/components/ProjectChatBox';
import ProjectDetailsModal, { PipelineProjectData } from '@/components/ProjectDetailsModal';
import CompanyProjectsModal from '@/components/CompanyProjectsModal';
import ExecutiveNotificationCenter, { CeoFinanceNotificationItem } from '@/components/ExecutiveNotificationCenter';
import CeoNotificationDrawer from '@/components/CeoNotificationDrawer';
import LeaveDetailsModal, { LeaveRequestRecord } from '@/components/LeaveDetailsModal';
import SaveViewModal from '@/components/SaveViewModal';
import CsvUploader from '@/components/CsvUploader';
import ProjectDossierDrawer, { ProjectDossierData } from '@/components/ProjectDossierDrawer';
import { FEATURE_FLAGS } from '@/lib/featureFlags';
import CompanyAutocompleteInput, { CompanySuggestionOption } from '@/components/CompanyAutocompleteInput';
import {
  SavedMatrixView,
  STORAGE_KEY_SAVED_VIEWS,
  STORAGE_KEY_ACTIVE_VIEW_ID,
} from '@/lib/savedViews';
import {
  ORDERED_PROJECT_HIGHLIGHT_THEMES,
  PROJECT_HIGHLIGHTS_EVENT,
  ProjectHighlightMap,
  ProjectHighlightThemeId,
  getHighlightDisplayName,
  getHighlightSortWeight,
  getHighlightTheme,
  getProjectHighlights,
  mergeServerProjectHighlights,
} from '@/lib/projectHighlights';

export interface EmployeeOption {
  id: string;
  full_name: string;
  department: string;
  designation?: string;
}

interface PipelineProject {
  id: string;
  company_name: string;
  project_name: string;
  referred_by: string;
  probability: 'High' | 'Medium' | 'Low' | string;
  priority: 'Critical' | 'Urgent' | 'Important' | 'Other' | string;
  status: 'ENQ' | 'WIP' | 'REF' | 'Lead' | 'Completed' | 'Shelfed' | string;
  segregation?: string;
  typology: 'Turnkey' | 'EPC' | 'Architectural' | 'Self Redev' | 'PMC' | string;
  ticket_size: number;
  project_owner: string;
  team: string;
  team_value: number;
  sr_no?: string;
  created_at: string;
  last_updated_at?: string | null;
  has_unread_ceo_update?: boolean;
}

type SortField = string;

export interface SortRule {
  columnId: string;
  field?: string;
  direction: 'asc' | 'desc';
}

export const getRuleColumnId = (rule?: SortRule | null): string => rule?.columnId || rule?.field || '';

export const PRIORITY_WEIGHTS: Record<string, number> = {
  critical: 40,
  urgent: 30,
  important: 20,
  other: 10,
};

export const PROBABILITY_WEIGHTS: Record<string, number> = {
  high: 30,
  medium: 20,
  low: 10,
};

export const STATUS_WEIGHTS: Record<string, number> = {
  wip: 60,
  lead: 50,
  enq: 40,
  ref: 30,
  completed: 20,
  shelfed: 10,
};

export const LEAD_SEGREGATION_OPTIONS = ['Hot Lead', 'Warm Lead', 'Cold Lead'] as const;

export const WIP_SEGREGATION_OPTIONS = [
  'Design',
  'Approval',
  'Procurement',
  'Execution',
  'Interior',
] as const;

export const DEFAULT_SEGREGATION_OPTIONS = [
  ...LEAD_SEGREGATION_OPTIONS,
  ...WIP_SEGREGATION_OPTIONS,
  'ENQ',
  'REF',
  'Completed',
  'Shelfed',
] as const;

export const SEGREGATION_WEIGHTS: Record<string, number> = {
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

export const TYPOLOGY_WEIGHTS: Record<string, number> = {
  turnkey: 50,
  'turn-key': 50,
  epc: 40,
  architectural: 30,
  'self redev': 20,
  'self-re-development': 20,
  'self-re-dev': 20,
  pmc: 10,
};

export const DEFAULT_SORT_RULES: SortRule[] = [
  { columnId: 'highlight_color', field: 'highlight_color', direction: 'asc' },
  { columnId: 'company_name', field: 'company_name', direction: 'asc' },
];

export const ALL_TIE_BREAKER_COLUMNS: SortRule[] = [
  { columnId: 'highlight_color', field: 'highlight_color', direction: 'asc' },
  { columnId: 'priority', field: 'priority', direction: 'desc' },
  { columnId: 'probability', field: 'probability', direction: 'desc' },
  { columnId: 'status', field: 'status', direction: 'desc' },
  { columnId: 'segregation', field: 'segregation', direction: 'desc' },
  { columnId: 'ticket_size', field: 'ticket_size', direction: 'desc' },
  { columnId: 'typology', field: 'typology', direction: 'desc' },
  { columnId: 'company_name', field: 'company_name', direction: 'asc' },
  { columnId: 'project_name', field: 'project_name', direction: 'asc' },
  { columnId: 'project_owner', field: 'project_owner', direction: 'asc' },
  { columnId: 'referred_by', field: 'referred_by', direction: 'asc' },
  { columnId: 'team_value', field: 'team_value', direction: 'desc' },
  { columnId: 'sr_no', field: 'sr_no', direction: 'asc' },
  { columnId: 'created_at', field: 'created_at', direction: 'desc' },
];

export interface ColumnDef {
  id: string;
  label: string;
  minWidth: string;
  align?: 'left' | 'center' | 'right';
  locked?: boolean;
  isCustom?: boolean;
  type?: 'text' | 'number' | 'date';
}

const DEFAULT_COLUMNS: ColumnDef[] = [
  { id: 'project_name', label: 'Project', minWidth: '240px', align: 'left', locked: true },
  { id: 'company_name', label: 'Company Name', minWidth: '160px', align: 'left', locked: true },
  { id: 'status', label: 'Status', minWidth: '115px', align: 'center' },
  { id: 'segregation', label: 'Segregation', minWidth: '135px', align: 'center' },
  { id: 'priority', label: 'Priority', minWidth: '115px', align: 'center' },
  { id: 'probability', label: 'Probability', minWidth: '125px', align: 'center' },
  { id: 'typology', label: 'Typology', minWidth: '135px', align: 'center' },
  { id: 'ticket_size', label: 'Value (₹)', minWidth: '130px', align: 'right' },
  { id: 'referred_by', label: 'Referred by', minWidth: '145px', align: 'left' },
  { id: 'project_owner', label: 'Project Owner', minWidth: '125px', align: 'center' },
  { id: 'next_action', label: 'Next action + due', minWidth: '190px', align: 'left' },
  { id: 'team_value', label: 'Team', minWidth: '140px', align: 'left' },
  { id: 'last_activity', label: 'Last activity', minWidth: '115px', align: 'right' },
  { id: 'sr_no', label: 'Sr. No.', minWidth: '90px', align: 'center' },
  { id: 'created_at', label: 'Date Added', minWidth: '120px', align: 'center' },
];

const INITIAL_VISIBLE_COLUMNS = [
  'project_name',
  'company_name',
  'status',
  'segregation',
  'priority',
  'probability',
  'typology',
  'ticket_size',
  'referred_by',
  'project_owner',
  'next_action',
  'team_value',
  'last_activity',
];

function ProjectUrlQuerySync({
  onQueryProjectId,
}: {
  onQueryProjectId: (projectId: string | null) => void;
}) {
  const searchParams = useSearchParams();
  const projectParam = searchParams.get('project');
  useEffect(() => {
    onQueryProjectId(projectParam);
  }, [projectParam, onQueryProjectId]);
  return null;
}

export default function CEODashboardMaster() {
  const router = useRouter();
  const { user, loading: authLoading, signOut } = useAuth();
  const supabase = createClient();

  const [pipelineData, setPipelineData] = useState<PipelineProject[]>([]);
  const [loading, setLoading] = useState(true);

  // ClickUp-style Workspace States
  const [viewMode, setViewMode] = useState<WorkspaceViewMode>('table');
  const [groupBy, setGroupBy] = useState<GroupByOption>('status');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [projectExtrasMap, setProjectExtrasMap] = useState<Record<string, ProjectExtraMeta>>({});
  const [detailProjectId, setDetailProjectId] = useState<string | null>(null);
  const [isFilterMenuOpen, setIsFilterMenuOpen] = useState(false);
  const [isGroupMenuOpen, setIsGroupMenuOpen] = useState(false);
  const [isSortMenuOpen, setIsSortMenuOpen] = useState(false);
  const [showInlineFilterRow, setShowInlineFilterRow] = useState(true);

  // Dynamic Left-side Archemist Studio OS Menu
  const [isStudioMenuOpen, setIsStudioMenuOpen] = useState(false);
  const studioMenuRef = useRef<HTMLDivElement | null>(null);

  // Column Reordering & Visibility State
  const [columns, setColumns] = useState<ColumnDef[]>(DEFAULT_COLUMNS);
  const [visibleColumnIds, setVisibleColumnIds] = useState<string[]>(INITIAL_VISIBLE_COLUMNS);
  const [isProjectLocked, setIsProjectLocked] = useState(true);
  const [isColumnFilterOpen, setIsColumnFilterOpen] = useState(false);
  const [columnSearchTerm, setColumnSearchTerm] = useState('');
  const columnMenuRef = useRef<HTMLDivElement | null>(null);

  // Dynamic Custom Columns State & Storage
  const [customFieldValues, setCustomFieldValues] = useState<{ [key: string]: string }>({});
  const [isAddColumnModalOpen, setIsAddColumnModalOpen] = useState(false);
  const [newColumnName, setNewColumnName] = useState('');
  const [newColumnType, setNewColumnType] = useState<'text' | 'number' | 'date'>('text');
  const [isEditColumnModalOpen, setIsEditColumnModalOpen] = useState(false);
  const [editingColumn, setEditingColumn] = useState<{
    id: string;
    label: string;
    type: 'text' | 'number' | 'date';
    align: 'left' | 'center' | 'right';
    isCustom: boolean;
  } | null>(null);

  const [draggedColIndex, setDraggedColIndex] = useState<number | null>(null);
  const [dragOverColIndex, setDragOverColIndex] = useState<number | null>(null);

  // Financial Privacy Controls
  const [isTicketSizeHidden, setIsTicketSizeHidden] = useState(false);
  const [isCashflowUnlocked, setIsCashflowUnlocked] = useState(false);
  const [showPinModal, setShowPinModal] = useState(false);
  const [enteredPin, setEnteredPin] = useState('');
  const [pinError, setPinError] = useState(false);

  // Multi-Level Sorting State (Excel-style Multi-Sort Sequence)
  const [sortRules, setSortRules] = useState<SortRule[]>(DEFAULT_SORT_RULES);
  const sortColumn = getRuleColumnId(sortRules[0]) || 'company_name';
  const sortDirection = sortRules[0]?.direction || 'asc';

  // Excel-Style Header Filter States
  const [activeHeaderMenu, setActiveHeaderMenu] = useState<string | null>(null);
  const [headerSearchTerm, setHeaderSearchTerm] = useState('');
  const [columnActiveFilters, setColumnActiveFilters] = useState<{ [key: string]: string[] }>({});
  const headerMenuRef = useRef<HTMLDivElement | null>(null);

  // Project Row Pastel Highlight Themes & Color Filter
  const [projectHighlights, setProjectHighlights] = useState<ProjectHighlightMap>({});
  const [colorFilter, setColorFilter] = useState<'ALL' | 'HIGHLIGHTED' | ProjectHighlightThemeId>('ALL');
  const [draggedBoardCardId, setDraggedBoardCardId] = useState<string | null>(null);
  const [boardDropTargetStatus, setBoardDropTargetStatus] = useState<string | null>(null);
  const [pendingFocusRowId, setPendingFocusRowId] = useState<string | null>(null);
  const [activeDraftRowId, setActiveDraftRowId] = useState<string | null>(null);

  const hasRowMinIdentity = (row: Pick<PipelineProject, 'company_name' | 'project_name'>) =>
    Boolean((row.company_name || '').trim() && (row.project_name || '').trim());

  useEffect(() => {
    const syncHighlights = () => setProjectHighlights(getProjectHighlights());
    syncHighlights();
    window.addEventListener(PROJECT_HIGHLIGHTS_EVENT, syncHighlights);
    return () => window.removeEventListener(PROJECT_HIGHLIGHTS_EVENT, syncHighlights);
  }, []);

  // Deduplicated company name predictions from existing matrix commissions
  const existingCompanySuggestions = useMemo<CompanySuggestionOption[]>(() => {
    const counts = new Map<string, { name: string; count: number }>();
    for (const row of pipelineData) {
      const raw = (row.company_name || '').trim();
      if (!raw) continue;
      const key = raw.toLowerCase();
      const existing = counts.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(key, { name: raw, count: 1 });
      }
    }
    return Array.from(counts.values()).sort(
      (a, b) => b.count - a.count || a.name.localeCompare(b.name)
    );
  }, [pipelineData]);

  // Dynamic Studio Employee Staff Directory Roster
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [activeTeamPopoverRowId, setActiveTeamPopoverRowId] = useState<string | null>(null);
  const [teamPopoverAnchorRect, setTeamPopoverAnchorRect] = useState<{
    top: number;
    bottom: number;
    left: number;
    width: number;
  } | null>(null);
  const [teamSearchTerm, setTeamSearchTerm] = useState('');
  const [customTeamMemberDraft, setCustomTeamMemberDraft] = useState('');
  const teamPopoverRef = useRef<HTMLDivElement | null>(null);

  const parseTeamMembers = (teamStr?: string): string[] => {
    if (!teamStr) return [];
    return teamStr
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  };

  // Scroll-to-top Arrow
  const [showScrollTop, setShowScrollTop] = useState(false);

  // Saved Matrix Views State (CEO Custom Views)
  const [savedViews, setSavedViews] = useState<SavedMatrixView[]>([]);
  const [activeViewId, setActiveViewId] = useState<string | null>(null);
  const [isSaveViewModalOpen, setIsSaveViewModalOpen] = useState(false);
  const [isSavedViewsDropdownOpen, setIsSavedViewsDropdownOpen] = useState(false);
  const savedViewsDropdownRef = useRef<HTMLDivElement | null>(null);

  // Active saved view computed
  const activeView = useMemo(() => {
    return savedViews.find((v) => v.id === activeViewId) || null;
  }, [savedViews, activeViewId]);

  // CSV Ingestion Modal
  const [isCsvModalOpen, setIsCsvModalOpen] = useState(false);

  // Segregation Category Presets & Inline Custom Tag Editor
  const [customSegregationOptions, setCustomSegregationOptions] = useState<string[]>([]);
  const [editingSegregationRowId, setEditingSegregationRowId] = useState<string | null>(null);
  const [customSegregationDraft, setCustomSegregationDraft] = useState<string>('');
  const [isAddModalSegregationCustom, setIsAddModalSegregationCustom] = useState<boolean>(false);

  // Add Commission Modal
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isDailyTasksOpen, setIsDailyTasksOpen] = useState(false);
  const [isDashboardChatOpen, setIsDashboardChatOpen] = useState(false);
  const [dashboardChatProjectId, setDashboardChatProjectId] = useState<string>('');
  const [addingProject, setAddingProject] = useState(false);
  const [newProjectForm, setNewProjectForm] = useState({
    company_name: '',
    project_name: '',
    referred_by: '',
    probability: '' as any,
    priority: '' as any,
    status: '' as any,
    segregation: '' as any,
    typology: '' as any,
    ticket_size: '' as any,
    project_owner: '',
    team: '',
    team_value: '' as any,
    sr_no: '',
  });

  // Project Details & Company Portfolio Pop-up Modals State
  const [activeProjectForModal, setActiveProjectForModal] = useState<PipelineProject | null>(null);
  const [isProjectDetailsOpen, setIsProjectDetailsOpen] = useState(false);
  const [activeCompanyForModal, setActiveCompanyForModal] = useState<string | null>(null);
  const [isCompanyModalOpen, setIsCompanyModalOpen] = useState(false);

  // Executive Notifications & Staff Leave Approvals (Exclusively CEO)
  const [pendingLeaves, setPendingLeaves] = useState<LeaveRequestRecord[]>([]);
  const [financeAlerts, setFinanceAlerts] = useState<CeoFinanceNotificationItem[]>([]);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [selectedLeaveForModal, setSelectedLeaveForModal] = useState<LeaveRequestRecord | null>(null);
  const [isLeaveDetailsModalOpen, setIsLeaveDetailsModalOpen] = useState(false);
  const [isCompOffModalOpen, setIsCompOffModalOpen] = useState(false);

  // Role Permissions: CEO / Executive Leadership (incl. Rohit, Anagh, Jayesh, Super Admin) & HR have full CRUD editing permissions; assigned users can view & browse
  const userDept = (user?.department || '').toLowerCase().trim();
  const isCEO = isExecutiveRole(user?.department, user?.role_title, user?.designation, user?.email, user?.full_name);
  const isHR = userDept === 'hr';
  const canManageCRUD = isCEO || isHR;

  // Single-Click Project Dossier Drawer State (Matches User Screenshot)
  const [drawerProject, setDrawerProject] = useState<ProjectDossierData | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  const handleSingleClickProject = (row: PipelineProject) => {
    if (!hasRowMinIdentity(row)) return;
    setDrawerProject({
      id: row.id,
      project_code: row.sr_no || 'PRJ',
      project_name: row.project_name,
      company_name: row.company_name,
      client_name: row.referred_by || row.company_name,
      ticket_size: Number(row.ticket_size || 0),
      current_stage: row.status === 'WIP' ? 'STAGE_01_CLIENT_BRIEF' : (row.status || 'Feasibility'),
      status: row.status || 'WIP',
      project_owner: row.project_owner || 'Sarang',
      team: row.team || 'Architecture Studio',
      location: 'Mumbai, MH',
      priority: row.priority || 'Critical',
    });
    setIsDrawerOpen(true);
  };

  const handleOpenProjectDetails = (row: PipelineProject) => {
    if (!hasRowMinIdentity(row)) return;
    if (!FEATURE_FLAGS.ENABLE_SCRUM_MASTER_VIEW) {
      handleSingleClickProject(row);
      return;
    }
    router.push(`/projects/${row.id}`);
  };

  const handleOpenCompanyProjects = (companyName: string) => {
    const trimmed = (companyName || '').trim();
    if (!trimmed) {
      studioToast.info('Unassigned Company', 'Please assign a company name to this project commission first.');
      return;
    }
    setActiveCompanyForModal(trimmed);
    setIsCompanyModalOpen(true);
  };

  const handleProjectUpdatedFromModal = (updated: PipelineProjectData) => {
    setPipelineData((prev) =>
      prev.map((p) => (p.id === updated.id ? { ...p, ...updated } : p))
    );
    setActiveProjectForModal((prev) => (prev && prev.id === updated.id ? { ...prev, ...updated } : prev));
  };

  const handleProjectDeletedFromModal = (deletedId: string) => {
    setPipelineData((prev) => prev.filter((p) => p.id !== deletedId));
    setIsProjectDetailsOpen(false);
    setActiveProjectForModal(null);
  };

  // Strict Executive Route Guard: CEO Dashboard is restricted exclusively to executive leadership
  useEffect(() => {
    if (!authLoading) {
      if (!user) {
        window.location.href = '/login';
        return;
      }
      const dept = (user.department || '').toLowerCase().trim();
      const canEnterExecutiveMatrix = isExecutiveRole(
        user.department,
        user.role_title,
        user.designation,
        user.email,
        user.full_name
      );
      if (!canEnterExecutiveMatrix) {
        studioToast.error('Access Restricted', 'CEO Executive Cockpit is restricted exclusively to executive leadership.');
        router.replace(getDepartmentHome(dept));
        return;
      }
      fetchPipeline();
      fetchPendingLeaves();
      fetchFinanceAlerts();
      fetchEmployees();
      loadSavedViews();

      const onLocalFinanceNotify = () => fetchFinanceAlerts();
      window.addEventListener('archemist_ceo_notification_added', onLocalFinanceNotify);

      // Single consolidated Realtime channel for CEO Dashboard live updates
      const dashboardChannel = supabase
        .channel('ceo-dashboard-realtime-sync')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'leave_requests' }, () => {
          fetchPendingLeaves();
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'ceo_notifications' }, () => {
          fetchFinanceAlerts();
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'user_profiles' }, () => {
          fetchEmployees();
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'ceo_pipeline_projects' }, () => {
          fetchPipeline();
        })
        .subscribe();

      return () => {
        supabase.removeChannel(dashboardChannel);
        window.removeEventListener('archemist_ceo_notification_added', onLocalFinanceNotify);
      };
    }
  }, [user, authLoading, router]);

  // Escape key listener for Modals and Popovers
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isAddModalOpen) setIsAddModalOpen(false);
        if (isColumnFilterOpen) setIsColumnFilterOpen(false);
        if (isAddColumnModalOpen) setIsAddColumnModalOpen(false);
        if (isEditColumnModalOpen) {
          setIsEditColumnModalOpen(false);
          setEditingColumn(null);
        }
        if (activeTeamPopoverRowId) setActiveTeamPopoverRowId(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isAddModalOpen, isColumnFilterOpen, isAddColumnModalOpen, activeTeamPopoverRowId]);

  // Hydrate local preferences for columns & custom fields on mount
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        const savedDeletedRaw = localStorage.getItem('ceo_matrix_deleted_columns');
        const deletedSet = new Set<string>(
          savedDeletedRaw ? (JSON.parse(savedDeletedRaw) as string[]) : []
        );

        const savedOverridesRaw = localStorage.getItem('ceo_matrix_column_overrides');
        const overrides: Record<
          string,
          { label?: string; type?: 'text' | 'number' | 'date'; align?: 'left' | 'center' | 'right' }
        > = savedOverridesRaw ? JSON.parse(savedOverridesRaw) : {};

        const savedCols = localStorage.getItem('ceo_matrix_custom_columns');
        const customCols: ColumnDef[] = savedCols ? JSON.parse(savedCols) : [];

        setColumns((prev) => {
          const baseWithoutDeleted = prev.filter((c) => !deletedSet.has(c.id));
          const existingIds = new Set(baseWithoutDeleted.map((c) => c.id));
          const toAdd = Array.isArray(customCols)
            ? customCols.filter((c: ColumnDef) => !existingIds.has(c.id) && !deletedSet.has(c.id))
            : [];
          return [...baseWithoutDeleted, ...toAdd].map((col) => {
            const ov = overrides[col.id];
            return ov ? { ...col, ...ov } : col;
          });
        });

        const savedVals = localStorage.getItem('ceo_matrix_custom_field_values');
        if (savedVals) {
          setCustomFieldValues(JSON.parse(savedVals));
        }

        const savedLocked = localStorage.getItem('ceo_matrix_project_locked');
        if (savedLocked !== null) {
          setIsProjectLocked(savedLocked === 'true');
        }

        const savedCustomSeg = localStorage.getItem('ceo_matrix_custom_segregations');
        if (savedCustomSeg) {
          const parsedSeg = JSON.parse(savedCustomSeg);
          if (Array.isArray(parsedSeg)) {
            setCustomSegregationOptions(parsedSeg.map((s: any) => String(s).trim()).filter(Boolean));
          }
        }

        const savedVisible = localStorage.getItem('ceo_matrix_visible_columns');
        if (savedVisible) {
          const parsed = JSON.parse(savedVisible);
          if (Array.isArray(parsed) && parsed.length > 0) {
            const filtered = parsed.filter((id: string) => !deletedSet.has(id));
            const segSeeded = localStorage.getItem('ceo_matrix_segregation_seeded_v1');
            if (!segSeeded && !deletedSet.has('segregation') && !filtered.includes('segregation')) {
              const stIdx = filtered.indexOf('status');
              if (stIdx !== -1) filtered.splice(stIdx + 1, 0, 'segregation');
              else filtered.push('segregation');
              localStorage.setItem('ceo_matrix_segregation_seeded_v1', '1');
              localStorage.setItem('ceo_matrix_visible_columns', JSON.stringify(filtered));
            }
            const cuSeeded = localStorage.getItem('ceo_matrix_clickup_cols_seeded_v1');
            if (!cuSeeded) {
              if (!deletedSet.has('next_action') && !filtered.includes('next_action')) {
                filtered.push('next_action');
              }
              if (!deletedSet.has('last_activity') && !filtered.includes('last_activity')) {
                filtered.push('last_activity');
              }
              localStorage.setItem('ceo_matrix_clickup_cols_seeded_v1', '1');
              localStorage.setItem('ceo_matrix_visible_columns', JSON.stringify(filtered));
            }
            setVisibleColumnIds(filtered);
            return;
          }
        }

        if (Array.isArray(customCols) && customCols.length > 0) {
          setVisibleColumnIds((prev) =>
            Array.from(
              new Set([
                ...prev.filter((id) => !deletedSet.has(id)),
                ...customCols.map((c: ColumnDef) => c.id).filter((id) => !deletedSet.has(id)),
              ])
            )
          );
        } else if (deletedSet.size > 0) {
          setVisibleColumnIds((prev) => prev.filter((id) => !deletedSet.has(id)));
        }
      } catch (e) {
        console.warn('Failed to hydrate local column preferences', e);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Outside click listener for Brand Menu, Filter Popovers, and Column Menu
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (studioMenuRef.current && !studioMenuRef.current.contains(event.target as Node)) {
        setIsStudioMenuOpen(false);
      }
      if (headerMenuRef.current && !headerMenuRef.current.contains(event.target as Node)) {
        setActiveHeaderMenu(null);
        setHeaderSearchTerm('');
      }
      if (columnMenuRef.current && !columnMenuRef.current.contains(event.target as Node)) {
        setIsColumnFilterOpen(false);
      }
      const targetEl = event.target as HTMLElement | null;
      if (
        teamPopoverRef.current &&
        !teamPopoverRef.current.contains(event.target as Node) &&
        !targetEl?.closest?.('[data-team-popover-trigger="true"]')
      ) {
        setActiveTeamPopoverRowId(null);
        setTeamPopoverAnchorRect(null);
        setTeamSearchTerm('');
        setCustomTeamMemberDraft('');
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Scroll listener for subtle scroll-to-top arrow
  useEffect(() => {
    const handleScroll = () => {
      const scrollPosition = window.scrollY;
      const windowHeight = window.innerHeight;
      const docHeight = document.documentElement.scrollHeight;

      if (scrollPosition > 200 || scrollPosition + windowHeight >= docHeight - 50) {
        setShowScrollTop(true);
      } else {
        setShowScrollTop(false);
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  async function fetchPipeline() {
    setLoading(true);
    const [{ data, error }, detailsRes] = await Promise.all([
      supabase
        .from('ceo_pipeline_projects')
        .select(
          'id, sr_no, project_name, company_name, referred_by, probability, priority, status, typology, ticket_size, project_owner, team, team_value, created_at, updated_at'
        )
        .order('created_at', { ascending: true }),
      fetch('/api/project-details', { cache: 'no-store' }).catch(() => null),
    ]);

    let rowsData = data;
    if (error && !rowsData) {
      console.warn('[Dashboard] Primary pipeline query fallback:', error.message);
      const fallbackRes = await supabase
        .from('ceo_pipeline_projects')
        .select('id, project_name, company_name, referred_by, probability, priority, status, typology, ticket_size, project_owner, team, created_at')
        .order('created_at', { ascending: true });
      rowsData = fallbackRes.data as typeof data;
    }

    let allDetails: Record<string, Record<string, unknown>> = {};
    if (detailsRes && detailsRes.ok) {
      const dJson = await detailsRes.json().catch(() => null);
      if (dJson?.success && dJson.allDetails) {
        allDetails = dJson.allDetails as Record<string, Record<string, unknown>>;
      }
    }

    const extras: Record<string, ProjectExtraMeta> = {};
    for (const [pid, meta] of Object.entries(allDetails)) {
      if (meta && typeof meta === 'object') {
        extras[pid] = {
          next_action: typeof meta.next_action === 'string' ? meta.next_action : undefined,
          next_action_due: typeof meta.next_action_due === 'string' ? meta.next_action_due : undefined,
          next_milestone: typeof meta.next_milestone === 'string' ? meta.next_milestone : undefined,
          due_date: typeof meta.due_date === 'string' ? meta.due_date : undefined,
        };
      }
    }
    setProjectExtrasMap(extras);
    setProjectHighlights(
      mergeServerProjectHighlights(allDetails as Record<string, { highlight_theme?: string | null }>)
    );

    if (rowsData) {
      const enriched = rowsData.map((d: any) => ({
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
      setPipelineData(enriched as PipelineProject[]);
    }
    setLoading(false);
  }

  async function fetchFinanceAlerts() {
    try {
      const res = await fetch('/api/ceo-notifications?sourceModule=FINANCE&unreadOnly=true&limit=15', {
        cache: 'no-store',
      });
      const json = await res.json();
      if (res.ok && json?.success && Array.isArray(json.notifications)) {
        setFinanceAlerts(json.notifications as CeoFinanceNotificationItem[]);
        return;
      }
    } catch {
      // fallback to supabase client or localStorage stream
    }

    try {
      const { data, error } = await supabase
        .from('ceo_notifications')
        .select('*')
        .eq('source_module', 'FINANCE')
        .eq('is_read', false)
        .order('created_at', { ascending: false })
        .limit(15);

      if (!error && Array.isArray(data)) {
        setFinanceAlerts(data as CeoFinanceNotificationItem[]);
        return;
      }
    } catch {
      // fallback to localStorage stream
    }

    try {
      const localRaw = localStorage.getItem('archemist_ceo_finance_notifications_v1');
      if (localRaw) {
        const parsed = JSON.parse(localRaw);
        if (Array.isArray(parsed)) {
          setFinanceAlerts(parsed.filter((item) => !item.is_read).slice(0, 15));
        }
      }
    } catch {
      // ignore
    }
  }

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
      // fallback to browser client if API route unavailable
      try {
        await supabase.from('ceo_notifications').update({ is_read: true }).eq('id', alertId);
      } catch {
        // ignore
      }
    }
    try {
      const localRaw = localStorage.getItem('archemist_ceo_finance_notifications_v1');
      if (localRaw) {
        const parsed = JSON.parse(localRaw);
        if (Array.isArray(parsed)) {
          localStorage.setItem(
            'archemist_ceo_finance_notifications_v1',
            JSON.stringify(parsed.map((item) => (item.id === alertId ? { ...item, is_read: true } : item)))
          );
        }
      }
    } catch {
      // ignore
    }
  };

  async function fetchPendingLeaves() {
    try {
      const { data, error } = await supabase
        .from('leave_requests')
        .select(`
          id, user_id, leave_type, start_date, end_date, days_count, reason, status, created_at, reviewed_by,
          user:user_profiles!leave_requests_user_id_fkey(*)
        `)
        .in('status', ['pending', 'PENDING_DESIGNATED', 'hr_verified'])
        .order('created_at', { ascending: false });

      if (error) {
        console.error('Error fetching pending leaves:', error);
      } else if (data) {
        setPendingLeaves(data as unknown as LeaveRequestRecord[]);
      }
    } catch (err) {
      console.error('fetchPendingLeaves exception:', err);
    }
  }

  const handleLeaveDecision = async (
    leaveId: string,
    decision: 'approved' | 'rejected',
    daysCount: number,
    userId: string
  ) => {
    try {
      const targetLeave = pendingLeaves.find((l) => l.id === leaveId);
      const targetLeaveType = targetLeave?.leave_type || '';
      let apiHandled = false;
      try {
        const res = await fetch('/api/hr/leave', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            leaveId,
            action: decision === 'approved' ? 'ceo_approve' : 'reject',
            actorId: user?.id,
          }),
        });
        const apiJson = await res.json();
        if (res.ok && apiJson?.success) {
          apiHandled = true;
        }
      } catch {
        // Fallback to direct client update
      }

      if (!apiHandled) {
        const { error: reqError } = await supabase
          .from('leave_requests')
          .update({
            status: decision,
            reviewed_by: user?.id || null,
          })
          .eq('id', leaveId);

        if (reqError) throw reqError;

        if (
          decision === 'approved' &&
          userId &&
          !isCompOffLeaveType(targetLeaveType) &&
          !isUnpaidLeaveType(targetLeaveType)
        ) {
          const { data: userProf } = await supabase
            .from('user_profiles')
            .select('leaves_taken, full_name')
            .eq('id', userId)
            .maybeSingle();

          const currentTaken = userProf?.leaves_taken || 0;
          const newTaken = currentTaken + Number(daysCount);

          let { error: profError } = await supabase
            .from('user_profiles')
            .update({ leaves_taken: newTaken })
            .eq('id', userId);

          if (profError && (profError as { code?: string }).code === '22P02') {
            const roundedTaken = Math.ceil(newTaken);
            const fallbackRes = await supabase
              .from('user_profiles')
              .update({ leaves_taken: roundedTaken })
              .eq('id', userId);
            profError = fallbackRes.error;
          }

          if (profError) throw profError;
        }
      }

      if (decision === 'approved') {
        studioToast.success(
          'Leave Approved & Quota Updated',
          isCompOffLeaveType(targetLeaveType)
            ? `Approved ${daysCount}d Comp-Off (Earned Leave).`
            : isUnpaidLeaveType(targetLeaveType)
              ? `Approved ${daysCount}d Unpaid Leave.`
              : `Approved ${Number(daysCount) === 0.5 ? '0.5 day (Half Day)' : `${daysCount} ${daysCount === 1 ? 'day' : 'days'}`}. Quota recorded.`
        );
      } else {
        studioToast.info('Leave Application Denied', 'The leave request was denied. No quota deducted.');
      }

      setPendingLeaves((prev) => prev.filter((l) => l.id !== leaveId));
    } catch (err: unknown) {
      studioToast.error('Decision Failed', err instanceof Error ? err.message : 'Database error');
    }
  };

  // Fetch dynamic active studio employees roster from HR module / user_profiles
  async function fetchEmployees() {
    try {
      const res = await fetch('/api/hr/employees');
      const json = await res.json();
      if (json.success && Array.isArray(json.employees)) {
        const activeEmps: EmployeeOption[] = json.employees
          .filter((e: any) => e.is_active !== false && (e.full_name || '').trim())
          .map((e: any) => ({
            id: e.id,
            full_name: (e.full_name || '').trim(),
            department: e.department || 'architecture',
            designation: e.designation || e.role_title || '',
          }));
        setEmployees(activeEmps);
        return;
      }
    } catch (err) {
      console.warn('Failed to fetch from /api/hr/employees, falling back to direct Supabase user_profiles:', err);
    }

    try {
      const { data, error } = await supabase
        .from('user_profiles')
        .select('id, full_name, department, designation, is_active')
        .order('full_name', { ascending: true });

      if (!error && data) {
        const activeEmps: EmployeeOption[] = data
          .filter((e: any) => e.is_active !== false && (e.full_name || '').trim())
          .map((e: any) => ({
            id: e.id,
            full_name: (e.full_name || '').trim(),
            department: e.department || 'architecture',
            designation: e.designation || '',
          }));
        setEmployees(activeEmps);
      }
    } catch (err) {
      console.error('Failed to load user_profiles for team roster:', err);
    }
  }

  // Compute strictly visible columns in active display order
  const visibleColumns = useMemo(() => {
    return columns.filter((col) => visibleColumnIds.includes(col.id));
  }, [columns, visibleColumnIds]);

  // Dynamic Dependent / Cascading Candidate Row Extraction (Excel Standard)
  // Evaluates candidate rows against all active filters EXCEPT the specified column
  const getCandidateRowsForColumn = (excludeColId: string): PipelineProject[] => {
    return pipelineData.filter((item) => {
      for (const [colKey, selectedValues] of Object.entries(columnActiveFilters)) {
        if (colKey === excludeColId) continue;
        if (!selectedValues || selectedValues.length === 0) continue;
        if (selectedValues.includes('__NONE__') && selectedValues.length === 1) return false;

        const validValues = selectedValues.filter((v) => v !== '__NONE__' && v !== '__ALL__');
        if (validValues.length === 0) continue;

        const rawVal = (item as any)[colKey] ?? customFieldValues[`${item.id}_${colKey}`];
        const itemVal = String(rawVal ?? '').trim();
        const isBlank = itemVal === '';

        if (validValues.includes('(Blanks)')) {
          if (isBlank) continue;
        } else if (isBlank) {
          return false;
        }

        if (colKey === 'team_value') {
          const rowMembers = parseTeamMembers(item.team);
          const isBlank = rowMembers.length === 0;

          if (validValues.includes('(Blanks)')) {
            if (isBlank) continue;
          } else if (isBlank) {
            return false;
          }

          const match = validValues.some(
            (term) =>
              term !== '(Blanks)' &&
              rowMembers.some(
                (mem) => mem.toLowerCase().trim() === term.toLowerCase().trim()
              )
          );
          if (!match) return false;
        } else if (colKey === 'company_name' || colKey === 'project_name' || colKey === 'referred_by') {
          const match = validValues.some(
            (term) => term !== '(Blanks)' && itemVal.toLowerCase().includes(term.toLowerCase().trim())
          );
          if (!match) return false;
        } else {
          const match = validValues.some(
            (v) => v !== '(Blanks)' && v.toLowerCase().trim() === itemVal.toLowerCase().trim()
          );
          if (!match) return false;
        }
      }
      return true;
    });
  };

  // Dynamic unique values with item counts and explicit (Blanks)
  const getUniqueValuesForColumn = (field: string): { values: string[]; counts: Record<string, number> } => {
    const candidateRows = getCandidateRowsForColumn(field);
    const counts: Record<string, number> = {};
    let blankCount = 0;

    if (field === 'team_value') {
      // Seed all active employees from live HR roster so every studio staff is filterable
      employees.forEach((emp) => {
        if (emp.full_name) {
          counts[emp.full_name] = 0;
        }
      });

      // Count candidate projects having each employee assigned
      candidateRows.forEach((item) => {
        const members = parseTeamMembers(item.team);
        if (members.length === 0) {
          blankCount++;
        } else {
          members.forEach((m) => {
            counts[m] = (counts[m] || 0) + 1;
          });
        }
      });

      const values = Object.keys(counts).sort((a, b) => a.localeCompare(b));
      if (blankCount > 0) {
        values.push('(Blanks)');
        counts['(Blanks)'] = blankCount;
      }

      return { values, counts };
    }

    candidateRows.forEach((item) => {
      const raw = (item as any)[field] ?? customFieldValues[`${item.id}_${field}`];
      const val = String(raw ?? '').trim();
      if (!val) {
        blankCount++;
      } else {
        counts[val] = (counts[val] || 0) + 1;
      }
    });

    const values = Object.keys(counts);
    if (blankCount > 0) {
      values.push('(Blanks)');
      counts['(Blanks)'] = blankCount;
    }

    return { values, counts };
  };

  const getUniqueValues = (field: string): string[] => getUniqueValuesForColumn(field).values;

  // Dynamic Filtering across all active columns (Combined AND condition with (Blanks) support)
  const filteredPipeline = useMemo(() => {
    return pipelineData.filter((item) => {
      if (activeDraftRowId && item.id === activeDraftRowId) {
        return true;
      }
      for (const [colKey, selectedValues] of Object.entries(columnActiveFilters)) {
        if (!selectedValues || selectedValues.length === 0) continue;

        // If explicitly set to empty marker
        if (selectedValues.includes('__NONE__') && selectedValues.length === 1) {
          return false;
        }

        const validValues = selectedValues.filter((v) => v !== '__NONE__' && v !== '__ALL__');
        if (validValues.length === 0) continue;

        const rawVal = (item as any)[colKey] ?? customFieldValues[`${item.id}_${colKey}`];
        const itemVal = String(rawVal ?? '').trim();
        const isBlank = itemVal === '';

        if (validValues.includes('(Blanks)')) {
          if (isBlank) continue;
        } else if (isBlank) {
          return false;
        }

        if (colKey === 'team_value') {
          const rowMembers = parseTeamMembers(item.team);
          const isBlankMembers = rowMembers.length === 0;

          if (validValues.includes('(Blanks)')) {
            if (isBlankMembers) continue;
          } else if (isBlankMembers) {
            return false;
          }

          const match = validValues.some(
            (term) =>
              term !== '(Blanks)' &&
              rowMembers.some(
                (mem) => mem.toLowerCase().trim() === term.toLowerCase().trim()
              )
          );
          if (!match) return false;
        } else if (colKey === 'company_name' || colKey === 'project_name' || colKey === 'referred_by') {
          const match = validValues.some(
            (term) => term !== '(Blanks)' && itemVal.toLowerCase().includes(term.toLowerCase().trim())
          );
          if (!match) return false;
        } else {
          // Exact match for categorical fields
          const match = validValues.some(
            (v) => v !== '(Blanks)' && v.toLowerCase().trim() === itemVal.toLowerCase().trim()
          );
          if (!match) return false;
        }
      }
      return true;
    });
  }, [pipelineData, columnActiveFilters, customFieldValues, employees, activeDraftRowId]);

  // Ordinal Weight and Value Extractor for Hierarchical Sorting
  const getSortWeightOrValue = (columnId: string, val: any): number | string => {
    if (val === undefined || val === null) return '';
    const str = String(val).trim();
    if (!str) return '';

    const lower = str.toLowerCase();

    if (columnId === 'priority') {
      return PRIORITY_WEIGHTS[lower] ?? 1;
    }
    if (columnId === 'probability') {
      return PROBABILITY_WEIGHTS[lower] ?? 1;
    }
    if (columnId === 'status') {
      return STATUS_WEIGHTS[lower] ?? 1;
    }
    if (columnId === 'segregation') {
      return SEGREGATION_WEIGHTS[lower] ?? 1;
    }
    if (columnId === 'typology') {
      return TYPOLOGY_WEIGHTS[lower] ?? 1;
    }
    if (columnId === 'ticket_size' || columnId === 'team_value') {
      const num = Number(str.replace(/[^0-9.-]/g, ''));
      return isNaN(num) ? 0 : num;
    }
    return lower;
  };

  const getFieldRank = (field: string, val: any) => getSortWeightOrValue(field, val);

  // Sorting Comparator with Automatic All-Column Tie-Breaking
  const sortedPipeline = useMemo(() => {
    // Active explicit sorts come first, followed by all remaining columns as universal tie-breakers
    const effectiveSortRules: SortRule[] = [
      ...sortRules,
      ...ALL_TIE_BREAKER_COLUMNS.filter(
        (tb) => !sortRules.some((sr) => getRuleColumnId(sr) === tb.columnId)
      ),
    ];

    return [...filteredPipeline].sort((a, b) => {
      // Keep an active newly-created incomplete row anchored at the bottom while filling Company + Project Name
      if (activeDraftRowId) {
        const aIsDraft = a.id === activeDraftRowId && !hasRowMinIdentity(a);
        const bIsDraft = b.id === activeDraftRowId && !hasRowMinIdentity(b);
        if (aIsDraft && !bIsDraft) return 1;
        if (!aIsDraft && bIsDraft) return -1;
      }

      // When explicitly sorting by Color Code, group colors strictly Red -> Amber -> Green -> Blue first
      if (getRuleColumnId(sortRules[0]) === 'highlight_color') {
        const wA = getHighlightSortWeight(projectHighlights[a.id]);
        const wB = getHighlightSortWeight(projectHighlights[b.id]);
        if (wA !== wB) {
          return sortRules[0]?.direction === 'desc' ? wB - wA : wA - wB;
        }
      }

      const unreadA = Boolean(a.has_unread_ceo_update);
      const unreadB = Boolean(b.has_unread_ceo_update);
      if (unreadA !== unreadB) {
        return unreadA ? -1 : 1;
      }
      if (unreadA && unreadB) {
        const timeA = a.last_updated_at ? new Date(a.last_updated_at).getTime() : 0;
        const timeB = b.last_updated_at ? new Date(b.last_updated_at).getTime() : 0;
        if (timeA !== timeB) {
          return timeB - timeA;
        }
      }

      for (const rule of effectiveSortRules) {
        const colId = getRuleColumnId(rule);
        if (!colId) continue;

        if (colId === 'highlight_color') {
          const wA = getHighlightSortWeight(projectHighlights[a.id]);
          const wB = getHighlightSortWeight(projectHighlights[b.id]);
          if (wA !== wB) {
            return rule.direction === 'desc' ? wB - wA : wA - wB;
          }
          continue;
        }

        const rawA = (a as any)[colId] ?? customFieldValues[`${a.id}_${colId}`];
        const rawB = (b as any)[colId] ?? customFieldValues[`${b.id}_${colId}`];

        // Sinking empty / blank / undefined values to bottom regardless of direction
        const isEmptyA = rawA === undefined || rawA === null || String(rawA).trim() === '';
        const isEmptyB = rawB === undefined || rawB === null || String(rawB).trim() === '';

        if (isEmptyA && !isEmptyB) return 1;
        if (!isEmptyA && isEmptyB) return -1;
        if (isEmptyA && isEmptyB) continue; // Ties on empty, proceed to next column tie-breaker

        const valA = getSortWeightOrValue(colId, rawA);
        const valB = getSortWeightOrValue(colId, rawB);

        if (typeof valA === 'number' && typeof valB === 'number') {
          if (valA !== valB) {
            return rule.direction === 'desc' ? valB - valA : valA - valB;
          }
        } else {
          const strA = String(valA);
          const strB = String(valB);
          const cmp = strA.localeCompare(strB, undefined, { sensitivity: 'base', numeric: true });
          if (cmp !== 0) {
            return rule.direction === 'desc' ? -cmp : cmp;
          }
        }
        // If values tie, proceed to next column as tie-breaker
      }
      return 0;
    });
  }, [filteredPipeline, sortRules, customFieldValues, activeDraftRowId, projectHighlights]);

  // Clear active draft lock once both Company Name and Project Name are provided
  useEffect(() => {
    if (!activeDraftRowId) return;
    const draftRow = pipelineData.find((p) => p.id === activeDraftRowId);
    if (!draftRow || hasRowMinIdentity(draftRow)) {
      queueMicrotask(() => setActiveDraftRowId(null));
    }
  }, [pipelineData, activeDraftRowId]);

  // Auto-scroll and focus the newly appended blank row
  useEffect(() => {
    if (!pendingFocusRowId) return;
    const rowEl = document.getElementById(`matrix-row-${pendingFocusRowId}`);
    if (!rowEl) return;

    rowEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const timer = window.setTimeout(() => {
      const inputEl = document.querySelector<HTMLInputElement>(
        `input[data-company-input="${pendingFocusRowId}"]`
      );
      if (inputEl) {
        inputEl.focus({ preventScroll: true });
      }
      setPendingFocusRowId(null);
    }, 180);

    return () => window.clearTimeout(timer);
  }, [pendingFocusRowId, sortedPipeline]);

  // Live Projects Count
  const liveProjectsCount = useMemo(() => {
    return filteredPipeline.filter((p) => p.status === 'WIP').length;
  }, [filteredPipeline]);



  // Column Reorder (Drag & Drop)
  const handleColumnDrop = (targetColIdx: number) => {
    if (draggedColIndex === null || draggedColIndex === targetColIdx) {
      setDraggedColIndex(null);
      setDragOverColIndex(null);
      return;
    }

    const sourceCol = visibleColumns[draggedColIndex];
    const targetCol = visibleColumns[targetColIdx];
    if (!sourceCol || !targetCol) return;

    const updated = [...columns];
    const sourceGlobalIdx = updated.findIndex((c) => c.id === sourceCol.id);
    const targetGlobalIdx = updated.findIndex((c) => c.id === targetCol.id);

    if (sourceGlobalIdx !== -1 && targetGlobalIdx !== -1) {
      const [moved] = updated.splice(sourceGlobalIdx, 1);
      updated.splice(targetGlobalIdx, 0, moved);

      setColumns(updated);
      studioToast.success('Column Reordered', `Moved "${moved.label}"`);
    }

    setDraggedColIndex(null);
    setDragOverColIndex(null);
  };

  // Sticky Positioning for Frozen Columns (Company Name & Project)
  const getColumnStickyStyle = (colId: string) => {
    if (!isProjectLocked) {
      return { isSticky: false, left: 0, isBorder: false };
    }

    const visibleIndex = visibleColumns.findIndex((c) => c.id === colId);
    if (visibleIndex === -1) {
      return { isSticky: false, left: 0, isBorder: false };
    }

    // A column is sticky if it is locked (company_name or project_name)
    const isLockedCol = colId === 'company_name' || colId === 'project_name';
    if (!isLockedCol) {
      return { isSticky: false, left: 0, isBorder: false };
    }

    // Calculate left offset based on preceding visible sticky columns
    let leftOffset = 48; // row index (#) column is 48px wide
    for (let i = 0; i < visibleIndex; i++) {
      const prevCol = visibleColumns[i];
      if (prevCol.id === 'company_name' || prevCol.id === 'project_name') {
        const prevWidth = prevCol.id === 'company_name' ? 170 : 260;
        leftOffset += prevWidth;
      }
    }

    // Check if this is the last locked column visible
    const nextCol = visibleColumns[visibleIndex + 1];
    const isLastLocked = !nextCol || !(nextCol.id === 'company_name' || nextCol.id === 'project_name');

    return {
      isSticky: true,
      left: leftOffset,
      isBorder: isLastLocked,
    };
  };

  // Column Visibility Handlers
  const toggleColumnVisibility = (colId: string) => {
    setVisibleColumnIds((prev) => {
      const next = prev.includes(colId)
        ? prev.filter((id) => id !== colId)
        : [...prev, colId];
      if (next.length === 0) return prev;
      try {
        localStorage.setItem('ceo_matrix_visible_columns', JSON.stringify(next));
      } catch { }
      return next;
    });
  };

  const handleSelectAllColumns = () => {
    const allIds = columns.map((c) => c.id);
    setVisibleColumnIds(allIds);
    try {
      localStorage.setItem('ceo_matrix_visible_columns', JSON.stringify(allIds));
    } catch { }
  };

  const handleResetDefaultColumns = () => {
    try {
      localStorage.removeItem('ceo_matrix_deleted_columns');
      localStorage.removeItem('ceo_matrix_column_overrides');
      const savedCols = localStorage.getItem('ceo_matrix_custom_columns');
      const customCols: ColumnDef[] = savedCols ? JSON.parse(savedCols) : [];
      const restored = [...DEFAULT_COLUMNS, ...(Array.isArray(customCols) ? customCols : [])];
      setColumns(restored);
      const nextVisible = Array.from(
        new Set([...INITIAL_VISIBLE_COLUMNS, ...(Array.isArray(customCols) ? customCols.map((c) => c.id) : [])])
      );
      setVisibleColumnIds(nextVisible);
      localStorage.setItem('ceo_matrix_visible_columns', JSON.stringify(nextVisible));
      studioToast.info('Columns Restored', 'Default matrix columns & names have been restored.');
    } catch {
      setColumns(DEFAULT_COLUMNS);
      setVisibleColumnIds(INITIAL_VISIBLE_COLUMNS);
    }
  };

  const toggleProjectLock = () => {
    setIsProjectLocked((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('ceo_matrix_project_locked', String(next));
      } catch { }
      studioToast.info(
        next ? 'Project Column Locked' : 'Project Column Unlocked',
        next
          ? 'Company Name & Project remain fixed while scrolling columns horizontally.'
          : 'Columns will scroll freely.'
      );
      return next;
    });
  };

  // Dynamic Custom Columns Handlers
  const handleAddDynamicColumn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newColumnName.trim()) return;

    const colId = `custom_${Date.now()}`;
    const newCol: ColumnDef = {
      id: colId,
      label: newColumnName.trim(),
      minWidth: '160px',
      align: newColumnType === 'number' ? 'right' : 'left',
      isCustom: true,
      type: newColumnType,
    };

    setColumns((prev) => {
      const updated = [...prev, newCol];
      try {
        const customOnly = updated.filter((c) => c.isCustom);
        localStorage.setItem('ceo_matrix_custom_columns', JSON.stringify(customOnly));
      } catch { }
      return updated;
    });

    setVisibleColumnIds((prev) => {
      const updated = [...prev, colId];
      try {
        localStorage.setItem('ceo_matrix_visible_columns', JSON.stringify(updated));
      } catch { }
      return updated;
    });

    setNewColumnName('');
    setIsAddColumnModalOpen(false);
    studioToast.success('Dynamic Column Added', `"${newCol.label}" is now visible in the matrix.`);
  };

  const handleDeleteColumn = (colId: string) => {
    if (columns.length <= 1) {
      studioToast.error('Cannot Remove', 'At least one column must remain in the matrix.');
      return;
    }

    const targetCol = columns.find((c) => c.id === colId);
    setColumns((prev) => {
      const updated = prev.filter((c) => c.id !== colId);
      try {
        const customOnly = updated.filter((c) => c.isCustom);
        localStorage.setItem('ceo_matrix_custom_columns', JSON.stringify(customOnly));
      } catch { }
      return updated;
    });

    setVisibleColumnIds((prev) => {
      const next = prev.filter((id) => id !== colId);
      try {
        localStorage.setItem('ceo_matrix_visible_columns', JSON.stringify(next));
      } catch { }
      return next;
    });

    if (!targetCol?.isCustom) {
      try {
        const raw = localStorage.getItem('ceo_matrix_deleted_columns');
        const deleted: string[] = raw ? JSON.parse(raw) : [];
        if (!deleted.includes(colId)) {
          localStorage.setItem('ceo_matrix_deleted_columns', JSON.stringify([...deleted, colId]));
        }
      } catch { }
    }

    setColumnActiveFilters((prev) => {
      if (!prev[colId]) return prev;
      const next = { ...prev };
      delete next[colId];
      return next;
    });
    setSortRules((prev) => prev.filter((r) => getRuleColumnId(r) !== colId));
    setActiveHeaderMenu(null);
    studioToast.info('Column Removed', `"${targetCol?.label || colId}" was removed from the matrix.`);
  };

  const handleOpenEditColumn = (col: ColumnDef) => {
    setEditingColumn({
      id: col.id,
      label: col.label,
      type: col.type || (['ticket_size', 'team_value', 'sr_no'].includes(col.id) ? 'number' : 'text'),
      align: col.align || 'left',
      isCustom: Boolean(col.isCustom),
    });
    setActiveHeaderMenu(null);
    setIsColumnFilterOpen(false);
    setIsEditColumnModalOpen(true);
  };

  const handleSaveColumnUpdate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingColumn || !editingColumn.label.trim()) return;

    const trimmedLabel = editingColumn.label.trim();
    setColumns((prev) => {
      const updated = prev.map((c) =>
        c.id === editingColumn.id
          ? {
              ...c,
              label: trimmedLabel,
              align: editingColumn.align,
              ...(c.isCustom ? { type: editingColumn.type } : {}),
            }
          : c
      );

      try {
        const customOnly = updated.filter((c) => c.isCustom);
        localStorage.setItem('ceo_matrix_custom_columns', JSON.stringify(customOnly));

        const rawOverrides = localStorage.getItem('ceo_matrix_column_overrides');
        const overrides = rawOverrides ? JSON.parse(rawOverrides) : {};
        overrides[editingColumn.id] = {
          label: trimmedLabel,
          align: editingColumn.align,
          ...(editingColumn.isCustom ? { type: editingColumn.type } : {}),
        };
        localStorage.setItem('ceo_matrix_column_overrides', JSON.stringify(overrides));
      } catch { }

      return updated;
    });

    studioToast.success('Column Updated', `Updated column header to "${trimmedLabel}".`);
    setIsEditColumnModalOpen(false);
    setEditingColumn(null);
  };

  const handleCustomFieldUpdate = (rowId: string, colId: string, val: string) => {
    setCustomFieldValues((prev) => {
      const updated = { ...prev, [`${rowId}_${colId}`]: val };
      try {
        localStorage.setItem('ceo_matrix_custom_field_values', JSON.stringify(updated));
      } catch { }
      return updated;
    });
  };

  // Financial KPIs
  const filteredTotalTicketSize = useMemo(() => {
    return filteredPipeline.reduce((sum, p) => sum + (Number(p.ticket_size) || 0), 0);
  }, [filteredPipeline]);

  const filteredWipRevenue = useMemo(() => {
    return filteredPipeline
      .filter((p) => p.status === 'WIP')
      .reduce((sum, p) => sum + (Number(p.ticket_size) || 0), 0);
  }, [filteredPipeline]);

  const filteredLeadCashflow = useMemo(() => {
    return filteredPipeline
      .filter((p) => p.status === 'Lead')
      .reduce((sum, p) => {
        const factor = p.probability === 'High' ? 0.8 : p.probability === 'Medium' ? 0.4 : 0.1;
        return sum + (Number(p.ticket_size) || 0) * factor;
      }, 0);
  }, [filteredPipeline]);

  const filteredLeadGross = useMemo(() => {
    return filteredPipeline
      .filter((p) => p.status === 'Lead')
      .reduce((sum, p) => sum + (Number(p.ticket_size) || 0), 0);
  }, [filteredPipeline]);

  const hasAnyFilterActive = useMemo(() => {
    if (colorFilter !== 'ALL') return true;
    return Object.values(columnActiveFilters).some(
      (arr) => arr && arr.length > 0 && !(arr.length === 1 && arr[0] === '__ALL__')
    );
  }, [columnActiveFilters, colorFilter]);

  const handleResetAllFilters = () => {
    setColumnActiveFilters({});
    setColorFilter('ALL');
    setActiveHeaderMenu(null);
    setHeaderSearchTerm('');
    studioToast.info('Filters Reset', 'Displaying all studio master commissions.');
  };

  const setColumnSingleFilter = (colKey: string, val: string) => {
    setColumnActiveFilters((prev) => {
      const next = { ...prev };
      if (!val || val === '__ALL__') {
        delete next[colKey];
      } else {
        next[colKey] = [val];
      }
      return next;
    });
  };

  const removeColumnFilter = (colKey: string) => {
    setColumnActiveFilters((prev) => {
      const next = { ...prev };
      delete next[colKey];
      return next;
    });
  };

  const toggleColumnValue = (colKey: string, val: string, allVals: string[]) => {
    setColumnActiveFilters((prev) => {
      const prevVals = prev[colKey] ? prev[colKey].filter((v) => v !== '__NONE__') : [...allVals];
      const exists = prevVals.includes(val);
      let updated: string[];

      if (exists) {
        updated = prevVals.filter((v) => v !== val);
      } else {
        updated = [...prevVals, val];
      }

      const next = { ...prev };
      if (updated.length === 0) {
        next[colKey] = ['__NONE__'];
      } else if (updated.length === allVals.length) {
        delete next[colKey];
      } else {
        next[colKey] = updated;
      }

      return next;
    });
  };

  const handleSelectAllForColumn = (colKey: string) => {
    setColumnActiveFilters((prev) => {
      const next = { ...prev };
      delete next[colKey];
      return next;
    });
  };

  const handleClearAllForColumn = (colKey: string) => {
    setColumnActiveFilters((prev) => ({
      ...prev,
      [colKey]: ['__NONE__'],
    }));
  };

  const handleSelectMatching = (colKey: string, matchingVals: string[], allVals: string[]) => {
    setColumnActiveFilters((prev) => {
      const prevVals = prev[colKey] ? prev[colKey].filter((v) => v !== '__NONE__') : [];
      const merged = Array.from(new Set([...prevVals, ...matchingVals]));
      const next = { ...prev };
      if (merged.length === allVals.length) {
        delete next[colKey];
      } else {
        next[colKey] = merged;
      }
      return next;
    });
  };

  const handleClearMatching = (colKey: string, matchingVals: string[]) => {
    setColumnActiveFilters((prev) => {
      const prevVals = prev[colKey] ? prev[colKey].filter((v) => v !== '__NONE__') : [];
      const updated = prevVals.filter((v) => !matchingVals.includes(v));
      const next = { ...prev };
      if (updated.length === 0) {
        next[colKey] = ['__NONE__'];
      } else {
        next[colKey] = updated;
      }
      return next;
    });
  };

  const handleResetSort = () => {
    setSortRules([...DEFAULT_SORT_RULES]);
    setActiveHeaderMenu(null);
    studioToast.info('Sort Reset', 'Default view restored.');
  };

  const handleSortCommand = (colId: string, dir: 'asc' | 'desc') => {
    setSortRules((prev) => {
      const remaining = prev.filter((r) => getRuleColumnId(r) !== colId);
      return [{ columnId: colId, field: colId, direction: dir }, ...remaining];
    });
    setActiveHeaderMenu(null);
  };

  const handleClearSort = (colId: string) => {
    setSortRules((prev) => prev.filter((r) => getRuleColumnId(r) !== colId));
    setActiveHeaderMenu(null);
  };

  // ---------------------------------------------------------------------------
  // Saved Matrix Views Handlers (CEO Multi-View Engine)
  // ---------------------------------------------------------------------------
  const applySavedViewRules = (view: SavedMatrixView) => {
    if (view.sortRules && Array.isArray(view.sortRules)) {
      setSortRules(view.sortRules);
    }
    if (view.columnActiveFilters) {
      setColumnActiveFilters(view.columnActiveFilters);
    }
    if (view.visibleColumnIds && Array.isArray(view.visibleColumnIds)) {
      setVisibleColumnIds(view.visibleColumnIds);
    }
    if (typeof view.isProjectLocked === 'boolean') {
      setIsProjectLocked(view.isProjectLocked);
    }
    if (typeof view.isTicketSizeHidden === 'boolean') {
      setIsTicketSizeHidden(view.isTicketSizeHidden);
    }
    setActiveViewId(view.id);
    try {
      localStorage.setItem(STORAGE_KEY_ACTIVE_VIEW_ID, view.id);
    } catch { }
  };

  const handleApplySavedView = (view: SavedMatrixView) => {
    applySavedViewRules(view);
    setIsSavedViewsDropdownOpen(false);
    studioToast.success('View Applied', `Matrix configured to "${view.name}".`);
  };

  const handleSaveCurrentView = async (name: string, isDefault: boolean) => {
    const newView: SavedMatrixView = {
      id: crypto.randomUUID(),
      name,
      createdAt: new Date().toISOString(),
      sortRules: [...sortRules],
      columnActiveFilters: { ...columnActiveFilters },
      visibleColumnIds: [...visibleColumnIds],
      isProjectLocked,
      isTicketSizeHidden,
      isDefault,
      createdBy: user?.full_name || 'CEO',
    };

    let updatedList = [...savedViews];
    if (isDefault) {
      updatedList = updatedList.map((v) => ({ ...v, isDefault: false }));
    }
    // Check if updating existing view by name
    const existingIndex = updatedList.findIndex((v) => v.name.toLowerCase() === name.toLowerCase());
    if (existingIndex !== -1) {
      newView.id = updatedList[existingIndex].id;
      updatedList[existingIndex] = newView;
    } else {
      updatedList.push(newView);
    }

    setSavedViews(updatedList);
    setActiveViewId(newView.id);

    try {
      localStorage.setItem(STORAGE_KEY_SAVED_VIEWS, JSON.stringify(updatedList));
      localStorage.setItem(STORAGE_KEY_ACTIVE_VIEW_ID, newView.id);
    } catch { }

    try {
      await fetch('/api/admin/saved-views', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ view: newView }),
      });
    } catch (err) {
      console.warn('Could not sync view to cloud:', err);
    }

    studioToast.success('View Saved', `"${name}" saved to your views library.`);
  };

  const handleDeleteSavedView = async (e: React.MouseEvent, id: string, name: string) => {
    e.stopPropagation();
    if (!confirm(`Are you sure you want to delete saved view "${name}"?`)) return;

    const updatedList = savedViews.filter((v) => v.id !== id);
    setSavedViews(updatedList);

    if (activeViewId === id) {
      setActiveViewId(null);
      try {
        localStorage.removeItem(STORAGE_KEY_ACTIVE_VIEW_ID);
      } catch { }
    }

    try {
      localStorage.setItem(STORAGE_KEY_SAVED_VIEWS, JSON.stringify(updatedList));
    } catch { }

    try {
      await fetch(`/api/admin/saved-views?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
    } catch (err) {
      console.warn('Could not sync deletion to cloud:', err);
    }

    studioToast.info('View Removed', `"${name}" deleted.`);
  };

  const handleResetToStudioDefault = () => {
    if (hasAnyFilterActive) handleResetAllFilters();
    handleResetSort();
    setActiveViewId(null);
    setIsSavedViewsDropdownOpen(false);
    try {
      localStorage.removeItem(STORAGE_KEY_ACTIVE_VIEW_ID);
    } catch { }
    studioToast.info('Default View Restored', 'Standard matrix view restored.');
  };

  const loadSavedViews = async () => {
    // 1. Instant local storage read
    try {
      const local = localStorage.getItem(STORAGE_KEY_SAVED_VIEWS);
      if (local) {
        const parsed = JSON.parse(local) as SavedMatrixView[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setSavedViews(parsed);
          const savedActiveId = localStorage.getItem(STORAGE_KEY_ACTIVE_VIEW_ID);
          const defaultView = parsed.find((v) => v.isDefault);
          const targetView = parsed.find((v) => v.id === savedActiveId) || defaultView;
          if (targetView && !savedActiveId) {
            applySavedViewRules(targetView);
          }
        }
      }
    } catch { }

    // 2. Fetch from cloud storage
    try {
      const res = await fetch('/api/admin/saved-views');
      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.views)) {
          setSavedViews(json.views);
          try {
            localStorage.setItem(STORAGE_KEY_SAVED_VIEWS, JSON.stringify(json.views));
          } catch { }

          const savedActiveId = localStorage.getItem(STORAGE_KEY_ACTIVE_VIEW_ID);
          const defaultView = json.views.find((v: SavedMatrixView) => v.isDefault);
          const targetView = json.views.find((v: SavedMatrixView) => v.id === savedActiveId) || defaultView;
          if (targetView && !activeViewId) {
            applySavedViewRules(targetView);
          }
        }
      }
    } catch (err) {
      console.warn('Failed to sync saved views from cloud:', err);
    }
  };

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (
        savedViewsDropdownRef.current &&
        !savedViewsDropdownRef.current.contains(e.target as Node)
      ) {
        setIsSavedViewsDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const saveCustomSegregationOption = (tag: string) => {
    const clean = tag.trim();
    if (!clean) return;
    setCustomSegregationOptions((prev) => {
      if (
        prev.some((p) => p.toLowerCase() === clean.toLowerCase()) ||
        DEFAULT_SEGREGATION_OPTIONS.some((d) => d.toLowerCase() === clean.toLowerCase())
      ) {
        return prev;
      }
      const next = [...prev, clean];
      try {
        localStorage.setItem('ceo_matrix_custom_segregations', JSON.stringify(next));
      } catch { }
      return next;
    });
  };

  // Atomic Multi-Field Inline Update (server-verified via /api/pipeline/update + client fallback)
  const handleInlineUpdateFields = async (id: string, updates: Record<string, any>) => {
    setPipelineData((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...updates } : item))
    );

    if (updates.segregation) {
      saveCustomSegregationOption(String(updates.segregation));
    }

    let savedViaServer = false;
    try {
      const apiRes = await fetch('/api/pipeline/update', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id,
          actorId: user?.id || '',
          updates,
        }),
      });
      const apiJson = await apiRes.json().catch(() => null);
      if (apiRes.ok && apiJson?.success) {
        savedViaServer = true;
      }
    } catch {
      // fall through to direct browser client update
    }

    if (!savedViaServer) {
      const { data: updatedRows, error } = await supabase
        .from('ceo_pipeline_projects')
        .update({ ...updates, updated_at: new Date().toISOString() })
        .eq('id', id)
        .select('id');

      if (error || !updatedRows || updatedRows.length === 0) {
        const msgLower = String(error?.message || '').toLowerCase();
        const code = String((error as any)?.code || '');
        const isMissingSegregationCol =
          'segregation' in updates &&
          (code === 'PGRST204' ||
            code === '42703' ||
            msgLower.includes('segregation') ||
            msgLower.includes('schema cache'));

        if (isMissingSegregationCol) {
          try {
            const fallbackRes = await fetch('/api/project-details', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                projectId: id,
                details: { segregation: String(updates.segregation ?? '') },
                updatedBy: user?.full_name || user?.email || 'CEO',
              }),
            });
            if (fallbackRes.ok) {
              studioToast.success('Saved', 'Segregation updated cleanly.');
              return;
            }
          } catch {
            // fall through
          }
        }

        studioToast.error(
          'Update Failed',
          error?.message || 'Permission or database constraint blocked saving this cell.'
        );
        fetchPipeline();
        return;
      }
    }

    if ('segregation' in updates) {
      fetch('/api/project-details', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: id,
          details: { segregation: String(updates.segregation ?? '') },
          updatedBy: user?.full_name || user?.email || 'CEO',
        }),
      }).catch(() => {});
    }

    studioToast.success('Saved', 'Cell updated successfully.');
  };

  // Inline Cell Update
  const handleInlineUpdate = async (id: string, field: keyof PipelineProject, value: any) => {
    await handleInlineUpdateFields(id, { [field]: value });
  };

  // Delete Row
  const handleDeleteRow = async (id: string, name: string) => {
    if (!confirm(`Are you sure you want to delete commission "${name}"?`)) return;

    setPipelineData((prev) => prev.filter((item) => item.id !== id));

    const { error } = await supabase.from('ceo_pipeline_projects').delete().eq('id', id);
    if (error) {
      studioToast.error('Delete Failed', error.message);
      fetchPipeline();
    } else {
      fetch('/api/projects/sync-from-ceo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deleteId: id }),
      }).catch(() => {});
      studioToast.success('Row Removed', `${name} deleted from matrix.`);
    }
  };

  // Add Commission Form Submit
  const handleAddProject = async (e?: React.FormEvent, keepOpen: boolean = false) => {
    if (e) e.preventDefault();
    if (!newProjectForm.project_name.trim()) {
      studioToast.error('Validation Error', 'Project name is required.');
      return;
    }
    setAddingProject(true);

    const resolvedSegregation = (newProjectForm.segregation || newProjectForm.status || '').trim();
    if (resolvedSegregation) {
      saveCustomSegregationOption(resolvedSegregation);
    }

    const basePayload: Record<string, any> = {
      company_name: newProjectForm.company_name.trim(),
      project_name: newProjectForm.project_name.trim(),
      referred_by: newProjectForm.referred_by.trim(),
      probability: newProjectForm.probability || ('' as any),
      priority: newProjectForm.priority || ('' as any),
      status: newProjectForm.status || ('' as any),
      typology: newProjectForm.typology || ('' as any),
      ticket_size: Number(newProjectForm.ticket_size) || 0,
      project_owner: newProjectForm.project_owner || '',
      team: newProjectForm.team.trim(),
      team_value: Number(newProjectForm.team_value) || 0,
      sr_no: newProjectForm.sr_no.trim() || `${pipelineData.length + 1}c`,
    };

    try {
      let { data, error } = await supabase
        .from('ceo_pipeline_projects')
        .insert([{ ...basePayload, segregation: resolvedSegregation }])
        .select();

      if (
        error &&
        (String((error as any)?.code || '') === 'PGRST204' ||
          String(error.message || '').toLowerCase().includes('segregation'))
      ) {
        const retry = await supabase
          .from('ceo_pipeline_projects')
          .insert([basePayload])
          .select();
        data = retry.data;
        error = retry.error;
      }

      if (error) throw error;

      if (data && data.length > 0) {
        const created = data[0] as PipelineProject;
        fetch('/api/projects/sync-from-ceo', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ project: created }),
        }).catch(() => {});
        if (resolvedSegregation) {
          await fetch('/api/project-details', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              projectId: created.id,
              details: { segregation: resolvedSegregation },
              updatedBy: user?.full_name || user?.email || 'CEO',
            }),
          }).catch(() => {});
        }
        setPipelineData((prev) => [
          ...prev,
          { ...created, segregation: resolvedSegregation || created.segregation },
        ]);
      }

      studioToast.success('Commission Registered', `"${basePayload.project_name}" added to master matrix.`);

      if (!keepOpen) {
        setIsAddModalOpen(false);
      }

      setIsAddModalSegregationCustom(false);
      setNewProjectForm({
        company_name: '',
        project_name: '',
        referred_by: '',
        probability: '' as any,
        priority: '' as any,
        status: '' as any,
        segregation: '' as any,
        typology: '' as any,
        ticket_size: '' as any,
        project_owner: '',
        team: '',
        team_value: '' as any,
        sr_no: '',
      });

      await fetchPipeline();
    } catch (err: unknown) {
      const msg = (err as { message?: string })?.message || 'Failed to add project';
      studioToast.error('Registration Failed', msg);
    } finally {
      setAddingProject(false);
    }
  };

  // Quick Blank Row Append directly into Matrix
  const handleQuickAddRow = async () => {
    const nextIdx = pipelineData.length + 1;
    const basePayload: Record<string, any> = {
      company_name: '',
      project_name: '',
      referred_by: '',
      probability: '' as any,
      priority: '' as any,
      status: '' as any,
      typology: '' as any,
      ticket_size: 0,
      project_owner: '',
      team: '',
      team_value: 0,
      sr_no: `${nextIdx}c`,
    };

    try {
      let { data, error } = await supabase
        .from('ceo_pipeline_projects')
        .insert([{ ...basePayload, segregation: '' }])
        .select();

      if (
        error &&
        (String((error as any)?.code || '') === 'PGRST204' ||
          String(error.message || '').toLowerCase().includes('segregation'))
      ) {
        const retry = await supabase
          .from('ceo_pipeline_projects')
          .insert([basePayload])
          .select();
        data = retry.data;
        error = retry.error;
      }

      if (error) throw error;

      const createdRow = data && data.length > 0 ? (data[0] as PipelineProject) : null;
      if (createdRow) {
        setPipelineData((prev) => [...prev, createdRow]);
        setActiveDraftRowId(createdRow.id);
      }
      studioToast.success(
        'Blank Row Added',
        `Row #${nextIdx} ready — enter Company Name & Project Name first.`
      );
      await fetchPipeline();
      if (createdRow) {
        setPendingFocusRowId(createdRow.id);
      }
    } catch (err: unknown) {
      const msg = (err as { message?: string })?.message || 'Failed to append row';
      studioToast.error('Failed to Append Row', msg);
    }
  };

  const verifyPin = (e: React.FormEvent) => {
    e.preventDefault();
    if (enteredPin === '2026' || enteredPin === 'Archemist@123') {
      setIsCashflowUnlocked(true);
      setIsTicketSizeHidden(false);
      setShowPinModal(false);
      setEnteredPin('');
      setPinError(false);
      studioToast.success('Access Granted', 'Executive cashflow metrics decrypted.');
    } else {
      setPinError(true);
    }
  };

  const formatINR = (val: number) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(val);
  };

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Badges (tinted data-layer classes — never solid saturated fills)
  const getProbabilityBadge = (prob: string) => {
    switch (prob) {
      case 'High': return 'bg-[#334155]/12 text-[#334155] dark:text-[#CBD5E1] border border-[#334155]/25';
      case 'Medium': return 'bg-[#64748B]/12 text-[#475569] dark:text-[#94A3B8] border border-[#64748B]/25';
      case 'Low': return 'bg-[#94A3B8]/12 text-[#64748B] dark:text-[#94A3B8] border border-[#94A3B8]/25';
      default: return 'bg-transparent text-[var(--ink-secondary)] border border-[var(--border)] font-normal';
    }
  };

  const getPriorityBadge = (prio: string) => {
    switch (prio) {
      case 'Critical': return 'bg-[#DC2626]/12 text-[#DC2626] font-semibold border border-[#DC2626]/25';
      case 'Urgent': return 'bg-[#EA580C]/12 text-[#EA580C] font-medium border border-[#EA580C]/25';
      case 'Important': return 'bg-[#CA8A04]/12 text-[#CA8A04] font-medium border border-[#CA8A04]/25';
      case 'Other': return 'bg-[#94A3B8]/12 text-[#64748B] font-normal border border-[#94A3B8]/25';
      default: return 'bg-transparent text-[var(--ink-secondary)] border border-[var(--border)] font-normal';
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'Lead': return 'bg-[#D9901A]/14 text-[#7D5310] dark:text-[#F2C77E] font-medium border border-[#D9901A]/25';
      case 'WIP': return 'bg-[#22A06B]/14 text-[#165D41] dark:text-[#7FD1AD] font-medium border border-[#22A06B]/25';
      case 'ENQ': return 'bg-[#64748B]/14 text-[#374151] dark:text-[#CBD5E1] font-medium border border-[#64748B]/25';
      case 'REF': return 'bg-[#0E9AA7]/14 text-[#0C5A64] dark:text-[#7CD0D9] font-medium border border-[#0E9AA7]/25';
      case 'Completed': return 'bg-[#15803D]/14 text-[#11502B] dark:text-[#86EFAC] font-medium border border-[#15803D]/25';
      case 'Shelfed': return 'bg-[#9CA3AF]/14 text-[#4B5563] dark:text-[#D1D5DB] font-medium border border-[#9CA3AF]/25';
      default: return 'bg-transparent text-[var(--ink-secondary)] border border-[var(--border)] font-normal';
    }
  };

  const getSegregationBadge = (seg: string) => {
    const clean = (seg || '').trim();
    switch (clean.toLowerCase()) {
      case 'hot lead': return 'bg-[#DC2626]/12 text-[#DC2626] font-medium border border-[#DC2626]/25';
      case 'warm lead': return 'bg-[#D9901A]/12 text-[#B45309] dark:text-[#FBBF24] font-medium border border-[#D9901A]/25';
      case 'cold lead': return 'bg-[#64748B]/12 text-[#475569] dark:text-[#94A3B8] font-medium border border-[#64748B]/25';
      case 'design': return 'bg-[#7C3AED]/12 text-[#6D28D9] dark:text-[#C4B5FD] font-medium border border-[#7C3AED]/25';
      case 'approval': return 'bg-[#0E9AA7]/12 text-[#0E7490] dark:text-[#67E8F9] font-medium border border-[#0E9AA7]/25';
      case 'procurement': return 'bg-[#EA580C]/12 text-[#C2410C] dark:text-[#FDBA74] font-medium border border-[#EA580C]/25';
      case 'execution': return 'bg-[#22A06B]/12 text-[#15803D] dark:text-[#6EE7B7] font-medium border border-[#22A06B]/25';
      case 'interior': return 'bg-[#DB2777]/12 text-[#BE185D] dark:text-[#F9A8D4] font-medium border border-[#DB2777]/25';
      case 'lead': return getStatusBadge('Lead');
      case 'wip': return getStatusBadge('WIP');
      case 'enq': return getStatusBadge('ENQ');
      case 'ref': return getStatusBadge('REF');
      case 'completed': return getStatusBadge('Completed');
      case 'shelfed': return getStatusBadge('Shelfed');
      case '': return 'bg-transparent text-[var(--ink-secondary)] border border-[var(--border)] font-normal';
      default: return 'bg-[#475569]/12 text-[var(--ink)] font-medium border border-[var(--border)]';
    }
  };

  const getSegregationOptionsForStatus = (status?: string, currentVal?: string): string[] => {
    const st = (status || '').trim().toLowerCase();
    const base: readonly string[] =
      st === 'lead'
        ? LEAD_SEGREGATION_OPTIONS
        : st === 'wip'
        ? WIP_SEGREGATION_OPTIONS
        : DEFAULT_SEGREGATION_OPTIONS;

    const merged = new Map<string, string>();
    base.forEach((opt) => merged.set(opt.toLowerCase(), opt));
    customSegregationOptions.forEach((opt) => {
      const clean = opt.trim();
      if (clean && !merged.has(clean.toLowerCase())) merged.set(clean.toLowerCase(), clean);
    });
    const cur = (currentVal || '').trim();
    if (cur && !merged.has(cur.toLowerCase())) {
      merged.set(cur.toLowerCase(), cur);
    }
    return Array.from(merged.values());
  };

  const allSegregationOptions = useMemo(() => {
    const merged = new Map<string, string>();
    DEFAULT_SEGREGATION_OPTIONS.forEach((opt) => merged.set(opt.toLowerCase(), opt));
    customSegregationOptions.forEach((opt) => {
      const clean = opt.trim();
      if (clean && !merged.has(clean.toLowerCase())) merged.set(clean.toLowerCase(), clean);
    });
    pipelineData.forEach((row) => {
      const clean = (row.segregation || '').trim();
      if (clean && !merged.has(clean.toLowerCase())) merged.set(clean.toLowerCase(), clean);
    });
    return Array.from(merged.values());
  }, [customSegregationOptions, pipelineData]);

  const getTypologyBadge = (typ: string) => {
    switch (typ) {
      case 'Turnkey':
      case 'Turn-key': return 'bg-[#DB2777]/12 text-[#BE185D] dark:text-[#F9A8D4] font-medium border border-[#DB2777]/25';
      case 'EPC': return 'bg-[#C2410C]/12 text-[#C2410C] dark:text-[#FDBA74] font-medium border border-[#C2410C]/25';
      case 'PMC': return 'bg-[#1D4ED8]/12 text-[#1D4ED8] dark:text-[#93C5FD] font-medium border border-[#1D4ED8]/25';
      case 'Architectural': return 'bg-[#0F766E]/12 text-[#0F766E] dark:text-[#5EEAD4] font-medium border border-[#0F766E]/25';
      case 'Self Redev':
      case 'Self-Re-Development':
      case 'Self-Re-Dev': return 'bg-[#9333EA]/12 text-[#7E22CE] dark:text-[#D8B4FE] font-medium border border-[#9333EA]/25';
      default: return 'bg-transparent text-[var(--ink-secondary)] border border-[var(--border)] font-normal';
    }
  };

  const getOwnerBadge = (owner: string) => {
    switch (owner) {
      case 'Sarang': return 'bg-[#B45309]/12 text-[#B45309] dark:text-[#FCD34D] font-medium border border-[#B45309]/25';
      case 'Jayesh': return 'bg-[#1D4ED8]/12 text-[#1D4ED8] dark:text-[#93C5FD] font-medium border border-[#1D4ED8]/25';
      case 'Anagh': return 'bg-[#0F766E]/12 text-[#0F766E] dark:text-[#5EEAD4] font-medium border border-[#0F766E]/25';
      default: return 'bg-transparent text-[var(--ink-secondary)] border border-[var(--border)] font-normal';
    }
  };

  const renderHeaderFilter = (colDef: ColumnDef, cIdx: number) => {
    const sortRuleIdx = sortRules.findIndex((r) => getRuleColumnId(r) === colDef.id);
    const activeSortRule = sortRuleIdx !== -1 ? sortRules[sortRuleIdx] : null;
    const isSorted = activeSortRule !== null;
    const sortDirection = activeSortRule?.direction || 'asc';
    const hasFilter = Boolean(columnActiveFilters[colDef.id]);
    const isOpen = activeHeaderMenu === colDef.id;

    const { values: allValues, counts: valueCounts } = getUniqueValuesForColumn(colDef.id);
    const currentlySelected = columnActiveFilters[colDef.id] ?? allValues;

    const visibleOptions = allValues.filter((v) =>
      v.toLowerCase().includes(headerSearchTerm.toLowerCase())
    );

    return (
      <div className="relative inline-block text-left w-full">
        <div
          draggable
          onDragStart={() => setDraggedColIndex(cIdx)}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOverColIndex(cIdx);
          }}
          onDrop={() => handleColumnDrop(cIdx)}
          onClick={(e) => {
            e.stopPropagation();
            if (isOpen) {
              setActiveHeaderMenu(null);
            } else {
              setActiveHeaderMenu(colDef.id);
              setHeaderSearchTerm('');
            }
          }}
          className={`flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md cursor-grab active:cursor-grabbing select-none transition-all ${dragOverColIndex === cIdx ? 'bg-[#72B0AB]/40 border-l-2 border-[#3B82C4]' : ''
            } ${hasFilter
              ? 'bg-[#3B82C4] text-[#E1D4C2] shadow-xs'
              : 'hover:bg-[#FCEBA2] text-[#1E4E79]'
            }`}
          title="Drag column to reorder • Click to Filter & Sort"
        >
          <div className="flex items-center gap-1.5 truncate">
            <GripHorizontal className="w-3 h-3 text-zinc-400 group-hover:text-[#1E4E79] shrink-0" />
            <span className="font-black text-xs truncate">{colDef.label}</span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {hasFilter && (
              <Filter className="w-3.5 h-3.5 text-[#72B0AB] fill-[#72B0AB]" />
            )}
            {isSorted ? (
              <span
                className={`p-1 rounded text-[10px] flex items-center ${
                  hasFilter
                    ? 'bg-[#E1D4C2] text-[#1E4E79]'
                    : 'bg-[#3B82C4] text-[#E1D4C2]'
                }`}
                title={activeSortRule?.direction === 'desc' ? 'Sorted Descending' : 'Sorted Ascending'}
              >
                {activeSortRule?.direction === 'desc' ? (
                  <ArrowDown className="w-2.5 h-2.5" />
                ) : (
                  <ArrowUp className="w-2.5 h-2.5" />
                )}
              </span>
            ) : !hasFilter ? (
              <ChevronDown className="w-3.5 h-3.5 opacity-60" />
            ) : null}
          </div>
        </div>

        {isOpen && (
          <div
            ref={headerMenuRef}
            onClick={(e) => e.stopPropagation()}
            className="absolute left-0 mt-2 w-80 max-w-[92vw] max-h-[82vh] overflow-y-auto bg-white border border-[#A78D78]/30 rounded-2xl shadow-2xl z-[70] p-4 space-y-3.5 text-xs text-zinc-900 normal-case font-normal select-none"
            style={{ minWidth: '300px' }}
          >
            {/* Sort Controls */}
            {(() => {
              const isRanked = ['probability', 'priority', 'status', 'segregation', 'typology'].includes(colDef.id);
              const isNumeric = ['ticket_size', 'team_value', 'sr_no'].includes(colDef.id);
              const primarySortLabel = isRanked
                ? 'Sort Max → Min (High to Low)'
                : isNumeric
                ? 'Sort Largest to Smallest'
                : 'Sort A → Z (Ascending)';
              const primarySortDir: 'asc' | 'desc' = isRanked || isNumeric ? 'desc' : 'asc';

              const secondarySortLabel = isRanked
                ? 'Sort Min → Max (Low to High)'
                : isNumeric
                ? 'Sort Smallest to Largest'
                : 'Sort Z → A (Descending)';
              const secondarySortDir: 'asc' | 'desc' = isRanked || isNumeric ? 'asc' : 'desc';

              return (
                <div className="space-y-1.5 pb-2.5 border-b border-[#A78D78]/15">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase font-mono font-bold tracking-wider text-[#355E58] block">
                      Sort
                    </span>
                    {isSorted && (
                      <button
                        type="button"
                        onClick={() => handleClearSort(colDef.id)}
                        className="text-[10px] text-red-600 hover:underline font-bold cursor-pointer"
                      >
                        Clear Sort
                      </button>
                    )}
                  </div>

                  <div className="space-y-1">
                    <button
                      type="button"
                      onClick={() => handleSortCommand(colDef.id, primarySortDir)}
                      className={`w-full text-left px-3 py-2 rounded-xl flex items-center justify-between text-xs font-semibold transition-all cursor-pointer ${
                        isSorted && activeSortRule?.direction === primarySortDir
                          ? 'bg-[#3B82C4] text-[#E1D4C2]'
                          : 'hover:bg-zinc-100 text-zinc-800'
                      }`}
                    >
                      <span>{primarySortLabel}</span>
                      {primarySortDir === 'desc' ? (
                        <ArrowDown className="w-3.5 h-3.5 shrink-0 text-[#72B0AB]" />
                      ) : (
                        <ArrowUp className="w-3.5 h-3.5 shrink-0 text-[#72B0AB]" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSortCommand(colDef.id, secondarySortDir)}
                      className={`w-full text-left px-3 py-2 rounded-xl flex items-center justify-between text-xs font-semibold transition-all cursor-pointer ${
                        isSorted && activeSortRule?.direction === secondarySortDir
                          ? 'bg-[#3B82C4] text-[#E1D4C2]'
                          : 'hover:bg-zinc-100 text-zinc-800'
                      }`}
                    >
                      <span>{secondarySortLabel}</span>
                      {secondarySortDir === 'desc' ? (
                        <ArrowDown className="w-3.5 h-3.5 shrink-0 text-[#72B0AB]" />
                      ) : (
                        <ArrowUp className="w-3.5 h-3.5 shrink-0 text-[#72B0AB]" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })()}

            {allValues.length > 0 && (
              <div className="space-y-2 pt-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] uppercase font-mono font-bold tracking-wider text-[#355E58]">
                    Filter Values ({allValues.length})
                  </span>
                  <div className="flex items-center gap-2 text-[11px] font-bold">
                    {headerSearchTerm.trim() ? (
                      <>
                        <button
                          type="button"
                          onClick={() => handleSelectMatching(colDef.id, visibleOptions, allValues)}
                          className="text-[#1E4E79] hover:underline cursor-pointer"
                        >
                          Select Matching ({visibleOptions.length})
                        </button>
                        <span className="text-zinc-300">•</span>
                        <button
                          type="button"
                          onClick={() => handleClearMatching(colDef.id, visibleOptions)}
                          className="text-red-600 hover:underline cursor-pointer"
                        >
                          Clear Matching
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => handleSelectAllForColumn(colDef.id)}
                          className="text-[#1E4E79] hover:underline cursor-pointer"
                        >
                          Select All
                        </button>
                        <span className="text-zinc-300">•</span>
                        <button
                          type="button"
                          onClick={() => handleClearAllForColumn(colDef.id)}
                          className="text-red-600 hover:underline cursor-pointer"
                        >
                          Clear
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search values..."
                    value={headerSearchTerm}
                    onChange={(e) => setHeaderSearchTerm(e.target.value)}
                    className="w-full pl-8 pr-3 py-1.5 bg-zinc-50 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:ring-1 focus:ring-[#053229]"
                  />
                </div>

                <div className="max-h-48 overflow-y-auto overscroll-contain space-y-1 border border-zinc-200 rounded-xl p-2 bg-zinc-50/70 shadow-inner">
                  {visibleOptions.length === 0 ? (
                    <div className="text-xs text-zinc-400 p-2 text-center">No matches found</div>
                  ) : (
                    visibleOptions.map((optVal) => {
                      const isChecked = currentlySelected.includes(optVal);
                      const count = valueCounts[optVal] ?? 0;
                      const isBlankOpt = optVal === '(Blanks)';

                      return (
                        <label
                          key={optVal}
                          className="flex items-center justify-between gap-2.5 px-2 py-1.5 hover:bg-white rounded-lg cursor-pointer text-xs font-medium text-zinc-800 transition-colors"
                        >
                          <div className="flex items-center gap-2.5 truncate">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleColumnValue(colDef.id, optVal, allValues)}
                              className="w-3.5 h-3.5 rounded text-[#1E4E79] focus:ring-0 cursor-pointer"
                            />
                            <span className={`truncate ${isBlankOpt ? 'italic text-zinc-500 font-semibold' : ''}`}>
                              {optVal}
                            </span>
                          </div>
                          <span className="text-[10px] font-mono text-zinc-400 shrink-0">
                            {count}
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            <div className="pt-2 border-t border-zinc-100 flex items-center justify-between text-xs gap-2">
              {hasFilter ? (
                <button
                  type="button"
                  onClick={() => handleSelectAllForColumn(colDef.id)}
                  className="text-red-600 font-bold hover:underline cursor-pointer text-[11px]"
                >
                  Reset Filter
                </button>
              ) : (
                <span className="text-[11px] text-zinc-400 font-mono">Live Filter</span>
              )}
              <button
                type="button"
                onClick={() => setActiveHeaderMenu(null)}
                className="ml-auto px-4 py-1.5 bg-[#3B82C4] text-[#E1D4C2] rounded-xl font-bold hover:bg-[#355E58] transition-all cursor-pointer text-xs"
              >
                Apply
              </button>
            </div>

            {canManageCRUD && (
              <div className="pt-2 border-t border-zinc-100 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => handleOpenEditColumn(colDef)}
                  className="flex-1 px-2.5 py-1.5 rounded-xl bg-zinc-50 hover:bg-zinc-100 border border-zinc-200 text-[#1E4E79] font-bold text-[11px] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Pencil className="w-3 h-3 text-[#72B0AB]" />
                  <span>Edit Column</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteColumn(colDef.id)}
                  className="flex-1 px-2.5 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 font-bold text-[11px] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Delete Column</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderColumnQuickFilter = (colDef: ColumnDef) => {
    const activeVals = columnActiveFilters[colDef.id] || [];
    const activeVal = activeVals[0] || '';
    const isFiltered = activeVals.length > 0 && activeVal !== '__ALL__';

    switch (colDef.id) {
      case 'priority':
      case 'probability':
      case 'typology':
      case 'status':
      case 'segregation':
      case 'project_owner':
      case 'team_value': {
        const { values: availableValues, counts: valueCounts } = getUniqueValuesForColumn(colDef.id);
        const labelMap: Record<string, string> = {
          priority: 'All Priority',
          probability: 'All Probability',
          typology: 'All Typology',
          status: 'All Status',
          segregation: 'All Segregation',
          project_owner: 'All Owners',
          team_value: 'All Team Members',
        };

        return (
          <select
            value={activeVal || '__ALL__'}
            onChange={(e) => setColumnSingleFilter(colDef.id, e.target.value)}
            className={`w-full py-1 px-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer focus:outline-none ${
              isFiltered
                ? 'bg-[#3B82C4] text-[#E1D4C2] border-[#3B82C4] shadow-2xs'
                : 'bg-white text-zinc-700 border-zinc-200 hover:border-zinc-300'
            }`}
          >
            <option value="__ALL__" className="bg-white text-zinc-700">
              {labelMap[colDef.id] || 'All'}
            </option>
            {availableValues.map((val) => (
              <option key={val} value={val} className="bg-white text-zinc-900">
                {val} ({valueCounts[val] ?? 0})
              </option>
            ))}
          </select>
        );
      }

      default:
        return (
          <div className="relative flex items-center">
            <input
              type="text"
              placeholder={`Filter...`}
              value={activeVal}
              onChange={(e) => setColumnSingleFilter(colDef.id, e.target.value)}
              className={`w-full py-1 pl-2 pr-5 rounded-lg text-[11px] border transition-all focus:outline-none placeholder:text-zinc-400 ${
                isFiltered
                  ? 'bg-[#3B82C4] text-[#E1D4C2] placeholder:text-[#E1D4C2]/60 border-[#3B82C4] font-bold'
                  : 'bg-white text-zinc-800 border-zinc-200 hover:border-zinc-300'
              }`}
            />
            {isFiltered && (
              <button
                type="button"
                onClick={() => removeColumnFilter(colDef.id)}
                className="absolute right-1 text-[#E1D4C2]/70 hover:text-white text-[10px] p-0.5 cursor-pointer"
                title="Clear filter"
              >
                ✕
              </button>
            )}
          </div>
        );
    }
  };

  const renderCellContent = (row: PipelineProject, colId: SortField, rIdx: number) => {
    const rowReady = hasRowMinIdentity(row);

    switch (colId) {
      case 'company_name': {
        return (
          <div
            onDoubleClick={(e) => {
              if (!rowReady) return;
              e.stopPropagation();
              handleOpenCompanyProjects(row.company_name);
            }}
            className="w-full flex items-center gap-1 group/comp"
            title={
              !rowReady
                ? 'Required: Enter Company Name (type to see suggestions)'
                : row.company_name
                  ? `Click button or double-click to manage & highlight "${row.company_name}" projects`
                  : 'Double-click to browse company portfolio'
            }
          >
            <CompanyAutocompleteInput
              value={row.company_name || ''}
              suggestions={existingCompanySuggestions}
              readOnly={!canManageCRUD}
              dataRowId={row.id}
              placeholder="Enter company..."
              onClick={() => {
                if (rowReady && !canManageCRUD && row.company_name) {
                  handleOpenCompanyProjects(row.company_name);
                }
              }}
              onDoubleClick={(e) => {
                if (!rowReady) return;
                e.stopPropagation();
                handleOpenCompanyProjects(row.company_name);
              }}
              onCommit={(finalVal) => {
                if (canManageCRUD && finalVal !== (row.company_name || '')) {
                  handleInlineUpdate(row.id, 'company_name', finalVal);
                }
              }}
              className={`w-full min-w-0 bg-transparent font-bold text-[#1E4E79] focus:outline-none rounded px-1.5 py-0.5 border placeholder:text-zinc-400 placeholder:font-normal cursor-pointer ${
                !rowReady
                  ? 'border-amber-300/80 bg-amber-50/40 focus:bg-white'
                  : 'border-transparent'
              } ${
                canManageCRUD ? 'focus:bg-amber-50/50 hover:border-zinc-200' : 'cursor-pointer select-none'
              }`}
            />
            {rowReady && row.company_name && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpenCompanyProjects(row.company_name);
                }}
                title={`View & Highlight "${row.company_name}" projects`}
                className="opacity-0 group-hover/comp:opacity-100 p-1 rounded-md hover:bg-[#3B82C4] hover:text-[#E1D4C2] text-zinc-400 transition-all cursor-pointer shrink-0"
              >
                <Palette className="w-3.5 h-3.5 text-[#1E4E79] group-hover/comp:text-[#1E4E79] hover:text-[#E1D4C2]" />
              </button>
            )}
          </div>
        );
      }

      case 'project_name':
        return (
          <div
            onClick={(e) => {
              if (!rowReady) return;
              e.stopPropagation();
              handleSingleClickProject(row);
            }}
            onDoubleClick={(e) => {
              if (!rowReady) return;
              e.stopPropagation();
              handleOpenProjectDetails(row);
            }}
            className="w-full flex items-center group/prj"
            title={
              rowReady
                ? FEATURE_FLAGS.ENABLE_SCRUM_MASTER_VIEW
                  ? 'Single-click for Project Dossier Drawer • Double-click for Full Scrum Page'
                  : 'Click to open Project Dossier Drawer'
                : 'Required: Enter Project Name first to unlock row actions'
            }
          >
            <input
              type="text"
              defaultValue={row.project_name || ''}
              readOnly={!canManageCRUD}
              placeholder="Enter project name..."
              onClick={(e) => {
                e.stopPropagation();
                if (rowReady) {
                  handleSingleClickProject(row);
                }
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                if (rowReady) {
                  handleOpenProjectDetails(row);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.currentTarget.blur();
                }
              }}
              onBlur={(e) => {
                if (canManageCRUD && e.target.value !== (row.project_name || '')) {
                  handleInlineUpdate(row.id, 'project_name', e.target.value);
                }
              }}
              className={`w-full bg-transparent font-semibold text-[#1E4E79] focus:outline-none rounded px-1.5 py-0.5 border placeholder:text-zinc-400 placeholder:font-normal cursor-pointer ${
                !rowReady
                  ? 'border-amber-300/80 bg-amber-50/40 focus:bg-white'
                  : 'border-transparent'
              } ${
                canManageCRUD ? 'focus:bg-amber-50/50 hover:border-zinc-200' : 'cursor-pointer select-none'
              }`}
            />
            {rowReady && row.has_unread_ceo_update && (
              <span
                className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 text-[9px] font-bold uppercase tracking-wider shrink-0 mr-1"
                title="Updated recently from Finance OS"
              >
                Finance Update
              </span>
            )}
            {rowReady && FEATURE_FLAGS.ENABLE_SCRUM_MASTER_VIEW && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  router.push(`/projects/${row.id}`);
                }}
                title="Double-click or click to open Full Scrum Master & Analytics Dashboard"
                className="opacity-65 group-hover/prj:opacity-100 p-1 rounded-md hover:bg-[#3B82C4] hover:text-[#E1D4C2] text-zinc-500 transition-all cursor-pointer shrink-0 ml-1"
              >
                <Kanban className="w-3.5 h-3.5 text-[#1E4E79] group-hover/prj:text-[#72B0AB]" />
              </button>
            )}
          </div>
        );

      case 'referred_by':
        return (
          <input
            type="text"
            defaultValue={row.referred_by || ''}
            placeholder="Referred by..."
            onBlur={(e) => {
              if (e.target.value !== (row.referred_by || '')) {
                handleInlineUpdate(row.id, 'referred_by', e.target.value);
              }
            }}
            className="w-full bg-transparent text-[#355E58] focus:outline-none focus:bg-amber-50/50 rounded px-1.5 py-0.5 border border-transparent hover:border-zinc-200 placeholder:text-zinc-300 placeholder:font-normal"
          />
        );

      case 'probability':
        return (
          <select
            value={row.probability || ''}
            onChange={(e) => handleInlineUpdate(row.id, 'probability', e.target.value)}
            className={`px-3 py-1 rounded-full text-[11px] font-black appearance-none text-center cursor-pointer shadow-2xs border ${getProbabilityBadge(
              row.probability
            )}`}
          >
            <option value="" className="bg-white text-zinc-400">—</option>
            <option value="High" className="bg-white text-zinc-900">High</option>
            <option value="Medium" className="bg-white text-zinc-900">Medium</option>
            <option value="Low" className="bg-white text-zinc-900">Low</option>
          </select>
        );

      case 'priority':
        return (
          <select
            value={row.priority || ''}
            onChange={(e) => handleInlineUpdate(row.id, 'priority', e.target.value)}
            className={`px-3 py-1 rounded-md text-[11px] font-black appearance-none text-center cursor-pointer shadow-2xs ${getPriorityBadge(
              row.priority
            )}`}
          >
            <option value="" className="bg-white text-zinc-400">—</option>
            <option value="Critical" className="bg-white text-zinc-900">Critical</option>
            <option value="Urgent" className="bg-white text-zinc-900">Urgent</option>
            <option value="Important" className="bg-white text-zinc-900">Important</option>
            <option value="Other" className="bg-white text-zinc-900">Other</option>
          </select>
        );

      case 'status':
        return (
          <select
            value={row.status || ''}
            onChange={(e) => handleInlineUpdate(row.id, 'status', e.target.value)}
            className={`px-3 py-1 rounded-md text-[11px] font-black appearance-none text-center cursor-pointer shadow-2xs ${getStatusBadge(
              row.status
            )}`}
          >
            <option value="" className="bg-white text-zinc-400">—</option>
            <option value="Lead" className="bg-white text-zinc-900">LEAD</option>
            <option value="WIP" className="bg-white text-zinc-900">WIP</option>
            <option value="ENQ" className="bg-white text-zinc-900">ENQ</option>
            <option value="REF" className="bg-white text-zinc-900">REF</option>
            <option value="Completed" className="bg-white text-zinc-900">Completed</option>
            <option value="Shelfed" className="bg-white text-zinc-900">Shelfed</option>
          </select>
        );

      case 'segregation': {
        const currentSeg = (row.segregation || '').trim();
        const isEditingCustom = editingSegregationRowId === row.id;

        if (isEditingCustom && canManageCRUD) {
          return (
            <div className="flex items-center gap-1 min-w-[125px]">
              <input
                type="text"
                autoFocus
                value={customSegregationDraft}
                onChange={(e) => setCustomSegregationDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    const trimmed = customSegregationDraft.trim();
                    if (trimmed) {
                      handleInlineUpdate(row.id, 'segregation', trimmed);
                    }
                    setEditingSegregationRowId(null);
                    setCustomSegregationDraft('');
                  } else if (e.key === 'Escape') {
                    setEditingSegregationRowId(null);
                    setCustomSegregationDraft('');
                  }
                }}
                placeholder="Custom tag..."
                className="w-full px-2 py-1 text-[11px] font-bold text-[#1E4E79] bg-white border border-[#3B82C4]/40 rounded-md focus:outline-none focus:ring-1 focus:ring-[#053229]"
              />
              <button
                type="button"
                onClick={() => {
                  const trimmed = customSegregationDraft.trim();
                  if (trimmed) {
                    handleInlineUpdate(row.id, 'segregation', trimmed);
                  }
                  setEditingSegregationRowId(null);
                  setCustomSegregationDraft('');
                }}
                className="p-1 rounded bg-[#3B82C4] text-[#E1D4C2] hover:bg-[#355E58] cursor-pointer shrink-0"
                title="Save custom segregation"
              >
                <Check className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingSegregationRowId(null);
                  setCustomSegregationDraft('');
                }}
                className="p-1 rounded bg-zinc-100 text-zinc-500 hover:bg-zinc-200 cursor-pointer shrink-0"
                title="Cancel"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          );
        }

        const rowSegOptions = getSegregationOptionsForStatus(row.status, currentSeg);
        const placeholderLabel =
          (row.status || '').toLowerCase().trim() === 'lead'
            ? '— Lead Temp —'
            : (row.status || '').toLowerCase().trim() === 'wip'
            ? '— WIP Stage —'
            : '—';

        return (
          <select
            value={currentSeg}
            disabled={!canManageCRUD}
            onChange={(e) => {
              const val = e.target.value;
              if (val === '__ADD_CUSTOM__') {
                setEditingSegregationRowId(row.id);
                setCustomSegregationDraft('');
                return;
              }
              handleInlineUpdate(row.id, 'segregation', val);
            }}
            className={`px-3 py-1 rounded-md text-[11px] font-black appearance-none text-center cursor-pointer shadow-2xs disabled:cursor-default ${getSegregationBadge(
              currentSeg
            )}`}
          >
            <option value="" className="bg-white text-zinc-400">{placeholderLabel}</option>
            {rowSegOptions.map((opt) => (
              <option key={opt} value={opt} className="bg-white text-zinc-900">
                {opt === 'Lead' ? 'LEAD' : opt}
              </option>
            ))}
            {canManageCRUD && (
              <option value="__ADD_CUSTOM__" className="bg-emerald-50 text-[#1E4E79] font-bold">
                + Add Custom Tag...
              </option>
            )}
          </select>
        );
      }

      case 'typology':
        return (
          <select
            value={row.typology || ''}
            onChange={(e) => handleInlineUpdate(row.id, 'typology', e.target.value)}
            className={`px-3 py-1 rounded-md text-[11px] font-black appearance-none text-center cursor-pointer shadow-2xs ${getTypologyBadge(
              row.typology
            )}`}
          >
            <option value="" className="bg-white text-zinc-400">—</option>
            <option value="Turnkey" className="bg-white text-zinc-900">Turnkey</option>
            <option value="EPC" className="bg-white text-zinc-900">EPC</option>
            <option value="Architectural" className="bg-white text-zinc-900">Architectural</option>
            <option value="Self Redev" className="bg-white text-zinc-900">Self Redev</option>
            <option value="PMC" className="bg-white text-zinc-900">PMC</option>
          </select>
        );

      case 'ticket_size':
        return isTicketSizeHidden ? (
          <span className="text-zinc-400 select-none">••••••••</span>
        ) : (
          <input
            type="number"
            defaultValue={row.ticket_size ? row.ticket_size : ''}
            placeholder="0"
            onBlur={(e) => {
              const num = Number(e.target.value) || 0;
              if (num !== (row.ticket_size || 0)) {
                handleInlineUpdate(row.id, 'ticket_size', num);
              }
            }}
            className="w-full text-right bg-transparent focus:outline-none focus:bg-amber-50/50 rounded px-1.5 py-0.5 border border-transparent hover:border-zinc-200 placeholder:text-zinc-300 font-mono"
          />
        );

      case 'project_owner':
        return (
          <select
            value={row.project_owner || ''}
            onChange={(e) => handleInlineUpdate(row.id, 'project_owner', e.target.value)}
            className={`px-3 py-1 rounded-md text-[11px] font-black appearance-none text-center cursor-pointer shadow-2xs ${getOwnerBadge(
              row.project_owner
            )}`}
          >
            <option value="" className="bg-white text-zinc-400">—</option>
            <option value="Sarang" className="bg-white text-zinc-900">Sarang</option>
            <option value="Jayesh" className="bg-white text-zinc-900">Jayesh</option>
            <option value="Anagh" className="bg-white text-zinc-900">Anagh</option>
          </select>
        );

      case 'team_value': {
        const members = parseTeamMembers(row.team);
        const isPopoverOpen = activeTeamPopoverRowId === row.id;
        const headcount = members.length > 0 ? members.length : row.team_value || 0;

        const filteredEmployees = employees.filter((emp) => {
          const q = teamSearchTerm.toLowerCase().trim();
          if (!q) return true;
          return (
            emp.full_name.toLowerCase().includes(q) ||
            emp.department.toLowerCase().includes(q) ||
            (emp.designation && emp.designation.toLowerCase().includes(q))
          );
        });

        const handleToggleMember = (empName: string) => {
          const cleanName = empName.trim();
          if (!cleanName) return;
          const exists = members.some((m) => m.toLowerCase() === cleanName.toLowerCase());
          const updated = exists
            ? members.filter((m) => m.toLowerCase() !== cleanName.toLowerCase())
            : [...members, cleanName];
          const formatted = updated.join(', ');
          handleInlineUpdateFields(row.id, { team: formatted, team_value: updated.length });
        };

        const openAbove =
          teamPopoverAnchorRect && typeof window !== 'undefined'
            ? window.innerHeight - teamPopoverAnchorRect.bottom < 340 &&
              teamPopoverAnchorRect.top > 340
            : rIdx >= sortedPipeline.length - 2 && sortedPipeline.length > 2;

        return (
          <div className="relative">
            <div
              data-team-popover-trigger="true"
              onClick={(e) => {
                e.stopPropagation();
                if (!canManageCRUD) return;
                if (isPopoverOpen) {
                  setActiveTeamPopoverRowId(null);
                  setTeamPopoverAnchorRect(null);
                  setTeamSearchTerm('');
                  setCustomTeamMemberDraft('');
                } else {
                  const rect = e.currentTarget.getBoundingClientRect();
                  setTeamPopoverAnchorRect({
                    top: rect.top,
                    bottom: rect.bottom,
                    left: rect.left,
                    width: rect.width,
                  });
                  setActiveTeamPopoverRowId(row.id);
                  setTeamSearchTerm('');
                  setCustomTeamMemberDraft('');
                }
              }}
              className={`flex items-center gap-1.5 p-1 rounded-lg transition-all ${
                canManageCRUD ? 'cursor-pointer hover:bg-amber-50/70' : 'cursor-default'
              } ${isPopoverOpen ? 'bg-amber-50 ring-1 ring-[#053229]' : ''}`}
              title={canManageCRUD ? 'Click to assign studio team members' : undefined}
            >
              <span
                className={`w-5 h-5 shrink-0 rounded-full font-mono text-[10px] font-bold flex items-center justify-center transition-colors ${
                  members.length > 0
                    ? 'bg-[#3B82C4] text-[#E1D4C2] shadow-2xs'
                    : 'bg-zinc-100 border border-zinc-200 text-zinc-400'
                }`}
                title={`${headcount} allocated team members`}
              >
                {headcount || '0'}
              </span>

              <div className="flex items-center gap-1 flex-wrap min-w-0 max-w-[200px]">
                {members.length === 0 ? (
                  <span className="text-[11px] text-zinc-400 italic">
                    {canManageCRUD ? '+ Assign team' : '—'}
                  </span>
                ) : (
                  <>
                    {members.slice(0, 2).map((mem) => (
                      <span
                        key={mem}
                        className="inline-flex items-center gap-1 bg-[#FAF8F5] border border-[#A78D78]/30 text-[#1E4E79] text-[10px] font-bold px-1.5 py-0.5 rounded-md truncate max-w-[85px]"
                        title={mem}
                      >
                        <span className="truncate">{mem}</span>
                      </span>
                    ))}
                    {members.length > 2 && (
                      <span
                        className="text-[9px] font-mono font-bold text-[#355E58] bg-[#3B82C4]/5 border border-[#A78D78]/20 px-1 py-0.5 rounded"
                        title={members.slice(2).join(', ')}
                      >
                        +{members.length - 2}
                      </span>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* Viewport-anchored Portal Team Assignment Popover (never clipped by table scrollbars or sticky headers) */}
            {isPopoverOpen &&
              canManageCRUD &&
              typeof document !== 'undefined' &&
              teamPopoverAnchorRect &&
              createPortal(
                <div
                  ref={teamPopoverRef}
                  onClick={(e) => e.stopPropagation()}
                  style={{
                    position: 'fixed',
                    left: Math.max(
                      12,
                      Math.min(
                        teamPopoverAnchorRect.left,
                        window.innerWidth - 304
                      )
                    ),
                    ...(openAbove
                      ? { bottom: Math.max(12, window.innerHeight - teamPopoverAnchorRect.top + 6) }
                      : { top: Math.min(window.innerHeight - 360, teamPopoverAnchorRect.bottom + 6) }),
                    width: '288px',
                  }}
                  className="bg-white border border-[#A78D78]/40 rounded-2xl shadow-2xl z-[9999] p-3 text-xs text-zinc-900 select-none animate-in fade-in zoom-in-95 duration-100"
                >
                  {/* Header */}
                  <div className="flex items-center justify-between pb-2 border-b border-[#A78D78]/15">
                    <div>
                      <span className="text-[10px] uppercase font-mono font-bold tracking-wider text-[#355E58] block">
                        Assign Team Members
                      </span>
                      <span className="text-[10px] font-mono text-zinc-500">
                        {members.length} allocated &bull; Dynamic HR Staff
                      </span>
                    </div>
                    {members.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          handleInlineUpdateFields(row.id, { team: '', team_value: 0 });
                        }}
                        className="text-[10px] font-bold text-red-600 hover:underline cursor-pointer"
                      >
                        Clear All
                      </button>
                    )}
                  </div>

                  {/* Currently Assigned Badges with Quick Remove */}
                  {members.length > 0 && (
                    <div className="flex flex-wrap gap-1 my-2 max-h-20 overflow-y-auto p-1 bg-[#FAF8F5]/60 rounded-xl border border-[#A78D78]/15">
                      {members.map((mem) => (
                        <span
                          key={mem}
                          className="inline-flex items-center gap-1 bg-white border border-[#A78D78]/30 text-[#1E4E79] text-[10px] font-bold px-2 py-0.5 rounded-full shadow-2xs"
                        >
                          <span className="truncate max-w-[100px]">{mem}</span>
                          <button
                            type="button"
                            onClick={() => handleToggleMember(mem)}
                            className="text-zinc-400 hover:text-red-600 transition-colors cursor-pointer"
                            title={`Remove ${mem}`}
                          >
                            <X className="w-2.5 h-2.5" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Search Input */}
                  <div className="relative my-2">
                    <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Search studio employee..."
                      value={teamSearchTerm}
                      onChange={(e) => setTeamSearchTerm(e.target.value)}
                      className="w-full pl-8 pr-2.5 py-1.5 bg-zinc-50 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:ring-1 focus:ring-[#053229]"
                      autoFocus
                    />
                  </div>

                  {/* Employee List */}
                  <div className="max-h-48 overflow-y-auto space-y-1 border border-zinc-100 rounded-xl p-1.5 bg-zinc-50/50">
                    {employees.length === 0 ? (
                      <div className="p-3 text-center text-xs text-zinc-400 font-mono">
                        Loading studio employees...
                      </div>
                    ) : filteredEmployees.length === 0 ? (
                      <div className="p-3 text-center text-xs text-zinc-400 font-mono">
                        No matching employees found
                      </div>
                    ) : (
                      filteredEmployees.map((emp) => {
                        const cleanEmpName = emp.full_name.trim();
                        const isSelected = members.some(
                          (m) => m.toLowerCase() === cleanEmpName.toLowerCase()
                        );
                        return (
                          <div
                            key={emp.id}
                            onClick={() => handleToggleMember(cleanEmpName)}
                            className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg cursor-pointer transition-all ${
                              isSelected
                                ? 'bg-[#3B82C4] text-[#E1D4C2]'
                                : 'hover:bg-white text-zinc-800'
                            }`}
                          >
                            <div className="flex items-center gap-2 truncate">
                              <div
                                className={`w-3.5 h-3.5 rounded flex items-center justify-center border transition-colors shrink-0 ${
                                  isSelected
                                    ? 'bg-[#E1D4C2] border-[#E1D4C2] text-[#1E4E79]'
                                    : 'border-zinc-300 bg-white'
                                }`}
                              >
                                {isSelected && <Check className="w-2.5 h-2.5" />}
                              </div>
                              <div className="truncate">
                                <span className="font-bold text-xs truncate block">
                                  {cleanEmpName}
                                </span>
                                <span
                                  className={`text-[9px] font-mono block uppercase ${
                                    isSelected ? 'text-[#72B0AB]' : 'text-zinc-400'
                                  }`}
                                >
                                  {emp.department} {emp.designation ? `• ${emp.designation}` : ''}
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Quick Custom Name Input */}
                  <div className="flex items-center gap-1.5 mt-2">
                    <input
                      type="text"
                      value={customTeamMemberDraft}
                      onChange={(e) => setCustomTeamMemberDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && customTeamMemberDraft.trim()) {
                          e.preventDefault();
                          handleToggleMember(customTeamMemberDraft);
                          setCustomTeamMemberDraft('');
                        }
                      }}
                      placeholder="+ Add custom member name..."
                      className="flex-1 min-w-0 px-2.5 py-1 bg-zinc-50 border border-zinc-200 rounded-lg text-[11px] focus:outline-none focus:ring-1 focus:ring-[#053229]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!customTeamMemberDraft.trim()) return;
                        handleToggleMember(customTeamMemberDraft);
                        setCustomTeamMemberDraft('');
                      }}
                      className="px-2.5 py-1 bg-[#355E58] text-white rounded-lg text-[11px] font-bold hover:bg-[#3B82C4] cursor-pointer shrink-0"
                    >
                      Add
                    </button>
                  </div>

                  {/* Popover Footer */}
                  <div className="pt-2 border-t border-[#A78D78]/15 mt-2 flex items-center justify-between gap-2">
                    <span className="text-[10px] font-mono text-zinc-400 truncate">
                      Staff directory synced
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTeamPopoverRowId(null);
                        setTeamPopoverAnchorRect(null);
                        setTeamSearchTerm('');
                        setCustomTeamMemberDraft('');
                      }}
                      className="px-3 py-1 bg-[#3B82C4] text-[#E1D4C2] rounded-lg font-bold text-xs hover:bg-[#355E58] transition-colors cursor-pointer"
                    >
                      Done
                    </button>
                  </div>
                </div>,
                document.body
              )}
          </div>
        );
      }

      case 'sr_no':
        return (
          <input
            type="text"
            defaultValue={row.sr_no || ''}
            placeholder="—"
            onBlur={(e) => {
              if (e.target.value !== (row.sr_no || '')) {
                handleInlineUpdate(row.id, 'sr_no' as any, e.target.value);
              }
            }}
            className="w-full text-center font-mono font-bold text-zinc-700 bg-transparent focus:outline-none focus:bg-amber-50/50 rounded px-1.5 py-0.5 border border-transparent hover:border-zinc-200 placeholder:text-zinc-300"
          />
        );

      case 'created_at':
        return (
          <span className="font-mono text-[11px] text-zinc-500 block text-center truncate">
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
        const colDef = columns.find((c) => c.id === colId);
        const cellKey = `${row.id}_${colId}`;
        const val = customFieldValues[cellKey] ?? '';

        if (colDef?.type === 'number') {
          return (
            <input
              type="number"
              value={val}
              placeholder="0"
              onChange={(e) => handleCustomFieldUpdate(row.id, colId, e.target.value)}
              className="w-full text-right font-mono text-zinc-800 bg-transparent focus:outline-none focus:bg-amber-50/50 rounded px-1.5 py-0.5 border border-transparent hover:border-zinc-200"
            />
          );
        }

        if (colDef?.type === 'date') {
          return (
            <input
              type="date"
              value={val}
              onChange={(e) => handleCustomFieldUpdate(row.id, colId, e.target.value)}
              className="w-full text-center font-mono text-[11px] text-zinc-800 bg-transparent focus:outline-none focus:bg-amber-50/50 rounded px-1.5 py-0.5 border border-transparent hover:border-zinc-200"
            />
          );
        }

        return (
          <input
            type="text"
            value={val}
            placeholder="—"
            onChange={(e) => handleCustomFieldUpdate(row.id, colId, e.target.value)}
            className="w-full text-zinc-800 bg-transparent focus:outline-none focus:bg-amber-50/50 rounded px-1.5 py-0.5 border border-transparent hover:border-zinc-200 text-xs"
          />
        );
      }
    }
  };

  // ClickUp Workspace Derived Lists & Helpers (must run before any conditional return)
  const displayedRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortedPipeline.filter((row) => {
      if (colorFilter === 'HIGHLIGHTED') {
        if (!projectHighlights[row.id]) return false;
      } else if (colorFilter !== 'ALL') {
        if (projectHighlights[row.id] !== colorFilter) return false;
      }
      if (!q) return true;
      return `${row.project_name || ''} ${row.company_name || ''} ${row.project_owner || ''} ${row.status || ''} ${row.referred_by || ''} ${row.typology || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [sortedPipeline, searchQuery, colorFilter, projectHighlights]);

  const overdueProjectsCount = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return displayedRows.filter((row) => {
      const due = projectExtrasMap[row.id]?.next_action_due || projectExtrasMap[row.id]?.due_date;
      if (!due) return false;
      const d = new Date(due);
      return !Number.isNaN(d.getTime()) && d.getTime() < today.getTime();
    }).length;
  }, [displayedRows, projectExtrasMap]);

  const activeDetailProject = useMemo(() => {
    if (!detailProjectId) return null;
    return pipelineData.find((p) => p.id === detailProjectId) || null;
  }, [detailProjectId, pipelineData]);

  // Render Guard: Block unauthorized departments from viewing the Executive Dashboard
  const activeDept = (user?.department || '').toLowerCase().trim();
  const canRenderExecutiveCockpit = isExecutiveRole(
    user?.department,
    user?.role_title,
    user?.designation,
    user?.email,
    user?.full_name
  );
  if (user && !canRenderExecutiveCockpit) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex flex-col items-center justify-center p-6 text-center">
        <div className="w-16 h-16 rounded-3xl bg-[#3B82C4] text-[#72B0AB] flex items-center justify-center font-bold text-2xl shadow-xl mb-4">
          <Lock className="w-8 h-8 text-[#FE9179]" />
        </div>
        <h2 className="text-xl font-black text-[#1E4E79]">Access Restricted</h2>
        <p className="text-xs text-[#355E58] max-w-sm mt-1 mb-4">
          The CEO Executive Cockpit is restricted exclusively to executive leadership. Redirecting you to your department home...
        </p>
        <div className="w-6 h-6 border-2 border-[#3B82C4] border-t-transparent rounded-full animate-spin mx-auto" />
      </div>
    );
  }

  const handleOpenDetailDrawer = (proj: { id: string }) => {
    setDetailProjectId(proj.id);
    const params = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
    params.set('project', proj.id);
    router.replace(`/dashboard?${params.toString()}`, { scroll: false });
  };

  const handleCloseDetailDrawer = () => {
    setDetailProjectId(null);
    const params = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
    params.delete('project');
    const qs = params.toString();
    router.replace(qs ? `/dashboard?${qs}` : '/dashboard', { scroll: false });
  };

  const handleSaveProjectExtra = async (projectId: string, extras: Partial<ProjectExtraMeta>) => {
    setProjectExtrasMap((prev) => ({
      ...prev,
      [projectId]: { ...(prev[projectId] || {}), ...extras },
    }));
    await fetch('/api/project-details', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectId,
        details: extras,
        updatedBy: user?.full_name || user?.email || 'CEO',
      }),
    }).catch(() => {});
    studioToast.success('Saved', 'Project next step updated.');
  };

  const handleBulkUpdateProjects = async (ids: string[], updates: Record<string, string>) => {
    await Promise.all(ids.map((id) => handleInlineUpdateFields(id, updates)));
    setSelectedIds([]);
  };

  const handleBulkDeleteProjects = async (ids: string[]) => {
    if (!confirm(`Delete ${ids.length} selected project(s) from the master pipeline?`)) return;
    for (const id of ids) {
      await supabase.from('ceo_pipeline_projects').delete().eq('id', id);
      fetch('/api/projects/sync-from-ceo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deleteId: id }),
      }).catch(() => {});
    }
    setPipelineData((prev) => prev.filter((p) => !ids.includes(p.id)));
    setSelectedIds([]);
    studioToast.success('Deleted', `Removed ${ids.length} project(s).`);
  };

  const handleQuickAddInGroup = (groupKey: string) => {
    if (groupBy === 'status' && groupKey !== 'Uncategorized') {
      setNewProjectForm((prev) => ({ ...prev, status: groupKey as PipelineProject['status'] }));
    } else if (groupBy === 'priority' && groupKey !== 'Unset') {
      setNewProjectForm((prev) => ({ ...prev, priority: groupKey as PipelineProject['priority'] }));
    } else if (groupBy === 'project_owner' && groupKey !== 'Unassigned') {
      setNewProjectForm((prev) => ({ ...prev, project_owner: groupKey }));
    }
    setIsAddModalOpen(true);
  };

  return (
    <div className="h-full flex flex-col min-h-0 overflow-hidden bg-transparent text-[var(--text)] font-sans gap-2.5">
      <Suspense fallback={null}>
        <ProjectUrlQuerySync onQueryProjectId={setDetailProjectId} />
      </Suspense>

      {/* 1. ViewTabs Bar (Table | Board | Calendar | Gantt + Saved Views) */}
      <ViewTabs
        activeViewMode={viewMode}
        onChangeViewMode={setViewMode}
        savedViews={savedViews}
        activeSavedViewId={activeViewId}
        onSelectSavedView={(sv) => handleApplySavedView(sv as SavedMatrixView)}
        onResetSavedView={handleResetToStudioDefault}
        onOpenSaveViewModal={() => setIsSaveViewModalOpen(true)}
        onDeleteSavedView={handleDeleteSavedView}
      />

      {/* 2. Single-Row Action Toolbar (Group by, Filter, Sort, Search, CSV, + Add Project) */}
      <div className="shrink-0 px-4 md:px-5 py-2 glass flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Group By Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setIsGroupMenuOpen((p) => !p);
                setIsFilterMenuOpen(false);
                setIsSortMenuOpen(false);
              }}
              className="h-8 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] hover:border-[var(--accent)]/60 text-[var(--text)] font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <TableIcon className="w-3.5 h-3.5 text-[var(--accent)]" />
              <span>
                Group:{' '}
                {groupBy === 'none'
                  ? 'None'
                  : groupBy === 'project_owner'
                  ? 'Owner'
                  : groupBy === 'color'
                  ? 'Color Code'
                  : groupBy.charAt(0).toUpperCase() + groupBy.slice(1)}
              </span>
              <ChevronDown className="w-3 h-3 text-[var(--muted)]" />
            </button>
            {isGroupMenuOpen && (
              <div className="absolute left-0 mt-1.5 w-52 rounded-[20px] glass-strong z-40 p-1.5">
                {(
                  ['status', 'priority', 'color', 'segregation', 'typology', 'project_owner', 'none'] as GroupByOption[]
                ).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => {
                      setGroupBy(opt);
                      setIsGroupMenuOpen(false);
                    }}
                    className={`w-full px-2.5 py-1.5 rounded-md text-left flex items-center justify-between cursor-pointer ${
                      groupBy === opt
                        ? 'bg-[var(--accent)] text-white'
                        : 'hover:bg-[var(--row-divider)] text-[var(--ink)]'
                    }`}
                  >
                    <span>
                      {opt === 'none'
                        ? 'No Grouping'
                        : opt === 'project_owner'
                        ? 'Project Owner'
                        : opt === 'color'
                        ? 'Color Code (Red → Blue)'
                        : opt.charAt(0).toUpperCase() + opt.slice(1)}
                    </span>
                    {groupBy === opt && <Check className="w-3.5 h-3.5 text-white" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Multi-Column Filter Menu (All previous Excel filters & options restored) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setIsFilterMenuOpen((p) => !p);
                setIsGroupMenuOpen(false);
                setIsSortMenuOpen(false);
                setIsColumnFilterOpen(false);
              }}
              className={`h-8 px-2.5 rounded-lg border font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                hasAnyFilterActive
                  ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                  : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--accent)]/60'
              }`}
            >
              <Filter
                className={`w-3.5 h-3.5 ${
                  hasAnyFilterActive ? 'text-white' : 'text-[var(--accent)]'
                }`}
              />
              <span>Filters</span>
              {Object.keys(columnActiveFilters).length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-white/20 text-white">
                  {Object.keys(columnActiveFilters).length}
                </span>
              )}
            </button>
            {isFilterMenuOpen && (
              <div className="absolute left-0 mt-1.5 w-80 max-w-[92vw] max-h-[75vh] overflow-y-auto rounded-[20px] glass-strong z-40 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between pb-1.5 border-b border-[var(--border)]">
                  <span className="font-semibold text-[var(--text)]">Pipeline Filters</span>
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--muted)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showInlineFilterRow}
                      onChange={(e) => setShowInlineFilterRow(e.target.checked)}
                      className="w-3.5 h-3.5 cursor-pointer"
                    />
                    <span>Inline Filter Row</span>
                  </label>
                </div>

                {(
                  [
                    { field: 'status', label: 'Status' },
                    { field: 'segregation', label: 'Segregation' },
                    { field: 'priority', label: 'Priority' },
                    { field: 'probability', label: 'Probability' },
                    { field: 'typology', label: 'Typology' },
                    { field: 'project_owner', label: 'Project Owner' },
                    { field: 'team_value', label: 'Team Member' },
                  ] as const
                ).map(({ field, label }) => {
                  const { values, counts } = getUniqueValuesForColumn(field);
                  const activeVal = columnActiveFilters[field]?.[0] || '__ALL__';
                  return (
                    <div key={field}>
                      <label className="block text-[11px] font-semibold text-[var(--muted)] mb-1">
                        {label}
                      </label>
                      <select
                        value={activeVal}
                        onChange={(e) => setColumnSingleFilter(field, e.target.value)}
                        className="w-full h-8 px-2 rounded-md border border-[var(--border)] bg-[var(--bg)] text-[var(--text)]"
                      >
                        <option value="__ALL__">All {label}</option>
                        {values.map((val) => (
                          <option key={val} value={val}>
                            {val} ({counts[val] ?? 0})
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}

                <div className="pt-1.5 border-t border-[var(--border)] flex items-center justify-between gap-2">
                  {hasAnyFilterActive ? (
                    <button
                      type="button"
                      onClick={() => {
                        handleResetAllFilters();
                        setIsFilterMenuOpen(false);
                      }}
                      className="flex-1 h-7 rounded-md border border-rose-500/30 text-rose-600 hover:bg-rose-500/10 font-medium cursor-pointer"
                    >
                      Reset All Filters
                    </button>
                  ) : (
                    <span className="text-[11px] text-[var(--muted)]">Tip: Click any column header for multi-select</span>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsFilterMenuOpen(false)}
                    className="px-3 h-7 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-strong)] text-white font-medium cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Sort Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setIsSortMenuOpen((p) => !p);
                setIsFilterMenuOpen(false);
                setIsGroupMenuOpen(false);
                setIsColumnFilterOpen(false);
              }}
              className="h-8 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] hover:border-[var(--accent)]/60 text-[var(--text)] font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowDown className="w-3.5 h-3.5 text-[var(--muted)]" />
              <span>
                Sort:{' '}
                {sortColumn === 'highlight_color'
                  ? 'Color Code'
                  : columns.find((c) => c.id === sortColumn)?.label ||
                    sortColumn.replace(/_/g, ' ')}
              </span>
            </button>
            {isSortMenuOpen && (
              <div className="absolute left-0 mt-1.5 w-64 rounded-[20px] glass-strong z-40 p-1.5">
                {[
                  { id: 'highlight_color', label: 'Color Code (Red → Amber → Green → Blue)', dir: 'asc' as const },
                  { id: 'company_name', label: 'Company Name (A -> Z)', dir: 'asc' as const },
                  { id: 'project_name', label: 'Project Name (A -> Z)', dir: 'asc' as const },
                  { id: 'priority', label: 'Priority (High -> Low)', dir: 'desc' as const },
                  { id: 'probability', label: 'Probability (High -> Low)', dir: 'desc' as const },
                  { id: 'status', label: 'Status', dir: 'desc' as const },
                  { id: 'segregation', label: 'Segregation', dir: 'desc' as const },
                  { id: 'typology', label: 'Typology', dir: 'desc' as const },
                  { id: 'ticket_size', label: 'Value (High -> Low)', dir: 'desc' as const },
                  { id: 'project_owner', label: 'Project Owner', dir: 'asc' as const },
                  { id: 'created_at', label: 'Newest First', dir: 'desc' as const },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      handleSortCommand(opt.id, opt.dir);
                      setIsSortMenuOpen(false);
                    }}
                    className={`w-full px-2.5 py-1.5 rounded-md text-left cursor-pointer ${
                      sortColumn === opt.id
                        ? 'bg-[var(--accent)] text-white'
                        : 'hover:bg-[var(--row-divider)] text-[var(--ink)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    handleResetSort();
                    setIsSortMenuOpen(false);
                  }}
                  className="w-full mt-1 pt-1 border-t border-[var(--border)] px-2.5 py-1.5 rounded-md text-left text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
                >
                  Reset Default Sort
                </button>
              </div>
            )}
          </div>

          {/* Columns Manager Dropdown (All original column toggles & dynamic columns) */}
          <div className="relative" ref={columnMenuRef}>
            <button
              type="button"
              onClick={() => {
                setIsColumnFilterOpen((p) => !p);
                setIsFilterMenuOpen(false);
                setIsGroupMenuOpen(false);
                setIsSortMenuOpen(false);
              }}
              className="h-8 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] hover:border-[var(--accent)]/60 text-[var(--text)] font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Columns3 className="w-3.5 h-3.5 text-[var(--accent)]" />
              <span>Columns ({visibleColumns.length}/{columns.length})</span>
            </button>
            {isColumnFilterOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute left-0 mt-1.5 w-72 rounded-[20px] glass-strong z-40 p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between pb-1.5 border-b border-[var(--border)]">
                  <span className="font-semibold text-[var(--text)]">Columns</span>
                  <div className="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={handleSelectAllColumns}
                      className="text-[var(--accent)] hover:underline cursor-pointer"
                    >
                      All
                    </button>
                    <button
                      type="button"
                      onClick={handleResetDefaultColumns}
                      className="text-[var(--muted)] hover:underline cursor-pointer"
                    >
                      Reset
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  placeholder="Find column..."
                  value={columnSearchTerm}
                  onChange={(e) => setColumnSearchTerm(e.target.value)}
                  className="w-full h-8 px-2.5 rounded-md border border-[var(--border)] bg-[var(--bg)] text-xs"
                />
                <div className="max-h-52 overflow-y-auto space-y-0.5">
                  {columns
                    .filter((c) => c.label.toLowerCase().includes(columnSearchTerm.toLowerCase()))
                    .map((col) => (
                      <div
                        key={col.id}
                        className="flex items-center justify-between px-2 py-1 rounded hover:bg-[var(--bg)]"
                      >
                        <label className="flex items-center gap-2 cursor-pointer flex-1 truncate">
                          <input
                            type="checkbox"
                            checked={visibleColumnIds.includes(col.id)}
                            onChange={() => toggleColumnVisibility(col.id)}
                            className="w-3.5 h-3.5 cursor-pointer"
                          />
                          <span className="truncate">{col.label}</span>
                        </label>
                        {canManageCRUD && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setIsColumnFilterOpen(false);
                                handleOpenEditColumn(col);
                              }}
                              className="p-1 text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
                              title="Edit column"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteColumn(col.id)}
                              className="p-1 text-[var(--muted)] hover:text-rose-500 cursor-pointer"
                              title="Delete column"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsColumnFilterOpen(false);
                    setIsAddColumnModalOpen(true);
                  }}
                  className="w-full h-8 rounded-md border border-dashed border-[var(--border)] hover:border-[var(--accent)] text-[var(--text)] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-[var(--accent)]" />
                  <span>Add Dynamic Column</span>
                </button>
              </div>
            )}
          </div>

          {/* Color Coding Filter */}
          <select
            value={colorFilter}
            onChange={(e) =>
              setColorFilter(e.target.value as 'ALL' | 'HIGHLIGHTED' | ProjectHighlightThemeId)
            }
            className="h-8 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs font-medium text-[var(--ink)] cursor-pointer"
            title="Filter matrix rows by color coding"
          >
            <option value="ALL">All Colors</option>
            <option value="HIGHLIGHTED">Any Highlighted</option>
            {ORDERED_PROJECT_HIGHLIGHT_THEMES.map((t) => (
              <option key={t.id} value={t.id}>
                Color: {getHighlightDisplayName(t.id)}
              </option>
            ))}
          </select>

          {/* Toggle Inline Filter Row Shortcut */}
          <button
            type="button"
            onClick={() => setShowInlineFilterRow((p) => !p)}
            className={`h-8 px-2.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
              showInlineFilterRow
                ? 'bg-[color-mix(in_srgb,var(--accent)_12%,transparent)] border-[var(--accent)]/40 text-[var(--ink)]'
                : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:text-[var(--ink)]'
            }`}
            title="Show or hide per-column inline filter bar"
          >
            FLT Row
          </button>

          {/* Active Filter Chips Inline */}
          {Object.entries(columnActiveFilters).map(([colId, vals]) => {
            const label = columns.find((c) => c.id === colId)?.label || colId;
            const displayVal = vals.filter((v) => v !== '__NONE__').join(', ');
            if (!displayVal) return null;
            return (
              <span
                key={colId}
                className="h-7 px-2 rounded-full bg-[var(--accent)] text-white inline-flex items-center gap-1.5 text-[11px] font-medium"
              >
                <span className="text-white/80">{label}:</span>
                <span>{displayVal}</span>
                <button
                  type="button"
                  onClick={() => removeColumnFilter(colId)}
                  className="hover:text-white/80 cursor-pointer"
                >
                  ×
                </button>
              </span>
            );
          })}
          {hasAnyFilterActive && (
            <button
              type="button"
              onClick={handleResetAllFilters}
              className="h-7 px-2 rounded-md text-rose-500 hover:bg-rose-500/10 text-[11px] font-medium cursor-pointer"
            >
              Reset all
            </button>
          )}
        </div>

        {/* Right Toolbar Actions: Search, Hide ₹, Quick Row, CSV, + Add Project */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[var(--muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search projects..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-8 w-40 sm:w-52 pl-8 pr-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>

          {(() => {
            const valuesHidden = !isCashflowUnlocked || isTicketSizeHidden;
            return (
              <button
                type="button"
                onClick={() => {
                  if (valuesHidden) {
                    if (!isCashflowUnlocked) {
                      setShowPinModal(true);
                    } else {
                      setIsTicketSizeHidden(false);
                    }
                  } else {
                    setIsTicketSizeHidden(true);
                  }
                }}
                className="h-8 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)]/50 text-[var(--ink)] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors"
                title={valuesHidden ? 'Show financial ₹ figures' : 'Hide financial ₹ figures'}
              >
                {valuesHidden ? (
                  <Eye className="w-3.5 h-3.5 text-[var(--accent)]" />
                ) : (
                  <EyeOff className="w-3.5 h-3.5 text-[var(--accent)]" />
                )}
                <span className="hidden xl:inline">{valuesHidden ? 'Show ₹' : 'Hide ₹'}</span>
              </button>
            );
          })()}

          <button
            type="button"
            onClick={handleQuickAddRow}
            className="h-8 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)]/50 text-[var(--ink)] font-medium inline-flex items-center gap-1 cursor-pointer"
            title="Append blank row directly to pipeline"
          >
            <Sparkles className="w-3.5 h-3.5 text-[var(--ink-secondary)]" />
            <span className="hidden xl:inline">Quick Row</span>
          </button>

          {canManageCeoTokens(user) && (
            <button
              type="button"
              onClick={() => {
                window.dispatchEvent(
                  new CustomEvent('archemist-open-ceo-tokens', { detail: { tab: 'queue' } })
                );
              }}
              className="h-8 px-2.5 rounded-lg border border-amber-400/60 bg-amber-500/15 hover:bg-amber-500/25 text-amber-900 dark:text-amber-200 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              title="Manage Jayesh Sir (CEO) Meeting Token Queue & Slots"
            >
              <Crown className="w-3.5 h-3.5 text-amber-600 dark:text-amber-300" />
              <span className="hidden xl:inline">CEO Token Queue</span>
            </button>
          )}

          {canManageCRUD && (
            <button
              type="button"
              onClick={() => setIsCompOffModalOpen(true)}
              className="h-8 px-2.5 rounded-lg border border-amber-300/60 bg-amber-500/10 hover:bg-amber-500/20 text-amber-800 dark:text-amber-300 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              title="Grant or encash employee Comp-Off (Earned Leave)"
            >
              <Award className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span className="hidden xl:inline">Comp-Off Desk</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsCsvModalOpen(true)}
            className="h-8 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)]/50 text-[var(--ink)] font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[var(--ink-secondary)]" />
            <span className="hidden sm:inline">Import CSV</span>
          </button>

          <button
            type="button"
            onClick={() => setIsAddModalOpen(true)}
            className="h-8 px-3 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-strong)] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-white" />
            <span>Add Project</span>
          </button>
        </div>
      </div>

      {/* 3. Single 44px KpiStrip */}
      <KpiStrip
        wipCount={displayedRows.filter((p) => p.status === 'WIP').length}
        leadsCount={displayedRows.filter((p) => p.status === 'Lead').length}
        overdueCount={overdueProjectsCount}
        totalCount={displayedRows.length}
        isUnlocked={isCashflowUnlocked}
        wipRevenue={filteredWipRevenue}
        leadCashflow={filteredLeadCashflow}
        totalTicketSize={filteredTotalTicketSize}
        formatINR={formatINR}
        onUnlockClick={() => setShowPinModal(true)}
        onLockClick={() => setIsCashflowUnlocked(false)}
      />

      {/* 4. Active View Canvas */}
      <div className="flex-1 min-h-0 flex flex-col">
        {viewMode === 'table' && (
          <GroupedTable
            rows={displayedRows}
            loading={loading}
            groupBy={groupBy}
            columns={visibleColumns}
            sortRules={sortRules}
            columnActiveFilters={columnActiveFilters}
            getUniqueValuesForColumn={getUniqueValuesForColumn}
            onSetSingleFilter={setColumnSingleFilter}
            onRemoveFilter={removeColumnFilter}
            onToggleColumnValue={toggleColumnValue}
            onSelectAllColumn={handleSelectAllForColumn}
            onClearAllColumn={handleClearAllForColumn}
            onSelectMatchingColumn={handleSelectMatching}
            onClearMatchingColumn={handleClearMatching}
            onSortCommand={handleSortCommand}
            onClearSort={handleClearSort}
            onColumnReorder={(fromId, toId) => {
              const fromIdx = visibleColumns.findIndex((c) => c.id === fromId);
              const toIdx = visibleColumns.findIndex((c) => c.id === toId);
              if (fromIdx === -1 || toIdx === -1) return;
              const updated = [...columns];
              const gFrom = updated.findIndex((c) => c.id === fromId);
              const gTo = updated.findIndex((c) => c.id === toId);
              if (gFrom !== -1 && gTo !== -1) {
                const [moved] = updated.splice(gFrom, 1);
                updated.splice(gTo, 0, moved);
                setColumns(updated);
              }
            }}
            onEditColumn={(col) => handleOpenEditColumn(col as ColumnDef)}
            onDeleteColumn={handleDeleteColumn}
            showInlineFilterRow={showInlineFilterRow}
            segregationOptions={allSegregationOptions}
            customFieldValues={customFieldValues}
            onCustomFieldUpdate={handleCustomFieldUpdate}
            isValueUnlocked={isCashflowUnlocked}
            isValueHidden={isTicketSizeHidden}
            canManageCRUD={canManageCRUD}
            selectedIds={selectedIds}
            onToggleSelectId={(id) =>
              setSelectedIds((prev) =>
                prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
              )
            }
            onToggleSelectAll={(ids) =>
              setSelectedIds((prev) => (prev.length === ids.length ? [] : ids))
            }
            onClearSelection={() => setSelectedIds([])}
            onBulkUpdate={handleBulkUpdateProjects}
            onBulkDelete={handleBulkDeleteProjects}
            onInlineUpdate={(id, field, val) =>
              handleInlineUpdate(id, field as keyof PipelineProject, val)
            }
            onOpenDetail={handleOpenDetailDrawer}
            onQuickAddInGroup={handleQuickAddInGroup}
            onOpenTeamPopover={(rowId, anchorEl) => {
              const rect = anchorEl.getBoundingClientRect();
              setTeamPopoverAnchorRect({
                top: rect.top,
                bottom: rect.bottom,
                left: rect.left,
                width: rect.width,
              });
              setActiveTeamPopoverRowId(rowId);
              setTeamSearchTerm('');
            }}
            onDeleteRow={handleDeleteRow}
            projectExtrasMap={projectExtrasMap}
            projectHighlights={projectHighlights}
            formatINR={formatINR}
          />
        )}

        {viewMode === 'board' && (
          <div className="flex-1 min-h-0 overflow-x-auto flex gap-3 pb-2">
            {(['WIP', 'Lead', 'ENQ', 'REF', 'Completed', 'Shelfed'] as const).map((statusCol) => {
              const cards = displayedRows.filter((p) => (p.status || 'ENQ') === statusCol);
              const statusMeta = getStatusMeta(statusCol);
              const isDropActive = boardDropTargetStatus === statusCol;
              return (
                <div
                  key={statusCol}
                  onDragOver={(e) => {
                    if (!canManageCRUD) return;
                    e.preventDefault();
                    if (boardDropTargetStatus !== statusCol) {
                      setBoardDropTargetStatus(statusCol);
                    }
                  }}
                  onDragLeave={() => {
                    if (boardDropTargetStatus === statusCol) {
                      setBoardDropTargetStatus(null);
                    }
                  }}
                  onDrop={async (e) => {
                    e.preventDefault();
                    setBoardDropTargetStatus(null);
                    if (!canManageCRUD) return;
                    const droppedId =
                      draggedBoardCardId || e.dataTransfer.getData('text/plain');
                    setDraggedBoardCardId(null);
                    if (!droppedId) return;
                    const srcCard = pipelineData.find((p) => p.id === droppedId);
                    if (!srcCard || (srcCard.status || 'ENQ') === statusCol) return;
                    await handleInlineUpdate(droppedId, 'status', statusCol);
                  }}
                  className={`w-[296px] shrink-0 flex flex-col rounded-2xl border bg-[var(--surface)] overflow-hidden transition-all ${
                    isDropActive
                      ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/40'
                      : 'border-[var(--border)]'
                  }`}
                >
                  <div
                    style={
                      statusMeta
                        ? {
                            backgroundColor: `color-mix(in srgb, ${statusMeta.colorVar} 9%, var(--surface))`,
                            borderLeft: `3px solid ${statusMeta.colorVar}`,
                          }
                        : undefined
                    }
                    className="px-3 py-2 border-b border-[var(--row-divider)] flex items-center justify-between text-xs font-semibold"
                  >
                    <StatusPill status={statusCol} />
                    <span className="font-mono text-[11px] text-[var(--ink-secondary)]">
                      {cards.length}
                    </span>
                  </div>
                  <div className="flex-1 overflow-y-auto p-2 space-y-2">
                    {cards.map((card) => {
                      const titleClean = (card.project_name || '').trim();
                      const companyClean = (card.company_name || '').trim();
                      const showCompany =
                        Boolean(companyClean) &&
                        companyClean.toLowerCase() !== titleClean.toLowerCase();
                      const isCritical =
                        String(card.priority || '').trim().toLowerCase() === 'critical';
                      const members = parseTeamMembers(card.team);
                      const cardHighlight = getHighlightTheme(projectHighlights[card.id]);

                      return (
                        <button
                          key={card.id}
                          type="button"
                          draggable={canManageCRUD}
                          onDragStart={
                            canManageCRUD
                              ? (e) => {
                                  setDraggedBoardCardId(card.id);
                                  e.dataTransfer.setData('text/plain', card.id);
                                  e.dataTransfer.effectAllowed = 'move';
                                }
                              : undefined
                          }
                          onDragEnd={() => {
                            setDraggedBoardCardId(null);
                            setBoardDropTargetStatus(null);
                          }}
                          onClick={() => handleOpenDetailDrawer(card)}
                          style={{
                            backgroundColor: cardHighlight
                              ? `color-mix(in srgb, ${cardHighlight.swatchHex} 14%, transparent)`
                              : undefined,
                            borderLeft: cardHighlight
                              ? `3px solid ${cardHighlight.swatchHex}`
                              : isCritical
                              ? '2px solid var(--priority-critical)'
                              : undefined,
                          }}
                          className={`w-full text-left p-2.5 rounded-xl border border-[var(--row-divider)] bg-transparent hover:bg-[color-mix(in_srgb,var(--accent)_7%,transparent)] hover:border-[var(--accent)]/40 transition-colors space-y-2 cursor-pointer ${
                            draggedBoardCardId === card.id ? 'opacity-45' : ''
                          }`}
                        >
                          <div>
                            <div className="text-[13px] font-medium text-[var(--ink)] line-clamp-2">
                              {titleClean || 'Untitled Project'}
                            </div>
                            {showCompany && (
                              <div className="text-[12px] text-[var(--ink-secondary)] truncate mt-0.5">
                                {companyClean}
                              </div>
                            )}
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <PriorityFlag priority={card.priority} />
                            <ProbabilityMeter probability={card.probability} />
                          </div>

                          <div className="flex items-center justify-between text-[11px] font-mono pt-1 border-t border-[var(--row-divider)]">
                            <AvatarStack
                              members={members}
                              maxVisible={3}
                              emptySlot={
                                <span className="text-[11px] font-sans text-[var(--ink-secondary)]">
                                  {card.project_owner || 'Unassigned'}
                                </span>
                              }
                            />
                            <span className="text-[var(--ink)] font-medium">
                              {isCashflowUnlocked && !isTicketSizeHidden
                                ? formatINR(Number(card.ticket_size) || 0)
                                : '₹ •••••'}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {viewMode === 'calendar' && (
          <div className="flex-1 min-h-0 overflow-y-auto rounded-[20px] glass-strong p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[var(--ink)]">
                Upcoming Next Action &amp; Pipeline Dates
              </h3>
              <span className="text-xs font-mono text-[var(--ink-secondary)]">
                {displayedRows.length} projects
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {displayedRows.map((row) => {
                const due =
                  projectExtrasMap[row.id]?.next_action_due ||
                  projectExtrasMap[row.id]?.due_date ||
                  row.created_at?.slice(0, 10);
                const nextAction = projectExtrasMap[row.id]?.next_action;
                const titleClean = (row.project_name || '').trim();
                const companyClean = (row.company_name || '').trim();
                const showCompany =
                  Boolean(companyClean) &&
                  companyClean.toLowerCase() !== titleClean.toLowerCase();
                const subtitle = nextAction || (showCompany ? companyClean : '');
                const isCritical =
                  String(row.priority || '').trim().toLowerCase() === 'critical';
                const dueDateObj = due ? new Date(due) : null;
                const todayMidnight = new Date();
                todayMidnight.setHours(0, 0, 0, 0);
                const isOverdue = Boolean(
                  dueDateObj &&
                    !Number.isNaN(dueDateObj.getTime()) &&
                    dueDateObj.getTime() < todayMidnight.getTime()
                );
                const members = parseTeamMembers(row.team);

                return (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => handleOpenDetailDrawer(row)}
                    style={{
                      borderLeft: isCritical
                        ? '2px solid var(--priority-critical)'
                        : undefined,
                    }}
                    className="p-3 rounded-xl border border-[var(--row-divider)] bg-[var(--surface)] hover:bg-[color-mix(in_srgb,var(--accent)_7%,var(--surface))] hover:border-[var(--accent)]/40 text-left flex flex-col justify-between gap-2.5 cursor-pointer transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium text-[var(--ink)] truncate">
                          {titleClean || 'Untitled Project'}
                        </div>
                        {subtitle && (
                          <div className="text-[12px] text-[var(--ink-secondary)] truncate mt-0.5">
                            {subtitle}
                          </div>
                        )}
                      </div>
                      <span
                        className={`font-mono text-[11px] shrink-0 ${
                          isOverdue
                            ? 'text-[var(--priority-critical)] font-semibold'
                            : 'text-[var(--ink-secondary)]'
                        }`}
                      >
                        {due || '—'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[var(--row-divider)]">
                      <div className="flex items-center gap-2 min-w-0">
                        <StatusPill status={row.status} />
                        <PriorityFlag priority={row.priority} />
                      </div>
                      <AvatarStack members={members} maxVisible={3} />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {viewMode === 'gantt' && (
          <div className="flex-1 min-h-0 overflow-y-auto rounded-[20px] glass-strong p-4 space-y-2">
            <h3 className="text-sm font-semibold text-[var(--ink)] mb-3">
              Pipeline Stage &amp; Probability Timeline
            </h3>
            {displayedRows.map((row) => {
              const probPct =
                row.probability === 'High'
                  ? 85
                  : row.probability === 'Medium'
                  ? 55
                  : row.probability === 'Low'
                  ? 25
                  : 40;
              const statusMeta = getStatusMeta(row.status);
              const barColor = statusMeta?.colorVar || 'var(--status-enq)';
              const isCritical =
                String(row.priority || '').trim().toLowerCase() === 'critical';

              return (
                <div
                  key={row.id}
                  onClick={() => handleOpenDetailDrawer(row)}
                  style={{
                    borderLeft: isCritical
                      ? '2px solid var(--priority-critical)'
                      : undefined,
                  }}
                  className="grid grid-cols-12 items-center gap-3 p-2.5 rounded-xl border border-transparent hover:border-[var(--row-divider)] hover:bg-[color-mix(in_srgb,var(--accent)_7%,transparent)] cursor-pointer text-xs transition-colors"
                >
                  <div className="col-span-4 truncate font-medium text-[var(--ink)]">
                    {row.project_name || 'Untitled Project'}
                  </div>
                  <div className="col-span-2 flex items-center">
                    <StatusPill status={row.status || 'ENQ'} />
                  </div>
                  <div className="col-span-2 hidden sm:flex items-center">
                    <PriorityFlag priority={row.priority} />
                  </div>
                  <div className="col-span-6 sm:col-span-4 flex items-center gap-2.5">
                    <div className="flex-1 h-2 rounded-full bg-[var(--prob-empty)] overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${probPct}%`,
                          backgroundColor: barColor,
                        }}
                      />
                    </div>
                    <ProbabilityMeter probability={row.probability} className="hidden lg:inline-flex" />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add Project Modal */}
      {isAddModalOpen && (
        <div
          onClick={() => setIsAddModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 md:p-6 animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[var(--surface)] border border-[var(--border)] rounded-3xl w-full max-w-2xl p-6 md:p-7 shadow-2xl space-y-4 max-h-[92dvh] overflow-y-auto animate-in zoom-in-95 duration-150 text-[var(--ink)]"
          >
            <div className="flex items-center justify-between border-b border-[var(--row-divider)] pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-[var(--accent)] text-white flex items-center justify-center font-bold shadow-xs">
                  <TableIcon className="w-4 h-4 text-white" />
                </div>
                <div>
                  <span className="text-[10px] font-mono font-bold uppercase text-[var(--ink-secondary)]">
                    Project Registrar • Internal Tool
                  </span>
                  <h3 className="font-bold text-[var(--ink)] text-base">
                    Add New Project to Master Matrix
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="p-1.5 rounded-lg text-[var(--ink-secondary)] hover:text-[var(--ink)] hover:bg-[var(--row-divider)] transition-colors cursor-pointer"
                title="Close (Esc)"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={(e) => handleAddProject(e, false)} className="space-y-4">
              {/* Section 1: Client & Project Identity */}
              <div className="space-y-3 bg-[var(--canvas)]/60 p-3.5 rounded-2xl border border-[var(--border)]">
                <span className="text-[10px] font-mono uppercase font-bold text-[var(--ink-secondary)] tracking-wider block">
                  1. Client & Scope Identification
                </span>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] font-mono uppercase font-bold text-[var(--ink-secondary)]">
                      Company Name *
                    </label>
                    <CompanyAutocompleteInput
                      required
                      placeholder="e.g. Croda / Dahej / MAN Group"
                      value={newProjectForm.company_name}
                      suggestions={existingCompanySuggestions}
                      onChange={(nextVal) =>
                        setNewProjectForm({ ...newProjectForm, company_name: nextVal })
                      }
                      className="w-full mt-1 px-3 py-2 border border-[var(--border)] bg-[var(--surface)] rounded-xl text-xs font-semibold text-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/30"
                    />
                    <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                      <span className="text-[10px] text-[var(--ink-secondary)] font-mono">Quick:</span>
                      {['Croda', 'MAN Group', 'Direct Enterprise'].map((cName) => (
                        <button
                          key={cName}
                          type="button"
                          onClick={() => setNewProjectForm({ ...newProjectForm, company_name: cName })}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition-all cursor-pointer ${newProjectForm.company_name === cName
                              ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                              : 'bg-[var(--surface)] hover:bg-[var(--row-divider)] text-[var(--ink)] border-[var(--border)]'
                            }`}
                        >
                          {cName}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="text-[10px] font-mono uppercase font-bold text-[var(--ink-secondary)]">
                      Project Name / Scope *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Croda - ADMIN 3rd Floor Renovation"
                      value={newProjectForm.project_name}
                      onChange={(e) =>
                        setNewProjectForm({ ...newProjectForm, project_name: e.target.value })
                      }
                      className="w-full mt-1 px-3 py-2 border border-[var(--border)] bg-[var(--surface)] rounded-xl text-xs font-semibold text-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/30"
                    />
                    <p className="text-[10px] text-[var(--ink-secondary)] mt-1">Specific scope or cabin description</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="text-[10px] font-mono uppercase font-bold text-[var(--ink-secondary)]">
                      Referred By
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Director Referral / Procurement Desk"
                      value={newProjectForm.referred_by}
                      onChange={(e) =>
                        setNewProjectForm({ ...newProjectForm, referred_by: e.target.value })
                      }
                      className="w-full mt-1 px-3 py-2 border border-[var(--border)] bg-[var(--surface)] rounded-xl text-xs font-semibold text-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/30"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-mono uppercase font-bold text-[var(--ink-secondary)]">
                      Reference Sr. No.
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. 1c, 1b, LD 05"
                      value={newProjectForm.sr_no}
                      onChange={(e) =>
                        setNewProjectForm({ ...newProjectForm, sr_no: e.target.value })
                      }
                      className="w-full mt-1 px-3 py-2 font-mono border border-[var(--border)] bg-[var(--surface)] rounded-xl text-xs font-semibold text-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/30"
                    />
                  </div>
                </div>
              </div>

              {/* Section 2: Commercials & Typology */}
              <div className="space-y-3 bg-[var(--canvas)]/60 p-3.5 rounded-2xl border border-[var(--border)]">
                <span className="text-[10px] font-mono uppercase font-bold text-[var(--ink-secondary)] tracking-wider block">
                  2. Commercial Valuation & Typology
                </span>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] font-mono uppercase font-bold text-[var(--ink-secondary)]">
                      Typology
                    </label>
                    <select
                      value={newProjectForm.typology}
                      onChange={(e) =>
                        setNewProjectForm({
                          ...newProjectForm,
                          typology: e.target.value as any,
                        })
                      }
                      className="w-full mt-1 px-3 py-2 border border-[var(--border)] rounded-xl text-xs font-bold text-[var(--ink)] bg-[var(--surface)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/30"
                    >
                      <option value="">Select Typology...</option>
                      <option value="Turnkey">Turnkey</option>
                      <option value="EPC">EPC</option>
                      <option value="Architectural">Architectural</option>
                      <option value="Self Redev">Self Redev</option>
                      <option value="PMC">PMC</option>
                    </select>
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <label className="text-[10px] font-mono uppercase font-bold text-[var(--ink-secondary)]">
                        Ticket Size (₹)
                      </label>
                      <span className="text-xs font-mono font-bold text-[var(--status-wip)] bg-[color-mix(in_srgb,var(--status-wip)_14%,var(--surface))] px-2 py-0.5 rounded border border-[var(--status-wip)]/25">
                        {formatINR(Number(newProjectForm.ticket_size) || 0)}
                      </span>
                    </div>
                    <input
                      type="number"
                      min={0}
                      placeholder="0"
                      value={newProjectForm.ticket_size}
                      onChange={(e) =>
                        setNewProjectForm({
                          ...newProjectForm,
                          ticket_size: Number(e.target.value),
                        })
                      }
                      className="w-full mt-1 px-3 py-2 font-mono border border-[var(--border)] bg-[var(--surface)] rounded-xl text-xs font-bold text-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/30"
                    />
                  </div>
                </div>
              </div>

              {/* Section 3: Priority, Probability & Status */}
              <div className="space-y-3 bg-[var(--canvas)]/60 p-3.5 rounded-2xl border border-[var(--border)]">
                <span className="text-[10px] font-mono uppercase font-bold text-[var(--ink-secondary)] tracking-wider block">
                  3. Pipeline Prioritization
                </span>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="text-[10px] font-mono uppercase font-bold text-[var(--ink-secondary)]">
                      Probability
                    </label>
                    <select
                      value={newProjectForm.probability}
                      onChange={(e) =>
                        setNewProjectForm({
                          ...newProjectForm,
                          probability: e.target.value as any,
                        })
                      }
                      className="w-full mt-1 px-3 py-2 border border-[var(--border)] rounded-xl text-xs font-bold text-[var(--ink)] bg-[var(--surface)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/30"
                    >
                      <option value="">Select Probability...</option>
                      <option value="High">High (80%)</option>
                      <option value="Medium">Medium (40%)</option>
                      <option value="Low">Low (10%)</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[10px] font-mono uppercase font-bold text-[var(--ink-secondary)]">
                      Priority
                    </label>
                    <select
                      value={newProjectForm.priority}
                      onChange={(e) =>
                        setNewProjectForm({
                          ...newProjectForm,
                          priority: e.target.value as any,
                        })
                      }
                      className="w-full mt-1 px-3 py-2 border border-[var(--border)] rounded-xl text-xs font-bold text-[var(--ink)] bg-[var(--surface)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/30"
                    >
                      <option value="">Select Priority...</option>
                      <option value="Critical">Critical</option>
                      <option value="Urgent">Urgent</option>
                      <option value="Important">Important</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[10px] font-mono uppercase font-bold text-[var(--ink-secondary)]">
                      Status
                    </label>
                    <select
                      value={newProjectForm.status}
                      onChange={(e) => {
                        const nextStatus = e.target.value;
                        const nextLower = nextStatus.toLowerCase().trim();
                        const defaultForStatus =
                          nextLower === 'lead'
                            ? 'Hot Lead'
                            : nextLower === 'wip'
                            ? 'Design'
                            : nextStatus;
                        setNewProjectForm((prev) => {
                          const prevAllowed = getSegregationOptionsForStatus(nextStatus);
                          const keepPrev =
                            prev.segregation &&
                            prevAllowed.some(
                              (opt) => opt.toLowerCase() === String(prev.segregation).toLowerCase()
                            );
                          return {
                            ...prev,
                            status: nextStatus as any,
                            segregation: (keepPrev ? prev.segregation : defaultForStatus) as any,
                          };
                        });
                      }}
                      className="w-full mt-1 px-3 py-2 border border-[var(--border)] rounded-xl text-xs font-bold text-[var(--ink)] bg-[var(--surface)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/30"
                    >
                      <option value="">Select Status...</option>
                      <option value="Lead">LEAD</option>
                      <option value="WIP">WIP</option>
                      <option value="ENQ">ENQ</option>
                      <option value="REF">REF</option>
                      <option value="Completed">Completed</option>
                      <option value="Shelfed">Shelved</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[10px] font-mono uppercase font-bold text-[var(--ink-secondary)]">
                      Segregation
                    </label>
                    {isAddModalSegregationCustom ? (
                      <div className="mt-1 flex items-center gap-1">
                        <input
                          type="text"
                          autoFocus
                          value={newProjectForm.segregation}
                          onChange={(e) =>
                            setNewProjectForm({
                              ...newProjectForm,
                              segregation: e.target.value as any,
                            })
                          }
                          placeholder="Custom tag..."
                          className="w-full px-2.5 py-2 border border-[var(--accent)]/40 rounded-xl text-xs font-bold text-[var(--ink)] bg-[var(--surface)] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setIsAddModalSegregationCustom(false)}
                          className="p-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:bg-[var(--row-divider)] cursor-pointer"
                          title="Back to list"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <select
                        value={newProjectForm.segregation}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === '__ADD_CUSTOM__') {
                            setIsAddModalSegregationCustom(true);
                            setNewProjectForm({ ...newProjectForm, segregation: '' as any });
                            return;
                          }
                          setNewProjectForm({
                            ...newProjectForm,
                            segregation: val as any,
                          });
                        }}
                        className="w-full mt-1 px-3 py-2 border border-[var(--border)] rounded-xl text-xs font-bold text-[var(--ink)] bg-[var(--surface)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/30"
                      >
                        <option value="">
                          {(newProjectForm.status || '').toLowerCase() === 'lead'
                            ? 'Select Lead Temp...'
                            : (newProjectForm.status || '').toLowerCase() === 'wip'
                            ? 'Select WIP Stage...'
                            : 'Auto (match Status)'}
                        </option>
                        {getSegregationOptionsForStatus(
                          newProjectForm.status,
                          newProjectForm.segregation
                        ).map((opt) => (
                          <option key={opt} value={opt}>
                            {opt === 'Lead' ? 'LEAD' : opt}
                          </option>
                        ))}
                        <option value="__ADD_CUSTOM__">+ Custom Tag...</option>
                      </select>
                    )}
                  </div>
                </div>
              </div>

              {/* Section 4: Project Owner & Team */}
              <div className="space-y-3 bg-[var(--canvas)]/60 p-3.5 rounded-2xl border border-[var(--border)]">
                <span className="text-[10px] font-mono uppercase font-bold text-[var(--ink-secondary)] tracking-wider block">
                  4. Execution & Team Allocation
                </span>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-[10px] font-mono uppercase font-bold text-[var(--ink-secondary)]">
                      Project Owner
                    </label>
                    <select
                      value={newProjectForm.project_owner}
                      onChange={(e) =>
                        setNewProjectForm({
                          ...newProjectForm,
                          project_owner: e.target.value,
                        })
                      }
                      className="w-full mt-1 px-3 py-2 border border-[var(--border)] rounded-xl text-xs font-bold text-[var(--ink)] bg-[var(--surface)] focus:outline-none"
                    >
                      <option value="">Select Owner...</option>
                      <option value="Sarang">Sarang</option>
                      <option value="Jayesh">Jayesh</option>
                      <option value="Anagh">Anagh</option>
                      {employees
                        .filter((emp) => !['Sarang', 'Jayesh', 'Anagh'].includes(emp.full_name))
                        .map((emp) => (
                          <option key={emp.id} value={emp.full_name}>
                            {emp.full_name} ({emp.department})
                          </option>
                        ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[10px] font-mono uppercase font-bold text-[var(--ink-secondary)]">
                      Team Headcount
                    </label>
                    <input
                      type="number"
                      min={0}
                      placeholder="0"
                      value={newProjectForm.team_value}
                      onChange={(e) =>
                        setNewProjectForm({
                          ...newProjectForm,
                          team_value: Number(e.target.value),
                        })
                      }
                      className="w-full mt-1 px-3 py-2 font-mono border border-[var(--border)] bg-[var(--surface)] rounded-xl text-xs font-bold text-[var(--ink)] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-mono uppercase font-bold text-[var(--ink-secondary)]">
                      + Add Studio Staff
                    </label>
                    <select
                      value=""
                      onChange={(e) => {
                        const val = e.target.value;
                        if (!val) return;
                        const current = parseTeamMembers(newProjectForm.team);
                        if (!current.includes(val)) {
                          const updated = [...current, val];
                          setNewProjectForm({
                            ...newProjectForm,
                            team: updated.join(', '),
                            team_value: updated.length,
                          });
                        }
                      }}
                      className="w-full mt-1 px-3 py-2 border border-[var(--border)] bg-[var(--surface)] rounded-xl text-xs font-semibold text-[var(--ink)] focus:outline-none"
                    >
                      <option value="">+ Select Employee...</option>
                      {employees
                        .filter((emp) => !parseTeamMembers(newProjectForm.team).includes(emp.full_name))
                        .map((emp) => (
                          <option key={emp.id} value={emp.full_name}>
                            {emp.full_name} ({emp.department.toUpperCase()})
                          </option>
                        ))}
                    </select>
                  </div>
                </div>

                {/* Selected Staff Badges */}
                {parseTeamMembers(newProjectForm.team).length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {parseTeamMembers(newProjectForm.team).map((member) => (
                      <span
                        key={member}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--surface)] text-[var(--ink)] border border-[var(--border)] text-xs font-bold shadow-2xs"
                      >
                        <User className="w-3 h-3 text-[var(--accent)]" />
                        <span>{member}</span>
                        <button
                          type="button"
                          onClick={() => {
                            const updated = parseTeamMembers(newProjectForm.team).filter((m) => m !== member);
                            setNewProjectForm({
                              ...newProjectForm,
                              team: updated.join(', '),
                              team_value: updated.length,
                            });
                          }}
                          className="hover:text-red-600 transition-colors cursor-pointer ml-0.5"
                          title={`Remove ${member}`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[var(--ink-secondary)]">
                    Team Composition (Raw / Comma-separated)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Sarang, Anagh, Jayesh"
                    value={newProjectForm.team}
                    onChange={(e) => {
                      const updatedTeam = e.target.value;
                      const count = parseTeamMembers(updatedTeam).length;
                      setNewProjectForm({
                        ...newProjectForm,
                        team: updatedTeam,
                        team_value: count || newProjectForm.team_value,
                      });
                    }}
                    className="w-full mt-1 px-3 py-2 border border-[var(--border)] bg-[var(--surface)] rounded-xl text-xs text-[var(--ink)] focus:outline-none"
                  />
                </div>
              </div>

              {/* Form Action Controls */}
              <div className="pt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--row-divider)]">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 border border-[var(--border)] rounded-full text-xs font-bold text-[var(--ink-secondary)] hover:bg-[var(--row-divider)] cursor-pointer"
                >
                  Cancel
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={addingProject}
                    onClick={(e) => handleAddProject(e, true)}
                    className="px-4 py-2 border border-[var(--accent)] text-[var(--accent)] hover:bg-[color-mix(in_srgb,var(--accent)_10%,transparent)] rounded-full text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
                    title="Save current commission and keep form open for next row"
                  >
                    Save & Add Another
                  </button>

                  <button
                    type="submit"
                    disabled={addingProject}
                    className="px-5 py-2 bg-[var(--accent)] hover:bg-[var(--accent-strong)] active:scale-95 text-white rounded-full text-xs font-bold flex items-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50"
                  >
                    {addingProject ? (
                      <Loader2 className="w-4 h-4 animate-spin text-white" />
                    ) : (
                      <Plus className="w-4 h-4 text-white" />
                    )}
                    <span>Commit to Matrix</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DYNAMIC COLUMN CREATION MODAL */}
      {isAddColumnModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[var(--surface)] border border-[var(--border)] rounded-3xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--row-divider)] pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-[var(--accent)] text-white flex items-center justify-center shadow-xs">
                  <Columns3 className="w-4 h-4 text-white" />
                </div>
                <div>
                  <h3 className="font-bold text-[var(--ink)] text-sm">Add Dynamic Matrix Column</h3>
                  <p className="text-[10px] text-[var(--ink-secondary)] font-mono">Custom operational attributes for studio projects</p>
                </div>
              </div>
              <button
                onClick={() => setIsAddColumnModalOpen(false)}
                className="text-[var(--ink-secondary)] hover:text-[var(--ink)] p-1.5 rounded-lg hover:bg-[var(--row-divider)] transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddDynamicColumn} className="space-y-4">
              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[var(--ink-secondary)] block mb-1">
                  Column Header Name *
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  placeholder="e.g. Site Supervisor, Handover Target, Soil Report"
                  value={newColumnName}
                  onChange={(e) => setNewColumnName(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-[var(--border)] bg-[var(--surface)] rounded-xl text-xs font-semibold text-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/30"
                />
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[var(--ink-secondary)] block mb-1">
                  Data Type
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['text', 'number', 'date'] as const).map((type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setNewColumnType(type)}
                      className={`py-2 px-3 rounded-xl border text-xs font-bold capitalize transition-all cursor-pointer ${newColumnType === type
                          ? 'bg-[var(--accent)] text-white border-[var(--accent)] shadow-xs'
                          : 'bg-[var(--canvas)]/60 text-[var(--ink)] border-[var(--border)] hover:bg-[var(--row-divider)]'
                        }`}
                    >
                      {type === 'text' ? '📝 Text' : type === 'number' ? '🔢 Number' : '📅 Date'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="bg-[var(--canvas)]/60 p-3 rounded-xl border border-[var(--border)] text-[11px] text-[var(--ink-secondary)]">
                <span className="font-bold text-[var(--ink)]">Live Spreadsheet Behavior:</span>
                <p className="mt-0.5">
                  This column will be added instantly to the master matrix. You can enter values per project row, filter & sort, and hide or show it anytime.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--row-divider)]">
                <button
                  type="button"
                  onClick={() => setIsAddColumnModalOpen(false)}
                  className="px-4 py-2 border border-[var(--border)] rounded-full text-xs font-bold text-[var(--ink-secondary)] hover:bg-[var(--row-divider)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[var(--accent)] hover:bg-[var(--accent-strong)] text-white rounded-full text-xs font-bold flex items-center gap-1.5 shadow-md cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-white" />
                  <span>Create Column</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT / UPDATE COLUMN MODAL */}
      {isEditColumnModalOpen && editingColumn && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[var(--surface)] border border-[var(--border)] rounded-3xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--row-divider)] pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-[var(--accent)] text-white flex items-center justify-center shadow-xs">
                  <Pencil className="w-4 h-4 text-white" />
                </div>
                <div>
                  <h3 className="font-bold text-[var(--ink)] text-sm">Update Matrix Column</h3>
                  <p className="text-[10px] text-[var(--ink-secondary)] font-mono">Rename, realign, or remove column</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsEditColumnModalOpen(false);
                  setEditingColumn(null);
                }}
                className="text-[var(--ink-secondary)] hover:text-[var(--ink)] p-1.5 rounded-lg hover:bg-[var(--row-divider)] transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveColumnUpdate} className="space-y-4">
              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[var(--ink-secondary)] block mb-1">
                  Column Header Name *
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={editingColumn.label}
                  onChange={(e) =>
                    setEditingColumn({ ...editingColumn, label: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 border border-[var(--border)] bg-[var(--surface)] rounded-xl text-xs font-semibold text-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/30"
                />
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[var(--ink-secondary)] block mb-1">
                  Alignment
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['left', 'center', 'right'] as const).map((alignOpt) => (
                    <button
                      key={alignOpt}
                      type="button"
                      onClick={() => setEditingColumn({ ...editingColumn, align: alignOpt })}
                      className={`py-2 px-3 rounded-xl border text-xs font-bold capitalize transition-all cursor-pointer ${
                        editingColumn.align === alignOpt
                          ? 'bg-[var(--accent)] text-white border-[var(--accent)] shadow-xs'
                          : 'bg-[var(--canvas)]/60 text-[var(--ink)] border-[var(--border)] hover:bg-[var(--row-divider)]'
                      }`}
                    >
                      {alignOpt}
                    </button>
                  ))}
                </div>
              </div>

              {editingColumn.isCustom && (
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[var(--ink-secondary)] block mb-1">
                    Data Type
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(['text', 'number', 'date'] as const).map((type) => (
                      <button
                        key={type}
                        type="button"
                        onClick={() => setEditingColumn({ ...editingColumn, type })}
                        className={`py-2 px-3 rounded-xl border text-xs font-bold capitalize transition-all cursor-pointer ${
                          editingColumn.type === type
                            ? 'bg-[var(--accent)] text-white border-[var(--accent)] shadow-xs'
                            : 'bg-[var(--canvas)]/60 text-[var(--ink)] border-[var(--border)] hover:bg-[var(--row-divider)]'
                        }`}
                      >
                        {type === 'text' ? '📝 Text' : type === 'number' ? '🔢 Number' : '📅 Date'}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--row-divider)]">
                <button
                  type="button"
                  onClick={() => {
                    const targetId = editingColumn.id;
                    setIsEditColumnModalOpen(false);
                    setEditingColumn(null);
                    handleDeleteColumn(targetId);
                  }}
                  className="px-3.5 py-2 bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-[var(--priority-critical)] rounded-full text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Column</span>
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditColumnModalOpen(false);
                      setEditingColumn(null);
                    }}
                    className="px-4 py-2 border border-[var(--border)] rounded-full text-xs font-bold text-[var(--ink-secondary)] hover:bg-[var(--row-divider)] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 bg-[var(--accent)] hover:bg-[var(--accent-strong)] text-white rounded-full text-xs font-bold flex items-center gap-1.5 shadow-md cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5 text-white" />
                    <span>Save Column</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CEO PIN UNLOCK MODAL */}
      {showPinModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[var(--surface)] border border-[var(--border)] rounded-3xl w-full max-w-sm p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-[var(--accent)]" />
                <h3 className="font-bold text-[var(--ink)] text-sm">Executive Security Check</h3>
              </div>
              <button onClick={() => setShowPinModal(false)} className="text-[var(--ink-secondary)] hover:text-[var(--ink)] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-[var(--ink-secondary)]">
              Enter CEO Security PIN (`2026`) or master password to reveal monthly lead cashflow:
            </p>

            <form onSubmit={verifyPin} className="space-y-3">
              <input
                type="password"
                autoFocus
                placeholder="Enter PIN (e.g. 2026)"
                value={enteredPin}
                onChange={(e) => {
                  setEnteredPin(e.target.value);
                  setPinError(false);
                }}
                className={`w-full px-3 py-2 font-mono text-center tracking-widest text-base border rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/30 ${pinError
                    ? 'border-red-500 bg-red-50 text-red-900'
                    : 'border-[var(--border)] text-[var(--ink)] bg-[var(--surface)]'
                  }`}
              />

              {pinError && (
                <div className="text-[11px] font-bold text-red-600 text-center">
                  Invalid PIN. Please try again.
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPinModal(false)}
                  className="px-3 py-1.5 border border-[var(--border)] rounded-xl text-xs font-bold text-[var(--ink-secondary)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-[var(--accent)] hover:bg-[var(--accent-strong)] text-white rounded-xl text-xs font-bold cursor-pointer"
                >
                  Authenticate
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ClickUp-Style Right Detail Drawer synced with ?project=<id> */}
      <DetailDrawer
        project={activeDetailProject}
        extras={activeDetailProject ? projectExtrasMap[activeDetailProject.id] : undefined}
        isValueUnlocked={isCashflowUnlocked}
        isValueHidden={isTicketSizeHidden}
        onUnlockClick={() => setShowPinModal(true)}
        onClose={handleCloseDetailDrawer}
        onSaveField={(id, field, val) =>
          handleInlineUpdate(id, field as keyof PipelineProject, val)
        }
        onSaveExtra={handleSaveProjectExtra}
        formatINR={formatINR}
      />

      {/* Team Assignment Popover Portal for GroupedTable */}
      {activeTeamPopoverRowId &&
        canManageCRUD &&
        typeof document !== 'undefined' &&
        teamPopoverAnchorRect &&
        (() => {
          const popRow = pipelineData.find((p) => p.id === activeTeamPopoverRowId);
          if (!popRow) return null;
          const members = parseTeamMembers(popRow.team);
          const filteredEmps = employees.filter((e) =>
            e.full_name.toLowerCase().includes(teamSearchTerm.toLowerCase())
          );
          const openAbove = teamPopoverAnchorRect.bottom + 340 > window.innerHeight;
          const toggleTeamMember = (memberName: string) => {
            const clean = memberName.trim();
            if (!clean) return;
            const exists = members.some((m) => m.toLowerCase() === clean.toLowerCase());
            const updated = exists
              ? members.filter((m) => m.toLowerCase() !== clean.toLowerCase())
              : [...members, clean];
            void handleInlineUpdateFields(popRow.id, {
              team: updated.join(', '),
              team_value: updated.length,
            });
          };
          return createPortal(
            <div
              ref={teamPopoverRef}
              onClick={(e) => e.stopPropagation()}
              style={{
                position: 'fixed',
                left: Math.max(12, Math.min(teamPopoverAnchorRect.left, window.innerWidth - 288)),
                ...(openAbove
                  ? { bottom: Math.max(12, window.innerHeight - teamPopoverAnchorRect.top + 6) }
                  : { top: Math.min(window.innerHeight - 340, teamPopoverAnchorRect.bottom + 6) }),
                width: '272px',
              }}
              className="rounded-[20px] glass-strong z-[9999] p-3.5 text-xs text-[var(--text)]"
            >
              <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
                <span className="font-semibold">Assign Team ({members.length})</span>
                {members.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      void handleInlineUpdateFields(popRow.id, { team: '', team_value: 0 })
                    }
                    className="text-rose-500 hover:underline cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
              <input
                type="text"
                placeholder="Search studio staff..."
                value={teamSearchTerm}
                onChange={(e) => setTeamSearchTerm(e.target.value)}
                autoFocus
                className="w-full h-8 px-2.5 my-2 rounded-md border border-[var(--border)] bg-[var(--bg)] text-xs"
              />
              <div className="max-h-48 overflow-y-auto space-y-1">
                {filteredEmps.map((emp) => {
                  const clean = emp.full_name.trim();
                  const selected = members.some((m) => m.toLowerCase() === clean.toLowerCase());
                  return (
                    <button
                      key={emp.id}
                      type="button"
                      onClick={() => toggleTeamMember(clean)}
                      className={`w-full px-2 py-1.5 rounded-md text-left flex items-center justify-between cursor-pointer ${
                        selected
                          ? 'bg-[var(--accent)] text-white'
                          : 'hover:bg-[var(--row-divider)] text-[var(--ink)]'
                      }`}
                    >
                      <span className="truncate">{clean}</span>
                      {selected && <Check className="w-3.5 h-3.5 text-white shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>,
            document.body
          );
        })()}

      {/* Project Details Modal (Triggered by Double-Click on Project Name) */}
      <ProjectDetailsModal
        project={activeProjectForModal}
        isOpen={isProjectDetailsOpen}
        existingCompanies={existingCompanySuggestions}
        onClose={() => {
          setIsProjectDetailsOpen(false);
          setActiveProjectForModal(null);
        }}
        onProjectUpdated={handleProjectUpdatedFromModal}
        onProjectDeleted={handleProjectDeletedFromModal}
      />

      {/* Company Projects Portfolio Modal (Triggered by Double-Click on Company Name) */}
      <CompanyProjectsModal
        companyName={activeCompanyForModal || ''}
        allProjects={pipelineData}
        isOpen={isCompanyModalOpen}
        onClose={() => {
          setIsCompanyModalOpen(false);
          setActiveCompanyForModal(null);
        }}
        onSelectProject={(selectedPrj) => {
          setIsCompanyModalOpen(false);
          setActiveProjectForModal(selectedPrj as PipelineProject);
          setIsProjectDetailsOpen(true);
        }}
      />

      {/* Leave Details / Full Dossier Modal for CEO */}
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

      <DailyTasksModal
        isOpen={isDailyTasksOpen}
        onClose={() => setIsDailyTasksOpen(false)}
        userName={user?.full_name || 'Chief Executive'}
        department={user?.department || 'executive'}
        userId={user?.id || ''}
      />

      {canManageCRUD && (
        <GrantCompOffModal
          isOpen={isCompOffModalOpen}
          onClose={() => setIsCompOffModalOpen(false)}
          employees={employees}
          onUpdated={() => {
            void fetchPendingLeaves();
          }}
        />
      )}

      {/* Save Matrix View Modal */}
      <SaveViewModal
        isOpen={isSaveViewModalOpen}
        onClose={() => setIsSaveViewModalOpen(false)}
        onSave={handleSaveCurrentView}
        currentSortRules={sortRules}
        currentFilters={columnActiveFilters}
        visibleColumnsCount={visibleColumnIds.length}
      />

      {/* CSV Ingestion Engine Modal */}
      <CsvUploader
        isOpen={isCsvModalOpen}
        onClose={() => setIsCsvModalOpen(false)}
        defaultTarget="ceo_pipeline_projects"
        onImportComplete={fetchPipeline}
      />

      {/* Simple & Elegant Project Dossier Drawer (Matches Screenshot) */}
      <ProjectDossierDrawer
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        project={drawerProject}
      />

      {/* Slide-Over Live Inter-Departmental Project Chat Room Drawer */}
      {isDashboardChatOpen && (
        <div
          onClick={() => setIsDashboardChatOpen(false)}
          className="fixed inset-0 z-[110] bg-black/50 backdrop-blur-xs flex justify-end animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl bg-white dark:bg-[#0c1815] h-[100dvh] max-h-[100dvh] pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl flex flex-col border-l border-white/20 px-4 sm:p-5 space-y-3 animate-in slide-in-from-right duration-200"
          >
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#3B82C4]/10 dark:border-white/10">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <MessageSquare className="w-4 h-4 text-[#38bdf8] shrink-0" />
                <span className="text-xs font-mono font-bold uppercase tracking-wider text-[#1E4E79] dark:text-white shrink-0">
                  Project Chat Room:
                </span>
                <select
                  value={dashboardChatProjectId || sortedPipeline[0]?.id || ''}
                  onChange={(e) => setDashboardChatProjectId(e.target.value)}
                  className="flex-1 min-w-0 rounded-xl px-3 py-1.5 text-xs font-bold bg-[#FAF8F5] dark:bg-slate-900 border border-[#A78D78]/30 dark:border-sky-400/30 text-[#1E4E79] dark:text-white focus:outline-none"
                >
                  {sortedPipeline
                    .filter((p) => (p.project_name || '').trim() || (p.company_name || '').trim())
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.project_name || p.company_name || p.id}
                        {p.company_name ? ` (${p.company_name})` : ''}
                      </option>
                    ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => setIsDashboardChatOpen(false)}
                className="p-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-slate-500 cursor-pointer shrink-0"
                title="Close Chat Room"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {(() => {
              const activeChatProj =
                pipelineData.find((p) => p.id === dashboardChatProjectId) || sortedPipeline[0];
              if (!activeChatProj) {
                return (
                  <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
                    No active project selected.
                  </div>
                );
              }
              return (
                <div className="flex-1 min-h-0">
                  <ProjectChatBox
                    projectId={activeChatProj.id}
                    projectName={activeChatProj.project_name || activeChatProj.company_name || 'Studio Project'}
                    assignedMemberNames={parseTeamMembers(activeChatProj.team)}
                    heightClass="h-full"
                  />
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}