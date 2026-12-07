'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { studioToast } from '@/lib/toast';
import {
  downloadStandardExpenseTemplate,
  parseStandardExpenseWorkbook,
  type ParsedExpenseSheetResult,
} from '@/lib/finance/expenseExcelParser';
import ProjectFinancialSnapshot from '@/components/finance/ProjectFinancialSnapshot';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  FileSpreadsheet,
  Filter,
  IndianRupee,
  Loader2,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';

export interface FinanceProjectOption {
  id: string;
  supabase_project_id?: string | null;
  pipeline_id?: string | null;
  name: string;
  company_name?: string;
  code?: string;
}

export interface ExpenseUploadBatch {
  id: string;
  project_id: string;
  project_name?: string;
  company_name?: string;
  file_name: string;
  file_url?: string | null;
  uploaded_by: string;
  uploaded_by_name: string;
  status: 'pending_verification' | 'verified' | 'rejected' | string;
  row_count: number;
  total_amount: number;
  verified_by?: string | null;
  verified_by_name?: string | null;
  verified_at?: string | null;
  rejection_reason?: string | null;
  signed_download_url?: string | null;
  created_at: string;
}

export interface ExpenseLineItem {
  id: string;
  upload_id: string;
  project_id: string;
  project_name?: string;
  sr_no: number;
  party_name: string;
  category: 'Material' | 'Labour' | 'Other' | string;
  description: string;
  paid_amount: number;
  remarks: string;
  is_committed: boolean;
  created_at: string;
}

export interface IncomeRecordItem {
  id: string;
  project_id: string;
  project_name?: string;
  entry_date: string;
  title: string;
  amount: number;
  payment_mode: string;
  reference_no: string;
  remarks: string;
  recorded_by_name: string;
  created_at: string;
}

export type WorkflowSubTab = 'upload' | 'pending' | 'verified' | 'income';

export interface ExpenseIncomeWorkflowViewProps {
  projectsList: FinanceProjectOption[];
  selectedProjectId?: string | null;
  onSelectProjectId?: (id: string) => void;
  initialSubTab?: WorkflowSubTab;
  onDataChanged?: () => void;
}

const PAYMENT_MODES = ['Bank Transfer', 'NEFT/RTGS', 'UPI', 'Cheque', 'Cash'] as const;

function formatINR(val: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(val || 0);
}

async function getAuthHeaders(extra: Record<string, string> = {}): Promise<Record<string, string>> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const headers: Record<string, string> = { ...extra };
  if (session?.access_token) {
    headers.Authorization = `Bearer ${session.access_token}`;
  }
  return headers;
}

