'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabaseClient';
import { useAuth, getDepartmentHome } from '@/context/AuthContext';
import { studioToast } from '@/lib/toast';
import {
  Users2,
  Calendar,
  Clock,
  CheckCircle2,
  XCircle,
  Search,
  Edit2,
  Plus,
  X,
  Loader2,
  Mail,
  MapPin,
  CalendarDays,
  AlertTriangle,
  Check,
  UserPlus,
  Trash2,
  FileText,
  CreditCard,
  Building,
  Briefcase,
  Heart,
  Filter,
  Sparkles,
  UserX,
  HardHat,
  Laptop,
  Phone,
  Info,
  Shield,
  Lock,
  ListTodo,
  FolderKanban,
  Building2,
  MessageSquare,
  StickyNote,
  Radio,
  ArrowRightCircle,
  Package,
  ExternalLink,
  Layers,
  Activity,
  UserCheck,
  ShieldCheck
} from 'lucide-react';
import DailyTasksModal from '@/components/DailyTasksModal';
import LeaveDetailsModal, { LeaveRequestRecord } from '@/components/LeaveDetailsModal';
import AddEmployeeModal from '@/components/AddEmployeeModal';
import EmployeeDossierModal from '@/components/EmployeeDossierModal';
import RemoveEmployeeModal from '@/components/RemoveEmployeeModal';
import MemberAttendanceCalendar from '@/components/MemberAttendanceCalendar';
import ProjectNotesModal from '@/components/ProjectNotesModal';
import { EmployeeExtendedRecord } from '@/app/api/hr/employees/route';
import { extractDelegationInfo, getCleanReason } from '@/lib/delegationUtils';
import {
  getLeaveStatusMeta,
  isActivePendingLeaveStatus,
  isApprovedLeaveStatus,
  isHRVerifiedStatus,
  isPendingDesignatedStatus,
  isPendingHRStatus,
  isRejectedLeaveStatus,
} from '@/lib/leaveWorkflow';

export interface HRProject {
  id: string;
  project_code?: string;
  project_name?: string;
  name?: string;
  client_name?: string;
  company_name?: string;
  current_stage?: string;
  status?: string;
  project_owner?: string;
  project_manager_id?: string;
  site_lead_id?: string;
  team?: string;
  notes_count?: number;
  latest_note?: {
    id: string;
    content: string;
    author_name: string;
    department: string;
    created_at: string;
    note_type: string;
  } | null;
  has_blocker?: boolean;
}

export interface HRProjectNoteItem {
  id: string;
  project_id: string;
  project_name: string;
  author_name: string;
  department: string;
  note_type: string;
  content: string;
  created_at: string;
}

export interface StaffProfile extends EmployeeExtendedRecord {
  id: string;
  email: string;
  full_name: string;
  department: string;
  allocated_leaves_per_year: number;
  leaves_taken: number;
  is_active: boolean;
}

const formatDeptName = (dept: string) => {
  switch (dept) {
    case 'super_admin': return 'Root Super Admin';
    case 'architecture': return 'Architecture';
    case 'site_engineering': return 'Civil & Site';
    case 'procurement': return 'Procurement';
    case 'hr': return 'People & HR';
    case 'design': return 'Interior Design';
    case 'finance': return 'Finance & Accounts';
    case 'admin': return 'Office Admin';
    case 'ceo': return 'Executive CEO';
    default: return dept ? dept.replace('_', ' ').toUpperCase() : 'General';
  }
};

const getDeptBadgeStyle = (dept: string) => {
  switch (dept) {
    case 'super_admin':
      return 'bg-[#72B0AB]/20 text-[#053229] border-[#72B0AB]/50 font-bold';
    case 'architecture':
      return 'bg-[#053229]/10 text-[#053229] border-[#053229]/25';
    case 'site_engineering':
      return 'bg-[#355E58]/15 text-[#2C4E49] border-[#355E58]/30';
    case 'procurement':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'hr':
      return 'bg-purple-50 text-purple-800 border-purple-200';
    case 'design':
      return 'bg-[#A78D78]/15 text-[#6D5340] border-[#A78D78]/30';
    case 'finance':
      return 'bg-cyan-50 text-cyan-800 border-cyan-200';
    case 'admin':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'ceo':
      return 'bg-[#053229] text-[#E1D4C2] border-[#72B0AB]/40 shadow-2xs';
    default:
      return 'bg-zinc-100 text-zinc-700 border-zinc-200';
  }
};

const getAvatarStyles = (dept: string) => {
  switch (dept) {
    case 'super_admin':
      return 'bg-[#72B0AB] text-[#053229] border-[#72B0AB] shadow-xs';
    case 'architecture':
      return 'bg-[#053229] text-[#E1D4C2] border-[#72B0AB]/30';
    case 'site_engineering':
      return 'bg-[#355E58] text-[#E1D4C2] border-[#A78D78]/30';
    case 'procurement':
      return 'bg-teal-800 text-teal-100 border-teal-600/30';
    case 'hr':
      return 'bg-purple-800 text-purple-100 border-purple-600/30';
    case 'design':
      return 'bg-[#6D5340] text-[#E1D4C2] border-[#A78D78]/30';
    case 'finance':
      return 'bg-cyan-900 text-cyan-100 border-cyan-600/30';
    case 'admin':
      return 'bg-amber-900 text-amber-100 border-amber-600/30';
    case 'ceo':
      return 'bg-[#053229] text-[#E1D4C2] border-[#E1D4C2]/40 ring-1 ring-[#A78D78]/50';
    default:
      return 'bg-zinc-800 text-zinc-100 border-zinc-600';
  }
};

interface ExecutiveMeeting {
  id: string;
  title: string;
  meeting_type: string;
  scheduled_at: string;
  duration_minutes: number;
  location_or_link?: string;
  agenda?: string;
  notes?: string;
  status: string;
}

interface LeaveRequest {
  id: string;
  user_id: string;
  leave_type: string;
  start_date: string;
  end_date: string;
  days_count: number;
  reason: string;
  status: string;
  created_at: string;
  reviewed_by?: string | null;
  designated_approver_id?: string | null;
  delegated_person_id?: string | null;
  delegation_verified?: boolean | null;
  staff?: {
    full_name: string;
    department: string;
    designation?: string;
  } | null;
  reviewer?: {
    full_name: string;
  } | null;
}

