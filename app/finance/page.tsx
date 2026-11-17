'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback, Suspense } from 'react';
import * as XLSX from 'xlsx';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabaseClient';
import { useAuth, getDepartmentHome } from '@/context/AuthContext';
import { isExecutiveRole } from '@/lib/projectAccess';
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
import {
  formatCurrency,
  calculateRecordCbb,
  notifyCeoFinanceEvent,
} from '@/lib/finance/finance';
import {
  ALLOWED_BANKS,
  DEFAULT_BANK_DATA,
  DEFAULT_TRANSACTION_HISTORY,
  DEFAULT_PROJECT_DATA,
  DEFAULT_BUDGET_INCOMES,
  DEFAULT_BUDGET_EXPENSES,
} from '@/lib/finance/financeData';
import {
  loadDefaultFinanceProjects,
  parseUploadedProjectsExcel,
  parseSingleProjectExcelRows,
  mergeProjectFinancialLists,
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

function FinanceHubContent() {
  const { user, loading: authLoading } = useAuth();
  const { openSettings } = useTheme();
  const router = useRouter();
  const searchParams = useSearchParams();

  const urlProjectId = searchParams.get('projectId') || searchParams.get('project');
  const urlTab = searchParams.get('tab');

  const userDept = (user?.department || '').toLowerCase().trim();
  const isExec = isExecutiveRole(user?.department, user?.role_title, user?.designation);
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
    if (urlTab && ['home', 'bank-balance', 'projects', 'budget', 'custom-module'].includes(urlTab)) {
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
  // 1. BANK BALANCE STATE
  // =========================================================================
  const [bankRecords, setBankRecords] = useState<any[]>(() =>
    JSON.parse(JSON.stringify(DEFAULT_BANK_DATA))
  );
  const [transactionHistory, setTransactionHistory] = useState<any[]>(() =>
    DEFAULT_TRANSACTION_HISTORY.map((t) => ({ ...t }))
  );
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
  // 2. LIVE SUPABASE FINANCE STATE + EXCEL WORKBOOKS
  // =========================================================================
  const [excelProjects, setExcelProjects] = useState<any[]>(() =>
    JSON.parse(JSON.stringify(DEFAULT_PROJECT_DATA))
  );
  const [dbProjects, setDbProjects] = useState<any[]>([]);
  const [projectBudgetsMap, setProjectBudgetsMap] = useState<Record<string, any>>({});
  const [projectInvoices, setProjectInvoices] = useState<any[]>([]);
  const [projectExpenses, setProjectExpenses] = useState<any[]>([]);
  const [payrollRecords, setPayrollRecords] = useState<any[]>([]);
  const [isLoadingExcel, setIsLoadingExcel] = useState(false);
  const projectExcelInputRef = useRef<HTMLInputElement | null>(null);

  // =========================================================================
  // 3. BUDGET INCOMES & EXPENSES TABLES STATE
  // =========================================================================
  const [budgetIncomes, setBudgetIncomes] = useState<any[]>(() =>
    JSON.parse(JSON.stringify(DEFAULT_BUDGET_INCOMES))
  );
  const [budgetExpenses, setBudgetExpenses] = useState<any[]>(() =>
    JSON.parse(JSON.stringify(DEFAULT_BUDGET_EXPENSES))
  );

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

  // Fetch live Supabase Finance tables (`project_budgets`, `projects`, `ceo_pipeline_projects`, `finance_invoices`, `finance_expenses`, `payroll_records`)
  const fetchLiveSupabaseFinanceData = useCallback(async () => {
    try {
      const [projRes, pipeRes, budgetsRes, invRes, expRes, payRes] = await Promise.all([
        supabase.from('projects').select('*').order('created_at', { ascending: false }),
        supabase.from('ceo_pipeline_projects').select('*').order('created_at', { ascending: false }),
        supabase.from('project_budgets').select('*').order('updated_at', { ascending: false }),
        supabase.from('finance_invoices').select('*').order('created_at', { ascending: false }),
        supabase.from('finance_expenses').select('*').order('created_at', { ascending: false }),
        supabase.from('payroll_records').select('*').order('created_at', { ascending: false }),
      ]);

      // Build unified live DB project list (deduped by ID and normalized name)
      const combinedDb: any[] = [];
      const seenIds = new Set<string>();
      const seenNames = new Set<string>();

      if (!projRes.error && Array.isArray(projRes.data)) {
        projRes.data.forEach((p: any, idx: number) => {
          if (!p.id || seenIds.has(p.id)) return;
          seenIds.add(p.id);
          const name = (p.project_name || p.name || `Project ${idx + 1}`).trim();
          seenNames.add(name.toLowerCase());
          combinedDb.push({
            id: p.id,
            supabase_project_id: p.id,
            code: p.project_code || `PRJ-${String(idx + 1).padStart(2, '0')}`,
            name,
            company_name: p.company_name || p.client_name || '',
            client_name: p.client_name || p.company_name || '',
            ticket_size: Number(p.budget || p.ticket_size || 0),
            status: p.status || 'Active',
            source: 'supabase',
          });
        });
      }

      if (!pipeRes.error && Array.isArray(pipeRes.data)) {
        pipeRes.data.forEach((cp: any, idx: number) => {
          if (!cp.id || seenIds.has(cp.id)) return;
          const name = (cp.project_name || cp.company_name || `Pipeline ${idx + 1}`).trim();
          const normName = name.toLowerCase();
          if (seenNames.has(normName)) {
            const match = combinedDb.find((c) => c.name.toLowerCase() === normName);
            if (match) {
              match.pipeline_id = cp.id;
              if (!match.ticket_size && cp.ticket_size) match.ticket_size = Number(cp.ticket_size) || 0;
              if (!match.company_name && cp.company_name) match.company_name = cp.company_name;
            }
            return;
          }
          seenIds.add(cp.id);
          seenNames.add(normName);
          combinedDb.push({
            id: cp.id,
            pipeline_id: cp.id,
            code: cp.sr_no || `PIPE-${String(idx + 1).padStart(2, '0')}`,
            name,
            company_name: cp.company_name || cp.referred_by || '',
            client_name: cp.company_name || '',
            ticket_size: Number(cp.ticket_size || 0),
            status: cp.status || 'Lead',
            source: 'supabase',
          });
        });
      }

      setDbProjects(combinedDb);

      if (!budgetsRes.error && Array.isArray(budgetsRes.data)) {
        const bMap: Record<string, any> = {};
        budgetsRes.data.forEach((b: any) => {
          if (b.project_id) bMap[b.project_id] = b;
        });
        setProjectBudgetsMap(bMap);
      }

      if (!invRes.error && Array.isArray(invRes.data)) {
        setProjectInvoices(invRes.data);
      }

      if (!expRes.error && Array.isArray(expRes.data)) {
        setProjectExpenses(expRes.data);
      }

      if (!payRes.error && Array.isArray(payRes.data)) {
        setPayrollRecords(payRes.data);
      }
    } catch (err) {
      console.warn('[Finance] Live Supabase finance fetch notice:', err);
    }
  }, []);

  // Merge Live CEO Dashboard projects + `project_budgets` + `finance_invoices` + `finance_expenses` + Excel seed workbooks
  const projectsList = useMemo(() => {
    const mergedMap = new Map<string, any>();

    // Helper to sum invoices & expenses for a project ID/name
    const computeLedgerSums = (projId: string, projName: string, extraIds: string[] = []) => {
      const idSet = new Set([projId, ...extraIds].filter(Boolean));
      const normName = (projName || '').toLowerCase().trim();

      const invSum = projectInvoices
        .filter(
          (i) =>
            idSet.has(i.project_id) ||
            (i.project_name && normName && i.project_name.toLowerCase().trim() === normName)
        )
        .reduce((s, i) => s + (Number(i.amount) || 0), 0);

      let matSum = 0;
      let labSum = 0;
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
          else matSum += amt;
        });

      return { invSum, matSum, labSum };
    };

    // 1. Seed with Excel projects (`Croda`, `Prj-Keni`, `Prj-Shelly`, or user uploads)
    excelProjects.forEach((xp) => {
      const budgetRow = projectBudgetsMap[xp.id];
      const { invSum, matSum, labSum } = computeLedgerSums(xp.id, xp.name);
      const excelIncSum = Array.isArray(budgetRow?.excel_income_data)
        ? budgetRow.excel_income_data.reduce((s: number, r: any) => s + (Number(r.amount) || 0), 0)
        : 0;
      let excelMatSum = 0;
      let excelLabSum = 0;
      if (Array.isArray(budgetRow?.excel_expense_data)) {
        budgetRow.excel_expense_data.forEach((r: any) => {
          const cat = String(r.category || '').toLowerCase();
          const amt = Number(r.amount) || 0;
          if (cat.includes('labour') || cat.includes('labor')) excelLabSum += amt;
          else excelMatSum += amt;
        });
      }

      const finalIncome = (excelIncSum > 0 ? excelIncSum : Number(xp.income) || 0) + invSum;
      const finalMaterial = (excelMatSum > 0 ? excelMatSum : Number(xp.material) || 0) + matSum;
      const finalLabour = (excelLabSum > 0 ? excelLabSum : Number(xp.labour) || 0) + labSum;

      mergedMap.set(xp.name.toLowerCase().trim(), {
        ...xp,
        total_sanctioned_budget: Number(budgetRow?.total_sanctioned_budget ?? xp.total_sanctioned_budget ?? 0),
        allocated_material_budget: Number(budgetRow?.allocated_material_budget ?? xp.allocated_material_budget ?? 0),
        allocated_labour_budget: Number(budgetRow?.allocated_labour_budget ?? xp.allocated_labour_budget ?? 0),
        excel_income_data: budgetRow?.excel_income_data || xp.excel_income_data || [],
        excel_expense_data: budgetRow?.excel_expense_data || xp.excel_expense_data || [],
        income: Number(finalIncome.toFixed(2)),
        material: Number(finalMaterial.toFixed(2)),
        labour: Number(finalLabour.toFixed(2)),
        expense: Number((finalMaterial + finalLabour).toFixed(2)),
      });
    });

    // 2. Merge live CEO Dashboard projects from Supabase
    dbProjects.forEach((dp) => {
      const budgetRow =
        projectBudgetsMap[dp.id] ||
        (dp.pipeline_id ? projectBudgetsMap[dp.pipeline_id] : null) ||
        (dp.supabase_project_id ? projectBudgetsMap[dp.supabase_project_id] : null);

      const { invSum, matSum, labSum } = computeLedgerSums(
        dp.id,
        dp.name,
        [dp.supabase_project_id, dp.pipeline_id]
      );

      let excelIncSum = 0;
      if (Array.isArray(budgetRow?.excel_income_data)) {
        excelIncSum = budgetRow.excel_income_data.reduce(
          (s: number, r: any) => s + (Number(r.amount) || 0),
          0
        );
      }

      let excelMatSum = 0;
      let excelLabSum = 0;
      if (Array.isArray(budgetRow?.excel_expense_data)) {
        budgetRow.excel_expense_data.forEach((r: any) => {
          const cat = String(r.category || '').toLowerCase();
          const amt = Number(r.amount) || 0;
          if (cat.includes('labour') || cat.includes('labor')) excelLabSum += amt;
          else excelMatSum += amt;
        });
      }

      const normName = dp.name.toLowerCase().trim();
      const existingSeed = mergedMap.get(normName);

      if (existingSeed) {
        mergedMap.set(normName, {
          ...existingSeed,
          ...dp,
          id: dp.id, // Prefer Supabase UUID when URL routes by project.id
          total_sanctioned_budget: Number(budgetRow?.total_sanctioned_budget ?? dp.ticket_size ?? existingSeed.total_sanctioned_budget ?? 0),
          allocated_material_budget: Number(budgetRow?.allocated_material_budget ?? existingSeed.allocated_material_budget ?? 0),
          allocated_labour_budget: Number(budgetRow?.allocated_labour_budget ?? existingSeed.allocated_labour_budget ?? 0),
          excel_income_data: budgetRow?.excel_income_data?.length ? budgetRow.excel_income_data : existingSeed.excel_income_data,
          excel_expense_data: budgetRow?.excel_expense_data?.length ? budgetRow.excel_expense_data : existingSeed.excel_expense_data,
          income: Number(((excelIncSum > 0 ? excelIncSum : existingSeed.income) + invSum).toFixed(2)),
          material: Number(((excelMatSum > 0 ? excelMatSum : existingSeed.material) + matSum).toFixed(2)),
          labour: Number(((excelLabSum > 0 ? excelLabSum : existingSeed.labour) + labSum).toFixed(2)),
          expense: Number(
            (
              (excelMatSum > 0 ? excelMatSum : existingSeed.material) +
              matSum +
              (excelLabSum > 0 ? excelLabSum : existingSeed.labour) +
              labSum
            ).toFixed(2)
          ),
        });
      } else {
        const finalIncome = excelIncSum + invSum;
        const finalMat = excelMatSum + matSum;
        const finalLab = excelLabSum + labSum;
        mergedMap.set(dp.id, {
          ...dp,
          total_sanctioned_budget: Number(budgetRow?.total_sanctioned_budget ?? dp.ticket_size ?? 0),
          allocated_material_budget: Number(budgetRow?.allocated_material_budget ?? 0),
          allocated_labour_budget: Number(budgetRow?.allocated_labour_budget ?? 0),
          excel_income_data: budgetRow?.excel_income_data || [],
          excel_expense_data: budgetRow?.excel_expense_data || [],
          income: Number(finalIncome.toFixed(2)),
          material: Number(finalMat.toFixed(2)),
          labour: Number(finalLab.toFixed(2)),
          expense: Number((finalMat + finalLab).toFixed(2)),
          hasIncomeData: finalIncome > 0,
        });
      }
    });

    return Array.from(mergedMap.values());
  }, [excelProjects, dbProjects, projectBudgetsMap, projectInvoices, projectExpenses]);

  // Initial Hydration & Realtime Subscriptions
  useEffect(() => {
    try {
      const savedBanks = localStorage.getItem(STORAGE_KEYS.BANK_RECORDS);
      if (savedBanks) setBankRecords(JSON.parse(savedBanks));

      const savedTxs = localStorage.getItem(STORAGE_KEYS.TX_HISTORY);
      if (savedTxs) setTransactionHistory(JSON.parse(savedTxs));

      const savedIncomes = localStorage.getItem(STORAGE_KEYS.BUDGET_INCOMES);
      if (savedIncomes) setBudgetIncomes(JSON.parse(savedIncomes));

      const savedExpenses = localStorage.getItem(STORAGE_KEYS.BUDGET_EXPENSES);
      if (savedExpenses) setBudgetExpenses(JSON.parse(savedExpenses));

      const savedActivity = localStorage.getItem(STORAGE_KEYS.RECENT_ACTIVITY);
      if (savedActivity) setRecentActivity(JSON.parse(savedActivity));
    } catch {
      // ignore storage errors
    }

    let isMounted = true;
    (async () => {
      setIsLoadingExcel(true);
      try {
        const savedProjectsRaw = localStorage.getItem(STORAGE_KEYS.PROJECTS);
        const savedProjects = savedProjectsRaw ? JSON.parse(savedProjectsRaw) : [];
        const loadedExcel = await loadDefaultFinanceProjects(DEFAULT_PROJECT_DATA);
        if (isMounted) {
          const merged =
            Array.isArray(savedProjects) && savedProjects.length > 0
              ? mergeProjectFinancialLists(loadedExcel, savedProjects)
              : loadedExcel;
          setExcelProjects(merged);
        }
      } catch (err) {
        console.warn('[Finance] Workbook hydration warning:', err);
      } finally {
        if (isMounted) setIsLoadingExcel(false);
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
  }, [fetchLiveSupabaseFinanceData]);

  // Persist Bank & Budget updates automatically
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.BANK_RECORDS, JSON.stringify(bankRecords));
    } catch {
      // ignore
    }
  }, [bankRecords]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.TX_HISTORY, JSON.stringify(transactionHistory));
    } catch {
      // ignore
    }
  }, [transactionHistory]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.BUDGET_INCOMES, JSON.stringify(budgetIncomes));
    } catch {
      // ignore
    }
  }, [budgetIncomes]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.BUDGET_EXPENSES, JSON.stringify(budgetExpenses));
    } catch {
      // ignore
    }
  }, [budgetExpenses]);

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
      timestamp: now,
      monthKey: now.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }),
    };

    setBankRecords(nextRecords);
    setTransactionHistory((prev) => [newTx, ...prev]);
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
  };

  const resetBankDataToDefaults = async () => {
    setBankRecords(JSON.parse(JSON.stringify(DEFAULT_BANK_DATA)));
    setTransactionHistory(DEFAULT_TRANSACTION_HISTORY.map((t) => ({ ...t })));
    studioToast.success('Bank Data Reset', 'Restored approved bank balances to baseline.');
    await pushActivityAndNotifyCeo(
      'Bank Balances Reset',
      'Current Bank Balance',
      'Reset bank ledger values to initial baseline.',
      'BANK_BALANCE_RESET'
    );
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

  // Save Project Budget (`public.project_budgets`)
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
        project_code: project.code || '',
        company_name: project.company_name || '',
        total_sanctioned_budget: budgetPayload.total_sanctioned_budget,
        allocated_material_budget: budgetPayload.allocated_material_budget,
        allocated_labour_budget: budgetPayload.allocated_labour_budget,
        updated_by: user?.full_name || user?.email || 'Finance Ops',
        updated_at: new Date().toISOString(),
      };

      const { error } = await supabase
        .from('project_budgets')
        .upsert(upsertRow, { onConflict: 'project_id' });

      if (error) {
        console.warn('[project_budgets upsert notice]:', error.message);
      }

      setProjectBudgetsMap((prev) => ({
        ...prev,
        [project.id]: {
          ...(prev[project.id] || {}),
          ...upsertRow,
        },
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

  // Upload Income or Expense .xlsx for a specific CEO Dashboard project -> saves into `project_budgets.excel_income_data` / `excel_expense_data`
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
      const updatePayload: any = {
        project_id: project.id,
        project_name: project.name,
        project_code: project.code || '',
        company_name: project.company_name || '',
        total_sanctioned_budget: Number(existingBudget.total_sanctioned_budget ?? project.ticket_size ?? 0),
        allocated_material_budget: Number(existingBudget.allocated_material_budget ?? 0),
        allocated_labour_budget: Number(existingBudget.allocated_labour_budget ?? 0),
        excel_income_data:
          sheetKind === 'income' ? rows : existingBudget.excel_income_data || [],
        excel_expense_data:
          sheetKind === 'expense' ? rows : existingBudget.excel_expense_data || [],
        updated_by: user?.full_name || user?.email || 'Finance Ops',
        updated_at: new Date().toISOString(),
      };

      const { error } = await supabase
        .from('project_budgets')
        .upsert(updatePayload, { onConflict: 'project_id' });

      if (error) {
        console.warn('[project_budgets excel persist notice]:', error.message);
      }

      setProjectBudgetsMap((prev) => ({
        ...prev,
        [project.id]: updatePayload,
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

  // Log Invoice (`public.finance_invoices`)
  const handleLogInvoice = async (project: any, invoicePayload: any) => {
    try {
      const insertObj = {
        project_id: project.id,
        project_name: project.name,
        invoice_number: invoicePayload.invoice_number,
        client_name: invoicePayload.client_name || project.company_name || project.name,
        amount: invoicePayload.amount,
        gst_amount: invoicePayload.gst_amount || 0,
        status: invoicePayload.status || 'Pending',
        priority: 'Important',
        invoice_date: invoicePayload.invoice_date || new Date().toISOString().slice(0, 10),
        notes: invoicePayload.notes || '',
        created_by: user?.full_name || user?.email || 'Finance Ops',
      };

      const { data, error } = await supabase
        .from('finance_invoices')
        .insert([insertObj])
        .select();

      if (error) {
        console.warn('[finance_invoices insert notice]:', error.message);
      }

      const savedRow =
        data && data[0]
          ? data[0]
          : { id: `inv-local-${Date.now()}`, ...insertObj, created_at: new Date().toISOString() };

      setProjectInvoices((prev) => [savedRow, ...prev]);
      studioToast.success(
        'Invoice Logged',
        `${insertObj.invoice_number} (${formatCurrency(insertObj.amount)}) linked to ${project.name}.`
      );

      await pushActivityAndNotifyCeo(
        `Invoice Logged: ${insertObj.invoice_number}`,
        'Finance Invoices',
        `${project.name}: ${formatCurrency(insertObj.amount)} (${insertObj.status})`,
        'INVOICE_LOGGED',
        project.id,
        project.name
      );
    } catch (err: unknown) {
      studioToast.error('Invoice Error', err instanceof Error ? err.message : 'Could not log invoice.');
    }
  };

  // Log Expense (`public.finance_expenses`)
  const handleLogExpense = async (project: any, expensePayload: any) => {
    try {
      const insertObj = {
        project_id: project.id,
        project_name: project.name,
        particular: expensePayload.particular,
        vendor_name: expensePayload.vendor_name || '',
        category: expensePayload.category || 'Material',
        amount: expensePayload.amount,
        gst_amount: expensePayload.gst_amount || 0,
        tds_amount: expensePayload.tds_amount || 0,
        status: expensePayload.status || 'Paid',
        priority: 'Important',
        expense_date: expensePayload.expense_date || new Date().toISOString().slice(0, 10),
        remarks: expensePayload.remarks || '',
        created_by: user?.full_name || user?.email || 'Finance Ops',
      };

      const { data, error } = await supabase
        .from('finance_expenses')
        .insert([insertObj])
        .select();

      if (error) {
        console.warn('[finance_expenses insert notice]:', error.message);
      }

      const savedRow =
        data && data[0]
          ? data[0]
          : { id: `exp-local-${Date.now()}`, ...insertObj, created_at: new Date().toISOString() };

      setProjectExpenses((prev) => [savedRow, ...prev]);
      studioToast.success(
        'Expense Recorded',
        `${insertObj.particular} (${formatCurrency(insertObj.amount)}) linked to ${project.name}.`
      );

      await pushActivityAndNotifyCeo(
        `Expense Recorded: ${project.name}`,
        'Finance Expenses',
        `${insertObj.category} — ${insertObj.particular}: ${formatCurrency(insertObj.amount)}`,
        'EXPENSE_LOGGED',
        project.id,
        project.name
      );
    } catch (err: unknown) {
      studioToast.error('Expense Error', err instanceof Error ? err.message : 'Could not log expense.');
    }
  };

  const handleReloadDefaultWorkbooks = async () => {
    setIsLoadingExcel(true);
    try {
      const freshExcel = await loadDefaultFinanceProjects(DEFAULT_PROJECT_DATA);
      setExcelProjects(freshExcel);
      localStorage.removeItem(STORAGE_KEYS.PROJECTS);
      await fetchLiveSupabaseFinanceData();
      studioToast.success('Sources Synchronized', 'Re-synced Supabase Finance tables & Excel workbooks.');
      await pushActivityAndNotifyCeo(
        'Finance Sources Synced',
        'Projects Ledger',
        'Synchronized live Supabase Finance ledgers & Excel workbooks.',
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

  const navTabs = [
    { id: 'home', label: 'Overview Hub', icon: Home },
    { id: 'bank-balance', label: 'Bank Balance (CBB)', icon: Landmark },
    { id: 'projects', label: `Projects (${projectsList.length})`, icon: Briefcase },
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
                    Live Supabase Synced
                  </span>
                </div>
                <p className="text-xs text-[#355E58] dark:text-[#BCDDDC]/80 font-mono mt-0.5">
                  Archemist Commercial Engine &bull; CBB Treasury, Project Budgets (`project_budgets`), Invoices &amp; Quotations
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
            onLogInvoice={handleLogInvoice}
            onLogExpense={handleLogExpense}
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
            showToast={showToastNotice}
            onSyncBudgetToCeo={handleBudgetSyncToCeo}
          />
        )}

        {activeTab === 'custom-module' && (
          <QuotationPage
            onSave={() => {
              // Autosave notifications emitted inside CustomModuleView
            }}
          />
        )}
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