export default function ExpenseIncomeWorkflowView({
  projectsList,
  selectedProjectId,
  onSelectProjectId,
  initialSubTab = 'upload',
  onDataChanged,
}: ExpenseIncomeWorkflowViewProps) {
  const [subTab, setSubTab] = useState<WorkflowSubTab>(initialSubTab);
  const [localProjectId, setLocalProjectId] = useState<string>(
    selectedProjectId || projectsList[0]?.supabase_project_id || projectsList[0]?.id || ''
  );

  const [refreshKey, setRefreshKey] = useState(0);
  const [canVerifyExpenses, setCanVerifyExpenses] = useState(false);

  const activeProjectId =
    selectedProjectId ||
    localProjectId ||
    projectsList[0]?.supabase_project_id ||
    projectsList[0]?.id ||
    '';

  const activeProject = useMemo(() => {
    return (
      projectsList.find(
        (p) =>
          p.id === activeProjectId ||
          p.supabase_project_id === activeProjectId ||
          p.pipeline_id === activeProjectId
      ) || projectsList[0] || null
    );
  }, [projectsList, activeProjectId]);

  const resolvedProjectIdForApi =
    activeProject?.supabase_project_id || activeProject?.id || activeProjectId;

  const handleProjectChange = (nextId: string) => {
    setLocalProjectId(nextId);
    onSelectProjectId?.(nextId);
  };

  // =========================================================================
  // 1. EXPENSE EXCEL UPLOAD & PRE-UPLOAD PREVIEW STATE
  // =========================================================================
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [parsedPreview, setParsedPreview] = useState<ParsedExpenseSheetResult | null>(null);
  const [uploadingSheet, setUploadingSheet] = useState(false);

  const handleFilePicked = async (file: File | null) => {
    if (!file) return;
    setSelectedFile(file);
    try {
      const buf = await file.arrayBuffer();
      const parsed = parseStandardExpenseWorkbook(buf);
      setParsedPreview(parsed);
      if (parsed.rows.length === 0) {
        studioToast.error('Empty Sheet', 'No readable expense rows found in that file.');
      }
    } catch (err: unknown) {
      studioToast.error(
        'Parse Failed',
        err instanceof Error ? err.message : 'Unable to parse spreadsheet.'
      );
      setParsedPreview(null);
    }
  };

  const handleSubmitExpenseUpload = async () => {
    if (!resolvedProjectIdForApi) {
      studioToast.error('Select Project', 'Please choose a project first.');
      return;
    }
    if (!selectedFile || !parsedPreview || parsedPreview.rows.length === 0) {
      studioToast.error('No Sheet Selected', 'Upload a standard 6-column expense sheet first.');
      return;
    }
    if (parsedPreview.invalidCount > 0) {
      studioToast.error(
        'Validation Errors',
        `Fix ${parsedPreview.invalidCount} invalid row(s) in Excel before uploading.`
      );
      return;
    }

    setUploadingSheet(true);
    try {
      const headers = await getAuthHeaders();
      const fd = new FormData();
      fd.append('projectId', resolvedProjectIdForApi);
      fd.append('file', selectedFile);

      const res = await fetch('/api/finance/expense-uploads', {
        method: 'POST',
        headers,
        body: fd,
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Failed to upload expense sheet');
      }

      studioToast.success(
        'Staged for Verification',
        `${parsedPreview.rows.length} expense rows uploaded. Awaiting Finance Head / CEO verification.`
      );
      setSelectedFile(null);
      setParsedPreview(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setRefreshKey((k) => k + 1);
      onDataChanged?.();
    } catch (err: unknown) {
      studioToast.error(
        'Upload Failed',
        err instanceof Error ? err.message : 'Could not stage expense upload.'
      );
    } finally {
      setUploadingSheet(false);
    }
  };

  // =========================================================================
  // 2. PENDING VERIFICATION & VERIFIED LEDGER STATE
  // =========================================================================
  const [uploads, setUploads] = useState<ExpenseUploadBatch[]>([]);
  const [loadingUploads, setLoadingUploads] = useState(false);
  const [queueStatusFilter, setQueueStatusFilter] = useState<'pending_verification' | 'verified' | 'rejected' | 'all'>('pending_verification');

  const [inspectedBatch, setInspectedBatch] = useState<ExpenseUploadBatch | null>(null);
  const [inspectedItems, setInspectedItems] = useState<ExpenseLineItem[]>([]);
  const [loadingBatchDetail, setLoadingBatchDetail] = useState(false);
  const [verifyingAction, setVerifyingAction] = useState(false);
  const [rejectPromptOpen, setRejectPromptOpen] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');

  // Verified Ledger items + filters
  const [verifiedItems, setVerifiedItems] = useState<ExpenseLineItem[]>([]);
  const [verifiedProjectFilter, setVerifiedProjectFilter] = useState<string>('ALL');
  const [verifiedCategoryFilter, setVerifiedCategoryFilter] = useState<'ALL' | 'Material' | 'Labour' | 'Other'>('ALL');
  const [verifiedSearch, setVerifiedSearch] = useState('');

  const loadUploadsAndVerified = useCallback(async () => {
    await Promise.resolve();
    setLoadingUploads(true);
    try {
      const headers = await getAuthHeaders();
      const [allRes, verifiedRes] = await Promise.all([
        fetch('/api/finance/expense-uploads', { headers, cache: 'no-store' }),
        fetch(
          `/api/finance/expense-uploads?status=verified&includeItems=true${
            verifiedProjectFilter !== 'ALL'
              ? `&projectId=${encodeURIComponent(verifiedProjectFilter)}`
              : ''
          }${verifiedCategoryFilter !== 'ALL' ? `&category=${verifiedCategoryFilter}` : ''}`,
          { headers, cache: 'no-store' }
        ),
      ]);

      const allJson = await allRes.json().catch(() => null);
      if (allRes.ok && allJson?.success) {
        setUploads(allJson.uploads || []);
        setCanVerifyExpenses(Boolean(allJson.actorCapabilities?.canVerifyExpenses));
      }

      const verJson = await verifiedRes.json().catch(() => null);
      if (verifiedRes.ok && verJson?.success) {
        setVerifiedItems((verJson.items || []).filter((i: ExpenseLineItem) => i.is_committed));
      }
    } finally {
      setLoadingUploads(false);
    }
  }, [verifiedProjectFilter, verifiedCategoryFilter]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadUploadsAndVerified();
    }, 0);
    return () => window.clearTimeout(t);
  }, [loadUploadsAndVerified, refreshKey]);

  const handleOpenBatchDetail = async (batchId: string) => {
    setLoadingBatchDetail(true);
    setRejectPromptOpen(false);
    setRejectionReason('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/finance/expense-uploads/${encodeURIComponent(batchId)}`, {
        headers,
        cache: 'no-store',
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Could not load batch details.');
      }
      setInspectedBatch(json.upload);
      setInspectedItems(json.items || []);
      if (typeof json.canVerifyExpenses === 'boolean') {
        setCanVerifyExpenses(json.canVerifyExpenses);
      }
    } catch (err: unknown) {
      studioToast.error('Load Failed', err instanceof Error ? err.message : 'Unable to open sheet.');
    } finally {
      setLoadingBatchDetail(false);
    }
  };

  const handleVerifyDecision = async (decision: 'verify' | 'reject') => {
    if (!inspectedBatch?.id) return;
    if (decision === 'reject' && !rejectionReason.trim()) {
      studioToast.error('Reason Required', 'Please enter a rejection reason before rejecting.');
      return;
    }

    setVerifyingAction(true);
    try {
      const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(
        `/api/finance/expense-uploads/${encodeURIComponent(inspectedBatch.id)}/verify`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            decision,
            rejection_reason: decision === 'reject' ? rejectionReason.trim() : undefined,
          }),
        }
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Verification request failed.');
      }

      studioToast.success(
        decision === 'verify' ? 'Verified & Committed' : 'Batch Rejected',
        json.message || 'Status updated cleanly.'
      );
      setRejectPromptOpen(false);
      setRejectionReason('');
      await handleOpenBatchDetail(inspectedBatch.id);
      setRefreshKey((k) => k + 1);
      onDataChanged?.();
    } catch (err: unknown) {
      studioToast.error(
        'Action Failed',
        err instanceof Error ? err.message : 'Unable to verify expense sheet.'
      );
    } finally {
      setVerifyingAction(false);
    }
  };

  // =========================================================================
  // 3. MANUAL PROJECT INCOME ENTRY STATE
  // =========================================================================
  const [incomeEntries, setIncomeEntries] = useState<IncomeRecordItem[]>([]);
  const [loadingIncome, setLoadingIncome] = useState(false);
  const [savingIncome, setSavingIncome] = useState(false);
  const [editingIncomeId, setEditingIncomeId] = useState<string | null>(null);
  const [incomeForm, setIncomeForm] = useState({
    entry_date: new Date().toISOString().slice(0, 10),
    title: '',
    amount: '',
    payment_mode: 'Bank Transfer',
    reference_no: '',
    remarks: '',
  });

  const loadProjectIncome = useCallback(async () => {
    if (!resolvedProjectIdForApi) return;
    await Promise.resolve();
    setLoadingIncome(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/finance/income?projectId=${encodeURIComponent(resolvedProjectIdForApi)}`,
        { headers, cache: 'no-store' }
      );
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setIncomeEntries(json.entries || []);
      }
    } finally {
      setLoadingIncome(false);
    }
  }, [resolvedProjectIdForApi]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadProjectIncome();
    }, 0);
    return () => window.clearTimeout(t);
  }, [loadProjectIncome, refreshKey]);

  const handleSubmitIncome = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolvedProjectIdForApi) {
      studioToast.error('Select Project', 'Please choose a project first.');
      return;
    }
    const amt = Number(incomeForm.amount);
    if (!incomeForm.title.trim() || !Number.isFinite(amt) || amt <= 0) {
      studioToast.error('Invalid Input', 'Milestone title and positive ₹ amount are required.');
      return;
    }

    setSavingIncome(true);
    try {
      const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
      if (editingIncomeId) {
        const res = await fetch('/api/finance/income', {
          method: 'PATCH',
          headers,
          body: JSON.stringify({
            id: editingIncomeId,
            entry_date: incomeForm.entry_date,
            title: incomeForm.title.trim(),
            amount: amt,
            payment_mode: incomeForm.payment_mode,
            reference_no: incomeForm.reference_no.trim(),
            remarks: incomeForm.remarks.trim(),
          }),
        });
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.success) throw new Error(json?.error || 'Update failed.');
        studioToast.success('Income Updated', 'Project income receipt updated.');
        setEditingIncomeId(null);
      } else {
        const res = await fetch('/api/finance/income', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            projectId: resolvedProjectIdForApi,
            entry_date: incomeForm.entry_date,
            title: incomeForm.title.trim(),
            amount: amt,
            payment_mode: incomeForm.payment_mode,
            reference_no: incomeForm.reference_no.trim(),
            remarks: incomeForm.remarks.trim(),
          }),
        });
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.success) throw new Error(json?.error || 'Save failed.');
        studioToast.success('Income Recorded', `${formatINR(amt)} recorded for project.`);
      }

      setIncomeForm({
        entry_date: new Date().toISOString().slice(0, 10),
        title: '',
        amount: '',
        payment_mode: 'Bank Transfer',
        reference_no: '',
        remarks: '',
      });
      setRefreshKey((k) => k + 1);
      onDataChanged?.();
    } catch (err: unknown) {
      studioToast.error('Save Failed', err instanceof Error ? err.message : 'Unable to save income.');
    } finally {
      setSavingIncome(false);
    }
  };

  const handleDeleteIncome = async (id: string, title: string) => {
    if (!confirm(`Delete income receipt "${title}"?`)) return;
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/finance/income?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers,
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) throw new Error(json?.error || 'Delete failed.');
      studioToast.success('Income Deleted', `Removed "${title}".`);
      setRefreshKey((k) => k + 1);
      onDataChanged?.();
    } catch (err: unknown) {
      studioToast.error('Delete Failed', err instanceof Error ? err.message : 'Unable to delete.');
    }
  };

  // Computed filters
  const pendingCount = useMemo(
    () => uploads.filter((u) => u.status === 'pending_verification').length,
    [uploads]
  );

  const visibleUploads = useMemo(() => {
    if (queueStatusFilter === 'all') return uploads;
    return uploads.filter((u) => u.status === queueStatusFilter);
  }, [uploads, queueStatusFilter]);

  const filteredVerifiedItems = useMemo(() => {
    const q = verifiedSearch.trim().toLowerCase();
    if (!q) return verifiedItems;
    return verifiedItems.filter(
      (i) =>
        (i.party_name || '').toLowerCase().includes(q) ||
        (i.description || '').toLowerCase().includes(q) ||
        (i.remarks || '').toLowerCase().includes(q) ||
        (i.project_name || '').toLowerCase().includes(q)
    );
  }, [verifiedItems, verifiedSearch]);

  const verifiedTotals = useMemo(() => {
    let mat = 0;
    let lab = 0;
    let other = 0;
    for (const item of filteredVerifiedItems) {
      const amt = Number(item.paid_amount) || 0;
      if (item.category === 'Labour') lab += amt;
      else if (item.category === 'Other') other += amt;
      else mat += amt;
    }
    return { mat, lab, other, total: mat + lab + other };
  }, [filteredVerifiedItems]);

  return (
    <div className="space-y-5">
      {/* Sub-Navigation Pills */}
      <div className="rounded-[20px] glass p-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSubTab('upload')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              subTab === 'upload'
                ? 'bg-[#053229] text-white'
                : 'text-[var(--text)] hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            <Upload className="w-3.5 h-3.5 text-[#1FA37A]" />
            <span>Upload Expense Excel</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('pending')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              subTab === 'pending'
                ? 'bg-[#053229] text-white'
                : 'text-[var(--text)] hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
            <span>Pending Verification</span>
            {pendingCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-amber-500 text-white">
                {pendingCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setSubTab('verified')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              subTab === 'verified'
                ? 'bg-[#053229] text-white'
                : 'text-[var(--text)] hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 text-[#1FA37A]" />
            <span>Verified Expense Sheets</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('income')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              subTab === 'income'
                ? 'bg-[#053229] text-white'
                : 'text-[var(--text)] hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            <IndianRupee className="w-3.5 h-3.5 text-[#1FA37A]" />
            <span>Record Income (Manual)</span>
          </button>
        </div>

        <span className="text-[11px] font-mono text-[var(--muted)] px-2">
          {canVerifyExpenses
            ? 'Verifier Access: Finance Head / CEO'
            : 'Role: Finance Stager (Pending CEO/Head Sign-off)'}
        </span>
      </div>

      {/* ================================================================
          SUB-TAB 1: UPLOAD EXPENSE EXCEL (EXPENSES ONLY)
         ================================================================ */}
      {subTab === 'upload' && (
        <div className="space-y-4">
          {/* Project Picker + Live Snapshot */}
          <div className="rounded-[20px] glass p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex-1 max-w-md space-y-1">
              <label className="block text-xs font-semibold text-[var(--text)]">
                1. Select Project for Expense Upload *
              </label>
              <select
                value={resolvedProjectIdForApi}
                onChange={(e) => handleProjectChange(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-[var(--glass-border)] bg-white/75 dark:bg-black/30 text-xs font-semibold text-[var(--text)]"
              >
                {projectsList.map((p) => {
                  const optId = p.supabase_project_id || p.id;
                  return (
                    <option key={p.id} value={optId}>
                      {p.name} {p.company_name ? `(${p.company_name})` : ''}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={downloadStandardExpenseTemplate}
                className="h-10 px-3.5 rounded-xl border border-[var(--glass-border)] bg-white/60 dark:bg-white/10 hover:bg-white dark:hover:bg-white/15 text-xs font-semibold text-[var(--text)] inline-flex items-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4 text-[#1FA37A]" />
                <span>Download Standard Excel Template (.xlsx)</span>
              </button>
            </div>
          </div>

          <ProjectFinancialSnapshot
            projectId={resolvedProjectIdForApi}
            projectName={activeProject?.name}
            refreshTrigger={refreshKey}
          />

          {/* Excel Drop / Selector Card */}
          <div className="rounded-[20px] glass-strong p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[var(--text)]">
                  2. Stage Project Expense Sheet (.xlsx / .xls / .csv)
                </h3>
                <p className="text-xs text-[var(--muted)] mt-0.5">
                  Required 6 columns: <span className="font-mono">Sr. No | Party Name | Material / Labour | Descr | Paid Amt | Remarks</span>. Uploaded rows remain uncommitted until Finance Head or CEO verifies.
                </p>
              </div>

              <label className="h-10 px-4 rounded-xl bg-[#053229] hover:bg-[#074337] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer">
                <FileSpreadsheet className="w-4 h-4 text-[#1FA37A]" />
                <span>{selectedFile ? 'Change Excel File' : 'Choose Expense Excel'}</span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={(e) => void handleFilePicked(e.target.files?.[0] || null)}
                  className="hidden"
                />
              </label>
            </div>

            {/* Pre-Upload Preview */}
            {parsedPreview && (
              <div className="space-y-3 pt-2 border-t border-[var(--glass-border)]">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-[var(--text)]">
                      Preview: {selectedFile?.name}
                    </span>
                    <span className="px-2 py-0.5 rounded-full font-mono bg-white/60 dark:bg-white/10 border border-[var(--glass-border)]">
                      {parsedPreview.rows.length} row(s)
                    </span>
                    <span className="px-2 py-0.5 rounded-full font-mono font-bold bg-[#1FA37A]/15 text-[#1FA37A]">
                      Total Paid Amt: {formatINR(parsedPreview.totalAmount)}
                    </span>
                    {parsedPreview.invalidCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full font-mono font-bold bg-rose-500/15 text-[#D64545] inline-flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" />
                        {parsedPreview.invalidCount} invalid row(s)
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={
                      uploadingSheet ||
                      parsedPreview.rows.length === 0 ||
                      parsedPreview.invalidCount > 0
                    }
                    onClick={handleSubmitExpenseUpload}
                    className="h-9 px-4 rounded-xl bg-[#1FA37A] hover:bg-[#178664] disabled:opacity-45 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
                  >
                    {uploadingSheet ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Upload className="w-4 h-4" />
                    )}
                    <span>Submit for Finance Verification</span>
                  </button>
                </div>

                {parsedPreview.warnings.length > 0 && (
                  <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-700 dark:text-amber-300">
                    {parsedPreview.warnings.join(' ')}
                  </div>
                )}

                <div className="overflow-x-auto max-h-80 rounded-xl border border-[var(--glass-border)]">
                  <table className="w-full text-left border-collapse text-xs min-w-[780px]">
                    <thead className="sticky top-0 bg-[#EBF1EF] dark:bg-[#0D211C] text-[var(--muted)] border-b border-[var(--glass-border)]">
                      <tr className="h-9 font-semibold">
                        <th className="px-3 w-16">Sr. No</th>
                        <th className="px-3">Party Name</th>
                        <th className="px-3 w-36">Material / Labour</th>
                        <th className="px-3">Description</th>
                        <th className="px-3 text-right w-32">Paid Amt (₹)</th>
                        <th className="px-3">Remarks</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--glass-border)]">
                      {parsedPreview.rows.map((r, i) => (
                        <tr
                          key={`${r.rowIndex}-${i}`}
                          className={
                            !r.isValid
                              ? 'bg-rose-500/12 text-[#D64545]'
                              : 'hover:bg-white/40 dark:hover:bg-white/5'
                          }
                        >
                          <td className="px-3 py-2 font-mono">{r.sr_no}</td>
                          <td className="px-3 py-2 font-medium">
                            {r.party_name || <span className="italic">Missing Party</span>}
                          </td>
                          <td className="px-3 py-2">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                                r.category === 'Labour'
                                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                  : r.category === 'Other'
                                  ? 'bg-slate-500/15 text-[var(--muted)]'
                                  : 'bg-[#1FA37A]/15 text-[#1FA37A]'
                              }`}
                            >
                              {r.category}
                            </span>
                          </td>
                          <td className="px-3 py-2">{r.description}</td>
                          <td className="px-3 py-2 text-right font-mono font-semibold">
                            {formatINR(r.paid_amount)}
                          </td>
                          <td className="px-3 py-2 text-[var(--muted)]">
                            {!r.isValid ? r.validationError : r.remarks || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================
          SUB-TAB 2: PENDING VERIFICATION WORKFLOW
         ================================================================ */}
      {subTab === 'pending' && (
        <div className="space-y-4">
          <div className="rounded-[20px] glass p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'pending_verification', label: `Pending (${pendingCount})` },
                  { id: 'verified', label: 'Verified' },
                  { id: 'rejected', label: 'Rejected' },
                  { id: 'all', label: 'All Batches' },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setQueueStatusFilter(st.id)}
                  className={`px-3 py-1.5 rounded-xl font-medium cursor-pointer ${
                    queueStatusFilter === st.id
                      ? 'bg-[#053229] text-white'
                      : 'bg-white/50 dark:bg-white/5 text-[var(--text)] hover:bg-white/80 dark:hover:bg-white/10'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
            {loadingUploads && <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Batch List (Left) */}
            <div className="lg:col-span-4 rounded-[20px] glass-strong p-3 space-y-2 max-h-[640px] overflow-y-auto">
              <div className="px-2 py-1 text-xs font-semibold text-[var(--muted)]">
                Uploaded Expense Sheets ({visibleUploads.length})
              </div>
              {visibleUploads.length === 0 ? (
                <div className="py-12 text-center text-xs text-[var(--muted)]">
                  No batches in this status.
                </div>
              ) : (
                visibleUploads.map((batch) => {
                  const selected = inspectedBatch?.id === batch.id;
                  return (
                    <button
                      key={batch.id}
                      type="button"
                      onClick={() => void handleOpenBatchDetail(batch.id)}
                      className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer space-y-1.5 ${
                        selected
                          ? 'bg-[#053229] text-white border-[#053229]'
                          : 'bg-white/50 dark:bg-white/5 border-[var(--glass-border)] hover:border-[var(--accent)] text-[var(--text)]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-semibold text-xs truncate">
                          {batch.project_name || 'Project'}
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-mono shrink-0 ${
                            batch.status === 'verified'
                              ? 'bg-[#1FA37A]/20 text-[#1FA37A]'
                              : batch.status === 'rejected'
                              ? 'bg-rose-500/20 text-rose-400'
                              : 'bg-amber-500/20 text-amber-500'
                          }`}
                        >
                          {batch.status === 'pending_verification'
                            ? 'Pending'
                            : batch.status === 'verified'
                            ? 'Verified'
                            : 'Rejected'}
                        </span>
                      </div>
                      <div
                        className={`text-[11px] truncate ${
                          selected ? 'text-white/75' : 'text-[var(--muted)]'
                        }`}
                      >
                        {batch.file_name}
                      </div>
                      <div className="flex items-center justify-between text-[11px] font-mono pt-1">
                        <span>By {batch.uploaded_by_name}</span>
                        <span className="font-bold">{formatINR(batch.total_amount)}</span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Selected Batch Inspector + Project Financial Snapshot (Right) */}
            <div className="lg:col-span-8 space-y-4">
              {loadingBatchDetail ? (
                <div className="rounded-[20px] glass-strong p-12 flex items-center justify-center gap-2 text-xs text-[var(--muted)]">
                  <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
                  <span>Loading uploaded expense batch...</span>
                </div>
              ) : !inspectedBatch ? (
                <div className="rounded-[20px] glass-strong p-12 text-center text-xs text-[var(--muted)]">
                  Select an uploaded expense batch on the left to inspect its 6-column table and live Project Financial Snapshot.
                </div>
              ) : (
                <>
                  {/* Always show Project Recorded Income & Net Position for batch project */}
                  <ProjectFinancialSnapshot
                    projectId={inspectedBatch.project_id}
                    projectName={inspectedBatch.project_name}
                    refreshTrigger={refreshKey}
                  />

                  <div className="rounded-[20px] glass-strong p-4 space-y-4">
                    {/* Metadata Header */}
                    <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[var(--glass-border)]">
                      <div>
                        <h3 className="text-sm font-bold text-[var(--text)]">
                          {inspectedBatch.project_name} — {inspectedBatch.file_name}
                        </h3>
                        <p className="text-xs font-mono text-[var(--muted)] mt-0.5">
                          Uploaded by {inspectedBatch.uploaded_by_name} ·{' '}
                          {new Date(inspectedBatch.created_at).toLocaleString('en-IN')} ·{' '}
                          {inspectedBatch.row_count} row(s)
                        </p>
                        {inspectedBatch.status === 'rejected' && inspectedBatch.rejection_reason && (
                          <div className="mt-2 px-3 py-1.5 rounded-lg bg-rose-500/12 border border-rose-500/30 text-xs text-[#D64545]">
                            Rejection reason: {inspectedBatch.rejection_reason}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <div className="px-3 py-1.5 rounded-xl bg-white/60 dark:bg-white/10 border border-[var(--glass-border)] font-mono text-sm font-bold text-[var(--text)]">
                          {formatINR(inspectedBatch.total_amount)}
                        </div>
                        {inspectedBatch.signed_download_url && (
                          <a
                            href={inspectedBatch.signed_download_url}
                            target="_blank"
                            rel="noreferrer"
                            className="h-9 px-3 rounded-xl border border-[var(--glass-border)] bg-white/60 dark:bg-white/10 hover:bg-white dark:hover:bg-white/15 text-xs font-semibold text-[var(--text)] inline-flex items-center gap-1.5"
                          >
                            <Download className="w-3.5 h-3.5 text-[#1FA37A]" />
                            <span>Excel</span>
                          </a>
                        )}
                      </div>
                    </div>

                    {/* Exact 6-Column Sheet Render */}
                    <div className="overflow-x-auto max-h-96 rounded-xl border border-[var(--glass-border)]">
                      <table className="w-full text-left border-collapse text-xs min-w-[760px]">
                        <thead className="sticky top-0 bg-[#EBF1EF] dark:bg-[#0D211C] text-[var(--muted)] border-b border-[var(--glass-border)]">
                          <tr className="h-9 font-semibold">
                            <th className="px-3 w-16">Sr. No</th>
                            <th className="px-3">Party Name</th>
                            <th className="px-3 w-36">Material / Labour</th>
                            <th className="px-3">Description</th>
                            <th className="px-3 text-right w-32">Paid Amt (₹)</th>
                            <th className="px-3">Remarks</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--glass-border)]">
                          {inspectedItems.map((item) => (
                            <tr
                              key={item.id}
                              className="hover:bg-white/40 dark:hover:bg-white/5"
                            >
                              <td className="px-3 py-2 font-mono">{item.sr_no}</td>
                              <td className="px-3 py-2 font-medium text-[var(--text)]">
                                {item.party_name}
                              </td>
                              <td className="px-3 py-2">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                                    item.category === 'Labour'
                                      ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                      : item.category === 'Other'
                                      ? 'bg-slate-500/15 text-[var(--muted)]'
                                      : 'bg-[#1FA37A]/15 text-[#1FA37A]'
                                  }`}
                                >
                                  {item.category}
                                </span>
                              </td>
                              <td className="px-3 py-2 text-[var(--text)]">{item.description}</td>
                              <td className="px-3 py-2 text-right font-mono font-semibold text-[var(--text)]">
                                {formatINR(item.paid_amount)}
                              </td>
                              <td className="px-3 py-2 text-[var(--muted)]">
                                {item.remarks || '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Finance Head & CEO Verification Actions */}
                    {inspectedBatch.status === 'pending_verification' && (
                      <div className="pt-2 border-t border-[var(--glass-border)] space-y-3">
                        {!canVerifyExpenses ? (
                          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-700 dark:text-amber-300 flex items-center gap-2">
                            <Clock className="w-4 h-4 shrink-0" />
                            <span>
                              Awaiting verification sign-off from Finance Head or CEO before committing to project ledger.
                            </span>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            <button
                              type="button"
                              disabled={verifyingAction}
                              onClick={() => setRejectPromptOpen((p) => !p)}
                              className="h-9 px-4 rounded-xl border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-[#D64545] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <XCircle className="w-4 h-4" />
                              <span>Reject</span>
                            </button>
                            <button
                              type="button"
                              disabled={verifyingAction}
                              onClick={() => void handleVerifyDecision('verify')}
                              className="h-9 px-4 rounded-xl bg-[#1FA37A] hover:bg-[#178664] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              {verifyingAction ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                              ) : (
                                <CheckCircle2 className="w-4 h-4" />
                              )}
                              <span>Verify &amp; Commit</span>
                            </button>
                          </div>
                        )}

                        {rejectPromptOpen && canVerifyExpenses && (
                          <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/8 space-y-2">
                            <label className="block text-xs font-semibold text-[var(--text)]">
                              Rejection Reason *
                            </label>
                            <input
                              type="text"
                              placeholder="e.g. Missing GST invoice # or duplicate vendor entry..."
                              value={rejectionReason}
                              onChange={(e) => setRejectionReason(e.target.value)}
                              className="w-full h-9 px-3 rounded-lg border border-rose-500/30 bg-white/80 dark:bg-black/30 text-xs text-[var(--text)]"
                            />
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setRejectPromptOpen(false)}
                                className="px-3 py-1.5 rounded-lg text-xs text-[var(--muted)] cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={verifyingAction || !rejectionReason.trim()}
                                onClick={() => void handleVerifyDecision('reject')}
                                className="px-3.5 py-1.5 rounded-lg bg-[#D64545] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                              >
                                Confirm Reject
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================
          SUB-TAB 3: VERIFIED / COMMITTED EXPENSE LEDGER (6-COLUMN FORMAT)
         ================================================================ */}
      {subTab === 'verified' && (
        <div className="space-y-4">
          {verifiedProjectFilter !== 'ALL' && (
            <ProjectFinancialSnapshot
              projectId={verifiedProjectFilter}
              projectName={
                projectsList.find(
                  (p) => (p.supabase_project_id || p.id) === verifiedProjectFilter
                )?.name
              }
              refreshTrigger={refreshKey}
            />
          )}

          <div className="rounded-[20px] glass p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1.5 text-[var(--muted)] font-semibold">
                <Filter className="w-3.5 h-3.5 text-[#1FA37A]" />
                <span>Filter:</span>
              </div>
              <select
                value={verifiedProjectFilter}
                onChange={(e) => setVerifiedProjectFilter(e.target.value)}
                className="h-9 px-3 rounded-xl border border-[var(--glass-border)] bg-white/75 dark:bg-black/30 text-xs font-medium text-[var(--text)]"
              >
                <option value="ALL">All Projects</option>
                {projectsList.map((p) => {
                  const optId = p.supabase_project_id || p.id;
                  return (
                    <option key={p.id} value={optId}>
                      {p.name}
                    </option>
                  );
                })}
              </select>

              <select
                value={verifiedCategoryFilter}
                onChange={(e) =>
                  setVerifiedCategoryFilter(
                    e.target.value as 'ALL' | 'Material' | 'Labour' | 'Other'
                  )
                }
                className="h-9 px-3 rounded-xl border border-[var(--glass-border)] bg-white/75 dark:bg-black/30 text-xs font-medium text-[var(--text)]"
              >
                <option value="ALL">All Categories</option>
                <option value="Material">Material</option>
                <option value="Labour">Labour</option>
                <option value="Other">Other</option>
              </select>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[var(--muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search party, description..."
                  value={verifiedSearch}
                  onChange={(e) => setVerifiedSearch(e.target.value)}
                  className="h-9 w-52 pl-8 pr-3 rounded-xl border border-[var(--glass-border)] bg-white/75 dark:bg-black/30 text-xs text-[var(--text)]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 font-mono text-xs">
              <span>
                Mat: <strong>{formatINR(verifiedTotals.mat)}</strong>
              </span>
              <span>
                Lab: <strong>{formatINR(verifiedTotals.lab)}</strong>
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-[#053229] text-white font-bold">
                Committed: {formatINR(verifiedTotals.total)}
              </span>
            </div>
          </div>

          <div className="rounded-[20px] glass-strong overflow-hidden">
            <div className="overflow-x-auto max-h-[540px]">
              <table className="w-full text-left border-collapse text-xs min-w-[820px]">
                <thead className="sticky top-0 bg-[#EBF1EF] dark:bg-[#0D211C] text-[var(--muted)] border-b border-[var(--glass-border)]">
                  <tr className="h-9 font-semibold">
                    <th className="px-3 w-16">Sr. No</th>
                    <th className="px-3">Party Name</th>
                    <th className="px-3 w-36">Material / Labour</th>
                    <th className="px-3">Description</th>
                    <th className="px-3 text-right w-32">Paid Amt (₹)</th>
                    <th className="px-3">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--glass-border)]">
                  {filteredVerifiedItems.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-[var(--muted)]">
                        No committed expense entries match the current filters.
                      </td>
                    </tr>
                  ) : (
                    filteredVerifiedItems.map((item) => (
                      <tr
                        key={item.id}
                        className="hover:bg-white/40 dark:hover:bg-white/5"
                      >
                        <td className="px-3 py-2 font-mono">{item.sr_no}</td>
                        <td className="px-3 py-2 font-medium text-[var(--text)]">
                          <div>{item.party_name}</div>
                          {item.project_name && (
                            <div className="text-[11px] text-[var(--muted)]">
                              {item.project_name}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                              item.category === 'Labour'
                                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                : item.category === 'Other'
                                ? 'bg-slate-500/15 text-[var(--muted)]'
                                : 'bg-[#1FA37A]/15 text-[#1FA37A]'
                            }`}
                          >
                            {item.category}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-[var(--text)]">{item.description}</td>
                        <td className="px-3 py-2 text-right font-mono font-semibold text-[var(--text)]">
                          {formatINR(item.paid_amount)}
                        </td>
                        <td className="px-3 py-2 text-[var(--muted)]">{item.remarks || '—'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================
          SUB-TAB 4: MANUAL PROJECT INCOME ENTRY
         ================================================================ */}
      {subTab === 'income' && (
        <div className="space-y-4">
          <div className="rounded-[20px] glass p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex-1 max-w-md space-y-1">
              <label className="block text-xs font-semibold text-[var(--text)]">
                Select Project *
              </label>
              <select
                value={resolvedProjectIdForApi}
                onChange={(e) => handleProjectChange(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-[var(--glass-border)] bg-white/75 dark:bg-black/30 text-xs font-semibold text-[var(--text)]"
              >
                {projectsList.map((p) => {
                  const optId = p.supabase_project_id || p.id;
                  return (
                    <option key={p.id} value={optId}>
                      {p.name} {p.company_name ? `(${p.company_name})` : ''}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          <ProjectFinancialSnapshot
            projectId={resolvedProjectIdForApi}
            projectName={activeProject?.name}
            refreshTrigger={refreshKey}
          />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Manual Record Income Form */}
            <form
              onSubmit={handleSubmitIncome}
              className="lg:col-span-5 rounded-[20px] glass-strong p-5 space-y-3.5 text-xs"
            >
              <div className="flex items-center justify-between border-b border-[var(--glass-border)] pb-2.5">
                <h3 className="text-sm font-bold text-[var(--text)]">
                  {editingIncomeId ? 'Edit Recorded Income' : 'Record Income'}
                </h3>
                {editingIncomeId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingIncomeId(null);
                      setIncomeForm({
                        entry_date: new Date().toISOString().slice(0, 10),
                        title: '',
                        amount: '',
                        payment_mode: 'Bank Transfer',
                        reference_no: '',
                        remarks: '',
                      });
                    }}
                    className="text-rose-500 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" /> Cancel
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[var(--muted)] font-semibold mb-1">Date *</label>
                  <input
                    type="date"
                    required
                    value={incomeForm.entry_date}
                    onChange={(e) => setIncomeForm({ ...incomeForm, entry_date: e.target.value })}
                    className="w-full h-9 px-2.5 rounded-xl border border-[var(--glass-border)] bg-white/75 dark:bg-black/30 font-mono text-[var(--text)]"
                  />
                </div>
                <div>
                  <label className="block text-[var(--muted)] font-semibold mb-1">
                    Amount (₹) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    required
                    placeholder="0"
                    value={incomeForm.amount}
                    onChange={(e) => setIncomeForm({ ...incomeForm, amount: e.target.value })}
                    className="w-full h-9 px-2.5 rounded-xl border border-[var(--glass-border)] bg-white/75 dark:bg-black/30 font-mono font-bold text-[var(--text)]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[var(--muted)] font-semibold mb-1">
                  Milestone / Payment Title *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Booking Advance / 2nd RA Bill Settlement"
                  value={incomeForm.title}
                  onChange={(e) => setIncomeForm({ ...incomeForm, title: e.target.value })}
                  className="w-full h-9 px-3 rounded-xl border border-[var(--glass-border)] bg-white/75 dark:bg-black/30 text-[var(--text)]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[var(--muted)] font-semibold mb-1">
                    Payment Mode
                  </label>
                  <select
                    value={incomeForm.payment_mode}
                    onChange={(e) =>
                      setIncomeForm({ ...incomeForm, payment_mode: e.target.value })
                    }
                    className="w-full h-9 px-2.5 rounded-xl border border-[var(--glass-border)] bg-white/75 dark:bg-black/30 text-[var(--text)]"
                  >
                    {PAYMENT_MODES.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[var(--muted)] font-semibold mb-1">
                    Reference / UTR No.
                  </label>
                  <input
                    type="text"
                    placeholder="UTR / Cheque #"
                    value={incomeForm.reference_no}
                    onChange={(e) =>
                      setIncomeForm({ ...incomeForm, reference_no: e.target.value })
                    }
                    className="w-full h-9 px-2.5 rounded-xl border border-[var(--glass-border)] bg-white/75 dark:bg-black/30 font-mono text-[var(--text)]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[var(--muted)] font-semibold mb-1">Remarks</label>
                <input
                  type="text"
                  placeholder="Optional narration..."
                  value={incomeForm.remarks}
                  onChange={(e) => setIncomeForm({ ...incomeForm, remarks: e.target.value })}
                  className="w-full h-9 px-3 rounded-xl border border-[var(--glass-border)] bg-white/75 dark:bg-black/30 text-[var(--text)]"
                />
              </div>

              <button
                type="submit"
                disabled={savingIncome}
                className="w-full h-10 rounded-xl bg-[#053229] hover:bg-[#074337] text-white font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {savingIncome ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Plus className="w-4 h-4 text-[#1FA37A]" />
                )}
                <span>{editingIncomeId ? 'Save Changes' : 'Record Income'}</span>
              </button>
            </form>

            {/* Recorded Income History Table */}
            <div className="lg:col-span-7 rounded-[20px] glass-strong overflow-hidden flex flex-col">
              <div className="px-4 py-3 border-b border-[var(--glass-border)] flex items-center justify-between">
                <span className="text-xs font-bold text-[var(--text)]">
                  Recorded Income Receipts ({incomeEntries.length})
                </span>
                {loadingIncome && <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />}
              </div>

              <div className="flex-1 overflow-x-auto max-h-[420px]">
                <table className="w-full text-left border-collapse text-xs min-w-[540px]">
                  <thead className="sticky top-0 bg-[#EBF1EF] dark:bg-[#0D211C] text-[var(--muted)] border-b border-[var(--glass-border)]">
                    <tr className="h-9 font-semibold">
                      <th className="px-3">Date</th>
                      <th className="px-3">Milestone / Title</th>
                      <th className="px-3">Mode &amp; Ref</th>
                      <th className="px-3 text-right">Amount (₹)</th>
                      <th className="px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--glass-border)]">
                    {incomeEntries.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-12 text-center text-[var(--muted)]">
                          No manual income entries recorded for this project yet.
                        </td>
                      </tr>
                    ) : (
                      incomeEntries.map((entry) => (
                        <tr
                          key={entry.id}
                          className="hover:bg-white/40 dark:hover:bg-white/5"
                        >
                          <td className="px-3 py-2 font-mono whitespace-nowrap">
                            {entry.entry_date}
                          </td>
                          <td className="px-3 py-2 font-medium text-[var(--text)]">
                            <div>{entry.title}</div>
                            {entry.remarks && (
                              <div className="text-[11px] text-[var(--muted)]">
                                {entry.remarks}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2 text-[var(--muted)]">
                            <div>{entry.payment_mode}</div>
                            {entry.reference_no && (
                              <div className="text-[11px] font-mono">{entry.reference_no}</div>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-bold text-[#1FA37A]">
                            {formatINR(entry.amount)}
                          </td>
                          <td className="px-3 py-2 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingIncomeId(entry.id);
                                setIncomeForm({
                                  entry_date: entry.entry_date,
                                  title: entry.title,
                                  amount: String(entry.amount),
                                  payment_mode: entry.payment_mode,
                                  reference_no: entry.reference_no || '',
                                  remarks: entry.remarks || '',
                                });
                              }}
                              className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
                              title="Edit receipt"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteIncome(entry.id, entry.title)}
                              className="p-1.5 rounded-lg hover:bg-rose-500/10 text-[var(--muted)] hover:text-[#D64545] cursor-pointer"
                              title="Delete receipt"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
