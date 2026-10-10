'use client';

import React, { useEffect, useState, useMemo } from 'react';
import { createClient } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';
import { studioToast } from '@/lib/toast';
import {
  LayoutDashboard,
  Table as TableIcon,
  Flame,
  GitBranch,
  Lock,
  Unlock,
  Eye,
  EyeOff,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Plus,
  Trash2,
  DollarSign,
  TrendingUp,
  Building,
  ShieldCheck,
  Calendar,
  X,
  Loader2,
  Users,
  CheckCircle2
} from 'lucide-react';

interface PipelineProject {
  id: string;
  project_name: string;
  referred_by: string;
  probability: 'High' | 'Medium' | 'Low';
  priority: 'Critical' | 'Urgent' | 'Important' | 'Other';
  status: 'ENQ' | 'WIP' | 'REF' | 'Lead' | 'Completed' | 'Shelfed';
  typology: 'EPC' | 'Turn-key' | 'PMC' | 'Architectural' | 'Self-Re-Development';
  ticket_size: number;
  project_owner: string;
  team: string;
  team_value: number;
  sr_no?: string;
  created_at: string;
}

type SortField =
  | 'project_name'
  | 'referred_by'
  | 'probability'
  | 'priority'
  | 'status'
  | 'typology'
  | 'ticket_size'
  | 'project_owner'
  | 'team_value';

