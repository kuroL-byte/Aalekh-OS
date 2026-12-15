'use client';

import { useState, useMemo, useRef } from 'react';
import {
  Upload,
  Home,
  RefreshCw,
  FileSpreadsheet,
  Save,
  Plus,
  TrendingUp,
  TrendingDown,
  Search,
  Building2,
  Loader2,
  IndianRupee,
  FileUp,
  Trash2,
  Calendar,
  ArrowUpDown,
} from 'lucide-react';
import ProjectBlockCard, { ProjectFinancialBarChart } from '@/components/finance/ProjectCharts';
import ProjectFinancialSnapshot from '@/components/finance/ProjectFinancialSnapshot';
import { formatCurrency } from '@/lib/finance/finance';

function parseFlexibleDateMs(val) {
  if (!val) return 0;
  const s = String(val).trim();
  if (!s) return 0;
  // DD-MM-YYYY or DD/MM/YYYY or DD-MM-YY
  const dmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const mon = Number(dmy[2]) - 1;
    let yr = Number(dmy[3]);
    if (yr < 100) yr += yr < 70 ? 2000 : 1900;
    const ms = new Date(yr, mon, day).getTime();
    return Number.isFinite(ms) ? ms : 0;
  }
  const isoDate = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoDate) {
    const ms = new Date(Number(isoDate[1]), Number(isoDate[2]) - 1, Number(isoDate[3])).getTime();
    return Number.isFinite(ms) ? ms : 0;
  }
  const ms = new Date(s).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

function matchesDatePreset(entryDateVal, updatedVal, preset, customFrom, customTo) {
  if (preset === 'all') return true;
  const rawMs = parseFlexibleDateMs(entryDateVal) || parseFlexibleDateMs(updatedVal);
  if (!rawMs) return false;
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const dayMs = 86400000;
  if (preset === 'today') return rawMs >= todayStart && rawMs < todayStart + dayMs;
  if (preset === '7d') return rawMs >= todayStart - 6 * dayMs;
  if (preset === 'month') {
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    return rawMs >= monthStart;
  }
  if (preset === 'custom') {
    const fromMs = customFrom ? parseFlexibleDateMs(customFrom) : 0;
    const toMs = customTo ? parseFlexibleDateMs(customTo) + dayMs - 1 : Infinity;
    return rawMs >= fromMs && rawMs <= toMs;
  }
  return true;
}

/**
 * @param {{
 *   projectExcelInputRef: any,
 *   handleProjectsExcelUpload: (e: any) => void,
 *   handleReloadDefaultWorkbooks?: () => void,
 *   isLoadingExcel?: boolean,
 *   switchTab: (tab: string) => void,
 *   projectsList: any[],
 *   selectedProjectId?: string | null,
 *   onSelectProjectId?: (id: string) => void,
 *   projectInvoices?: any[],
 *   projectExpenses?: any[],
 *   onSaveProjectBudget?: (project: any, budgetPayload: { total_sanctioned_budget: number, allocated_material_budget: number, allocated_labour_budget: number }) => Promise<void>,
 *   onUploadProjectSpecificExcel?: (project: any, file: File, sheetKind: 'income' | 'expense') => Promise<void>,
 *   onUploadProjectUnifiedExcel?: (project: any, file: File) => Promise<void>,
 *   onDeleteProjectExcel?: (project: any, sheetKind: 'income' | 'expense') => Promise<void>,
 *   importedExcelCount?: number,
 *   onClearImportedWorkbooks?: () => void,
 *   onLogInvoice?: (project: any, invoicePayload: any) => Promise<void>,
 *   onToggleInvoiceStatus?: (inv: any) => Promise<void>,
 *   onDeleteInvoice?: (inv: any) => Promise<void>,
 *   onLogExpense?: (project: any, expensePayload: any) => Promise<void>,
 *   onToggleExpenseStatus?: (exp: any) => Promise<void>,
 *   onDeleteExpense?: (exp: any) => Promise<void>,
 * }} props
 */
