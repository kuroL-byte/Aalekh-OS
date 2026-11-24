'use client';

import { useState, useMemo, Fragment } from 'react';
import {
  Home,
  Plus,
  Trash2,
  RotateCcw,
  Filter,
  ChevronRight,
  ChevronDown,
  FolderPlus,
  Send,
  Building2,
  Users2,
} from 'lucide-react';
import { formatCurrency } from '@/lib/finance/finance';
import { BudgetCohortMatrix } from '@/components/finance/ProjectCharts';
import {
  BUDGET_PRIORITIES,
  INCOME_STATUS_OPTIONS,
  EXPENSE_STATUS_OPTIONS,
} from '@/lib/finance/financeData';

function getPrioritySelectClasses(priority) {
  switch (priority) {
    case 'Critical':
      return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/60';
    case 'Urgent':
      return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60';
    case 'Important':
      return 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800/60';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
  }
}

function getStatusSelectClasses(status) {
  switch (status) {
    case 'Received':
      return 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800/60';
    case 'Paid':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60';
    default:
      return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60';
  }
}

/**
 * @param {{
 *   switchTab: (tab: string) => void,
 *   budgetIncomes?: any[],
 *   setBudgetIncomes?: any,
 *   budgetExpenses?: any[],
 *   setBudgetExpenses?: any,
 *   projectsList?: any[],
 *   payrollRecords?: any[],
 *   selectedProjectId?: string | null,
 *   onSelectProjectId?: (id: string | null) => void,
 *   onLogPayroll?: (payload: any) => Promise<void>,
 *   onDeletePayroll?: (id: string) => Promise<void>,
 *   showToast?: (msg: string) => void,
 *   onSyncBudgetToCeo?: (title: string, message: string, projectId?: string, projectName?: string) => void,
 * }} props
 */