export default function CEODashboardMaster() {
  const { user } = useAuth();
  const supabase = createClient();

  const [activeTab, setActiveTab] = useState<'matrix' | 'cockpit'>('matrix');
  const [pipelineData, setPipelineData] = useState<PipelineProject[]>([]);
  const [loading, setLoading] = useState(true);

  // Financial Privacy & Controls
  const [isTicketSizeHidden, setIsTicketSizeHidden] = useState(false);
  const [isCashflowUnlocked, setIsCashflowUnlocked] = useState(false);
  const [showPinModal, setShowPinModal] = useState(false);
  const [enteredPin, setEnteredPin] = useState('');
  const [pinError, setPinError] = useState(false);

  // Sorting
  const [sortColumn, setSortColumn] = useState<SortField>('project_name');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');

  // New Commission Modal
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [addingProject, setAddingProject] = useState(false);
  const [newProjectForm, setNewProjectForm] = useState({
    project_name: '',
    referred_by: '',
    probability: 'High' as const,
    priority: 'Urgent' as const,
    status: 'Lead' as const,
    typology: 'Turn-key' as const,
    ticket_size: 1500000,
    project_owner: 'Sarang',
    team: '1 Arch, 1 Interior',
    team_value: 2,
    sr_no: '1c',
  });

  useEffect(() => {
    fetchPipeline();
  }, []);

  async function fetchPipeline() {
    setLoading(true);
    const { data, error } = await supabase
      .from('ceo_pipeline_projects')
      .select('*')
      .order('created_at', { ascending: true });

    if (data) {
      setPipelineData(data as PipelineProject[]);
    }
    setLoading(false);
  }

  // --- SORTING ENGINE ---
  const handleSort = (field: SortField) => {
    if (sortColumn === field) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setSortColumn(field);
      setSortDirection('asc');
    }
  };

  const sortedPipeline = useMemo(() => {
    return [...pipelineData].sort((a, b) => {
      let valA: string | number = a[sortColumn];
      let valB: string | number = b[sortColumn];

      if (sortColumn === 'ticket_size' || sortColumn === 'team_value') {
        valA = Number(valA) || 0;
        valB = Number(valB) || 0;
      } else {
        valA = String(valA).toLowerCase();
        valB = String(valB).toLowerCase();
      }

      if (valA < valB) return sortDirection === 'asc' ? -1 : 1;
      if (valA > valB) return sortDirection === 'asc' ? 1 : -1;
      return 0;
    });
  }, [pipelineData, sortColumn, sortDirection]);

  // --- INLINE EDIT HANDLER ---
  const handleInlineUpdate = async (id: string, field: keyof PipelineProject, value: any) => {
    setPipelineData((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: value } : item))
    );

    const { error } = await supabase
      .from('ceo_pipeline_projects')
      .update({ [field]: value, updated_at: new Date().toISOString() })
      .eq('id', id);

    if (error) {
      studioToast.error('Update Failed', error.message);
      fetchPipeline();
    } else {
      studioToast.success('Saved', 'Cell updated successfully.');
    }
  };

  // --- DELETE ROW (CEO ONLY) ---
  const handleDeleteRow = async (id: string, name: string) => {
    if (user?.department !== 'ceo') {
      studioToast.error('Permission Denied', 'Only the CEO can remove commission rows.');
      return;
    }

    if (!confirm(`Are you sure you want to delete commission "${name}"?`)) return;

    setPipelineData((prev) => prev.filter((item) => item.id !== id));

    const { error } = await supabase.from('ceo_pipeline_projects').delete().eq('id', id);
    if (error) {
      studioToast.error('Delete Failed', error.message);
      fetchPipeline();
    } else {
      studioToast.success('Row Removed', `${name} deleted from matrix.`);
    }
  };

  // --- ADD ROW ---
  const handleAddProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddingProject(true);

    try {
      const { error } = await supabase.from('ceo_pipeline_projects').insert([
        {
          project_name: newProjectForm.project_name.trim(),
          referred_by: newProjectForm.referred_by.trim() || 'Direct Studio Lead',
          probability: newProjectForm.probability,
          priority: newProjectForm.priority,
          status: newProjectForm.status,
          typology: newProjectForm.typology,
          ticket_size: Number(newProjectForm.ticket_size),
          project_owner: newProjectForm.project_owner,
          team: newProjectForm.team,
          team_value: Number(newProjectForm.team_value),
          sr_no: newProjectForm.sr_no.trim() || '1a',
        },
      ]);

      if (error) throw error;

      studioToast.success('Commission Registered', 'New row created in master ledger.');
      setIsAddModalOpen(false);
      setNewProjectForm({
        project_name: '',
        referred_by: '',
        probability: 'High',
        priority: 'Urgent',
        status: 'Lead',
        typology: 'Turn-key',
        ticket_size: 1500000,
        project_owner: 'Sarang',
        team: '1 Arch, 1 Interior',
        team_value: 2,
        sr_no: '1c',
      });
      fetchPipeline();
    } catch (err: any) {
      studioToast.error('Registration Failed', err.message);
    } finally {
      setAddingProject(false);
    }
  };

  // --- FINANCIAL CALCULATIONS ---
  // Monthly Recognized Revenue (active WIP commissions)
  const monthlyProjectRevenue = useMemo(() => {
    return pipelineData
      .filter((p) => p.status === 'WIP')
      .reduce((sum, p) => sum + (Number(p.ticket_size) || 0), 0);
  }, [pipelineData]);

  // Lead Cashflow This Month (High Prob @ 80% + Medium Prob @ 40%)
  const projectedLeadCashflow = useMemo(() => {
    return pipelineData
      .filter((p) => p.status === 'Lead')
      .reduce((sum, p) => {
        const factor = p.probability === 'High' ? 0.8 : p.probability === 'Medium' ? 0.4 : 0.1;
        return sum + (Number(p.ticket_size) || 0) * factor;
      }, 0);
  }, [pipelineData]);

  // PIN Unlock Verification
  const verifyPin = (e: React.FormEvent) => {
    e.preventDefault();
    if (enteredPin === '2026' || enteredPin === 'Archemist@123') {
      setIsCashflowUnlocked(true);
      setShowPinModal(false);
      setEnteredPin('');
      setPinError(false);
      studioToast.success('Access Granted', 'Executive cashflow metrics decrypted.');
    } else {
      setPinError(true);
    }
  };

  // Helper formatting INR
  const formatINR = (val: number) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(val);
  };

  // Badge Color Mappers (Faithful to Screenshot)
  const getProbabilityBadge = (prob: string) => {
    switch (prob) {
      case 'High':
        return 'bg-[#0f6b43] text-white border-transparent';
      case 'Medium':
        return 'bg-[#1b72e8] text-white border-transparent';
      case 'Low':
        return 'bg-[#d93025] text-white border-transparent';
      default:
        return 'bg-zinc-100 text-zinc-700';
    }
  };

  const getPriorityBadge = (prio: string) => {
    switch (prio) {
      case 'Critical':
        return 'bg-[#a50e0e] text-white';
      case 'Urgent':
        return 'bg-[#fce8e6] text-[#c5221f] border border-[#ea4335]/30 font-bold';
      case 'Important':
        return 'bg-[#fef7e0] text-[#b06000] border border-[#f9ab00]/40 font-bold';
      default:
        return 'bg-zinc-100 text-zinc-700';
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'Lead':
        return 'bg-[#fef3d6] text-[#b06000] font-bold border border-[#f9ab00]/40';
      case 'WIP':
        return 'bg-[#e6f4ea] text-[#137333] font-bold border border-[#34a853]/40';
      case 'ENQ':
        return 'bg-[#f3e8fd] text-[#7627bb] font-bold border border-[#9334e6]/30';
      case 'REF':
        return 'bg-[#e0f2fe] text-[#0369a1] font-bold border border-[#0284c7]/30';
      case 'Completed':
        return 'bg-[#053229] text-[#E1D4C2] font-bold';
      case 'Shelfed':
        return 'bg-zinc-200 text-zinc-600';
      default:
        return 'bg-zinc-100 text-zinc-700';
    }
  };

  const getTypologyBadge = (typ: string) => {
    switch (typ) {
      case 'Turn-key':
        return 'bg-[#880e4f] text-white font-bold';
      case 'EPC':
        return 'bg-[#c2410c] text-white font-bold';
      case 'PMC':
        return 'bg-[#1e3a8a] text-white font-bold';
      case 'Architectural':
        return 'bg-[#053229] text-[#E1D4C2] font-bold';
      case 'Self-Re-Development':
        return 'bg-[#581c87] text-white font-bold';
      default:
        return 'bg-zinc-800 text-white';
    }
  };

  const getOwnerBadge = (owner: string) => {
    switch (owner) {
      case 'Sarang':
        return 'bg-[#78350f] text-white font-bold';
      case 'Jayesh':
        return 'bg-[#1d4ed8] text-white font-bold';
      default:
        return 'bg-[#053229] text-[#E1D4C2] font-bold';
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#1E293B] p-4 md:p-6 space-y-6 font-sans selection:bg-[#A78D78] selection:text-white">
      
      {/* Top Bar Header */}
      <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="p-3 bg-[#053229] text-[#E1D4C2] rounded-xl shadow-md">
            <TableIcon className="w-7 h-7 text-[#72B0AB]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider bg-[#053229] text-[#E1D4C2] px-2 py-0.5 rounded">
                CEO Central
              </span>
              <span className="text-xs text-[#355E58] font-mono">Archemist Studio Matrix</span>
            </div>
            <h1 className="text-xl md:text-2xl font-black tracking-tight text-[#053229] mt-0.5">
              Master Project Pipeline & Financial Cockpit
            </h1>
          </div>
        </div>

        {/* Global Table Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Hide/Show Ticket Size */}
          <button
            onClick={() => setIsTicketSizeHidden(!isTicketSizeHidden)}
            className="px-3.5 py-2 bg-white border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] hover:bg-[#FAF8F5] transition-all flex items-center gap-1.5 shadow-2xs cursor-pointer"
            title="Toggle ticket size confidentiality"
          >
            {isTicketSizeHidden ? (
              <>
                <Eye className="w-3.5 h-3.5 text-[#72B0AB]" />
                <span>Show Ticket Size</span>
              </>
            ) : (
              <>
                <EyeOff className="w-3.5 h-3.5 text-[#A78D78]" />
                <span>Hide Ticket Size</span>
              </>
            )}
          </button>

          {/* Add Row Button */}
          <button
            onClick={() => setIsAddModalOpen(true)}
            className="px-4 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] border border-[#A78D78]/30 rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4 text-[#72B0AB]" />
            <span>Add Commission</span>
          </button>
        </div>
      </div>

      {/* Financial Executive Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Card 1: Monthly Recognized Revenue */}
        <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-5 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                Monthly Project Revenue (WIP)
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                Active Execution
              </span>
            </div>
            <div className="text-2xl md:text-3xl font-black text-[#053229] mt-2">
              {isTicketSizeHidden ? '••••••••' : formatINR(monthlyProjectRevenue)}
            </div>
          </div>
          <p className="text-[11px] text-[#A78D78] mt-2 font-mono">
            Recognized from all in-progress commissions this cycle
          </p>
        </div>

        {/* Card 2: Password-Protected Lead Cashflow */}
        <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-5 shadow-xs flex flex-col justify-between relative overflow-hidden">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                Lead Cashflow (This Month)
              </span>
              {isCashflowUnlocked ? (
                <button
                  onClick={() => setIsCashflowUnlocked(false)}
                  className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200 hover:bg-amber-100 cursor-pointer"
                >
                  <Unlock className="w-3 h-3" /> Lock Card
                </button>
              ) : (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-red-700 bg-red-50 px-2 py-0.5 rounded border border-red-200">
                  <Lock className="w-3 h-3" /> CEO Confidential
                </span>
              )}
            </div>

            <div className="mt-2">
              {isCashflowUnlocked ? (
                <div className="text-2xl md:text-3xl font-black text-emerald-800">
                  {formatINR(projectedLeadCashflow)}
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <span className="text-2xl font-mono text-[#A78D78] tracking-widest font-black">
                    ••••••••••••
                  </span>
                  <button
                    onClick={() => setShowPinModal(true)}
                    className="px-2.5 py-1 bg-[#053229] text-[#E1D4C2] rounded-lg text-xs font-bold hover:bg-[#355E58] transition-all cursor-pointer"
                  >
                    Enter PIN
                  </button>
                </div>
              )}
            </div>
          </div>

          <p className="text-[11px] text-[#A78D78] mt-2 font-mono">
            {isCashflowUnlocked
              ? 'Weighted pipeline inflows: 80% High, 40% Medium'
              : 'Protected with CEO Master PIN credentials'}
          </p>
        </div>

        {/* Card 3: Commission Total Count & Team Deployment */}
        <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-5 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                Total Commissions in Matrix
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#E1D4C2]/50 text-[#053229] font-mono">
                {pipelineData.length} Projects
              </span>
            </div>
            <div className="text-2xl md:text-3xl font-black text-[#053229] mt-2">
              {pipelineData.reduce((acc, p) => acc + (p.team_value || 0), 0)}{' '}
              <span className="text-sm font-semibold text-[#355E58]">Personnel Active</span>
            </div>
          </div>
          <p className="text-[11px] text-[#A78D78] mt-2 font-mono">
            Architects, Civil Engineers, Interior Designers & Site Supervisors
          </p>
        </div>
      </div>

      {/* Main Interactive Spreadsheet Table */}
      <div className="bg-white border border-[#A78D78]/25 rounded-2xl shadow-xs overflow-hidden">
        
        {/* Table Top Ribbon */}
        <div className="p-4 border-b border-[#A78D78]/20 bg-[#FAF8F5]/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-[#053229]">
              Active Master Commissions
            </span>
            <span className="text-xs font-mono text-[#355E58]">
              (Sorted by:{' '}
              <span className="font-bold uppercase text-[#053229]">
                {sortColumn.replace('_', ' ')}
              </span>{' '}
              {sortDirection.toUpperCase()})
            </span>
          </div>

          <div className="text-[11px] font-mono text-[#A78D78]">
            Click numbered column headers 1–9 to sort • Double click cells to edit
          </div>
        </div>

        {loading ? (
          <div className="py-24 flex items-center justify-center text-xs font-mono font-bold text-[#355E58]">
            <Loader2 className="w-5 h-5 animate-spin mr-2 text-[#72B0AB]" />
            Synchronizing Master Commission Sheet...
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              {/* Table Header: Yellow Accent Line Faithful to Google Sheet */}
              <thead>
                <tr className="bg-[#FFF8D6] border-b-2 border-[#EAD267] text-[#053229] font-mono uppercase text-[11px] tracking-wider select-none">
                  {/* 1. Project */}
                  <th
                    onClick={() => handleSort('project_name')}
                    className="py-3 px-3.5 cursor-pointer hover:bg-[#FCEBA2] transition-colors whitespace-nowrap min-w-[280px]"
                  >
                    <div className="flex items-center gap-1.5 font-black">
                      <span>1. Project</span>
                      {sortColumn === 'project_name' ? (
                        sortDirection === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />
                      ) : (
                        <ArrowUpDown className="w-3 h-3 opacity-40" />
                      )}
                    </div>
                  </th>

                  {/* 2. Referred by */}
                  <th
                    onClick={() => handleSort('referred_by')}
                    className="py-3 px-3.5 cursor-pointer hover:bg-[#FCEBA2] transition-colors whitespace-nowrap min-w-[150px]"
                  >
                    <div className="flex items-center gap-1.5 font-black">
                      <span>2. Referred by</span>
                      {sortColumn === 'referred_by' ? (
                        sortDirection === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />
                      ) : (
                        <ArrowUpDown className="w-3 h-3 opacity-40" />
                      )}
                    </div>
                  </th>

                  {/* 3. Probability */}
                  <th
                    onClick={() => handleSort('probability')}
                    className="py-3 px-3.5 cursor-pointer hover:bg-[#FCEBA2] transition-colors whitespace-nowrap min-w-[120px] text-center"
                  >
                    <div className="flex items-center justify-center gap-1.5 font-black">
                      <span>3. Probability</span>
                      {sortColumn === 'probability' ? (
                        sortDirection === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />
                      ) : (
                        <ArrowUpDown className="w-3 h-3 opacity-40" />
                      )}
                    </div>
                  </th>

                  {/* 4. Priority */}
                  <th
                    onClick={() => handleSort('priority')}
                    className="py-3 px-3.5 cursor-pointer hover:bg-[#FCEBA2] transition-colors whitespace-nowrap min-w-[120px] text-center"
                  >
                    <div className="flex items-center justify-center gap-1.5 font-black">
                      <span>4. Priority</span>
                      {sortColumn === 'priority' ? (
                        sortDirection === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />
                      ) : (
                        <ArrowUpDown className="w-3 h-3 opacity-40" />
                      )}
                    </div>
                  </th>

                  {/* 5. Status */}
                  <th
                    onClick={() => handleSort('status')}
                    className="py-3 px-3.5 cursor-pointer hover:bg-[#FCEBA2] transition-colors whitespace-nowrap min-w-[110px] text-center"
                  >
                    <div className="flex items-center justify-center gap-1.5 font-black">
                      <span>5. Status</span>
                      {sortColumn === 'status' ? (
                        sortDirection === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />
                      ) : (
                        <ArrowUpDown className="w-3 h-3 opacity-40" />
                      )}
                    </div>
                  </th>

                  {/* 6. Typology */}
                  <th
                    onClick={() => handleSort('typology')}
                    className="py-3 px-3.5 cursor-pointer hover:bg-[#FCEBA2] transition-colors whitespace-nowrap min-w-[140px] text-center"
                  >
                    <div className="flex items-center justify-center gap-1.5 font-black">
                      <span>6. Typology</span>
                      {sortColumn === 'typology' ? (
                        sortDirection === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />
                      ) : (
                        <ArrowUpDown className="w-3 h-3 opacity-40" />
                      )}
                    </div>
                  </th>

                  {/* 7. Ticket Size */}
                  <th
                    onClick={() => handleSort('ticket_size')}
                    className="py-3 px-3.5 cursor-pointer hover:bg-[#FCEBA2] transition-colors whitespace-nowrap min-w-[130px] text-right"
                  >
                    <div className="flex items-center justify-end gap-1.5 font-black">
                      <span>7. Ticket Size</span>
                      {sortColumn === 'ticket_size' ? (
                        sortDirection === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />
                      ) : (
                        <ArrowUpDown className="w-3 h-3 opacity-40" />
                      )}
                    </div>
                  </th>

                  {/* 8. Project Owner */}
                  <th
                    onClick={() => handleSort('project_owner')}
                    className="py-3 px-3.5 cursor-pointer hover:bg-[#FCEBA2] transition-colors whitespace-nowrap min-w-[120px] text-center"
                  >
                    <div className="flex items-center justify-center gap-1.5 font-black">
                      <span>8. Owner</span>
                      {sortColumn === 'project_owner' ? (
                        sortDirection === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />
                      ) : (
                        <ArrowUpDown className="w-3 h-3 opacity-40" />
                      )}
                    </div>
                  </th>

                  {/* 9. Team (Sortable by Headcount Value) */}
                  <th
                    onClick={() => handleSort('team_value')}
                    className="py-3 px-3.5 cursor-pointer hover:bg-[#FCEBA2] transition-colors whitespace-nowrap min-w-[170px]"
                  >
                    <div className="flex items-center gap-1.5 font-black">
                      <span>9. Team</span>
                      {sortColumn === 'team_value' ? (
                        sortDirection === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />
                      ) : (
                        <ArrowUpDown className="w-3 h-3 opacity-40" />
                      )}
                    </div>
                  </th>

                  {/* CEO Actions */}
                  <th className="py-3 px-3 text-right text-zinc-500 whitespace-nowrap min-w-[50px]"></th>
                </tr>
              </thead>

              <tbody className="divide-y divide-[#A78D78]/20 bg-white">
                {sortedPipeline.map((row) => (
                  <tr
                    key={row.id}
                    className="hover:bg-[#FAF8F5] transition-colors group text-zinc-800"
                  >
                    {/* 1. Project */}
                    <td className="py-2.5 px-3.5">
                      <input
                        type="text"
                        defaultValue={row.project_name}
                        onBlur={(e) => {
                          if (e.target.value !== row.project_name) {
                            handleInlineUpdate(row.id, 'project_name', e.target.value);
                          }
                        }}
                        className="w-full bg-transparent font-semibold text-[#053229] focus:outline-none focus:bg-amber-50/50 rounded px-1.5 py-0.5 border border-transparent hover:border-zinc-200"
                      />
                    </td>

                    {/* 2. Referred By */}
                    <td className="py-2.5 px-3.5">
                      <input
                        type="text"
                        defaultValue={row.referred_by}
                        onBlur={(e) => {
                          if (e.target.value !== row.referred_by) {
                            handleInlineUpdate(row.id, 'referred_by', e.target.value);
                          }
                        }}
                        className="w-full bg-transparent text-[#355E58] focus:outline-none focus:bg-amber-50/50 rounded px-1.5 py-0.5 border border-transparent hover:border-zinc-200"
                      />
                    </td>

                    {/* 3. Probability Pill Dropdown */}
                    <td className="py-2.5 px-3.5 text-center">
                      <select
                        value={row.probability}
                        onChange={(e) =>
                          handleInlineUpdate(row.id, 'probability', e.target.value)
                        }
                        className={`px-3 py-1 rounded-full text-[11px] font-black appearance-none text-center cursor-pointer shadow-2xs border ${getProbabilityBadge(
                          row.probability
                        )}`}
                      >
                        <option value="High" className="bg-white text-zinc-900">High</option>
                        <option value="Medium" className="bg-white text-zinc-900">Medium</option>
                        <option value="Low" className="bg-white text-zinc-900">Low</option>
                      </select>
                    </td>

                    {/* 4. Priority Pill Dropdown */}
                    <td className="py-2.5 px-3.5 text-center">
                      <select
                        value={row.priority}
                        onChange={(e) =>
                          handleInlineUpdate(row.id, 'priority', e.target.value)
                        }
                        className={`px-3 py-1 rounded-md text-[11px] font-black appearance-none text-center cursor-pointer shadow-2xs ${getPriorityBadge(
                          row.priority
                        )}`}
                      >
                        <option value="Critical" className="bg-white text-zinc-900">Critical</option>
                        <option value="Urgent" className="bg-white text-zinc-900">Urgent</option>
                        <option value="Important" className="bg-white text-zinc-900">Important</option>
                        <option value="Other" className="bg-white text-zinc-900">Other</option>
                      </select>
                    </td>

                    {/* 5. Status Pill Dropdown */}
                    <td className="py-2.5 px-3.5 text-center">
                      <select
                        value={row.status}
                        onChange={(e) =>
                          handleInlineUpdate(row.id, 'status', e.target.value)
                        }
                        className={`px-3 py-1 rounded-md text-[11px] font-black appearance-none text-center cursor-pointer shadow-2xs ${getStatusBadge(
                          row.status
                        )}`}
                      >
                        <option value="Lead" className="bg-white text-zinc-900">LEAD</option>
                        <option value="WIP" className="bg-white text-zinc-900">WIP</option>
                        <option value="ENQ" className="bg-white text-zinc-900">ENQ</option>
                        <option value="REF" className="bg-white text-zinc-900">REF</option>
                        <option value="Completed" className="bg-white text-zinc-900">Completed</option>
                        <option value="Shelfed" className="bg-white text-zinc-900">Shelfed</option>
                      </select>
                    </td>

                    {/* 6. Typology Pill Dropdown */}
                    <td className="py-2.5 px-3.5 text-center">
                      <select
                        value={row.typology}
                        onChange={(e) =>
                          handleInlineUpdate(row.id, 'typology', e.target.value)
                        }
                        className={`px-3 py-1 rounded-md text-[11px] font-black appearance-none text-center cursor-pointer shadow-2xs ${getTypologyBadge(
                          row.typology
                        )}`}
                      >
                        <option value="Turn-key" className="bg-white text-zinc-900">Turnkey</option>
                        <option value="EPC" className="bg-white text-zinc-900">EPC</option>
                        <option value="PMC" className="bg-white text-zinc-900">PMC</option>
                        <option value="Architectural" className="bg-white text-zinc-900">Architectural</option>
                        <option value="Self-Re-Development" className="bg-white text-zinc-900">Self-Re-Dev</option>
                      </select>
                    </td>

                    {/* 7. Ticket Size (Hidable) */}
                    <td className="py-2.5 px-3.5 text-right font-mono font-bold text-[#053229]">
                      {isTicketSizeHidden ? (
                        <span className="text-zinc-400 select-none">••••••••</span>
                      ) : (
                        <input
                          type="number"
                          defaultValue={row.ticket_size}
                          onBlur={(e) => {
                            const num = Number(e.target.value);
                            if (num !== row.ticket_size) {
                              handleInlineUpdate(row.id, 'ticket_size', num);
                            }
                          }}
                          className="w-full text-right bg-transparent focus:outline-none focus:bg-amber-50/50 rounded px-1.5 py-0.5 border border-transparent hover:border-zinc-200"
                        />
                      )}
                    </td>

                    {/* 8. Project Owner Dropdown */}
                    <td className="py-2.5 px-3.5 text-center">
                      <select
                        value={row.project_owner}
                        onChange={(e) =>
                          handleInlineUpdate(row.id, 'project_owner', e.target.value)
                        }
                        className={`px-3 py-1 rounded-md text-[11px] font-black appearance-none text-center cursor-pointer shadow-2xs ${getOwnerBadge(
                          row.project_owner
                        )}`}
                      >
                        <option value="Sarang" className="bg-white text-zinc-900">Sarang</option>
                        <option value="Jayesh" className="bg-white text-zinc-900">Jayesh</option>
                        <option value="Anagh" className="bg-white text-zinc-900">Anagh</option>
                      </select>
                    </td>

                    {/* 9. Team Structure (Editable with headcount) */}
                    <td className="py-2.5 px-3.5">
                      <div className="flex items-center gap-1.5">
                        <span className="w-5 h-5 rounded-full bg-zinc-100 border border-zinc-200 font-mono text-[10px] font-bold flex items-center justify-center text-zinc-700">
                          {row.team_value}
                        </span>
                        <input
                          type="text"
                          defaultValue={row.team}
                          onBlur={(e) => {
                            if (e.target.value !== row.team) {
                              handleInlineUpdate(row.id, 'team', e.target.value);
                            }
                          }}
                          className="w-full bg-transparent text-[11px] text-zinc-600 focus:outline-none focus:bg-amber-50/50 rounded px-1 py-0.5 border border-transparent hover:border-zinc-200 truncate"
                        />
                      </div>
                    </td>

                    {/* Action Column: Remove Row */}
                    <td className="py-2.5 px-2 text-right">
                      <button
                        onClick={() => handleDeleteRow(row.id, row.project_name)}
                        className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-red-50 text-red-600 transition-all cursor-pointer"
                        title="Delete Commission (CEO Only)"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ========================================================================= */}
      {/* ADD COMMISSION MODAL                                                      */}
      {/* ========================================================================= */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#053229]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#A78D78]/30 rounded-3xl w-full max-w-xl p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#A78D78]/20 pb-3">
              <div>
                <span className="text-[10px] font-mono font-bold uppercase text-[#355E58]">
                  Commission Registrar
                </span>
                <h3 className="font-bold text-[#053229] text-base">
                  Add New Commission to Master Matrix
                </h3>
              </div>
              <button
                onClick={() => setIsAddModalOpen(false)}
                className="text-[#355E58] hover:text-[#053229]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddProject} className="space-y-3.5">
              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                  1. Project Name / Description
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Croda - EWB TABLES 1st floor 3 cabin"
                  value={newProjectForm.project_name}
                  onChange={(e) =>
                    setNewProjectForm({ ...newProjectForm, project_name: e.target.value })
                  }
                  className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                    2. Referred By
                  </label>
                  <input
                    type="text"
                    placeholder="Croda Facilities / Direct Client"
                    value={newProjectForm.referred_by}
                    onChange={(e) =>
                      setNewProjectForm({ ...newProjectForm, referred_by: e.target.value })
                    }
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                    Reference Sr. No.
                  </label>
                  <input
                    type="text"
                    placeholder="1c, 1b, LD 05"
                    value={newProjectForm.sr_no}
                    onChange={(e) =>
                      setNewProjectForm({ ...newProjectForm, sr_no: e.target.value })
                    }
                    className="w-full mt-1 px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                    3. Probability
                  </label>
                  <select
                    value={newProjectForm.probability}
                    onChange={(e) =>
                      setNewProjectForm({
                        ...newProjectForm,
                        probability: e.target.value as any,
                      })
                    }
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none"
                  >
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                    4. Priority
                  </label>
                  <select
                    value={newProjectForm.priority}
                    onChange={(e) =>
                      setNewProjectForm({
                        ...newProjectForm,
                        priority: e.target.value as any,
                      })
                    }
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none"
                  >
                    <option value="Critical">Critical</option>
                    <option value="Urgent">Urgent</option>
                    <option value="Important">Important</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                    5. Status
                  </label>
                  <select
                    value={newProjectForm.status}
                    onChange={(e) =>
                      setNewProjectForm({
                        ...newProjectForm,
                        status: e.target.value as any,
                      })
                    }
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none"
                  >
                    <option value="Lead">Lead</option>
                    <option value="WIP">WIP</option>
                    <option value="ENQ">ENQ</option>
                    <option value="REF">REF</option>
                    <option value="Completed">Completed</option>
                    <option value="Shelfed">Shelfed</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                    6. Typology
                  </label>
                  <select
                    value={newProjectForm.typology}
                    onChange={(e) =>
                      setNewProjectForm({
                        ...newProjectForm,
                        typology: e.target.value as any,
                      })
                    }
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none"
                  >
                    <option value="Turn-key">Turnkey</option>
                    <option value="EPC">EPC</option>
                    <option value="PMC">PMC</option>
                    <option value="Architectural">Architectural</option>
                    <option value="Self-Re-Development">Self-Re-Development</option>
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                    7. Ticket Size (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={newProjectForm.ticket_size}
                    onChange={(e) =>
                      setNewProjectForm({
                        ...newProjectForm,
                        ticket_size: Number(e.target.value),
                      })
                    }
                    className="w-full mt-1 px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                    8. Project Owner
                  </label>
                  <select
                    value={newProjectForm.project_owner}
                    onChange={(e) =>
                      setNewProjectForm({
                        ...newProjectForm,
                        project_owner: e.target.value,
                      })
                    }
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none"
                  >
                    <option value="Sarang">Sarang</option>
                    <option value="Jayesh">Jayesh</option>
                    <option value="Anagh">Anagh</option>
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                    9. Team Headcount
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={newProjectForm.team_value}
                    onChange={(e) =>
                      setNewProjectForm({
                        ...newProjectForm,
                        team_value: Number(e.target.value),
                      })
                    }
                    className="w-full mt-1 px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                    Team Composition
                  </label>
                  <input
                    type="text"
                    placeholder="2 Arch, 1 Civil"
                    value={newProjectForm.team}
                    onChange={(e) =>
                      setNewProjectForm({
                        ...newProjectForm,
                        team: e.target.value,
                      })
                    }
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs text-[#053229] focus:outline-none"
                  />
                </div>
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-[#A78D78]/20">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#355E58] hover:bg-[#FAF8F5] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={addingProject}
                  className="px-5 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50"
                >
                  {addingProject && (
                    <Loader2 className="w-4 h-4 animate-spin text-[#72B0AB]" />
                  )}
                  <span>Commit to Matrix</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* CEO PIN UNLOCK MODAL                                                      */}
      {/* ========================================================================= */}
      {showPinModal && (
        <div className="fixed inset-0 z-50 bg-[#053229]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#A78D78]/30 rounded-3xl w-full max-w-sm p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#A78D78]/20 pb-3">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#053229]" />
                <h3 className="font-bold text-[#053229] text-sm">
                  Executive Security Check
                </h3>
              </div>
              <button
                onClick={() => setShowPinModal(false)}
                className="text-[#355E58] hover:text-[#053229]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-[#355E58]">
              Enter CEO Security PIN (`2026`) or master account password to decrypt the monthly lead cashflow matrix:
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
                className={`w-full px-3 py-2 font-mono text-center tracking-widest text-base border rounded-xl focus:outline-none ${
                  pinError
                    ? 'border-red-500 bg-red-50 text-red-900'
                    : 'border-[#A78D78]/30 text-[#053229]'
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
                  className="px-3 py-1.5 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#355E58]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold"
                >
                  Authenticate
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}