export default function ProjectsView({
  projectExcelInputRef,
  handleProjectsExcelUpload,
  handleReloadDefaultWorkbooks,
  isLoadingExcel = false,
  switchTab,
  projectsList = [],
  selectedProjectId = null,
  onSelectProjectId,
  projectInvoices = [],
  projectExpenses = [],
  onSaveProjectBudget,
  onUploadProjectSpecificExcel,
  onUploadProjectUnifiedExcel,
  onDeleteProjectExcel,
  importedExcelCount = 0,
  onClearImportedWorkbooks,
  onLogInvoice,
  onToggleInvoiceStatus,
  onDeleteInvoice,
  onLogExpense,
  onToggleExpenseStatus,
  onDeleteExpense,
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [projectDateFilter, setProjectDateFilter] = useState('active'); // 'active' | 'latest' | 'today' | '7d'
  const unifiedFileRef = useRef(null);

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = projectsList;
    if (q) {
      list = list.filter(
        (p) =>
          (p.name || '').toLowerCase().includes(q) ||
          (p.code || '').toLowerCase().includes(q) ||
          (p.company_name || '').toLowerCase().includes(q)
      );
    }
    if (projectDateFilter === 'today') {
      list = list.filter((p) => matchesDatePreset(p.latestUpdatedAt, p.latestUpdatedAt, 'today', '', ''));
    } else if (projectDateFilter === '7d') {
      list = list.filter((p) => matchesDatePreset(p.latestUpdatedAt, p.latestUpdatedAt, '7d', '', ''));
    }
    if (projectDateFilter === 'latest' || projectDateFilter === 'today' || projectDateFilter === '7d') {
      list = [...list].sort(
        (a, b) => parseFlexibleDateMs(b.latestUpdatedAt) - parseFlexibleDateMs(a.latestUpdatedAt)
      );
    }
    return list;
  }, [projectsList, searchQuery, projectDateFilter]);

  const activeProject = useMemo(() => {
    if (!projectsList || projectsList.length === 0) return null;
    if (selectedProjectId) {
      const exact = projectsList.find(
        (p) =>
          p.id === selectedProjectId ||
          (p.supabase_project_id && p.supabase_project_id === selectedProjectId) ||
          (p.pipeline_id && p.pipeline_id === selectedProjectId)
      );
      if (exact) return exact;
    }
    return projectsList[0];
  }, [projectsList, selectedProjectId]);

  // Per-project budget draft state (falls back dynamically to activeProject values without useEffect setState)
  const [budgetDrafts, setBudgetDrafts] = useState({});
  const [savingBudget, setSavingBudget] = useState(false);

  const activeBudgetKey = activeProject?.id || 'default';
  const activeDraft = budgetDrafts[activeBudgetKey];
  const budgetForm = {
    total_sanctioned_budget:
      activeDraft?.total_sanctioned_budget ??
      String(activeProject?.total_sanctioned_budget ?? activeProject?.ticket_size ?? 0),
    allocated_material_budget:
      activeDraft?.allocated_material_budget ?? String(activeProject?.allocated_material_budget ?? 0),
    allocated_labour_budget:
      activeDraft?.allocated_labour_budget ?? String(activeProject?.allocated_labour_budget ?? 0),
  };

  const setBudgetForm = (nextValues) => {
    setBudgetDrafts((prev) => ({
      ...prev,
      [activeBudgetKey]: nextValues,
    }));
  };

  // Income & Expense quick forms + Date / Latest Updated filters
  const [activeLedgerTab, setActiveLedgerTab] = useState('invoices');
  const [ledgerSort, setLedgerSort] = useState('latest'); // 'latest' | 'date_desc' | 'date_asc'
  const [ledgerDatePreset, setLedgerDatePreset] = useState('all'); // 'all' | 'today' | '7d' | 'month' | 'custom'
  const [ledgerDateFrom, setLedgerDateFrom] = useState('');
  const [ledgerDateTo, setLedgerDateTo] = useState('');
  const [excelKindFilter, setExcelKindFilter] = useState('ALL'); // 'ALL' | 'Expense' | 'Income'
  const [showBudgetAlloc, setShowBudgetAlloc] = useState(false);
  const [showInvoiceForm, setShowInvoiceForm] = useState(false);
  const [showExpenseForm, setShowExpenseForm] = useState(false);
  const [savingLedger, setSavingLedger] = useState(false);

  const calcGstTotals = (baseRaw, gstPctRaw) => {
    const base = Math.max(0, Number(baseRaw) || 0);
    const pct = Math.max(0, Number(gstPctRaw) || 0);
    const gst = Number(((base * pct) / 100).toFixed(2));
    const total = Number((base + gst).toFixed(2));
    return { base, pct, gst, total };
  };

  const [invoiceForm, setInvoiceForm] = useState({
    invoice_number: '',
    client_name: '',
    amount: '',
    gst_percentage: '18',
    status: 'Pending',
    invoice_date: new Date().toISOString().slice(0, 10),
    notes: '',
  });

  const [expenseForm, setExpenseForm] = useState({
    particular: '',
    vendor_name: '',
    category: 'Material',
    amount: '',
    gst_percentage: '18',
    tds_amount: '',
    status: 'Paid',
    expense_date: new Date().toISOString().slice(0, 10),
    remarks: '',
  });

  const activeProjectInvoices = useMemo(() => {
    if (!activeProject) return [];
    const targetIds = new Set([activeProject.id, activeProject.supabase_project_id, activeProject.pipeline_id].filter(Boolean));
    return projectInvoices.filter(
      (inv) =>
        targetIds.has(inv.project_id) ||
        (inv.project_name && activeProject.name && inv.project_name.toLowerCase() === activeProject.name.toLowerCase())
    );
  }, [activeProject, projectInvoices]);

  const activeProjectExpenses = useMemo(() => {
    if (!activeProject) return [];
    const targetIds = new Set([activeProject.id, activeProject.supabase_project_id, activeProject.pipeline_id].filter(Boolean));
    return projectExpenses.filter(
      (exp) =>
        targetIds.has(exp.project_id) ||
        (exp.project_name && activeProject.name && exp.project_name.toLowerCase() === activeProject.name.toLowerCase())
    );
  }, [activeProject, projectExpenses]);

  const filteredSortedInvoices = useMemo(() => {
    const filtered = activeProjectInvoices.filter((inv) =>
      matchesDatePreset(
        inv.invoice_date || inv.due_date,
        inv.paid_at || inv.created_at,
        ledgerDatePreset,
        ledgerDateFrom,
        ledgerDateTo
      )
    );
    return [...filtered].sort((a, b) => {
      if (ledgerSort === 'latest') {
        const aTs = parseFlexibleDateMs(a.paid_at || a.created_at || a.invoice_date);
        const bTs = parseFlexibleDateMs(b.paid_at || b.created_at || b.invoice_date);
        return bTs - aTs;
      }
      const aDate = parseFlexibleDateMs(a.invoice_date || a.due_date || a.created_at);
      const bDate = parseFlexibleDateMs(b.invoice_date || b.due_date || b.created_at);
      return ledgerSort === 'date_asc' ? aDate - bDate : bDate - aDate;
    });
  }, [activeProjectInvoices, ledgerDatePreset, ledgerDateFrom, ledgerDateTo, ledgerSort]);

  const filteredSortedExpenses = useMemo(() => {
    const filtered = activeProjectExpenses.filter((exp) =>
      matchesDatePreset(
        exp.expense_date,
        exp.created_at,
        ledgerDatePreset,
        ledgerDateFrom,
        ledgerDateTo
      )
    );
    return [...filtered].sort((a, b) => {
      if (ledgerSort === 'latest') {
        const aTs = parseFlexibleDateMs(a.created_at || a.expense_date);
        const bTs = parseFlexibleDateMs(b.created_at || b.expense_date);
        return bTs - aTs;
      }
      const aDate = parseFlexibleDateMs(a.expense_date || a.created_at);
      const bDate = parseFlexibleDateMs(b.expense_date || b.created_at);
      return ledgerSort === 'date_asc' ? aDate - bDate : bDate - aDate;
    });
  }, [activeProjectExpenses, ledgerDatePreset, ledgerDateFrom, ledgerDateTo, ledgerSort]);

  const filteredSortedExcelRows = useMemo(() => {
    if (!activeProject) return [];
    const expRows = Array.isArray(activeProject.excel_expense_data) ? activeProject.excel_expense_data : [];
    const incRows = Array.isArray(activeProject.excel_income_data) ? activeProject.excel_income_data : [];
    const combined = [
      ...expRows.map((r, i) => ({ ...r, _kind: 'Expense', _idx: i })),
      ...incRows.map((r, i) => ({ ...r, _kind: 'Income', _idx: i })),
    ].filter((r) => {
      if (excelKindFilter !== 'ALL' && r._kind !== excelKindFilter) return false;
      return matchesDatePreset(r.date, activeProject.latestUpdatedAt, ledgerDatePreset, ledgerDateFrom, ledgerDateTo);
    });
    return [...combined].sort((a, b) => {
      const aDate = parseFlexibleDateMs(a.date);
      const bDate = parseFlexibleDateMs(b.date);
      if (ledgerSort === 'date_asc') return aDate - bDate;
      if (bDate !== aDate) return bDate - aDate;
      return (b._idx || 0) - (a._idx || 0);
    });
  }, [activeProject, excelKindFilter, ledgerDatePreset, ledgerDateFrom, ledgerDateTo, ledgerSort]);

  const handleBudgetSubmit = async (e) => {
    e.preventDefault();
    if (!activeProject || !onSaveProjectBudget) return;
    setSavingBudget(true);
    try {
      await onSaveProjectBudget(activeProject, {
        total_sanctioned_budget: Number(budgetForm.total_sanctioned_budget) || 0,
        allocated_material_budget: Number(budgetForm.allocated_material_budget) || 0,
        allocated_labour_budget: Number(budgetForm.allocated_labour_budget) || 0,
      });
    } finally {
      setSavingBudget(false);
    }
  };

  const handleInvoiceSubmit = async (e) => {
    e.preventDefault();
    if (!activeProject || !onLogInvoice) return;
    setSavingLedger(true);
    try {
      const { base, pct, gst, total } = calcGstTotals(invoiceForm.amount, invoiceForm.gst_percentage);
      await onLogInvoice(activeProject, {
        ...invoiceForm,
        client_name: invoiceForm.client_name || activeProject.company_name || activeProject.client_name || activeProject.name || '',
        base_amount: base,
        amount: base,
        gst_percentage: pct,
        gst_amount: gst,
        total_amount: total,
      });
      setInvoiceForm({
        invoice_number: '',
        client_name: activeProject.company_name || activeProject.name || '',
        amount: '',
        gst_percentage: '18',
        status: 'Pending',
        invoice_date: new Date().toISOString().slice(0, 10),
        notes: '',
      });
      setShowInvoiceForm(false);
    } finally {
      setSavingLedger(false);
    }
  };

  const handleExpenseSubmit = async (e) => {
    e.preventDefault();
    if (!activeProject || !onLogExpense) return;
    setSavingLedger(true);
    try {
      const { base, pct, gst, total } = calcGstTotals(expenseForm.amount, expenseForm.gst_percentage);
      await onLogExpense(activeProject, {
        ...expenseForm,
        base_amount: base,
        gst_percentage: pct,
        gst_amount: gst,
        total_amount: total,
        amount: total,
        tds_amount: Number(expenseForm.tds_amount) || 0,
      });
      setExpenseForm({
        particular: '',
        vendor_name: '',
        category: 'Material',
        amount: '',
        gst_percentage: '18',
        tds_amount: '',
        status: 'Paid',
        expense_date: new Date().toISOString().slice(0, 10),
        remarks: '',
      });
      setShowExpenseForm(false);
    } finally {
      setSavingLedger(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-[#A78D78]/25 dark:border-slate-800 gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <span className="px-2.5 py-0.5 text-xs font-mono font-bold rounded-md bg-[#053229] text-[#E1D4C2] border border-[#72B0AB]/30">
              Module 2
            </span>
            <h2 className="text-xl sm:text-2xl font-bold text-[#053229] dark:text-white tracking-tight">
              Projects Financial Control &amp; Ledgers
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-[#355E58] dark:text-slate-400 mt-1">
            Live synced with CEO Dashboard projects, income &amp; expense ledgers.
          </p>
        </div>

        <div className="flex items-center flex-wrap gap-2">
          <input
            type="file"
            ref={projectExcelInputRef}
            onChange={handleProjectsExcelUpload}
            accept=".xlsx,.xls,.csv"
            className="hidden"
          />
          {handleReloadDefaultWorkbooks && (
            <button
              type="button"
              onClick={handleReloadDefaultWorkbooks}
              disabled={isLoadingExcel}
              className="px-3 py-2 text-xs font-semibold rounded-xl border border-[#A78D78]/30 bg-white dark:bg-slate-800 hover:bg-[#FAF8F5] text-[#053229] dark:text-slate-200 flex items-center gap-1.5 transition shadow-sm cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#72B0AB] ${isLoadingExcel ? 'animate-spin' : ''}`} />
              <span>Sync All Sources</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => projectExcelInputRef.current?.click()}
            className="px-3.5 py-2 text-xs font-semibold rounded-xl text-[#E1D4C2] bg-[#053229] hover:bg-[#355E58] flex items-center gap-1.5 transition shadow-sm cursor-pointer"
          >
            <Upload className="w-4 h-4 text-[#72B0AB]" />
            <span>Import Multi-Project Sheet</span>
          </button>
          {importedExcelCount > 0 && onClearImportedWorkbooks && (
            <button
              type="button"
              onClick={onClearImportedWorkbooks}
              className="px-3 py-2 text-xs font-semibold rounded-xl border border-rose-300 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/30 hover:bg-rose-100 text-rose-700 dark:text-rose-300 flex items-center gap-1.5 transition cursor-pointer"
              title="Delete imported multi-project Excel workbook"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete Imported Excel ({importedExcelCount})</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => switchTab('home')}
            className="px-3 py-2 text-xs font-semibold rounded-xl border border-[#A78D78]/30 dark:border-slate-700 hover:bg-[#FAF8F5] dark:hover:bg-slate-800 text-[#053229] dark:text-slate-300 flex items-center gap-1.5 transition cursor-pointer"
          >
            <Home className="w-4 h-4 text-[#72B0AB]" />
            <span>Back to Hub</span>
          </button>
        </div>
      </div>

      {/* PROJECT SELECTOR BAR */}
      <div className="glass-card rounded-2xl p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-[#72B0AB]" />
            <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-[#053229] dark:text-[#E1D4C2]">
              Select Project to Manage Income &amp; Expenses ({projectsList.length} Indexed)
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-56">
              <Search className="w-3.5 h-3.5 text-[#355E58] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter projects..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-[#A78D78]/30 bg-[#FAF8F5] dark:bg-slate-800 text-[#053229] dark:text-white focus:outline-none focus:ring-1 focus:ring-[#053229]"
              />
            </div>
            <select
              value={projectDateFilter}
              onChange={(e) => setProjectDateFilter(e.target.value)}
              title="Filter or sort projects by latest updated date"
              className="px-2.5 py-1.5 text-xs font-semibold rounded-xl border border-[#A78D78]/30 bg-[#FAF8F5] dark:bg-slate-800 text-[#053229] dark:text-white focus:outline-none cursor-pointer"
            >
              <option value="active">Sort: Most Active</option>
              <option value="latest">Sort: Latest Updated</option>
              <option value="today">Updated Today</option>
              <option value="7d">Updated Last 7 Days</option>
            </select>
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {filteredProjects.map((proj) => {
            const isSelected = activeProject?.id === proj.id;
            const updatedLabel = proj.latestUpdatedAt
              ? new Date(proj.latestUpdatedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })
              : null;
            return (
              <button
                key={proj.id}
                type="button"
                onClick={() => onSelectProjectId && onSelectProjectId(proj.id)}
                className={`px-3.5 py-2 rounded-xl border text-left transition-all shrink-0 cursor-pointer min-w-[175px] ${
                  isSelected
                    ? 'bg-[#053229] text-[#E1D4C2] border-[#053229] shadow-md ring-2 ring-[#72B0AB]/40'
                    : 'bg-[#FAF8F5] dark:bg-slate-800 text-[#053229] dark:text-slate-200 border-[#A78D78]/25 hover:border-[#053229]/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-[9px] font-mono font-bold uppercase px-1.5 py-0.2 rounded ${
                    isSelected ? 'bg-[#72B0AB] text-[#053229]' : 'bg-[#053229]/10 text-[#355E58] dark:text-[#72B0AB]'
                  }`}>
                    {proj.code || 'PRJ'}
                  </span>
                  {updatedLabel ? (
                    <span className={`text-[9px] font-mono font-bold ${isSelected ? 'text-[#72B0AB]' : 'text-emerald-600 dark:text-emerald-400'}`}>
                      {updatedLabel}
                    </span>
                  ) : proj.source === 'supabase' ? (
                    <span className="text-[9px] font-mono text-emerald-500 font-bold">Live</span>
                  ) : null}
                </div>
                <div className="font-bold text-xs truncate mt-1">{proj.name}</div>
                <div className={`text-[10px] font-mono truncate ${isSelected ? 'text-[#BCDDDC]' : 'text-[#A78D78]'}`}>
                  Exp: {formatCurrency(proj.expense || 0)} &bull; Inc: {formatCurrency(proj.income || 0)}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* LIVE PROJECT FINANCIAL SNAPSHOT (Recorded Income + Committed Expenses + Pending Verification) */}
      {activeProject && (
        <ProjectFinancialSnapshot
          projectId={activeProject.supabase_project_id || activeProject.id}
          projectName={activeProject.name}
          refreshTrigger={
            projectInvoices.length +
            projectExpenses.length +
            (activeProject.excel_expense_data?.length || 0) +
            (activeProject.excel_income_data?.length || 0) +
            Math.round((activeProject.expense || 0) + (activeProject.income || 0))
          }
        />
      )}

      {/* ACTIVE PROJECT FINANCIAL WORKSPACE */}
      {activeProject && (
        <div className="glass-card-static rounded-2xl p-5 sm:p-6 space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#A78D78]/20">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-0.5 rounded-lg bg-[#053229] text-[#72B0AB] font-mono font-bold text-xs">
                  {activeProject.code || 'PRJ'}
                </span>
                <h3 className="text-lg font-black text-[#053229] dark:text-white">
                  {activeProject.name}
                </h3>
                {activeProject.company_name && (
                  <span className="text-xs font-mono text-[#355E58] dark:text-slate-400">
                    ({activeProject.company_name})
                  </span>
                )}
              </div>
              <p className="text-xs text-[#355E58] dark:text-slate-400 mt-1">
                Upload project income/expense spreadsheets and log entries with automatic GST calculation.
              </p>
            </div>

            {/* Unified Single-Document Auto-Classified Excel / CSV Uploader */}
            <div className="flex items-center flex-wrap gap-2">
              <input
                type="file"
                ref={unifiedFileRef}
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    if (onUploadProjectUnifiedExcel) {
                      await onUploadProjectUnifiedExcel(activeProject, file);
                      setActiveLedgerTab('excel-vendor');
                    } else if (onUploadProjectSpecificExcel) {
                      await onUploadProjectSpecificExcel(activeProject, file, 'expense');
                      setActiveLedgerTab('excel-vendor');
                    }
                  }
                  if (e.target) e.target.value = '';
                }}
              />

              <button
                type="button"
                onClick={() => unifiedFileRef.current?.click()}
                disabled={isLoadingExcel}
                title="Upload one .xlsx or .csv file — automatically detects Income and Expense sections"
                className="px-3.5 py-2 rounded-xl bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer transition disabled:opacity-50"
              >
                <FileUp className="w-3.5 h-3.5 text-[#72B0AB]" />
                <span>{isLoadingExcel ? 'Processing...' : 'Upload Finance Sheet (.xlsx / .csv)'}</span>
              </button>

              {Array.isArray(activeProject.excel_income_data) &&
                activeProject.excel_income_data.length > 0 &&
                onDeleteProjectExcel && (
                  <button
                    type="button"
                    disabled={isLoadingExcel}
                    onClick={() => onDeleteProjectExcel(activeProject, 'income')}
                    className="px-3 py-2 rounded-xl border border-rose-300 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition disabled:opacity-50"
                    title={`Delete uploaded Income Excel (${activeProject.excel_income_data.length} rows)`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Income ({activeProject.excel_income_data.length})</span>
                  </button>
                )}

              {Array.isArray(activeProject.excel_expense_data) &&
                activeProject.excel_expense_data.length > 0 &&
                onDeleteProjectExcel && (
                  <button
                    type="button"
                    disabled={isLoadingExcel}
                    onClick={() => onDeleteProjectExcel(activeProject, 'expense')}
                    className="px-3 py-2 rounded-xl border border-rose-300 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition disabled:opacity-50"
                    title={`Delete uploaded Expense Excel (${activeProject.excel_expense_data.length} rows)`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Expense ({activeProject.excel_expense_data.length})</span>
                  </button>
                )}
            </div>
          </div>

          {/* ACTIVE PROJECT COMMERCIAL TELEMETRY STRIP */}
          {(() => {
            const invoicedAmt = Number(activeProject.invoicedAmount ?? 0);
            const receivedAmt = Number(activeProject.receivedAmount ?? 0);
            const pendingAmt = Number(activeProject.pendingReceivable ?? 0);
            return (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-xl p-3.5 bg-[#FAF8F5] dark:bg-slate-800/60 border border-[#A78D78]/20">
                  <span className="text-[10px] font-mono uppercase text-[#355E58] dark:text-slate-400 block">
                    Total Income (Billed)
                  </span>
                  <div className="text-sm font-black font-mono text-[#053229] dark:text-white mt-1">
                    {formatCurrency(invoicedAmt)}
                  </div>
                  <span className="text-[10px] font-mono text-[#A78D78] mt-1 block">
                    {activeProjectInvoices.length} income entry(s) logged
                  </span>
                </div>

                <div className="rounded-xl p-3.5 bg-[#FAF8F5] dark:bg-slate-800/60 border border-[#A78D78]/20">
                  <span className="text-[10px] font-mono uppercase text-[#355E58] dark:text-slate-400 block">
                    Received vs Pending
                  </span>
                  <div className="text-sm font-black font-mono text-emerald-700 dark:text-emerald-400 mt-1">
                    {formatCurrency(receivedAmt)}
                  </div>
                  <span className="text-[10px] font-mono text-amber-700 dark:text-amber-400 mt-1 block">
                    Pending: {formatCurrency(pendingAmt)}
                  </span>
                </div>

                <div className="rounded-xl p-3.5 bg-[#FAF8F5] dark:bg-slate-800/60 border border-[#A78D78]/20">
                  <span className="text-[10px] font-mono uppercase text-[#355E58] dark:text-slate-400 block">
                    Total Expense {activeProject.vendorSheetSummary?.loiTotal > 0 ? '& Vendor Balances' : ''}
                  </span>
                  <div className="text-[11px] font-mono font-bold text-[#053229] dark:text-white mt-1 space-y-0.5">
                    <div>Total: {formatCurrency(activeProject.expense || 0)}</div>
                    <div>
                      Mat: {formatCurrency(activeProject.material || 0)} &bull; Lab: {formatCurrency(activeProject.labour || 0)} &bull; OH: {formatCurrency(activeProject.otherExpense || 0)}
                    </div>
                    {activeProject.vendorSheetSummary?.loiTotal > 0 && (
                      <div className="text-[10px] text-amber-700 dark:text-amber-400 pt-0.5">
                        LOI: {formatCurrency(activeProject.vendorSheetSummary.loiTotal)} &bull; PI Bal: {formatCurrency(activeProject.vendorSheetSummary.piBalTotal)}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })()}

          {/* COLLAPSIBLE SANCTIONED BUDGET BAR */}
          <div className="bg-[#FAF8F5] dark:bg-slate-800/50 border border-[#A78D78]/25 rounded-2xl p-3.5 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-3 text-[11px] font-mono text-[#355E58] dark:text-slate-400">
                <span>Uploaded Income Rows: <strong>{Array.isArray(activeProject.excel_income_data) ? activeProject.excel_income_data.length : 0}</strong></span>
                <span>Uploaded Expense Rows: <strong>{Array.isArray(activeProject.excel_expense_data) ? activeProject.excel_expense_data.length : 0}</strong></span>
              </div>
              <button
                type="button"
                onClick={() => setShowBudgetAlloc((v) => !v)}
                className="text-[11px] font-mono font-bold text-[#053229] dark:text-[#72B0AB] hover:underline cursor-pointer flex items-center gap-1"
              >
                <IndianRupee className="w-3 h-3" />
                <span>{showBudgetAlloc ? 'Hide Budget Allocations' : 'Edit Sanctioned Budget'}</span>
              </button>
            </div>

            {showBudgetAlloc && (
              <form onSubmit={handleBudgetSubmit} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end pt-2 border-t border-[#A78D78]/15">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">
                    Total Sanctioned Budget (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={budgetForm.total_sanctioned_budget}
                    onChange={(e) => setBudgetForm({ ...budgetForm, total_sanctioned_budget: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#A78D78]/30 bg-white dark:bg-slate-900 text-xs font-mono font-bold text-[#053229] dark:text-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">
                    Material Budget (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={budgetForm.allocated_material_budget}
                    onChange={(e) => setBudgetForm({ ...budgetForm, allocated_material_budget: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#A78D78]/30 bg-white dark:bg-slate-900 text-xs font-mono font-bold text-[#053229] dark:text-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">
                    Labour Budget (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={budgetForm.allocated_labour_budget}
                    onChange={(e) => setBudgetForm({ ...budgetForm, allocated_labour_budget: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#A78D78]/30 bg-white dark:bg-slate-900 text-xs font-mono font-bold text-[#053229] dark:text-white focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={savingBudget}
                  className="px-4 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {savingBudget ? <Loader2 className="w-4 h-4 animate-spin text-[#72B0AB]" /> : <Save className="w-4 h-4 text-[#72B0AB]" />}
                  <span>Save Budget</span>
                </button>
              </form>
            )}
          </div>

          {/* 2. LINKED INCOME & EXPENSE LEDGERS */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex p-1 rounded-xl skeuo-well text-xs font-bold gap-1">
                <button
                  type="button"
                  onClick={() => setActiveLedgerTab('invoices')}
                  className={`px-3 py-1.5 rounded-lg transition cursor-pointer flex items-center gap-1.5 ${
                    activeLedgerTab === 'invoices'
                      ? 'bg-[#053229] text-[#E1D4C2] dark:bg-[#10b981] dark:text-[#031410] skeuo-btn'
                      : 'text-[#355E58] dark:text-[#BCDDDC] hover:text-[#053229] dark:hover:text-white'
                  }`}
                >
                  <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Income ({activeProjectInvoices.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveLedgerTab('expenses')}
                  className={`px-3 py-1.5 rounded-lg transition cursor-pointer flex items-center gap-1.5 ${
                    activeLedgerTab === 'expenses'
                      ? 'bg-[#053229] text-[#E1D4C2] dark:bg-[#10b981] dark:text-[#031410] skeuo-btn'
                      : 'text-[#355E58] dark:text-[#BCDDDC] hover:text-[#053229] dark:hover:text-white'
                  }`}
                >
                  <TrendingDown className="w-3.5 h-3.5 text-rose-400" />
                  <span>Expense ({activeProjectExpenses.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveLedgerTab('excel-vendor')}
                  className={`px-3 py-1.5 rounded-lg transition cursor-pointer flex items-center gap-1.5 ${
                    activeLedgerTab === 'excel-vendor'
                      ? 'bg-[#053229] text-[#E1D4C2] dark:bg-[#10b981] dark:text-[#031410] skeuo-btn'
                      : 'text-[#355E58] dark:text-[#BCDDDC] hover:text-[#053229] dark:hover:text-white'
                  }`}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-sky-400" />
                  <span>
                    Uploaded Excel (
                    {(activeProject.excel_expense_data?.length || 0) +
                      (activeProject.excel_income_data?.length || 0)}
                    )
                  </span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setActiveLedgerTab('invoices');
                    setShowInvoiceForm(!showInvoiceForm);
                    setShowExpenseForm(false);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Income</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveLedgerTab('expenses');
                    setShowExpenseForm(!showExpenseForm);
                    setShowInvoiceForm(false);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Expense</span>
                </button>
              </div>
            </div>

            {/* Inline Add Income Form with Live GST % Formula */}
            {showInvoiceForm && (() => {
              const incCalc = calcGstTotals(invoiceForm.amount, invoiceForm.gst_percentage);
              return (
                <form onSubmit={handleInvoiceSubmit} className="p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/40 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-6 gap-3 items-end">
                    <div>
                      <label className="text-[10px] font-mono font-bold text-emerald-900 dark:text-emerald-300 block mb-1">Income / Ref #</label>
                      <input
                        required
                        placeholder="INC-2026-01"
                        value={invoiceForm.invoice_number}
                        onChange={(e) => setInvoiceForm({ ...invoiceForm, invoice_number: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-white dark:bg-slate-900 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-mono font-bold text-emerald-900 dark:text-emerald-300 block mb-1">Base Amount (₹)</label>
                      <input
                        type="number"
                        step="0.01"
                        required
                        placeholder="0.00"
                        value={invoiceForm.amount}
                        onChange={(e) => setInvoiceForm({ ...invoiceForm, amount: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-white dark:bg-slate-900 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-mono font-bold text-emerald-900 dark:text-emerald-300 block mb-1">GST (%)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        list="gst-rate-presets"
                        placeholder="18"
                        value={invoiceForm.gst_percentage}
                        onChange={(e) => setInvoiceForm({ ...invoiceForm, gst_percentage: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-white dark:bg-slate-900 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-mono font-bold text-emerald-900 dark:text-emerald-300 block mb-1">Status</label>
                      <select
                        value={invoiceForm.status}
                        onChange={(e) => setInvoiceForm({ ...invoiceForm, status: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-white dark:bg-slate-900 text-xs font-bold"
                      >
                        <option value="Pending">Pending</option>
                        <option value="Received">Received</option>
                        <option value="Overdue">Overdue</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] font-mono font-bold text-emerald-900 dark:text-emerald-300 block mb-1">Date</label>
                      <input
                        type="date"
                        value={invoiceForm.invoice_date}
                        onChange={(e) => setInvoiceForm({ ...invoiceForm, invoice_date: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-white dark:bg-slate-900 text-xs font-mono"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={savingLedger}
                      className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      {savingLedger ? 'Saving...' : 'Save Income'}
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono pt-1 border-t border-emerald-200/70 dark:border-emerald-800/40">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-emerald-800 dark:text-emerald-300 font-semibold">Quick GST:</span>
                      {[0, 5, 12, 18, 28].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => setInvoiceForm({ ...invoiceForm, gst_percentage: String(pct) })}
                          className={`px-2 py-0.5 rounded border text-[10px] font-bold cursor-pointer transition ${
                            Number(invoiceForm.gst_percentage) === pct
                              ? 'bg-emerald-700 text-white border-emerald-700'
                              : 'bg-white dark:bg-slate-900 text-emerald-800 dark:text-emerald-300 border-emerald-300'
                          }`}
                        >
                          {pct}%
                        </button>
                      ))}
                    </div>
                    <div className="text-emerald-900 dark:text-emerald-200 font-bold">
                      Base: {formatCurrency(incCalc.base)} + GST ({incCalc.pct}%): {formatCurrency(incCalc.gst)} ={' '}
                      <span className="text-emerald-700 dark:text-emerald-300 underline">Total: {formatCurrency(incCalc.total)}</span>
                    </div>
                  </div>
                </form>
              );
            })()}

            {/* Inline Add Expense Form with Live GST % Formula */}
            {showExpenseForm && (() => {
              const expCalc = calcGstTotals(expenseForm.amount, expenseForm.gst_percentage);
              return (
                <form onSubmit={handleExpenseSubmit} className="p-4 rounded-2xl bg-rose-50/70 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-800/40 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-7 gap-3 items-end">
                    <div className="sm:col-span-2">
                      <label className="text-[10px] font-mono font-bold text-rose-900 dark:text-rose-300 block mb-1">Particular / Description</label>
                      <input
                        required
                        placeholder="e.g. Cement / Civil Contractor"
                        value={expenseForm.particular}
                        onChange={(e) => setExpenseForm({ ...expenseForm, particular: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-rose-300 bg-white dark:bg-slate-900 text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-mono font-bold text-rose-900 dark:text-rose-300 block mb-1">Category</label>
                      <select
                        value={expenseForm.category}
                        onChange={(e) => setExpenseForm({ ...expenseForm, category: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-rose-300 bg-white dark:bg-slate-900 text-xs font-bold"
                      >
                        <option value="Material">Material</option>
                        <option value="Labour">Labour</option>
                        <option value="Overhead">Overhead</option>
                        <option value="Other">Other</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] font-mono font-bold text-rose-900 dark:text-rose-300 block mb-1">Base Amount (₹)</label>
                      <input
                        type="number"
                        step="0.01"
                        required
                        placeholder="0.00"
                        value={expenseForm.amount}
                        onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-rose-300 bg-white dark:bg-slate-900 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-mono font-bold text-rose-900 dark:text-rose-300 block mb-1">GST (%)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        list="gst-rate-presets"
                        placeholder="18"
                        value={expenseForm.gst_percentage}
                        onChange={(e) => setExpenseForm({ ...expenseForm, gst_percentage: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-rose-300 bg-white dark:bg-slate-900 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-mono font-bold text-rose-900 dark:text-rose-300 block mb-1">Status</label>
                      <select
                        value={expenseForm.status}
                        onChange={(e) => setExpenseForm({ ...expenseForm, status: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-rose-300 bg-white dark:bg-slate-900 text-xs font-bold"
                      >
                        <option value="Paid">Paid</option>
                        <option value="Pending">Pending</option>
                        <option value="Approved">Approved</option>
                      </select>
                    </div>
                    <button
                      type="submit"
                      disabled={savingLedger}
                      className="px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      {savingLedger ? 'Saving...' : 'Save Expense'}
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono pt-1 border-t border-rose-200/70 dark:border-rose-800/40">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-rose-900 dark:text-rose-300 font-semibold">Quick GST:</span>
                      {[0, 5, 12, 18, 28].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => setExpenseForm({ ...expenseForm, gst_percentage: String(pct) })}
                          className={`px-2 py-0.5 rounded border text-[10px] font-bold cursor-pointer transition ${
                            Number(expenseForm.gst_percentage) === pct
                              ? 'bg-rose-700 text-white border-rose-700'
                              : 'bg-white dark:bg-slate-900 text-rose-900 dark:text-rose-300 border-rose-300'
                          }`}
                        >
                          {pct}%
                        </button>
                      ))}
                    </div>
                    <div className="text-rose-950 dark:text-rose-200 font-bold">
                      Base: {formatCurrency(expCalc.base)} + GST ({expCalc.pct}%): {formatCurrency(expCalc.gst)} ={' '}
                      <span className="text-rose-700 dark:text-rose-300 underline">Total: {formatCurrency(expCalc.total)}</span>
                    </div>
                  </div>
                </form>
              );
            })()}
            <datalist id="gst-rate-presets">
              <option value="0" />
              <option value="5" />
              <option value="12" />
              <option value="18" />
              <option value="28" />
            </datalist>

            {/* Date & Latest Updated Filter Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-[#FAF8F5] dark:bg-slate-800/50 border border-[#A78D78]/20 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold uppercase text-[#355E58] dark:text-[#BCDDDC]">
                  <Calendar className="w-3.5 h-3.5 text-[#72B0AB]" />
                  <span>Date Filter:</span>
                </span>
                {[
                  { id: 'all', label: 'All Dates' },
                  { id: 'today', label: 'Today' },
                  { id: '7d', label: 'Last 7 Days' },
                  { id: 'month', label: 'This Month' },
                  { id: 'custom', label: 'Custom' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setLedgerDatePreset(opt.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition ${
                      ledgerDatePreset === opt.id
                        ? 'bg-[#053229] text-[#E1D4C2] border-[#053229] dark:bg-[#10b981] dark:text-[#031410] dark:border-[#10b981]'
                        : 'bg-white dark:bg-slate-900 text-[#355E58] dark:text-slate-300 border-[#A78D78]/25 hover:border-[#053229]/40'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}

                {ledgerDatePreset === 'custom' && (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="date"
                      value={ledgerDateFrom}
                      onChange={(e) => setLedgerDateFrom(e.target.value)}
                      className="px-2 py-1 rounded-lg border border-[#A78D78]/30 bg-white dark:bg-slate-900 text-[11px] font-mono"
                    />
                    <span className="text-[#A78D78]">→</span>
                    <input
                      type="date"
                      value={ledgerDateTo}
                      onChange={(e) => setLedgerDateTo(e.target.value)}
                      className="px-2 py-1 rounded-lg border border-[#A78D78]/30 bg-white dark:bg-slate-900 text-[11px] font-mono"
                    />
                  </div>
                )}

                {activeLedgerTab === 'excel-vendor' && (
                  <select
                    value={excelKindFilter}
                    onChange={(e) => setExcelKindFilter(e.target.value)}
                    className="px-2 py-1 rounded-lg border border-[#A78D78]/30 bg-white dark:bg-slate-900 text-[11px] font-bold text-[#053229] dark:text-white cursor-pointer"
                  >
                    <option value="ALL">All Types</option>
                    <option value="Expense">Expense Only</option>
                    <option value="Income">Income Only</option>
                  </select>
                )}
              </div>

              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase text-[#355E58] dark:text-slate-400">
                  <ArrowUpDown className="w-3 h-3 text-[#72B0AB]" />
                  <span>Sort:</span>
                </span>
                <select
                  value={ledgerSort}
                  onChange={(e) => setLedgerSort(e.target.value)}
                  className="px-2.5 py-1 rounded-lg border border-[#A78D78]/30 bg-white dark:bg-slate-900 text-[11px] font-bold text-[#053229] dark:text-white cursor-pointer"
                >
                  <option value="latest">Latest Updated</option>
                  <option value="date_desc">Date: Newest First</option>
                  <option value="date_asc">Date: Oldest First</option>
                </select>
                {(ledgerDatePreset !== 'all' || ledgerSort !== 'latest' || excelKindFilter !== 'ALL') && (
                  <button
                    type="button"
                    onClick={() => {
                      setLedgerDatePreset('all');
                      setLedgerDateFrom('');
                      setLedgerDateTo('');
                      setLedgerSort('latest');
                      setExcelKindFilter('ALL');
                    }}
                    className="px-2 py-1 rounded-lg text-[10px] font-mono font-bold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>

            {/* Ledger Display Table */}
            <div className="overflow-x-auto border border-[#A78D78]/20 rounded-2xl">
              {activeLedgerTab === 'invoices' ? (
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FAF8F5] dark:bg-slate-800 text-[10px] uppercase font-mono text-[#355E58] border-b border-[#A78D78]/20">
                    <tr>
                      <th className="py-2.5 px-3">Income / Ref #</th>
                      <th className="py-2.5 px-3">Client</th>
                      <th className="py-2.5 px-3 text-right">Base Amt</th>
                      <th className="py-2.5 px-3 text-right">GST</th>
                      <th className="py-2.5 px-3 text-right">Total Income</th>
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#A78D78]/15">
                    {filteredSortedInvoices.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-6 text-center text-[#A78D78]">
                          {activeProjectInvoices.length === 0
                            ? `No income entries logged for ${activeProject.name} yet.`
                            : 'No income entries match the selected date filter.'}
                        </td>
                      </tr>
                    ) : (
                      filteredSortedInvoices.map((inv) => {
                        const statusClass =
                          inv.status === 'Received'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : inv.status === 'Overdue'
                              ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300'
                              : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300';
                        const baseVal = Number(inv.base_amount ?? inv.amount ?? 0);
                        const gstPctVal = Number(inv.gst_percentage ?? 0);
                        const gstVal = Number(inv.gst_amount ?? 0);
                        const totalVal = Number(inv.total_amount ?? inv.amount ?? baseVal + gstVal);
                        return (
                          <tr key={inv.id} className="hover:bg-[#FAF8F5]/60 dark:hover:bg-slate-800/40">
                            <td className="py-2.5 px-3 font-mono font-bold text-[#053229] dark:text-white">{inv.invoice_number}</td>
                            <td className="py-2.5 px-3">{inv.client_name || activeProject.company_name || 'Client'}</td>
                            <td className="py-2.5 px-3 text-right font-mono text-[#355E58] dark:text-slate-300">{formatCurrency(baseVal)}</td>
                            <td className="py-2.5 px-3 text-right font-mono text-[#355E58] dark:text-slate-300">
                              {formatCurrency(gstVal)}
                              {gstPctVal > 0 ? <span className="text-[10px] text-[#A78D78] ml-1">({gstPctVal}%)</span> : null}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400">{formatCurrency(totalVal)}</td>
                            <td className="py-2.5 px-3 font-mono text-[#A78D78]">{inv.invoice_date || '—'}</td>
                            <td className="py-2.5 px-3">
                              <button
                                type="button"
                                onClick={() => onToggleInvoiceStatus && onToggleInvoiceStatus(inv)}
                                title="Click to cycle status (Pending → Received → Overdue)"
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border cursor-pointer transition hover:opacity-80 ${statusClass}`}
                              >
                                {inv.status}
                              </button>
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              {onDeleteInvoice && (
                                <button
                                  type="button"
                                  onClick={() => onDeleteInvoice(inv)}
                                  title="Delete income entry"
                                  className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer transition"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              ) : activeLedgerTab === 'expenses' ? (
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FAF8F5] dark:bg-slate-800 text-[10px] uppercase font-mono text-[#355E58] border-b border-[#A78D78]/20">
                    <tr>
                      <th className="py-2.5 px-3">Particular</th>
                      <th className="py-2.5 px-3">Category</th>
                      <th className="py-2.5 px-3 text-right">Base Amt</th>
                      <th className="py-2.5 px-3 text-right">GST</th>
                      <th className="py-2.5 px-3 text-right">Total Expense</th>
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#A78D78]/15">
                    {filteredSortedExpenses.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-6 text-center text-[#A78D78]">
                          {activeProjectExpenses.length === 0
                            ? `No expenses logged for ${activeProject.name} yet.`
                            : 'No expenses match the selected date filter.'}
                        </td>
                      </tr>
                    ) : (
                      filteredSortedExpenses.map((exp) => {
                        const expClass =
                          exp.status === 'Paid'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : exp.status === 'Approved'
                              ? 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300'
                              : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300';
                        const expBase = Number(exp.base_amount ?? exp.amount ?? 0);
                        const expGstPct = Number(exp.gst_percentage ?? 0);
                        const expGstAmt = Number(exp.gst_amount ?? 0);
                        const expTotal = Number(exp.total_amount ?? exp.amount ?? expBase + expGstAmt);
                        return (
                          <tr key={exp.id} className="hover:bg-[#FAF8F5]/60 dark:hover:bg-slate-800/40">
                            <td className="py-2.5 px-3 font-semibold text-[#053229] dark:text-white">{exp.particular}</td>
                            <td className="py-2.5 px-3 font-mono">{exp.category}</td>
                            <td className="py-2.5 px-3 text-right font-mono text-[#355E58] dark:text-slate-300">{formatCurrency(expBase)}</td>
                            <td className="py-2.5 px-3 text-right font-mono text-[#355E58] dark:text-slate-300">
                              {formatCurrency(expGstAmt)}
                              {expGstPct > 0 ? <span className="text-[10px] text-[#A78D78] ml-1">({expGstPct}%)</span> : null}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-rose-700 dark:text-rose-400">{formatCurrency(expTotal)}</td>
                            <td className="py-2.5 px-3 font-mono text-[#A78D78]">{exp.expense_date || '—'}</td>
                            <td className="py-2.5 px-3">
                              <button
                                type="button"
                                onClick={() => onToggleExpenseStatus && onToggleExpenseStatus(exp)}
                                title="Click to cycle status (Paid → Pending → Approved)"
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border cursor-pointer transition hover:opacity-80 ${expClass}`}
                              >
                                {exp.status}
                              </button>
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              {onDeleteExpense && (
                                <button
                                  type="button"
                                  onClick={() => onDeleteExpense(exp)}
                                  title="Delete expense"
                                  className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer transition"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FAF8F5] dark:bg-slate-800 text-[10px] uppercase font-mono text-[#355E58] border-b border-[#A78D78]/20">
                    <tr>
                      <th className="py-2.5 px-2.5">Type</th>
                      <th className="py-2.5 px-2.5">Po Date</th>
                      <th className="py-2.5 px-2.5">Vendor Name</th>
                      <th className="py-2.5 px-2.5">Work / Item Description</th>
                      <th className="py-2.5 px-2.5 text-right">LOI Amt</th>
                      <th className="py-2.5 px-2.5 text-right">PI/Bill Amt</th>
                      <th className="py-2.5 px-2.5 text-right">Paid Amt</th>
                      <th className="py-2.5 px-2.5 text-right">GST</th>
                      <th className="py-2.5 px-2.5 text-right">TDS</th>
                      <th className="py-2.5 px-2.5">Remarks</th>
                      <th className="py-2.5 px-2.5 text-right">PI Bal Amt</th>
                      <th className="py-2.5 px-2.5 text-right">LOI Bal Amt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#A78D78]/15">
                    {filteredSortedExcelRows.length === 0 ? (
                      <tr>
                        <td colSpan={12} className="py-6 text-center text-[#A78D78]">
                          {((activeProject.excel_expense_data?.length || 0) + (activeProject.excel_income_data?.length || 0)) === 0
                            ? `No Work / Vendor Excel rows uploaded for ${activeProject.name} yet.`
                            : 'No Excel rows match the selected date / type filter.'}
                        </td>
                      </tr>
                    ) : (
                      filteredSortedExcelRows.map((r, idx) => (
                          <tr key={r.id || idx} className="hover:bg-[#FAF8F5]/60 dark:hover:bg-slate-800/40">
                            <td className="py-2 px-2.5">
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                  r._kind === 'Income'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-rose-50 text-rose-700'
                                }`}
                              >
                                {r._kind}
                              </span>
                            </td>
                            <td className="py-2 px-2.5 font-mono text-[#A78D78] whitespace-nowrap">{r.date || '—'}</td>
                            <td className="py-2 px-2.5 font-semibold text-[#053229] dark:text-white">{r.vendor || '—'}</td>
                            <td className="py-2 px-2.5 text-[#355E58] dark:text-slate-300">{r.work_description || r.category || '—'}</td>
                            <td className="py-2 px-2.5 text-right font-mono">{formatCurrency(r.loi_amt || 0)}</td>
                            <td className="py-2 px-2.5 text-right font-mono">{formatCurrency(r.pi_bill_amt || 0)}</td>
                            <td className="py-2 px-2.5 text-right font-mono font-bold text-[#053229] dark:text-emerald-300">
                              {formatCurrency(r.paid_amt ?? r.amount ?? 0)}
                            </td>
                            <td className="py-2 px-2.5 text-right font-mono text-[#355E58]">{formatCurrency(r.gst || 0)}</td>
                            <td className="py-2 px-2.5 text-right font-mono text-[#355E58]">{formatCurrency(r.tds || 0)}</td>
                            <td className="py-2 px-2.5 text-[#355E58] dark:text-slate-400">{r.remarks || '—'}</td>
                            <td className="py-2 px-2.5 text-right font-mono text-amber-700 dark:text-amber-400">
                              {formatCurrency(r.pi_bal_amt || 0)}
                            </td>
                            <td className="py-2 px-2.5 text-right font-mono text-[#355E58]">
                              {formatCurrency(r.loi_bal_amt || 0)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Project Financial Comparison Bar Chart */}
      {filteredProjects.length > 0 && (
        <ProjectFinancialBarChart projects={filteredProjects} />
      )}

      {/* Multiple Projects Pie Charts Grid */}
      {filteredProjects.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#A78D78]/40 bg-white dark:bg-slate-900 p-10 text-center space-y-2">
          <FileSpreadsheet className="w-8 h-8 mx-auto text-[#72B0AB]" />
          <p className="text-sm font-bold text-[#053229] dark:text-white">No project financial ledgers match your filter</p>
          <p className="text-xs text-[#355E58]">Clear search or import a spreadsheet.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {filteredProjects.map((project) => (
            <div
              key={project.id}
              onClick={() => onSelectProjectId && onSelectProjectId(project.id)}
              className={`rounded-2xl transition-all cursor-pointer ${
                activeProject?.id === project.id ? 'ring-2 ring-[#053229] shadow-md' : ''
              }`}
            >
              <ProjectBlockCard project={project} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
