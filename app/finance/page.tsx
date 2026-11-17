'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import DailyTasksModal from '@/components/DailyTasksModal';
import ApplyLeaveModal from '@/components/ApplyLeaveModal';
import SecuritySettingsModal from '@/components/SecuritySettingsModal';
import ThemeSettingsModal from '@/components/ThemeSettingsModal';
import EmployeePersonalCalendar from '@/components/EmployeePersonalCalendar';
import {
  Landmark,
  FileSpreadsheet,
  Receipt,
  CreditCard,
  Building2,
  CalendarDays,
  ListTodo,
  ShieldCheck,
  Palette,
  ArrowRight,
  TrendingUp,
  Sparkles,
  Clock,
  Layers,
  ChevronRight,
  Calculator,
  Coins,
  CheckCircle2,
  AlertCircle,
  ExternalLink
} from 'lucide-react';

import { DailyTask } from '@/app/api/tasks/daily/route';

export default function FinanceHubPage() {
  const { user } = useAuth();
  const { openSettings } = useTheme();

  // Modals state
  const [isDailyTasksOpen, setIsDailyTasksOpen] = useState(false);
  const [isLeaveModalOpen, setIsLeaveModalOpen] = useState(false);
  const [isSecurityModalOpen, setIsSecurityModalOpen] = useState(false);
  const [showCalendar, setShowCalendar] = useState(false);
  const [dailyTasks, setDailyTasks] = useState<DailyTask[]>([]);

  const fetchDailyTasks = React.useCallback(async () => {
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

  React.useEffect(() => {
    fetchDailyTasks();
  }, [fetchDailyTasks]);

  return (
    <div className="min-h-screen bg-[#FAF8F5] dark:bg-[#0a1210] text-[#053229] dark:text-[#E1D4C2] pb-16 transition-colors duration-200">
      
      {/* Top Banner & Hub Identity */}
      <div className="bg-[#053229] dark:bg-[#091513] text-[#E1D4C2] border-b border-[#A78D78]/30 px-4 sm:px-6 lg:px-8 py-7 shadow-md">
        <div className="w-full flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <div className="p-2.5 rounded-2xl bg-[#72B0AB]/20 border border-[#72B0AB]/40 text-[#72B0AB]">
                <Landmark className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-xl sm:text-2xl font-black tracking-tight text-[#E1D4C2]">
                    Finance &amp; Commercial Governance Hub
                  </h1>
                  <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-[#72B0AB]/20 text-[#BCDDDC] border border-[#72B0AB]/30 uppercase">
                    Commercial Ops
                  </span>
                </div>
                <p className="text-xs text-[#BCDDDC] font-mono mt-0.5">
                  Archemist Commercial Engine &bull; Client Billings, Vendor Payables, Statutory TDS &amp; Treasury
                </p>
              </div>
            </div>
          </div>

          {/* Quick Actions Strip */}
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setIsDailyTasksOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-[#355E58] hover:bg-[#487a72] text-[#E1D4C2] border border-[#A78D78]/40 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
              title="Daily tasks and execution checklist"
            >
              <ListTodo className="w-3.5 h-3.5 text-[#72B0AB]" />
              <span>Daily Tasks</span>
            </button>

            <button
              type="button"
              onClick={() => setIsLeaveModalOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-[#355E58] hover:bg-[#487a72] text-[#E1D4C2] border border-[#A78D78]/40 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
              title="Apply for leave or view ledger"
            >
              <CalendarDays className="w-3.5 h-3.5 text-[#72B0AB]" />
              <span>My Leaves</span>
            </button>

            <button
              type="button"
              onClick={() => setShowCalendar(!showCalendar)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-xs ${
                showCalendar
                  ? 'bg-[#72B0AB] text-[#053229] border border-[#72B0AB]'
                  : 'bg-[#355E58] hover:bg-[#487a72] text-[#E1D4C2] border border-[#A78D78]/40'
              }`}
              title="View my attendance check-in/out records and duty delegations"
            >
              <CalendarDays className="w-3.5 h-3.5" />
              <span>{showCalendar ? 'Close Calendar' : 'Schedule & Attendance'}</span>
            </button>

            <button
              type="button"
              onClick={() => setIsSecurityModalOpen(true)}
              className="px-3.5 py-2 rounded-xl border border-[#72B0AB]/30 text-xs font-bold text-[#E1D4C2] hover:bg-[#355E58]/50 transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
              title="Password and 2FA settings"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#72B0AB]" />
              <span>Security</span>
            </button>

            <button
              type="button"
              onClick={openSettings}
              className="px-3.5 py-2 rounded-xl border border-[#72B0AB]/30 text-xs font-bold text-[#E1D4C2] hover:bg-[#355E58]/50 transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
              title="Customize theme appearance"
            >
              <Palette className="w-3.5 h-3.5 text-[#72B0AB]" />
              <span>Appearance</span>
            </button>
          </div>
        </div>
      </div>

      <div className="w-full px-4 sm:px-6 lg:px-8 mt-6 space-y-6">

        {/* Collapsible Employee Attendance & Duty Delegation Calendar */}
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

        {/* 4 Financial Benchmark KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          
          {/* Card 1: Petty Cash Vault */}
          <div className="bg-white dark:bg-[#121c19] p-5 rounded-2xl border border-[#A78D78]/25 dark:border-[#72B0AB]/20 shadow-xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#A78D78]">
                Admin Petty Cash Vault
              </span>
              <div className="p-2 rounded-xl bg-emerald-500/15 text-emerald-600">
                <Coins className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-black text-[#053229] dark:text-[#E1D4C2]">
              ₹45,500
            </div>
            <p className="text-[11px] text-[#355E58] dark:text-[#BCDDDC] font-mono flex items-center justify-between">
              <span>Synced with Admin Hub</span>
              <Link href="/admin" className="text-[#72B0AB] font-bold hover:underline flex items-center gap-0.5">
                View &rarr;
              </Link>
            </p>
          </div>

          {/* Card 2: Active Billable Commissions */}
          <div className="bg-white dark:bg-[#121c19] p-5 rounded-2xl border border-[#A78D78]/25 dark:border-[#72B0AB]/20 shadow-xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#A78D78]">
                Active Commissions
              </span>
              <div className="p-2 rounded-xl bg-blue-500/15 text-blue-600">
                <Building2 className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-black text-blue-700 dark:text-blue-400">
              84 Commissions
            </div>
            <p className="text-[11px] text-[#355E58] dark:text-[#BCDDDC] font-mono">
              ₹87.4 Cr active studio portfolio
            </p>
          </div>

          {/* Card 3: Vendor Invoices & Challans */}
          <div className="bg-white dark:bg-[#121c19] p-5 rounded-2xl border border-[#A78D78]/25 dark:border-[#72B0AB]/20 shadow-xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#A78D78]">
                Site Trade Payables
              </span>
              <div className="p-2 rounded-xl bg-amber-500/15 text-amber-600">
                <Receipt className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-black text-amber-700 dark:text-amber-400">
              ₹12.8 Lakh
            </div>
            <p className="text-[11px] text-[#355E58] dark:text-[#BCDDDC] font-mono">
              18 vendor challans awaiting audit
            </p>
          </div>

          {/* Card 4: Operating Run-Rate */}
          <div className="bg-white dark:bg-[#121c19] p-5 rounded-2xl border border-[#A78D78]/25 dark:border-[#72B0AB]/20 shadow-xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#A78D78]">
                Monthly Studio Run-Rate
              </span>
              <div className="p-2 rounded-xl bg-[#72B0AB]/20 text-[#053229] dark:text-[#72B0AB]">
                <TrendingUp className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-black text-[#053229] dark:text-[#E1D4C2]">
              ₹18.4 Lakh
            </div>
            <p className="text-[11px] text-[#355E58] dark:text-[#BCDDDC] font-mono">
              Payroll, site overheads &amp; utilities
            </p>
          </div>

        </div>

        {/* Modular Feature Roadmap & Placeholder Dashboard */}
        <div className="bg-white dark:bg-[#121c19] p-6 rounded-3xl border border-[#A78D78]/25 dark:border-[#72B0AB]/20 shadow-sm space-y-6">
          
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#A78D78]/20">
            <div>
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#72B0AB]" />
                <h3 className="font-extrabold text-base text-[#053229] dark:text-[#E1D4C2]">
                  Commercial Automation Suite &bull; Engineering Roadmap
                </h3>
              </div>
              <p className="text-xs text-[#A78D78] font-mono mt-0.5">
                Next-generation financial ledger modules integrating Architecture, Procurement &amp; HR
              </p>
            </div>

            <span className="px-3 py-1 rounded-full text-[10px] font-mono font-bold bg-[#72B0AB]/20 text-[#053229] dark:text-[#BCDDDC] border border-[#72B0AB]/30 uppercase self-start sm:self-auto">
              Sprint 3 &amp; 4 Scheduled
            </span>
          </div>

          {/* 4 Feature Roadmap Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            
            {/* Feature 1: Milestone Invoicing */}
            <div className="p-5 rounded-2xl bg-[#FAF8F5] dark:bg-black/20 border border-[#A78D78]/20 space-y-3 hover:border-[#72B0AB] transition-all">
              <div className="flex items-start justify-between">
                <div className="p-2.5 rounded-xl bg-blue-500/15 text-blue-600">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <span className="px-2 py-0.5 rounded-md text-[9px] font-mono font-bold bg-blue-500/20 text-blue-800 dark:text-blue-300">
                  Sprint 3 Deployment
                </span>
              </div>
              <div>
                <h4 className="font-bold text-sm text-[#053229] dark:text-[#E1D4C2]">
                  1. Architectural Milestone Invoicing
                </h4>
                <p className="text-xs text-[#355E58] dark:text-[#BCDDDC] mt-1 leading-relaxed">
                  Automatic progressive tax billing triggered directly upon release of Drawing Packages 
                  (Concept &rarr; Working Drawings &rarr; GFC &rarr; Handover) synced with the CEO Matrix.
                </p>
              </div>
              <div className="pt-2 border-t border-black/5 dark:border-white/10 flex items-center justify-between text-[11px] font-mono text-[#A78D78]">
                <span>Data Source: `ceo_pipeline_projects`</span>
                <span className="font-bold text-[#72B0AB]">Pending Schema Merge</span>
              </div>
            </div>

            {/* Feature 2: Vendor Challan Audits */}
            <div className="p-5 rounded-2xl bg-[#FAF8F5] dark:bg-black/20 border border-[#A78D78]/20 space-y-3 hover:border-[#72B0AB] transition-all">
              <div className="flex items-start justify-between">
                <div className="p-2.5 rounded-xl bg-amber-500/15 text-amber-600">
                  <CreditCard className="w-5 h-5" />
                </div>
                <span className="px-2 py-0.5 rounded-md text-[9px] font-mono font-bold bg-amber-500/20 text-amber-800 dark:text-amber-300">
                  Sprint 4 Deployment
                </span>
              </div>
              <div>
                <h4 className="font-bold text-sm text-[#053229] dark:text-[#E1D4C2]">
                  2. Contractor Challans &amp; Site Procurement Reconciliation
                </h4>
                <p className="text-xs text-[#355E58] dark:text-[#BCDDDC] mt-1 leading-relaxed">
                  Three-way matching between Site Engineer Daily Progress Reports (DSR), Procurement Purchase Orders, 
                  and vendor payment challans for concrete, steel, and carpentry.
                </p>
              </div>
              <div className="pt-2 border-t border-black/5 dark:border-white/10 flex items-center justify-between text-[11px] font-mono text-[#A78D78]">
                <span>Data Source: `procurement_orders`</span>
                <span className="font-bold text-[#72B0AB]">Tri-Way Matching Engine</span>
              </div>
            </div>

            {/* Feature 3: Statutory Payroll & TDS */}
            <div className="p-5 rounded-2xl bg-[#FAF8F5] dark:bg-black/20 border border-[#A78D78]/20 space-y-3 hover:border-[#72B0AB] transition-all">
              <div className="flex items-start justify-between">
                <div className="p-2.5 rounded-xl bg-purple-500/15 text-purple-600">
                  <Calculator className="w-5 h-5" />
                </div>
                <span className="px-2 py-0.5 rounded-md text-[9px] font-mono font-bold bg-purple-500/20 text-purple-800 dark:text-purple-300">
                  Sprint 4 Deployment
                </span>
              </div>
              <div>
                <h4 className="font-bold text-sm text-[#053229] dark:text-[#E1D4C2]">
                  3. Automated Payroll, TDS &amp; Attendance Adjustments
                </h4>
                <p className="text-xs text-[#355E58] dark:text-[#BCDDDC] mt-1 leading-relaxed">
                  Real-time salary calculation synced directly with the HR Member Attendance matrix, casual leave balances, 
                  and professional tax withholdings with 1-click bank transfer generation.
                </p>
              </div>
              <div className="pt-2 border-t border-black/5 dark:border-white/10 flex items-center justify-between text-[11px] font-mono text-[#A78D78]">
                <span>Data Source: `hr_attendance_logs`</span>
                <span className="font-bold text-[#72B0AB]">Automated Form-16 Engine</span>
              </div>
            </div>

            {/* Feature 4: Admin Fund Requests Live Sync */}
            <div className="p-5 rounded-2xl bg-[#FAF8F5] dark:bg-black/20 border border-[#A78D78]/20 space-y-3 hover:border-[#72B0AB] transition-all">
              <div className="flex items-start justify-between">
                <div className="p-2.5 rounded-xl bg-emerald-500/15 text-emerald-600">
                  <Coins className="w-5 h-5" />
                </div>
                <span className="px-2 py-0.5 rounded-md text-[9px] font-mono font-bold bg-emerald-500/20 text-emerald-800 dark:text-emerald-300">
                  Active in Admin Hub
                </span>
              </div>
              <div>
                <h4 className="font-bold text-sm text-[#053229] dark:text-[#E1D4C2]">
                  4. Petty Cash Vault &amp; Administrative Ledger
                </h4>
                <p className="text-xs text-[#355E58] dark:text-[#BCDDDC] mt-1 leading-relaxed">
                  Review and audit all studio daily expenditure, office supplies, emergency fuel, and maintenance cash 
                  requests authorized through the 3-tier Admin &rarr; HR &rarr; CEO approval chain.
                </p>
              </div>
              <div className="pt-2 border-t border-black/5 dark:border-white/10 flex items-center justify-between text-[11px] font-mono">
                <span className="text-[#A78D78]">Connected to `/admin`</span>
                <Link
                  href="/admin"
                  className="font-bold text-[#053229] dark:text-[#72B0AB] hover:underline flex items-center gap-1"
                >
                  <span>Launch Admin Hub</span>
                  <ExternalLink className="w-3 h-3" />
                </Link>
              </div>
            </div>

          </div>

          {/* Quick Notice Banner */}
          <div className="p-4 rounded-2xl bg-[#FAF8F5] dark:bg-black/30 border border-[#A78D78]/20 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#72B0AB] shrink-0" />
              <span className="text-[#355E58] dark:text-[#BCDDDC]">
                Finance Hub is operating in <strong>Stage 1 Pilot Mode</strong>. Daily Tasks, Leaves, and Security management are fully operational.
              </span>
            </div>
            <Link
              href="/dashboard"
              className="text-xs font-bold text-[#053229] dark:text-[#72B0AB] hover:underline shrink-0"
            >
              Return to Cockpit &rarr;
            </Link>
          </div>

        </div>

      </div>

      {/* Support Modals */}
      <DailyTasksModal
        isOpen={isDailyTasksOpen}
        onClose={() => setIsDailyTasksOpen(false)}
        tasks={dailyTasks}
        userName={user?.full_name || 'Finance Lead'}
        department="finance"
        userId={user?.id || ''}
        onTasksUpdated={fetchDailyTasks}
      />

      <ApplyLeaveModal
        isOpen={isLeaveModalOpen}
        onClose={() => setIsLeaveModalOpen(false)}
        initialTab="apply"
      />

      <SecuritySettingsModal
        isOpen={isSecurityModalOpen}
        onClose={() => setIsSecurityModalOpen(false)}
      />

      <ThemeSettingsModal />

    </div>
  );
}
