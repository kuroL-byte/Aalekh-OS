'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { createClient } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';
import { studioToast } from '@/lib/toast';
import { isExecutiveRole } from '@/lib/projectAccess';
import {
  Wallet,
  Receipt,
  CheckCircle2,
  Clock,
  XCircle,
  AlertTriangle,
  Plus,
  Search,
  Filter,
  DollarSign,
  Building2,
  ArrowRight,
  ShieldCheck,
  Calendar,
  FileText,
  User,
  Sparkles,
  TrendingDown,
  ChevronRight,
  Download,
  RefreshCw,
  SlidersHorizontal,
  Coins,
  Store,
  Layers,
  Check,
  X,
  ListTodo,
  CalendarDays
} from 'lucide-react';
import DailyTasksModal from '@/components/DailyTasksModal';
import EmployeePersonalCalendar from '@/components/EmployeePersonalCalendar';

export type FundCategory = 'Petty Cash' | 'Daily Needs' | 'Office Supplies' | 'Maintenance' | 'Emergency';
export type FundStatus = 'PENDING_HR' | 'PENDING_CEO' | 'APPROVED' | 'REJECTED';

export interface FundRequestItem {
  id: string;
  requester_id: string;
  title: string;
  amount: number;
  category: FundCategory;
  description?: string;
  status: FundStatus;
  hr_approved_by?: string;
  hr_approved_at?: string;
  ceo_approved_by?: string;
  ceo_approved_at?: string;
  created_at: string;
  requester?: {
    full_name: string;
    email: string;
    department: string;
  };
  hr_approver?: {
    full_name: string;
  };
  ceo_approver?: {
    full_name: string;
  };
}

export interface DailySpendItem {
  id: string;
  spend_date: string;
  title: string;
  amount: number;
  category: string;
  logged_by?: string;
  created_at: string;
  logger?: {
    full_name: string;
  };
}

// Initial demo seed for fallback when Supabase table isn't migrated yet
const INITIAL_FUND_REQUESTS: FundRequestItem[] = [
  {
    id: 'fr-demo-1',
    requester_id: 'admin-1',
    title: 'Site Emergency Generator Fuel & Daily Diesel Needs',
    amount: 4500,
    category: 'Emergency',
    description: 'Urgent fuel required for generator during concrete casting at Pune Villa site.',
    status: 'PENDING_CEO',
    hr_approved_by: 'hr-1',
    hr_approved_at: new Date(Date.now() - 3600000 * 4).toISOString(),
    created_at: new Date(Date.now() - 3600000 * 8).toISOString(),
    requester: { full_name: 'Pooja Shinde (Office Admin)', email: 'admin@archemist.com', department: 'admin' },
    hr_approver: { full_name: 'Gauri Potekar (HR)' },
  },
  {
    id: 'fr-demo-2',
    requester_id: 'admin-1',
    title: 'Studio Printing Rolls, A0 Paper & Drafting Plotter Ink',
    amount: 6800,
    category: 'Office Supplies',
    description: 'Architectural blueprint printing cartridges and tracing sheets for client presentation.',
    status: 'PENDING_HR',
    created_at: new Date(Date.now() - 3600000 * 2).toISOString(),
    requester: { full_name: 'Pooja Shinde (Office Admin)', email: 'admin@archemist.com', department: 'admin' },
  },
  {
    id: 'fr-demo-3',
    requester_id: 'admin-1',
    title: 'Weekly Pantry Supplies, Mineral Water & Studio Cleaning Consumables',
    amount: 3200,
    category: 'Daily Needs',
    description: 'Weekly milk, tea, coffee supplies, cleaning liquids and meeting refreshments.',
    status: 'APPROVED',
    hr_approved_by: 'hr-1',
    hr_approved_at: new Date(Date.now() - 86400000 * 2).toISOString(),
    ceo_approved_by: 'ceo-1',
    ceo_approved_at: new Date(Date.now() - 86400000 * 1.5).toISOString(),
    created_at: new Date(Date.now() - 86400000 * 3).toISOString(),
    requester: { full_name: 'Pooja Shinde (Office Admin)', email: 'admin@archemist.com', department: 'admin' },
    hr_approver: { full_name: 'Gauri Potekar (HR)' },
    ceo_approver: { full_name: 'Rohit Kadam (CEO)' },
  },
  {
    id: 'fr-demo-4',
    requester_id: 'admin-1',
    title: 'HVAC Aircon Servicing & Studio Filter Replacement',
    amount: 2800,
    category: 'Maintenance',
    description: 'Routine maintenance for 3 AC cassette units in the main architectural drafting hall.',
    status: 'APPROVED',
    hr_approved_by: 'hr-1',
    hr_approved_at: new Date(Date.now() - 86400000 * 4).toISOString(),
    ceo_approved_by: 'ceo-1',
    ceo_approved_at: new Date(Date.now() - 86400000 * 3.5).toISOString(),
    created_at: new Date(Date.now() - 86400000 * 5).toISOString(),
    requester: { full_name: 'Pooja Shinde (Office Admin)', email: 'admin@archemist.com', department: 'admin' },
    hr_approver: { full_name: 'Gauri Potekar (HR)' },
    ceo_approver: { full_name: 'Rohit Kadam (CEO)' },
  },
];

const INITIAL_DAILY_SPENDS: DailySpendItem[] = [
  {
    id: 'ds-demo-1',
    spend_date: new Date().toISOString().split('T')[0],
    title: 'Courier & Architectural Drawing Dispatch to PMC',
    amount: 650,
    category: 'Daily Needs',
    created_at: new Date().toISOString(),
    logger: { full_name: 'Pooja Shinde (Admin)' },
  },
  {
    id: 'ds-demo-2',
    spend_date: new Date().toISOString().split('T')[0],
    title: 'Meeting Refreshments for Client Commission Review',
    amount: 820,
    category: 'Daily Needs',
    created_at: new Date().toISOString(),
    logger: { full_name: 'Pooja Shinde (Admin)' },
  },
  {
    id: 'ds-demo-3',
    spend_date: new Date(Date.now() - 86400000).toISOString().split('T')[0],
    title: 'Electrical Extension Boards & Adapters for Site Engineers',
    amount: 1450,
    category: 'Office Supplies',
    created_at: new Date(Date.now() - 86400000).toISOString(),
    logger: { full_name: 'Pooja Shinde (Admin)' },
  },
];