export default function BudgetView({
  switchTab,
  budgetIncomes: externalIncomes,
  setBudgetIncomes: setExternalIncomes,
  budgetExpenses: externalExpenses,
  setBudgetExpenses: setExternalExpenses,
  projectsList = [],
  payrollRecords = [],
  selectedProjectId = null,
  onSelectProjectId,
  onLogPayroll,
  onDeletePayroll,
  showToast,
  onSyncBudgetToCeo,
}) {
  const [localIncomes, setLocalIncomes] = useState([]);
  const [localExpenses, setLocalExpenses] = useState([]);

  const budgetIncomes = externalIncomes ?? localIncomes;
  const setBudgetIncomes = setExternalIncomes ?? setLocalIncomes;
  const budgetExpenses = externalExpenses ?? localExpenses;
  const setBudgetExpenses = setExternalExpenses ?? setLocalExpenses;

  const [incomePriorityFilter, setIncomePriorityFilter] = useState('ALL');
  const [incomeStatusFilter, setIncomeStatusFilter] = useState('ALL');
  const [expensePriorityFilter, setExpensePriorityFilter] = useState('ALL');
  const [expenseStatusFilter, setExpenseStatusFilter] = useState('ALL');
  const [localProjectFilter, setLocalProjectFilter] = useState('ALL');

  // Track which Expense headings are expanded & Payroll Ledger drawer
  const [expandedGroupIds, setExpandedGroupIds] = useState({});
  const [showPayrollDrawer, setShowPayrollDrawer] = useState(false);
  const [savingPayroll, setSavingPayroll] = useState(false);
  const [payrollForm, setPayrollForm] = useState({
    full_name: '',
    month: new Date().toISOString().slice(0, 7),
    base_salary: '',
    ot_bonus_amount: '',
    deductions_amount: '',
    status: 'Draft',
  });

  const selectedProject = useMemo(() => {
    if (!selectedProjectId || selectedProjectId === 'ALL') return null;
    return (
      projectsList.find(
        (p) =>
          p.id === selectedProjectId ||
          p.supabase_project_id === selectedProjectId ||
          p.pipeline_id === selectedProjectId
      ) || null
    );
  }, [projectsList, selectedProjectId]);

  const projectFilter = onSelectProjectId ? selectedProject?.name || 'ALL' : localProjectFilter;
  const setProjectFilter = (val) => {
    setLocalProjectFilter(val);
  };

  const handlePayrollSubmit = async (e) => {
    e.preventDefault();
    if (!onLogPayroll || !payrollForm.full_name.trim()) return;
    setSavingPayroll(true);
    try {
      const baseSalary = Number(payrollForm.base_salary) || 0;
      const otBonus = Number(payrollForm.ot_bonus_amount) || 0;
      const deductions = Number(payrollForm.deductions_amount) || 0;
      const [yrStr, moStr] = String(payrollForm.month || '').split('-');
      await onLogPayroll({
        full_name: payrollForm.full_name.trim(),
        month: payrollForm.month,
        payroll_year: Number(yrStr) || new Date().getFullYear(),
        payroll_month: Number(moStr) || new Date().getMonth() + 1,
        base_salary: baseSalary,
        ot_bonus_amount: otBonus,
        deductions_amount: deductions,
        net_payable: Math.max(0, baseSalary + otBonus - deductions),
        status: payrollForm.status,
      });
      setPayrollForm({
        full_name: '',
        month: payrollForm.month,
        base_salary: '',
        ot_bonus_amount: '',
        deductions_amount: '',
        status: 'Draft',
      });
    } finally {
      setSavingPayroll(false);
    }
  };

  const totalPayrollNet = useMemo(
    () => payrollRecords.reduce((sum, r) => sum + (Number(r.net_payable) || Number(r.base_salary) || 0), 0),
    [payrollRecords]
  );

  const toggleGroupExpand = (groupId) => {
    setExpandedGroupIds((prev) => ({
      ...prev,
      [groupId]: !prev[groupId],
    }));
  };

  const expandAllGroups = () => {
    const next = {};
    budgetExpenses.forEach((g) => {
      next[g.id] = true;
    });
    setExpandedGroupIds(next);
  };

  const collapseAllGroups = () => {
    setExpandedGroupIds({});
  };

  const isAnyExpanded = useMemo(
    () => budgetExpenses.some((g) => expandedGroupIds[g.id]),
    [budgetExpenses, expandedGroupIds]
  );

  // Filtered Income rows
  const filteredIncomes = useMemo(() => {
    return budgetIncomes.filter((item) => {
      const matchPriority =
        incomePriorityFilter === 'ALL' || item.priority === incomePriorityFilter;
      const matchStatus =
        incomeStatusFilter === 'ALL' || item.status === incomeStatusFilter;
      const matchProject =
        projectFilter === 'ALL' ||
        (item.categoryProject || '').toLowerCase().includes(projectFilter.toLowerCase());
      return matchPriority && matchStatus && matchProject;
    });
  }, [budgetIncomes, incomePriorityFilter, incomeStatusFilter, projectFilter]);

  // Filtered Expense groups & items
  const filteredExpenseGroups = useMemo(() => {
    const hasFilter =
      expensePriorityFilter !== 'ALL' ||
      expenseStatusFilter !== 'ALL' ||
      projectFilter !== 'ALL';
    return budgetExpenses
      .map((group) => {
        const items = Array.isArray(group.items) ? group.items : [];
        const filteredItems = items.filter((item) => {
          const matchPriority =
            expensePriorityFilter === 'ALL' || item.priority === expensePriorityFilter;
          const matchStatus =
            expenseStatusFilter === 'ALL' || item.status === expenseStatusFilter;
          const matchProject =
            projectFilter === 'ALL' ||
            (item.project || '').toLowerCase().includes(projectFilter.toLowerCase()) ||
            (group.heading || '').toLowerCase().includes(projectFilter.toLowerCase());
          return matchPriority && matchStatus && matchProject;
        });
        const groupSubtotal = filteredItems.reduce(
          (sum, item) => sum + (Number(item.amount) || 0),
          0
        );
        return {
          ...group,
          filteredItems,
          groupSubtotal,
        };
      })
      .filter((group) => (!hasFilter ? true : group.filteredItems.length > 0));
  }, [budgetExpenses, expensePriorityFilter, expenseStatusFilter, projectFilter]);

  // Totals
  const totalIncomes = useMemo(
    () => filteredIncomes.reduce((sum, item) => sum + (Number(item.amount) || 0), 0),
    [filteredIncomes]
  );

  const totalExpenses = useMemo(
    () =>
      filteredExpenseGroups.reduce((sum, group) => sum + group.groupSubtotal, 0),
    [filteredExpenseGroups]
  );

  // Income Row Handlers
  const handleIncomeChange = (id, field, value) => {
    setBudgetIncomes((prev) =>
      prev.map((row) =>
        row.id === id
          ? {
              ...row,
              [field]: field === 'amount' ? (value === '' ? 0 : parseFloat(value) || 0) : value,
            }
          : row
      )
    );
  };

  const addIncomeRow = () => {
    setBudgetIncomes((prev) => [
      ...prev,
      {
        id: `inc-${Date.now()}`,
        particular: '',
        categoryProject: selectedProject?.name || (projectFilter !== 'ALL' ? projectFilter : ''),
        amount: 0,
        priority: 'Critical',
        status: 'Pending',
        date: '',
      },
    ]);
    if (onSyncBudgetToCeo) {
      onSyncBudgetToCeo(
        'Budget Income Row Added',
        'Added a new projected income item in Finance Budget Ledger.',
        selectedProject?.id,
        selectedProject?.name
      );
    }
  };

  const removeIncomeRow = (id) => {
    setBudgetIncomes((prev) => prev.filter((row) => row.id !== id));
  };

  // Expense Heading & Body Row Handlers
  const addExpenseHeading = () => {
    const newGroupId = `exp-grp-${Date.now()}`;
    const defaultProjName = selectedProject?.name || (projectFilter !== 'ALL' ? projectFilter : 'Other Expenses');
    setBudgetExpenses((prev) => [
      ...prev,
      {
        id: newGroupId,
        heading: selectedProject?.name || 'New Project / Expense Group',
        category: 'Project expenses',
        items: [
          {
            id: `exp-item-${Date.now()}`,
            particular: '',
            amount: 0,
            priority: 'Critical',
            status: 'Pending',
            project: defaultProjName,
            remarks: '',
          },
        ],
      },
    ]);
    setExpandedGroupIds((prev) => ({ ...prev, [newGroupId]: true }));
    if (onSyncBudgetToCeo) {
      onSyncBudgetToCeo(
        'Budget Expense Group Created',
        `Created expense heading in Finance Budget Ledger.`,
        selectedProject?.id,
        selectedProject?.name
      );
    }
  };

  const handleExpenseHeadingChange = (groupId, newHeading) => {
    setBudgetExpenses((prev) =>
      prev.map((group) =>
        group.id === groupId ? { ...group, heading: newHeading } : group
      )
    );
  };

  const removeExpenseHeading = (groupId, e) => {
    e.stopPropagation();
    setBudgetExpenses((prev) => prev.filter((group) => group.id !== groupId));
  };

  const addExpenseItemToGroup = (groupId, e) => {
    if (e) e.stopPropagation();
    setBudgetExpenses((prev) =>
      prev.map((group) =>
        group.id === groupId
          ? {
              ...group,
              items: [
                ...(group.items || []),
                {
                  id: `exp-item-${Date.now()}`,
                  particular: '',
                  amount: 0,
                  priority: 'Critical',
                  status: 'Pending',
                  project: selectedProject?.name || 'Other Expenses',
                  remarks: '',
                },
              ],
            }
          : group
      )
    );
    setExpandedGroupIds((prev) => ({ ...prev, [groupId]: true }));
  };

  const handleExpenseItemChange = (groupId, itemId, field, value) => {
    setBudgetExpenses((prev) =>
      prev.map((group) => {
        if (group.id !== groupId) return group;
        return {
          ...group,
          items: (group.items || []).map((item) =>
            item.id === itemId
              ? {
                  ...item,
                  [field]:
                    field === 'amount'
                      ? value === ''
                        ? 0
                        : parseFloat(value) || 0
                      : value,
                }
              : item
          ),
        };
      })
    );
  };

  const removeExpenseItem = (groupId, itemId) => {
    setBudgetExpenses((prev) =>
      prev.map((group) => {
        if (group.id !== groupId) return group;
        return {
          ...group,
          items: (group.items || []).filter((item) => item.id !== itemId),
        };
      })
    );
  };

  const resetBudgetTables = () => {
    setBudgetIncomes([]);
    setBudgetExpenses([]);
    setIncomePriorityFilter('ALL');
    setIncomeStatusFilter('ALL');
    setExpensePriorityFilter('ALL');
    setExpenseStatusFilter('ALL');
    setProjectFilter('ALL');
    if (onSelectProjectId) onSelectProjectId(null);
    setExpandedGroupIds({});
    if (showToast) showToast('Cleared Budget Income & Expense rows');
    if (onSyncBudgetToCeo) {
      onSyncBudgetToCeo('Budget Ledger Cleared', 'Budget income & expense ledger cleared.');
    }
  };

  return (
    <div className="space-y-6">
      {/* View Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-[#A78D78]/25 dark:border-slate-800 gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <span className="px-2.5 py-0.5 text-xs font-mono font-bold rounded-md bg-[#053229] text-[#E1D4C2] border border-[#72B0AB]/30">
              Module 3
            </span>
            <h2 className="text-xl sm:text-2xl font-bold text-[#053229] dark:text-white tracking-tight">
              Budget &amp; Project Ledger
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-[#355E58] dark:text-slate-400 mt-1">
            Manage Income and Expense budget entries linked to CEO Dashboard projects and studio payroll.
          </p>
        </div>

        <div className="flex items-center flex-wrap gap-2">
          {onSyncBudgetToCeo && (
            <button
              type="button"
              onClick={() =>
                onSyncBudgetToCeo(
                  'Budget Snapshot Published to CEO',
                  `Projected Incomes: ${formatCurrency(totalIncomes)} | Projected Expenses: ${formatCurrency(totalExpenses)}`,
                  selectedProject?.id,
                  selectedProject?.name
                )
              }
              className="px-3.5 py-2 text-xs font-semibold rounded-xl text-[#E1D4C2] bg-[#053229] hover:bg-[#355E58] flex items-center gap-1.5 transition shadow-sm cursor-pointer"
              title="Broadcast current Budget summary to CEO Notification Stream"
            >
              <Send className="w-3.5 h-3.5 text-[#72B0AB]" />
              <span>Publish to CEO</span>
            </button>
          )}
          <button
            onClick={resetBudgetTables}
            className="px-3 py-2 text-xs font-medium text-[#355E58] dark:text-slate-400 hover:text-[#053229] bg-[#FAF8F5] dark:bg-slate-800 border border-[#A78D78]/25 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-700 transition flex items-center gap-1.5 cursor-pointer"
            title="Clear all Income & Expense budget rows"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Clear Rows</span>
          </button>
          <button
            onClick={() => switchTab('home')}
            className="px-3 py-2 text-xs font-semibold rounded-xl border border-[#A78D78]/30 dark:border-slate-700 hover:bg-[#FAF8F5] dark:hover:bg-slate-800 text-[#053229] dark:text-slate-300 flex items-center gap-1.5 transition cursor-pointer"
          >
            <Home className="w-4 h-4 text-[#72B0AB]" />
            <span>Back to Hub</span>
          </button>
        </div>
      </div>

      {/* CEO PROJECTS FILTER & PAYROLL STRIP */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 glass-card rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Building2 className="w-4 h-4 text-[#10b981] shrink-0" />
            <div>
              <span className="text-[10px] font-mono uppercase font-bold text-[#355E58] dark:text-[#BCDDDC]/70 block">
                Filter Budget by Project
              </span>
              <span className="text-xs font-bold text-[#053229] dark:text-white">
                {projectFilter === 'ALL' ? 'Showing All Projects' : `Filtered to: ${projectFilter}`}
              </span>
            </div>
          </div>

          <select
            value={projectFilter}
            onChange={(e) => {
              const val = e.target.value;
              setProjectFilter(val);
              if (val === 'ALL') {
                if (onSelectProjectId) onSelectProjectId(null);
                return;
              }
              const match = projectsList.find((p) => p.name === val);
              if (onSelectProjectId) onSelectProjectId(match ? match.id : null);
            }}
            className="px-3 py-2 rounded-xl skeuo-well text-xs font-bold text-[#053229] dark:text-white outline-none cursor-pointer min-w-[220px]"
          >
            <option value="ALL">All Projects ({projectsList.length})</option>
            {projectsList.map((p) => (
              <option key={p.id} value={p.name}>
                {p.code ? `[${p.code}] ` : ''}{p.name}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => setShowPayrollDrawer((prev) => !prev)}
          className="lg:col-span-4 glass-card rounded-2xl p-4 flex items-center justify-between text-left hover:ring-2 hover:ring-[#10b981]/30 transition cursor-pointer"
          title="Click to view or log studio payroll entries"
        >
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#10b981]/15 text-[#053229] dark:text-[#10b981] flex items-center justify-center">
              <Users2 className="w-4 h-4" />
            </div>
            <div>
              <span className="text-[10px] font-mono uppercase font-bold text-[#355E58] dark:text-[#BCDDDC]/70 block">
                Payroll Ledger {showPayrollDrawer ? '▲' : '▼'}
              </span>
              <span className="text-sm font-black font-mono text-[#053229] dark:text-white">
                {formatCurrency(totalPayrollNet)}
              </span>
            </div>
          </div>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold skeuo-well text-[#355E58] dark:text-[#BCDDDC]">
            {payrollRecords.length} Staff
          </span>
        </button>
      </div>

      {/* EXPANDABLE PAYROLL LEDGER DRAWER */}
      {showPayrollDrawer && (
        <div className="glass-card-static rounded-2xl p-5 space-y-4 border border-[#10b981]/25">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#A78D78]/20">
            <div>
              <h3 className="text-sm font-bold text-[#053229] dark:text-white">
                Studio Payroll Ledger (`public.payroll_records`)
              </h3>
              <p className="text-[11px] font-mono text-[#355E58] dark:text-slate-400">
                Log monthly staff salary disbursements &amp; verify net payable totals
              </p>
            </div>
            <span className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-300">
              Total Net Payable: {formatCurrency(totalPayrollNet)}
            </span>
          </div>

          {onLogPayroll && (
            <form onSubmit={handlePayrollSubmit} className="grid grid-cols-1 sm:grid-cols-6 gap-2.5 items-end bg-[#FAF8F5] dark:bg-slate-800/60 p-3 rounded-xl border border-[#A78D78]/20">
              <div className="sm:col-span-2">
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">Staff Name *</label>
                <input
                  type="text"
                  required
                  value={payrollForm.full_name}
                  onChange={(e) => setPayrollForm({ ...payrollForm, full_name: e.target.value })}
                  placeholder="Full name"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[#A78D78]/30 bg-white dark:bg-slate-900 text-xs outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">Month</label>
                <input
                  type="month"
                  value={payrollForm.month}
                  onChange={(e) => setPayrollForm({ ...payrollForm, month: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[#A78D78]/30 bg-white dark:bg-slate-900 text-xs outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">Base Salary (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={payrollForm.base_salary}
                  onChange={(e) => setPayrollForm({ ...payrollForm, base_salary: e.target.value })}
                  placeholder="0"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[#A78D78]/30 bg-white dark:bg-slate-900 text-xs font-mono outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">Deductions (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  value={payrollForm.deductions_amount}
                  onChange={(e) => setPayrollForm({ ...payrollForm, deductions_amount: e.target.value })}
                  placeholder="0"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[#A78D78]/30 bg-white dark:bg-slate-900 text-xs font-mono outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={savingPayroll}
                className="px-3 py-1.5 rounded-lg bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {savingPayroll ? 'Saving...' : '+ Log Payroll'}
              </button>
            </form>
          )}

          <div className="overflow-x-auto border border-[#A78D78]/20 rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FAF8F5] dark:bg-slate-800 text-[10px] uppercase font-mono text-[#355E58] border-b border-[#A78D78]/20">
                <tr>
                  <th className="py-2 px-3">Staff Member</th>
                  <th className="py-2 px-3">Month</th>
                  <th className="py-2 px-3 text-right">Base Salary</th>
                  <th className="py-2 px-3 text-right">Deductions</th>
                  <th className="py-2 px-3 text-right">Net Payable</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 px-3 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#A78D78]/15">
                {payrollRecords.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-5 text-center text-[#A78D78]">
                      No payroll entries recorded yet. Use the form above to log payroll.
                    </td>
                  </tr>
                ) : (
                  payrollRecords.map((pr) => (
                    <tr key={pr.id} className="hover:bg-[#FAF8F5]/60 dark:hover:bg-slate-800/40">
                      <td className="py-2 px-3 font-semibold text-[#053229] dark:text-white">{pr.full_name}</td>
                      <td className="py-2 px-3 font-mono text-[#355E58] dark:text-slate-300">{pr.month}</td>
                      <td className="py-2 px-3 text-right font-mono">{formatCurrency(pr.base_salary || 0)}</td>
                      <td className="py-2 px-3 text-right font-mono text-rose-600">{formatCurrency(pr.deductions_amount || 0)}</td>
                      <td className="py-2 px-3 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400">
                        {formatCurrency(pr.net_payable || 0)}
                      </td>
                      <td className="py-2 px-3 font-mono text-[10px]">{pr.status || 'Draft'}</td>
                      <td className="py-2 px-3 text-center">
                        {onDeletePayroll && (
                          <button
                            type="button"
                            onClick={() => onDeletePayroll(pr.id)}
                            className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            title="Delete payroll entry"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TWO TABLES SIDE BY SIDE: INCOME (LEFT) & EXPENSE (RIGHT) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* ==================== TABLE 1 (LEFT): INCOME TABLE ==================== */}
        <div className="glass-card-static rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#A78D78]/20 dark:border-slate-800 bg-[#FAF8F5] dark:bg-slate-800/50 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-600"></span>
              <h3 className="text-base font-extrabold text-[#053229] dark:text-white tracking-tight">
                Income
              </h3>
              <span className="px-2 py-0.5 text-xs font-extrabold font-mono rounded-lg bg-blue-50 text-blue-600 border border-blue-200 dark:bg-blue-950/50 dark:text-blue-400 dark:border-blue-800/60">
                Total: {formatCurrency(totalIncomes)}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={addIncomeRow}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] flex items-center gap-1 transition shadow-sm cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-[#72B0AB]" />
                <span>Add Income Row</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-[11px] border-collapse">
              <thead className="bg-[#FAF8F5]/90 dark:bg-slate-800/80 border-b border-[#A78D78]/20 dark:border-slate-800 text-[#355E58] dark:text-slate-300 font-bold uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="py-2 px-1.5 w-10 text-center border-r border-slate-200/70 dark:border-slate-800">
                    Sr.
                  </th>
                  <th className="py-2 px-2 min-w-[130px] border-r border-slate-200/70 dark:border-slate-800">
                    Particular
                  </th>
                  <th className="py-2 px-2 w-28 border-r border-slate-200/70 dark:border-slate-800">
                    Project
                  </th>
                  <th className="py-2 px-2 w-24 text-right border-r border-slate-200/70 dark:border-slate-800">
                    Amount (₹)
                  </th>
                  <th className="py-2 px-2 w-24 border-r border-slate-200/70 dark:border-slate-800">
                    <div className="flex items-center justify-between gap-1">
                      <span>Priority</span>
                      <div
                        className={`relative inline-flex items-center justify-center w-5 h-5 rounded border transition ${
                          incomePriorityFilter !== 'ALL'
                            ? 'bg-blue-50 text-blue-600 border-blue-200 dark:bg-blue-950/60 dark:text-blue-400 dark:border-blue-800'
                            : 'bg-white dark:bg-slate-900 text-slate-400 dark:text-slate-500 border-slate-200 dark:border-slate-700 hover:text-slate-700 dark:hover:text-slate-300'
                        }`}
                      >
                        <Filter className="w-2.5 h-2.5" />
                        <select
                          value={incomePriorityFilter}
                          onChange={(e) => setIncomePriorityFilter(e.target.value)}
                          aria-label="Filter Income by Priority"
                          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                        >
                          <option value="ALL">All</option>
                          {BUDGET_PRIORITIES.map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </th>
                  <th className="py-2 px-2 w-24 border-r border-slate-200/70 dark:border-slate-800">
                    <div className="flex items-center justify-between gap-1">
                      <span>Status</span>
                      <div
                        className={`relative inline-flex items-center justify-center w-5 h-5 rounded border transition ${
                          incomeStatusFilter !== 'ALL'
                            ? 'bg-blue-50 text-blue-600 border-blue-200 dark:bg-blue-950/60 dark:text-blue-400 dark:border-blue-800'
                            : 'bg-white dark:bg-slate-900 text-slate-400 dark:text-slate-500 border-slate-200 dark:border-slate-700 hover:text-slate-700 dark:hover:text-slate-300'
                        }`}
                      >
                        <Filter className="w-2.5 h-2.5" />
                        <select
                          value={incomeStatusFilter}
                          onChange={(e) => setIncomeStatusFilter(e.target.value)}
                          aria-label="Filter Income by Status"
                          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                        >
                          <option value="ALL">All</option>
                          {INCOME_STATUS_OPTIONS.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </th>
                  <th className="py-2 px-2 w-24">Date</th>
                  <th className="py-2 px-1.5 w-14 text-center"></th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800 font-medium">
                {filteredIncomes.map((row, idx) => (
                  <tr
                    key={row.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition group"
                  >
                    <td className="py-1.5 px-1 text-center font-mono text-slate-400 font-semibold border-r border-slate-200/70 dark:border-slate-800">
                      <input
                        type="text"
                        value={row.srNo ?? idx + 1}
                        onChange={(e) => handleIncomeChange(row.id, 'srNo', e.target.value)}
                        className="w-full text-center bg-transparent text-slate-500 dark:text-slate-400 font-mono focus:outline-none focus:bg-slate-50 dark:focus:bg-slate-800 rounded py-0.5"
                      />
                    </td>

                    <td className="py-1.5 px-2 border-r border-slate-200/70 dark:border-slate-800">
                      <input
                        type="text"
                        value={row.particular}
                        onChange={(e) => handleIncomeChange(row.id, 'particular', e.target.value)}
                        placeholder="Income particular..."
                        className="w-full bg-transparent text-[#053229] dark:text-white placeholder-slate-400 dark:placeholder-slate-600 font-semibold focus:outline-none focus:bg-slate-50 dark:focus:bg-slate-800 px-1 py-0.5 rounded"
                      />
                    </td>

                    <td className="py-1.5 px-2 border-r border-slate-200/70 dark:border-slate-800">
                      <select
                        value={row.categoryProject || ''}
                        onChange={(e) =>
                          handleIncomeChange(row.id, 'categoryProject', e.target.value)
                        }
                        className="w-full bg-transparent text-[#355E58] dark:text-slate-300 text-[11px] font-medium focus:outline-none focus:bg-slate-50 dark:focus:bg-slate-800 px-1 py-0.5 rounded cursor-pointer"
                      >
                        <option value="" className="bg-white dark:bg-slate-900">Select Project...</option>
                        <option value="Other Income" className="bg-white dark:bg-slate-900">Other Income</option>
                        <option value="Studio Overhead" className="bg-white dark:bg-slate-900">Studio Overhead</option>
                        {projectsList.map((p) => (
                          <option key={p.id} value={p.name} className="bg-white dark:bg-slate-900">
                            {p.name}
                          </option>
                        ))}
                        {row.categoryProject &&
                          row.categoryProject !== 'Other Income' &&
                          row.categoryProject !== 'Studio Overhead' &&
                          !projectsList.some((p) => p.name === row.categoryProject) && (
                            <option value={row.categoryProject} className="bg-white dark:bg-slate-900">
                              {row.categoryProject}
                            </option>
                          )}
                      </select>
                    </td>

                    <td className="py-1.5 px-2 text-right border-r border-slate-200/70 dark:border-slate-800">
                      <div className="flex items-center justify-end gap-0.5">
                        <span className="text-slate-400 font-mono text-[10px]">₹</span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={row.amount === 0 ? '' : row.amount}
                          onChange={(e) => handleIncomeChange(row.id, 'amount', e.target.value)}
                          placeholder="0"
                          className="w-16 text-right font-mono font-semibold bg-transparent text-[#053229] dark:text-white placeholder-slate-400 focus:outline-none focus:bg-slate-50 dark:focus:bg-slate-800 px-1 py-0.5 rounded"
                        />
                      </div>
                    </td>

                    <td className="py-1.5 px-1.5 border-r border-slate-200/70 dark:border-slate-800">
                      <select
                        value={row.priority}
                        onChange={(e) => handleIncomeChange(row.id, 'priority', e.target.value)}
                        className={`w-full px-1.5 py-0.5 text-[10px] font-bold rounded-md border outline-none cursor-pointer transition ${getPrioritySelectClasses(
                          row.priority
                        )}`}
                      >
                        {BUDGET_PRIORITIES.map((p) => (
                          <option key={p} value={p} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                            {p}
                          </option>
                        ))}
                      </select>
                    </td>

                    <td className="py-1.5 px-1.5 border-r border-slate-200/70 dark:border-slate-800">
                      <select
                        value={row.status}
                        onChange={(e) => handleIncomeChange(row.id, 'status', e.target.value)}
                        className={`w-full px-1.5 py-0.5 text-[10px] font-bold rounded-md border outline-none cursor-pointer transition ${getStatusSelectClasses(
                          row.status
                        )}`}
                      >
                        {INCOME_STATUS_OPTIONS.map((s) => (
                          <option key={s} value={s} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                            {s}
                          </option>
                        ))}
                      </select>
                    </td>

                    <td className="py-1.5 px-2">
                      <input
                        type="text"
                        value={row.date}
                        onChange={(e) => handleIncomeChange(row.id, 'date', e.target.value)}
                        placeholder="DD/MM/YY"
                        className="w-full bg-transparent text-[#355E58] dark:text-slate-300 font-mono text-[10px] placeholder-slate-400 dark:placeholder-slate-600 focus:outline-none focus:bg-slate-50 dark:focus:bg-slate-800 px-1 py-0.5 rounded"
                      />
                    </td>

                    <td className="py-1.5 px-1 text-center">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          onClick={addIncomeRow}
                          className="p-0.5 rounded text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeIncomeRow(row.id)}
                          className="p-0.5 rounded text-slate-300 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}

                {filteredIncomes.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-6 text-center text-slate-400 text-xs">
                      No income rows match current filter.
                    </td>
                  </tr>
                )}
              </tbody>

              <tfoot className="bg-blue-50/50 dark:bg-blue-950/20 border-t-2 border-slate-300 dark:border-slate-700 font-extrabold text-xs">
                <tr>
                  <td colSpan={3} className="py-2.5 px-3 text-blue-600 dark:text-blue-400 tracking-wide border-r border-slate-200/70 dark:border-slate-800">
                    Total
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono text-blue-600 dark:text-blue-400 border-r border-slate-200/70 dark:border-slate-800">
                    {formatCurrency(totalIncomes)}
                  </td>
                  <td colSpan={4}></td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* ==================== TABLE 2 (RIGHT): EXPENSE TABLE ==================== */}
        <div className="rounded-2xl border border-[#A78D78]/25 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
          <div className="px-4 py-3.5 border-b border-[#A78D78]/20 dark:border-slate-800 bg-[#FAF8F5] dark:bg-slate-800/50 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2.5">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500"></span>
                <h3 className="text-base font-extrabold text-[#053229] dark:text-white tracking-tight">
                  Expense
                </h3>
                <span className="px-2 py-0.5 text-xs font-extrabold font-mono rounded-lg bg-rose-50 text-rose-600 border border-rose-200 dark:bg-rose-950/50 dark:text-rose-400 dark:border-rose-800/60">
                  Total: {formatCurrency(totalExpenses)}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={isAnyExpanded ? collapseAllGroups : expandAllGroups}
                className="px-2 py-1 text-[11px] font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[#053229] dark:text-slate-300 hover:bg-slate-100 transition cursor-pointer"
              >
                {isAnyExpanded ? 'Collapse All' : 'Expand All'}
              </button>

              <button
                onClick={addExpenseHeading}
                className="px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-rose-600 hover:bg-rose-700 text-white flex items-center gap-1 transition shadow-sm cursor-pointer"
              >
                <FolderPlus className="w-3 h-3" />
                <span>Add Heading</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-[11px] border-collapse">
              <thead className="bg-[#FAF8F5]/90 dark:bg-slate-800/80 border-b border-[#A78D78]/20 dark:border-slate-800 text-[#355E58] dark:text-slate-300 font-bold uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="py-2 px-1.5 w-10 text-center border-r border-slate-200/70 dark:border-slate-800">
                    Sr.
                  </th>
                  <th className="py-2 px-2 min-w-[140px] border-r border-slate-200/70 dark:border-slate-800">
                    Particular
                  </th>
                  <th className="py-2 px-2 w-24 text-right border-r border-slate-200/70 dark:border-slate-800">
                    Amount (₹)
                  </th>
                  <th className="py-2 px-2 w-24 border-r border-slate-200/70 dark:border-slate-800">
                    <div className="flex items-center justify-between gap-1">
                      <span>Priority</span>
                      <div
                        className={`relative inline-flex items-center justify-center w-5 h-5 rounded border transition ${
                          expensePriorityFilter !== 'ALL'
                            ? 'bg-rose-50 text-rose-600 border-rose-200'
                            : 'bg-white dark:bg-slate-900 text-slate-400 border-slate-200'
                        }`}
                      >
                        <Filter className="w-2.5 h-2.5" />
                        <select
                          value={expensePriorityFilter}
                          onChange={(e) => setExpensePriorityFilter(e.target.value)}
                          aria-label="Filter Expense by Priority"
                          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                        >
                          <option value="ALL">All</option>
                          {BUDGET_PRIORITIES.map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </th>
                  <th className="py-2 px-2 w-24 border-r border-slate-200/70 dark:border-slate-800">
                    <div className="flex items-center justify-between gap-1">
                      <span>Status</span>
                      <div
                        className={`relative inline-flex items-center justify-center w-5 h-5 rounded border transition ${
                          expenseStatusFilter !== 'ALL'
                            ? 'bg-rose-50 text-rose-600 border-rose-200'
                            : 'bg-white dark:bg-slate-900 text-slate-400 border-slate-200'
                        }`}
                      >
                        <Filter className="w-2.5 h-2.5" />
                        <select
                          value={expenseStatusFilter}
                          onChange={(e) => setExpenseStatusFilter(e.target.value)}
                          aria-label="Filter Expense by Status"
                          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                        >
                          <option value="ALL">All</option>
                          {EXPENSE_STATUS_OPTIONS.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </th>
                  <th className="py-2 px-2 w-28 border-r border-slate-200/70 dark:border-slate-800">
                    Project
                  </th>
                  <th className="py-2 px-2 min-w-[110px]">Remarks</th>
                  <th className="py-2 px-1.5 w-14 text-center"></th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800 font-medium">
                {filteredExpenseGroups.map((group, gIdx) => {
                  const isExpanded = Boolean(expandedGroupIds[group.id]);

                  return (
                    <Fragment key={group.id}>
                      <tr
                        onClick={() => toggleGroupExpand(group.id)}
                        className="bg-slate-50/90 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition select-none"
                      >
                        <td className="py-2 px-1 text-center font-mono font-bold text-slate-600 dark:text-slate-300 border-r border-slate-200/70 dark:border-slate-800">
                          {gIdx + 1}
                        </td>

                        <td className="py-1.5 px-2 border-r border-slate-200/70 dark:border-slate-800">
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="flex items-center gap-1.5 flex-1 min-w-0">
                              <span className="p-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 shadow-sm shrink-0">
                                {isExpanded ? (
                                  <ChevronDown className="w-3 h-3 text-rose-600 dark:text-rose-400" />
                                ) : (
                                  <ChevronRight className="w-3 h-3" />
                                )}
                              </span>

                              <input
                                type="text"
                                value={group.heading}
                                onClick={(e) => {
                                  if (isExpanded) e.stopPropagation();
                                }}
                                onChange={(e) =>
                                  handleExpenseHeadingChange(group.id, e.target.value)
                                }
                                className="font-extrabold text-xs text-[#053229] dark:text-white bg-transparent focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-1 focus:ring-rose-500 px-1 py-0.5 rounded w-full cursor-pointer focus:cursor-text"
                              />
                            </div>

                            <span className="px-1.5 py-0.2 text-[9px] font-mono font-semibold rounded-full bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300 shrink-0">
                              {group.filteredItems.length}
                            </span>
                          </div>
                        </td>

                        <td className="py-1.5 px-2 text-right font-mono font-bold text-[#053229] dark:text-white border-r border-slate-200/70 dark:border-slate-800">
                          {formatCurrency(group.groupSubtotal)}
                        </td>

                        <td
                          colSpan={4}
                          className="py-1.5 px-2 text-[10px] text-slate-400 dark:text-slate-500 italic"
                        >
                          {isExpanded ? 'Collapse' : 'Click to expand'}
                        </td>

                        <td className="py-1.5 px-1 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={(e) => addExpenseItemToGroup(group.id, e)}
                              className="p-0.5 rounded text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => removeExpenseHeading(group.id, e)}
                              className="p-0.5 rounded text-slate-300 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </td>
                      </tr>

                      {isExpanded &&
                        group.filteredItems.map((item, itemIdx) => (
                          <tr
                            key={item.id}
                            className="bg-white dark:bg-slate-900 hover:bg-rose-50/20 dark:hover:bg-slate-800/30 transition"
                          >
                            <td className="py-1.5 px-1 text-center font-mono text-[10px] text-slate-400 border-r border-slate-200/70 dark:border-slate-800">
                              <input
                                type="text"
                                value={item.srNo ?? `${gIdx + 1}.${itemIdx + 1}`}
                                onChange={(e) =>
                                  handleExpenseItemChange(
                                    group.id,
                                    item.id,
                                    'srNo',
                                    e.target.value
                                  )
                                }
                                className="w-full text-center bg-transparent text-slate-400 font-mono text-[10px] focus:outline-none rounded py-0.5"
                              />
                            </td>

                            <td className="py-1.5 px-2 pl-5 border-r border-slate-200/70 dark:border-slate-800">
                              <div className="flex items-center gap-1">
                                <span className="text-slate-300 dark:text-slate-600 font-mono select-none">
                                  └
                                </span>
                                <input
                                  type="text"
                                  value={item.particular}
                                  onChange={(e) =>
                                    handleExpenseItemChange(
                                      group.id,
                                      item.id,
                                      'particular',
                                      e.target.value
                                    )
                                  }
                                  placeholder="Expense particular..."
                                  className="w-full bg-transparent text-[#053229] dark:text-slate-200 font-medium focus:outline-none px-1 py-0.5 rounded"
                                />
                              </div>
                            </td>

                            <td className="py-1.5 px-2 text-right border-r border-slate-200/70 dark:border-slate-800">
                              <div className="flex items-center justify-end gap-0.5">
                                <span className="text-slate-400 font-mono text-[10px]">₹</span>
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  value={item.amount === 0 ? '' : item.amount}
                                  onChange={(e) =>
                                    handleExpenseItemChange(
                                      group.id,
                                      item.id,
                                      'amount',
                                      e.target.value
                                    )
                                  }
                                  placeholder="0"
                                  className="w-16 text-right font-mono font-semibold bg-transparent text-[#053229] dark:text-white focus:outline-none px-1 py-0.5 rounded"
                                />
                              </div>
                            </td>

                            <td className="py-1.5 px-1.5 border-r border-slate-200/70 dark:border-slate-800">
                              <select
                                value={item.priority}
                                onChange={(e) =>
                                  handleExpenseItemChange(
                                    group.id,
                                    item.id,
                                    'priority',
                                    e.target.value
                                  )
                                }
                                className={`w-full px-1.5 py-0.5 text-[10px] font-bold rounded-md border outline-none cursor-pointer transition ${getPrioritySelectClasses(
                                  item.priority
                                )}`}
                              >
                                {BUDGET_PRIORITIES.map((p) => (
                                  <option key={p} value={p} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                                    {p}
                                  </option>
                                ))}
                              </select>
                            </td>

                            <td className="py-1.5 px-1.5 border-r border-slate-200/70 dark:border-slate-800">
                              <select
                                value={item.status}
                                onChange={(e) =>
                                  handleExpenseItemChange(
                                    group.id,
                                    item.id,
                                    'status',
                                    e.target.value
                                  )
                                }
                                className={`w-full px-1.5 py-0.5 text-[10px] font-bold rounded-md border outline-none cursor-pointer transition ${getStatusSelectClasses(
                                  item.status
                                )}`}
                              >
                                {EXPENSE_STATUS_OPTIONS.map((s) => (
                                  <option key={s} value={s} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                                    {s}
                                  </option>
                                ))}
                              </select>
                            </td>

                            <td className="py-1.5 px-2 border-r border-slate-200/70 dark:border-slate-800">
                              <select
                                value={item.project || ''}
                                onChange={(e) =>
                                  handleExpenseItemChange(
                                    group.id,
                                    item.id,
                                    'project',
                                    e.target.value
                                  )
                                }
                                className="w-full bg-transparent text-[#355E58] dark:text-slate-300 font-medium text-[11px] focus:outline-none focus:bg-slate-50 dark:focus:bg-slate-800 px-1 py-0.5 rounded cursor-pointer"
                              >
                                <option value="" className="bg-white dark:bg-slate-900">Select Project...</option>
                                <option value="Other Expenses" className="bg-white dark:bg-slate-900">Other Expenses</option>
                                <option value="Studio Overhead" className="bg-white dark:bg-slate-900">Studio Overhead</option>
                                {projectsList.map((p) => (
                                  <option key={p.id} value={p.name} className="bg-white dark:bg-slate-900">
                                    {p.name}
                                  </option>
                                ))}
                                {item.project &&
                                  item.project !== 'Other Expenses' &&
                                  item.project !== 'Studio Overhead' &&
                                  !projectsList.some((p) => p.name === item.project) && (
                                    <option value={item.project} className="bg-white dark:bg-slate-900">
                                      {item.project}
                                    </option>
                                  )}
                              </select>
                            </td>

                            <td className="py-1.5 px-2">
                              <input
                                type="text"
                                value={item.remarks || ''}
                                onChange={(e) =>
                                  handleExpenseItemChange(
                                    group.id,
                                    item.id,
                                    'remarks',
                                    e.target.value
                                  )
                                }
                                placeholder="Remarks..."
                                className="w-full bg-transparent text-[#355E58] dark:text-slate-300 text-[11px] focus:outline-none px-1 py-0.5 rounded"
                              />
                            </td>

                            <td className="py-1.5 px-1 text-center">
                              <div className="flex items-center justify-center gap-1">
                                <button
                                  type="button"
                                  onClick={(e) => addExpenseItemToGroup(group.id, e)}
                                  className="p-0.5 rounded text-slate-400 hover:text-rose-600 transition cursor-pointer"
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => removeExpenseItem(group.id, item.id)}
                                  className="p-0.5 rounded text-slate-300 hover:text-rose-600 transition cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                    </Fragment>
                  );
                })}

                {filteredExpenseGroups.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-6 text-center text-slate-400 text-xs">
                      No expense groups match current filter.
                    </td>
                  </tr>
                )}
              </tbody>

              <tfoot className="bg-rose-50/50 dark:bg-rose-950/20 border-t-2 border-slate-300 dark:border-slate-700 font-extrabold text-xs">
                <tr>
                  <td colSpan={2} className="py-2.5 px-3 text-rose-600 dark:text-rose-400 tracking-wide border-r border-slate-200/70 dark:border-slate-800">
                    Total
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono text-rose-600 dark:text-rose-400 border-r border-slate-200/70 dark:border-slate-800">
                    {formatCurrency(totalExpenses)}
                  </td>
                  <td colSpan={5}></td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>

      {/* Budget Allocation Burn Cohort Matrix */}
      <BudgetCohortMatrix
        projectsList={projectsList}
        budgetIncomes={budgetIncomes}
        budgetExpenses={budgetExpenses}
        projectFilter={projectFilter}
      />
    </div>
  );
}
