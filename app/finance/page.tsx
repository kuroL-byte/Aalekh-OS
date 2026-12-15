'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback, Suspense } from 'react';
import * as XLSX from 'xlsx';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabaseClient';
import { useAuth, getDepartmentHome } from '@/context/AuthContext';
import { isExecutiveRole, crossReferenceWithCeoMatrix } from '@/lib/projectAccess';
import { useTheme } from '@/context/ThemeContext';
import { studioToast } from '@/lib/toast';
import DailyTasksModal from '@/components/DailyTasksModal';
import ApplyLeaveModal from '@/components/ApplyLeaveModal';
import SecuritySettingsModal from '@/components/SecuritySettingsModal';
import ThemeSettingsModal from '@/components/ThemeSettingsModal';
import EmployeePersonalCalendar from '@/components/EmployeePersonalCalendar';
import HomeView from '@/components/finance/views/HomeView';
import BankBalanceView from '@/components/finance/views/BankBalanceView';
import BudgetView from '@/components/finance/views/BudgetView';
import ProjectsView from '@/components/finance/views/ProjectsView';
import QuotationPage from '@/components/finance/views/CustomModuleView';
import ExpenseIncomeWorkflowView from '@/components/finance/ExpenseIncomeWorkflowView';
import {
  formatCurrency,
  calculateRecordCbb,
  notifyCeoFinanceEvent,
} from '@/lib/finance/finance';
import { ALLOWED_BANKS } from '@/lib/finance/financeData';
import {
  parseUploadedProjectsExcel,
  parseSingleProjectExcelRows,
  parseProjectExcelAuto,
  mergeProjectFinancialLists,
  splitExpenseAmountByCategory,
} from '@/lib/finance/projectExcel';
import {
  Landmark,
  Briefcase,
  PieChart,
  FileText,
  Home,
  CalendarDays,
  ListTodo,
  ShieldCheck,
  Palette,
  Plus,
  X,
  Lock,
  ArrowDownLeft,
  ArrowUpRight,
  FileSpreadsheet,
  ShieldAlert,
} from 'lucide-react';
import { DailyTask } from '@/app/api/tasks/daily/route';

const STORAGE_KEYS = {
  BANK_RECORDS: 'archemist_finance_bank_records_v1',
  TX_HISTORY: 'archemist_finance_tx_history_v1',
  PROJECTS: 'archemist_finance_projects_v1',
  BUDGET_INCOMES: 'archemist_finance_budget_incomes_v1',
  BUDGET_EXPENSES: 'archemist_finance_budget_expenses_v1',
  RECENT_ACTIVITY: 'archemist_finance_recent_activity_v1',
};

const ALLOWED_FINANCE_DEPARTMENTS = new Set(['finance', 'ceo', 'executive', 'super_admin']);

const buildDefaultZeroBanks = () =>
  ALLOWED_BANKS.map((bank, idx) => ({
    id: bank.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
    srNo: idx + 1,
    bankName: bank,
    amount: 0,
    credit: 0,
    debit: 0,
  }));

