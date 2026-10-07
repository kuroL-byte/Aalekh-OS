'use client';

import React, { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';
import { studioToast } from '@/lib/toast';
import {
  LayoutDashboard,
  Flame,
  GitBranch,
  Building,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Calendar,
  Clock,
  ArrowRight,
  TrendingUp,
  ShieldCheck,
  HardHat,
  Compass,
  Truck,
  Users2,
  FileText,
  DollarSign,
  ChevronRight,
  Plus,
  X,
  Loader2,
  MessageSquare
} from 'lucide-react';

// 16 Standard Architectural Commission Stages
const ARCHITECTURAL_STAGES = [
  'Stage 01: Client Brief & Feasibility',
  'Stage 02: Site & Geotechnical Survey',
  'Stage 03: Pre-Concept & Massing',
  'Stage 04: Concept Design',
  'Stage 05: Schematic Design',
  'Stage 06: Statutory Sanctions',
  'Stage 07: Design Development (DD)',
  'Stage 08: Structural & MEP Coordination',
  'Stage 09: GFC Technical Issue',
  'Stage 10: BOQ & Tender Preparation',
  'Stage 11: Contractor Procurement',
  'Stage 12: Substructure & Foundation',
  'Stage 13: Superstructure Execution',
  'Stage 14: Interior Finishes & Millwork',
  'Stage 15: Snagging & Pre-Handover',
  'Stage 16: Project Handover & As-Built',
] as const;

interface Project {
  id: string;
  project_code: string;
  project_name: string;
  client_name: string;
  current_stage: string;
  total_budget: number;
  created_at: string;
}

interface Approval {
  id: string;
  project_id: string;
  title: string;
  approval_type: string;
  amount: number;
  justification: string;
  priority: 'low' | 'medium' | 'urgent';
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
  project?: { project_code: string; project_name: string };
}

interface Meeting {
  id: string;
  title: string;
  meeting_type: string;
  scheduled_at: string;
  duration_minutes: number;
  location_or_link?: string;
  agenda?: string;
  notes?: string;
  action_items?: string;
  status: string;
}

interface StageHistory {
  id: string;
  project_id: string;
  from_stage: string;
  to_stage: string;
  reason_or_notes?: string;
  gate_override: boolean;
  created_at: string;
  project?: { project_code: string; project_name: string };
}

export default function CEODashboardMaster() {
  const { user } = useAuth();
  const supabase = createClient();

  // Navigation Sub-tab: executivehome | cockpit | pipeline
  const [activeTab, setActiveTab] = useState<'home' | 'cockpit' | 'pipeline'>('home');

  const [projects, setProjects] = useState<Project[]>([]);
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [stageHistory, setStageHistory] = useState<StageHistory[]>([]);
  const [openSnagCount, setOpenSnagCount] = useState<number>(0);
  const [loading, setLoading] = useState(true);

  // Stage Advance Modal State
  const [isAdvanceModalOpen, setIsAdvanceModalOpen] = useState(false);
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const [targetStage, setTargetStage] = useState<string>(ARCHITECTURAL_STAGES[0]);
  const [overrideReason, setOverrideReason] = useState<string>('');
  const [isGateOverride, setIsGateOverride] = useState<boolean>(false);
  const [advancing, setAdvancing] = useState(false);

  // Meeting Notes Drawer State
  const [activeMeeting, setActiveMeeting] = useState<Meeting | null>(null);
  const [meetingDirectives, setMeetingDirectives] = useState<string>('');
  const [updatingMeeting, setUpdatingMeeting] = useState(false);

  useEffect(() => {
    loadDashboardData();
  }, []);

  async function loadDashboardData() {
    setLoading(true);

    const [projectsRes, approvalsRes, meetingsRes, historyRes, snagsRes] = await Promise.all([
      supabase.from('projects').select('*').order('created_at', { ascending: false }),
      supabase
        .from('executive_approvals')
        .select(`
          id, project_id, title, approval_type, amount, justification, priority, status, created_at,
          project:projects(project_code, project_name)
        `)
        .order('created_at', { ascending: false }),
      supabase
        .from('executive_meetings')
        .select('*')
        .order('scheduled_at', { ascending: true }),
      supabase
        .from('project_lifecycle_history')
        .select(`
          id, project_id, from_stage, to_stage, reason_or_notes, gate_override, created_at,
          project:projects(project_code, project_name)
        `)
        .order('created_at', { ascending: false })
        .limit(10),
      supabase.from('snag_items').select('id', { count: 'exact' }).eq('status', 'open'),
    ]);

    if (projectsRes.data) setProjects(projectsRes.data as Project[]);
    if (approvalsRes.data) setApprovals(approvalsRes.data as unknown as Approval[]);
    if (meetingsRes.data) setMeetings(meetingsRes.data as Meeting[]);
    if (historyRes.data) setStageHistory(historyRes.data as unknown as StageHistory[]);
    if (snagsRes.count !== null) setOpenSnagCount(snagsRes.count || 0);

    setLoading(false);
  }

  // --- APPROVAL ACTIONS ---
  const handleApprovalAction = async (approvalId: string, status: 'approved' | 'rejected') => {
    try {
      const { error } = await supabase
        .from('executive_approvals')
        .update({ status, reviewed_at: new Date().toISOString() })
        .eq('id', approvalId);

      if (error) throw error;

      setApprovals((prev) =>
        prev.map((a) => (a.id === approvalId ? { ...a, status } : a))
      );
      studioToast.success(
        status === 'approved' ? 'Request Approved' : 'Request Rejected',
        'Executive decision logged to ledger.'
      );
    } catch {
      studioToast.error('Action Failed', 'Could not update approval status.');
    }
  };

  // --- STAGE ADVANCEMENT ACTION ---
  const handleAdvanceStage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProject) return;

    setAdvancing(true);
    try {
      // 1. Record stage transition audit
      const { error: histError } = await supabase.from('project_lifecycle_history').insert({
        project_id: selectedProject.id,
        from_stage: selectedProject.current_stage,
        to_stage: targetStage,
        reason_or_notes: overrideReason.trim() || 'Executive Stage Gate Signoff',
        gate_override: isGateOverride,
        transitioned_by: user?.id || null,
      });

      if (histError) throw histError;

      // 2. Update projects table
      const { error: projError } = await supabase
        .from('projects')
        .update({ current_stage: targetStage })
        .eq('id', selectedProject.id);

      if (projError) throw projError;

      studioToast.success(
        'Project Stage Advanced',
        `${selectedProject.project_code} transitioned to ${targetStage}`
      );
      setIsAdvanceModalOpen(false);
      setOverrideReason('');
      setIsGateOverride(false);
      loadDashboardData();
    } catch (err: unknown) {
      studioToast.error('Stage Advance Failed', err instanceof Error ? err.message : 'Database error');
    } finally {
      setAdvancing(false);
    }
  };

  // --- MEETING ACTIONS ---
  const handleSaveMeetingNotes = async (meetingId: string, markComplete: boolean = false) => {
    setUpdatingMeeting(true);
    try {
      const { error } = await supabase
        .from('executive_meetings')
        .update({
          notes: meetingDirectives,
          status: markComplete ? 'completed' : 'in_progress',
          updated_at: new Date().toISOString(),
        })
        .eq('id', meetingId);

      if (error) throw error;

      studioToast.success(
        markComplete ? 'Meeting Concluded' : 'Directives Saved',
        'Executive meeting ledger updated.'
      );
      setActiveMeeting(null);
      loadDashboardData();
    } catch {
      studioToast.error('Meeting Update Failed', 'Failed to update meeting record.');
    } finally {
      setUpdatingMeeting(false);
    }
  };

  // Aggregates
  const totalPortfolioValue = projects.reduce((acc, p) => acc + (Number(p.total_budget) || 0), 0);
  const pendingApprovals = approvals.filter((a) => a.status === 'pending');
  const upcomingMeetings = meetings.filter((m) => m.status !== 'completed');

  return (
    <div className="min-h-screen bg-[#E1D4C2] text-[#053229] p-4 md:p-6 space-y-6 font-sans selection:bg-[#A78D78] selection:text-white">
      
      {/* Executive Command Banner */}
      <div className="bg-white border border-[#A78D78]/30 rounded-2xl p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-[#053229] text-[#E1D4C2] rounded-xl shadow-md">
            <LayoutDashboard className="w-8 h-8 text-[#72B0AB]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider bg-[#053229] text-[#E1D4C2] px-2 py-0.5 rounded">
                Principal Command
              </span>
              <span className="text-xs text-[#355E58] font-mono">Archemist Studio OS</span>
            </div>
            <h1 className="text-2xl font-black tracking-tight text-[#053229] mt-0.5">
              Executive Governance & Lifecycle Cockpit
            </h1>
          </div>
        </div>

        {/* 3 Executive Mode Selectors */}
        <div className="flex items-center gap-1.5 p-1 bg-[#E1D4C2]/60 border border-[#A78D78]/30 rounded-xl">
          <button
            onClick={() => setActiveTab('home')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === 'home'
                ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
                : 'text-[#355E58] hover:text-[#053229]'
            }`}
          >
            <Building className="w-3.5 h-3.5" />
            <span>Executive Home</span>
          </button>

          <button
            onClick={() => setActiveTab('cockpit')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-2 cursor-pointer relative ${
              activeTab === 'cockpit'
                ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
                : 'text-[#355E58] hover:text-[#053229]'
            }`}
          >
            <Flame className="w-3.5 h-3.5 text-[#FE9179]" />
            <span>Priority Cockpit</span>
            {pendingApprovals.length > 0 && (
              <span className="ml-1 px-1.5 py-0.2 bg-[#FE9179] text-white text-[10px] font-black rounded-full">
                {pendingApprovals.length}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('pipeline')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === 'pipeline'
                ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
                : 'text-[#355E58] hover:text-[#053229]'
            }`}
          >
            <GitBranch className="w-3.5 h-3.5 text-[#72B0AB]" />
            <span>16-Stage Pipeline</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-24 text-xs font-mono font-bold text-[#355E58]">
          <Clock className="w-5 h-5 animate-spin mr-2 text-[#72B0AB]" /> Synchronizing Executive Cockpit...
        </div>
      ) : (
        <>
          {/* ========================================================================= */}
          {/* 1. EXECUTIVE HOME VIEW                                                     */}
          {/* ========================================================================= */}
          {activeTab === 'home' && (
            <div className="space-y-6">
              {/* Macro KPIs */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="bg-white border border-[#A78D78]/30 rounded-2xl p-5 shadow-xs">
                  <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#355E58]">
                    Portfolio Commission Capital
                  </div>
                  <div className="text-2xl font-black text-[#053229] mt-1">
                    ₹{(totalPortfolioValue / 10000000).toFixed(2)} <span className="text-xs font-bold">Cr</span>
                  </div>
                  <p className="text-[11px] text-[#A78D78] mt-1 font-mono">
                    ₹{(totalPortfolioValue / 100000).toFixed(1)} Lakhs in execution
                  </p>
                </div>

                <div className="bg-white border border-[#A78D78]/30 rounded-2xl p-5 shadow-xs">
                  <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#355E58]">
                    Active Studio Commissions
                  </div>
                  <div className="text-2xl font-black text-[#053229] mt-1">
                    {projects.length}
                  </div>
                  <p className="text-[11px] text-[#A78D78] mt-1 font-mono">
                    Across 16 lifecycle stages
                  </p>
                </div>

                <div className="bg-white border border-[#A78D78]/30 rounded-2xl p-5 shadow-xs">
                  <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#355E58]">
                    Pending Executive Decisions
                  </div>
                  <div className="text-2xl font-black text-[#FE9179] mt-1">
                    {pendingApprovals.length}
                  </div>
                  <p className="text-[11px] text-[#355E58] mt-1">
                    Awaiting Principal Architect sign-off
                  </p>
                </div>

                <div className="bg-white border border-[#A78D78]/30 rounded-2xl p-5 shadow-xs">
                  <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#355E58]">
                    Open Site Defects
                  </div>
                  <div className="text-2xl font-black text-[#053229] mt-1">
                    {openSnagCount}
                  </div>
                  <p className="text-[11px] text-[#A78D78] mt-1 font-mono">
                    Field snags in resolution loop
                  </p>
                </div>
              </div>

              {/* Departmental Command Strip */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div className="bg-white border border-[#A78D78]/30 rounded-2xl p-4 shadow-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-[#053229]">Architecture Hub</span>
                    <Compass className="w-4 h-4 text-[#72B0AB]" />
                  </div>
                  <p className="text-[11px] text-[#355E58]">GFC Sheet Releases & Concept Presentation Boards.</p>
                  <a href="/architecture" className="text-[11px] font-bold text-[#053229] hover:underline flex items-center gap-1">
                    Enter Studio <ChevronRight className="w-3 h-3" />
                  </a>
                </div>

                <div className="bg-white border border-[#A78D78]/30 rounded-2xl p-4 shadow-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-[#053229]">Civil & Site Ops</span>
                    <HardHat className="w-4 h-4 text-[#B89D47]" />
                  </div>
                  <p className="text-[11px] text-[#355E58]">Daily Site Reports, BOQ tracking & field snags.</p>
                  <a href="/site" className="text-[11px] font-bold text-[#053229] hover:underline flex items-center gap-1">
                    Inspect Sites <ChevronRight className="w-3 h-3" />
                  </a>
                </div>

                <div className="bg-white border border-[#A78D78]/30 rounded-2xl p-4 shadow-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-[#053229]">Procurement & Trade</span>
                    <Truck className="w-4 h-4 text-[#72B0AB]" />
                  </div>
                  <p className="text-[11px] text-[#355E58]">Vendor directory, delivery challans & contractor scopes.</p>
                  <a href="/procurement" className="text-[11px] font-bold text-[#053229] hover:underline flex items-center gap-1">
                    Manage Trades <ChevronRight className="w-3 h-3" />
                  </a>
                </div>

                <div className="bg-white border border-[#A78D78]/30 rounded-2xl p-4 shadow-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-[#053229]">People & HR</span>
                    <Users2 className="w-4 h-4 text-[#FE9179]" />
                  </div>
                  <p className="text-[11px] text-[#355E58]">Staffing matrix, studio attendance & leave approvals.</p>
                  <a href="/hr" className="text-[11px] font-bold text-[#053229] hover:underline flex items-center gap-1">
                    Governance <ChevronRight className="w-3 h-3" />
                  </a>
                </div>
              </div>

              {/* Commission Portfolio Quick Register */}
              <div className="bg-white border border-[#A78D78]/30 rounded-2xl p-5 shadow-xs space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-sm text-[#053229]">Active Commission Portfolio</h3>
                  <button
                    onClick={() => setActiveTab('pipeline')}
                    className="text-xs font-bold text-[#355E58] hover:text-[#053229] flex items-center gap-1"
                  >
                    View 16-Stage Pipeline <ChevronRight className="w-3 h-3" />
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#E1D4C2]/40 border-b border-[#A78D78]/30 text-[#355E58] font-mono uppercase text-[10px]">
                      <tr>
                        <th className="py-2.5 px-3">Code</th>
                        <th className="py-2.5 px-3">Commission Name</th>
                        <th className="py-2.5 px-3">Client</th>
                        <th className="py-2.5 px-3">Current Pipeline Stage</th>
                        <th className="py-2.5 px-3 text-right">Budget Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#A78D78]/15">
                      {projects.slice(0, 8).map((p) => (
                        <tr key={p.id} className="hover:bg-[#E1D4C2]/15">
                          <td className="py-2.5 px-3 font-mono font-bold text-[#053229]">{p.project_code}</td>
                          <td className="py-2.5 px-3 font-semibold text-[#053229]">{p.project_name}</td>
                          <td className="py-2.5 px-3 text-[#355E58]">{p.client_name}</td>
                          <td className="py-2.5 px-3">
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#053229] text-[#E1D4C2]">
                              {p.current_stage}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-[#053229]">
                            ₹{Number(p.total_budget).toLocaleString('en-IN')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* 2. PRIORITY COCKPIT VIEW                                                   */}
          {/* ========================================================================= */}
          {activeTab === 'cockpit' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left Column: Urgent Approvals Deck */}
              <div className="lg:col-span-7 space-y-4">
                <div className="bg-white border border-[#A78D78]/30 rounded-2xl p-5 shadow-xs space-y-4">
                  <div className="flex items-center justify-between border-b border-[#A78D78]/20 pb-3">
                    <div className="flex items-center gap-2">
                      <Flame className="w-5 h-5 text-[#FE9179]" />
                      <h2 className="font-bold text-sm text-[#053229]">Executive Approvals & Signoffs</h2>
                    </div>
                    <span className="text-[10px] font-mono font-bold bg-[#FE9179]/20 text-[#FE9179] px-2 py-0.5 rounded-full">
                      {pendingApprovals.length} Pending Actions
                    </span>
                  </div>

                  {pendingApprovals.length === 0 ? (
                    <div className="py-12 text-center text-xs text-[#355E58] border border-dashed border-[#A78D78]/30 rounded-xl">
                      No pending approvals requiring CEO intervention. All clear.
                    </div>
                  ) : (
                    pendingApprovals.map((appr) => (
                      <div
                        key={appr.id}
                        className="p-4 rounded-xl border border-[#A78D78]/25 bg-[#E1D4C2]/15 space-y-3"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-[10px] font-bold uppercase bg-[#053229] text-[#E1D4C2] px-2 py-0.5 rounded">
                            {appr.approval_type.replace('_', ' ')}
                          </span>
                          <span className="font-mono font-bold text-sm text-[#053229]">
                            ₹{Number(appr.amount).toLocaleString('en-IN')}
                          </span>
                        </div>

                        <div>
                          <h4 className="font-bold text-sm text-[#053229]">{appr.title}</h4>
                          <div className="text-[11px] font-mono text-[#355E58] mt-0.5">
                            Commission: {appr.project?.project_code} • {appr.project?.project_name}
                          </div>
                          <p className="text-xs text-[#355E58] mt-2 bg-white p-2.5 rounded-lg border border-[#A78D78]/20">
                            {appr.justification}
                          </p>
                        </div>

                        <div className="pt-2 flex items-center justify-end gap-2 border-t border-[#A78D78]/20">
                          <button
                            onClick={() => handleApprovalAction(appr.id, 'rejected')}
                            className="px-3 py-1.5 border border-[#FE9179]/40 text-[#FE9179] hover:bg-[#FE9179]/10 rounded-xl text-xs font-bold transition-all cursor-pointer"
                          >
                            Reject
                          </button>
                          <button
                            onClick={() => handleApprovalAction(appr.id, 'approved')}
                            className="px-4 py-1.5 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
                          >
                            Authorize Request
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Right Column: Executive Meetings (Task 6) */}
              <div className="lg:col-span-5 space-y-4">
                <div className="bg-white border border-[#A78D78]/30 rounded-2xl p-5 shadow-xs space-y-4">
                  <div className="flex items-center justify-between border-b border-[#A78D78]/20 pb-3">
                    <div className="flex items-center gap-2">
                      <Calendar className="w-5 h-5 text-[#72B0AB]" />
                      <h2 className="font-bold text-sm text-[#053229]">Scheduled Executive Syncs</h2>
                    </div>
                    <span className="text-[10px] font-mono font-bold text-[#355E58]">
                      HR $\leftrightarrow$ CEO Bridge
                    </span>
                  </div>

                  {upcomingMeetings.length === 0 ? (
                    <div className="py-12 text-center text-xs text-[#355E58] border border-dashed border-[#A78D78]/30 rounded-xl">
                      No executive meetings scheduled today.
                    </div>
                  ) : (
                    upcomingMeetings.map((m) => (
                      <div
                        key={m.id}
                        className="p-3.5 rounded-xl border border-[#A78D78]/25 bg-white space-y-2 hover:border-[#053229] transition-all"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-[10px] font-bold text-[#355E58] bg-[#E1D4C2]/60 px-2 py-0.5 rounded">
                            {new Date(m.scheduled_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                          <span className="text-[10px] font-bold uppercase text-[#053229]">
                            {m.meeting_type.replace('_', ' ')}
                          </span>
                        </div>

                        <h4 className="font-bold text-xs text-[#053229]">{m.title}</h4>
                        {m.agenda && (
                          <p className="text-[11px] text-[#355E58] line-clamp-2">{m.agenda}</p>
                        )}

                        <div className="pt-2 flex items-center justify-between border-t border-[#A78D78]/15">
                          <button
                            onClick={() => {
                              setActiveMeeting(m);
                              setMeetingDirectives(m.notes || '');
                            }}
                            className="text-xs font-bold text-[#053229] hover:underline flex items-center gap-1 cursor-pointer"
                          >
                            <MessageSquare className="w-3.5 h-3.5 text-[#72B0AB]" />
                            <span>Directives / Notes</span>
                          </button>

                          <button
                            onClick={() => handleSaveMeetingNotes(m.id, true)}
                            className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                          >
                            Mark Concluded
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* 3. 16-STAGE PIPELINE VIEW                                                  */}
          {/* ========================================================================= */}
          {activeTab === 'pipeline' && (
            <div className="space-y-6">
              {/* Stage Overview Banner */}
              <div className="bg-white border border-[#A78D78]/30 rounded-2xl p-5 shadow-xs space-y-2">
                <div className="flex items-center justify-between">
                  <h2 className="font-bold text-sm text-[#053229]">Architectural Lifecycle Matrix</h2>
                  <span className="text-xs font-mono font-bold text-[#355E58]">
                    16 Gates • Statutory to Execution
                  </span>
                </div>
                <p className="text-xs text-[#355E58]">
                  Click &quot;Advance Gate&quot; on any project to progress its lifecycle stage or trigger an authorized CEO fast-track override.
                </p>
              </div>

              {/* Commission Stage Progression Table */}
              <div className="bg-white border border-[#A78D78]/30 rounded-2xl p-5 shadow-xs overflow-x-auto space-y-4">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#E1D4C2]/40 border-b border-[#A78D78]/30 text-[#355E58] font-mono uppercase text-[10px]">
                    <tr>
                      <th className="py-3 px-3">Commission Code</th>
                      <th className="py-3 px-3">Project & Client</th>
                      <th className="py-3 px-3">Active Pipeline Gate</th>
                      <th className="py-3 px-3">Stage Progress</th>
                      <th className="py-3 px-3 text-right">CEO Stage Controller</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#A78D78]/15">
                    {projects.map((proj) => {
                      const currentIdx = ARCHITECTURAL_STAGES.findIndex((s) => s === proj.current_stage);
                      const progressPct = currentIdx >= 0 ? Math.round(((currentIdx + 1) / 16) * 100) : 10;

                      return (
                        <tr key={proj.id} className="hover:bg-[#E1D4C2]/15 transition-colors">
                          <td className="py-3 px-3 font-mono font-bold text-[#053229]">{proj.project_code}</td>
                          <td className="py-3 px-3">
                            <div className="font-bold text-[#053229]">{proj.project_name}</div>
                            <div className="text-[11px] text-[#355E58]">{proj.client_name}</div>
                          </td>
                          <td className="py-3 px-3">
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#053229] text-[#E1D4C2]">
                              {proj.current_stage}
                            </span>
                          </td>
                          <td className="py-3 px-3 min-w-[140px]">
                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[10px] font-mono text-[#355E58]">
                                <span>Gate {currentIdx + 1} of 16</span>
                                <span className="font-bold text-[#053229]">{progressPct}%</span>
                              </div>
                              <div className="w-full h-1.5 bg-[#E1D4C2]/60 rounded-full overflow-hidden">
                                <div className="h-full bg-[#053229] rounded-full" style={{ width: `${progressPct}%` }} />
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right">
                            <button
                              onClick={() => {
                                setSelectedProject(proj);
                                setTargetStage(ARCHITECTURAL_STAGES[Math.min(15, (currentIdx >= 0 ? currentIdx + 1 : 1))]);
                                setIsAdvanceModalOpen(true);
                              }}
                              className="px-3 py-1 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
                            >
                              Advance Gate
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Stage Transition Audit History (Task 7 Audit Log) */}
              <div className="bg-white border border-[#A78D78]/30 rounded-2xl p-5 shadow-xs space-y-3">
                <h3 className="font-bold text-sm text-[#053229]">Recent Stage Transition Audit Ledger</h3>
                {stageHistory.length === 0 ? (
                  <p className="text-xs text-[#355E58] italic">No gate transitions recorded yet.</p>
                ) : (
                  <div className="space-y-2">
                    {stageHistory.map((h) => (
                      <div
                        key={h.id}
                        className="p-3 rounded-xl border border-[#A78D78]/20 bg-[#E1D4C2]/10 flex flex-col sm:flex-row sm:items-center justify-between text-xs gap-2"
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-[#053229]">{h.project?.project_code}</span>
                            <span className="text-[#355E58]">&rarr;</span>
                            <span className="font-bold text-[#053229]">{h.to_stage}</span>
                            {h.gate_override && (
                              <span className="px-1.5 py-0.2 bg-[#FE9179] text-white text-[9px] font-bold rounded uppercase">
                                Override
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#355E58] italic">{h.reason_or_notes}</div>
                        </div>
                        <span className="text-[10px] font-mono text-[#355E58]">
                          {new Date(h.created_at).toLocaleDateString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* ========================================================================= */}
      {/* ADVANCE STAGE MODAL                                                       */}
      {/* ========================================================================= */}
      {isAdvanceModalOpen && selectedProject && (
        <div className="fixed inset-0 z-50 bg-[#053229]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#A78D78]/30 rounded-3xl w-full max-w-lg p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#A78D78]/20 pb-3">
              <div>
                <span className="text-[10px] font-mono font-bold text-[#355E58]">{selectedProject.project_code}</span>
                <h3 className="font-bold text-[#053229] text-base">Advance Architectural Stage Gate</h3>
              </div>
              <button onClick={() => setIsAdvanceModalOpen(false)} className="text-[#355E58] hover:text-[#053229]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAdvanceStage} className="space-y-3.5">
              <div className="p-3 rounded-xl bg-[#E1D4C2]/30 border border-[#A78D78]/20 text-xs">
                <span className="text-[#355E58] block">Current Stage:</span>
                <span className="font-bold text-[#053229]">{selectedProject.current_stage}</span>
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Advance To Stage</label>
                <select
                  value={targetStage}
                  onChange={(e) => setTargetStage(e.target.value)}
                  className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] bg-white focus:outline-none"
                >
                  {ARCHITECTURAL_STAGES.map((stg) => (
                    <option key={stg} value={stg}>{stg}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                  Audit Justification / Sign-off Rationale
                </label>
                <textarea
                  rows={2}
                  required
                  placeholder="e.g. Municipal sanction order received; GFC drawings issued to site team..."
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="gateOverride"
                  checked={isGateOverride}
                  onChange={(e) => setIsGateOverride(e.target.checked)}
                  className="w-4 h-4 rounded text-[#053229] focus:ring-0 cursor-pointer"
                />
                <label htmlFor="gateOverride" className="text-xs text-[#053229] font-semibold cursor-pointer">
                  Fast-Track Gate Override (Principal Architect sign-off)
                </label>
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-[#A78D78]/20">
                <button
                  type="button"
                  onClick={() => setIsAdvanceModalOpen(false)}
                  className="px-4 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#355E58] hover:bg-[#E1D4C2]/30 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={advancing}
                  className="px-5 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50"
                >
                  {advancing && <Loader2 className="w-4 h-4 animate-spin text-[#72B0AB]" />}
                  <span>Sign & Transition Gate</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MEETING DIRECTIVES DRAWER                                                 */}
      {/* ========================================================================= */}
      {activeMeeting && (
        <div className="fixed inset-0 z-50 bg-[#053229]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#A78D78]/30 rounded-3xl w-full max-w-lg p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#A78D78]/20 pb-3">
              <div>
                <span className="text-[10px] font-mono font-bold text-[#355E58] uppercase">{activeMeeting.meeting_type}</span>
                <h3 className="font-bold text-[#053229] text-base">{activeMeeting.title}</h3>
              </div>
              <button onClick={() => setActiveMeeting(null)} className="text-[#355E58] hover:text-[#053229]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                  Principal Directives & Action Items
                </label>
                <textarea
                  rows={4}
                  placeholder="Type executive feedback, next steps, and contractor directives here..."
                  value={meetingDirectives}
                  onChange={(e) => setMeetingDirectives(e.target.value)}
                  className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#A78D78]/20">
                <button
                  type="button"
                  onClick={() => setActiveMeeting(null)}
                  className="px-4 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#355E58] hover:bg-[#E1D4C2]/30 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={updatingMeeting}
                  onClick={() => handleSaveMeetingNotes(activeMeeting.id, false)}
                  className="px-4 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold transition-all shadow-md cursor-pointer disabled:opacity-50"
                >
                  Save Directives
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}