'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';
import {
  Users2,
  UserPlus2,
  CalendarCheck2,
  Layers,
  Search,
  CheckCircle2,
  XCircle,
  Building2,
  Clock,
  Phone,
  Mail,
  Shield,
  Briefcase,
  AlertTriangle,
  BadgeCheck,
  Calendar,
  X,
  Plus
} from 'lucide-react';

interface ExtendedStaff {
  id: string;
  full_name: string;
  email: string;
  phone?: string;
  department: string;
  designation: string;
  role_title: string;
  employment_type: 'full_time' | 'intern' | 'contractor';
  work_location: 'studio' | 'site' | 'hybrid';
  coa_registration_number?: string;
  allocated_leaves_per_year: number;
  leaves_taken: number;
  is_active: boolean;
  can_approve_budget: boolean;
  can_advance_stage: boolean;
  can_release_gfc: boolean;
  can_log_blocker: boolean;
}

interface LeaveRequest {
  id: string;
  user_id: string;
  leave_type: string;
  start_date: string;
  end_date: string;
  days_count: number;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
  user_profiles?: {
    full_name: string;
    designation: string;
    department: string;
  };
}

interface ProjectAllocation {
  id: string;
  user_id: string;
  project_id: string;
  allocation_percentage: number;
  role_on_project: string;
  is_lead: boolean;
  user?: {
    full_name: string;
    department: string;
  };
  project?: {
    project_code: string;
    project_name: string;
  };
}

interface ProjectOption {
  id: string;
  project_code: string;
  project_name: string;
}