function FinanceHubContent() {
  const { user, loading: authLoading } = useAuth();
  const { openSettings } = useTheme();
  const router = useRouter();
  const searchParams = useSearchParams();

  const urlProjectId = searchParams.get('projectId') || searchParams.get('project');
  const urlTab = searchParams.get('tab');

  const userDept = (user?.department || '').toLowerCase().trim();
  const isExec = isExecutiveRole(
    user?.department,
    user?.role_title,
    user?.designation,
    user?.email,
    user?.full_name
  );
  const hasFinanceAccess = ALLOWED_FINANCE_DEPARTMENTS.has(userDept) || isExec;

  // Strict Page-Level Access Guard (accessible to Finance department & Executive Leadership)
  useEffect(() => {
    if (!authLoading && user && !hasFinanceAccess) {
      studioToast.error(
        'Access Restricted',
        'Finance Dashboard is restricted to Executive Leadership and the Finance Department.'
      );
      router.replace(getDepartmentHome(user.department));
    }
  }, [authLoading, user, hasFinanceAccess, router]);

  // Active Finance OS Tab & Selected Project
  const [activeTab, setActiveTab] = useState<string>('home');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);

  useEffect(() => {
    if (
      urlTab &&
      [
        'home',
        'bank-balance',
        'projects',
        'expense-income',
        'pending-verification',
        'budget',
        'custom-module',
      ].includes(urlTab)
    ) {
      setActiveTab(urlTab);
    } else if (urlProjectId) {
      setActiveTab('projects');
    }
    if (urlProjectId) {
      setSelectedProjectId(urlProjectId);
    }
  }, [urlTab, urlProjectId]);

  // Enterprise Shell Modals & Attendance Calendar
  const [isDailyTasksOpen, setIsDailyTasksOpen] = useState(false);
  const [isLeaveModalOpen, setIsLeaveModalOpen] = useState(false);
  const [isSecurityModalOpen, setIsSecurityModalOpen] = useState(false);
  const [showCalendar, setShowCalendar] = useState(false);
  const [dailyTasks, setDailyTasks] = useState<DailyTask[]>([]);

  // Recent Activity Feed for HomeView
  const [recentActivity, setRecentActivity] = useState<any[]>([]);

  // =========================================================================
  // 1. BANK BALANCE STATE (Hydrated from shared /api/finance/state)
  // =========================================================================
  const [bankRecords, setBankRecords] = useState<any[]>(() => buildDefaultZeroBanks());
  const [transactionHistory, setTransactionHistory] = useState<any[]>([]);
  const [bankSearchQuery, setBankSearchQuery] = useState('');
  const [selectedBankFilter, setSelectedBankFilter] = useState('');
  const [historyTypeFilter, setHistoryTypeFilter] = useState('ALL');
  const [historyBankFilter, setHistoryBankFilter] = useState('');

  // Bank Entry Modal
  const [isBankModalOpen, setIsBankModalOpen] = useState(false);
  const [bankEntryForm, setBankEntryForm] = useState({
    bankName: ALLOWED_BANKS[0] || 'PnB',
    type: 'CREDIT' as 'CREDIT' | 'DEBIT',
    amount: '',
    note: '',
  });

  // =========================================================================
  // 2. LIVE SUPABASE FINANCE STATE + USER-UPLOADED EXCEL WORKBOOKS
  // =========================================================================
  const [excelProjects, setExcelProjects] = useState<any[]>([]);
  const [dbProjects, setDbProjects] = useState<any[]>([]);
  const [projectBudgetsMap, setProjectBudgetsMap] = useState<Record<string, any>>({});
  const [projectInvoices, setProjectInvoices] = useState<any[]>([]);
  const [projectExpenses, setProjectExpenses] = useState<any[]>([]);
  const [committedWorkflowExpenses, setCommittedWorkflowExpenses] = useState<any[]>([]);
  const [projectIncomeEntries, setProjectIncomeEntries] = useState<any[]>([]);
  const [payrollRecords, setPayrollRecords] = useState<any[]>([]);
  const [isLoadingExcel, setIsLoadingExcel] = useState(false);
  const projectExcelInputRef = useRef<HTMLInputElement | null>(null);
  const hasHydratedCloudRef = useRef(false);

  // =========================================================================
  // 3. BUDGET INCOMES & EXPENSES TABLES STATE
  // =========================================================================
  const [budgetIncomes, setBudgetIncomes] = useState<any[]>([]);
  const [budgetExpenses, setBudgetExpenses] = useState<any[]>([]);

  const pushActivityAndNotifyCeo = useCallback(
    async (
      title: string,
      moduleName: string,
      detail: string,
      eventType = 'FINANCE_UPDATE',
      projectId = '',
      projectName = ''
    ) => {
      const nowStr = new Date().toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
      });
      const entry = {
        id: `act-${Date.now()}`,
        title,
        module: moduleName,
        detail,
        time: `Today, ${nowStr}`,
      };
      setRecentActivity((prev) => {
        const next = [entry, ...prev].slice(0, 12);
        try {
          localStorage.setItem(STORAGE_KEYS.RECENT_ACTIVITY, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });

      await notifyCeoFinanceEvent({
        title,
        message: `${moduleName}: ${detail}`,
        eventType,
        actorName: user?.full_name || 'Finance Ops',
        actorEmail: user?.email || '',
        projectId,
        projectName,
        metadata: { detail, moduleName },
      });
    },
    [user?.full_name, user?.email]
  );

  const getFinanceAuthHeaders = useCallback(async (extra: Record<string, string> = {}) => {
    const { data } = await supabase.auth.getSession();
    const token = data?.session?.access_token;
    return token
      ? { ...extra, Authorization: `Bearer ${token}` }
      : { ...extra };
  }, []);

  // Shared Finance State API caller (throws explicit errors on failure)
  const callFinanceApi = useCallback(
    async (action: string, payload: Record<string, unknown> = {}) => {
      const headers = await getFinanceAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/finance/state', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action,
          actorId: user?.id || '',
          actorName: user?.full_name || user?.email || 'Finance Ops',
          payload,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || `Finance action "${action}" failed.`);
      }
      return json;
    },
    [getFinanceAuthHeaders, user?.id, user?.full_name, user?.email]
  );

  // Fetch live Supabase Finance tables via authorized server API (`project_budgets`, `finance_invoices`, `finance_expenses`, `payroll_records`) + live project tables (`projects`, `ceo_pipeline_projects`)
  const fetchLiveSupabaseFinanceData = useCallback(async () => {
    try {
      const headers = await getFinanceAuthHeaders();
      const [projRes, pipeRes, ledgerRes] = await Promise.all([
        supabase
          .from('projects')
          .select('id, project_code, project_name, client_name, current_stage, total_budget, is_active, created_at, code, name, company_name, typology, status, project_owner, updated_at')
          .order('created_at', { ascending: false }),
        supabase
          .from('ceo_pipeline_projects')
          .select('id, project_name, referred_by, probability, priority, status, typology, ticket_size, project_owner, team, team_value, sr_no, created_at, updated_at, company_name')
          .order('created_at', { ascending: false }),
        fetch('/api/finance/state?include=ledgers', {
          headers,
          cache: 'no-store',
        })
          .then(async (r) => (r.ok ? r.json() : null))
          .catch(() => null),
      ]);

      const projRows = !projRes.error && Array.isArray(projRes.data) ? projRes.data : [];
      const pipeRows = !pipeRes.error && Array.isArray(pipeRes.data) ? pipeRes.data : [];
      const normalizeKey = (v?: string | null) =>
        String(v || '').toLowerCase().replace(/[^a-z0-9]/g, '');

      // Cross-reference strictly against CEO Matrix source of truth (never wipe on transient query failure)
      if (!projRes.error || !pipeRes.error) {
        const crossReferenced = crossReferenceWithCeoMatrix(projRows, pipeRows);
        const combinedDb = crossReferenced.map((cr) => {
          const key = normalizeKey(cr.project_name);
          const matchedPipe = pipeRows.find(
            (cp: any) => cp.id === cr.id || normalizeKey(cp.project_name || cp.company_name) === key
          );
          const matchedProj = projRows.find(
            (p: any) => p.id === cr.id || normalizeKey(p.project_name || p.name) === key
          );
          return {
            id: cr.id,
            supabase_project_id: matchedProj?.id || null,
            pipeline_id: matchedPipe?.id || null,
            code: cr.project_code,
            name: cr.project_name,
            company_name: cr.company_name || matchedPipe?.company_name || '',
            client_name: cr.client_name || matchedPipe?.company_name || '',
            ticket_size: Number(matchedPipe?.ticket_size || matchedProj?.total_budget || 0),
            status: cr.status || 'Active',
            source: 'supabase',
          };
        });

        setDbProjects(combinedDb);
      }

      if (ledgerRes?.success && ledgerRes.ledgers) {
        const {
          projectBudgets,
          projectInvoices: invRows,
          projectExpenses: expRows,
          payrollRecords: payRows,
          committedExpenseItems: wfExpRows,
          projectIncomeEntries: wfIncRows,
        } = ledgerRes.ledgers;

        if (Array.isArray(projectBudgets)) {
          const bMap: Record<string, any> = {};
          projectBudgets.forEach((b: any) => {
            if (b.project_id) bMap[b.project_id] = b;
          });
          setProjectBudgetsMap(bMap);
        }

        if (Array.isArray(invRows)) {
          setProjectInvoices(invRows);
        }

        if (Array.isArray(expRows)) {
          setProjectExpenses(expRows);
        }

        if (Array.isArray(payRows)) {
          setPayrollRecords(payRows);
        }

        if (Array.isArray(wfExpRows)) {
          setCommittedWorkflowExpenses(wfExpRows);
        }

        if (Array.isArray(wfIncRows)) {
          setProjectIncomeEntries(wfIncRows);
        }
      }
    } catch (err) {
      console.warn('[Finance] Live Supabase finance fetch notice:', err);
    }
  }, [getFinanceAuthHeaders]);

  // Merge Live CEO Matrix projects + `project_budgets` + `finance_invoices` + `finance_expenses` + uploaded Excel sheets
  const projectsList = useMemo(() => {
    const mergedMap = new Map<string, any>();

    const computeLedgerSums = (projId: string, projName: string, extraIds: string[] = []) => {
      const idSet = new Set([projId, ...extraIds].filter(Boolean));
      const normName = (projName || '').toLowerCase().trim();

      const matchedInvoices = projectInvoices.filter(
        (i) =>
          idSet.has(i.project_id) ||
          (i.project_name && normName && i.project_name.toLowerCase().trim() === normName)
      );
      const matchedIncomeEntries = projectIncomeEntries.filter((r) => idSet.has(r.project_id));
      const workflowIncomeSum = matchedIncomeEntries.reduce((s, r) => s + (Number(r.amount) || 0), 0);

      const invoicedSum = matchedInvoices.reduce((s, i) => s + (Number(i.total_amount ?? i.amount) || 0), 0);
      const receivedInvSum =
        matchedInvoices
          .filter((i) => String(i.status || '').toLowerCase() === 'received')
          .reduce((s, i) => s + (Number(i.total_amount ?? i.amount) || 0), 0) + workflowIncomeSum;

      let matSum = 0;
      let labSum = 0;
      let otherSum = 0;
      projectExpenses
        .filter(
          (e) =>
            idSet.has(e.project_id) ||
            (e.project_name && normName && e.project_name.toLowerCase().trim() === normName)
        )
        .forEach((e) => {
          const amt = Number(e.amount) || 0;
          const cat = String(e.category || '').toLowerCase();
          if (cat.includes('labour') || cat.includes('labor')) labSum += amt;
          else if (cat.includes('material')) matSum += amt;
          else otherSum += amt;
        });

      committedWorkflowExpenses
        .filter((e) => idSet.has(e.project_id))
        .forEach((e) => {
          const amt = Number(e.paid_amount) || 0;
          const cat = String(e.category || '').toLowerCase();
          if (cat.includes('labour') || cat.includes('labor')) labSum += amt;
          else if (cat.includes('material')) matSum += amt;
          else otherSum += amt;
        });

      return { invoicedSum, receivedInvSum, matSum, labSum, otherSum };
    };

    const uploadedByNormName = new Map<string, any>();
    excelProjects.forEach((xp) => {
      if (xp?.name) uploadedByNormName.set(String(xp.name).toLowerCase().trim(), xp);
    });

    // Build rows from CEO Matrix cross-referenced projects (zero duplicate seeding)
    dbProjects.forEach((dp) => {
      const budgetRow =
        projectBudgetsMap[dp.id] ||
        (dp.pipeline_id ? projectBudgetsMap[dp.pipeline_id] : null) ||
        (dp.supabase_project_id ? projectBudgetsMap[dp.supabase_project_id] : null);

      const { invoicedSum, receivedInvSum, matSum, labSum, otherSum } = computeLedgerSums(
        dp.id,
        dp.name,
        [dp.supabase_project_id, dp.pipeline_id]
      );

      let excelIncSum = 0;
      let excelInvoicedSum = 0;
      if (Array.isArray(budgetRow?.excel_income_data)) {
        budgetRow.excel_income_data.forEach((r: any) => {
          const recAmt = Number(r.paid_amt !== undefined ? r.paid_amt : r.amount) || 0;
          const invAmt = Number(r.pi_bill_amt) || recAmt;
          excelIncSum += recAmt;
          excelInvoicedSum += invAmt;
        });
      }

      let excelMatSum = 0;
      let excelLabSum = 0;
      let excelOtherSum = 0;
      let vendorSheetSummary = {
        rowCount: 0,
        loiTotal: 0,
        piBillTotal: 0,
        paidTotal: 0,
        gstTotal: 0,
        tdsTotal: 0,
        piBalTotal: 0,
        loiBalTotal: 0,
      };
      if (Array.isArray(budgetRow?.excel_expense_data)) {
        budgetRow.excel_expense_data.forEach((r: any) => {
          const cat = `${String(r.category || '')} ${String(r.work_description || '')}`.trim();
          const amt = Number(r.paid_amt !== undefined && (Number(r.loi_amt) > 0 || Number(r.pi_bill_amt) > 0 || Number(r.paid_amt) > 0) ? r.paid_amt : r.amount) || 0;
          const split = splitExpenseAmountByCategory(cat, amt);
          excelMatSum += split.material;
          excelLabSum += split.labour;
          excelOtherSum += split.other;

          vendorSheetSummary.rowCount += 1;
          vendorSheetSummary.loiTotal += Number(r.loi_amt) || 0;
          vendorSheetSummary.piBillTotal += Number(r.pi_bill_amt) || 0;
          vendorSheetSummary.paidTotal += Number(r.paid_amt ?? amt) || 0;
          vendorSheetSummary.gstTotal += Number(r.gst) || 0;
          vendorSheetSummary.tdsTotal += Number(r.tds) || 0;
          vendorSheetSummary.piBalTotal += Number(r.pi_bal_amt) || 0;
          vendorSheetSummary.loiBalTotal += Number(r.loi_bal_amt) || 0;
        });
      }

      const normName = dp.name.toLowerCase().trim();
      const uploadedMatch = uploadedByNormName.get(normName);

      const baseInc = excelIncSum > 0 ? excelIncSum : Number(uploadedMatch?.income || 0);
      const baseMat = excelMatSum > 0 ? excelMatSum : Number(uploadedMatch?.material || 0);
      const baseLab = excelLabSum > 0 ? excelLabSum : Number(uploadedMatch?.labour || 0);
      const baseOther = excelOtherSum > 0 ? excelOtherSum : Number(uploadedMatch?.otherExpense || 0);

      const combinedInvoiced = invoicedSum + excelInvoicedSum;
      const finalInvoiced = Number(
        (combinedInvoiced > 0 ? combinedInvoiced : Number(budgetRow?.total_invoiced_to_client || 0)).toFixed(2)
      );
      const finalReceived = Number((baseInc + receivedInvSum).toFixed(2));
      const finalIncome = Number(Math.max(finalInvoiced, finalReceived).toFixed(2));
      const finalMat = Number((baseMat + matSum).toFixed(2));
      const finalLab = Number((baseLab + labSum).toFixed(2));
      const finalOther = Number((baseOther + otherSum).toFixed(2));
      const finalExpense = Number((finalMat + finalLab + finalOther).toFixed(2));

      const matchedIds = new Set([dp.id, dp.supabase_project_id, dp.pipeline_id].filter(Boolean));
      const dpNorm = dp.name.toLowerCase().trim();
      const latestTimestamps: number[] = [];
      const pushTs = (v: unknown) => {
        if (!v) return;
        const ms = new Date(String(v)).getTime();
        if (Number.isFinite(ms) && ms > 0) latestTimestamps.push(ms);
      };
      pushTs(budgetRow?.updated_at);
      projectInvoices.forEach((i) => {
        if (matchedIds.has(i.project_id) || (i.project_name && i.project_name.toLowerCase().trim() === dpNorm)) {
          pushTs(i.paid_at || i.created_at || i.invoice_date);
        }
      });
      projectExpenses.forEach((e) => {
        if (matchedIds.has(e.project_id) || (e.project_name && e.project_name.toLowerCase().trim() === dpNorm)) {
          pushTs(e.created_at || e.expense_date);
        }
      });
      projectIncomeEntries.forEach((r) => {
        if (matchedIds.has(r.project_id)) {
          pushTs(r.created_at || r.entry_date);
        }
      });
      const latestUpdatedAt =
        latestTimestamps.length > 0 ? new Date(Math.max(...latestTimestamps)).toISOString() : null;

      mergedMap.set(dp.id, {
        ...dp,
        total_sanctioned_budget: Number(budgetRow?.total_sanctioned_budget ?? dp.ticket_size ?? 0),
        allocated_material_budget: Number(budgetRow?.allocated_material_budget ?? 0),
        allocated_labour_budget: Number(budgetRow?.allocated_labour_budget ?? 0),
        excel_income_data: budgetRow?.excel_income_data || [],
        excel_expense_data: budgetRow?.excel_expense_data || [],
        income: finalIncome,
        invoicedAmount: finalInvoiced,
        receivedAmount: finalReceived,
        pendingReceivable: Number(Math.max(0, finalInvoiced - finalReceived).toFixed(2)),
        material: finalMat,
        labour: finalLab,
        otherExpense: finalOther,
        expense: finalExpense,
        vendorSheetSummary,
        hasIncomeData: finalIncome > 0 || finalReceived > 0,
        latestUpdatedAt,
      });
    });

    // Prioritize projects with live financial activity or uploaded sheets so ProjectsView & charts don't open on ₹0 leads
    return Array.from(mergedMap.values()).sort((a, b) => {
      const aActivity = (Number(a.income) || 0) + (Number(a.expense) || 0);
      const bActivity = (Number(b.income) || 0) + (Number(b.expense) || 0);
      const aHasRows = (a.excel_expense_data?.length || 0) + (a.excel_income_data?.length || 0);
      const bHasRows = (b.excel_expense_data?.length || 0) + (b.excel_income_data?.length || 0);
      if (bActivity !== aActivity) return bActivity - aActivity;
      if (bHasRows !== aHasRows) return bHasRows - aHasRows;
      return 0;
    });
  }, [
    excelProjects,
    dbProjects,
    projectBudgetsMap,
    projectInvoices,
    projectExpenses,
    committedWorkflowExpenses,
    projectIncomeEntries,
  ]);

  // Initial Cloud State Hydration & Realtime Subscriptions
  useEffect(() => {
    try {
      const savedActivity = localStorage.getItem(STORAGE_KEYS.RECENT_ACTIVITY);
      if (savedActivity) setRecentActivity(JSON.parse(savedActivity));
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    if (authLoading || !user?.id || !hasFinanceAccess) return;

    let isMounted = true;
    (async () => {
      try {
        const headers = await getFinanceAuthHeaders();
        const res = await fetch('/api/finance/state', { headers, cache: 'no-store' });
        const json = await res.json();
        if (isMounted && res.ok && json.success && json.state) {
          if (Array.isArray(json.state.bankRecords)) {
            setBankRecords(json.state.bankRecords);
          }
          if (Array.isArray(json.state.transactionHistory)) {
            setTransactionHistory(json.state.transactionHistory);
          }
          if (Array.isArray(json.state.budgetIncomes)) {
            setBudgetIncomes(json.state.budgetIncomes);
          }
          if (Array.isArray(json.state.budgetExpenses)) {
            setBudgetExpenses(json.state.budgetExpenses);
          }
          hasHydratedCloudRef.current = true;
        }
      } catch (err) {
        console.warn('[Finance] Cloud state hydration warning:', err);
      }
    })();

    fetchLiveSupabaseFinanceData();

    // Supabase Realtime sync across Finance & Project tables
    const financeChannel = supabase
      .channel('finance_os_realtime_sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_budgets' }, () => {
        fetchLiveSupabaseFinanceData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_invoices' }, () => {
        fetchLiveSupabaseFinanceData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_expenses' }, () => {
        fetchLiveSupabaseFinanceData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'projects' }, () => {
        fetchLiveSupabaseFinanceData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ceo_pipeline_projects' }, () => {
        fetchLiveSupabaseFinanceData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payroll_records' }, () => {
        fetchLiveSupabaseFinanceData();
      })
      .subscribe();

    return () => {
      isMounted = false;
      supabase.removeChannel(financeChannel);
    };
  }, [authLoading, user?.id, hasFinanceAccess, fetchLiveSupabaseFinanceData, getFinanceAuthHeaders]);

  // Persist Bank & Budget updates automatically to shared Supabase Storage (/api/finance/state)
  useEffect(() => {
    if (!hasHydratedCloudRef.current) return;
    const timer = setTimeout(() => {
      callFinanceApi('save_bank_and_budget', {
        bankRecords,
        transactionHistory,
        budgetIncomes,
        budgetExpenses,
      }).catch((err) => {
        console.warn('[Finance] Cloud autosave warning:', err);
      });
    }, 400);
    return () => clearTimeout(timer);
  }, [bankRecords, transactionHistory, budgetIncomes, budgetExpenses, callFinanceApi]);

  // Fetch Daily Tasks
  const fetchDailyTasks = useCallback(async () => {
    if (!user?.id) return;
    try {
      const res = await fetch(`/api/tasks/daily?userId=${user.id}&department=finance`);
      const data = await res.json();
      if (data.success && data.tasks) {
        setDailyTasks(data.tasks);
      }
    } catch (err) {
      console.warn('Failed to fetch daily tasks in finance hub:', err);
    }
  }, [user?.id]);

  useEffect(() => {
    fetchDailyTasks();
  }, [fetchDailyTasks]);

  // =========================================================================
  // COMPUTED METRICS (BANK & BUDGET)
  // =========================================================================
  const bankSummary = useMemo(() => {
    let sumOpening = 0;
    let sumCredit = 0;
    let sumDebit = 0;
    let sumCbb = 0;
    bankRecords.forEach((rec) => {
      sumOpening += Number(rec.amount) || 0;
      sumCredit += Number(rec.credit) || 0;
      sumDebit += Number(rec.debit) || 0;
      sumCbb += calculateRecordCbb(rec);
    });
    return { sumOpening, sumCredit, sumDebit, sumCbb };
  }, [bankRecords]);

  const filteredBankRecords = useMemo(() => {
    return bankRecords.filter((rec) => {
      const matchBank = !selectedBankFilter || rec.bankName === selectedBankFilter;
      const q = bankSearchQuery.trim().toLowerCase();
      const matchSearch =
        !q ||
        String(rec.bankName || '').toLowerCase().includes(q) ||
        String(rec.srNo || '').includes(q);
      return matchBank && matchSearch;
    });
  }, [bankRecords, selectedBankFilter, bankSearchQuery]);

  const groupedHistory = useMemo(() => {
    const filtered = transactionHistory.filter((tx) => {
      const matchType = historyTypeFilter === 'ALL' || tx.type === historyTypeFilter;
      const matchBank = !historyBankFilter || tx.bankName === historyBankFilter;
      return matchType && matchBank;
    });

    const grouped: Record<string, any[]> = {};
    filtered.forEach((tx) => {
      const d = tx.timestamp instanceof Date ? tx.timestamp : new Date(tx.timestamp);
      const monthKey =
        tx.monthKey ||
        d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
      if (!grouped[monthKey]) grouped[monthKey] = [];
      grouped[monthKey].push(tx);
    });

    return { grouped, totalCount: filtered.length };
  }, [transactionHistory, historyTypeFilter, historyBankFilter]);

  const budgetSummary = useMemo(() => {
    const totalIncomes = budgetIncomes.reduce(
      (sum, item) => sum + (Number(item.amount) || 0),
      0
    );
    const totalExpenses = budgetExpenses.reduce((sum, group) => {
      const itemsSum = (group.items || []).reduce(
        (s: number, it: any) => s + (Number(it.amount) || 0),
        0
      );
      return sum + itemsSum;
    }, 0);
    return { totalIncomes, totalExpenses };
  }, [budgetIncomes, budgetExpenses]);

  // =========================================================================
  // HANDLERS (SUPABASE + CEO REALTIME SYNC)
  // =========================================================================
  const switchTab = (tabId: string) => setActiveTab(tabId);
  const openTab = (tabId: string) => setActiveTab(tabId);

  const openBankModal = (preselectedBank?: string) => {
    setBankEntryForm({
      bankName: preselectedBank || ALLOWED_BANKS[0] || 'PnB',
      type: 'CREDIT',
      amount: '',
      note: '',
    });
    setIsBankModalOpen(true);
  };

  const handleSaveBankEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmt = parseFloat(bankEntryForm.amount);
    if (!numericAmt || numericAmt <= 0) {
      studioToast.error('Invalid Amount', 'Please enter a positive transaction amount.');
      return;
    }

    const isCredit = bankEntryForm.type === 'CREDIT';
    const nextRecords = bankRecords.map((rec) => {
      if (rec.bankName !== bankEntryForm.bankName) return rec;
      return {
        ...rec,
        credit: isCredit ? (Number(rec.credit) || 0) + numericAmt : Number(rec.credit) || 0,
        debit: !isCredit ? (Number(rec.debit) || 0) + numericAmt : Number(rec.debit) || 0,
      };
    });

    const now = new Date();
    const newTx = {
      id: `tx-${Date.now()}`,
      bankName: bankEntryForm.bankName,
      type: bankEntryForm.type,
      amount: numericAmt,
      note:
        bankEntryForm.note.trim() ||
        (isCredit ? 'Manual credit deposit recorded' : 'Manual debit payout recorded'),
      timestamp: now.toISOString(),
      monthKey: now.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }),
    };

    const nextHistory = [newTx, ...transactionHistory];
    try {
      await callFinanceApi('save_bank_and_budget', {
        bankRecords: nextRecords,
        transactionHistory: nextHistory,
      });
      setBankRecords(nextRecords);
      setTransactionHistory(nextHistory);
      setIsBankModalOpen(false);

      studioToast.success(
        'Bank Ledger Updated',
        `${isCredit ? '+' : '-'}${formatCurrency(numericAmt)} on ${bankEntryForm.bankName}`
      );

      await pushActivityAndNotifyCeo(
        `Bank ${isCredit ? 'Credit' : 'Debit'}: ${bankEntryForm.bankName}`,
        'Current Bank Balance',
        `${isCredit ? '+' : '-'}${formatCurrency(numericAmt)} (${newTx.note})`,
        'BANK_BALANCE_UPDATED'
      );
    } catch (err: unknown) {
      studioToast.error('Bank Update Failed', err instanceof Error ? err.message : 'Could not save entry.');
    }
  };

  const handleUpdateBankOpeningBalance = async (bankName: string, newOpeningAmount: number) => {
    const cleanAmount = Number(newOpeningAmount);
    if (!Number.isFinite(cleanAmount) || cleanAmount < 0) {
      studioToast.error('Invalid Balance', 'Opening balance must be zero or positive.');
      return;
    }
    const nextRecords = bankRecords.map((rec) =>
      rec.bankName === bankName ? { ...rec, amount: cleanAmount } : rec
    );
    try {
      await callFinanceApi('save_bank_and_budget', { bankRecords: nextRecords });
      setBankRecords(nextRecords);
      studioToast.success('Opening Balance Updated', `${bankName} set to ${formatCurrency(cleanAmount)}.`);
      await pushActivityAndNotifyCeo(
        `Opening Balance Edited: ${bankName}`,
        'Current Bank Balance',
        `Set ${bankName} opening balance to ${formatCurrency(cleanAmount)}`,
        'BANK_BALANCE_UPDATED'
      );
    } catch (err: unknown) {
      studioToast.error('Update Failed', err instanceof Error ? err.message : 'Could not update opening balance.');
    }
  };

  const handleDeleteBankTransaction = async (txId: string) => {
    const targetTx = transactionHistory.find((t) => t.id === txId);
    if (!targetTx) return;

    const amt = Number(targetTx.amount) || 0;
    const isCredit = targetTx.type === 'CREDIT';
    const nextRecords = bankRecords.map((rec) => {
      if (rec.bankName !== targetTx.bankName) return rec;
      return {
        ...rec,
        credit: isCredit ? Math.max(0, (Number(rec.credit) || 0) - amt) : Number(rec.credit) || 0,
        debit: !isCredit ? Math.max(0, (Number(rec.debit) || 0) - amt) : Number(rec.debit) || 0,
      };
    });
    const nextHistory = transactionHistory.filter((t) => t.id !== txId);

    try {
      await callFinanceApi('save_bank_and_budget', {
        bankRecords: nextRecords,
        transactionHistory: nextHistory,
      });
      setBankRecords(nextRecords);
      setTransactionHistory(nextHistory);
      studioToast.success(
        'Transaction Reversed',
        `Removed ${targetTx.type} ${formatCurrency(amt)} on ${targetTx.bankName}.`
      );
    } catch (err: unknown) {
      studioToast.error('Reverse Failed', err instanceof Error ? err.message : 'Could not delete transaction.');
    }
  };

  const resetBankDataToDefaults = async () => {
    const zeroBanks = buildDefaultZeroBanks();
    try {
      await callFinanceApi('save_bank_and_budget', {
        bankRecords: zeroBanks,
        transactionHistory: [],
      });
      setBankRecords(zeroBanks);
      setTransactionHistory([]);
      studioToast.success('Bank Ledger Cleared', 'Reset all bank balances to ₹ 0 and cleared history.');
      await pushActivityAndNotifyCeo(
        'Bank Balances Cleared',
        'Current Bank Balance',
        'Reset bank ledger values to zero baseline.',
        'BANK_BALANCE_RESET'
      );
    } catch (err: unknown) {
      studioToast.error('Reset Failed', err instanceof Error ? err.message : 'Could not reset bank ledger.');
    }
  };

  const exportTableToExcel = () => {
    const rows = filteredBankRecords.map((r) => ({
      'Sr.No': r.srNo,
      'Bank Name': r.bankName,
      'Opening Amount (INR)': Number(r.amount) || 0,
      'Total Credit (INR)': Number(r.credit) || 0,
      'Total Debit (INR)': Number(r.debit) || 0,
      'Current Bank Balance (INR)': calculateRecordCbb(r),
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Bank Balances');
    XLSX.writeFile(wb, `Archemist_Bank_Balances_${new Date().toISOString().slice(0, 10)}.xlsx`);
    studioToast.success('Excel Exported', 'Bank Balance ledger exported cleanly.');
  };

  // Multi-project workbook upload handler
  const handleProjectsExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsLoadingExcel(true);
    try {
      const parsedProjects = await parseUploadedProjectsExcel(file);
      if (parsedProjects.length === 0) {
        studioToast.error(
          'No Project Data Found',
          'Ensure your Excel sheet contains Category/Particular, Amt/Amount, and Project Name columns.'
        );
        return;
      }

      const merged = mergeProjectFinancialLists(excelProjects, parsedProjects);
      setExcelProjects(merged);
      try {
        localStorage.setItem(STORAGE_KEYS.PROJECTS, JSON.stringify(merged));
      } catch {
        // ignore
      }

      const namesSummary = parsedProjects.map((p: any) => p.name).join(', ');
      studioToast.success('Excel Workbook Imported', `Parsed financials for: ${namesSummary}`);

      await pushActivityAndNotifyCeo(
        `Project Workbook Imported: ${file.name}`,
        'Projects Ledger',
        `Imported ${parsedProjects.length} project block(s): ${namesSummary}`,
        'PROJECT_EXCEL_IMPORTED',
        '',
        namesSummary
      );
    } catch (err: unknown) {
      studioToast.error(
        'Excel Parse Failed',
        err instanceof Error ? err.message : 'Unable to parse Excel workbook.'
      );
    } finally {
      setIsLoadingExcel(false);
      if (e.target) e.target.value = '';
    }
  };

  // Save Project Budget (`public.project_budgets` via /api/finance/state)
  const handleSaveProjectBudget = async (
    project: any,
    budgetPayload: {
      total_sanctioned_budget: number;
      allocated_material_budget: number;
      allocated_labour_budget: number;
    }
  ) => {
    try {
      const upsertRow = {
        project_id: project.id,
        project_name: project.name,
        client_name: project.client_name || project.company_name || null,
        status: project.status || 'Active',
        total_sanctioned_budget: budgetPayload.total_sanctioned_budget,
        allocated_material_budget: budgetPayload.allocated_material_budget,
        allocated_labour_budget: budgetPayload.allocated_labour_budget,
      };

      const res = await callFinanceApi('upsert_project_budget', upsertRow);

      setProjectBudgetsMap((prev) => ({
        ...prev,
        [project.id]: res.budget || { ...(prev[project.id] || {}), ...upsertRow },
      }));

      studioToast.success(
        'Project Budget Saved',
        `Updated sanctioned budget (${formatCurrency(budgetPayload.total_sanctioned_budget)}) for ${project.name}.`
      );

      await pushActivityAndNotifyCeo(
        `Project Budget Updated: ${project.name}`,
        'Projects Budget',
        `Sanctioned: ${formatCurrency(budgetPayload.total_sanctioned_budget)} (Mat: ${formatCurrency(budgetPayload.allocated_material_budget)}, Lab: ${formatCurrency(budgetPayload.allocated_labour_budget)})`,
        'PROJECT_BUDGET_UPDATED',
        project.id,
        project.name
      );
    } catch (err: unknown) {
      studioToast.error('Save Failed', err instanceof Error ? err.message : 'Could not save budget.');
    }
  };

  // Upload Income or Expense .xlsx for a specific CEO Matrix project -> saves into `project_budgets` via /api/finance/state
  const handleUploadProjectSpecificExcel = async (
    project: any,
    file: File,
    sheetKind: 'income' | 'expense'
  ) => {
    setIsLoadingExcel(true);
    try {
      const { rows, summary } = await parseSingleProjectExcelRows(file, {
        sheetKind,
        projectName: project.name,
      });

      if (rows.length === 0) {
        studioToast.error(
          'Empty Sheet',
          `No valid ${sheetKind} rows with amounts found in ${file.name}.`
        );
        return;
      }

      const existingBudget = projectBudgetsMap[project.id] || {};

      const updatePayload: Record<string, unknown> = {
        project_id: project.id,
        project_name: project.name,
        client_name: project.client_name || project.company_name || null,
        status: project.status || 'Active',
        total_sanctioned_budget: Number(existingBudget.total_sanctioned_budget ?? project.ticket_size ?? 0),
        allocated_material_budget: Number(existingBudget.allocated_material_budget ?? 0),
        allocated_labour_budget: Number(existingBudget.allocated_labour_budget ?? 0),
      };

      if (sheetKind === 'expense') {
        updatePayload.total_spent = Number(
          (summary.totalMaterial + summary.totalLabour + summary.totalOtherExpense).toFixed(2)
        );
        updatePayload.excel_expense_data = rows;
      } else {
        updatePayload.total_invoiced_to_client = Number(
          (summary.totalPiBillAmt > 0 ? summary.totalPiBillAmt : summary.totalIncome).toFixed(2)
        );
        updatePayload.total_received_from_client = Number(summary.totalIncome.toFixed(2));
        updatePayload.excel_income_data = rows;
      }

      const res = await callFinanceApi('upsert_project_budget', updatePayload);

      setProjectBudgetsMap((prev) => ({
        ...prev,
        [project.id]: res.budget || { ...(prev[project.id] || {}), ...updatePayload },
      }));

      const totalParsed =
        sheetKind === 'income'
          ? summary.totalIncome
          : summary.totalMaterial + summary.totalLabour + summary.totalOtherExpense;

      studioToast.success(
        `${sheetKind === 'income' ? 'Income' : 'Expense'} Excel Synced`,
        `Stored ${rows.length} rows (${formatCurrency(totalParsed)}) for ${project.name}.`
      );

      await pushActivityAndNotifyCeo(
        `${project.name}: ${sheetKind === 'income' ? 'Income' : 'Expense'} Excel Uploaded`,
        'Projects Ledger',
        `Uploaded ${file.name} (${rows.length} rows, ${formatCurrency(totalParsed)})`,
        'PROJECT_EXCEL_IMPORTED',
        project.id,
        project.name
      );
    } catch (err: unknown) {
      studioToast.error('Upload Failed', err instanceof Error ? err.message : 'Excel parse error.');
    } finally {
      setIsLoadingExcel(false);
    }
  };

  // Single-Document Unified Upload: automatically classifies sections/sheets/rows into Income vs Expense
  const handleUploadProjectUnifiedExcel = async (project: any, file: File) => {
    setIsLoadingExcel(true);
    try {
      const { incomeRows, expenseRows, summary } = await parseProjectExcelAuto(file, {
        projectName: project.name,
      });

      if (incomeRows.length === 0 && expenseRows.length === 0) {
        studioToast.error(
          'Empty Sheet',
          `No valid Income or Expense rows with amounts found in ${file.name}.`
        );
        return;
      }

      const existingBudget =
        projectBudgetsMap[project.id] ||
        (project.pipeline_id ? projectBudgetsMap[project.pipeline_id] : null) ||
        (project.supabase_project_id ? projectBudgetsMap[project.supabase_project_id] : null) ||
        {};
      const targetBudgetProjId = existingBudget.project_id || project.id;

      const hasIncome = incomeRows.length > 0;
      const hasExpense = expenseRows.length > 0;

      const excelExpenseTotal = Number(
        (summary.totalMaterial + summary.totalLabour + summary.totalOtherExpense).toFixed(2)
      );

      const updatePayload: Record<string, unknown> = {
        project_id: targetBudgetProjId,
        project_name: project.name,
        client_name: project.client_name || project.company_name || null,
        status: project.status || 'Active',
        total_sanctioned_budget: Number(existingBudget.total_sanctioned_budget ?? project.ticket_size ?? 0),
        allocated_material_budget: Number(existingBudget.allocated_material_budget ?? 0),
        allocated_labour_budget: Number(existingBudget.allocated_labour_budget ?? 0),
      };

      if (hasExpense) {
        updatePayload.total_spent = excelExpenseTotal;
        updatePayload.excel_expense_data = expenseRows;
      }
      if (hasIncome) {
        updatePayload.total_invoiced_to_client = Number(
          (summary.totalInvoiced > 0 ? summary.totalInvoiced : summary.totalIncome).toFixed(2)
        );
        updatePayload.total_received_from_client = Number(summary.totalIncome.toFixed(2));
        updatePayload.excel_income_data = incomeRows;
      }

      const res = await callFinanceApi('upsert_project_budget', updatePayload);

      setProjectBudgetsMap((prev) => ({
        ...prev,
        [targetBudgetProjId]: res.budget || { ...(prev[targetBudgetProjId] || {}), ...updatePayload },
      }));

      const parts: string[] = [];
      if (hasIncome) {
        parts.push(
          `${incomeRows.length} Income (${formatCurrency(summary.totalIncome)} Rec / ${formatCurrency(summary.totalInvoiced)} Inv)`
        );
      }
      if (hasExpense) {
        parts.push(`${expenseRows.length} Expense (${formatCurrency(excelExpenseTotal)} Paid)`);
      }
      const breakdownText = parts.join(' • ');

      studioToast.success('Finance Sheet Auto-Synced', `${project.name}: ${breakdownText}`);

      await pushActivityAndNotifyCeo(
        `${project.name}: Unified Finance Sheet Uploaded`,
        'Projects Ledger',
        `Uploaded ${file.name} — ${breakdownText}`,
        'PROJECT_EXCEL_IMPORTED',
        project.id,
        project.name
      );
    } catch (err: unknown) {
      studioToast.error('Upload Failed', err instanceof Error ? err.message : 'Excel parse error.');
    } finally {
      setIsLoadingExcel(false);
    }
  };

  // Delete uploaded Income or Expense Excel data for a specific project (`public.project_budgets`)
  const handleDeleteProjectExcel = async (project: any, sheetKind: 'income' | 'expense') => {
    setIsLoadingExcel(true);
    try {
      const existingBudget =
        projectBudgetsMap[project.id] ||
        (project.pipeline_id ? projectBudgetsMap[project.pipeline_id] : null) ||
        (project.supabase_project_id ? projectBudgetsMap[project.supabase_project_id] : null) ||
        {};
      const targetBudgetProjId = existingBudget.project_id || project.id;

      const remainingExpensesTotal = projectExpenses
        .filter(
          (e) =>
            e.project_id === project.id ||
            e.project_id === project.pipeline_id ||
            e.project_id === project.supabase_project_id ||
            (e.project_name && project.name && e.project_name.toLowerCase().trim() === project.name.toLowerCase().trim())
        )
        .reduce((s, e) => s + (Number(e.amount) || 0), 0);

      const matchedProjInvoices = projectInvoices.filter(
        (i) =>
          i.project_id === project.id ||
          i.project_id === project.pipeline_id ||
          i.project_id === project.supabase_project_id ||
          (i.project_name && project.name && i.project_name.toLowerCase().trim() === project.name.toLowerCase().trim())
      );
      const remainingInvoicedTotal = matchedProjInvoices.reduce((s, i) => s + (Number(i.amount) || 0), 0);
      const remainingReceivedTotal = matchedProjInvoices
        .filter((i) => String(i.status || '').toLowerCase() === 'received')
        .reduce((s, i) => s + (Number(i.amount) || 0), 0);

      const updatePayload = {
        project_id: targetBudgetProjId,
        project_name: project.name,
        client_name: project.client_name || project.company_name || null,
        status: project.status || 'Active',
        total_sanctioned_budget: Number(existingBudget.total_sanctioned_budget ?? project.ticket_size ?? 0),
        allocated_material_budget: Number(existingBudget.allocated_material_budget ?? 0),
        allocated_labour_budget: Number(existingBudget.allocated_labour_budget ?? 0),
        total_spent:
          sheetKind === 'expense'
            ? Number(remainingExpensesTotal.toFixed(2))
            : Number(existingBudget.total_spent ?? project.expense ?? 0),
        total_invoiced_to_client:
          sheetKind === 'income'
            ? Number(remainingInvoicedTotal.toFixed(2))
            : Number(existingBudget.total_invoiced_to_client ?? project.invoicedAmount ?? 0),
        total_received_from_client:
          sheetKind === 'income'
            ? Number(remainingReceivedTotal.toFixed(2))
            : Number(existingBudget.total_received_from_client ?? project.receivedAmount ?? 0),
        excel_income_data: sheetKind === 'income' ? [] : existingBudget.excel_income_data || [],
        excel_expense_data: sheetKind === 'expense' ? [] : existingBudget.excel_expense_data || [],
      };

      const res = await callFinanceApi('upsert_project_budget', updatePayload);

      setProjectBudgetsMap((prev) => ({
        ...prev,
        [targetBudgetProjId]: res.budget || updatePayload,
      }));

      setExcelProjects((prev) =>
        prev
          .map((xp) => {
            if (String(xp.name || '').toLowerCase().trim() !== String(project.name || '').toLowerCase().trim()) {
              return xp;
            }
            return sheetKind === 'income'
              ? { ...xp, income: 0, hasIncomeData: false }
              : { ...xp, material: 0, labour: 0, otherExpense: 0, expense: 0 };
          })
          .filter((xp) => (xp.income || 0) > 0 || (xp.expense || 0) > 0)
      );

      studioToast.success(
        `${sheetKind === 'income' ? 'Income' : 'Expense'} Excel Deleted`,
        `Cleared uploaded ${sheetKind} sheet for ${project.name}.`
      );

      await pushActivityAndNotifyCeo(
        `${project.name}: ${sheetKind === 'income' ? 'Income' : 'Expense'} Excel Deleted`,
        'Projects Ledger',
        `Removed uploaded ${sheetKind} Excel data from ${project.name}.`,
        'PROJECT_EXCEL_DELETED',
        project.id,
        project.name
      );
    } catch (err: unknown) {
      studioToast.error('Delete Failed', err instanceof Error ? err.message : 'Could not remove Excel data.');
    } finally {
      setIsLoadingExcel(false);
    }
  };

  const handleClearImportedWorkbooks = () => {
    setExcelProjects([]);
    localStorage.removeItem(STORAGE_KEYS.PROJECTS);
    studioToast.success('Imported Sheets Cleared', 'Removed multi-project imported Excel workbook overrides.');
  };

  // Add Income Entry (`public.finance_invoices`)
  const handleLogInvoice = async (project: any, invoicePayload: any) => {
    try {
      const baseAmount = Math.max(0, Number(invoicePayload.base_amount ?? invoicePayload.amount) || 0);
      const gstPercentage = Math.max(0, Number(invoicePayload.gst_percentage) || 0);
      const gstAmount =
        invoicePayload.gst_percentage !== undefined
          ? Number(((baseAmount * gstPercentage) / 100).toFixed(2))
          : Number(invoicePayload.gst_amount) || 0;
      const totalAmount = Number((baseAmount + gstAmount).toFixed(2));

      const insertObj = {
        project_id: project.id,
        project_name: project.name,
        invoice_number: invoicePayload.invoice_number,
        client_name: invoicePayload.client_name || project.company_name || project.name,
        base_amount: baseAmount,
        amount: baseAmount,
        gst_percentage: gstPercentage,
        gst_amount: gstAmount,
        total_amount: totalAmount,
        status: invoicePayload.status || 'Pending',
        priority: 'Important',
        invoice_date: invoicePayload.invoice_date || new Date().toISOString().slice(0, 10),
        notes: invoicePayload.notes || '',
        created_by: user?.full_name || user?.email || 'Finance Ops',
      };

      const res = await callFinanceApi('create_invoice', insertObj);
      setProjectInvoices((prev) => [res.invoice, ...prev]);

      const displayTotal = Number(res.invoice?.total_amount ?? totalAmount);
      studioToast.success(
        'Income Added',
        `${insertObj.invoice_number} (${formatCurrency(displayTotal)}) linked to ${project.name}.`
      );

      await pushActivityAndNotifyCeo(
        `Income Added: ${insertObj.invoice_number}`,
        'Project Income',
        `${project.name}: ${formatCurrency(displayTotal)} (${insertObj.status})`,
        'INVOICE_LOGGED',
        project.id,
        project.name
      );
    } catch (err: unknown) {
      studioToast.error('Income Error', err instanceof Error ? err.message : 'Could not add income entry.');
    }
  };

  const handleToggleInvoiceStatus = async (inv: any) => {
    const order = ['Pending', 'Received', 'Overdue'];
    const currentIdx = order.indexOf(inv.status);
    const nextStatus = order[(currentIdx + 1) % order.length];
    try {
      const res = await callFinanceApi('update_invoice_status', { id: inv.id, status: nextStatus });
      setProjectInvoices((prev) => prev.map((row) => (row.id === inv.id ? res.invoice || { ...row, status: nextStatus } : row)));
      studioToast.success('Income Updated', `${inv.invoice_number} marked as ${nextStatus}.`);
    } catch (err: unknown) {
      studioToast.error('Update Failed', err instanceof Error ? err.message : 'Could not update income status.');
    }
  };

  const handleDeleteInvoice = async (inv: any) => {
    try {
      await callFinanceApi('delete_invoice', { id: inv.id });
      setProjectInvoices((prev) => prev.filter((row) => row.id !== inv.id));
      studioToast.success('Income Deleted', `Removed ${inv.invoice_number} from ledger.`);
    } catch (err: unknown) {
      studioToast.error('Delete Failed', err instanceof Error ? err.message : 'Could not delete income entry.');
    }
  };

  // Log Expense (`public.finance_expenses`)
  const handleLogExpense = async (project: any, expensePayload: any) => {
    try {
      const baseAmount = Math.max(0, Number(expensePayload.base_amount ?? expensePayload.amount) || 0);
      const gstPercentage = Math.max(0, Number(expensePayload.gst_percentage) || 0);
      const gstAmount =
        expensePayload.gst_percentage !== undefined
          ? Number(((baseAmount * gstPercentage) / 100).toFixed(2))
          : Number(expensePayload.gst_amount) || 0;
      const totalAmount = Number((baseAmount + gstAmount).toFixed(2));

      const insertObj = {
        project_id: project.id,
        project_name: project.name,
        particular: expensePayload.particular,
        vendor_name: expensePayload.vendor_name || '',
        category: expensePayload.category || 'Material',
        base_amount: baseAmount,
        gst_percentage: gstPercentage,
        gst_amount: gstAmount,
        total_amount: totalAmount,
        amount: totalAmount,
        tds_amount: Number(expensePayload.tds_amount) || 0,
        status: expensePayload.status || 'Paid',
        priority: 'High',
        expense_date: expensePayload.expense_date || new Date().toISOString().slice(0, 10),
        remarks: expensePayload.remarks || '',
        created_by: user?.full_name || user?.email || 'Finance Ops',
      };

      const res = await callFinanceApi('create_expense', insertObj);
      setProjectExpenses((prev) => [res.expense, ...prev]);

      const displayTotal = Number(res.expense?.amount ?? totalAmount);
      studioToast.success(
        'Expense Recorded',
        `${insertObj.particular} (${formatCurrency(displayTotal)}) linked to ${project.name}.`
      );

      await pushActivityAndNotifyCeo(
        `Expense Recorded: ${project.name}`,
        'Finance Expenses',
        `${insertObj.category} — ${insertObj.particular}: ${formatCurrency(displayTotal)}`,
        'EXPENSE_LOGGED',
        project.id,
        project.name
      );
    } catch (err: unknown) {
      studioToast.error('Expense Error', err instanceof Error ? err.message : 'Could not log expense.');
    }
  };

  const handleToggleExpenseStatus = async (exp: any) => {
    const order = ['Paid', 'Pending', 'Approved'];
    const currentIdx = order.indexOf(exp.status);
    const nextStatus = order[(currentIdx + 1) % order.length];
    try {
      const res = await callFinanceApi('update_expense_status', { id: exp.id, status: nextStatus });
      setProjectExpenses((prev) => prev.map((row) => (row.id === exp.id ? res.expense || { ...row, status: nextStatus } : row)));
      studioToast.success('Expense Updated', `${exp.particular} marked as ${nextStatus}.`);
    } catch (err: unknown) {
      studioToast.error('Update Failed', err instanceof Error ? err.message : 'Could not update expense status.');
    }
  };

  const handleDeleteExpense = async (exp: any) => {
    try {
      await callFinanceApi('delete_expense', { id: exp.id });
      setProjectExpenses((prev) => prev.filter((row) => row.id !== exp.id));
      studioToast.success('Expense Deleted', `Removed ${exp.particular} from ledger.`);
    } catch (err: unknown) {
      studioToast.error('Delete Failed', err instanceof Error ? err.message : 'Could not delete expense.');
    }
  };

  const handleLogPayroll = async (payrollPayload: any) => {
    try {
      const res = await callFinanceApi('create_payroll', payrollPayload);
      setPayrollRecords((prev) => [res.payroll, ...prev]);
      studioToast.success(
        'Payroll Logged',
        `${payrollPayload.full_name} (${formatCurrency(res.payroll?.net_payable || 0)}) recorded.`
      );
      await pushActivityAndNotifyCeo(
        `Payroll Entry: ${payrollPayload.full_name}`,
        'Payroll Ledger',
        `Net Payable: ${formatCurrency(res.payroll?.net_payable || 0)}`,
        'PAYROLL_LOGGED'
      );
    } catch (err: unknown) {
      studioToast.error('Payroll Error', err instanceof Error ? err.message : 'Could not log payroll.');
    }
  };

  const handleDeletePayroll = async (payrollId: string) => {
    try {
      await callFinanceApi('delete_payroll', { id: payrollId });
      setPayrollRecords((prev) => prev.filter((row) => row.id !== payrollId));
      studioToast.success('Payroll Removed', 'Payroll entry deleted cleanly.');
    } catch (err: unknown) {
      studioToast.error('Delete Failed', err instanceof Error ? err.message : 'Could not delete payroll entry.');
    }
  };

  const handleReloadDefaultWorkbooks = async () => {
    setIsLoadingExcel(true);
    try {
      setExcelProjects([]);
      localStorage.removeItem(STORAGE_KEYS.PROJECTS);
      const headers = await getFinanceAuthHeaders();
      const [cloudRes] = await Promise.all([
        fetch('/api/finance/state', { headers, cache: 'no-store' })
          .then((r) => r.json())
          .catch(() => null),
        fetchLiveSupabaseFinanceData(),
      ]);
      if (cloudRes?.success && cloudRes.state) {
        if (Array.isArray(cloudRes.state.bankRecords)) setBankRecords(cloudRes.state.bankRecords);
        if (Array.isArray(cloudRes.state.transactionHistory)) setTransactionHistory(cloudRes.state.transactionHistory);
        if (Array.isArray(cloudRes.state.budgetIncomes)) setBudgetIncomes(cloudRes.state.budgetIncomes);
        if (Array.isArray(cloudRes.state.budgetExpenses)) setBudgetExpenses(cloudRes.state.budgetExpenses);
      }
      studioToast.success('Sources Synchronized', 'Re-synced live CEO Matrix project ledgers & Finance state.');
      await pushActivityAndNotifyCeo(
        'Finance Sources Synced',
        'Projects Ledger',
        'Synchronized live CEO Matrix project ledgers & cloud financial state.',
        'WORKBOOKS_SYNCED'
      );
    } catch (err) {
      console.warn('Sync failed:', err);
    } finally {
      setIsLoadingExcel(false);
    }
  };

  const handleBudgetSyncToCeo = async (
    title: string,
    message: string,
    projectId = '',
    projectName = ''
  ) => {
    studioToast.success('Published to CEO', 'Budget update transmitted to CEO Dashboard notifications.');
    await pushActivityAndNotifyCeo(title, 'Budget', message, 'BUDGET_UPDATED', projectId, projectName);
  };

  const showToastNotice = (msg: string) => {
    studioToast.info('Finance OS', msg);
  };

  // Unauthorized render guard
  if (!authLoading && user && !hasFinanceAccess) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex flex-col items-center justify-center p-6 text-center">
        <div className="w-16 h-16 rounded-3xl bg-[#053229] text-[#72B0AB] flex items-center justify-center font-bold text-2xl shadow-xl mb-4">
          <Lock className="w-8 h-8 text-[#FE9179]" />
        </div>
        <h2 className="text-xl font-black text-[#053229]">Access Restricted</h2>
        <p className="text-xs text-[#355E58] max-w-sm mt-1 mb-4">
          Finance Hub is restricted exclusively to the Finance Department. Redirecting...
        </p>
        <div className="w-6 h-6 border-2 border-[#053229] border-t-transparent rounded-full animate-spin mx-auto" />
      </div>
    );
  }

  const isFinanceHeadOrCeo =
    isExecutiveRole(user?.department) ||
    String(user?.email || '').toLowerCase().trim() === 'finance@archemist.com' ||
    /(head|lead|chief|cfo|director|vp|controller|admin)/i.test(
      String((user as { designation?: string; role_title?: string } | null)?.designation || (user as { role_title?: string } | null)?.role_title || '')
    );

  const navTabs = [
    { id: 'home', label: 'Overview Hub', icon: Home },
    { id: 'bank-balance', label: 'Bank Balance (CBB)', icon: Landmark },
    { id: 'projects', label: `Projects (${projectsList.length})`, icon: Briefcase },
    { id: 'expense-income', label: 'Expense Sheets & Income', icon: FileSpreadsheet },
    ...(isFinanceHeadOrCeo
      ? [{ id: 'pending-verification', label: 'Pending Verification', icon: ShieldAlert }]
      : []),
    { id: 'budget', label: 'Budget Tracker', icon: PieChart },
    { id: 'custom-module', label: 'Quotations & Builder', icon: FileText },
  ];

  return (
    <div className="min-h-screen text-[#053229] dark:text-[#E1D4C2] pb-16 transition-colors duration-350">
      {/* Top Banner & Hub Identity (Frosted Architectural Glass Header) */}
      <div className="mx-3 sm:mx-6 lg:mx-8 mt-4 rounded-2xl glass-card px-4 sm:px-6 lg:px-8 py-5">
        <div className="w-full flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <div className="p-2.5 rounded-2xl bg-gradient-to-br from-[#053229] to-[#10b981] text-white skeuo-btn">
                <Landmark className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-xl sm:text-2xl font-black tracking-tight text-[#053229] dark:text-white">
                    Finance &amp; Commercial OS
                  </h1>
                  <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-[#10b981]/15 text-emerald-800 dark:text-emerald-300 border border-[#10b981]/30 uppercase">
                    Live Cloud Synced
                  </span>
                </div>
                <p className="text-xs text-[#355E58] dark:text-[#BCDDDC]/80 font-mono mt-0.5">
                  Archemist Commercial Engine &bull; CBB Treasury, Project Budgets, Invoices &amp; Quotations
                </p>
              </div>
            </div>
          </div>

          {/* Quick Actions Strip */}
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setIsDailyTasksOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/15 text-[#053229] dark:text-[#E1D4C2] border border-white/80 dark:border-white/15 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer skeuo-btn"
            >
              <ListTodo className="w-3.5 h-3.5 text-[#10b981]" />
              <span>Daily Tasks</span>
            </button>

            <button
              type="button"
              onClick={() => setIsLeaveModalOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/15 text-[#053229] dark:text-[#E1D4C2] border border-white/80 dark:border-white/15 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer skeuo-btn"
            >
              <CalendarDays className="w-3.5 h-3.5 text-[#10b981]" />
              <span>My Leaves</span>
            </button>

            <button
              type="button"
              onClick={() => setShowCalendar(!showCalendar)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer skeuo-btn ${
                showCalendar
                  ? 'bg-[#053229] text-[#E1D4C2] dark:bg-[#10b981] dark:text-[#031410] border border-[#10b981]/40'
                  : 'bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/15 text-[#053229] dark:text-[#E1D4C2] border border-white/80 dark:border-white/15'
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5" />
              <span>{showCalendar ? 'Close Calendar' : 'Schedule & Attendance'}</span>
            </button>

            <button
              type="button"
              onClick={() => setIsSecurityModalOpen(true)}
              className="px-3.5 py-2 rounded-xl border border-white/80 dark:border-white/15 bg-white/75 dark:bg-white/10 text-xs font-bold text-[#053229] dark:text-[#E1D4C2] hover:bg-white dark:hover:bg-white/15 transition-all flex items-center gap-1.5 cursor-pointer skeuo-btn"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#10b981]" />
              <span>Security</span>
            </button>

            <button
              type="button"
              onClick={openSettings}
              className="px-3.5 py-2 rounded-xl border border-white/80 dark:border-white/15 bg-white/75 dark:bg-white/10 text-xs font-bold text-[#053229] dark:text-[#E1D4C2] hover:bg-white dark:hover:bg-white/15 transition-all flex items-center gap-1.5 cursor-pointer skeuo-btn"
            >
              <Palette className="w-3.5 h-3.5 text-[#10b981]" />
              <span>Appearance</span>
            </button>
          </div>
        </div>

        {/* Recessed Skeuomorphic Sub-Navigation Tabs Track (.skeuo-well) */}
        <div className="mt-5 pt-4 border-t border-[#053229]/10 dark:border-white/10">
          <div className="skeuo-well p-1.5 rounded-2xl flex items-center gap-1.5 overflow-x-auto">
            {navTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => switchTab(tab.id)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-[#053229] text-[#E1D4C2] dark:bg-gradient-to-r dark:from-[#10b981] dark:to-[#0d9488] dark:text-[#031410] skeuo-btn'
                      : 'text-[#355E58] dark:text-[#BCDDDC]/80 hover:text-[#053229] dark:hover:text-white hover:bg-white/50 dark:hover:bg-white/5'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${isActive ? 'text-[#10b981] dark:text-[#031410]' : ''}`} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Content Container */}
      <div className="w-full px-4 sm:px-6 lg:px-8 mt-6 space-y-6">
        {showCalendar && (
          <div className="bg-white dark:bg-[#091513] border border-[#A78D78]/30 rounded-3xl p-6 shadow-sm animate-in fade-in duration-200">
            <div className="flex items-center justify-between mb-4 border-b border-[#A78D78]/20 pb-3">
              <div className="flex items-center gap-2.5">
                <CalendarDays className="w-5 h-5 text-[#72B0AB]" />
                <h3 className="font-bold text-sm text-[#053229] dark:text-[#E1D4C2]">
                  Finance &bull; My Attendance, Schedule &amp; Duty Delegation Ledger
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCalendar(false)}
                className="text-xs font-mono text-[#A78D78] hover:text-[#053229] dark:hover:text-[#E1D4C2] cursor-pointer"
              >
                Close &times;
              </button>
            </div>
            <EmployeePersonalCalendar
              onOpenDailyTasks={() => setIsDailyTasksOpen(true)}
              onOpenLeaveModal={() => setIsLeaveModalOpen(true)}
            />
          </div>
        )}

        {activeTab === 'home' && (
          <HomeView
            bankSummary={bankSummary}
            budgetSummary={budgetSummary}
            projectsList={projectsList}
            recentActivity={recentActivity}
            openTab={openTab}
          />
        )}

        {activeTab === 'bank-balance' && (
          <BankBalanceView
            exportTableToExcel={exportTableToExcel}
            switchTab={switchTab}
            bankSummary={bankSummary}
            bankSearchQuery={bankSearchQuery}
            setBankSearchQuery={setBankSearchQuery}
            selectedBankFilter={selectedBankFilter}
            setSelectedBankFilter={setSelectedBankFilter}
            openBankModal={openBankModal}
            resetBankDataToDefaults={resetBankDataToDefaults}
            filteredBankRecords={filteredBankRecords}
            onUpdateBankOpeningBalance={handleUpdateBankOpeningBalance}
            onDeleteBankTransaction={handleDeleteBankTransaction}
            setHistoryTypeFilter={setHistoryTypeFilter}
            historyTypeFilter={historyTypeFilter}
            historyBankFilter={historyBankFilter}
            setHistoryBankFilter={setHistoryBankFilter}
            groupedHistory={groupedHistory}
          />
        )}

        {activeTab === 'projects' && (
          <ProjectsView
            projectExcelInputRef={projectExcelInputRef}
            handleProjectsExcelUpload={handleProjectsExcelUpload}
            handleReloadDefaultWorkbooks={handleReloadDefaultWorkbooks}
            isLoadingExcel={isLoadingExcel}
            switchTab={switchTab}
            projectsList={projectsList}
            selectedProjectId={selectedProjectId}
            onSelectProjectId={setSelectedProjectId}
            projectInvoices={projectInvoices}
            projectExpenses={projectExpenses}
            onSaveProjectBudget={handleSaveProjectBudget}
            onUploadProjectSpecificExcel={handleUploadProjectSpecificExcel}
            onUploadProjectUnifiedExcel={handleUploadProjectUnifiedExcel}
            onDeleteProjectExcel={handleDeleteProjectExcel}
            importedExcelCount={excelProjects.length}
            onClearImportedWorkbooks={handleClearImportedWorkbooks}
            onLogInvoice={handleLogInvoice}
            onToggleInvoiceStatus={handleToggleInvoiceStatus}
            onDeleteInvoice={handleDeleteInvoice}
            onLogExpense={handleLogExpense}
            onToggleExpenseStatus={handleToggleExpenseStatus}
            onDeleteExpense={handleDeleteExpense}
          />
        )}

        {(activeTab === 'expense-income' || activeTab === 'pending-verification') && (
          <ExpenseIncomeWorkflowView
            key={activeTab}
            projectsList={projectsList}
            selectedProjectId={selectedProjectId}
            onSelectProjectId={setSelectedProjectId}
            initialSubTab={activeTab === 'pending-verification' ? 'pending' : 'upload'}
            onDataChanged={() => {
              void fetchLiveSupabaseFinanceData();
            }}
          />
        )}

        {activeTab === 'budget' && (
          <BudgetView
            switchTab={switchTab}
            budgetIncomes={budgetIncomes}
            setBudgetIncomes={setBudgetIncomes}
            budgetExpenses={budgetExpenses}
            setBudgetExpenses={setBudgetExpenses}
            projectsList={projectsList}
            payrollRecords={payrollRecords}
            selectedProjectId={selectedProjectId}
            onSelectProjectId={setSelectedProjectId}
            onLogPayroll={handleLogPayroll}
            onDeletePayroll={handleDeletePayroll}
            showToast={showToastNotice}
            onSyncBudgetToCeo={handleBudgetSyncToCeo}
          />
        )}

        {activeTab === 'custom-module' && <QuotationPage />}
      </div>

      {/* Bank Entry Modal */}
      {isBankModalOpen && (
        <div className="fixed inset-0 z-[100] bg-[#053229]/70 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-[#A78D78]/30 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-[#053229] text-[#E1D4C2] flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm text-white">Record Bank Transaction</h3>
                <p className="text-[11px] font-mono text-[#BCDDDC]">
                  Updates liquid CBB &amp; streams to CEO Notifications
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsBankModalOpen(false)}
                className="p-1 rounded-lg hover:bg-white/10 text-[#E1D4C2] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveBankEntry} className="p-5 space-y-4">
              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">
                  Approved Bank Account
                </label>
                <select
                  value={bankEntryForm.bankName}
                  onChange={(e) =>
                    setBankEntryForm({ ...bankEntryForm, bankName: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] bg-[#FAF8F5] focus:outline-none cursor-pointer"
                >
                  {ALLOWED_BANKS.map((bank) => (
                    <option key={bank} value={bank}>
                      {bank}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">
                  Transaction Type
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setBankEntryForm({ ...bankEntryForm, type: 'CREDIT' })}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 cursor-pointer transition ${
                      bankEntryForm.type === 'CREDIT'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-[#FAF8F5] text-[#053229] border-[#A78D78]/30'
                    }`}
                  >
                    <ArrowDownLeft className="w-3.5 h-3.5" />
                    <span>Credit (+)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBankEntryForm({ ...bankEntryForm, type: 'DEBIT' })}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 cursor-pointer transition ${
                      bankEntryForm.type === 'DEBIT'
                        ? 'bg-rose-600 text-white border-rose-600'
                        : 'bg-[#FAF8F5] text-[#053229] border-[#A78D78]/30'
                    }`}
                  >
                    <ArrowUpRight className="w-3.5 h-3.5" />
                    <span>Debit (-)</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">
                  Amount (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={bankEntryForm.amount}
                  onChange={(e) =>
                    setBankEntryForm({ ...bankEntryForm, amount: e.target.value })
                  }
                  placeholder="0.00"
                  className="w-full px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-mono font-bold text-[#053229] bg-[#FAF8F5] focus:outline-none"
                />
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">
                  Narration / Remarks
                </label>
                <input
                  type="text"
                  value={bankEntryForm.note}
                  onChange={(e) =>
                    setBankEntryForm({ ...bankEntryForm, note: e.target.value })
                  }
                  placeholder="e.g. Client settlement or vendor payout"
                  className="w-full px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-medium text-[#053229] bg-[#FAF8F5] focus:outline-none"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-[#A78D78]/20">
                <button
                  type="button"
                  onClick={() => setIsBankModalOpen(false)}
                  className="px-4 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#355E58] hover:bg-[#FAF8F5] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-md cursor-pointer"
                >
                  <Plus className="w-4 h-4 text-[#72B0AB]" />
                  <span>Record Entry</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Enterprise App Modals */}
      <DailyTasksModal
        isOpen={isDailyTasksOpen}
        onClose={() => setIsDailyTasksOpen(false)}
        tasks={dailyTasks}
        userName={user?.full_name || 'Finance Associate'}
        department={user?.department || 'finance'}
        userId={user?.id || ''}
        onTasksUpdated={fetchDailyTasks}
      />

      <ApplyLeaveModal
        isOpen={isLeaveModalOpen}
        onClose={() => setIsLeaveModalOpen(false)}
        initialTab="history"
      />

      <SecuritySettingsModal
        isOpen={isSecurityModalOpen}
        onClose={() => setIsSecurityModalOpen(false)}
      />

      <ThemeSettingsModal />
    </div>
  );
}

export default function FinanceHubPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#FAF8F5] flex flex-col items-center justify-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-[#053229] flex items-center justify-center text-[#72B0AB] font-bold text-lg shadow-sm">
            ₹
          </div>
          <div className="w-5 h-5 border-2 border-[#053229] border-t-transparent rounded-full animate-spin" />
        </div>
      }
    >
      <FinanceHubContent />
    </Suspense>
  );
}
