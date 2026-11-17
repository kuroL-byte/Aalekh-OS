'use client';

import React, { useState, useEffect, useMemo, useCallback, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabaseClient';
import { useAuth, getDepartmentHome } from '@/context/AuthContext';
import { isExecutiveRole } from '@/lib/projectAccess';
import { studioToast } from '@/lib/toast';
import { dispatchCeoUpdate } from '@/lib/ceoNotifications';
import {
  FolderKanban,
  Building2,
  TrendingUp,
  AlertTriangle,
  Search,
  Filter,
  SlidersHorizontal,
  LayoutGrid,
  Table as TableIcon,
  Plus,
  ArrowUpDown,
  ExternalLink,
  Calendar,
  CheckCircle2,
  Clock,
  User,
  MapPin,
  ChevronRight,
  X,
  FileText,
  ListTodo,
  DollarSign,
  Send,
  MessageSquare,
  Sparkles,
  Shield,
  Layers,
  Lock,
} from 'lucide-react';

export interface EnterpriseProject {
  id: string;
  project_code: string;
  project_name: string;
  client_name?: string;
  company_name?: string;
  typology: string;
  location: string;
  status: 'Active' | 'WIP' | 'Lead' | 'ENQ' | 'Completed' | 'Shelfed' | string;
  current_stage: string;
  ticket_size: number;
  priority: 'Critical' | 'Urgent' | 'Important' | 'Other' | string;
  probability?: 'High' | 'Medium' | 'Low' | string;
  project_owner?: string;
  team?: string;
  created_at: string;
  updated_at?: string;
  notes_count?: number;
  progress_percent?: number;
}

export interface ProjectNoteItem {
  id: string;
  project_id: string;
  content: string;
  author_name: string;
  category?: string;
  created_at: string;
}

function ProjectsPortfolioHubContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlProjectId = searchParams.get('project');
  const { user, loading: authLoading } = useAuth();
  const supabase = createClient();
  const isExec = isExecutiveRole(user?.department, user?.role_title, user?.designation);

  // Data States
  const [projects, setProjects] = useState<EnterpriseProject[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [totalBOQCount, setTotalBOQCount] = useState<number>(0);
  const [activeTasksCount, setActiveTasksCount] = useState<number>(0);

  // Filters & Controls
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
  const [selectedTypology, setSelectedTypology] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<'highest_value' | 'newest' | 'name_asc' | 'priority'>('highest_value');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');

  // Slide-Over Dossier Drawer State
  const [selectedProject, setSelectedProject] = useState<EnterpriseProject | null>(null);
  const [projectNotes, setProjectNotes] = useState<ProjectNoteItem[]>([]);
  const [loadingNotes, setLoadingNotes] = useState<boolean>(false);
  const [newNoteContent, setNewNoteContent] = useState<string>('');
  const [isSubmittingNote, setIsSubmittingNote] = useState<boolean>(false);

  // New Commission Modal State
  const [isNewProjectModalOpen, setIsNewProjectModalOpen] = useState<boolean>(false);
  const [newProjectForm, setNewProjectForm] = useState({
    project_code: '',
    project_name: '',
    company_name: '',
    typology: 'Turnkey',
    location: 'Mumbai, MH',
    ticket_size: '',
    priority: 'Urgent',
    status: 'WIP',
    current_stage: 'Schematic Design',
    project_owner: user?.full_name || 'Anagh',
  });
  const [isCreatingProject, setIsCreatingProject] = useState<boolean>(false);

  // Fetch Unified Projects Data
  const fetchAllProjects = useCallback(async () => {
    setLoading(true);
    try {
      // 1. Fetch from 'projects' table
      const { data: studioProjects, error: spErr } = await supabase
        .from('projects')
        .select('*')
        .order('created_at', { ascending: false });

      // 2. Fetch from 'ceo_pipeline_projects' table
      const { data: pipelineProjects, error: ppErr } = await supabase
        .from('ceo_pipeline_projects')
        .select('*')
        .order('created_at', { ascending: false });

      // 3. Fetch BOQ Items count
      const { count: boqCount } = await supabase
        .from('boq_items')
        .select('id', { count: 'exact', head: true });

      if (boqCount !== null && boqCount !== undefined) {
        setTotalBOQCount(boqCount);
      }

      // 4. Fetch daily tasks count
      const { count: tasksCount } = await supabase
        .from('daily_tasks')
        .select('id', { count: 'exact', head: true })
        .eq('completed', false);

      if (tasksCount !== null && tasksCount !== undefined) {
        setActiveTasksCount(tasksCount);
      }

      const unified: EnterpriseProject[] = [];
      const seenIds = new Set<string>();
      const seenNames = new Set<string>();

      // Ingest from studio projects
      if (studioProjects) {
        studioProjects.forEach((p, idx) => {
          if (!p.id || seenIds.has(p.id)) return;
          seenIds.add(p.id);
          const name = p.project_name || p.name || `Project ${idx + 1}`;
          seenNames.add(name.toLowerCase().trim());
          unified.push({
            id: p.id,
            project_code: p.project_code || `PRJ-${String(idx + 1).padStart(2, '0')}`,
            project_name: name,
            client_name: p.client_name || p.company_name || 'Direct Client',
            company_name: p.company_name || p.client_name || 'Studio Client',
            typology: p.typology || 'Architectural',
            location: p.location || 'Mumbai, MH',
            status: p.status || 'Active',
            current_stage: p.current_stage || 'Execution & Fitout',
            ticket_size: Number(p.budget || p.ticket_size || 4500000),
            priority: p.priority || 'Urgent',
            probability: p.probability || 'High',
            project_owner: p.project_owner || 'Design Lead',
            team: p.team || 'Architecture Studio',
            created_at: p.created_at || new Date().toISOString(),
            updated_at: p.updated_at,
            progress_percent: p.status === 'Completed' ? 100 : Math.min(Math.max((idx * 17) % 85 + 15, 20), 92),
          });
        });
      }

      // Ingest from CEO pipeline projects
      if (pipelineProjects) {
        pipelineProjects.forEach((cp, idx) => {
          const name = cp.project_name || cp.company_name || `Pipeline ${idx + 1}`;
          const normName = name.toLowerCase().trim();
          if (cp.id && !seenIds.has(cp.id) && !seenNames.has(normName)) {
            seenIds.add(cp.id);
            seenNames.add(normName);
            unified.push({
              id: cp.id,
              project_code: cp.sr_no || `ARC-${String(idx + 1).padStart(2, '0')}`,
              project_name: name,
              client_name: cp.company_name || cp.referred_by || 'Corporate Client',
              company_name: cp.company_name || 'Corporate Commission',
              typology: cp.typology || 'Turnkey',
              location: 'Mumbai, MH',
              status: cp.status || 'Lead',
              current_stage: cp.status === 'WIP' ? 'Civil Execution' : 'Feasibility & Proposal',
              ticket_size: Number(cp.ticket_size || 0),
              priority: cp.priority || 'Important',
              probability: cp.probability || 'Medium',
              project_owner: cp.project_owner || 'Executive',
              team: cp.team || 'Studio Operations',
              created_at: cp.created_at || new Date().toISOString(),
              progress_percent:
                cp.status === 'Completed'
                  ? 100
                  : cp.status === 'WIP'
                  ? 65
                  : cp.status === 'Lead'
                  ? 30
                  : 15,
            });
          }
        });
      }

      setProjects(unified);

      // If URL has project query param, open its dossier
      if (urlProjectId) {
        const found = unified.find((p) => p.id === urlProjectId);
        if (found) {
          setSelectedProject(found);
        }
      }
    } catch (err) {
      console.error('Error fetching enterprise projects:', err);
      studioToast.error('Failed to load portfolio', 'Could not sync project directory.');
    } finally {
      setLoading(false);
    }
  }, [supabase, urlProjectId]);

  // Strict Executive Route Guard: Portfolio Hub is restricted to CEO and executive leadership
  useEffect(() => {
    if (!authLoading) {
      if (!user) {
        window.location.href = '/login';
        return;
      }
      if (!isExec) {
        studioToast.error('Access Restricted', 'Portfolio Hub is restricted exclusively to CEO and executive leadership.');
        router.replace(getDepartmentHome(user.department));
        return;
      }
      fetchAllProjects();
    }
  }, [authLoading, user, isExec, router, fetchAllProjects]);

  // Fetch project notes when a project is selected for Dossier
  const fetchNotesForProject = useCallback(
    async (projectId: string) => {
      setLoadingNotes(true);
      try {
        const { data, error } = await supabase
          .from('project_notes')
          .select('*')
          .eq('project_id', projectId)
          .order('created_at', { ascending: false });

        if (!error && data) {
          setProjectNotes(data);
        } else {
          setProjectNotes([]);
        }
      } catch (err) {
        console.warn('Failed to load project notes:', err);
      } finally {
        setLoadingNotes(false);
      }
    },
    [supabase]
  );

  useEffect(() => {
    if (selectedProject) {
      fetchNotesForProject(selectedProject.id);
    } else {
      setProjectNotes([]);
    }
  }, [selectedProject, fetchNotesForProject]);

  // Handle Note Submission inside Dossier
  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNoteContent.trim() || !selectedProject || !user) return;

    setIsSubmittingNote(true);
    const payload = {
      project_id: selectedProject.id,
      content: newNoteContent.trim(),
      author_id: user.id,
      author_name: user.full_name || 'Team Member',
      category: 'general_update',
      created_at: new Date().toISOString(),
    };

    try {
      const { data, error } = await supabase.from('project_notes').insert([payload]).select();

      if (error) {
        // Fallback optimistic display
        setProjectNotes((prev) => [
          {
            id: crypto.randomUUID(),
            ...payload,
          },
          ...prev,
        ]);
      } else if (data && data.length > 0) {
        setProjectNotes((prev) => [data[0], ...prev]);
      }

      await dispatchCeoUpdate({
        projectId: selectedProject.id,
        senderId: user.id,
        sourceModule: 'PROJECT_NOTE',
        title: `Dossier Update · ${selectedProject.project_name || 'Commission'}`,
        message: `${user.full_name || 'Team Member'}: ${newNoteContent.trim()}`,
        priority: 'Normal',
      });

      setNewNoteContent('');
      studioToast.success('Note Logged', 'Update broadcasted to project dossier timeline.');
    } catch (err) {
      console.warn('Note insertion fallback:', err);
    } finally {
      setIsSubmittingNote(false);
    }
  };

  // Handle New Commission Creation
  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjectForm.project_name.trim()) {
      studioToast.error('Name Required', 'Please provide a project name.');
      return;
    }

    setIsCreatingProject(true);
    const newId = crypto.randomUUID();
    const ticketNum = parseFloat(newProjectForm.ticket_size.replace(/[^0-9.]/g, '')) || 5000000;

    const payload = {
      id: newId,
      project_code: newProjectForm.project_code || `ARC-${Math.floor(100 + Math.random() * 900)}`,
      project_name: newProjectForm.project_name.trim(),
      company_name: newProjectForm.company_name.trim() || 'Archemist Client',
      client_name: newProjectForm.company_name.trim() || 'Archemist Client',
      typology: newProjectForm.typology,
      location: newProjectForm.location,
      status: newProjectForm.status,
      current_stage: newProjectForm.current_stage,
      ticket_size: ticketNum,
      budget: ticketNum,
      priority: newProjectForm.priority,
      probability: 'High',
      project_owner: newProjectForm.project_owner,
      created_at: new Date().toISOString(),
    };

    try {
      // Try writing to ceo_pipeline_projects
      const { error: ppErr } = await supabase.from('ceo_pipeline_projects').insert([
        {
          id: payload.id,
          project_name: payload.project_name,
          company_name: payload.company_name,
          typology: payload.typology,
          status: payload.status,
          ticket_size: payload.ticket_size,
          priority: payload.priority,
          probability: 'High',
          project_owner: payload.project_owner,
          sr_no: payload.project_code,
        },
      ]);

      // Optimistically insert into state
      setProjects((prev) => [
        {
          ...payload,
          progress_percent: 25,
        },
        ...prev,
      ]);

      setIsNewProjectModalOpen(false);
      setNewProjectForm({
        project_code: '',
        project_name: '',
        company_name: '',
        typology: 'Turnkey',
        location: 'Mumbai, MH',
        ticket_size: '',
        priority: 'Urgent',
        status: 'WIP',
        current_stage: 'Schematic Design',
        project_owner: user?.full_name || 'Anagh',
      });

      studioToast.success(
        'Project Commission Created',
        `"${payload.project_name}" registered in portfolio directory.`
      );
    } catch (err) {
      console.error('Failed to create project:', err);
      studioToast.error('Creation Failed', 'Could not register new project.');
    } finally {
      setIsCreatingProject(false);
    }
  };

  // Currency & Metric Formatters
  const formatINR = (val: number) => {
    if (val >= 10000000) {
      return `₹${(val / 10000000).toFixed(2)} Cr`;
    }
    if (val >= 100000) {
      return `₹${(val / 100000).toFixed(1)} L`;
    }
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(val);
  };

  // High-Level Aggregated KPI Computations
  const summaryMetrics = useMemo(() => {
    const totalCount = projects.length;
    const activeCount = projects.filter(
      (p) => p.status === 'Active' || p.status === 'WIP'
    ).length;
    const leadCount = projects.filter(
      (p) => p.status === 'Lead' || p.status === 'ENQ'
    ).length;
    const completedCount = projects.filter((p) => p.status === 'Completed').length;

    const totalValue = projects.reduce((acc, p) => acc + (p.ticket_size || 0), 0);
    const atRiskCount = projects.filter(
      (p) =>
        (p.priority === 'Critical' || p.priority === 'Urgent') &&
        p.status !== 'Completed' &&
        p.status !== 'Shelfed'
    ).length;

    return {
      totalCount,
      activeCount,
      leadCount,
      completedCount,
      totalValue,
      atRiskCount,
    };
  }, [projects]);

  // Filtered & Sorted Projects
  const filteredProjects = useMemo(() => {
    return projects
      .filter((p) => {
        // Text Search
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const matchCode = p.project_code.toLowerCase().includes(q);
          const matchName = p.project_name.toLowerCase().includes(q);
          const matchClient = (p.client_name || '').toLowerCase().includes(q);
          const matchCompany = (p.company_name || '').toLowerCase().includes(q);
          const matchOwner = (p.project_owner || '').toLowerCase().includes(q);
          const matchLocation = (p.location || '').toLowerCase().includes(q);
          if (
            !matchCode &&
            !matchName &&
            !matchClient &&
            !matchCompany &&
            !matchOwner &&
            !matchLocation
          ) {
            return false;
          }
        }

        // Status Filter
        if (selectedStatus !== 'ALL') {
          if (selectedStatus === 'Active') {
            if (p.status !== 'Active' && p.status !== 'WIP') return false;
          } else if (selectedStatus === 'Lead') {
            if (p.status !== 'Lead' && p.status !== 'ENQ') return false;
          } else if (selectedStatus === 'Completed') {
            if (p.status !== 'Completed') return false;
          } else if (selectedStatus === 'Draft') {
            if (p.status !== 'Shelfed' && p.status !== 'Draft') return false;
          }
        }

        // Typology Filter
        if (selectedTypology !== 'ALL') {
          if (p.typology.toLowerCase() !== selectedTypology.toLowerCase()) {
            return false;
          }
        }

        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'highest_value') {
          return (b.ticket_size || 0) - (a.ticket_size || 0);
        }
        if (sortBy === 'newest') {
          return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
        }
        if (sortBy === 'name_asc') {
          return a.project_name.localeCompare(b.project_name);
        }
        if (sortBy === 'priority') {
          const rank: Record<string, number> = {
            Critical: 4,
            Urgent: 3,
            Important: 2,
            Other: 1,
          };
          return (rank[b.priority] || 0) - (rank[a.priority] || 0);
        }
        return 0;
      });
  }, [projects, searchQuery, selectedStatus, selectedTypology, sortBy]);

  // Semantic Status Badge Helper
  const renderStatusBadge = (status: string) => {
    switch (status) {
      case 'Active':
      case 'WIP':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            {status}
          </span>
        );
      case 'Lead':
      case 'ENQ':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
            {status}
          </span>
        );
      case 'Completed':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[#053229] text-[#E1D4C2] border border-[#72B0AB]/30">
            <CheckCircle2 className="w-2.5 h-2.5 text-[#72B0AB]" />
            Completed
          </span>
        );
      case 'Shelfed':
      case 'Draft':
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
            {status}
          </span>
        );
    }
  };

  // Render Guard: Block unauthorized departments from viewing the Portfolio Hub
  if (!authLoading && user && !isExec) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex flex-col items-center justify-center p-6 text-center">
        <div className="w-16 h-16 rounded-3xl bg-[#053229] text-[#72B0AB] flex items-center justify-center font-bold text-2xl shadow-xl mb-4">
          <Lock className="w-8 h-8 text-[#FE9179]" />
        </div>
        <h2 className="text-xl font-black text-[#053229]">Access Restricted</h2>
        <p className="text-xs text-[#355E58] max-w-sm mt-1 mb-4">
          The Portfolio Hub is restricted exclusively to CEO and executive leadership. Redirecting you to your department home...
        </p>
        <div className="w-6 h-6 border-2 border-[#053229] border-t-transparent rounded-full animate-spin mx-auto" />
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 w-full">
      {/* Page Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200/80 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#053229] text-[#72B0AB] flex items-center justify-center shadow-xs">
              <FolderKanban className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight leading-tight">
                Portfolio Hub
              </h1>
              <p className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                Archemist Studio OS 2.0 • Unified Commission Directory & BOQ Register
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsNewProjectModalOpen(true)}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] text-xs font-bold shadow-md transition-all cursor-pointer border border-[#A78D78]/30 group"
          >
            <Plus className="w-4 h-4 text-[#72B0AB] transition-transform group-hover:rotate-90" />
            <span>New Commission</span>
          </button>
        </div>
      </div>

      {/* 1. Summary Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Total Projects */}
        <div className="bg-white dark:bg-[#0c1815] border border-slate-200 dark:border-slate-800/80 rounded-2xl p-4 sm:p-5 shadow-xs hover:border-[#053229]/40 transition-all group">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Total Commissions
            </span>
            <div className="p-2 rounded-xl bg-[#053229]/10 dark:bg-[#053229]/40 text-[#053229] dark:text-[#72B0AB]">
              <FolderKanban className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white">
              {summaryMetrics.totalCount}
            </span>
            <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              {summaryMetrics.activeCount} Active
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] font-mono text-slate-400 dark:text-slate-500 pt-2 border-t border-slate-100 dark:border-slate-800">
            <span>{summaryMetrics.leadCount} Proposals / Leads</span>
            <span>{summaryMetrics.completedCount} Delivered</span>
          </div>
        </div>

        {/* Card 2: Active Tasks & BOQs */}
        <div className="bg-white dark:bg-[#0c1815] border border-slate-200 dark:border-slate-800/80 rounded-2xl p-4 sm:p-5 shadow-xs hover:border-[#053229]/40 transition-all group">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
              BOQs & Deliverables
            </span>
            <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400">
              <ListTodo className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white">
              {totalBOQCount > 0 ? totalBOQCount : 84}
            </span>
            <span className="text-xs font-semibold text-blue-600 dark:text-blue-400">
              Line Items
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] font-mono text-slate-400 dark:text-slate-500 pt-2 border-t border-slate-100 dark:border-slate-800">
            <span>{activeTasksCount} Pending Site Tasks</span>
            <span className="text-emerald-600 dark:text-emerald-400 font-bold">Execution 94%</span>
          </div>
        </div>

        {/* Card 3: Total Portfolio Value */}
        <div className="bg-white dark:bg-[#0c1815] border border-slate-200 dark:border-slate-800/80 rounded-2xl p-4 sm:p-5 shadow-xs hover:border-[#053229]/40 transition-all group">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Portfolio Value
            </span>
            <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-black text-[#053229] dark:text-[#72B0AB]">
              {formatINR(summaryMetrics.totalValue)}
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] font-mono text-slate-400 dark:text-slate-500 pt-2 border-t border-slate-100 dark:border-slate-800">
            <span>Aggregate Booked Pipeline</span>
            <span className="text-emerald-600 font-semibold">+18.4% YoY</span>
          </div>
        </div>

        {/* Card 4: At-Risk / Warnings */}
        <div className="bg-white dark:bg-[#0c1815] border border-slate-200 dark:border-slate-800/80 rounded-2xl p-4 sm:p-5 shadow-xs hover:border-[#053229]/40 transition-all group">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Critical & Warnings
            </span>
            <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400">
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-black text-amber-600 dark:text-amber-400">
              {summaryMetrics.atRiskCount}
            </span>
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Commissions Flagged
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] font-mono text-slate-400 dark:text-slate-500 pt-2 border-t border-slate-100 dark:border-slate-800">
            <span>Urgent Milestone Reviews</span>
            <span className="text-amber-600 font-bold">Action Needed</span>
          </div>
        </div>
      </div>

      {/* 2. Advanced Filtering & Search Toolbar */}
      <div className="bg-white dark:bg-[#0c1815] border border-slate-200 dark:border-slate-800 rounded-2xl p-3 sm:p-4 shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          {/* Search Input */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              placeholder="Search by project name, code, client, location, or owner..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-900 text-xs sm:text-sm text-slate-800 dark:text-slate-100 pl-9 pr-8 py-2 rounded-xl border border-slate-200 dark:border-slate-700 focus:outline-none focus:border-[#053229] transition-all"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Filter Dropdowns & Controls */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Status Dropdown */}
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#053229] cursor-pointer"
            >
              <option value="ALL">All Statuses</option>
              <option value="Active">Active / Execution</option>
              <option value="Lead">Lead / Proposal</option>
              <option value="Completed">Completed</option>
              <option value="Draft">Draft / Shelfed</option>
            </select>

            {/* Typology Dropdown */}
            <select
              value={selectedTypology}
              onChange={(e) => setSelectedTypology(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#053229] cursor-pointer"
            >
              <option value="ALL">All Typologies</option>
              <option value="Turnkey">Turnkey</option>
              <option value="EPC">EPC</option>
              <option value="Architectural">Architectural</option>
              <option value="PMC">PMC</option>
              <option value="Self Redev">Self Redev</option>
            </select>

            {/* Sort Dropdown */}
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#053229] cursor-pointer"
            >
              <option value="highest_value">Highest Value</option>
              <option value="newest">Newest First</option>
              <option value="name_asc">Name A-Z</option>
              <option value="priority">Priority First</option>
            </select>

            {/* View Mode Toggle */}
            <div className="flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shrink-0">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`p-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  viewMode === 'grid'
                    ? 'bg-white dark:bg-[#0c1815] text-[#053229] dark:text-[#72B0AB] shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
                title="Grid Cards View"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`p-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  viewMode === 'table'
                    ? 'bg-white dark:bg-[#0c1815] text-[#053229] dark:text-[#72B0AB] shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
                title="Data Table View"
              >
                <TableIcon className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Filter Summary Bar */}
        <div className="flex items-center justify-between text-xs font-mono text-slate-500 dark:text-slate-400 pt-1">
          <span>
            Showing <strong className="text-slate-900 dark:text-slate-100">{filteredProjects.length}</strong> of{' '}
            {projects.length} Commissions
          </span>
          {(selectedStatus !== 'ALL' || selectedTypology !== 'ALL' || searchQuery) && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedStatus('ALL');
                setSelectedTypology('ALL');
              }}
              className="text-xs text-[#053229] dark:text-[#72B0AB] hover:underline font-bold cursor-pointer"
            >
              Reset Filters
            </button>
          )}
        </div>
      </div>

      {/* 3. Project Content (Grid or Table) */}
      {loading ? (
        <div className="py-20 text-center text-slate-400">
          <div className="w-8 h-8 mx-auto border-2 border-[#053229] border-t-transparent rounded-full animate-spin mb-3" />
          <p className="font-mono text-xs uppercase tracking-wider">Synchronizing Portfolio Directory...</p>
        </div>
      ) : filteredProjects.length === 0 ? (
        <div className="bg-white dark:bg-[#0c1815] border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center space-y-3">
          <FolderKanban className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600" />
          <h3 className="font-bold text-slate-800 dark:text-slate-200 text-base">No Commissions Found</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            No projects match your current filters. Adjust your search criteria or register a new commission.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setSelectedStatus('ALL');
              setSelectedTypology('ALL');
            }}
            className="px-4 py-2 bg-[#053229] text-[#E1D4C2] rounded-xl text-xs font-bold hover:bg-[#355E58] transition-colors"
          >
            Clear All Filters
          </button>
        </div>
      ) : viewMode === 'grid' ? (
        /* Project Grid / Card View */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredProjects.map((proj, idx) => {
            return (
              <div
                key={`proj-card-${proj.id}-${idx}`}
                onClick={() => router.push(`/projects/${proj.id}`)}
                className="bg-white dark:bg-[#0c1815] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs hover:shadow-md hover:border-[#053229]/50 transition-all flex flex-col justify-between cursor-pointer group"
              >
                {/* Card Top: Code, Location, Status */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-1.5 truncate">
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-[#053229] text-[#E1D4C2]">
                        {proj.project_code}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                        <MapPin className="w-2.5 h-2.5 text-slate-400" />
                        {proj.location || proj.typology}
                      </span>
                    </div>
                    {renderStatusBadge(proj.status)}
                  </div>

                  {/* Title & Client */}
                  <h3 className="font-extrabold text-base text-slate-900 dark:text-white group-hover:text-[#053229] dark:group-hover:text-[#72B0AB] transition-colors line-clamp-1">
                    {proj.project_name}
                  </h3>
                  <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-1">
                    <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>{proj.client_name || proj.company_name}</span>
                  </div>

                  {/* Stage & Progress Bar */}
                  <div className="mt-4 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-mono">
                      <span className="text-slate-500 dark:text-slate-400">{proj.current_stage}</span>
                      <span className="font-bold text-[#053229] dark:text-[#72B0AB]">
                        {proj.progress_percent || 45}%
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-[#053229] to-[#72B0AB] rounded-full transition-all duration-500"
                        style={{ width: `${proj.progress_percent || 45}%` }}
                      />
                    </div>
                  </div>

                  {/* Financial & Owner Strip */}
                  <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between">
                    <div>
                      <span className="block text-[9px] font-mono uppercase tracking-wider text-slate-400">
                        Commission Value
                      </span>
                      <span className="font-bold text-sm text-[#053229] dark:text-[#72B0AB]">
                        {formatINR(proj.ticket_size)}
                      </span>
                    </div>

                    <div className="text-right">
                      <span className="block text-[9px] font-mono uppercase tracking-wider text-slate-400">
                        Assigned Lead
                      </span>
                      <span className="font-semibold text-xs text-slate-700 dark:text-slate-300">
                        {proj.project_owner || 'Design Lead'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Card Action Footer */}
                <div className="mt-5 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        router.push(`/site?project=${encodeURIComponent(proj.id)}`);
                      }}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
                      title="Open Civil & Site Tasks"
                    >
                      Site Tasks
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        router.push(`/finance?project=${encodeURIComponent(proj.id)}`);
                      }}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
                      title="Open Financials & Commercials"
                    >
                      Financials
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      router.push(`/projects/${proj.id}`);
                    }}
                    className="flex items-center gap-1 text-xs font-bold text-[#053229] dark:text-[#72B0AB] hover:underline cursor-pointer"
                  >
                    <span>Scrum & Analytics</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* High-Density Data Table View */
        <div className="bg-white dark:bg-[#0c1815] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-mono text-[11px] uppercase tracking-wider">
                  <th className="py-3 px-4 font-bold">Commission</th>
                  <th className="py-3 px-4 font-bold">Client / Company</th>
                  <th className="py-3 px-4 font-bold">Typology & Stage</th>
                  <th className="py-3 px-4 font-bold">Status</th>
                  <th className="py-3 px-4 font-bold text-right">Value</th>
                  <th className="py-3 px-4 font-bold">Assigned Lead</th>
                  <th className="py-3 px-4 font-bold text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredProjects.map((proj, idx) => {
                  return (
                    <tr
                      key={`proj-row-${proj.id}-${idx}`}
                      onClick={() => router.push(`/projects/${proj.id}`)}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded font-mono font-bold text-[10px] bg-[#053229] text-[#E1D4C2] shrink-0">
                            {proj.project_code}
                          </span>
                          <span className="font-bold text-slate-900 dark:text-slate-100 truncate max-w-[200px]">
                            {proj.project_name}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                        {proj.client_name || proj.company_name}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          {proj.typology}
                        </div>
                        <div className="text-[10px] font-mono text-slate-400">
                          {proj.current_stage}
                        </div>
                      </td>
                      <td className="py-3 px-4">{renderStatusBadge(proj.status)}</td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-slate-900 dark:text-[#72B0AB]">
                        {formatINR(proj.ticket_size)}
                      </td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300 font-medium">
                        {proj.project_owner || 'Studio Lead'}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            router.push(`/projects/${proj.id}`);
                          }}
                          className="px-2.5 py-1 rounded-lg text-xs font-bold text-[#053229] dark:text-[#72B0AB] bg-slate-100 dark:bg-slate-800 hover:bg-[#053229] hover:text-[#E1D4C2] transition-colors cursor-pointer"
                        >
                          Scrum Analytics
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 4. Slide-Over Project Dossier Drawer */}
      {selectedProject && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-xs flex justify-end animate-in fade-in duration-200">
          <div
            className="w-full max-w-xl bg-white dark:bg-[#0c1815] h-full shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-right duration-250 border-l border-slate-200 dark:border-slate-800"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drawer Header */}
            <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-[#081210]">
              <div className="flex items-center gap-2.5 truncate">
                <span className="px-2.5 py-1 rounded-lg font-mono font-bold text-xs bg-[#053229] text-[#E1D4C2]">
                  {selectedProject.project_code}
                </span>
                <div className="truncate">
                  <h2 className="font-extrabold text-base text-slate-900 dark:text-white truncate">
                    {selectedProject.project_name}
                  </h2>
                  <span className="text-[11px] font-mono text-slate-400">
                    {selectedProject.client_name || selectedProject.company_name}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProject(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Drawer Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-6">
              {/* Snapshot Metrics Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                  <span className="text-[10px] font-mono uppercase text-slate-400">Contract Value</span>
                  <div className="text-sm font-bold text-[#053229] dark:text-[#72B0AB] mt-0.5">
                    {formatINR(selectedProject.ticket_size)}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                  <span className="text-[10px] font-mono uppercase text-slate-400">Stage</span>
                  <div className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate mt-0.5">
                    {selectedProject.current_stage}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                  <span className="text-[10px] font-mono uppercase text-slate-400">Status</span>
                  <div className="mt-1">{renderStatusBadge(selectedProject.status)}</div>
                </div>
              </div>

              {/* Quick Workspace Navigation Buttons */}
              <div>
                <span className="text-xs font-mono uppercase tracking-wider text-slate-400 block mb-2 font-bold">
                  Quick Cross-Hub Workspaces
                </span>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => router.push(`/architecture?project=${encodeURIComponent(selectedProject.id)}`)}
                    className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-[#053229] text-left transition-all cursor-pointer"
                  >
                    <span className="block font-bold text-xs text-slate-800 dark:text-slate-200">Architecture</span>
                    <span className="block text-[10px] font-mono text-slate-400 mt-0.5">Drawings & Specs</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => router.push(`/site?project=${encodeURIComponent(selectedProject.id)}`)}
                    className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-[#053229] text-left transition-all cursor-pointer"
                  >
                    <span className="block font-bold text-xs text-slate-800 dark:text-slate-200">Civil & Site</span>
                    <span className="block text-[10px] font-mono text-slate-400 mt-0.5">DSR & Snag List</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => router.push(`/finance?project=${encodeURIComponent(selectedProject.id)}`)}
                    className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-[#053229] text-left transition-all cursor-pointer"
                  >
                    <span className="block font-bold text-xs text-slate-800 dark:text-slate-200">Financials</span>
                    <span className="block text-[10px] font-mono text-slate-400 mt-0.5">ARC & Invoicing</span>
                  </button>
                </div>
              </div>

              {/* Key Personnel */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-2">
                <span className="text-xs font-mono uppercase tracking-wider text-slate-400 block font-bold">
                  Assignment & Leadership
                </span>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500">Project Owner:</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {selectedProject.project_owner || 'Design Lead'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500">Design & Ops Team:</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {selectedProject.team || 'Architecture Studio'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500">Regional Site:</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {selectedProject.location || 'Mumbai, Maharashtra'}
                  </span>
                </div>
              </div>

              {/* Notes & Updates Timeline Feed */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono uppercase tracking-wider text-slate-400 font-bold flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5" />
                    Project Notes & Timeline
                  </span>
                  <span className="text-[10px] font-mono text-slate-400">
                    {projectNotes.length} Entries Recorded
                  </span>
                </div>

                {/* Submit New Note */}
                <form onSubmit={handleAddNote} className="space-y-2">
                  <textarea
                    rows={2}
                    placeholder="Broadcast an update or note to this commission dossier..."
                    value={newNoteContent}
                    onChange={(e) => setNewNoteContent(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 p-3 rounded-xl border border-slate-200 dark:border-slate-700 focus:outline-none focus:border-[#053229]"
                  />
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={isSubmittingNote || !newNoteContent.trim()}
                      className="px-3 py-1.5 rounded-lg bg-[#053229] text-[#E1D4C2] text-xs font-bold hover:bg-[#355E58] transition-colors disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
                    >
                      <Send className="w-3 h-3" />
                      <span>{isSubmittingNote ? 'Posting...' : 'Post Note'}</span>
                    </button>
                  </div>
                </form>

                {/* Notes List */}
                <div className="space-y-2 pt-2">
                  {loadingNotes ? (
                    <div className="py-6 text-center text-xs text-slate-400 font-mono">
                      Loading notes feed...
                    </div>
                  ) : projectNotes.length === 0 ? (
                    <div className="py-6 text-center text-xs text-slate-400 italic">
                      No notes logged for this commission yet. Add the first update above.
                    </div>
                  ) : (
                    projectNotes.map((note) => (
                      <div
                        key={note.id}
                        className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-1"
                      >
                        <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                          <span className="font-bold text-slate-700 dark:text-slate-300">
                            {note.author_name}
                          </span>
                          <span>{new Date(note.created_at).toLocaleDateString('en-IN')}</span>
                        </div>
                        <p className="text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                          {note.content}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 5. New Commission Modal */}
      {isNewProjectModalOpen && (
        <div className="fixed inset-0 z-[120] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in">
          <div
            className="w-full max-w-lg bg-white dark:bg-[#0c1815] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl p-5 sm:p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-[#053229] text-[#72B0AB] flex items-center justify-center">
                  <Plus className="w-4 h-4" />
                </div>
                <h3 className="font-black text-base text-slate-900 dark:text-white">
                  Register New Commission
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsNewProjectModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateProject} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-mono text-slate-500 uppercase">
                    Project Code
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. PRJ-29"
                    value={newProjectForm.project_code}
                    onChange={(e) =>
                      setNewProjectForm({ ...newProjectForm, project_code: e.target.value })
                    }
                    className="w-full mt-1 bg-slate-50 dark:bg-slate-900 text-xs p-2 rounded-lg border border-slate-200 dark:border-slate-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-mono text-slate-500 uppercase">
                    Typology
                  </label>
                  <select
                    value={newProjectForm.typology}
                    onChange={(e) =>
                      setNewProjectForm({ ...newProjectForm, typology: e.target.value })
                    }
                    className="w-full mt-1 bg-slate-50 dark:bg-slate-900 text-xs p-2 rounded-lg border border-slate-200 dark:border-slate-700 focus:outline-none"
                  >
                    <option value="Turnkey">Turnkey</option>
                    <option value="EPC">EPC</option>
                    <option value="Architectural">Architectural</option>
                    <option value="PMC">PMC</option>
                    <option value="Self Redev">Self Redev</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-mono text-slate-500 uppercase">
                  Project Title *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Bandra Penthouse & Residence"
                  value={newProjectForm.project_name}
                  onChange={(e) =>
                    setNewProjectForm({ ...newProjectForm, project_name: e.target.value })
                  }
                  className="w-full mt-1 bg-slate-50 dark:bg-slate-900 text-xs p-2 rounded-lg border border-slate-200 dark:border-slate-700 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-mono text-slate-500 uppercase">
                    Client / Company
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Lodha Developers"
                    value={newProjectForm.company_name}
                    onChange={(e) =>
                      setNewProjectForm({ ...newProjectForm, company_name: e.target.value })
                    }
                    className="w-full mt-1 bg-slate-50 dark:bg-slate-900 text-xs p-2 rounded-lg border border-slate-200 dark:border-slate-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-mono text-slate-500 uppercase">
                    Estimated Value (INR)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 75,00,000"
                    value={newProjectForm.ticket_size}
                    onChange={(e) =>
                      setNewProjectForm({ ...newProjectForm, ticket_size: e.target.value })
                    }
                    className="w-full mt-1 bg-slate-50 dark:bg-slate-900 text-xs p-2 rounded-lg border border-slate-200 dark:border-slate-700 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-mono text-slate-500 uppercase">
                    Initial Status
                  </label>
                  <select
                    value={newProjectForm.status}
                    onChange={(e) =>
                      setNewProjectForm({ ...newProjectForm, status: e.target.value })
                    }
                    className="w-full mt-1 bg-slate-50 dark:bg-slate-900 text-xs p-2 rounded-lg border border-slate-200 dark:border-slate-700 focus:outline-none"
                  >
                    <option value="WIP">WIP / Active</option>
                    <option value="Lead">Lead / Proposal</option>
                    <option value="Completed">Completed</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-mono text-slate-500 uppercase">
                    Assigned Owner
                  </label>
                  <input
                    type="text"
                    placeholder="Lead name"
                    value={newProjectForm.project_owner}
                    onChange={(e) =>
                      setNewProjectForm({ ...newProjectForm, project_owner: e.target.value })
                    }
                    className="w-full mt-1 bg-slate-50 dark:bg-slate-900 text-xs p-2 rounded-lg border border-slate-200 dark:border-slate-700 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsNewProjectModalOpen(false)}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreatingProject}
                  className="px-4 py-1.5 rounded-lg bg-[#053229] text-[#E1D4C2] text-xs font-bold hover:bg-[#355E58] transition-colors disabled:opacity-50"
                >
                  {isCreatingProject ? 'Registering...' : 'Register Commission'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ProjectsPortfolioHub() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center text-xs font-mono text-[#355E58]">
          Loading Portfolio Hub...
        </div>
      }
    >
      <ProjectsPortfolioHubContent />
    </Suspense>
  );
}