export default function AdminDepartmentPage() {
  const { user } = useAuth();
  const supabase = createClient();

  // Active view tab
  const [activeTab, setActiveTab] = useState<'requests' | 'spends' | 'policy' | 'attendance'>('requests');

  // Fund Requests Data & Filters
  const [requests, setRequests] = useState<FundRequestItem[]>([]);
  const [spends, setSpends] = useState<DailySpendItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState('');

  // Modals
  const [isRaiseModalOpen, setIsRaiseModalOpen] = useState(false);
  const [isLogSpendModalOpen, setIsLogSpendModalOpen] = useState(false);
  const [selectedRequestForDetail, setSelectedRequestForDetail] = useState<FundRequestItem | null>(null);
  const [isDailyTasksOpen, setIsDailyTasksOpen] = useState(false);

  // New Request Form
  const [newTitle, setNewTitle] = useState('');
  const [newAmount, setNewAmount] = useState('');
  const [newCategory, setNewCategory] = useState<FundCategory>('Petty Cash');
  const [newDescription, setNewDescription] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // New Spend Form
  const [spendTitle, setSpendTitle] = useState('');
  const [spendAmount, setSpendAmount] = useState('');
  const [spendCategory, setSpendCategory] = useState('Petty Cash');
  const [spendDate, setSpendDate] = useState(new Date().toISOString().split('T')[0]);

  // Roles determination
  const userDept = (user?.department || '').toLowerCase().trim();
  const isSuperAdmin = userDept === 'super_admin';
  const isCEO = isExecutiveRole(
    user?.department,
    user?.role_title,
    user?.designation,
    user?.email,
    user?.full_name
  );
  const isHR = userDept === 'hr' || isCEO;
  const isAdmin = userDept === 'admin' || isHR;

  // 1. Fetch Fund Requests & Daily Spends
  const fetchData = useCallback(async () => {
    setLoading(true);
    let loadedRequests = false;
    let loadedSpends = false;

    // A. Query Supabase for Fund Requests
    try {
      const { data, error } = await supabase
        .from('fund_requests')
        .select(`
          id,
          requester_id,
          title,
          amount,
          category,
          description,
          status,
          hr_approved_by,
          hr_approved_at,
          ceo_approved_by,
          ceo_approved_at,
          created_at,
          requester:user_profiles!requester_id(full_name, email, department),
          hr_approver:user_profiles!hr_approved_by(full_name),
          ceo_approver:user_profiles!ceo_approved_by(full_name)
        `)
        .order('created_at', { ascending: false });

      if (!error && data && data.length > 0) {
        setRequests(data as any);
        loadedRequests = true;
      }
    } catch {
      // Table not yet migrated
    }

    if (!loadedRequests) {
      // Fallback to local storage or initial demo data
      try {
        const stored = localStorage.getItem('archemist_fund_requests');
        if (stored) {
          setRequests(JSON.parse(stored));
        } else {
          setRequests(INITIAL_FUND_REQUESTS);
          localStorage.setItem('archemist_fund_requests', JSON.stringify(INITIAL_FUND_REQUESTS));
        }
      } catch {
        setRequests(INITIAL_FUND_REQUESTS);
      }
    }

    // B. Query Supabase for Daily Spends
    try {
      const { data, error } = await supabase
        .from('daily_spends')
        .select(`
          id,
          spend_date,
          title,
          amount,
          category,
          logged_by,
          created_at,
          logger:user_profiles!logged_by(full_name)
        `)
        .order('spend_date', { ascending: false });

      if (!error && data && data.length > 0) {
        setSpends(data as any);
        loadedSpends = true;
      }
    } catch {
      // Table not yet migrated
    }

    if (!loadedSpends) {
      try {
        const storedSpends = localStorage.getItem('archemist_daily_spends');
        if (storedSpends) {
          setSpends(JSON.parse(storedSpends));
        } else {
          setSpends(INITIAL_DAILY_SPENDS);
          localStorage.setItem('archemist_daily_spends', JSON.stringify(INITIAL_DAILY_SPENDS));
        }
      } catch {
        setSpends(INITIAL_DAILY_SPENDS);
      }
    }

    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    fetchData();

    // Setup Supabase Realtime subscription
    const channel = supabase
      .channel('fund_requests_realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'fund_requests' },
        () => {
          fetchData();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchData, supabase]);

  // Save fallback requests to localStorage
  const persistRequestsFallback = (updated: FundRequestItem[]) => {
    setRequests(updated);
    try {
      localStorage.setItem('archemist_fund_requests', JSON.stringify(updated));
    } catch {}
  };

  // Save fallback spends to localStorage
  const persistSpendsFallback = (updated: DailySpendItem[]) => {
    setSpends(updated);
    try {
      localStorage.setItem('archemist_daily_spends', JSON.stringify(updated));
    } catch {}
  };

  // 2. Create Fund Request
  const handleRaiseRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(newAmount);
    if (!newTitle.trim() || isNaN(amt) || amt <= 0) {
      studioToast.error('Invalid Request', 'Please enter a valid title and positive amount.');
      return;
    }

    setIsSubmitting(true);
    const newReq: FundRequestItem = {
      id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `fr-${Date.now()}`,
      requester_id: user?.id || 'admin-user',
      title: newTitle.trim(),
      amount: amt,
      category: newCategory,
      description: newDescription.trim() || undefined,
      status: 'PENDING_HR',
      created_at: new Date().toISOString(),
      requester: {
        full_name: user?.full_name || 'Office Admin',
        email: user?.email || 'admin@archemist.com',
        department: user?.department || 'admin',
      },
    };

    // Try Supabase insert
    try {
      await supabase.from('fund_requests').insert({
        id: newReq.id,
        requester_id: user?.id,
        title: newReq.title,
        amount: newReq.amount,
        category: newReq.category,
        description: newReq.description,
        status: 'PENDING_HR',
      });
    } catch {
      // Handled via local storage fallback
    }

    const updated = [newReq, ...requests];
    persistRequestsFallback(updated);

    studioToast.success(
      'Fund Request Raised',
      `₹${amt.toLocaleString('en-IN')} for "${newReq.title}" submitted to HR for approval.`
    );

    setNewTitle('');
    setNewAmount('');
    setNewDescription('');
    setIsRaiseModalOpen(false);
    setIsSubmitting(false);
  };

  // 3. Log Daily Spend
  const handleLogSpend = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(spendAmount);
    if (!spendTitle.trim() || isNaN(amt) || amt <= 0) {
      studioToast.error('Invalid Spend', 'Please enter a valid spend title and amount.');
      return;
    }

    const newSpend: DailySpendItem = {
      id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `ds-${Date.now()}`,
      spend_date: spendDate,
      title: spendTitle.trim(),
      amount: amt,
      category: spendCategory,
      logged_by: user?.id || 'admin-user',
      created_at: new Date().toISOString(),
      logger: {
        full_name: user?.full_name || 'Office Admin',
      },
    };

    try {
      await supabase.from('daily_spends').insert({
        id: newSpend.id,
        spend_date: newSpend.spend_date,
        title: newSpend.title,
        amount: newSpend.amount,
        category: newSpend.category,
        logged_by: user?.id,
      });
    } catch {}

    const updated = [newSpend, ...spends];
    persistSpendsFallback(updated);

    studioToast.success(
      'Daily Spend Logged',
      `₹${amt.toLocaleString('en-IN')} recorded in studio petty cash ledger.`
    );

    setSpendTitle('');
    setSpendAmount('');
    setIsLogSpendModalOpen(false);
  };

  // 4. Approval Workflows
  // Stage 1: HR Approval (Pending HR -> Pending CEO)
  const handleHrApprove = async (item: FundRequestItem) => {
    const updated = requests.map((r) => {
      if (r.id === item.id) {
        return {
          ...r,
          status: 'PENDING_CEO' as FundStatus,
          hr_approved_by: user?.id,
          hr_approved_at: new Date().toISOString(),
          hr_approver: { full_name: user?.full_name || 'HR Lead' },
        };
      }
      return r;
    });

    try {
      await supabase
        .from('fund_requests')
        .update({
          status: 'PENDING_CEO',
          hr_approved_by: user?.id,
          hr_approved_at: new Date().toISOString(),
        })
        .eq('id', item.id);
    } catch {}

    persistRequestsFallback(updated);
    studioToast.success(
      'HR Approval Granted',
      `Request forwarded to CEO Rohit Kadam for final financial sign-off.`
    );
  };

  // Stage 1 Rejection by HR
  const handleHrReject = async (item: FundRequestItem) => {
    const updated = requests.map((r) => {
      if (r.id === item.id) {
        return {
          ...r,
          status: 'REJECTED' as FundStatus,
          hr_approved_by: user?.id,
          hr_approved_at: new Date().toISOString(),
          hr_approver: { full_name: user?.full_name || 'HR Lead' },
        };
      }
      return r;
    });

    try {
      await supabase
        .from('fund_requests')
        .update({
          status: 'REJECTED',
          hr_approved_by: user?.id,
          hr_approved_at: new Date().toISOString(),
        })
        .eq('id', item.id);
    } catch {}

    persistRequestsFallback(updated);
    studioToast.error('Request Denied by HR', 'Request marked as rejected.');
  };

  // Stage 2: CEO Final Sign-Off (Pending CEO -> Approved)
  const handleCeoApprove = async (item: FundRequestItem) => {
    const updated = requests.map((r) => {
      if (r.id === item.id) {
        return {
          ...r,
          status: 'APPROVED' as FundStatus,
          ceo_approved_by: user?.id,
          ceo_approved_at: new Date().toISOString(),
          ceo_approver: { full_name: user?.full_name || 'Executive CEO' },
        };
      }
      return r;
    });

    try {
      await supabase
        .from('fund_requests')
        .update({
          status: 'APPROVED',
          ceo_approved_by: user?.id,
          ceo_approved_at: new Date().toISOString(),
        })
        .eq('id', item.id);
    } catch {}

    persistRequestsFallback(updated);
    studioToast.success(
      'CEO Authorization Complete',
      `₹${item.amount.toLocaleString('en-IN')} approved. Ready for immediate cash dispatch.`
    );
  };

  // Stage 2 Rejection by CEO
  const handleCeoReject = async (item: FundRequestItem) => {
    const updated = requests.map((r) => {
      if (r.id === item.id) {
        return {
          ...r,
          status: 'REJECTED' as FundStatus,
          ceo_approved_by: user?.id,
          ceo_approved_at: new Date().toISOString(),
          ceo_approver: { full_name: user?.full_name || 'Executive CEO' },
        };
      }
      return r;
    });

    try {
      await supabase
        .from('fund_requests')
        .update({
          status: 'REJECTED',
          ceo_approved_by: user?.id,
          ceo_approved_at: new Date().toISOString(),
        })
        .eq('id', item.id);
    } catch {}

    persistRequestsFallback(updated);
    studioToast.error('Denied by CEO', 'Executive office denied this fund release.');
  };

  // Metrics Calculations
  const metrics = useMemo(() => {
    const totalApprovedAmount = requests
      .filter((r) => r.status === 'APPROVED')
      .reduce((sum, r) => sum + r.amount, 0);

    const pendingHrList = requests.filter((r) => r.status === 'PENDING_HR');
    const pendingHrAmount = pendingHrList.reduce((sum, r) => sum + r.amount, 0);

    const pendingCeoList = requests.filter((r) => r.status === 'PENDING_CEO');
    const pendingCeoAmount = pendingCeoList.reduce((sum, r) => sum + r.amount, 0);

    const todayDate = new Date().toISOString().split('T')[0];
    const todaySpendsList = spends.filter((s) => s.spend_date === todayDate);
    const todaySpendTotal = todaySpendsList.reduce((sum, s) => sum + s.amount, 0);

    const monthSpendsTotal = spends.reduce((sum, s) => sum + s.amount, 0);

    return {
      totalApprovedAmount,
      pendingHrCount: pendingHrList.length,
      pendingHrAmount,
      pendingCeoCount: pendingCeoList.length,
      pendingCeoAmount,
      todaySpendTotal,
      monthSpendsTotal,
    };
  }, [requests, spends]);

  // Filtered Requests
  const filteredRequests = useMemo(() => {
    return requests.filter((r) => {
      const matchStatus = statusFilter === 'ALL' || r.status === statusFilter;
      const matchCategory = categoryFilter === 'ALL' || r.category === categoryFilter;
      const matchSearch =
        !searchTerm.trim() ||
        r.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (r.requester?.full_name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (r.description || '').toLowerCase().includes(searchTerm.toLowerCase());

      return matchStatus && matchCategory && matchSearch;
    });
  }, [requests, statusFilter, categoryFilter, searchTerm]);

  // Export CSV
  const handleExportSpendCsv = () => {
    const rows = [
      ['Spend Date', 'Title', 'Category', 'Amount (INR)', 'Logged By'],
      ...spends.map((s) => [
        s.spend_date,
        `"${s.title.replace(/"/g, '""')}"`,
        s.category,
        s.amount,
        `"${s.logger?.full_name || 'Admin'}"`,
      ]),
    ];
    const csvContent = 'data:text/csv;charset=utf-8,' + rows.map((e) => e.join(',')).join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Archemist_Petty_Cash_Spends_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    studioToast.success('Export Generated', 'Petty Cash ledger exported to CSV successfully.');
  };

  const getStatusBadge = (status: FundStatus) => {
    switch (status) {
      case 'PENDING_HR':
        return (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30 flex items-center gap-1.5">
            <Clock className="w-3 h-3 text-amber-600 animate-spin" />
            Stage 1: Pending HR Review
          </span>
        );
      case 'PENDING_CEO':
        return (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-blue-500/15 text-blue-800 dark:text-blue-300 border border-blue-500/30 flex items-center gap-1.5">
            <ShieldCheck className="w-3 h-3 text-blue-600" />
            Stage 2: Pending CEO Sign-Off
          </span>
        );
      case 'APPROVED':
        return (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30 flex items-center gap-1.5">
            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
            Authorized &amp; Disbursed
          </span>
        );
      case 'REJECTED':
        return (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-red-500/15 text-red-800 dark:text-red-300 border border-red-500/30 flex items-center gap-1.5">
            <XCircle className="w-3 h-3 text-red-600" />
            Denied &amp; Closed
          </span>
        );
    }
  };

  const getCategoryBadge = (category: FundCategory) => {
    switch (category) {
      case 'Emergency':
        return 'bg-red-500/15 text-red-800 dark:text-red-300 border-red-500/30';
      case 'Petty Cash':
        return 'bg-[#72B0AB]/20 text-[#053229] dark:text-[#72B0AB] border-[#72B0AB]/40';
      case 'Office Supplies':
        return 'bg-purple-500/15 text-purple-800 dark:text-purple-300 border-purple-500/30';
      case 'Daily Needs':
        return 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30';
      case 'Maintenance':
        return 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-300 border-cyan-500/30';
      default:
        return 'bg-zinc-500/15 text-zinc-800 border-zinc-500/30';
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8F5] dark:bg-[#0a1210] text-[#053229] dark:text-[#E1D4C2] pb-16 transition-colors duration-200">
      
      {/* Top Banner & Hub Identity */}
      <div className="bg-[#053229] dark:bg-[#091513] text-[#E1D4C2] border-b border-[#A78D78]/30 px-4 sm:px-6 lg:px-8 py-7 shadow-md">
        <div className="w-full flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <div className="p-2.5 rounded-2xl bg-[#72B0AB]/20 border border-[#72B0AB]/40 text-[#72B0AB]">
                <Wallet className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-xl sm:text-2xl font-black tracking-tight text-[#E1D4C2]">
                    Office Administration &amp; Petty Cash Vault
                  </h1>
                  <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-[#72B0AB]/20 text-[#BCDDDC] border border-[#72B0AB]/30 uppercase">
                    3-Tier Governance
                  </span>
                </div>
                <p className="text-xs text-[#BCDDDC] font-mono mt-0.5">
                  Hierarchical Approval Chain: <strong className="text-white">Admin Requester</strong> &rarr; <strong className="text-white">HR Review</strong> &rarr; <strong className="text-white">CEO Final Sign-off</strong>
                </p>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2.5 flex-wrap">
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
              onClick={handleExportSpendCsv}
              className="px-3.5 py-2 rounded-xl border border-[#72B0AB]/30 text-xs font-bold text-[#E1D4C2] hover:bg-[#355E58]/50 transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <Download className="w-3.5 h-3.5 text-[#72B0AB]" />
              <span>Export Spend CSV</span>
            </button>

            <button
              type="button"
              onClick={() => setIsLogSpendModalOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-[#355E58] hover:bg-[#487a72] text-[#E1D4C2] border border-[#A78D78]/40 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <Receipt className="w-3.5 h-3.5 text-[#72B0AB]" />
              <span>+ Log Daily Spend</span>
            </button>

            <button
              type="button"
              onClick={() => setIsRaiseModalOpen(true)}
              className="px-4 py-2 rounded-xl bg-[#72B0AB] hover:bg-[#8ec2bd] text-[#053229] text-xs font-black transition-all flex items-center gap-2 cursor-pointer shadow-md"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>Raise Fund Request</span>
            </button>
          </div>
        </div>
      </div>

      <div className="w-full px-4 sm:px-6 lg:px-8 mt-6 space-y-6">

        {/* 4 KPI Metric Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          
          {/* Card 1: Approved Vault Reserves */}
          <div className="bg-white dark:bg-[#121c19] p-5 rounded-2xl border border-[#A78D78]/25 dark:border-[#72B0AB]/20 shadow-xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#A78D78]">
                Disbursed Vault Total
              </span>
              <div className="p-2 rounded-xl bg-emerald-500/15 text-emerald-600">
                <CheckCircle2 className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-black text-[#053229] dark:text-[#E1D4C2]">
              ₹{metrics.totalApprovedAmount.toLocaleString('en-IN')}
            </div>
            <p className="text-[11px] text-[#355E58] dark:text-[#BCDDDC] font-mono">
              Fully authorized &amp; released across 5 categories
            </p>
          </div>

          {/* Card 2: Pending HR Review (Stage 1) */}
          <div className="bg-white dark:bg-[#121c19] p-5 rounded-2xl border border-[#A78D78]/25 dark:border-[#72B0AB]/20 shadow-xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#A78D78]">
                Stage 1: Pending HR
              </span>
              <div className="p-2 rounded-xl bg-amber-500/15 text-amber-600">
                <Clock className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-black text-amber-700 dark:text-amber-400">
              {metrics.pendingHrCount}{' '}
              <span className="text-sm font-bold font-mono text-amber-900/60 dark:text-amber-200">
                (₹{metrics.pendingHrAmount.toLocaleString('en-IN')})
              </span>
            </div>
            <p className="text-[11px] text-[#355E58] dark:text-[#BCDDDC] font-mono">
              Awaiting first compliance verification
            </p>
          </div>

          {/* Card 3: Pending CEO Sign-off (Stage 2) */}
          <div className="bg-white dark:bg-[#121c19] p-5 rounded-2xl border border-[#A78D78]/25 dark:border-[#72B0AB]/20 shadow-xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#A78D78]">
                Stage 2: Pending CEO
              </span>
              <div className="p-2 rounded-xl bg-blue-500/15 text-blue-600">
                <ShieldCheck className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-black text-blue-700 dark:text-blue-400">
              {metrics.pendingCeoCount}{' '}
              <span className="text-sm font-bold font-mono text-blue-900/60 dark:text-blue-200">
                (₹{metrics.pendingCeoAmount.toLocaleString('en-IN')})
              </span>
            </div>
            <p className="text-[11px] text-[#355E58] dark:text-[#BCDDDC] font-mono">
              HR approved &bull; awaiting CEO Rohit Kadam
            </p>
          </div>

          {/* Card 4: Daily Spend Ledger Today */}
          <div className="bg-white dark:bg-[#121c19] p-5 rounded-2xl border border-[#A78D78]/25 dark:border-[#72B0AB]/20 shadow-xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#A78D78]">
                Petty Cash Spend Today
              </span>
              <div className="p-2 rounded-xl bg-[#72B0AB]/20 text-[#053229] dark:text-[#72B0AB]">
                <Receipt className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-black text-[#053229] dark:text-[#E1D4C2]">
              ₹{metrics.todaySpendTotal.toLocaleString('en-IN')}
            </div>
            <p className="text-[11px] text-[#355E58] dark:text-[#BCDDDC] font-mono">
              ₹{metrics.monthSpendsTotal.toLocaleString('en-IN')} recorded this month
            </p>
          </div>

        </div>

        {/* Tab Strip */}
        <div className="flex items-center justify-between border-b border-[#A78D78]/25 pb-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('requests')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
                activeTab === 'requests'
                  ? 'bg-[#053229] text-[#E1D4C2] shadow-sm'
                  : 'bg-white dark:bg-[#121c19] text-[#355E58] dark:text-[#BCDDDC] border border-[#A78D78]/20 hover:border-[#72B0AB]'
              }`}
            >
              <Wallet className="w-3.5 h-3.5 text-[#72B0AB]" />
              <span>Fund Approval Pipeline</span>
              <span className="px-1.5 py-0.2 rounded-full text-[9px] font-mono font-bold bg-[#72B0AB]/30 text-[#E1D4C2]">
                {requests.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('spends')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
                activeTab === 'spends'
                  ? 'bg-[#053229] text-[#E1D4C2] shadow-sm'
                  : 'bg-white dark:bg-[#121c19] text-[#355E58] dark:text-[#BCDDDC] border border-[#A78D78]/20 hover:border-[#72B0AB]'
              }`}
            >
              <Receipt className="w-3.5 h-3.5 text-[#72B0AB]" />
              <span>Daily Spend Ledger</span>
              <span className="px-1.5 py-0.2 rounded-full text-[9px] font-mono font-bold bg-[#72B0AB]/30 text-[#E1D4C2]">
                {spends.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('policy')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
                activeTab === 'policy'
                  ? 'bg-[#053229] text-[#E1D4C2] shadow-sm'
                  : 'bg-white dark:bg-[#121c19] text-[#355E58] dark:text-[#BCDDDC] border border-[#A78D78]/20 hover:border-[#72B0AB]'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#72B0AB]" />
              <span>Governance &amp; Limits</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('attendance')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
                activeTab === 'attendance'
                  ? 'bg-[#053229] text-[#E1D4C2] shadow-sm'
                  : 'bg-white dark:bg-[#121c19] text-[#355E58] dark:text-[#BCDDDC] border border-[#A78D78]/20 hover:border-[#72B0AB]'
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5 text-[#72B0AB]" />
              <span>My Attendance &amp; Duty Calendar</span>
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs font-mono text-[#A78D78]">
            <span className="hidden sm:inline">Role Clearance:</span>
            <span className="px-2 py-0.5 rounded-md bg-[#053229] text-[#E1D4C2] font-bold uppercase text-[10px]">
              {isSuperAdmin ? 'Root Admin' : isCEO ? 'Executive CEO' : isHR ? 'HR Approver' : 'Admin Staff'}
            </span>
          </div>
        </div>

        {/* View: Personal Attendance & Duty Calendar */}
        {activeTab === 'attendance' && (
          <div className="bg-white dark:bg-[#091513] border border-[#A78D78]/25 rounded-3xl p-6 shadow-xs">
            <div className="mb-4 pb-3 border-b border-[#A78D78]/20 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-[#053229] dark:text-[#E1D4C2]">
                  Admin &amp; Operations &bull; Personal Attendance &amp; Delegated Coverage
                </h2>
                <p className="text-xs text-[#355E58] dark:text-[#BCDDDC]">
                  Monthly check-in/checkout hours, absent colleague coverage, and daily task compliance warnings
                </p>
              </div>
            </div>
            <EmployeePersonalCalendar
              onOpenDailyTasks={() => setIsDailyTasksOpen(true)}
            />
          </div>
        )}

        {/* View 1: Fund Approval Pipeline */}
        {activeTab === 'requests' && (
          <div className="space-y-4">
            
            {/* Filter & Search Bar */}
            <div className="bg-white dark:bg-[#121c19] p-3.5 rounded-2xl border border-[#A78D78]/25 dark:border-[#72B0AB]/20 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-1 max-w-md">
                <Search className="w-4 h-4 text-[#A78D78]" />
                <input
                  type="text"
                  placeholder="Search by request title, requester, or note..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full text-xs bg-transparent focus:outline-none text-[#053229] dark:text-[#E1D4C2] placeholder:text-zinc-400 font-medium"
                />
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {/* Status Filter */}
                <div className="flex items-center gap-1.5 text-xs">
                  <Filter className="w-3.5 h-3.5 text-[#A78D78]" />
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="px-2.5 py-1.5 rounded-xl border border-[#A78D78]/30 dark:border-white/10 bg-transparent text-xs font-bold text-[#053229] dark:text-[#E1D4C2] cursor-pointer"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="PENDING_HR">Stage 1: Pending HR</option>
                    <option value="PENDING_CEO">Stage 2: Pending CEO</option>
                    <option value="APPROVED">Authorized &amp; Disbursed</option>
                    <option value="REJECTED">Denied &amp; Closed</option>
                  </select>
                </div>

                {/* Category Filter */}
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-xl border border-[#A78D78]/30 dark:border-white/10 bg-transparent text-xs font-bold text-[#053229] dark:text-[#E1D4C2] cursor-pointer"
                >
                  <option value="ALL">All Categories</option>
                  <option value="Petty Cash">Petty Cash</option>
                  <option value="Daily Needs">Daily Needs</option>
                  <option value="Office Supplies">Office Supplies</option>
                  <option value="Maintenance">Maintenance</option>
                  <option value="Emergency">Emergency</option>
                </select>
              </div>
            </div>

            {/* Fund Request Cards Roster */}
            <div className="space-y-3">
              {filteredRequests.length === 0 ? (
                <div className="bg-white dark:bg-[#121c19] p-12 text-center rounded-2xl border border-[#A78D78]/25 space-y-3">
                  <Wallet className="w-10 h-10 text-[#A78D78] mx-auto opacity-40" />
                  <div className="text-sm font-bold text-[#053229] dark:text-[#E1D4C2]">
                    No Fund Requests Found
                  </div>
                  <p className="text-xs text-[#355E58] dark:text-[#BCDDDC] max-w-sm mx-auto">
                    No requests match your selected filters. Raise a new petty cash or daily needs request above.
                  </p>
                </div>
              ) : (
                filteredRequests.map((item) => (
                  <div
                    key={item.id}
                    className="bg-white dark:bg-[#121c19] p-5 rounded-2xl border border-[#A78D78]/25 dark:border-[#72B0AB]/20 shadow-xs hover:border-[#72B0AB]/60 transition-all space-y-4"
                  >
                    {/* Card Top: Title, Category & Amount */}
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold border ${getCategoryBadge(
                              item.category
                            )}`}
                          >
                            {item.category}
                          </span>
                          {getStatusBadge(item.status)}
                          <span className="text-[10px] font-mono text-[#A78D78]">
                            Ref #{item.id.slice(0, 8)} &bull; {new Date(item.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                          </span>
                        </div>

                        <h3 className="font-bold text-sm sm:text-base text-[#053229] dark:text-[#E1D4C2]">
                          {item.title}
                        </h3>

                        {item.description && (
                          <p className="text-xs text-[#355E58] dark:text-[#BCDDDC] leading-relaxed max-w-2xl">
                            {item.description}
                          </p>
                        )}
                      </div>

                      <div className="sm:text-right shrink-0">
                        <span className="text-[10px] font-mono text-[#A78D78] uppercase block">Requested Amount</span>
                        <span className="text-xl sm:text-2xl font-black text-[#053229] dark:text-[#72B0AB]">
                          ₹{item.amount.toLocaleString('en-IN')}
                        </span>
                      </div>
                    </div>

                    {/* Card Middle: 3-Tier Approval Stepper */}
                    <div className="p-3.5 rounded-xl bg-[#FAF8F5] dark:bg-black/25 border border-[#A78D78]/15 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs font-mono">
                      
                      {/* Step 1: Raised */}
                      <div className="flex items-center gap-2.5">
                        <div className="w-6 h-6 rounded-full bg-emerald-500/15 text-emerald-600 flex items-center justify-center shrink-0">
                          <Check className="w-3.5 h-3.5" />
                        </div>
                        <div>
                          <span className="text-[10px] text-[#A78D78] block">Step 1: Admin Requester</span>
                          <span className="font-bold text-[#053229] dark:text-[#E1D4C2]">
                            {item.requester?.full_name || 'Office Admin'}
                          </span>
                        </div>
                      </div>

                      {/* Step 2: HR Approval */}
                      <div className="flex items-center gap-2.5">
                        <div
                          className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
                            item.hr_approved_at
                              ? item.status === 'REJECTED' && !item.ceo_approved_at
                                ? 'bg-red-500/15 text-red-600'
                                : 'bg-emerald-500/15 text-emerald-600'
                              : 'bg-amber-500/15 text-amber-600'
                          }`}
                        >
                          {item.hr_approved_at ? (
                            item.status === 'REJECTED' && !item.ceo_approved_at ? (
                              <X className="w-3.5 h-3.5" />
                            ) : (
                              <Check className="w-3.5 h-3.5" />
                            )
                          ) : (
                            <Clock className="w-3.5 h-3.5" />
                          )}
                        </div>
                        <div>
                          <span className="text-[10px] text-[#A78D78] block">Step 2: HR First Review</span>
                          <span className="font-bold text-[#053229] dark:text-[#E1D4C2]">
                            {item.hr_approved_at
                              ? `Approved by ${item.hr_approver?.full_name || 'HR'}`
                              : 'Pending HR Verification'}
                          </span>
                        </div>
                      </div>

                      {/* Step 3: CEO Approval */}
                      <div className="flex items-center gap-2.5">
                        <div
                          className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
                            item.status === 'APPROVED'
                              ? 'bg-emerald-500/15 text-emerald-600'
                              : item.status === 'REJECTED' && item.ceo_approved_at
                              ? 'bg-red-500/15 text-red-600'
                              : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-400'
                          }`}
                        >
                          {item.status === 'APPROVED' ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : item.status === 'REJECTED' && item.ceo_approved_at ? (
                            <X className="w-3.5 h-3.5" />
                          ) : (
                            <ShieldCheck className="w-3.5 h-3.5" />
                          )}
                        </div>
                        <div>
                          <span className="text-[10px] text-[#A78D78] block">Step 3: CEO Sign-Off</span>
                          <span className="font-bold text-[#053229] dark:text-[#E1D4C2]">
                            {item.status === 'APPROVED'
                              ? `Authorized by ${item.ceo_approver?.full_name || 'CEO'}`
                              : item.status === 'REJECTED' && item.ceo_approved_at
                              ? 'Denied by CEO'
                              : item.status === 'PENDING_CEO'
                              ? 'Awaiting CEO Approval'
                              : 'Awaiting Stage 1'}
                          </span>
                        </div>
                      </div>

                    </div>

                    {/* Card Actions Strip */}
                    <div className="flex items-center justify-between pt-1 border-t border-[#A78D78]/15">
                      <button
                        type="button"
                        onClick={() => setSelectedRequestForDetail(item)}
                        className="text-xs font-bold text-[#72B0AB] hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>View Full Audit Details &amp; Voucher</span>
                      </button>

                      {/* Contextual Approval Buttons */}
                      <div className="flex items-center gap-2">
                        {/* HR Approval Buttons at Stage 1 */}
                        {isHR && item.status === 'PENDING_HR' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleHrReject(item)}
                              className="px-3 py-1.5 rounded-xl border border-red-500/30 text-xs font-bold text-red-700 dark:text-red-400 hover:bg-red-500/10 transition-all cursor-pointer flex items-center gap-1"
                            >
                              <X className="w-3 h-3" />
                              <span>Reject</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleHrApprove(item)}
                              className="px-3.5 py-1.5 rounded-xl bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] text-xs font-bold transition-all shadow-xs cursor-pointer flex items-center gap-1.5"
                            >
                              <Check className="w-3.5 h-3.5 text-[#72B0AB]" />
                              <span>Approve &rarr; Forward to CEO</span>
                            </button>
                          </>
                        )}

                        {/* CEO Authorization Buttons at Stage 2 */}
                        {isCEO && item.status === 'PENDING_CEO' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleCeoReject(item)}
                              className="px-3 py-1.5 rounded-xl border border-red-500/30 text-xs font-bold text-red-700 dark:text-red-400 hover:bg-red-500/10 transition-all cursor-pointer flex items-center gap-1"
                            >
                              <X className="w-3 h-3" />
                              <span>Deny Request</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCeoApprove(item)}
                              className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black transition-all shadow-md cursor-pointer flex items-center gap-1.5"
                            >
                              <ShieldCheck className="w-4 h-4" />
                              <span>Authorize &amp; Release Funds</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                  </div>
                ))
              )}
            </div>

          </div>
        )}

        {/* View 2: Daily Spend Ledger */}
        {activeTab === 'spends' && (
          <div className="space-y-4">
            <div className="bg-white dark:bg-[#121c19] p-5 rounded-2xl border border-[#A78D78]/25 dark:border-[#72B0AB]/20 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-sm text-[#053229] dark:text-[#E1D4C2]">
                    Petty Cash &amp; Daily Needs Ledger Entries
                  </h3>
                  <p className="text-xs text-[#A78D78] font-mono mt-0.5">
                    Real-time operational disbursements logged by office administration
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsLogSpendModalOpen(true)}
                  className="px-3.5 py-1.5 rounded-xl bg-[#053229] text-[#E1D4C2] text-xs font-bold hover:bg-[#355E58] transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-[#72B0AB]" />
                  <span>Log Spend</span>
                </button>
              </div>

              {/* Spends Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs font-mono">
                  <thead className="bg-[#FAF8F5] dark:bg-black/30 border-y border-[#A78D78]/20 text-[#A78D78]">
                    <tr>
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">Item / Description</th>
                      <th className="py-2.5 px-3">Category</th>
                      <th className="py-2.5 px-3 text-right">Amount (INR)</th>
                      <th className="py-2.5 px-3">Logged By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#A78D78]/15">
                    {spends.map((s) => (
                      <tr key={s.id} className="hover:bg-[#FAF8F5]/60 dark:hover:bg-white/5 transition-colors">
                        <td className="py-3 px-3 text-[#355E58] dark:text-[#BCDDDC]">
                          {new Date(s.spend_date).toLocaleDateString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </td>
                        <td className="py-3 px-3 font-bold text-[#053229] dark:text-[#E1D4C2]">
                          {s.title}
                        </td>
                        <td className="py-3 px-3">
                          <span className="px-2 py-0.5 rounded-md bg-[#72B0AB]/15 text-[#053229] dark:text-[#72B0AB] font-bold text-[10px]">
                            {s.category}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-black text-[#053229] dark:text-[#72B0AB]">
                          ₹{s.amount.toLocaleString('en-IN')}
                        </td>
                        <td className="py-3 px-3 text-[#A78D78]">
                          {s.logger?.full_name || 'Admin'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* View 3: Governance & Limit Guidelines */}
        {activeTab === 'policy' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="bg-white dark:bg-[#121c19] p-5 rounded-2xl border border-[#A78D78]/25 space-y-4">
              <div className="flex items-center gap-2.5 pb-2 border-b border-[#A78D78]/20">
                <div className="p-2 rounded-xl bg-[#053229] text-[#72B0AB]">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="font-bold text-sm text-[#053229] dark:text-[#E1D4C2]">
                    Petty Cash Governance Matrix
                  </h4>
                  <span className="text-[10px] font-mono text-[#A78D78]">
                    Thresholds, approval ceilings &amp; reconciliation cycles
                  </span>
                </div>
              </div>

              <div className="space-y-3 text-xs">
                <div className="p-3 rounded-xl bg-[#FAF8F5] dark:bg-black/20 border border-[#A78D78]/15 space-y-1">
                  <span className="font-bold text-[#053229] dark:text-[#E1D4C2] block">
                    1. Under ₹5,000 &bull; Daily Needs Fast-Track
                  </span>
                  <p className="text-[#355E58] dark:text-[#BCDDDC] leading-relaxed">
                    Routine supplies, emergency courier, and minor pantry needs require Admin raising &amp; HR approval. 
                    CEO receives immediate audit notification.
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-[#FAF8F5] dark:bg-black/20 border border-[#A78D78]/15 space-y-1">
                  <span className="font-bold text-[#053229] dark:text-[#E1D4C2] block">
                    2. Over ₹5,000 &bull; Mandatory Dual Sign-Off
                  </span>
                  <p className="text-[#355E58] dark:text-[#BCDDDC] leading-relaxed">
                    Generator diesel, plotter ink, HVAC maintenance, or urgent contractor supplies strictly require 
                    both HR verification (Stage 1) and CEO Rohit Kadam&apos;s authorization (Stage 2).
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-[#FAF8F5] dark:bg-black/20 border border-[#A78D78]/15 space-y-1">
                  <span className="font-bold text-[#053229] dark:text-[#E1D4C2] block">
                    3. Weekly Bill Submission &amp; Voucher Reconciliation
                  </span>
                  <p className="text-[#355E58] dark:text-[#BCDDDC] leading-relaxed">
                    Physical tax invoices and vendor cash memos must be submitted to HR on every Friday by 5:00 PM 
                    before fresh petty cash replenishment is issued.
                  </p>
                </div>
              </div>
            </div>

            <div className="bg-white dark:bg-[#121c19] p-5 rounded-2xl border border-[#A78D78]/25 space-y-4">
              <div className="flex items-center gap-2.5 pb-2 border-b border-[#A78D78]/20">
                <div className="p-2 rounded-xl bg-[#72B0AB]/20 text-[#053229] dark:text-[#72B0AB]">
                  <Building2 className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="font-bold text-sm text-[#053229] dark:text-[#E1D4C2]">
                    Hierarchical Escalation Flow
                  </h4>
                  <span className="text-[10px] font-mono text-[#A78D78]">
                    Operational responsibilities across management
                  </span>
                </div>
              </div>

              <div className="space-y-3 text-xs font-mono">
                <div className="p-3 rounded-xl border border-black/5 dark:border-white/10 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-[#053229] dark:text-[#E1D4C2] block">Office Admin Desk</span>
                    <span className="text-[10px] text-[#A78D78]">Initiation, quotations &amp; petty cash logging</span>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 font-bold text-[10px]">Level 1</span>
                </div>

                <div className="p-3 rounded-xl border border-black/5 dark:border-white/10 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-[#053229] dark:text-[#E1D4C2]">People &amp; HR Hub (Gauri Potekar)</span>
                    <span className="text-[10px] text-[#A78D78] block">Compliance audit &amp; attendance reconciliation</span>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-900/30 text-amber-800 dark:text-amber-300 font-bold text-[10px]">Level 2</span>
                </div>

                <div className="p-3 rounded-xl border border-black/5 dark:border-white/10 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-[#053229] dark:text-[#E1D4C2]">Executive CEO (Rohit Kadam)</span>
                    <span className="text-[10px] text-[#A78D78] block">Final bank disbursement &amp; treasury clearance</span>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/30 text-emerald-800 dark:text-emerald-300 font-bold text-[10px]">Level 3</span>
                </div>
              </div>
            </div>
          </div>
        )}

      </div>

      {/* MODAL 1: Raise Fund Request */}
      {isRaiseModalOpen && (
        <div className="fixed inset-0 z-[120] bg-[#053229]/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="bg-white dark:bg-[#121c19] border border-[#A78D78]/30 dark:border-[#72B0AB]/30 rounded-3xl w-full max-w-lg shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="px-6 py-5 bg-[#053229] text-[#E1D4C2] flex items-center justify-between border-b border-[#72B0AB]/20">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-[#72B0AB]/20 text-[#72B0AB]">
                  <Wallet className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-[#E1D4C2]">Raise Administrative Fund Request</h3>
                  <span className="text-[10px] text-[#BCDDDC] font-mono">Enters Stage 1: HR Review</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsRaiseModalOpen(false)}
                className="p-1 rounded-lg hover:bg-white/10 text-[#E1D4C2] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleRaiseRequest} className="p-6 space-y-4">
              <div>
                <label className="text-xs font-bold text-[#053229] dark:text-[#E1D4C2] block mb-1">
                  Fund Purpose / Expenditure Title *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Studio Plotter Ink Cartridges & Tracing Rolls"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[#FAF8F5] dark:bg-black/30 border border-[#A78D78]/30 dark:border-white/15 rounded-xl text-xs font-medium text-[#053229] dark:text-[#E1D4C2] focus:outline-none focus:ring-1 focus:ring-[#72B0AB]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-[#053229] dark:text-[#E1D4C2] block mb-1">
                    Amount Required (INR) *
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-2.5 text-xs text-[#A78D78] font-bold">₹</span>
                    <input
                      type="number"
                      required
                      min="1"
                      step="any"
                      placeholder="0.00"
                      value={newAmount}
                      onChange={(e) => setNewAmount(e.target.value)}
                      className="w-full pl-7 pr-3.5 py-2.5 bg-[#FAF8F5] dark:bg-black/30 border border-[#A78D78]/30 dark:border-white/15 rounded-xl text-xs font-mono font-bold text-[#053229] dark:text-[#E1D4C2] focus:outline-none focus:ring-1 focus:ring-[#72B0AB]"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-[#053229] dark:text-[#E1D4C2] block mb-1">
                    Category *
                  </label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value as FundCategory)}
                    className="w-full px-3.5 py-2.5 bg-[#FAF8F5] dark:bg-black/30 border border-[#A78D78]/30 dark:border-white/15 rounded-xl text-xs font-medium text-[#053229] dark:text-[#E1D4C2] focus:outline-none focus:ring-1 focus:ring-[#72B0AB] cursor-pointer"
                  >
                    <option value="Petty Cash">Petty Cash</option>
                    <option value="Daily Needs">Daily Needs</option>
                    <option value="Office Supplies">Office Supplies</option>
                    <option value="Maintenance">Maintenance</option>
                    <option value="Emergency">Emergency</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-[#053229] dark:text-[#E1D4C2] block mb-1">
                  Detailed Justification / Vendor Details
                </label>
                <textarea
                  rows={3}
                  placeholder="Specify why funds are needed, vendor name, site location, or delivery timeline..."
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[#FAF8F5] dark:bg-black/30 border border-[#A78D78]/30 dark:border-white/15 rounded-xl text-xs font-medium text-[#053229] dark:text-[#E1D4C2] focus:outline-none focus:ring-1 focus:ring-[#72B0AB]"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-[#A78D78]/20">
                <button
                  type="button"
                  onClick={() => setIsRaiseModalOpen(false)}
                  className="px-4 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#355E58] dark:text-[#BCDDDC] hover:bg-black/5 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold transition-all shadow-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5 text-[#72B0AB]" />
                  <span>Submit Request to HR</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: Log Daily Spend */}
      {isLogSpendModalOpen && (
        <div className="fixed inset-0 z-[120] bg-[#053229]/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="bg-white dark:bg-[#121c19] border border-[#A78D78]/30 dark:border-[#72B0AB]/30 rounded-3xl w-full max-w-lg shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="px-6 py-5 bg-[#053229] text-[#E1D4C2] flex items-center justify-between border-b border-[#72B0AB]/20">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-[#72B0AB]/20 text-[#72B0AB]">
                  <Receipt className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-[#E1D4C2]">Log Petty Cash Daily Spend</h3>
                  <span className="text-[10px] text-[#BCDDDC] font-mono">Direct petty cash disbursement ledger entry</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsLogSpendModalOpen(false)}
                className="p-1 rounded-lg hover:bg-white/10 text-[#E1D4C2] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleLogSpend} className="p-6 space-y-4">
              <div>
                <label className="text-xs font-bold text-[#053229] dark:text-[#E1D4C2] block mb-1">
                  Spend Item / Voucher Title *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Courier charges for site structural drawings"
                  value={spendTitle}
                  onChange={(e) => setSpendTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[#FAF8F5] dark:bg-black/30 border border-[#A78D78]/30 dark:border-white/15 rounded-xl text-xs font-medium text-[#053229] dark:text-[#E1D4C2] focus:outline-none focus:ring-1 focus:ring-[#72B0AB]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-[#053229] dark:text-[#E1D4C2] block mb-1">
                    Amount (INR) *
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-2.5 text-xs text-[#A78D78] font-bold">₹</span>
                    <input
                      type="number"
                      required
                      min="1"
                      step="any"
                      placeholder="0.00"
                      value={spendAmount}
                      onChange={(e) => setSpendAmount(e.target.value)}
                      className="w-full pl-7 pr-3.5 py-2.5 bg-[#FAF8F5] dark:bg-black/30 border border-[#A78D78]/30 dark:border-white/15 rounded-xl text-xs font-mono font-bold text-[#053229] dark:text-[#E1D4C2] focus:outline-none focus:ring-1 focus:ring-[#72B0AB]"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-[#053229] dark:text-[#E1D4C2] block mb-1">
                    Spend Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={spendDate}
                    onChange={(e) => setSpendDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-[#FAF8F5] dark:bg-black/30 border border-[#A78D78]/30 dark:border-white/15 rounded-xl text-xs font-medium text-[#053229] dark:text-[#E1D4C2] focus:outline-none focus:ring-1 focus:ring-[#72B0AB] cursor-pointer"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-[#053229] dark:text-[#E1D4C2] block mb-1">
                  Category
                </label>
                <select
                  value={spendCategory}
                  onChange={(e) => setSpendCategory(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[#FAF8F5] dark:bg-black/30 border border-[#A78D78]/30 dark:border-white/15 rounded-xl text-xs font-medium text-[#053229] dark:text-[#E1D4C2] focus:outline-none focus:ring-1 focus:ring-[#72B0AB] cursor-pointer"
                >
                  <option value="Petty Cash">Petty Cash</option>
                  <option value="Daily Needs">Daily Needs</option>
                  <option value="Office Supplies">Office Supplies</option>
                  <option value="Maintenance">Maintenance</option>
                  <option value="Emergency">Emergency</option>
                </select>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-[#A78D78]/20">
                <button
                  type="button"
                  onClick={() => setIsLogSpendModalOpen(false)}
                  className="px-4 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#355E58] dark:text-[#BCDDDC] hover:bg-black/5 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold transition-all shadow-md flex items-center gap-1.5 cursor-pointer"
                >
                  <Receipt className="w-3.5 h-3.5 text-[#72B0AB]" />
                  <span>Record in Ledger</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: Fund Request Detail & Voucher Audit */}
      {selectedRequestForDetail && (
        <div className="fixed inset-0 z-[120] bg-[#053229]/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="bg-white dark:bg-[#121c19] border border-[#A78D78]/30 dark:border-[#72B0AB]/30 rounded-3xl w-full max-w-lg shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="px-6 py-5 bg-[#053229] text-[#E1D4C2] flex items-center justify-between border-b border-[#72B0AB]/20">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-[#72B0AB]/20 text-[#72B0AB]">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-[#E1D4C2]">Administrative Fund Voucher Audit</h3>
                  <span className="text-[10px] text-[#BCDDDC] font-mono">
                    Voucher #{selectedRequestForDetail.id.slice(0, 8)}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRequestForDetail(null)}
                className="p-1 rounded-lg hover:bg-white/10 text-[#E1D4C2] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs font-mono">
              <div className="flex items-center justify-between pb-3 border-b border-[#A78D78]/20">
                <div>
                  <span className="text-[10px] text-[#A78D78] block">Expenditure Title</span>
                  <span className="font-bold text-sm text-[#053229] dark:text-[#E1D4C2]">
                    {selectedRequestForDetail.title}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] text-[#A78D78] block">Authorized Sum</span>
                  <span className="text-xl font-black text-[#053229] dark:text-[#72B0AB]">
                    ₹{selectedRequestForDetail.amount.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <span className="text-[10px] text-[#A78D78] uppercase block">Audit Verification Trail</span>
                
                <div className="p-3 rounded-xl bg-[#FAF8F5] dark:bg-black/25 border border-[#A78D78]/15 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[#A78D78]">Raised By:</span>
                    <span className="font-bold text-[#053229] dark:text-[#E1D4C2]">
                      {selectedRequestForDetail.requester?.full_name || 'Office Admin'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#A78D78]">Submission Date:</span>
                    <span>{new Date(selectedRequestForDetail.created_at).toLocaleString('en-IN')}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#A78D78]">HR Reviewer:</span>
                    <span className="font-bold text-amber-700 dark:text-amber-400">
                      {selectedRequestForDetail.hr_approver?.full_name || 'Pending HR Verification'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#A78D78]">CEO Clearance:</span>
                    <span className="font-bold text-emerald-700 dark:text-emerald-400">
                      {selectedRequestForDetail.ceo_approver?.full_name || 'Pending CEO Authorization'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#A78D78]">Current Governance Status:</span>
                    <span className="font-black">{selectedRequestForDetail.status}</span>
                  </div>
                </div>
              </div>

              {selectedRequestForDetail.description && (
                <div className="space-y-1">
                  <span className="text-[10px] text-[#A78D78] uppercase block">Justification Note</span>
                  <p className="p-3 rounded-xl bg-[#FAF8F5] dark:bg-black/25 border border-[#A78D78]/15 text-[#355E58] dark:text-[#BCDDDC] leading-relaxed">
                    {selectedRequestForDetail.description}
                  </p>
                </div>
              )}

              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => setSelectedRequestForDetail(null)}
                  className="px-5 py-2 bg-[#053229] text-[#E1D4C2] rounded-xl text-xs font-bold cursor-pointer"
                >
                  Close Voucher
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <DailyTasksModal
        isOpen={isDailyTasksOpen}
        onClose={() => setIsDailyTasksOpen(false)}
        userName={user?.full_name || 'Admin Officer'}
        department="admin"
        userId={user?.id || ''}
      />
    </div>
  );
}