export default function HRMasterPortal() {
  const router = useRouter();
  const { user: currentUser, loading: authLoading } = useAuth();
  const supabase = createClient();

  const [staff, setStaff] = useState<ExtendedStaff[]>([]);
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [allocations, setAllocations] = useState<ProjectAllocation[]>([]);
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [loading, setLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<'directory' | 'matrix' | 'allocations' | 'leaves'>('directory');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDept, setSelectedDept] = useState<string>('all');

  const [isStaffModalOpen, setIsStaffModalOpen] = useState(false);
  const [isAllocModalOpen, setIsAllocModalOpen] = useState(false);
  const [isLeaveModalOpen, setIsLeaveModalOpen] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const [staffForm, setStaffForm] = useState<{
    full_name: string;
    email: string;
    phone: string;
    department: string;
    designation: string;
    role_title: string;
    employment_type: 'full_time' | 'intern' | 'contractor';
    work_location: 'studio' | 'site' | 'hybrid';
    coa_registration_number: string;
    allocated_leaves_per_year: number;
    can_approve_budget: boolean;
    can_advance_stage: boolean;
    can_release_gfc: boolean;
    can_log_blocker: boolean;
  }>({
    full_name: '',
    email: '',
    phone: '',
    department: 'architecture',
    designation: 'Project Architect',
    role_title: 'Studio Design & Working Drawings',
    employment_type: 'full_time',
    work_location: 'studio',
    coa_registration_number: '',
    allocated_leaves_per_year: 18,
    can_approve_budget: false,
    can_advance_stage: false,
    can_release_gfc: true,
    can_log_blocker: false,
  });

  const [allocForm, setAllocForm] = useState({
    user_id: '',
    project_id: '',
    allocation_percentage: 50,
    role_on_project: 'Lead Project Architect',
    is_lead: true,
  });

  const [leaveForm, setLeaveForm] = useState({
    user_id: '',
    leave_type: 'casual',
    start_date: '',
    end_date: '',
    days_count: 1,
    reason: '',
  });

  const isAuthorized = currentUser?.department === 'ceo' || currentUser?.department === 'hr';

  useEffect(() => {
    if (!authLoading && !isAuthorized) {
      router.replace('/');
    }
  }, [currentUser, authLoading, isAuthorized, router]);

  useEffect(() => {
    if (isAuthorized) {
      fetchMasterHRData();
    }
  }, [isAuthorized]);

  async function fetchMasterHRData() {
    setLoading(true);

    const [staffRes, leavesRes, allocRes, projectsRes] = await Promise.all([
      supabase.from('user_profiles').select('*').order('full_name', { ascending: true }),
      supabase
        .from('hr_leave_requests')
        .select(`
          id, user_id, leave_type, start_date, end_date, days_count, reason, status, created_at,
          user_profiles:user_id(full_name, designation, department)
        `)
        .order('created_at', { ascending: false }),
      supabase
        .from('hr_project_allocations')
        .select(`
          id, user_id, project_id, allocation_percentage, role_on_project, is_lead,
          user:user_id(full_name, department),
          project:project_id(project_code, project_name)
        `)
        .order('created_at', { ascending: false }),
      supabase.from('projects').select('id, project_code, project_name').order('created_at', { ascending: false })
    ]);

    if (staffRes.data) {
      setStaff(staffRes.data as ExtendedStaff[]);
      if (staffRes.data.length > 0 && !allocForm.user_id) {
        setAllocForm((prev) => ({ ...prev, user_id: staffRes.data[0].id }));
        setLeaveForm((prev) => ({ ...prev, user_id: staffRes.data[0].id }));
      }
    }
    if (leavesRes.data) setLeaves(leavesRes.data as unknown as LeaveRequest[]);
    if (allocRes.data) setAllocations(allocRes.data as unknown as ProjectAllocation[]);
    if (projectsRes.data) {
      setProjects(projectsRes.data as ProjectOption[]);
      if (projectsRes.data.length > 0 && !allocForm.project_id) {
        setAllocForm((prev) => ({ ...prev, project_id: projectsRes.data[0].id }));
      }
    }

    setLoading(false);
  }

  const handleTogglePermission = async (
    userId: string,
    field: 'can_approve_budget' | 'can_advance_stage' | 'can_release_gfc' | 'can_log_blocker' | 'is_active',
    currentVal: boolean
  ) => {
    const nextVal = !currentVal;
    setStaff((prev) =>
      prev.map((s) => (s.id === userId ? { ...s, [field]: nextVal } : s))
    );

    await supabase.from('user_profiles').update({ [field]: nextVal }).eq('id', userId);
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);

    if (staffForm.department === 'ceo' && currentUser?.department !== 'ceo') {
      setModalError('Only the CEO can provision executive leadership accounts.');
      return;
    }

    try {
      const res = await fetch('/api/hr/create-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...staffForm,
          default_password: 'Archemist@123',
        }),
      });

      const result = await res.json();
      if (!res.ok || result.error) throw new Error(result.error || 'Failed to create user');

      await supabase.from('user_profiles').update({
        employment_type: staffForm.employment_type,
        work_location: staffForm.work_location,
        coa_registration_number: staffForm.coa_registration_number || null,
      }).eq('id', result.userId);

      setIsStaffModalOpen(false);
      fetchMasterHRData();
    } catch (err: unknown) {
      setModalError(err instanceof Error ? err.message : 'Error creating staff profile');
    }
  };

  const handleLeaveDecision = async (leaveId: string, status: 'approved' | 'rejected', userId: string, days: number) => {
    setLeaves((prev) =>
      prev.map((l) => (l.id === leaveId ? { ...l, status } : l))
    );

    await supabase
      .from('hr_leave_requests')
      .update({
        status,
        reviewed_by: currentUser?.id,
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', leaveId);

    if (status === 'approved') {
      const person = staff.find((s) => s.id === userId);
      if (person) {
        const updatedDays = (person.leaves_taken || 0) + days;
        await supabase
          .from('user_profiles')
          .update({ leaves_taken: updatedDays })
          .eq('id', userId);

        setStaff((prev) =>
          prev.map((s) => (s.id === userId ? { ...s, leaves_taken: updatedDays } : s))
        );
      }
    }
  };

  const handleCreateAllocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allocForm.user_id || !allocForm.project_id) return;

    await supabase.from('hr_project_allocations').upsert({
      user_id: allocForm.user_id,
      project_id: allocForm.project_id,
      allocation_percentage: Number(allocForm.allocation_percentage),
      role_on_project: allocForm.role_on_project,
      is_lead: allocForm.is_lead,
    });

    setIsAllocModalOpen(false);
    fetchMasterHRData();
  };

  const handleCreateLeaveRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leaveForm.user_id || !leaveForm.start_date || !leaveForm.end_date) return;

    await supabase.from('hr_leave_requests').insert({
      user_id: leaveForm.user_id,
      leave_type: leaveForm.leave_type,
      start_date: leaveForm.start_date,
      end_date: leaveForm.end_date,
      days_count: Number(leaveForm.days_count),
      reason: leaveForm.reason,
      status: 'pending',
    });

    setIsLeaveModalOpen(false);
    setLeaveForm({
      user_id: staff[0]?.id || '',
      leave_type: 'casual',
      start_date: '',
      end_date: '',
      days_count: 1,
      reason: '',
    });
    fetchMasterHRData();
  };

  const filteredStaff = staff.filter((s) => {
    const matchesSearch =
      s.full_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.designation.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesDept = selectedDept === 'all' || s.department === selectedDept;
    return matchesSearch && matchesDept;
  });

  const studioCount = staff.filter((s) => s.work_location === 'studio').length;
  const siteCount = staff.filter((s) => s.work_location === 'site').length;
  const pendingLeavesCount = leaves.filter((l) => l.status === 'pending').length;
  const internCount = staff.filter((s) => s.employment_type === 'intern').length;

  if (authLoading || loading) {
    return (
      <div className="flex items-center justify-center py-32 text-xs font-mono font-bold text-[#355E58]">
        <Clock className="w-5 h-5 animate-spin mr-2 text-[#72B0AB]" />
        SYNCHRONIZING ARCHITECTURAL HR REGISTRY...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#355E58]/20 rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between text-[#355E58] mb-2">
            <span className="text-[10px] font-bold uppercase tracking-wider font-mono">Studio Architects</span>
            <Building2 className="w-4 h-4 text-[#72B0AB]" />
          </div>
          <div className="text-2xl font-extrabold text-[#053229]">
            {studioCount} <span className="text-xs text-[#355E58]/70 font-medium">Headcount</span>
          </div>
          <p className="text-[11px] text-[#355E58] mt-1">Design & documentation hub</p>
        </div>

        <div className="bg-white border border-[#355E58]/20 rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between text-[#355E58] mb-2">
            <span className="text-[10px] font-bold uppercase tracking-wider font-mono">Site Engineers</span>
            <Users2 className="w-4 h-4 text-[#355E58]" />
          </div>
          <div className="text-2xl font-extrabold text-[#053229]">
            {siteCount} <span className="text-xs text-[#355E58]/70 font-medium">Deployed</span>
          </div>
          <p className="text-[11px] text-[#355E58] mt-1">Field execution & inspection</p>
        </div>

        <div className="bg-white border border-[#FE9179]/40 rounded-2xl p-5 shadow-xs bg-[#FDC1B4]/10">
          <div className="flex items-center justify-between text-[#FE9179] mb-2">
            <span className="text-[10px] font-bold uppercase tracking-wider font-mono text-[#053229]">Leave Requests</span>
            <CalendarCheck2 className="w-4 h-4 text-[#FE9179]" />
          </div>
          <div className="text-2xl font-extrabold text-[#053229]">
            {pendingLeavesCount} <span className="text-xs text-[#FE9179] font-bold">Pending Review</span>
          </div>
          <p className="text-[11px] text-[#355E58] mt-1">Awaiting sign-off</p>
        </div>

        <div className="bg-white border border-[#B89D47]/30 rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between text-[#B89D47] mb-2">
            <span className="text-[10px] font-bold uppercase tracking-wider font-mono text-[#355E58]">Studio Interns</span>
            <BadgeCheck className="w-4 h-4 text-[#B89D47]" />
          </div>
          <div className="text-2xl font-extrabold text-[#053229]">
            {internCount} <span className="text-xs text-[#355E58]/70 font-medium">Trainees</span>
          </div>
          <p className="text-[11px] text-[#355E58] mt-1">6-Month training cohort</p>
        </div>
      </div>

      <div className="bg-white border border-[#355E58]/20 rounded-2xl p-4 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-1.5 overflow-x-auto p-1 bg-[#BCDDDC]/20 rounded-xl">
          <button
            onClick={() => setActiveTab('directory')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'directory'
                ? 'bg-[#053229] text-[#FFEDD1] shadow-xs'
                : 'text-[#355E58] hover:text-[#053229]'
            }`}
          >
            Staff Directory
          </button>
          <button
            onClick={() => setActiveTab('matrix')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'matrix'
                ? 'bg-[#053229] text-[#FFEDD1] shadow-xs'
                : 'text-[#355E58] hover:text-[#053229]'
            }`}
          >
            Security & Approvals Matrix
          </button>
          <button
            onClick={() => setActiveTab('allocations')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'allocations'
                ? 'bg-[#053229] text-[#FFEDD1] shadow-xs'
                : 'text-[#355E58] hover:text-[#053229]'
            }`}
          >
            Project Bandwidth ({allocations.length})
          </button>
          <button
            onClick={() => setActiveTab('leaves')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'leaves'
                ? 'bg-[#053229] text-[#FFEDD1] shadow-xs'
                : 'text-[#355E58] hover:text-[#053229]'
            }`}
          >
            Leave Pipeline ({pendingLeavesCount})
          </button>
        </div>

        <div className="flex items-center gap-2 self-start md:self-auto">
          {activeTab === 'allocations' && (
            <button
              onClick={() => setIsAllocModalOpen(true)}
              className="px-4 py-2 bg-[#72B0AB] hover:bg-[#355E58] text-[#053229] hover:text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-xs cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Assign Project
            </button>
          )}

          {activeTab === 'leaves' && (
            <button
              onClick={() => setIsLeaveModalOpen(true)}
              className="px-4 py-2 bg-[#72B0AB] hover:bg-[#355E58] text-[#053229] hover:text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-xs cursor-pointer"
            >
              <Calendar className="w-3.5 h-3.5" /> Submit Leave
            </button>
          )}

          <button
            onClick={() => setIsStaffModalOpen(true)}
            className="px-4 py-2 bg-[#053229] hover:bg-[#355E58] text-[#FFEDD1] rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-xs cursor-pointer"
          >
            <UserPlus2 className="w-3.5 h-3.5 text-[#72B0AB]" /> Onboard Personnel
          </button>
        </div>
      </div>

      <div className="bg-white border border-[#355E58]/20 rounded-2xl shadow-xs overflow-hidden">
        {(activeTab === 'directory' || activeTab === 'matrix') && (
          <div className="p-4 border-b border-[#355E58]/10 flex flex-col sm:flex-row items-center justify-between gap-3 bg-[#FFEDD1]/10">
            <div className="relative w-full sm:w-72">
              <Search className="w-3.5 h-3.5 text-[#355E58] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search staff, designation, or email..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 bg-white border border-[#355E58]/20 rounded-xl text-xs text-[#053229] focus:outline-none focus:ring-1 focus:ring-[#72B0AB]"
              />
            </div>

            <select
              value={selectedDept}
              onChange={(e) => setSelectedDept(e.target.value)}
              className="w-full sm:w-auto px-3 py-1.5 bg-white border border-[#355E58]/20 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
            >
              <option value="all">All Departments</option>
              <option value="architecture">Architecture</option>
              <option value="design">Design Studio</option>
              <option value="site_engineering">Site Engineering</option>
              <option value="hr">Human Resources</option>
              <option value="ceo">Executive (CEO)</option>
            </select>
          </div>
        )}

        {activeTab === 'directory' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#BCDDDC]/20 border-b border-[#355E58]/20 text-[#355E58] font-mono uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="py-3 px-6">Architect / Personnel</th>
                  <th className="py-3 px-4">Base & Type</th>
                  <th className="py-3 px-4">Department & Role</th>
                  <th className="py-3 px-4">COA License</th>
                  <th className="py-3 px-4">Annual Leave Pool</th>
                  <th className="py-3 px-4 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#355E58]/10">
                {filteredStaff.map((person) => (
                  <tr key={person.id} className="hover:bg-[#FFEDD1]/20 transition-colors">
                    <td className="py-4 px-6">
                      <div className="font-extrabold text-[#053229] text-sm">{person.full_name}</div>
                      <div className="text-[11px] text-[#355E58] font-mono flex items-center gap-1 mt-0.5">
                        <Mail className="w-3 h-3 text-[#72B0AB]" /> {person.email}
                      </div>
                    </td>

                    <td className="py-4 px-4 space-y-1">
                      <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                        person.work_location === 'site'
                          ? 'bg-[#355E58] text-[#FFEDD1]'
                          : 'bg-[#BCDDDC] text-[#053229]'
                      }`}>
                        {person.work_location}
                      </span>
                      <div className="text-[10px] font-mono text-[#355E58] uppercase">
                        {person.employment_type.replace('_', ' ')}
                      </div>
                    </td>

                    <td className="py-4 px-4">
                      <div className="font-bold text-[#053229]">{person.designation}</div>
                      <div className="text-[11px] text-[#355E58]">{person.role_title}</div>
                    </td>

                    <td className="py-4 px-4 font-mono text-[11px]">
                      {person.coa_registration_number ? (
                        <span className="font-bold text-[#B89D47] px-2 py-0.5 rounded bg-[#CFB97E]/15 border border-[#CFB97E]/30">
                          {person.coa_registration_number}
                        </span>
                      ) : (
                        <span className="text-[#355E58]/40">—</span>
                      )}
                    </td>

                    <td className="py-4 px-4">
                      <div className="font-mono font-bold text-[#053229]">
                        {person.allocated_leaves_per_year - (person.leaves_taken || 0)} Days Left
                      </div>
                      <div className="text-[10px] text-[#355E58]">
                        {person.leaves_taken || 0} / {person.allocated_leaves_per_year} taken
                      </div>
                    </td>

                    <td className="py-4 px-4 text-center">
                      <button
                        onClick={() => handleTogglePermission(person.id, 'is_active', person.is_active)}
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase transition-all cursor-pointer ${
                          person.is_active
                            ? 'bg-[#BCDDDC]/50 text-[#053229] border border-[#72B0AB]'
                            : 'bg-[#FDC1B4] text-[#FE9179] border border-[#FE9179]'
                        }`}
                      >
                        {person.is_active ? 'Active' : 'Suspended'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'matrix' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#BCDDDC]/20 border-b border-[#355E58]/20 text-[#355E58] font-mono uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="py-3 px-6">Personnel</th>
                  <th className="py-3 px-4">Designation</th>
                  <th className="py-3 px-4 text-center">Approve Budgets</th>
                  <th className="py-3 px-4 text-center">Advance Pipeline</th>
                  <th className="py-3 px-4 text-center">Release GFC Sheets</th>
                  <th className="py-3 px-4 text-center">Log Site Blockers</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#355E58]/10">
                {filteredStaff.map((person) => (
                  <tr key={person.id} className="hover:bg-[#FFEDD1]/20 transition-colors">
                    <td className="py-4 px-6 font-bold text-[#053229]">{person.full_name}</td>
                    <td className="py-4 px-4 text-[#355E58] font-semibold">{person.designation}</td>

                    <td className="py-4 px-4 text-center">
                      <button
                        onClick={() => handleTogglePermission(person.id, 'can_approve_budget', person.can_approve_budget)}
                        className="cursor-pointer"
                      >
                        {person.can_approve_budget ? (
                          <CheckCircle2 className="w-5 h-5 text-[#72B0AB] mx-auto" />
                        ) : (
                          <XCircle className="w-5 h-5 text-[#355E58]/30 mx-auto" />
                        )}
                      </button>
                    </td>

                    <td className="py-4 px-4 text-center">
                      <button
                        onClick={() => handleTogglePermission(person.id, 'can_advance_stage', person.can_advance_stage)}
                        className="cursor-pointer"
                      >
                        {person.can_advance_stage ? (
                          <CheckCircle2 className="w-5 h-5 text-[#72B0AB] mx-auto" />
                        ) : (
                          <XCircle className="w-5 h-5 text-[#355E58]/30 mx-auto" />
                        )}
                      </button>
                    </td>

                    <td className="py-4 px-4 text-center">
                      <button
                        onClick={() => handleTogglePermission(person.id, 'can_release_gfc', person.can_release_gfc)}
                        className="cursor-pointer"
                      >
                        {person.can_release_gfc ? (
                          <CheckCircle2 className="w-5 h-5 text-[#72B0AB] mx-auto" />
                        ) : (
                          <XCircle className="w-5 h-5 text-[#355E58]/30 mx-auto" />
                        )}
                      </button>
                    </td>

                    <td className="py-4 px-4 text-center">
                      <button
                        onClick={() => handleTogglePermission(person.id, 'can_log_blocker', person.can_log_blocker)}
                        className="cursor-pointer"
                      >
                        {person.can_log_blocker ? (
                          <CheckCircle2 className="w-5 h-5 text-[#72B0AB] mx-auto" />
                        ) : (
                          <XCircle className="w-5 h-5 text-[#355E58]/30 mx-auto" />
                        )}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'allocations' && (
          <div className="p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-extrabold text-[#053229] text-base">Project Bandwidth & Staffing Capacity</h3>
                <p className="text-xs text-[#355E58]">Live allocation of architects and engineers across active commissions</p>
              </div>
            </div>

            {allocations.length === 0 ? (
              <div className="py-16 text-center text-xs text-[#355E58] border border-dashed border-[#355E58]/20 rounded-2xl">
                No project allocations recorded yet. Click &quot;Assign Project&quot; above to allocate staffing.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {allocations.map((item) => (
                  <div key={item.id} className="p-4 rounded-xl border border-[#355E58]/20 bg-[#FFEDD1]/10 space-y-2">
                    <div className="flex items-start justify-between">
                      <div>
                        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-[#BCDDDC] text-[#053229]">
                          {item.project?.project_code}
                        </span>
                        <h4 className="font-extrabold text-sm text-[#053229] mt-1">{item.project?.project_name}</h4>
                      </div>
                      <span className="text-xs font-mono font-extrabold text-[#053229] px-2 py-0.5 rounded bg-white border border-[#355E58]/20">
                        {item.allocation_percentage}%
                      </span>
                    </div>

                    <div className="pt-2 border-t border-[#355E58]/10 text-xs">
                      <div className="font-bold text-[#053229]">{item.user?.full_name}</div>
                      <div className="text-[#355E58] text-[11px]">{item.role_on_project} {item.is_lead && '• Lead'}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'leaves' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#BCDDDC]/20 border-b border-[#355E58]/20 text-[#355E58] font-mono uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="py-3 px-6">Personnel</th>
                  <th className="py-3 px-4">Leave Type</th>
                  <th className="py-3 px-4">Schedule</th>
                  <th className="py-3 px-4">Duration</th>
                  <th className="py-3 px-4">Reason</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#355E58]/10">
                {leaves.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-xs text-[#355E58]">
                      No leave requests pending.
                    </td>
                  </tr>
                ) : (
                  leaves.map((leave) => (
                    <tr key={leave.id} className="hover:bg-[#FFEDD1]/20 transition-colors">
                      <td className="py-4 px-6">
                        <div className="font-bold text-[#053229]">{leave.user_profiles?.full_name}</div>
                        <div className="text-[10px] text-[#355E58]">{leave.user_profiles?.designation}</div>
                      </td>

                      <td className="py-4 px-4 font-mono font-bold uppercase text-[10px] text-[#355E58]">
                        {leave.leave_type.replace('_', ' ')}
                      </td>

                      <td className="py-4 px-4 font-mono text-[11px] text-[#053229]">
                        {leave.start_date} &rarr; {leave.end_date}
                      </td>

                      <td className="py-4 px-4 font-bold text-[#053229]">
                        {leave.days_count} {leave.days_count > 1 ? 'Days' : 'Day'}
                      </td>

                      <td className="py-4 px-4 text-[#355E58] max-w-xs truncate">
                        {leave.reason}
                      </td>

                      <td className="py-4 px-4">
                        <span className={`px-2.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                          leave.status === 'approved'
                            ? 'bg-[#BCDDDC] text-[#053229]'
                            : leave.status === 'rejected'
                            ? 'bg-[#FDC1B4] text-[#FE9179]'
                            : 'bg-[#CFB97E]/30 text-[#B89D47]'
                        }`}>
                          {leave.status}
                        </span>
                      </td>

                      <td className="py-4 px-4 text-right">
                        {leave.status === 'pending' && (
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => handleLeaveDecision(leave.id, 'rejected', leave.user_id, leave.days_count)}
                              className="px-2.5 py-1 rounded bg-[#FDC1B4]/50 hover:bg-[#FDC1B4] text-[#FE9179] font-bold text-[11px] cursor-pointer"
                            >
                              Reject
                            </button>
                            <button
                              onClick={() => handleLeaveDecision(leave.id, 'approved', leave.user_id, leave.days_count)}
                              className="px-2.5 py-1 rounded bg-[#053229] hover:bg-[#355E58] text-[#FFEDD1] font-bold text-[11px] cursor-pointer"
                            >
                              Approve
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {isStaffModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#053229]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#355E58]/30 rounded-3xl w-full max-w-xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#355E58]/10 pb-3">
              <div>
                <h3 className="font-extrabold text-[#053229] text-lg">Onboard Architectural Personnel</h3>
                <p className="text-xs text-[#355E58]">Creates login credentials and sets up studio governance rules</p>
              </div>
              <button onClick={() => setIsStaffModalOpen(false)} className="text-[#355E58] hover:text-[#053229]">
                <X className="w-5 h-5" />
              </button>
            </div>

            {modalError && (
              <div className="p-3 bg-[#FDC1B4] border border-[#FE9179] text-[#053229] rounded-xl text-xs font-semibold">
                {modalError}
              </div>
            )}

            <form onSubmit={handleCreateStaff} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Full Name</label>
                  <input
                    type="text"
                    required
                    placeholder="Ar. Vikram Seth"
                    value={staffForm.full_name}
                    onChange={(e) => setStaffForm({ ...staffForm, full_name: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-[#355E58]/20 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none focus:ring-1 focus:ring-[#72B0AB]"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Company Email</label>
                  <input
                    type="email"
                    required
                    placeholder="vikram@archemist.com"
                    value={staffForm.email}
                    onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-[#355E58]/20 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none focus:ring-1 focus:ring-[#72B0AB]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Department</label>
                  <select
                    value={staffForm.department}
                    onChange={(e) => setStaffForm({ ...staffForm, department: e.target.value })}
                    className="w-full mt-1 px-2.5 py-2 border border-[#355E58]/20 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none"
                  >
                    <option value="architecture">Architecture</option>
                    <option value="design">Design Studio</option>
                    <option value="site_engineering">Site Engineering</option>
                    <option value="hr">Human Resources</option>
                    {currentUser?.department === 'ceo' && <option value="ceo">CEO</option>}
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Work Location</label>
                  <select
                    value={staffForm.work_location}
                    onChange={(e) => setStaffForm({ ...staffForm, work_location: e.target.value as 'studio' | 'site' | 'hybrid' })}
                    className="w-full mt-1 px-2.5 py-2 border border-[#355E58]/20 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none"
                  >
                    <option value="studio">Studio HQ</option>
                    <option value="site">On-Site Field</option>
                    <option value="hybrid">Hybrid</option>
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Contract Type</label>
                  <select
                    value={staffForm.employment_type}
                    onChange={(e) => setStaffForm({ ...staffForm, employment_type: e.target.value as 'full_time' | 'intern' | 'contractor' })}
                    className="w-full mt-1 px-2.5 py-2 border border-[#355E58]/20 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none"
                  >
                    <option value="full_time">Full-Time Staff</option>
                    <option value="intern">Intern (Trainee)</option>
                    <option value="contractor">Retainer / Consultant</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Designation Title</label>
                  <input
                    type="text"
                    required
                    value={staffForm.designation}
                    onChange={(e) => setStaffForm({ ...staffForm, designation: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-[#355E58]/20 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">COA License (If applicable)</label>
                  <input
                    type="text"
                    placeholder="CA/2023/12345"
                    value={staffForm.coa_registration_number}
                    onChange={(e) => setStaffForm({ ...staffForm, coa_registration_number: e.target.value })}
                    className="w-full mt-1 px-3 py-2 font-mono border border-[#355E58]/20 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                  />
                </div>
              </div>

              <div className="p-3.5 bg-[#FFEDD1]/20 border border-[#355E58]/15 rounded-2xl space-y-2">
                <span className="text-[10px] font-mono font-bold text-[#053229] uppercase tracking-wider block">
                  Authorizations (Password will default to: Archemist@123)
                </span>
                <div className="grid grid-cols-2 gap-2 text-xs text-[#053229]">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={staffForm.can_approve_budget}
                      onChange={(e) => setStaffForm({ ...staffForm, can_approve_budget: e.target.checked })}
                      className="rounded accent-[#053229]"
                    />
                    Approve Budgets
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={staffForm.can_advance_stage}
                      onChange={(e) => setStaffForm({ ...staffForm, can_advance_stage: e.target.checked })}
                      className="rounded accent-[#053229]"
                    />
                    Advance Pipeline
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={staffForm.can_release_gfc}
                      onChange={(e) => setStaffForm({ ...staffForm, can_release_gfc: e.target.checked })}
                      className="rounded accent-[#053229]"
                    />
                    Release GFC Sheets
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={staffForm.can_log_blocker}
                      onChange={(e) => setStaffForm({ ...staffForm, can_log_blocker: e.target.checked })}
                      className="rounded accent-[#053229]"
                    />
                    Log Site Blockers
                  </label>
                </div>
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-[#355E58]/10">
                <button
                  type="button"
                  onClick={() => setIsStaffModalOpen(false)}
                  className="px-4 py-2 border border-[#355E58]/20 rounded-xl text-xs font-bold text-[#355E58] hover:bg-[#BCDDDC]/20 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#053229] hover:bg-[#355E58] text-[#FFEDD1] rounded-xl text-xs font-bold transition-all shadow-md cursor-pointer"
                >
                  Confirm & Provision Staff
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isAllocModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#053229]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#355E58]/30 rounded-3xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#355E58]/10 pb-3">
              <h3 className="font-extrabold text-[#053229] text-base">Assign Project Bandwidth</h3>
              <button onClick={() => setIsAllocModalOpen(false)} className="text-[#355E58] hover:text-[#053229]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateAllocation} className="space-y-3.5">
              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Select Architect / Staff</label>
                <select
                  value={allocForm.user_id}
                  onChange={(e) => setAllocForm({ ...allocForm, user_id: e.target.value })}
                  className="w-full mt-1 px-3 py-2 border border-[#355E58]/20 rounded-xl text-xs font-semibold text-[#053229] bg-white focus:outline-none"
                >
                  {staff.map((s) => (
                    <option key={s.id} value={s.id}>{s.full_name} ({s.department})</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Select Active Project</label>
                <select
                  value={allocForm.project_id}
                  onChange={(e) => setAllocForm({ ...allocForm, project_id: e.target.value })}
                  className="w-full mt-1 px-3 py-2 border border-[#355E58]/20 rounded-xl text-xs font-semibold text-[#053229] bg-white focus:outline-none"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>{p.project_code} • {p.project_name}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Capacity Allocation (%)</label>
                  <input
                    type="number"
                    min={10}
                    max={100}
                    step={10}
                    value={allocForm.allocation_percentage}
                    onChange={(e) => setAllocForm({ ...allocForm, allocation_percentage: Number(e.target.value) })}
                    className="w-full mt-1 px-3 py-2 font-mono border border-[#355E58]/20 rounded-xl text-xs font-bold text-[#053229] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Role On Project</label>
                  <input
                    type="text"
                    value={allocForm.role_on_project}
                    onChange={(e) => setAllocForm({ ...allocForm, role_on_project: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-[#355E58]/20 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                  />
                </div>
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-[#355E58]/10">
                <button
                  type="button"
                  onClick={() => setIsAllocModalOpen(false)}
                  className="px-4 py-2 border border-[#355E58]/20 rounded-xl text-xs font-bold text-[#355E58] hover:bg-[#BCDDDC]/20 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#053229] hover:bg-[#355E58] text-[#FFEDD1] rounded-xl text-xs font-bold transition-all shadow-md cursor-pointer"
                >
                  Commit Allocation
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isLeaveModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#053229]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#355E58]/30 rounded-3xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#355E58]/10 pb-3">
              <h3 className="font-extrabold text-[#053229] text-base">File Studio Leave Application</h3>
              <button onClick={() => setIsLeaveModalOpen(false)} className="text-[#355E58] hover:text-[#053229]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateLeaveRequest} className="space-y-3.5">
              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Staff Member</label>
                <select
                  value={leaveForm.user_id}
                  onChange={(e) => setLeaveForm({ ...leaveForm, user_id: e.target.value })}
                  className="w-full mt-1 px-3 py-2 border border-[#355E58]/20 rounded-xl text-xs font-semibold text-[#053229] bg-white focus:outline-none"
                >
                  {staff.map((s) => (
                    <option key={s.id} value={s.id}>{s.full_name}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Leave Category</label>
                  <select
                    value={leaveForm.leave_type}
                    onChange={(e) => setLeaveForm({ ...leaveForm, leave_type: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-[#355E58]/20 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none"
                  >
                    <option value="casual">Casual Leave</option>
                    <option value="sick">Medical / Sick</option>
                    <option value="site_compoff">Site Comp-Off</option>
                    <option value="thesis_intern">Intern Thesis / Exam</option>
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Days Count</label>
                  <input
                    type="number"
                    min={1}
                    value={leaveForm.days_count}
                    onChange={(e) => setLeaveForm({ ...leaveForm, days_count: Number(e.target.value) })}
                    className="w-full mt-1 px-3 py-2 font-mono border border-[#355E58]/20 rounded-xl text-xs font-bold text-[#053229] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Start Date</label>
                  <input
                    type="date"
                    required
                    value={leaveForm.start_date}
                    onChange={(e) => setLeaveForm({ ...leaveForm, start_date: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-[#355E58]/20 rounded-xl text-xs font-mono font-semibold text-[#053229] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">End Date</label>
                  <input
                    type="date"
                    required
                    value={leaveForm.end_date}
                    onChange={(e) => setLeaveForm({ ...leaveForm, end_date: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-[#355E58]/20 rounded-xl text-xs font-mono font-semibold text-[#053229] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Reason</label>
                <textarea
                  rows={2}
                  required
                  placeholder="e.g. Travel for site survey compensatory off or personal work..."
                  value={leaveForm.reason}
                  onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })}
                  className="w-full mt-1 px-3 py-2 border border-[#355E58]/20 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-[#355E58]/10">
                <button
                  type="button"
                  onClick={() => setIsLeaveModalOpen(false)}
                  className="px-4 py-2 border border-[#355E58]/20 rounded-xl text-xs font-bold text-[#355E58] hover:bg-[#BCDDDC]/20 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#053229] hover:bg-[#355E58] text-[#FFEDD1] rounded-xl text-xs font-bold transition-all shadow-md cursor-pointer"
                >
                  Submit Application
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}