export default function PeopleAndHRHub() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const supabase = createClient();

  const isCEOUser = (user?.department || '').toLowerCase().trim() === 'ceo' || (user?.department || '').toLowerCase().trim() === 'super_admin';
  const isHRUser = (user?.department || '').toLowerCase().trim() === 'hr';

  const [activeTab, setActiveTab] = useState<'directory' | 'attendance' | 'meetings' | 'leaves' | 'projects'>('attendance');
  const [staffList, setStaffList] = useState<StaffProfile[]>([]);
  const [meetings, setMeetings] = useState<ExecutiveMeeting[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequest[]>([]);
  const [projectsList, setProjectsList] = useState<HRProject[]>([]);
  const [allProjectNotes, setAllProjectNotes] = useState<HRProjectNoteItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Projects & Notes Tab States
  const [projectSearchQuery, setProjectSearchQuery] = useState('');
  const [projectStageFilter, setProjectStageFilter] = useState('all');
  const [projectsSubView, setProjectsSubView] = useState<'directory' | 'feed'>('directory');
  const [selectedProjectForNotes, setSelectedProjectForNotes] = useState<HRProject | null>(null);
  const [isProjectNotesModalOpen, setIsProjectNotesModalOpen] = useState(false);
  const [notesFeedTypeFilter, setNotesFeedTypeFilter] = useState<string>('all');

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDept, setSelectedDept] = useState('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [locationFilter, setLocationFilter] = useState<string>('all');

  // Employee Dossier Modal (Double-Click Trigger)
  const [selectedStaffForDossier, setSelectedStaffForDossier] = useState<StaffProfile | null>(null);
  const [isDossierModalOpen, setIsDossierModalOpen] = useState(false);

  // Remove Employee Modal
  const [selectedStaffForRemoval, setSelectedStaffForRemoval] = useState<StaffProfile | null>(null);
  const [isRemoveModalOpen, setIsRemoveModalOpen] = useState(false);

  // Leave Tab Filters
  const [leaveStatusFilter, setLeaveStatusFilter] = useState<
    'all' | 'PENDING_DESIGNATED' | 'pending' | 'hr_verified' | 'approved' | 'rejected'
  >('pending');
  const [leaveSearchQuery, setLeaveSearchQuery] = useState('');
  const [leaveDeptFilter, setLeaveDeptFilter] = useState('all');
  // Leave Details Modal (Double-Click Trigger)
  const [selectedLeaveForModal, setSelectedLeaveForModal] = useState<LeaveRequestRecord | null>(null);
  const [isLeaveDetailsModalOpen, setIsLeaveDetailsModalOpen] = useState(false);

  // Reject Leave Modal State
  const [rejectingRequest, setRejectingRequest] = useState<LeaveRequest | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectSaving, setRejectSaving] = useState(false);

  // Add New Staff Modal
  const [isAddStaffModalOpen, setIsAddStaffModalOpen] = useState(false);
  const [isDailyTasksOpen, setIsDailyTasksOpen] = useState(false);

  // Staff Edit Modal
  const [isEditStaffModalOpen, setIsEditStaffModalOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffProfile | null>(null);
  const [staffSaving, setStaffSaving] = useState(false);
  const [editStaffTab, setEditStaffTab] = useState<'identity' | 'role' | 'contact' | 'statutory' | 'leaves'>('identity');
  const [staffForm, setStaffForm] = useState({
    full_name: '',
    email: '',
    personal_email: '',
    phone: '',
    department: 'architecture',
    designation: '',
    role_title: '',
    work_location: 'studio',
    employment_type: 'full_time',
    employment_status: 'active',
    coa_registration_number: '',
    joining_date: '',
    contract_end_date: '',
    date_of_birth: '',
    blood_group: 'O+',
    marital_status: 'single',
    anniversary_date: '',
    emergency_contact: '',
    emergency_contact_name: '',
    father_or_spouse_name: '',
    current_address: '',
    permanent_address: '',
    aadhar_number: '',
    pan_number: '',
    bank_name: '',
    bank_account_number: '',
    bank_ifsc_code: '',
    uan_pf_number: '',
    allocated_leaves_per_year: 18,
    leaves_taken: 0,
    is_active: true,
    can_approve_budget: false,
    can_advance_stage: false,
    can_release_gfc: false,
    can_log_blocker: true,
  });

  // Schedule Review Modal (Task 6 Bridge)
  const [isMeetingModalOpen, setIsMeetingModalOpen] = useState(false);
  const [meetingSaving, setMeetingSaving] = useState(false);
  const [meetingForm, setMeetingForm] = useState({
    title: '',
    meeting_type: 'appraisal',
    scheduled_at: '',
    duration_minutes: 45,
    location_or_link: 'Main Studio Boardroom / Google Meet',
    agenda: '',
  });

  // Log Leave Modal
  const [isLeaveModalOpen, setIsLeaveModalOpen] = useState(false);
  const [leaveSaving, setLeaveSaving] = useState(false);
  const [leaveForm, setLeaveForm] = useState({
    user_id: '',
    leave_type: 'Casual Leave',
    start_date: new Date().toISOString().split('T')[0],
    end_date: new Date().toISOString().split('T')[0],
    days_count: 1,
    reason: '',
  });



  // Strict Department Route Guard: HR Governance restricted to HR, CEO, and Super Admin
  useEffect(() => {
    if (!authLoading) {
      if (!user) {
        window.location.href = '/login';
        return;
      }
      const dept = (user.department || '').toLowerCase().trim();
      if (dept !== 'hr' && dept !== 'ceo' && dept !== 'super_admin') {
        studioToast.error('Access Restricted', 'HR Governance is restricted to HR, CEO, and Super Admin.');
        router.replace(getDepartmentHome(dept));
      }
    }
  }, [user, authLoading, router]);

  useEffect(() => {
    const dept = (user?.department || '').toLowerCase().trim();
    if (user && (dept === 'hr' || dept === 'ceo' || dept === 'super_admin')) {
      loadHRData();

      // Realtime subscription for instant leave request & project notes synchronization
      const channel = supabase
        .channel('hr-live-sync-channel')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'leave_requests' },
          (payload) => {
            console.log('Realtime leave_requests change:', payload);
            loadHRData();
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'project_notes' },
          (payload) => {
            console.log('Realtime project_notes change:', payload);
            loadHRData();
          }
        )
        .subscribe();

      return () => {
        supabase.removeChannel(channel);
      };
    }
  }, [user]);

  async function loadHRData() {
    setLoading(true);

    try {
      const [empRes, meetingsRes, leavesRes, projectsRes, pipelineRes, notesRes] = await Promise.all([
        fetch('/api/hr/employees').then((r) => r.json()).catch(() => null),
        supabase.from('executive_meetings').select('*').order('scheduled_at', { ascending: false }),
        supabase
          .from('leave_requests')
          .select(`
            id, user_id, leave_type, start_date, end_date, days_count, reason, status, created_at, reviewed_by,
            designated_approver_id, delegated_person_id, delegation_verified,
            staff:user_profiles!leave_requests_user_id_fkey(full_name, department, designation),
            reviewer:user_profiles!leave_requests_reviewed_by_fkey(full_name)
          `)
          .order('created_at', { ascending: false }),
        supabase
          .from('projects')
          .select('id, project_code, project_name, client_name, current_stage, name, company_name, status, project_owner, project_manager_id, site_lead_id')
          .order('name', { ascending: true }),
        supabase
          .from('ceo_pipeline_projects')
          .select('id, project_name, project_owner, team'),
        supabase
          .from('project_notes')
          .select('*')
          .order('created_at', { ascending: false }),
      ]);

      if (empRes?.success && empRes.employees) {
        setStaffList(empRes.employees as StaffProfile[]);
        if (empRes.employees.length > 0 && !leaveForm.user_id) {
          setLeaveForm((prev) => ({ ...prev, user_id: empRes.employees[0].id }));
        }
      } else {
        const staffRes = await supabase.from('user_profiles').select('*').order('full_name', { ascending: true });
        if (staffRes.data) {
          setStaffList(staffRes.data as StaffProfile[]);
          if (staffRes.data.length > 0 && !leaveForm.user_id) {
            setLeaveForm((prev) => ({ ...prev, user_id: staffRes.data[0].id }));
          }
        }
      }

      if (meetingsRes.error) {
        console.error('Failed to load meetings:', meetingsRes.error);
      } else if (meetingsRes.data) {
        setMeetings(meetingsRes.data as ExecutiveMeeting[]);
      }

      if (leavesRes.error) {
        console.error('Failed to load leave requests:', leavesRes.error);
        studioToast.error('Leave Ledger Error', leavesRes.error.message);
      } else if (leavesRes.data) {
        setLeaveRequests(leavesRes.data as unknown as LeaveRequest[]);
      }

      // Map Projects and Project Notes
      const rawNotes = (notesRes.data || []) as any[];
      const notesByProject: Record<string, any[]> = {};
      rawNotes.forEach((n) => {
        if (!notesByProject[n.project_id]) notesByProject[n.project_id] = [];
        notesByProject[n.project_id].push(n);
      });

      const rawProjects = (projectsRes.data || []) as any[];
      const pipelineMap = new Map((pipelineRes.data || []).map((p: any) => [p.id, p]));

      const mappedProjects: HRProject[] = rawProjects.map((p) => {
        const pipe = pipelineMap.get(p.id);
        const pNotes = notesByProject[p.id] || [];
        const latestNote = pNotes.length > 0 ? pNotes[0] : null;
        const hasBlocker = pNotes.some((n: any) => n.note_type === 'blocker');

        return {
          ...p,
          name: p.name || p.project_name || 'Commission',
          project_name: p.name || p.project_name || 'Commission',
          client_name: p.client_name || p.company_name || 'Private Client',
          company_name: p.company_name || p.client_name || 'Archemist Studio',
          team: pipe?.team || '',
          notes_count: pNotes.length,
          latest_note: latestNote,
          has_blocker: hasBlocker,
        };
      });

      setProjectsList(mappedProjects);

      // Build Chronological Cross-Project Feed
      const projectNameMap = new Map(mappedProjects.map((p) => [p.id, p.name || p.project_name || 'Studio Project']));
      const feedItems: HRProjectNoteItem[] = rawNotes.map((n) => ({
        id: n.id,
        project_id: n.project_id,
        project_name: projectNameMap.get(n.project_id) || 'Studio Project',
        author_name: n.author_name || 'Studio Member',
        department: n.department || 'studio',
        note_type: n.note_type || 'general',
        content: n.content || '',
        created_at: n.created_at || new Date().toISOString(),
      }));

      setAllProjectNotes(feedItems);
    } catch (err: unknown) {
      console.error('loadHRData unexpected error:', err);
    } finally {
      setLoading(false);
    }
  }

  // Fallback staff details resolver
  const getStaffForLeave = (req: LeaveRequest) => {
    if (req.staff?.full_name) {
      return {
        full_name: req.staff.full_name,
        department: req.staff.department || 'architecture',
        designation: req.staff.designation || 'Staff Associate',
      };
    }
    const matched = staffList.find((s) => s.id === req.user_id);
    if (matched) {
      return {
        full_name: matched.full_name,
        department: matched.department || 'architecture',
        designation: matched.designation || 'Staff Associate',
      };
    }
    return {
      full_name: 'Studio Staff',
      department: 'architecture',
      designation: 'Associate',
    };
  };

  // Staff remaining quota resolver
  const getStaffBalance = (userId: string) => {
    const staff = staffList.find((s) => s.id === userId);
    const allocated = staff?.allocated_leaves_per_year ?? 18;
    const taken = staff?.leaves_taken ?? 0;
    return {
      allocated,
      taken,
      remaining: allocated - taken,
    };
  };

  // --- STAFF EDIT HANDLERS ---
  const handleOpenEditStaff = (staff: StaffProfile) => {
    const isTargetSuperAdmin = (staff.department || '').toLowerCase().trim() === 'super_admin' || staff.email === 'superadmin@archemist.com';
    const isCurrentSuperAdmin = (user?.department || '').toLowerCase().trim() === 'super_admin';

    if (isTargetSuperAdmin && !isCurrentSuperAdmin) {
      studioToast.error('Protected Account', 'Root Super Admin profile is permanently protected from external modifications.');
      return;
    }

    setEditingStaff(staff);
    setEditStaffTab('identity');
    setStaffForm({
      full_name: staff.full_name || '',
      email: staff.email || '',
      personal_email: staff.personal_email || '',
      phone: staff.phone || '',
      department: staff.department || 'architecture',
      designation: staff.designation || '',
      role_title: staff.role_title || '',
      work_location: staff.work_location || 'studio',
      employment_type: staff.employment_type || 'full_time',
      employment_status: staff.employment_status || (staff.is_active ? 'active' : 'resigned'),
      coa_registration_number: staff.coa_registration_number || '',
      joining_date: staff.joining_date || '',
      contract_end_date: staff.contract_end_date || '',
      date_of_birth: staff.date_of_birth || '',
      blood_group: staff.blood_group || 'O+',
      marital_status: staff.marital_status || 'single',
      anniversary_date: staff.anniversary_date || '',
      emergency_contact: staff.emergency_contact || '',
      emergency_contact_name: staff.emergency_contact_name || '',
      father_or_spouse_name: staff.father_or_spouse_name || '',
      current_address: staff.current_address || '',
      permanent_address: staff.permanent_address || '',
      aadhar_number: staff.aadhar_number || '',
      pan_number: staff.pan_number || '',
      bank_name: staff.bank_name || '',
      bank_account_number: staff.bank_account_number || '',
      bank_ifsc_code: staff.bank_ifsc_code || '',
      uan_pf_number: staff.uan_pf_number || '',
      allocated_leaves_per_year: staff.allocated_leaves_per_year ?? 18,
      leaves_taken: staff.leaves_taken ?? 0,
      is_active: staff.is_active ?? true,
      can_approve_budget: !!staff.can_approve_budget,
      can_advance_stage: !!staff.can_advance_stage,
      can_release_gfc: !!staff.can_release_gfc,
      can_log_blocker: staff.can_log_blocker !== undefined ? staff.can_log_blocker : true,
    });
    setIsEditStaffModalOpen(true);
  };

  const handleSaveStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStaff) return;

    if (!staffForm.full_name.trim()) {
      studioToast.error('Name Required', 'Please enter employee full name.');
      setEditStaffTab('identity');
      return;
    }

    setStaffSaving(true);

    try {
      const res = await fetch('/api/hr/employees', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...editingStaff,
          ...staffForm,
          full_name: staffForm.full_name.trim(),
          designation: staffForm.designation.trim() || null,
          role_title: staffForm.role_title.trim() || null,
          coa_registration_number: staffForm.coa_registration_number.trim() || null,
          allocated_leaves_per_year: Number(staffForm.allocated_leaves_per_year) || 18,
          leaves_taken: Number(staffForm.leaves_taken) || 0,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to update staff profile');
      }

      studioToast.success('Staff Profile Updated', `Records updated for ${staffForm.full_name}`);
      setIsEditStaffModalOpen(false);
      loadHRData();
    } catch (err: unknown) {
      studioToast.error('Update Failed', err instanceof Error ? err.message : 'Database error');
    } finally {
      setStaffSaving(false);
    }
  };

  // --- STAFF DELETE HANDLER ---
  const handleDeleteStaff = async (staff: StaffProfile) => {
    const staffId = staff.id;
    const staffName = staff.full_name || 'Staff Member';

    // Protection Guard: Prevent deletion if target profile has department === 'super_admin' or email === 'superadmin@archemist.com'
    if (
      (staff.department || '').toLowerCase().trim() === 'super_admin' ||
      staff.email === 'superadmin@archemist.com'
    ) {
      studioToast.error('Action Forbidden', 'Super Admin account cannot be deleted.');
      return;
    }

    try {
      // Pre-cleanup: Delete associated leave requests first to clear foreign key blockers
      await supabase.from('leave_requests').delete().eq('user_id', staffId);
      await supabase.from('leave_requests').update({ reviewed_by: null }).eq('reviewed_by', staffId);
      await supabase.from('projects').update({ project_manager_id: null }).eq('project_manager_id', staffId);
      await supabase.from('projects').update({ site_lead_id: null }).eq('site_lead_id', staffId);
      await supabase.from('snag_items').update({ logged_by: null }).eq('logged_by', staffId);

      // Profile Deletion with Explicit Error Handling
      const { error: profileError } = await supabase
        .from('user_profiles')
        .delete()
        .eq('id', staffId);

      if (profileError) {
        throw new Error(profileError.message);
      }

      // Also clean up from cloud employee records & auth credentials in background
      fetch('/api/hr/delete-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: staffId, mode: 'permanent' }),
      }).catch((e) => console.warn('Background cleanup notice:', e));

      // State Update & Confirmation (only after Supabase confirms deletion without errors)
      setStaffList((prev) => prev.filter((s) => s.id !== staffId));
      studioToast.success(
        'Employee Record Removed',
        `${staffName} has been permanently removed from the studio roster.`
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Database error';
      studioToast.error('Delete Failed', msg);
    }
  };

  // --- SCHEDULE MEETING (TASK 6 BRIDGE) ---
  const handleScheduleMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!meetingForm.scheduled_at) {
      studioToast.error('Date Required', 'Please select a meeting date and time.');
      return;
    }
    setMeetingSaving(true);

    try {
      const { error } = await supabase.from('executive_meetings').insert({
        title: meetingForm.title.trim(),
        meeting_type: meetingForm.meeting_type,
        scheduled_at: new Date(meetingForm.scheduled_at).toISOString(),
        duration_minutes: Number(meetingForm.duration_minutes),
        location_or_link: meetingForm.location_or_link.trim(),
        agenda: meetingForm.agenda.trim() || null,
        status: 'scheduled',
      });

      if (error) throw error;

      studioToast.success('Review Scheduled', 'Event added to executive agenda.');
      setIsMeetingModalOpen(false);
      setMeetingForm({
        title: '',
        meeting_type: 'appraisal',
        scheduled_at: '',
        duration_minutes: 45,
        location_or_link: 'Main Studio Boardroom / Google Meet',
        agenda: '',
      });
      loadHRData();
    } catch (err: unknown) {
      studioToast.error('Scheduling Failed', err instanceof Error ? err.message : 'Database error');
    } finally {
      setMeetingSaving(false);
    }
  };

  // --- LEAVE ACTIONS ---
  const handleDesignatedApproveHR = async (leaveId: string, userId: string, note?: string) => {
    try {
      const res = await fetch('/api/hr/leave', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          leaveId,
          action: 'designated_approve',
          actorId: user?.id,
          note: note?.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Could not complete Tier-1 sign-off');
      }
      const staff = staffList.find((s) => s.id === userId);
      studioToast.success(
        'Tier-1 Sign-Off Completed',
        data.message || `Application for ${staff?.full_name || 'Staff'} forwarded to HR Verification.`
      );
      loadHRData();
    } catch (err: unknown) {
      studioToast.error('Sign-Off Failed', (err as Error)?.message || 'Database error during Tier-1 approval');
    }
  };

  const handleVerifyLeave = async (
    leaveId: string,
    userId: string,
    note?: string
  ) => {
    try {
      const existing = leaveRequests.find((r) => r.id === leaveId);
      if (existing) {
        const delegation = extractDelegationInfo(existing);
        if (delegation.delegated_to_id && delegation.delegation_status !== 'accepted') {
          studioToast.error(
            'Cannot Verify Leave',
            `Work handover has not been accepted by ${delegation.delegated_to_name ? `@${delegation.delegated_to_name}` : 'the delegated colleague'}. Status: ${delegation.delegation_status || 'pending'}.`
          );
          return;
        }
      }

      const res = await fetch('/api/hr/leave', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          leaveId,
          action: 'hr_verify',
          actorId: user?.id,
          note: note?.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Database error verifying leave');
      }

      const staff = staffList.find((s) => s.id === userId);
      studioToast.success(
        'Leave Application Verified',
        data.message ||
          `Request for ${staff?.full_name || 'Staff'} verified and forwarded to CEO for final approval. Quota not deducted.`
      );

      loadHRData();
    } catch (err: unknown) {
      const msg = (err as { message?: string })?.message || 'Database error verifying leave';
      studioToast.error('Action Failed', msg);
    }
  };

  const handleLeaveDecision = async (
    leaveId: string,
    userId: string,
    daysCount: number,
    decision: 'approved' | 'rejected',
    note?: string
  ) => {
    // Permission Guard: Only CEO / Super Admin can grant final leave approval and deduct quota
    if (decision === 'approved' && !isCEOUser) {
      studioToast.error(
        'Executive Authority Required',
        'Only the Chief Executive Officer or Super Admin can grant final leave approval and deduct quota. Please click "Verify" to escalate to the CEO.'
      );
      return;
    }

    try {
      const res = await fetch('/api/hr/leave', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          leaveId,
          action: decision === 'approved' ? 'ceo_approve' : 'reject',
          actorId: user?.id,
          note: note?.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Database error processing leave');
      }

      const staff = staffList.find((s) => s.id === userId);

      if (decision === 'approved') {
        const newTaken =
          typeof data.leaves_taken === 'number'
            ? data.leaves_taken
            : (staff?.leaves_taken || 0) + Number(daysCount);

        setStaffList((prev) =>
          prev.map((s) => (s.id === userId ? { ...s, leaves_taken: newTaken } : s))
        );

        studioToast.success(
          'Leave Approved & Quota Deducted',
          `Deducted ${Number(daysCount) === 0.5 ? '0.5 day (Half Day)' : `${daysCount} ${daysCount === 1 ? 'day' : 'days'}`} from ${staff?.full_name || 'Staff'}'s annual quota.`
        );
      } else {
        studioToast.info('Leave Application Rejected', 'No days deducted from employee balance.');
      }

      setRejectingRequest(null);
      setRejectReason('');
      loadHRData();
    } catch (err: unknown) {
      const msg = (err as { message?: string })?.message || 'Database error processing leave';
      studioToast.error('Action Failed', msg);
    }
  };

  const handleLogLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leaveForm.user_id) {
      studioToast.error('Staff Required', 'Please select a staff member.');
      return;
    }

    if (new Date(leaveForm.end_date) < new Date(leaveForm.start_date)) {
      studioToast.error('Invalid Date Range', 'End date cannot be earlier than start date.');
      return;
    }

    setLeaveSaving(true);

    try {
      const isHalfDay = leaveForm.leave_type.startsWith('Half Day');
      const finalDays = isHalfDay ? 0.5 : Number(leaveForm.days_count);
      const finalEnd = isHalfDay ? leaveForm.start_date : leaveForm.end_date;

      let { error } = await supabase.from('leave_requests').insert({
        user_id: leaveForm.user_id,
        leave_type: leaveForm.leave_type,
        start_date: leaveForm.start_date,
        end_date: finalEnd,
        days_count: finalDays,
        reason: leaveForm.reason.trim(),
        status: 'PENDING_HR',
      });

      if (error && (error as { code?: string }).code === '22P02') {
        const fallbackRes = await supabase.from('leave_requests').insert({
          user_id: leaveForm.user_id,
          leave_type: leaveForm.leave_type,
          start_date: leaveForm.start_date,
          end_date: finalEnd,
          days_count: 1,
          reason: `[Half Day Request - 0.5d] ${leaveForm.reason.trim()}`,
          status: 'PENDING_HR',
        });
        error = fallbackRes.error;
      }

      if (error && (error as { code?: string }).code === '23514') {
        const legacyRes = await supabase.from('leave_requests').insert({
          user_id: leaveForm.user_id,
          leave_type: leaveForm.leave_type,
          start_date: leaveForm.start_date,
          end_date: finalEnd,
          days_count: isHalfDay ? 1 : finalDays,
          reason: isHalfDay ? `[Half Day Request - 0.5d] ${leaveForm.reason.trim()}` : leaveForm.reason.trim(),
          status: 'pending',
        });
        error = legacyRes.error;
      }

      if (error) throw error;

      studioToast.success('Leave Request Logged', 'Application recorded in ledger.');
      setIsLeaveModalOpen(false);
      setLeaveForm({
        user_id: staffList[0]?.id || '',
        leave_type: 'Casual Leave',
        start_date: new Date().toISOString().split('T')[0],
        end_date: new Date().toISOString().split('T')[0],
        days_count: 1,
        reason: '',
      });
      loadHRData();
    } catch (err: unknown) {
      studioToast.error('Log Failed', err instanceof Error ? err.message : 'Database error');
    } finally {
      setLeaveSaving(false);
    }
  };

  if (authLoading || !user) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-[#053229]" />
      </div>
    );
  }

  const userDept = (user.department || '').toLowerCase().trim();
  if (userDept !== 'hr' && userDept !== 'ceo' && userDept !== 'super_admin') {
    return null;
  }

  // Computed Counts (All dynamic and updated when staff added/removed)
  const totalStaffCount = staffList.length;
  const activePersonnelCount = staffList.filter(
    (s) => s.is_active && s.employment_status !== 'resigned' && s.employment_status !== 'terminated'
  ).length;
  const probationCount = staffList.filter(
    (s) => s.employment_status === 'probation' || s.employment_type === 'probation'
  ).length;
  const confirmedCount = staffList.filter(
    (s) => s.employment_status === 'confirmed' || (s.is_active && (!s.employment_status || s.employment_status === 'active'))
  ).length;
  const noticeCount = staffList.filter((s) => s.employment_status === 'notice_period').length;
  const offboardedCount = staffList.filter(
    (s) => !s.is_active || s.employment_status === 'resigned' || s.employment_status === 'terminated'
  ).length;

  // Work Location Counts
  const studioCount = staffList.filter((s) => (s.work_location || 'studio') === 'studio').length;
  const siteLocCount = staffList.filter((s) => s.work_location === 'site').length;
  const hybridLocCount = staffList.filter((s) => s.work_location === 'hybrid' || s.work_location === 'remote').length;

  // Department Breakdown Counts
  const archCount = staffList.filter((s) => s.department === 'architecture').length;
  const siteDeptCount = staffList.filter((s) => s.department === 'site_engineering').length;
  const procureDeptCount = staffList.filter((s) => s.department === 'procurement').length;
  const hrDeptCount = staffList.filter((s) => s.department === 'hr').length;
  const designDeptCount = staffList.filter((s) => s.department === 'design').length;
  const ceoDeptCount = staffList.filter((s) => s.department === 'ceo').length;
  const financeDeptCount = staffList.filter((s) => s.department === 'finance').length;
  const adminDeptCount = staffList.filter((s) => s.department === 'admin').length;

  const filteredStaff = staffList.filter((s) => {
    const matchesSearch =
      s.full_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.email?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (s.employee_id && s.employee_id.toLowerCase().includes(searchQuery.toLowerCase())) ||
      (s.phone && s.phone.toLowerCase().includes(searchQuery.toLowerCase())) ||
      s.designation?.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesDept = selectedDept === 'all' || s.department === selectedDept;

    let matchesStatus = true;
    if (statusFilter === 'active') {
      matchesStatus = s.is_active && s.employment_status !== 'resigned' && s.employment_status !== 'terminated';
    } else if (statusFilter === 'probation') {
      matchesStatus = s.employment_status === 'probation' || s.employment_type === 'probation';
    } else if (statusFilter === 'confirmed') {
      matchesStatus = s.employment_status === 'confirmed' || (s.is_active && (!s.employment_status || s.employment_status === 'active'));
    } else if (statusFilter === 'notice_period') {
      matchesStatus = s.employment_status === 'notice_period';
    } else if (statusFilter === 'resigned') {
      matchesStatus = !s.is_active || s.employment_status === 'resigned' || s.employment_status === 'terminated';
    }

    let matchesLocation = true;
    if (locationFilter === 'studio') {
      matchesLocation = (s.work_location || 'studio') === 'studio';
    } else if (locationFilter === 'site') {
      matchesLocation = s.work_location === 'site';
    } else if (locationFilter === 'hybrid') {
      matchesLocation = s.work_location === 'hybrid' || s.work_location === 'remote';
    }

    return matchesSearch && matchesDept && matchesStatus && matchesLocation;
  });

  const pendingLeaves = leaveRequests.filter((l) => isActivePendingLeaveStatus(l.status));

  return (
    <div className="w-full p-4 md:p-6 lg:p-8 space-y-6 font-sans selection:bg-[#A78D78] selection:text-white">
      
      {/* Header Banner */}
      <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-5 md:p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="p-3.5 bg-[#053229] text-[#E1D4C2] rounded-2xl shadow-sm border border-[#72B0AB]/20">
            <Users2 className="w-7 h-7 text-[#72B0AB]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider bg-[#053229] text-[#E1D4C2] px-2.5 py-0.5 rounded-full">
                People &amp; Culture Hub
              </span>
              <span className="text-xs text-[#355E58] font-mono">
                {userDept === 'super_admin' ? 'Root Super Admin Oversight' : userDept === 'ceo' ? 'Executive Leadership View' : 'Studio HR Governance'}
              </span>
            </div>
            <h1 className="text-xl md:text-2xl font-black tracking-tight text-[#053229] mt-1">
              Staff Directory &amp; Workforce Governance
            </h1>
            <p className="text-xs text-[#A78D78] mt-0.5">
              Master employee records, statutory KYC compliance, leave management &amp; studio roles
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 self-start md:self-auto flex-wrap">
          <button
            type="button"
            onClick={() => setIsDailyTasksOpen(true)}
            className="px-3.5 py-2.5 bg-white hover:bg-[#FAF8F5] text-[#053229] border border-[#A78D78]/30 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-xs cursor-pointer"
            title="Daily tasks and execution checklist"
          >
            <ListTodo className="w-4 h-4 text-[#72B0AB]" />
            <span>Daily Tasks</span>
          </button>

          {activeTab === 'attendance' && (
            <button
              onClick={() => setIsAddStaffModalOpen(true)}
              className="px-4 py-2.5 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] border border-[#72B0AB]/30 rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-sm hover:shadow cursor-pointer"
            >
              <UserPlus className="w-4 h-4 text-[#72B0AB]" /> Onboard Staff
            </button>
          )}

          {activeTab === 'directory' && (
            <button
              onClick={() => setIsAddStaffModalOpen(true)}
              className="px-4 py-2.5 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] border border-[#72B0AB]/30 rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-sm hover:shadow cursor-pointer"
            >
              <UserPlus className="w-4 h-4 text-[#72B0AB]" /> Onboard New Employee
            </button>
          )}

          {activeTab === 'meetings' && (
            <button
              onClick={() => setIsMeetingModalOpen(true)}
              className="px-4 py-2.5 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] border border-[#72B0AB]/30 rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-sm hover:shadow cursor-pointer"
            >
              <Plus className="w-4 h-4 text-[#72B0AB]" /> Schedule Review / Sync
            </button>
          )}

          {activeTab === 'leaves' && (
            <button
              onClick={() => setIsLeaveModalOpen(true)}
              className="px-4 py-2.5 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] border border-[#72B0AB]/30 rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-sm hover:shadow cursor-pointer"
            >
              <Plus className="w-4 h-4 text-[#72B0AB]" /> Apply Leave for Staff
            </button>
          )}

          {activeTab === 'projects' && (
            <button
              onClick={() => {
                if (projectsList.length > 0) {
                  setSelectedProjectForNotes(projectsList[0]);
                  setIsProjectNotesModalOpen(true);
                } else {
                  studioToast.info('No Projects', 'No studio projects found.');
                }
              }}
              className="px-4 py-2.5 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] border border-[#72B0AB]/30 rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-sm hover:shadow cursor-pointer"
            >
              <Plus className="w-4 h-4 text-[#72B0AB]" /> Add Project Note
            </button>
          )}
        </div>
      </div>

      {/* KPI & Summary Workforce Metric Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Studio Staff */}
        <div
          onClick={() => {
            setSelectedDept('all');
            setStatusFilter('all');
            setLocationFilter('all');
          }}
          className="bg-white border border-[#A78D78]/25 rounded-2xl p-4 shadow-xs hover:border-[#72B0AB]/50 transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#355E58]">
              Total Studio Staff
            </span>
            <Users2 className="w-4 h-4 text-[#72B0AB] group-hover:scale-110 transition-transform" />
          </div>
          <div className="text-2xl font-black text-[#053229] mt-1">{totalStaffCount} Personnel</div>
          <p className="text-[11px] text-[#A78D78] mt-0.5 font-mono">
            {activePersonnelCount} active &bull; {offboardedCount} offboarded
          </p>
        </div>

        {/* Active Personnel */}
        <div
          onClick={() => setStatusFilter(statusFilter === 'active' ? 'all' : 'active')}
          className={`border rounded-2xl p-4 shadow-xs transition-all cursor-pointer group ${
            statusFilter === 'active'
              ? 'bg-emerald-50 border-emerald-400 ring-2 ring-emerald-200'
              : 'bg-white border-[#A78D78]/25 hover:border-emerald-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#355E58]">
              Active Personnel
            </span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600 group-hover:scale-110 transition-transform" />
          </div>
          <div className="text-2xl font-black text-emerald-800 mt-1">{activePersonnelCount} Active</div>
          <p className="text-[11px] text-[#355E58] mt-0.5 font-mono">
            {confirmedCount} confirmed &bull; {probationCount} probation
          </p>
        </div>

        {/* Probation & Notice */}
        <div
          onClick={() => setStatusFilter(statusFilter === 'probation' ? 'all' : 'probation')}
          className={`border rounded-2xl p-4 shadow-xs transition-all cursor-pointer group ${
            statusFilter === 'probation'
              ? 'bg-amber-50 border-amber-400 ring-2 ring-amber-200'
              : 'bg-white border-[#A78D78]/25 hover:border-amber-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#355E58]">
              Probation &amp; Notice
            </span>
            <Clock className="w-4 h-4 text-amber-600 group-hover:scale-110 transition-transform" />
          </div>
          <div className="text-2xl font-black text-[#053229] mt-1">
            {probationCount} <span className="text-xs font-bold text-amber-700">Probation</span>
          </div>
          <p className="text-[11px] text-[#A78D78] mt-0.5 font-mono">
            {noticeCount} notice period &bull; {offboardedCount} resigned
          </p>
        </div>

        {/* Top KPI Card 4: MEMBER ATTENDANCE */}
        <div
          onClick={() => setActiveTab('attendance')}
          className={`border rounded-2xl p-4 shadow-xs transition-all cursor-pointer group ${
            activeTab === 'attendance'
              ? 'bg-[#053229] text-[#E1D4C2] border-[#72B0AB]/50 ring-2 ring-[#72B0AB]/30 shadow-md'
              : 'bg-white border-[#A78D78]/25 hover:border-[#72B0AB]/50'
          }`}
        >
          <div className="flex items-center justify-between">
            <span
              className={`text-[10px] font-mono font-bold uppercase tracking-wider ${
                activeTab === 'attendance' ? 'text-[#BCDDDC]' : 'text-[#355E58]'
              }`}
            >
              MEMBER ATTENDANCE
            </span>
            <span className="flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Live Log
            </span>
          </div>
          <div
            className={`text-2xl font-black mt-1 ${
              activeTab === 'attendance' ? 'text-[#E1D4C2]' : 'text-[#053229]'
            }`}
          >
            {activePersonnelCount} <span className="text-xs font-bold text-emerald-400">Present Today</span>
          </div>
          <div
            className={`text-[11px] mt-0.5 font-mono flex items-center justify-between ${
              activeTab === 'attendance' ? 'text-[#BCDDDC]' : 'text-[#A78D78]'
            }`}
          >
            <span>0 Absent</span>
            <span className="font-semibold text-[#72B0AB]">Min Req: 25 Days</span>
          </div>
        </div>
      </div>

      {/* Workforce Summary Distribution Bar (Matching Image 1) */}
      <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-3.5 shadow-2xs space-y-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#355E58] flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-[#72B0AB]" />
            <span>Interactive Workforce Filter &amp; Distribution Strip</span>
          </span>
          <span className="text-[10px] text-[#A78D78] font-mono">
            Showing {filteredStaff.length} of {totalStaffCount} records
          </span>
        </div>

        {/* Filter Pills: Status & Location & Department */}
        <div className="flex items-center gap-2 flex-wrap text-xs">
          {/* Status Filters */}
          <div className="flex items-center gap-1 bg-[#FAF8F5] p-1 rounded-xl border border-[#A78D78]/20">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                statusFilter === 'all'
                  ? 'bg-[#053229] text-[#E1D4C2]'
                  : 'text-[#355E58] hover:bg-white'
              }`}
            >
              All ({totalStaffCount})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('active')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                statusFilter === 'active'
                  ? 'bg-emerald-700 text-white'
                  : 'text-emerald-800 hover:bg-white'
              }`}
            >
              Active ({activePersonnelCount})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('probation')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                statusFilter === 'probation'
                  ? 'bg-amber-600 text-white'
                  : 'text-amber-800 hover:bg-white'
              }`}
            >
              Probation ({probationCount})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('confirmed')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                statusFilter === 'confirmed'
                  ? 'bg-[#355E58] text-[#E1D4C2]'
                  : 'text-[#355E58] hover:bg-white'
              }`}
            >
              Confirmed ({confirmedCount})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('resigned')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                statusFilter === 'resigned'
                  ? 'bg-zinc-700 text-white'
                  : 'text-zinc-600 hover:bg-white'
              }`}
            >
              Offboarded ({offboardedCount})
            </button>
          </div>

          {/* Location Filters */}
          <div className="flex items-center gap-1 bg-[#FAF8F5] p-1 rounded-xl border border-[#A78D78]/20">
            <button
              type="button"
              onClick={() => setLocationFilter('all')}
              className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                locationFilter === 'all'
                  ? 'bg-[#053229] text-[#E1D4C2]'
                  : 'text-[#355E58] hover:bg-white'
              }`}
            >
              All Loc ({totalStaffCount})
            </button>
            <button
              type="button"
              onClick={() => setLocationFilter('studio')}
              className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                locationFilter === 'studio'
                  ? 'bg-[#053229] text-[#E1D4C2]'
                  : 'text-[#355E58] hover:bg-white'
              }`}
            >
              Studio ({studioCount})
            </button>
            <button
              type="button"
              onClick={() => setLocationFilter('site')}
              className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                locationFilter === 'site'
                  ? 'bg-[#B89D47] text-white'
                  : 'text-[#8a7229] hover:bg-white'
              }`}
            >
              Site ({siteLocCount})
            </button>
            <button
              type="button"
              onClick={() => setLocationFilter('hybrid')}
              className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                locationFilter === 'hybrid'
                  ? 'bg-[#72B0AB] text-[#053229]'
                  : 'text-[#355E58] hover:bg-white'
              }`}
            >
              Hybrid ({hybridLocCount})
            </button>
          </div>

          {(statusFilter !== 'all' || locationFilter !== 'all' || selectedDept !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setStatusFilter('all');
                setLocationFilter('all');
                setSelectedDept('all');
                setSearchQuery('');
              }}
              className="text-[11px] text-red-600 font-bold hover:underline cursor-pointer ml-auto"
            >
              Reset Filters
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-[#A78D78]/30 pb-3 overflow-x-auto">
        <button
          onClick={() => setActiveTab('attendance')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
            activeTab === 'attendance'
              ? 'bg-[#053229] text-[#E1D4C2] shadow-xs ring-1 ring-[#72B0AB]/40'
              : 'bg-white border border-[#A78D78]/30 text-[#355E58] hover:bg-[#FAF8F5]'
          }`}
        >
          <CalendarDays className="w-3.5 h-3.5 text-[#72B0AB]" />
          <span>Member Attendance {activeTab === 'attendance' ? '(Active)' : ''}</span>
          <span className="ml-1 px-1.5 py-0.2 rounded-full text-[9px] font-mono font-bold bg-emerald-500/20 text-emerald-600 border border-emerald-500/30 flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            Live Log
          </span>
        </button>

        <button
          onClick={() => setActiveTab('directory')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
            activeTab === 'directory'
              ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
              : 'bg-white border border-[#A78D78]/30 text-[#355E58] hover:bg-[#FAF8F5]'
          }`}
        >
          <Users2 className="w-3.5 h-3.5" />
          <span>Staff Master Directory ({staffList.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('leaves')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
            activeTab === 'leaves'
              ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
              : 'bg-white border border-[#A78D78]/30 text-[#355E58] hover:bg-[#FAF8F5]'
          }`}
        >
          <CalendarDays className="w-3.5 h-3.5" />
          <span>Leave Governance ({pendingLeaves.length} Pending)</span>
        </button>

        <button
          onClick={() => setActiveTab('projects')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
            activeTab === 'projects'
              ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
              : 'bg-white border border-[#A78D78]/30 text-[#355E58] hover:bg-[#FAF8F5]'
          }`}
        >
          <FolderKanban className="w-3.5 h-3.5 text-[#72B0AB]" />
          <span>Project Notes &amp; Updates ({projectsList.length})</span>
          {projectsList.some((p) => p.has_blocker) && (
            <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" title="Active blockers flagged" />
          )}
        </button>

        <button
          onClick={() => setActiveTab('meetings')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
            activeTab === 'meetings'
              ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
              : 'bg-white border border-[#A78D78]/30 text-[#355E58] hover:bg-[#FAF8F5]'
          }`}
        >
          <Calendar className="w-3.5 h-3.5" />
          <span>Appraisals &amp; Reviews ({meetings.length})</span>
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-24 text-xs font-mono font-bold text-[#355E58]">
          <Clock className="w-5 h-5 animate-spin mr-2 text-[#72B0AB]" /> Synchronizing HR Ledger...
        </div>
      ) : (
        <>
          {/* TAB 1: STAFF DIRECTORY */}
          {activeTab === 'directory' && (
            <div className="bg-white border border-[#A78D78]/25 rounded-2xl shadow-xs overflow-hidden">
              
              {/* Directory Filter & Search Header */}
              <div className="p-4 md:p-5 border-b border-[#A78D78]/20 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 bg-[#FAF8F5]/50">
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1">
                  <div className="relative flex-1 sm:max-w-md">
                    <Search className="w-4 h-4 text-[#355E58] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Search by name, employee code, email, designation..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full pl-10 pr-9 py-2 bg-white border border-[#A78D78]/30 rounded-xl text-xs text-[#053229] placeholder:text-[#A78D78] focus:outline-none focus:ring-1.5 focus:ring-[#72B0AB] transition-all shadow-2xs"
                    />
                    {searchQuery && (
                      <button
                        onClick={() => setSearchQuery('')}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#A78D78] hover:text-[#053229] text-xs font-bold"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <select
                    value={selectedDept}
                    onChange={(e) => setSelectedDept(e.target.value)}
                    className="px-3.5 py-2 bg-white border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none focus:ring-1.5 focus:ring-[#72B0AB] shadow-2xs"
                  >
                    <option value="all">All Departments ({totalStaffCount})</option>
                    <option value="architecture">Architecture ({archCount})</option>
                    <option value="site_engineering">Civil &amp; Site ({siteDeptCount})</option>
                    <option value="procurement">Procurement ({procureDeptCount})</option>
                    <option value="hr">People &amp; HR ({hrDeptCount})</option>
                    <option value="design">Interior Design ({designDeptCount})</option>
                    <option value="finance">Finance &amp; Accounts ({financeDeptCount})</option>
                    <option value="admin">Office Admin ({adminDeptCount})</option>
                    <option value="ceo">Executive CEO ({ceoDeptCount})</option>
                  </select>

                  <select
                    value={locationFilter}
                    onChange={(e) => setLocationFilter(e.target.value)}
                    className="px-3.5 py-2 bg-white border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none focus:ring-1.5 focus:ring-[#72B0AB] shadow-2xs"
                  >
                    <option value="all">All Locations ({totalStaffCount})</option>
                    <option value="studio">Studio ({studioCount})</option>
                    <option value="site">On Site ({siteLocCount})</option>
                    <option value="hybrid">Hybrid / Remote ({hybridLocCount})</option>
                  </select>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                  <div className="hidden xl:flex items-center gap-1.5 text-[11px] text-[#A78D78] font-mono bg-white px-3 py-1.5 rounded-xl border border-[#A78D78]/25 shadow-2xs">
                    <Info className="w-3.5 h-3.5 text-[#72B0AB]" />
                    <span>Double-click row to open full KYC &amp; Banking dossier</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setIsAddStaffModalOpen(true)}
                    className="px-3.5 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all shadow-2xs cursor-pointer whitespace-nowrap"
                  >
                    <UserPlus className="w-3.5 h-3.5 text-[#72B0AB]" />
                    <span>Add Employee</span>
                  </button>
                </div>
              </div>

              {filteredStaff.length === 0 ? (
                <div className="py-20 text-center text-xs text-[#355E58] p-6">
                  <div className="w-12 h-12 mx-auto mb-3 rounded-2xl bg-[#053229]/5 border border-[#A78D78]/25 flex items-center justify-center text-[#A78D78]">
                    <Users2 className="w-6 h-6" />
                  </div>
                  <p className="font-bold text-sm text-[#053229]">No matching employee records</p>
                  <p className="text-xs text-[#A78D78] mt-1 max-w-sm mx-auto">
                    Try adjusting the search query, clearing filters, or onboard a new employee to get started.
                  </p>
                  <button
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedDept('all');
                      setStatusFilter('all');
                      setLocationFilter('all');
                    }}
                    className="mt-4 px-3.5 py-1.5 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] hover:bg-white cursor-pointer"
                  >
                    Clear All Filters
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse min-w-[1180px]">
                    <thead className="bg-[#FAF8F5] border-b border-[#A78D78]/20 text-[#355E58] font-mono uppercase text-[10px] tracking-wider select-none">
                      <tr>
                        <th className="py-3 px-3.5 text-center w-12">#</th>
                        <th className="py-3 px-4">Staff Member &amp; ID</th>
                        <th className="py-3 px-4">Department</th>
                        <th className="py-3 px-4">Designation &amp; Specialty</th>
                        <th className="py-3 px-4">Work Location</th>
                        <th className="py-3 px-4">Blood &amp; Demographics</th>
                        <th className="py-3 px-4">Annual Leave Balance</th>
                        <th className="py-3 px-4 text-center">Employment Status</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#A78D78]/15 bg-white">
                      {filteredStaff.map((staff, idx) => {
                        const quota = staff.allocated_leaves_per_year || 18;
                        const balance = quota - (staff.leaves_taken || 0);
                        const leavePercent = Math.min(100, Math.max(0, (balance / quota) * 100));

                        return (
                          <tr
                            key={staff.id}
                            onDoubleClick={() => {
                              setSelectedStaffForDossier(staff);
                              setIsDossierModalOpen(true);
                            }}
                            className="hover:bg-[#FAF8F5]/90 transition-colors cursor-pointer group"
                            title="Double-click to view complete dossier (Aadhar, PAN, Bank, Addresses)"
                          >
                            {/* # Index */}
                            <td className="py-3.5 px-3.5 text-center font-mono text-[11px] text-[#A78D78] align-middle font-medium">
                              {idx + 1}
                            </td>

                            {/* Staff Member & ID */}
                            <td className="py-3.5 px-4 align-middle">
                              <div className="flex items-center gap-3">
                                <div className={`w-9 h-9 rounded-xl flex items-center justify-center font-black text-xs shrink-0 shadow-2xs border ${getAvatarStyles(staff.department)}`}>
                                  {staff.full_name
                                    ? staff.full_name
                                        .split(' ')
                                        .filter((w) => !['Ar.', 'Er.', 'Dr.', 'Mr.', 'Ms.'].includes(w))
                                        .map((n) => n[0])
                                        .filter(Boolean)
                                        .slice(0, 2)
                                        .join('')
                                        .toUpperCase() || 'AR'
                                    : 'AR'}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span className="font-bold text-xs text-[#053229] group-hover:text-[#355E58] transition-colors truncate">
                                      {staff.full_name}
                                    </span>
                                    <span className="shrink-0 px-1.5 py-0.5 rounded font-mono text-[9px] font-bold bg-[#FAF8F5] text-[#355E58] border border-[#A78D78]/30">
                                      {staff.employee_id || `ARC-${String(idx + 1).padStart(3, '0')}`}
                                    </span>
                                  </div>
                                  <div className="text-[11px] font-mono text-[#5A7C76] flex items-center gap-1.5 mt-0.5 whitespace-nowrap">
                                    <Mail className="w-3 h-3 text-[#A78D78] shrink-0" />
                                    <span className="truncate max-w-[170px]" title={staff.email}>
                                      {staff.email}
                                    </span>
                                    {staff.phone && (
                                      <>
                                        <span className="text-[#A78D78]">•</span>
                                        <span className="text-[#A78D78] shrink-0 font-mono text-[10px]">
                                          {staff.phone}
                                        </span>
                                      </>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </td>

                            {/* Department */}
                            <td className="py-3.5 px-4 align-middle">
                              <span className={`px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider whitespace-nowrap inline-flex items-center gap-1.5 border ${getDeptBadgeStyle(staff.department)}`}>
                                <span className="w-1.5 h-1.5 rounded-full bg-current opacity-75" />
                                {formatDeptName(staff.department)}
                              </span>
                            </td>

                            {/* Designation & Specialty */}
                            <td className="py-3.5 px-4 align-middle">
                              <div className="min-w-0 max-w-[220px]">
                                <div className="font-semibold text-xs text-[#053229] truncate" title={staff.designation || 'Staff Associate'}>
                                  {staff.designation || 'Staff Associate'}
                                </div>
                                <div className="text-[10px] font-mono text-[#A78D78] truncate mt-0.5" title={staff.role_title || staff.coa_registration_number || ''}>
                                  {staff.role_title || (staff.coa_registration_number ? `COA: ${staff.coa_registration_number}` : 'Studio Team Member')}
                                </div>
                              </div>
                            </td>

                            {/* Work Location */}
                            <td className="py-3.5 px-4 align-middle">
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium text-[#355E58] bg-[#FAF8F5] border border-[#A78D78]/25 whitespace-nowrap">
                                {staff.work_location === 'site' ? (
                                  <HardHat className="w-3 h-3 text-amber-600 shrink-0" />
                                ) : staff.work_location === 'hybrid' || staff.work_location === 'remote' ? (
                                  <Laptop className="w-3 h-3 text-[#72B0AB] shrink-0" />
                                ) : (
                                  <Building className="w-3 h-3 text-[#053229] shrink-0" />
                                )}
                                <span className="capitalize">{staff.work_location || 'Studio'}</span>
                              </span>
                            </td>

                            {/* Blood & Demographics */}
                            <td className="py-3.5 px-4 align-middle">
                              <div>
                                <div className="flex items-center gap-1.5">
                                  <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold font-mono inline-flex items-center gap-1 shadow-2xs">
                                    🩸 {staff.blood_group || '—'}
                                  </span>
                                  {staff.marital_status && (
                                    <span className="text-[9px] text-[#A78D78] uppercase font-mono tracking-wider font-semibold">
                                      {staff.marital_status}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] font-mono text-[#5A7C76] flex items-center gap-1 mt-1">
                                  <Calendar className="w-2.5 h-2.5 text-[#A78D78] shrink-0" />
                                  <span>{staff.date_of_birth || 'DOB Pending'}</span>
                                </div>
                              </div>
                            </td>

                            {/* Leave Balance */}
                            <td className="py-3.5 px-4 align-middle">
                              <div className="w-28">
                                <div className="flex items-center justify-between text-xs font-mono mb-1">
                                  <span className="font-bold text-[#053229]">{balance}d</span>
                                  <span className="text-[10px] text-[#A78D78]">of {quota}d</span>
                                </div>
                                <div className="w-full h-1.5 bg-[#FAF8F5] border border-[#A78D78]/25 rounded-full overflow-hidden shadow-2xs">
                                  <div
                                    className="h-full bg-[#72B0AB] rounded-full transition-all duration-300"
                                    style={{ width: `${leavePercent}%` }}
                                  />
                                </div>
                              </div>
                            </td>

                            {/* Employment Status */}
                            <td className="py-3.5 px-4 text-center align-middle">
                              <span
                                className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase inline-flex items-center gap-1.5 border whitespace-nowrap shadow-2xs ${
                                  !staff.is_active || staff.employment_status === 'resigned' || staff.employment_status === 'terminated'
                                    ? 'bg-zinc-100 text-zinc-600 border-zinc-300'
                                    : staff.employment_status === 'probation' || staff.employment_type === 'probation'
                                    ? 'bg-amber-50 text-amber-800 border-amber-300'
                                    : staff.employment_status === 'notice_period'
                                    ? 'bg-orange-50 text-orange-800 border-orange-300'
                                    : 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                }`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    !staff.is_active || staff.employment_status === 'resigned'
                                      ? 'bg-zinc-400'
                                      : staff.employment_status === 'probation'
                                      ? 'bg-amber-500'
                                      : 'bg-emerald-500 animate-pulse'
                                  }`}
                                />
                                {staff.employment_status || (staff.is_active ? 'Active' : 'Offboarded')}
                              </span>
                            </td>

                            {/* Actions */}
                            <td className="py-3.5 px-4 text-right align-middle">
                              {(() => {
                                const isTargetSuperAdmin = (staff.department || '').toLowerCase().trim() === 'super_admin' || staff.email === 'superadmin@archemist.com';
                                const isCurrentSuperAdmin = (user?.department || '').toLowerCase().trim() === 'super_admin';

                                return (
                                  <div className="flex items-center justify-end gap-1.5">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setSelectedStaffForDossier(staff);
                                        setIsDossierModalOpen(true);
                                      }}
                                      className="p-1.5 rounded-lg bg-[#FAF8F5] hover:bg-[#053229] hover:text-[#E1D4C2] text-[#355E58] border border-[#A78D78]/25 transition-all shadow-2xs cursor-pointer"
                                      title="View Master Dossier (Aadhar, PAN, Bank, Addresses)"
                                    >
                                      <FileText className="w-3.5 h-3.5" />
                                    </button>

                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleOpenEditStaff(staff);
                                      }}
                                      className={`p-1.5 rounded-lg border transition-all shadow-2xs ${
                                        isTargetSuperAdmin && !isCurrentSuperAdmin
                                          ? 'bg-zinc-100 text-zinc-400 border-zinc-200 cursor-not-allowed opacity-60'
                                          : 'bg-[#FAF8F5] hover:bg-[#355E58] hover:text-white text-[#355E58] border-[#A78D78]/25 cursor-pointer'
                                      }`}
                                      title={isTargetSuperAdmin && !isCurrentSuperAdmin ? 'Root Super Admin profile is locked from edits' : 'Edit Staff Profile'}
                                    >
                                      {isTargetSuperAdmin && !isCurrentSuperAdmin ? (
                                        <Lock className="w-3.5 h-3.5" />
                                      ) : (
                                        <Edit2 className="w-3.5 h-3.5" />
                                      )}
                                    </button>

                                    {isTargetSuperAdmin ? (
                                      <span
                                        className="px-2 py-1 rounded-lg bg-[#72B0AB]/15 text-[#053229] border border-[#72B0AB]/40 text-[10px] font-mono font-bold flex items-center gap-1 shadow-2xs select-none"
                                        title="Root Super Admin account cannot be deleted or offboarded"
                                      >
                                        <Shield className="w-3 h-3 text-[#355E58]" />
                                        <span>Protected</span>
                                      </span>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setSelectedStaffForRemoval(staff);
                                          setIsRemoveModalOpen(true);
                                        }}
                                        className="p-1.5 rounded-lg bg-red-50 hover:bg-red-600 hover:text-white text-red-600 border border-red-200 transition-all shadow-2xs cursor-pointer"
                                        title="Remove / Offboard Employee"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                );
                              })()}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}


          {/* TAB 2: LEAVE GOVERNANCE */}
          {activeTab === 'leaves' && (() => {
            const pendingDesignatedList = leaveRequests.filter((l) => isPendingDesignatedStatus(l.status));
            const pendingHRList = leaveRequests.filter((l) => isPendingHRStatus(l.status));
            const hrVerifiedList = leaveRequests.filter((l) => isHRVerifiedStatus(l.status));
            const approvedList = leaveRequests.filter((l) => isApprovedLeaveStatus(l.status));
            const rejectedList = leaveRequests.filter((l) => isRejectedLeaveStatus(l.status));

            const filteredLeaves = leaveRequests.filter((req) => {
              const staff = getStaffForLeave(req);
              const matchesStatus =
                leaveStatusFilter === 'all' ||
                (leaveStatusFilter === 'PENDING_DESIGNATED' && isPendingDesignatedStatus(req.status)) ||
                (leaveStatusFilter === 'pending' && isPendingHRStatus(req.status)) ||
                (leaveStatusFilter === 'hr_verified' && isHRVerifiedStatus(req.status)) ||
                (leaveStatusFilter === 'approved' && isApprovedLeaveStatus(req.status)) ||
                (leaveStatusFilter === 'rejected' && isRejectedLeaveStatus(req.status));
              const matchesSearch =
                staff.full_name?.toLowerCase().includes(leaveSearchQuery.toLowerCase()) ||
                req.leave_type?.toLowerCase().includes(leaveSearchQuery.toLowerCase()) ||
                req.reason?.toLowerCase().includes(leaveSearchQuery.toLowerCase());
              const matchesDept =
                leaveDeptFilter === 'all' || staff.department === leaveDeptFilter;

              return matchesStatus && matchesSearch && matchesDept;
            });

            return (
              <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-5 shadow-xs space-y-4">
                
                {/* Header & Status Filter Pills */}
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-[#A78D78]/20 pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-bold text-sm text-[#053229]">Staff Leave Applications Ledger</h3>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[#053229]/10 text-[#053229] border border-[#053229]/20">
                        Multi-Tier Routing Active
                      </span>
                    </div>
                    <p className="text-xs text-[#355E58]">
                      Designated Approver (Tier 1) &rarr; HR Verification (Tier 2) &rarr; CEO Approval (Tier 3). Double-click any row to inspect dossier.
                    </p>
                  </div>

                  {/* Status Filter Chips */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      onClick={() => setLeaveStatusFilter('PENDING_DESIGNATED')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                        leaveStatusFilter === 'PENDING_DESIGNATED'
                          ? 'bg-violet-700 text-white shadow-xs'
                          : 'bg-[#FAF8F5] text-[#355E58] hover:bg-white border border-[#A78D78]/20'
                      }`}
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>Pending Designated ({pendingDesignatedList.length})</span>
                    </button>

                    <button
                      onClick={() => setLeaveStatusFilter('pending')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                        leaveStatusFilter === 'pending'
                          ? 'bg-[#FE9179] text-white shadow-xs'
                          : 'bg-[#FAF8F5] text-[#355E58] hover:bg-white border border-[#A78D78]/20'
                      }`}
                    >
                      <Clock className="w-3.5 h-3.5" />
                      <span>Pending HR ({pendingHRList.length})</span>
                    </button>

                    <button
                      onClick={() => setLeaveStatusFilter('hr_verified')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                        leaveStatusFilter === 'hr_verified'
                          ? 'bg-cyan-700 text-white shadow-xs'
                          : 'bg-[#FAF8F5] text-[#355E58] hover:bg-white border border-[#A78D78]/20'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>HR Verified ({hrVerifiedList.length})</span>
                    </button>

                    <button
                      onClick={() => setLeaveStatusFilter('approved')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                        leaveStatusFilter === 'approved'
                          ? 'bg-emerald-700 text-white shadow-xs'
                          : 'bg-[#FAF8F5] text-[#355E58] hover:bg-white border border-[#A78D78]/20'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Approved ({approvedList.length})</span>
                    </button>

                    <button
                      onClick={() => setLeaveStatusFilter('rejected')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                        leaveStatusFilter === 'rejected'
                          ? 'bg-red-700 text-white shadow-xs'
                          : 'bg-[#FAF8F5] text-[#355E58] hover:bg-white border border-[#A78D78]/20'
                      }`}
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Rejected ({rejectedList.length})</span>
                    </button>

                    <button
                      onClick={() => setLeaveStatusFilter('all')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                        leaveStatusFilter === 'all'
                          ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
                          : 'bg-[#FAF8F5] text-[#355E58] hover:bg-white border border-[#A78D78]/20'
                      }`}
                    >
                      <span>All ({leaveRequests.length})</span>
                    </button>
                  </div>
                </div>

                {/* Search & Department Filters */}
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
                  <div className="relative w-full sm:w-80">
                    <Search className="w-3.5 h-3.5 text-[#355E58] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Search employee, leave type, or reason..."
                      value={leaveSearchQuery}
                      onChange={(e) => setLeaveSearchQuery(e.target.value)}
                      className="w-full pl-9 pr-3 py-1.5 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl text-xs text-[#053229] focus:outline-none focus:ring-1 focus:ring-[#72B0AB]"
                    />
                  </div>

                  <select
                    value={leaveDeptFilter}
                    onChange={(e) => setLeaveDeptFilter(e.target.value)}
                    className="w-full sm:w-auto px-3 py-1.5 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] focus:outline-none"
                  >
                    <option value="all">All Departments</option>
                    <option value="architecture">Architecture</option>
                    <option value="site_engineering">Civil & Site</option>
                    <option value="procurement">Procurement</option>
                    <option value="hr">People & HR</option>
                    <option value="ceo">Executive CEO</option>
                  </select>
                </div>

                {filteredLeaves.length === 0 ? (
                  <div className="py-16 text-center text-xs text-[#355E58] border border-dashed border-[#A78D78]/30 rounded-xl p-4">
                    {leaveRequests.length === 0
                      ? 'No leave requests recorded yet. Click "Apply Leave for Staff" above to log entries.'
                      : 'No leave applications match the selected status or search filter.'}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-[#FAF8F5] border-b border-[#A78D78]/20 text-[#355E58] font-mono uppercase text-[10px] tracking-wider">
                        <tr>
                          <th className="py-3 px-4">Staff Member</th>
                          <th className="py-3 px-4">Category</th>
                          <th className="py-3 px-4">Date Range</th>
                          <th className="py-3 px-4">Duration</th>
                          <th className="py-3 px-4">Available Quota</th>
                          <th className="py-3 px-4">Reason / Handover</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-4 text-right">Approval Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#A78D78]/15">
                        {filteredLeaves.map((req) => {
                          const staff = getStaffForLeave(req);
                          const balance = getStaffBalance(req.user_id);
                          const isExceeded = isActivePendingLeaveStatus(req.status) && req.days_count > balance.remaining;
                          const statusMeta = getLeaveStatusMeta(req.status);
                          const reqDelegation = extractDelegationInfo(req);
                          const approverId = req.designated_approver_id || reqDelegation.designated_approver_id;
                          const approverName =
                            staffList.find((s) => s.id === approverId)?.full_name ||
                            reqDelegation.designated_approver_name;
                          const delegateId = req.delegated_person_id || reqDelegation.delegated_to_id;
                          const delegateName =
                            (reqDelegation.delegated_to_name &&
                            reqDelegation.delegated_to_name !== 'Assigned Colleague'
                              ? reqDelegation.delegated_to_name
                              : staffList.find((s) => s.id === delegateId)?.full_name) ||
                            reqDelegation.delegated_to_name;
                          const isDesignatedApproverUser = Boolean(user?.id && approverId && approverId === user.id);

                          return (
                            <tr
                              key={req.id}
                              onDoubleClick={() => {
                                setSelectedLeaveForModal(req as any);
                                setIsLeaveDetailsModalOpen(true);
                              }}
                              className="hover:bg-[#FAF8F5] transition-colors cursor-pointer group"
                              title="Double-click to view complete leave dossier & handover reason"
                            >
                              <td className="py-3 px-4">
                                <div className="font-bold text-[#053229] text-sm group-hover:text-[#355E58] transition-colors">
                                  {staff.full_name}
                                </div>
                                <div className="text-[10px] font-mono text-[#355E58] flex items-center gap-1 mt-0.5">
                                  <span className="px-1.5 py-0.2 rounded bg-[#053229]/10 text-[#053229] uppercase font-bold text-[9px]">
                                    {staff.department.replace('_', ' ')}
                                  </span>
                                  <span>{staff.designation}</span>
                                </div>
                              </td>

                              <td className="py-3 px-4">
                                <span className="font-semibold text-[#053229] bg-[#FAF8F5] px-2 py-1 rounded-lg border border-[#A78D78]/20 inline-block">
                                  {req.leave_type}
                                </span>
                              </td>

                              <td className="py-3 px-4 font-mono text-[11px] text-[#355E58] whitespace-nowrap">
                                <div>{req.start_date}</div>
                                <div className="text-[10px] text-[#A78D78]">&darr; to {req.end_date}</div>
                              </td>

                              <td className="py-3 px-4">
                                <div className="font-mono font-bold text-[#053229]">
                                  {Number(req.days_count) === 0.5 ? '0.5 day (Half Day)' : `${req.days_count} ${req.days_count === 1 ? 'day' : 'days'}`}
                                </div>
                                {isExceeded && (
                                  <div className="text-[9px] font-bold text-red-600 flex items-center gap-0.5 mt-0.5">
                                    <AlertTriangle className="w-3 h-3 text-red-500 shrink-0" />
                                    <span>Exceeds by {req.days_count - balance.remaining}d</span>
                                  </div>
                                )}
                              </td>

                              <td className="py-3 px-4 font-mono text-[11px]">
                                <div className="font-bold text-[#053229]">
                                  {balance.remaining} <span className="text-[#355E58] font-normal">days left</span>
                                </div>
                                <div className="text-[10px] text-[#A78D78]">
                                  {balance.taken} / {balance.allocated} utilized
                                </div>
                              </td>

                              <td className="py-3 px-4 text-[#355E58] max-w-xs">
                                <p className="line-clamp-2 text-xs" title={getCleanReason(req.reason)}>
                                  {getCleanReason(req.reason)}
                                </p>
                                {(approverName || delegateName || reqDelegation.delegation_verified) && (
                                  <div className="mt-1 flex items-center gap-1.5 text-[10px] flex-wrap">
                                    {approverName && (
                                      <span className="inline-flex items-center gap-1 text-violet-900 bg-violet-50 px-1.5 py-0.2 rounded font-bold border border-violet-200">
                                        <UserCheck className="w-2.5 h-2.5" />
                                        {approverName}
                                      </span>
                                    )}
                                    {delegateName && (
                                      <>
                                        <span className="text-[#A78D78]">Handover:</span>
                                        <span className="font-bold text-[#053229]">@{delegateName}</span>
                                        {reqDelegation.delegation_status === 'accepted' ? (
                                          <span className="text-emerald-700 bg-emerald-50 px-1.5 py-0.2 rounded font-bold border border-emerald-200">
                                            ✓ Accepted
                                          </span>
                                        ) : reqDelegation.delegation_status === 'declined' ? (
                                          <span className="text-rose-700 bg-rose-50 px-1.5 py-0.2 rounded font-bold border border-rose-200">
                                            Declined
                                          </span>
                                        ) : (
                                          <span className="text-amber-800 bg-amber-50 px-1.5 py-0.2 rounded font-bold border border-amber-200">
                                            Pending
                                          </span>
                                        )}
                                      </>
                                    )}
                                    {(req.delegation_verified || reqDelegation.delegation_verified) && (
                                      <span className="inline-flex items-center gap-0.5 text-teal-800 bg-teal-50 px-1.5 py-0.2 rounded font-bold border border-teal-200">
                                        <ShieldCheck className="w-2.5 h-2.5" />
                                        Verified
                                      </span>
                                    )}
                                  </div>
                                )}
                              </td>

                              <td className="py-3 px-4">
                                <span
                                  className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider border ${statusMeta.pillClass}`}
                                >
                                  {statusMeta.shortLabel}
                                </span>
                                {req.reviewer?.full_name && (
                                  <div className="text-[9px] font-mono text-[#A78D78] mt-0.5">
                                    by {req.reviewer.full_name}
                                  </div>
                                )}
                              </td>

                              <td className="py-3 px-4 text-right">
                                {isPendingDesignatedStatus(req.status) ? (
                                  <div className="flex items-center justify-end gap-1.5">
                                    {(isDesignatedApproverUser || isCEOUser) ? (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleDesignatedApproveHR(req.id, req.user_id);
                                        }}
                                        className="px-2.5 py-1 bg-violet-700 hover:bg-violet-800 active:scale-95 text-white rounded-lg text-xs font-bold transition-all shadow-xs flex items-center gap-1 cursor-pointer"
                                        title="Tier-1 Sign-Off (Forward to HR)"
                                      >
                                        <UserCheck className="w-3 h-3 text-violet-200" />
                                        <span>Sign Off</span>
                                      </button>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-bold bg-violet-50 text-violet-900 border border-violet-200">
                                        Awaiting Tier-1
                                      </span>
                                    )}
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setRejectingRequest(req as any);
                                        setRejectReason('');
                                      }}
                                      className="px-2.5 py-1 bg-red-600 hover:bg-red-700 active:scale-95 text-white rounded-lg text-xs font-bold transition-all shadow-xs flex items-center gap-1 cursor-pointer"
                                      title="Deny Application"
                                    >
                                      <X className="w-3 h-3" />
                                      <span>Deny</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedLeaveForModal(req as any);
                                        setIsLeaveDetailsModalOpen(true);
                                      }}
                                      className="px-2 py-1 text-[11px] font-semibold text-[#053229] hover:bg-[#FAF8F5] rounded-lg border border-[#A78D78]/30 transition-colors cursor-pointer flex items-center gap-1"
                                      title="Edit leave parameters & view dossier"
                                    >
                                      <Edit2 className="w-3 h-3 text-[#72B0AB]" />
                                      <span>Edit / Dossier</span>
                                    </button>
                                  </div>
                                ) : isPendingHRStatus(req.status) ? (
                                  <div className="flex items-center justify-end gap-1.5">
                                    {isCEOUser ? (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleLeaveDecision(req.id, req.user_id, Number(req.days_count), 'approved');
                                        }}
                                        className="px-2.5 py-1 bg-[#053229] hover:bg-[#074337] active:scale-95 text-[#E1D4C2] rounded-lg text-xs font-bold transition-all shadow-xs flex items-center gap-1 cursor-pointer"
                                        title="Approve Leave & Deduct Quota (CEO)"
                                      >
                                        <Check className="w-3 h-3 text-[#72B0AB]" />
                                        <span>Approve</span>
                                      </button>
                                    ) : (() => {
                                      const isDelegationAccepted = !delegateId || reqDelegation.delegation_status === 'accepted';
                                      return (
                                        <button
                                          type="button"
                                          disabled={!isDelegationAccepted}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleVerifyLeave(req.id, req.user_id);
                                          }}
                                          className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all shadow-xs flex items-center gap-1 ${
                                            isDelegationAccepted
                                              ? 'bg-cyan-700 hover:bg-cyan-800 text-white cursor-pointer active:scale-95'
                                              : 'bg-cyan-900/30 text-cyan-200/50 cursor-not-allowed opacity-50'
                                          }`}
                                          title={isDelegationAccepted ? 'Verify Application & Send to CEO (No Quota Deduction)' : 'Cannot verify: Colleague must accept delegated handover first'}
                                        >
                                          <Check className="w-3 h-3 text-cyan-200" />
                                          <span>Verify</span>
                                        </button>
                                      );
                                    })()}

                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setRejectingRequest(req as any);
                                        setRejectReason('');
                                      }}
                                      className="px-2.5 py-1 bg-red-600 hover:bg-red-700 active:scale-95 text-white rounded-lg text-xs font-bold transition-all shadow-xs flex items-center gap-1 cursor-pointer"
                                      title="Deny Application"
                                    >
                                      <X className="w-3 h-3" />
                                      <span>Deny</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedLeaveForModal(req as any);
                                        setIsLeaveDetailsModalOpen(true);
                                      }}
                                      className="px-2 py-1 text-[11px] font-semibold text-[#053229] hover:bg-[#FAF8F5] rounded-lg border border-[#A78D78]/30 transition-colors cursor-pointer flex items-center gap-1"
                                      title="Edit leave parameters & view dossier"
                                    >
                                      <Edit2 className="w-3 h-3 text-[#72B0AB]" />
                                      <span>Edit / Dossier</span>
                                    </button>
                                  </div>
                                ) : isHRVerifiedStatus(req.status) ? (
                                  <div className="flex items-center justify-end gap-1.5">
                                    {isCEOUser ? (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleLeaveDecision(req.id, req.user_id, Number(req.days_count), 'approved');
                                        }}
                                        className="px-2.5 py-1 bg-[#053229] hover:bg-[#074337] active:scale-95 text-[#E1D4C2] rounded-lg text-xs font-bold transition-all shadow-xs flex items-center gap-1 cursor-pointer"
                                        title="Approve Leave & Deduct Quota (CEO)"
                                      >
                                        <Check className="w-3 h-3 text-[#72B0AB]" />
                                        <span>Approve &amp; Sign</span>
                                      </button>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-cyan-50 text-cyan-800 border border-cyan-200">
                                        <Check className="w-3 h-3 text-cyan-600" />
                                        HR Verified (Awaiting CEO)
                                      </span>
                                    )}

                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setRejectingRequest(req as any);
                                        setRejectReason('');
                                      }}
                                      className="px-2.5 py-1 bg-red-600 hover:bg-red-700 active:scale-95 text-white rounded-lg text-xs font-bold transition-all shadow-xs flex items-center gap-1 cursor-pointer"
                                      title="Deny Application"
                                    >
                                      <X className="w-3 h-3" />
                                      <span>Deny</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedLeaveForModal(req as any);
                                        setIsLeaveDetailsModalOpen(true);
                                      }}
                                      className="px-2.5 py-1 text-[11px] font-semibold text-[#355E58] hover:bg-[#FAF8F5] rounded-lg border border-[#A78D78]/20 transition-colors cursor-pointer flex items-center gap-1"
                                      title="Modify or view dossier"
                                    >
                                      <Edit2 className="w-3 h-3 text-[#72B0AB]" />
                                      <span>Edit / Dossier</span>
                                    </button>
                                  </div>
                                ) : isApprovedLeaveStatus(req.status) ? (
                                  <div className="flex items-center justify-end gap-2">
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                                      <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                      Approved by CEO
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedLeaveForModal(req as any);
                                        setIsLeaveDetailsModalOpen(true);
                                      }}
                                      className="px-2.5 py-1 text-[11px] font-semibold text-[#355E58] hover:bg-[#FAF8F5] rounded-lg border border-[#A78D78]/20 transition-colors cursor-pointer flex items-center gap-1"
                                      title="Modify or view dossier"
                                    >
                                      <Edit2 className="w-3 h-3 text-[#72B0AB]" />
                                      <span>Edit / Dossier</span>
                                    </button>
                                  </div>
                                ) : (
                                  <div className="flex items-center justify-end gap-2">
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold bg-red-50 text-red-800 border border-red-200">
                                      <XCircle className="w-3 h-3 text-red-600" />
                                      Denied
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedLeaveForModal(req as any);
                                        setIsLeaveDetailsModalOpen(true);
                                      }}
                                      className="px-2.5 py-1 text-[11px] font-semibold text-[#355E58] hover:bg-[#FAF8F5] rounded-lg border border-[#A78D78]/20 transition-colors cursor-pointer flex items-center gap-1"
                                      title="Modify or view dossier"
                                    >
                                      <Edit2 className="w-3 h-3 text-[#72B0AB]" />
                                      <span>Edit / Dossier</span>
                                    </button>
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })()}

          {/* TAB 3: APPRAISALS & EXECUTIVE SYNCS */}
          {activeTab === 'meetings' && (
            <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between border-b border-[#A78D78]/20 pb-3">
                <div>
                  <h3 className="font-bold text-sm text-[#053229]">Performance Appraisals & Interviews</h3>
                  <p className="text-xs text-[#355E58]">Shared with executive governance calendar.</p>
                </div>
                <button
                  onClick={() => setIsMeetingModalOpen(true)}
                  className="px-3 py-1.5 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-[#72B0AB]" /> Schedule Review
                </button>
              </div>

              {meetings.length === 0 ? (
                <div className="py-16 text-center text-xs text-[#355E58] border border-dashed border-[#A78D78]/30 rounded-xl">
                  No appraisals or review meetings scheduled. Click &quot;Schedule Review&quot; to set up sessions.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {meetings.map((m) => (
                    <div
                      key={m.id}
                      className="p-4 rounded-xl border border-[#A78D78]/25 bg-[#FAF8F5] space-y-3 flex flex-col justify-between"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-[#053229] text-[#E1D4C2]">
                            {m.meeting_type.replace('_', ' ')}
                          </span>
                          <span className="font-mono text-[11px] text-[#355E58]">
                            {new Date(m.scheduled_at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}
                          </span>
                        </div>

                        <h4 className="font-bold text-sm text-[#053229]">{m.title}</h4>
                        <div className="text-[11px] font-mono text-[#355E58] flex items-center gap-1">
                          <Clock className="w-3 h-3 text-[#A78D78]" /> {m.duration_minutes} minutes
                        </div>

                        {m.location_or_link && (
                          <div className="text-xs text-[#355E58] italic">{m.location_or_link}</div>
                        )}

                        {m.agenda && (
                          <p className="text-xs text-[#355E58] bg-white p-2.5 rounded-lg border border-[#A78D78]/20">
                            {m.agenda}
                          </p>
                        )}
                      </div>

                      <div className="pt-2 border-t border-[#A78D78]/20 flex items-center justify-between">
                        <span
                          className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                            m.status === 'completed'
                              ? 'bg-emerald-50 text-emerald-800'
                              : 'bg-blue-50 text-blue-800'
                          }`}
                        >
                          {m.status}
                        </span>

                        {m.status !== 'completed' && (
                          <button
                            onClick={async () => {
                              await supabase
                                .from('executive_meetings')
                                .update({ status: 'completed' })
                                .eq('id', m.id);
                              studioToast.success('Review Concluded', 'Meeting archived as completed.');
                              loadHRData();
                            }}
                            className="text-xs font-bold text-[#053229] hover:underline cursor-pointer"
                          >
                            Mark Concluded
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: MEMBER ATTENDANCE */}
          {activeTab === 'attendance' && (
            <MemberAttendanceCalendar
              staffList={staffList}
              leaveRequests={leaveRequests as any}
              currentDepartment={user?.department}
              currentUserName={user?.full_name}
            />
          )}

          {/* TAB 5: PROJECTS VIEW & COMMISSION NOTES */}
          {activeTab === 'projects' && (() => {
            const getStaffNameById = (id?: string | null) => {
              if (!id) return null;
              const staff = staffList.find((s) => s.id === id);
              return staff?.full_name || null;
            };

            const getStageBadge = (stage?: string) => {
              const s = (stage || 'Design Review').trim();
              const sl = s.toLowerCase();
              let colorCls = 'bg-[#FAF8F5] text-[#053229] border-[#A78D78]/30';
              if (sl.includes('gfc')) colorCls = 'bg-emerald-50 text-emerald-800 border-emerald-300';
              else if (sl.includes('site') || sl.includes('construction') || sl.includes('execution')) colorCls = 'bg-amber-50 text-amber-800 border-amber-300';
              else if (sl.includes('concept') || sl.includes('schematic')) colorCls = 'bg-sky-50 text-sky-800 border-sky-300';
              else if (sl.includes('development') || sl.includes('design')) colorCls = 'bg-purple-50 text-purple-800 border-purple-300';
              else if (sl.includes('complete') || sl.includes('handover')) colorCls = 'bg-zinc-100 text-zinc-700 border-zinc-300';

              return (
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider border ${colorCls}`}>
                  {s}
                </span>
              );
            };

            const getNoteDeptBadge = (dept?: string) => {
              const d = (dept || '').toLowerCase().trim();
              switch (d) {
                case 'hr':
                case 'people':
                case 'people_ops':
                  return { label: 'HR & People Ops', className: 'bg-emerald-50 text-emerald-800 border border-emerald-300' };
                case 'ceo':
                case 'super_admin':
                  return { label: 'Executive CEO', className: 'bg-[#053229] text-[#E1D4C2] border border-[#053229]' };
                case 'architecture':
                case 'architect':
                  return { label: 'Architecture', className: 'bg-[#72B0AB]/15 text-[#053229] border border-[#72B0AB]/40' };
                case 'site_engineering':
                case 'site':
                  return { label: 'Civil & Site Lead', className: 'bg-[#B89D47]/15 text-[#735a16] border border-[#B89D47]/40' };
                case 'procurement':
                  return { label: 'Procurement', className: 'bg-sky-50 text-sky-700 border border-sky-300' };
                default:
                  return { label: (dept || 'Studio').toUpperCase(), className: 'bg-zinc-100 text-zinc-700 border border-zinc-200' };
              }
            };

            const getNoteTypeBadge = (type?: string) => {
              switch (type) {
                case 'blocker':
                  return { label: 'Blocker / Constraint', icon: <AlertTriangle className="w-3 h-3 text-red-500" />, className: 'bg-rose-50 text-rose-700 border-rose-200' };
                case 'next_move':
                  return { label: 'Next Move', icon: <ArrowRightCircle className="w-3 h-3 text-purple-500" />, className: 'bg-purple-50 text-purple-700 border-purple-200' };
                case 'material_update':
                  return { label: 'Material Update', icon: <Package className="w-3 h-3 text-sky-500" />, className: 'bg-sky-50 text-sky-700 border-sky-200' };
                case 'staffing_update':
                case 'hr_update':
                  return { label: 'Staffing / HR Note', icon: <Users2 className="w-3 h-3 text-emerald-600" />, className: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
                default:
                  return { label: 'General', icon: <FileText className="w-3 h-3 text-zinc-500" />, className: 'bg-zinc-100 text-zinc-700 border-zinc-200' };
              }
            };

            const filteredProjects = projectsList.filter((p) => {
              const q = projectSearchQuery.toLowerCase().trim();
              const matchesSearch =
                !q ||
                (p.name || '').toLowerCase().includes(q) ||
                (p.project_name || '').toLowerCase().includes(q) ||
                (p.client_name || '').toLowerCase().includes(q) ||
                (p.project_code || '').toLowerCase().includes(q) ||
                (p.project_owner || '').toLowerCase().includes(q) ||
                (p.company_name || '').toLowerCase().includes(q) ||
                (p.team || '').toLowerCase().includes(q);

              const stageStr = (p.current_stage || '').toLowerCase();
              let matchesStage = true;
              if (projectStageFilter !== 'all') {
                matchesStage = stageStr.includes(projectStageFilter.toLowerCase());
              }

              return matchesSearch && matchesStage;
            });

            const filteredFeedNotes = allProjectNotes.filter((n) => {
              if (notesFeedTypeFilter === 'all') return true;
              if (notesFeedTypeFilter === 'staffing') return n.note_type === 'staffing_update' || n.note_type === 'hr_update';
              return n.note_type === notesFeedTypeFilter;
            });

            const totalProjects = projectsList.length;
            const projectsWithNotes = projectsList.filter((p) => (p.notes_count || 0) > 0).length;
            const activeBlockersCount = projectsList.filter((p) => p.has_blocker).length;
            const hrNotesCount = allProjectNotes.filter((n) => n.department === 'hr' || n.department === 'people').length;

            return (
              <div className="space-y-5 animate-in fade-in duration-150">
                {/* Header & Overview Ribbon */}
                <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-5 shadow-xs space-y-4">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-[#A78D78]/20 pb-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <FolderKanban className="w-4 h-4 text-[#72B0AB]" />
                        <h3 className="font-bold text-sm text-[#053229]">
                          Studio Commissions &amp; Cross-Department Project Notes
                        </h3>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[#053229]/10 text-[#053229] border border-[#053229]/20">
                          HR &amp; People Ops Desk
                        </span>
                      </div>
                      <p className="text-xs text-[#355E58] mt-0.5">
                        Review studio projects, add operational &amp; staffing notes, and track real-time cross-departmental updates across all teams.
                      </p>
                    </div>

                    {/* Sub-view switcher: Directory Grid vs Live Feed */}
                    <div className="flex items-center gap-1.5 bg-[#FAF8F5] p-1 rounded-xl border border-[#A78D78]/20 self-start lg:self-auto">
                      <button
                        type="button"
                        onClick={() => setProjectsSubView('directory')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                          projectsSubView === 'directory'
                            ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
                            : 'text-[#355E58] hover:bg-white'
                        }`}
                      >
                        <Building2 className="w-3.5 h-3.5" />
                        <span>Commissions Directory ({filteredProjects.length})</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setProjectsSubView('feed')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                          projectsSubView === 'feed'
                            ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
                            : 'text-[#355E58] hover:bg-white'
                        }`}
                      >
                        <Radio className="w-3.5 h-3.5 text-emerald-500 animate-pulse" />
                        <span>Live Updates Feed ({allProjectNotes.length})</span>
                      </button>
                    </div>
                  </div>

                  {/* Summary Metric Counters */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3 bg-[#FAF8F5] border border-[#A78D78]/20 rounded-xl space-y-0.5">
                      <span className="text-[10px] font-mono text-[#355E58] uppercase font-bold block">
                        Active Commissions
                      </span>
                      <div className="text-lg font-black text-[#053229]">{totalProjects} Projects</div>
                      <span className="text-[10px] text-[#A78D78] font-mono block">All Studio Stages</span>
                    </div>

                    <div className="p-3 bg-[#FAF8F5] border border-[#A78D78]/20 rounded-xl space-y-0.5">
                      <span className="text-[10px] font-mono text-[#355E58] uppercase font-bold block">
                        Logged Project Notes
                      </span>
                      <div className="text-lg font-black text-[#053229]">{allProjectNotes.length} Notes</div>
                      <span className="text-[10px] text-[#A78D78] font-mono block">{projectsWithNotes} Projects Commented</span>
                    </div>

                    <div className="p-3 bg-[#FAF8F5] border border-[#A78D78]/20 rounded-xl space-y-0.5">
                      <span className="text-[10px] font-mono text-[#355E58] uppercase font-bold block">
                        HR &amp; Staffing Notes
                      </span>
                      <div className="text-lg font-black text-emerald-800">{hrNotesCount} Notes</div>
                      <span className="text-[10px] text-emerald-600 font-mono block">Broadcast by People Ops</span>
                    </div>

                    <div className={`p-3 rounded-xl border space-y-0.5 ${activeBlockersCount > 0 ? 'bg-red-50 border-red-200' : 'bg-[#FAF8F5] border-[#A78D78]/20'}`}>
                      <span className="text-[10px] font-mono text-red-800 uppercase font-bold block flex items-center gap-1">
                        {activeBlockersCount > 0 && <AlertTriangle className="w-3 h-3 text-red-600 animate-pulse" />}
                        Active Blockers
                      </span>
                      <div className={`text-lg font-black ${activeBlockersCount > 0 ? 'text-red-700' : 'text-[#053229]'}`}>
                        {activeBlockersCount} Blockers
                      </div>
                      <span className="text-[10px] text-red-700/80 font-mono block">Flagged Constraints</span>
                    </div>
                  </div>

                  {/* Filter & Search Bar */}
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-1">
                    <div className="relative flex-1 max-w-md">
                      <Search className="w-3.5 h-3.5 text-[#355E58] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        placeholder="Search project name, client, code, manager, or owner..."
                        value={projectSearchQuery}
                        onChange={(e) => setProjectSearchQuery(e.target.value)}
                        className="w-full pl-9 pr-3 py-2 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl text-xs text-[#053229] focus:outline-none focus:ring-1 focus:ring-[#72B0AB]"
                      />
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] font-mono font-bold text-[#355E58] flex items-center gap-1">
                        <Filter className="w-3 h-3 text-[#72B0AB]" /> Stage:
                      </span>
                      <select
                        value={projectStageFilter}
                        onChange={(e) => setProjectStageFilter(e.target.value)}
                        className="px-3 py-2 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] focus:outline-none cursor-pointer"
                      >
                        <option value="all">All Stages ({projectsList.length})</option>
                        <option value="concept">Concept Design</option>
                        <option value="schematic">Schematic Design</option>
                        <option value="development">Design Development</option>
                        <option value="gfc">GFC Release</option>
                        <option value="site">Site Execution / Construction</option>
                        <option value="handover">Handover / Completed</option>
                      </select>

                      {(projectSearchQuery || projectStageFilter !== 'all') && (
                        <button
                          type="button"
                          onClick={() => {
                            setProjectSearchQuery('');
                            setProjectStageFilter('all');
                          }}
                          className="px-2.5 py-1.5 text-xs text-red-600 font-bold hover:underline cursor-pointer"
                        >
                          Clear Filters
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* SUB-VIEW 1: COMMISSIONS DIRECTORY CARDS */}
                {projectsSubView === 'directory' && (
                  <div>
                    {filteredProjects.length === 0 ? (
                      <div className="bg-white border-2 border-dashed border-[#A78D78]/25 rounded-2xl p-12 text-center space-y-3">
                        <FolderKanban className="w-10 h-10 text-zinc-300 mx-auto" />
                        <h4 className="font-bold text-sm text-[#053229]">No Projects Match Filters</h4>
                        <p className="text-xs text-[#355E58] max-w-sm mx-auto">
                          Try adjusting your search query or stage filters to view studio commissions.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setProjectSearchQuery('');
                            setProjectStageFilter('all');
                          }}
                          className="px-4 py-2 bg-[#053229] text-[#E1D4C2] rounded-xl text-xs font-bold cursor-pointer"
                        >
                          Reset Filters
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4.5">
                        {filteredProjects.map((p) => {
                          const pmName = getStaffNameById(p.project_manager_id) || p.project_owner || 'Design Lead';
                          const siteLeadName = getStaffNameById(p.site_lead_id);

                          return (
                            <div
                              key={p.id}
                              className="bg-white border border-[#A78D78]/25 hover:border-[#053229]/40 rounded-2xl p-5 shadow-xs transition-all flex flex-col justify-between space-y-4 group"
                            >
                              <div className="space-y-3">
                                {/* Top Bar */}
                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                  <div className="flex items-center gap-1.5">
                                    <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-[#053229]/10 text-[#053229] border border-[#053229]/20">
                                      {p.project_code || 'PRJ'}
                                    </span>
                                    {getStageBadge(p.current_stage || p.status)}
                                  </div>

                                  <div className="flex items-center gap-1.5">
                                    {p.has_blocker && (
                                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 flex items-center gap-1 animate-pulse">
                                        <AlertTriangle className="w-3 h-3 text-red-500" />
                                        Blocker
                                      </span>
                                    )}
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[#FAF8F5] text-[#355E58] border border-[#A78D78]/20 flex items-center gap-1">
                                      <StickyNote className="w-2.5 h-2.5 text-[#72B0AB]" />
                                      {p.notes_count || 0}
                                    </span>
                                  </div>
                                </div>

                                {/* Project Name & Client */}
                                <div>
                                  <h4 className="font-extrabold text-base text-[#053229] group-hover:text-[#355E58] transition-colors truncate" title={p.name || p.project_name}>
                                    {p.name || p.project_name}
                                  </h4>
                                  <p className="text-xs text-[#355E58] flex items-center gap-1.5 mt-0.5 truncate">
                                    <MapPin className="w-3.5 h-3.5 text-[#72B0AB] shrink-0" />
                                    <span>{p.client_name || p.company_name || 'Private Client'}</span>
                                  </p>
                                </div>

                                {/* Team & Personnel */}
                                <div className="pt-2 border-t border-[#A78D78]/15 space-y-1 text-xs">
                                  <div className="flex items-center justify-between text-[11px]">
                                    <span className="text-[#A78D78] font-mono">Lead Architect:</span>
                                    <span className="font-bold text-[#053229] truncate max-w-[170px]">{pmName}</span>
                                  </div>
                                  {siteLeadName && (
                                    <div className="flex items-center justify-between text-[11px]">
                                      <span className="text-[#A78D78] font-mono">Site Lead:</span>
                                      <span className="font-bold text-[#355E58] truncate max-w-[170px]">{siteLeadName}</span>
                                    </div>
                                  )}
                                  {p.team && (
                                    <div className="flex items-center justify-between text-[11px]">
                                      <span className="text-[#A78D78] font-mono">Team:</span>
                                      <span className="text-[#355E58] truncate max-w-[170px]" title={p.team}>{p.team}</span>
                                    </div>
                                  )}
                                </div>

                                {/* Latest Note Preview Box */}
                                <div className="bg-[#FAF8F5] border border-[#A78D78]/20 rounded-xl p-3 text-xs space-y-1.5">
                                  {p.latest_note ? (
                                    <>
                                      <div className="flex items-center justify-between gap-1 text-[10px]">
                                        <span className={`px-1.5 py-0.2 rounded font-mono font-bold ${getNoteDeptBadge(p.latest_note.department).className}`}>
                                          {getNoteDeptBadge(p.latest_note.department).label}
                                        </span>
                                        <span className="text-[#A78D78] font-mono">
                                          {new Date(p.latest_note.created_at).toLocaleDateString([], { month: 'short', day: 'numeric' })}
                                        </span>
                                      </div>
                                      <p className="text-xs text-[#053229] line-clamp-2 leading-relaxed font-sans italic">
                                        &ldquo;{p.latest_note.content}&rdquo;
                                      </p>
                                      <div className="text-[10px] text-[#A78D78] font-mono text-right">
                                        by {p.latest_note.author_name}
                                      </div>
                                    </>
                                  ) : (
                                    <div className="text-center py-2 text-zinc-400 italic text-[11px]">
                                      No notes logged yet. Click below to add the first HR/staffing remark.
                                    </div>
                                  )}
                                </div>
                              </div>

                              {/* Card Action Buttons */}
                              <div className="pt-2 border-t border-[#A78D78]/15 flex items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedProjectForNotes(p);
                                    setIsProjectNotesModalOpen(true);
                                  }}
                                  className="flex-1 py-2 bg-[#053229] hover:bg-[#074337] active:scale-95 text-[#E1D4C2] rounded-xl text-xs font-bold transition-all shadow-xs flex items-center justify-center gap-1.5 cursor-pointer"
                                >
                                  <MessageSquare className="w-3.5 h-3.5 text-[#72B0AB]" />
                                  <span>View &amp; Add Notes</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedProjectForNotes(p);
                                    setIsProjectNotesModalOpen(true);
                                  }}
                                  className="p-2 border border-[#A78D78]/30 hover:bg-[#FAF8F5] text-[#053229] rounded-xl transition-all cursor-pointer"
                                  title="Add quick note"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* SUB-VIEW 2: LIVE CHRONOLOGICAL FEED OF ALL NOTES */}
                {projectsSubView === 'feed' && (
                  <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-5 shadow-xs space-y-4">
                    {/* Feed Filter Chips */}
                    <div className="flex items-center justify-between gap-2 flex-wrap border-b border-[#A78D78]/15 pb-3">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[11px] font-mono font-bold text-[#355E58] mr-1 flex items-center gap-1">
                          <Filter className="w-3 h-3 text-[#72B0AB]" /> Filter Category:
                        </span>
                        {[
                          { id: 'all', label: `All Notes (${allProjectNotes.length})` },
                          { id: 'staffing', label: `Staffing / HR (${allProjectNotes.filter((n) => n.note_type === 'staffing_update' || n.note_type === 'hr_update').length})` },
                          { id: 'blocker', label: `Blockers (${allProjectNotes.filter((n) => n.note_type === 'blocker').length})` },
                          { id: 'next_move', label: `Next Moves (${allProjectNotes.filter((n) => n.note_type === 'next_move').length})` },
                          { id: 'material_update', label: `Materials (${allProjectNotes.filter((n) => n.note_type === 'material_update').length})` },
                        ].map((chip) => (
                          <button
                            key={chip.id}
                            type="button"
                            onClick={() => setNotesFeedTypeFilter(chip.id)}
                            className={`px-3 py-1 rounded-full text-xs font-bold transition-all cursor-pointer ${
                              notesFeedTypeFilter === chip.id
                                ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
                                : 'bg-[#FAF8F5] text-[#355E58] hover:bg-white border border-[#A78D78]/20'
                            }`}
                          >
                            {chip.label}
                          </button>
                        ))}
                      </div>

                      <span className="text-[10px] font-mono text-[#A78D78] flex items-center gap-1">
                        <Radio className="w-2.5 h-2.5 text-emerald-600 animate-pulse" />
                        Live Cross-Department Feed Active
                      </span>
                    </div>

                    {/* Timeline Feed Stream */}
                    {filteredFeedNotes.length === 0 ? (
                      <div className="py-12 text-center text-zinc-400 italic text-xs">
                        No cross-department notes found matching the selected filter.
                      </div>
                    ) : (
                      <div className="space-y-3.5">
                        {filteredFeedNotes.map((note) => {
                          const deptBadge = getNoteDeptBadge(note.department);
                          const typeBadge = getNoteTypeBadge(note.note_type);
                          const matchedProj = projectsList.find((p) => p.id === note.project_id);

                          return (
                            <div
                              key={note.id}
                              className="bg-[#FAF8F5]/80 hover:bg-white border border-[#A78D78]/20 hover:border-[#72B0AB]/50 rounded-2xl p-4.5 shadow-2xs transition-all space-y-2.5"
                            >
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <div className="flex items-center gap-2 flex-wrap">
                                  {/* Clickable Project Badge */}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (matchedProj) {
                                        setSelectedProjectForNotes(matchedProj);
                                        setIsProjectNotesModalOpen(true);
                                      }
                                    }}
                                    className="px-2.5 py-1 bg-white hover:bg-[#053229] hover:text-[#E1D4C2] border border-[#A78D78]/30 text-[#053229] rounded-lg text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer"
                                    title="Open project notes dossier"
                                  >
                                    <Building2 className="w-3.5 h-3.5 text-[#72B0AB]" />
                                    <span>{note.project_name}</span>
                                    <ExternalLink className="w-2.5 h-2.5 opacity-60" />
                                  </button>

                                  <span className={`text-[10px] font-mono uppercase font-black px-2 py-0.5 rounded-full ${deptBadge.className}`}>
                                    {deptBadge.label}
                                  </span>

                                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full inline-flex items-center gap-1 border ${typeBadge.className}`}>
                                    {typeBadge.icon}
                                    <span>{typeBadge.label}</span>
                                  </span>
                                </div>

                                <div className="text-[11px] font-mono text-[#A78D78] flex items-center gap-1.5">
                                  <span className="font-bold text-[#053229]">{note.author_name}</span>
                                  <span>&bull;</span>
                                  <span>
                                    {new Date(note.created_at).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })} at{' '}
                                    {new Date(note.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                  </span>
                                </div>
                              </div>

                              <p className="text-xs text-[#053229] whitespace-pre-wrap leading-relaxed font-sans bg-white p-3 rounded-xl border border-[#A78D78]/15">
                                {note.content}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })()}
        </>
      )}

      {/* EDIT STAFF MODAL */}
      {isEditStaffModalOpen && editingStaff && (
        <div className="fixed inset-0 z-50 bg-[#053229]/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="bg-white border border-[#A78D78]/30 rounded-3xl w-full max-w-3xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="px-6 py-4 bg-gradient-to-r from-[#053229] to-[#074337] text-[#E1D4C2] flex items-center justify-between shrink-0 border-b border-[#A78D78]/20">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-[#72B0AB]/20 border border-[#72B0AB]/40 text-[#72B0AB]">
                  <Edit2 className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-sm md:text-base text-[#E1D4C2]">
                      Edit Personnel Profile &amp; Records
                    </h3>
                    <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-[#72B0AB]/20 text-[#BCDDDC] border border-[#72B0AB]/30 uppercase">
                      {editingStaff.employee_id || 'STAFF'}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#A78D78]">
                    Modify employee name, department, role, statutory details, banking, addresses &amp; permissions
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsEditStaffModalOpen(false)}
                className="p-1.5 rounded-xl hover:bg-[#355E58]/50 text-[#E1D4C2] transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Navigation Tabs */}
            <div className="flex items-center gap-1 px-4 py-2 bg-[#FAF8F5] border-b border-[#A78D78]/20 overflow-x-auto text-xs shrink-0 font-medium">
              {[
                { id: 'identity', label: '1. Personal & Identity' },
                { id: 'role', label: '2. Role & Terms' },
                { id: 'contact', label: '3. Contact & Address' },
                { id: 'statutory', label: '4. Statutory & Bank' },
                { id: 'leaves', label: '5. Leaves & Rights' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setEditStaffTab(tab.id as any)}
                  className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap transition-all cursor-pointer ${
                    editStaffTab === tab.id
                      ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
                      : 'text-[#355E58] hover:bg-[#053229]/10'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Modal Body Form */}
            <form onSubmit={handleSaveStaff} className="flex-1 overflow-y-auto p-5 md:p-6 space-y-4 text-[#053229]">
              {/* TAB 1: PERSONAL & IDENTITY */}
              {editStaffTab === 'identity' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                        Full Legal Name <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={staffForm.full_name}
                        onChange={(e) => setStaffForm({ ...staffForm, full_name: e.target.value })}
                        placeholder="e.g. Ar. Rohit Sharma"
                        className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none focus:border-[#053229]"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                        Father or Spouse Name
                      </label>
                      <input
                        type="text"
                        value={staffForm.father_or_spouse_name}
                        onChange={(e) => setStaffForm({ ...staffForm, father_or_spouse_name: e.target.value })}
                        placeholder="e.g. Ramesh Sharma"
                        className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none focus:border-[#053229]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                        Corporate Email (Login)
                      </label>
                      <input
                        type="email"
                        disabled
                        value={staffForm.email}
                        className="w-full mt-1 px-3 py-2 border border-[#A78D78]/20 bg-zinc-100 rounded-xl text-xs font-mono font-medium text-zinc-500 cursor-not-allowed"
                        title="Corporate email is mapped to Supabase auth credentials"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                        Personal Email
                      </label>
                      <input
                        type="email"
                        value={staffForm.personal_email}
                        onChange={(e) => setStaffForm({ ...staffForm, personal_email: e.target.value })}
                        placeholder="personal@gmail.com"
                        className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none focus:border-[#053229]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                        Primary Mobile Phone Number
                      </label>
                      <input
                        type="tel"
                        value={staffForm.phone}
                        onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })}
                        placeholder="+91 98765 43210"
                        className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none focus:border-[#053229]"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                        Date of Birth
                      </label>
                      <input
                        type="date"
                        value={staffForm.date_of_birth}
                        onChange={(e) => setStaffForm({ ...staffForm, date_of_birth: e.target.value })}
                        className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] bg-white focus:outline-none focus:border-[#053229]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Blood Group</label>
                      <select
                        value={staffForm.blood_group}
                        onChange={(e) => setStaffForm({ ...staffForm, blood_group: e.target.value })}
                        className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none"
                      >
                        {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((bg) => (
                          <option key={bg} value={bg}>{bg}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Marital Status</label>
                      <select
                        value={staffForm.marital_status}
                        onChange={(e) => setStaffForm({ ...staffForm, marital_status: e.target.value })}
                        className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none"
                      >
                        <option value="single">Single</option>
                        <option value="married">Married</option>
                        <option value="other">Other</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Anniversary Date</label>
                      <input
                        type="date"
                        value={staffForm.anniversary_date}
                        onChange={(e) => setStaffForm({ ...staffForm, anniversary_date: e.target.value })}
                        className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] bg-white focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: ROLE & TERMS */}
              {editStaffTab === 'role' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                        Department Commission <span className="text-red-500">*</span>
                      </label>
                      <select
                        value={staffForm.department}
                        disabled={editingStaff.department === 'super_admin'}
                        onChange={(e) => setStaffForm({ ...staffForm, department: e.target.value })}
                        className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none disabled:bg-zinc-100"
                      >
                        <option value="architecture">Architecture</option>
                        <option value="site_engineering">Civil &amp; Site</option>
                        <option value="procurement">Procurement</option>
                        <option value="hr">People &amp; HR</option>
                        <option value="design">Interior Design</option>
                        <option value="finance">Finance &amp; Accounts</option>
                        <option value="admin">Office Administration</option>
                        <option value="ceo">Executive CEO</option>
                        {editingStaff.department === 'super_admin' && (
                          <option value="super_admin">Root Super Admin</option>
                        )}
                      </select>
                    </div>

                    <div>
                      <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                        Designation / Job Title <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={staffForm.designation}
                        onChange={(e) => setStaffForm({ ...staffForm, designation: e.target.value })}
                        placeholder="e.g. Senior Project Architect"
                        className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none focus:border-[#053229]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                        Role / Focus Specialization
                      </label>
                      <input
                        type="text"
                        value={staffForm.role_title}
                        onChange={(e) => setStaffForm({ ...staffForm, role_title: e.target.value })}
                        placeholder="e.g. GFC Documentation &amp; Facade Detailing"
                        className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                        COA Registration Number (If Architect)
                      </label>
                      <input
                        type="text"
                        value={staffForm.coa_registration_number}
                        onChange={(e) => setStaffForm({ ...staffForm, coa_registration_number: e.target.value })}
                        placeholder="CA/2022/12345"
                        className="w-full mt-1 px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Employment Type</label>
                      <select
                        value={staffForm.employment_type}
                        onChange={(e) => setStaffForm({ ...staffForm, employment_type: e.target.value })}
                        className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none"
                      >
                        <option value="full_time">Full-Time</option>
                        <option value="part_time">Part-Time</option>
                        <option value="contract">Contractual</option>
                        <option value="probation">Probationary</option>
                        <option value="intern">Intern / Trainee</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Work Location</label>
                      <select
                        value={staffForm.work_location}
                        onChange={(e) => setStaffForm({ ...staffForm, work_location: e.target.value })}
                        className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none"
                      >
                        <option value="studio">Studio HQ</option>
                        <option value="site">On-Site</option>
                        <option value="hybrid">Hybrid</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Tenure Status</label>
                      <select
                        value={staffForm.employment_status}
                        onChange={(e) => setStaffForm({ ...staffForm, employment_status: e.target.value })}
                        className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none"
                      >
                        <option value="active">Active</option>
                        <option value="probation">Probation</option>
                        <option value="notice_period">Notice Period</option>
                        <option value="on_leave">Extended Leave</option>
                        <option value="resigned">Resigned / Relieved</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Joining Date</label>
                      <input
                        type="date"
                        value={staffForm.joining_date}
                        onChange={(e) => setStaffForm({ ...staffForm, joining_date: e.target.value })}
                        className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Contract End Date</label>
                      <input
                        type="date"
                        value={staffForm.contract_end_date}
                        onChange={(e) => setStaffForm({ ...staffForm, contract_end_date: e.target.value })}
                        className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] bg-white focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: CONTACT & ADDRESS */}
              {editStaffTab === 'contact' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                        Emergency Contact Name &amp; Relation
                      </label>
                      <input
                        type="text"
                        value={staffForm.emergency_contact_name}
                        onChange={(e) => setStaffForm({ ...staffForm, emergency_contact_name: e.target.value })}
                        placeholder="e.g. Priya Sharma (Spouse)"
                        className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                        Emergency Contact Phone Number
                      </label>
                      <input
                        type="tel"
                        value={staffForm.emergency_contact}
                        onChange={(e) => setStaffForm({ ...staffForm, emergency_contact: e.target.value })}
                        placeholder="+91 99887 76655"
                        className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                      Current Residential Address
                    </label>
                    <textarea
                      rows={2}
                      value={staffForm.current_address}
                      onChange={(e) => setStaffForm({ ...staffForm, current_address: e.target.value })}
                      placeholder="Flat 402, Green Meadows, Seawoods, Navi Mumbai"
                      className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                      Permanent Residential Address
                    </label>
                    <textarea
                      rows={2}
                      value={staffForm.permanent_address}
                      onChange={(e) => setStaffForm({ ...staffForm, permanent_address: e.target.value })}
                      placeholder="Permanent family address"
                      className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {/* TAB 4: STATUTORY & BANK */}
              {editStaffTab === 'statutory' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                        Aadhar Card Number
                      </label>
                      <input
                        type="text"
                        value={staffForm.aadhar_number}
                        onChange={(e) => setStaffForm({ ...staffForm, aadhar_number: e.target.value })}
                        placeholder="12-digit UIDAI number"
                        className="w-full mt-1 px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                        Permanent Account Number (PAN)
                      </label>
                      <input
                        type="text"
                        value={staffForm.pan_number}
                        onChange={(e) => setStaffForm({ ...staffForm, pan_number: e.target.value.toUpperCase() })}
                        placeholder="ABCDE1234F"
                        className="w-full mt-1 px-3 py-2 font-mono uppercase border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                        Bank Name
                      </label>
                      <input
                        type="text"
                        value={staffForm.bank_name}
                        onChange={(e) => setStaffForm({ ...staffForm, bank_name: e.target.value })}
                        placeholder="e.g. HDFC Bank, ICICI Bank"
                        className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                        Bank Account Number
                      </label>
                      <input
                        type="text"
                        value={staffForm.bank_account_number}
                        onChange={(e) => setStaffForm({ ...staffForm, bank_account_number: e.target.value })}
                        placeholder="Salary account number"
                        className="w-full mt-1 px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                        Bank IFSC Code
                      </label>
                      <input
                        type="text"
                        value={staffForm.bank_ifsc_code}
                        onChange={(e) => setStaffForm({ ...staffForm, bank_ifsc_code: e.target.value.toUpperCase() })}
                        placeholder="HDFC0001234"
                        className="w-full mt-1 px-3 py-2 font-mono uppercase border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                        UAN / Provident Fund (PF) No.
                      </label>
                      <input
                        type="text"
                        value={staffForm.uan_pf_number}
                        onChange={(e) => setStaffForm({ ...staffForm, uan_pf_number: e.target.value })}
                        placeholder="100000000000"
                        className="w-full mt-1 px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 5: LEAVES & RIGHTS */}
              {editStaffTab === 'leaves' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                        Allocated Annual Leaves (Per Year)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={staffForm.allocated_leaves_per_year}
                        onChange={(e) => setStaffForm({ ...staffForm, allocated_leaves_per_year: Number(e.target.value) })}
                        className="w-full mt-1 px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                        Leaves Taken So Far
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={staffForm.leaves_taken}
                        onChange={(e) => setStaffForm({ ...staffForm, leaves_taken: Number(e.target.value) })}
                        className="w-full mt-1 px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl bg-[#FAF8F5] border border-[#A78D78]/30 space-y-3">
                    <span className="text-[11px] font-mono uppercase font-bold text-[#053229]">
                      Studio Execution Permissions
                    </span>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <label className="flex items-center gap-2 text-xs font-semibold text-[#053229] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={staffForm.can_approve_budget}
                          onChange={(e) => setStaffForm({ ...staffForm, can_approve_budget: e.target.checked })}
                          className="w-4 h-4 rounded text-[#053229] cursor-pointer"
                        />
                        <span>Can Approve Project Budgets</span>
                      </label>

                      <label className="flex items-center gap-2 text-xs font-semibold text-[#053229] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={staffForm.can_advance_stage}
                          onChange={(e) => setStaffForm({ ...staffForm, can_advance_stage: e.target.checked })}
                          className="w-4 h-4 rounded text-[#053229] cursor-pointer"
                        />
                        <span>Can Advance Project Stages</span>
                      </label>

                      <label className="flex items-center gap-2 text-xs font-semibold text-[#053229] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={staffForm.can_release_gfc}
                          onChange={(e) => setStaffForm({ ...staffForm, can_release_gfc: e.target.checked })}
                          className="w-4 h-4 rounded text-[#053229] cursor-pointer"
                        />
                        <span>Can Authorize GFC Drawings</span>
                      </label>

                      <label className="flex items-center gap-2 text-xs font-semibold text-[#053229] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={staffForm.can_log_blocker}
                          onChange={(e) => setStaffForm({ ...staffForm, can_log_blocker: e.target.checked })}
                          className="w-4 h-4 rounded text-[#053229] cursor-pointer"
                        />
                        <span>Can File Site Defect Snags</span>
                      </label>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="checkbox"
                      id="isActiveToggle"
                      disabled={editingStaff.department === 'super_admin'}
                      checked={staffForm.is_active}
                      onChange={(e) => setStaffForm({ ...staffForm, is_active: e.target.checked })}
                      className="w-4 h-4 rounded text-[#053229] focus:ring-0 cursor-pointer disabled:opacity-50"
                    />
                    <label htmlFor="isActiveToggle" className="text-xs font-bold text-[#053229] cursor-pointer">
                      Active Staff Member in Studio Roster
                    </label>
                  </div>
                </div>
              )}

              {/* Modal Footer Controls */}
              <div className="pt-4 flex items-center justify-between border-t border-[#A78D78]/20 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsEditStaffModalOpen(false)}
                  className="px-4 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#355E58] hover:bg-[#FAF8F5] cursor-pointer"
                >
                  Cancel
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={staffSaving}
                    className="px-6 py-2.5 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50"
                  >
                    {staffSaving && <Loader2 className="w-4 h-4 animate-spin text-[#72B0AB]" />}
                    <span>Save All Changes</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* SCHEDULE MEETING / APPRAISAL MODAL */}
      {isMeetingModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#053229]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#A78D78]/30 rounded-3xl w-full max-w-lg p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#A78D78]/20 pb-3">
              <h3 className="font-bold text-[#053229] text-base">Schedule Appraisal / Review Sync</h3>
              <button onClick={() => setIsMeetingModalOpen(false)} className="text-[#355E58] hover:text-[#053229]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleScheduleMeeting} className="space-y-3.5">
              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Meeting Title</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Q4 Performance Appraisal - Rohan Patil"
                  value={meetingForm.title}
                  onChange={(e) => setMeetingForm({ ...meetingForm, title: e.target.value })}
                  className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Review Category</label>
                  <select
                    value={meetingForm.meeting_type}
                    onChange={(e) => setMeetingForm({ ...meetingForm, meeting_type: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none"
                  >
                    <option value="appraisal">Quarterly Appraisal</option>
                    <option value="interview">Hiring Interview</option>
                    <option value="director_sync">Director Sync</option>
                    <option value="pitch_sync">Client Pitch Review</option>
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Duration (Minutes)</label>
                  <input
                    type="number"
                    min={15}
                    step={15}
                    value={meetingForm.duration_minutes}
                    onChange={(e) => setMeetingForm({ ...meetingForm, duration_minutes: Number(e.target.value) })}
                    className="w-full mt-1 px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Date & Time</label>
                <input
                  type="datetime-local"
                  required
                  value={meetingForm.scheduled_at}
                  onChange={(e) => setMeetingForm({ ...meetingForm, scheduled_at: e.target.value })}
                  className="w-full mt-1 px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs text-[#053229] focus:outline-none"
                />
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Location / Link</label>
                <input
                  type="text"
                  value={meetingForm.location_or_link}
                  onChange={(e) => setMeetingForm({ ...meetingForm, location_or_link: e.target.value })}
                  className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                />
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Review Agenda / Talking Points</label>
                <textarea
                  rows={2}
                  placeholder="Review site milestone delivery, attendance compliance, and compensation review..."
                  value={meetingForm.agenda}
                  onChange={(e) => setMeetingForm({ ...meetingForm, agenda: e.target.value })}
                  className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-[#A78D78]/20">
                <button
                  type="button"
                  onClick={() => setIsMeetingModalOpen(false)}
                  className="px-4 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#355E58] hover:bg-[#FAF8F5] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={meetingSaving}
                  className="px-5 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50"
                >
                  {meetingSaving && <Loader2 className="w-4 h-4 animate-spin text-[#72B0AB]" />}
                  <span>Schedule Review</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* APPLY LEAVE ON BEHALF OF STAFF MODAL */}
      {isLeaveModalOpen && (() => {
        const selectedBalance = getStaffBalance(leaveForm.user_id);
        const isQuotaExceeded = Number(leaveForm.days_count) > selectedBalance.remaining;

        return (
          <div className="fixed inset-0 z-50 bg-[#053229]/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white border border-[#A78D78]/30 rounded-3xl w-full max-w-lg p-6 shadow-2xl space-y-4">
              <div className="flex items-center justify-between border-b border-[#A78D78]/20 pb-3">
                <div className="flex items-center gap-2">
                  <div className="p-2 bg-[#053229] text-[#E1D4C2] rounded-xl">
                    <CalendarDays className="w-5 h-5 text-[#72B0AB]" />
                  </div>
                  <div>
                    <h3 className="font-bold text-[#053229] text-base">Apply Leave on Behalf of Staff</h3>
                    <p className="text-[11px] text-[#355E58]">Governance record logged by HR</p>
                  </div>
                </div>
                <button onClick={() => setIsLeaveModalOpen(false)} className="text-[#355E58] hover:text-[#053229]">
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Staff Quota Context Card */}
              {leaveForm.user_id && (
                <div className="bg-[#FAF8F5] border border-[#A78D78]/25 rounded-2xl p-3 flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-mono uppercase font-bold text-[#355E58] block">
                      Staff Member Available Quota
                    </span>
                    <div className="text-lg font-black text-[#053229]">
                      {selectedBalance.remaining} <span className="text-xs font-semibold text-[#355E58]">Days Remaining</span>
                    </div>
                  </div>
                  <div className="text-right text-[11px] font-mono text-[#A78D78]">
                    <div>Allocated: {selectedBalance.allocated}</div>
                    <div>Utilized: {selectedBalance.taken}</div>
                  </div>
                </div>
              )}

              <form onSubmit={handleLogLeave} className="space-y-3.5">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Select Staff Member</label>
                  <select
                    value={leaveForm.user_id}
                    onChange={(e) => setLeaveForm({ ...leaveForm, user_id: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] bg-white focus:outline-none"
                  >
                    {staffList.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.full_name} ({s.department.replace('_', ' ')})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Leave Category</label>
                  <select
                    value={leaveForm.leave_type}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val.startsWith('Half Day')) {
                        setLeaveForm((prev) => ({
                          ...prev,
                          leave_type: val,
                          end_date: prev.start_date,
                          days_count: 0.5,
                        }));
                      } else {
                        const s = new Date(leaveForm.start_date);
                        const en = new Date(leaveForm.end_date);
                        const days = Math.max(1, Math.ceil((en.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1);
                        setLeaveForm((prev) => ({
                          ...prev,
                          leave_type: val,
                          days_count: days,
                        }));
                      }
                    }}
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none"
                  >
                    <option value="Casual Leave">Casual Leave</option>
                    <option value="Half Day (First Half)">Half Day (First Half &bull; 0.5d)</option>
                    <option value="Half Day (Second Half)">Half Day (Second Half &bull; 0.5d)</option>
                    <option value="Sick Leave">Sick Leave</option>
                    <option value="Compensatory Off">Compensatory Off</option>
                    <option value="Bereavement Leave">Bereavement Leave</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Start Date</label>
                    <input
                      type="date"
                      required
                      value={leaveForm.start_date}
                      onChange={(e) => {
                        const nextStart = e.target.value;
                        if (leaveForm.leave_type.startsWith('Half Day')) {
                          setLeaveForm((prev) => ({
                            ...prev,
                            start_date: nextStart,
                            end_date: nextStart,
                            days_count: 0.5,
                          }));
                        } else {
                          const nextEnd = new Date(leaveForm.end_date) < new Date(nextStart) ? nextStart : leaveForm.end_date;
                          const s = new Date(nextStart);
                          const en = new Date(nextEnd);
                          const days = Math.max(1, Math.ceil((en.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1);
                          setLeaveForm((prev) => ({
                            ...prev,
                            start_date: nextStart,
                            end_date: nextEnd,
                            days_count: days,
                          }));
                        }
                      }}
                      className="w-full mt-1 px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs text-[#053229] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">End Date</label>
                    <input
                      type="date"
                      required
                      disabled={leaveForm.leave_type.startsWith('Half Day')}
                      min={leaveForm.start_date}
                      value={leaveForm.leave_type.startsWith('Half Day') ? leaveForm.start_date : leaveForm.end_date}
                      onChange={(e) => {
                        if (leaveForm.leave_type.startsWith('Half Day')) return;
                        const nextEnd = e.target.value;
                        const s = new Date(leaveForm.start_date);
                        const en = new Date(nextEnd);
                        const days = Math.max(1, Math.ceil((en.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1);
                        setLeaveForm((prev) => ({
                          ...prev,
                          end_date: nextEnd,
                          days_count: days,
                        }));
                      }}
                      className={`w-full mt-1 px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs text-[#053229] focus:outline-none ${
                        leaveForm.leave_type.startsWith('Half Day') ? 'bg-zinc-100 opacity-75 cursor-not-allowed' : ''
                      }`}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Total Days Count</label>
                    {isQuotaExceeded && (
                      <span className="text-[10px] font-bold text-red-600 flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3 text-red-500" /> Exceeds available quota ({selectedBalance.remaining}d left)
                      </span>
                    )}
                  </div>
                  <input
                    type="number"
                    min={0.5}
                    step={0.5}
                    readOnly={leaveForm.leave_type.startsWith('Half Day')}
                    required
                    value={leaveForm.days_count}
                    onChange={(e) => setLeaveForm({ ...leaveForm, days_count: Number(e.target.value) })}
                    className={`w-full mt-1 px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] focus:outline-none ${
                      leaveForm.leave_type.startsWith('Half Day') ? 'bg-amber-50/60 cursor-not-allowed text-amber-900' : ''
                    }`}
                  />
                </div>

                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Reason / Justification</label>
                  <textarea
                    rows={2}
                    required
                    placeholder="Personal family commitment / medical leave / project handover notes..."
                    value={leaveForm.reason}
                    onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                  />
                </div>

                <div className="pt-3 flex items-center justify-end gap-2 border-t border-[#A78D78]/20">
                  <button
                    type="button"
                    onClick={() => setIsLeaveModalOpen(false)}
                    className="px-4 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#355E58] hover:bg-[#FAF8F5] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={leaveSaving}
                    className="px-5 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50"
                  >
                    {leaveSaving && <Loader2 className="w-4 h-4 animate-spin text-[#72B0AB]" />}
                    <span>Submit Leave Application</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* LEAVE DETAILS & COMPREHENSIVE DOSSIER MODAL (Double-Click Trigger) */}
      <LeaveDetailsModal
        isOpen={isLeaveDetailsModalOpen}
        leave={selectedLeaveForModal}
        onClose={() => {
          setIsLeaveDetailsModalOpen(false);
          setSelectedLeaveForModal(null);
          loadHRData();
        }}
        onDecisionMade={() => {
          setIsLeaveDetailsModalOpen(false);
          setSelectedLeaveForModal(null);
          loadHRData();
        }}
        onLeaveDeleted={() => {
          setIsLeaveDetailsModalOpen(false);
          setSelectedLeaveForModal(null);
          loadHRData();
        }}
      />

      {/* ONBOARD NEW EMPLOYEE MODAL */}
      <AddEmployeeModal
        isOpen={isAddStaffModalOpen}
        onClose={() => setIsAddStaffModalOpen(false)}
        onEmployeeAdded={() => loadHRData()}
      />

      {/* EMPLOYEE DOSSIER MODAL (Double-Click Trigger) */}
      <EmployeeDossierModal
        isOpen={isDossierModalOpen}
        employee={selectedStaffForDossier}
        onClose={() => {
          setIsDossierModalOpen(false);
          setSelectedStaffForDossier(null);
        }}
        onEdit={(emp) => {
          setIsDossierModalOpen(false);
          const found = staffList.find((s) => s.id === emp.id);
          if (found) handleOpenEditStaff(found);
        }}
        onRemove={(emp) => {
          setIsDossierModalOpen(false);
          const found = staffList.find((s) => s.id === emp.id);
          if (found) {
            if ((found.department || '').toLowerCase().trim() === 'super_admin' || found.email === 'superadmin@archemist.com') {
              studioToast.error('Protected Account', 'Root Super Admin is permanently protected and cannot be removed or offboarded.');
              return;
            }
            setSelectedStaffForRemoval(found);
            setIsRemoveModalOpen(true);
          }
        }}
      />

      {/* REMOVE / OFFBOARD EMPLOYEE MODAL */}
      <RemoveEmployeeModal
        isOpen={isRemoveModalOpen}
        employee={selectedStaffForRemoval}
        onClose={() => {
          setIsRemoveModalOpen(false);
          setSelectedStaffForRemoval(null);
        }}
        onEmployeeRemoved={() => {
          setIsRemoveModalOpen(false);
          setSelectedStaffForRemoval(null);
          loadHRData();
        }}
      />

      <DailyTasksModal
        isOpen={isDailyTasksOpen}
        onClose={() => setIsDailyTasksOpen(false)}
        userName={user?.full_name || 'HR Lead'}
        department="hr"
        userId={user?.id || ''}
      />

      {/* Cross-Departmental Real-time Project Notes Modal (HR Broadcasting) */}
      <ProjectNotesModal
        isOpen={isProjectNotesModalOpen}
        onClose={() => {
          setIsProjectNotesModalOpen(false);
          setSelectedProjectForNotes(null);
          loadHRData();
        }}
        project={selectedProjectForNotes}
        currentDepartment="hr"
      />
    </div>
  );
}