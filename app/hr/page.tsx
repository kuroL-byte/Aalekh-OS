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
  ShieldAlert,
  Plus,
  X,
  Loader2,
  Mail,
  MapPin,
  CalendarDays
} from 'lucide-react';

interface StaffProfile {
  id: string;
  email: string;
  full_name: string;
  department: string;
  designation?: string;
  role_title?: string;
  employment_type?: string;
  work_location?: string;
  coa_registration_number?: string;
  is_active: boolean;
  allocated_leaves_per_year: number;
  leaves_taken: number;
}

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
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
  staff?: {
    full_name: string;
    department: string;
    designation: string;
  };
}

export default function PeopleAndHRHub() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const supabase = createClient();

  const [activeTab, setActiveTab] = useState<'directory' | 'leaves' | 'meetings'>('directory');
  const [staffList, setStaffList] = useState<StaffProfile[]>([]);
  const [meetings, setMeetings] = useState<ExecutiveMeeting[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequest[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDept, setSelectedDept] = useState('all');

  // Staff Edit Modal
  const [isEditStaffModalOpen, setIsEditStaffModalOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffProfile | null>(null);
  const [staffSaving, setStaffSaving] = useState(false);
  const [staffForm, setStaffForm] = useState({
    designation: '',
    role_title: '',
    work_location: 'studio',
    employment_type: 'full_time',
    coa_registration_number: '',
    allocated_leaves_per_year: 18,
    is_active: true,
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

  // Strict Department Route Guard: Only CEO and HR are permitted
  useEffect(() => {
    if (!authLoading) {
      if (!user) {
        window.location.href = '/login';
        return;
      }
      const dept = (user.department || '').toLowerCase().trim();
      if (dept !== 'hr' && dept !== 'ceo') {
        studioToast.error('Access Restricted', 'HR Governance is restricted to HR & CEO.');
        router.replace(getDepartmentHome(dept));
      }
    }
  }, [user, authLoading, router]);

  useEffect(() => {
    if (user && (user.department === 'hr' || user.department === 'ceo')) {
      loadHRData();
    }
  }, [user]);

  async function loadHRData() {
    setLoading(true);

    const [staffRes, meetingsRes, leavesRes] = await Promise.all([
      supabase.from('user_profiles').select('*').order('full_name', { ascending: true }),
      supabase.from('executive_meetings').select('*').order('scheduled_at', { ascending: false }),
      supabase
        .from('leave_requests')
        .select(`
          id, user_id, leave_type, start_date, end_date, days_count, reason, status, created_at,
          staff:user_profiles(full_name, department, designation)
        `)
        .order('created_at', { ascending: false }),
    ]);

    if (staffRes.data) {
      setStaffList(staffRes.data as StaffProfile[]);
      if (staffRes.data.length > 0 && !leaveForm.user_id) {
        setLeaveForm((prev) => ({ ...prev, user_id: staffRes.data[0].id }));
      }
    }
    if (meetingsRes.data) setMeetings(meetingsRes.data as ExecutiveMeeting[]);
    if (leavesRes.data) setLeaveRequests(leavesRes.data as unknown as LeaveRequest[]);

    setLoading(false);
  }

  // --- STAFF EDIT HANDLERS ---
  const handleOpenEditStaff = (staff: StaffProfile) => {
    setEditingStaff(staff);
    setStaffForm({
      designation: staff.designation || '',
      role_title: staff.role_title || '',
      work_location: staff.work_location || 'studio',
      employment_type: staff.employment_type || 'full_time',
      coa_registration_number: staff.coa_registration_number || '',
      allocated_leaves_per_year: staff.allocated_leaves_per_year || 18,
      is_active: staff.is_active,
    });
    setIsEditStaffModalOpen(true);
  };

  const handleSaveStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStaff) return;
    setStaffSaving(true);

    try {
      const { error } = await supabase
        .from('user_profiles')
        .update({
          designation: staffForm.designation.trim() || null,
          role_title: staffForm.role_title.trim() || null,
          work_location: staffForm.work_location,
          employment_type: staffForm.employment_type,
          coa_registration_number: staffForm.coa_registration_number.trim() || null,
          allocated_leaves_per_year: Number(staffForm.allocated_leaves_per_year),
          is_active: staffForm.is_active,
        })
        .eq('id', editingStaff.id);

      if (error) throw error;

      studioToast.success('Staff Profile Updated', `Records updated for ${editingStaff.full_name}`);
      setIsEditStaffModalOpen(false);
      loadHRData();
    } catch (err: unknown) {
      studioToast.error('Update Failed', err instanceof Error ? err.message : 'Database error');
    } finally {
      setStaffSaving(false);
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
 // Inside app/hr/page.tsx, replace handleLeaveDecision:
  const handleLeaveDecision = async (leaveId: string, userId: string, daysCount: number, decision: 'approved' | 'rejected') => {
    try {
      // 1. Update the leave request record
      const { error: leaveErr } = await supabase
        .from('leave_requests')
        .update({ 
          status: decision, 
          reviewed_by: user?.id || null 
        })
        .eq('id', leaveId);

      if (leaveErr) throw leaveErr;

      // 2. If approved, immediately deduct leave days from the employee's balance in user_profiles
      if (decision === 'approved') {
        const staff = staffList.find((s) => s.id === userId);
        const currentTaken = staff?.leaves_taken || 0;
        const newTaken = currentTaken + Number(daysCount);

        const { error: profileErr } = await supabase
          .from('user_profiles')
          .update({ leaves_taken: newTaken })
          .eq('id', userId);

        if (profileErr) throw profileErr;

        // Update local state immediately
        setStaffList((prev) =>
          prev.map((s) => (s.id === userId ? { ...s, leaves_taken: newTaken } : s))
        );

        studioToast.success(
          'Leave Approved & Quota Deducted',
          `Deducted ${daysCount} ${daysCount === 1 ? 'day' : 'days'} from ${staff?.full_name || 'Staff'}'s annual quota.`
        );
      } else {
        studioToast.info('Leave Application Rejected', 'No days deducted from employee balance.');
      }

      // Refresh leave requests list
      loadHRData();
    } catch (err: unknown) {
      const msg = (err as { message?: string })?.message || 'Database error processing leave';
      studioToast.error('Action Failed', msg);
    }
  };

  const handleLogLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leaveForm.user_id) return;
    setLeaveSaving(true);

    try {
      const { error } = await supabase.from('leave_requests').insert({
        user_id: leaveForm.user_id,
        leave_type: leaveForm.leave_type,
        start_date: leaveForm.start_date,
        end_date: leaveForm.end_date,
        days_count: Number(leaveForm.days_count),
        reason: leaveForm.reason.trim(),
        status: 'pending',
      });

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
  if (userDept !== 'hr' && userDept !== 'ceo') {
    return null;
  }

  const filteredStaff = staffList.filter((s) => {
    const matchesSearch =
      s.full_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.email?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.designation?.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesDept = selectedDept === 'all' || s.department === selectedDept;
    return matchesSearch && matchesDept;
  });

  const pendingLeaves = leaveRequests.filter((l) => l.status === 'pending');

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#053229] p-4 md:p-6 space-y-6 font-sans selection:bg-[#A78D78] selection:text-white">
      
      {/* Header Banner */}
      <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="p-3 bg-[#053229] text-[#E1D4C2] rounded-xl shadow-md">
            <Users2 className="w-7 h-7 text-[#72B0AB]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider bg-[#053229] text-[#E1D4C2] px-2 py-0.5 rounded">
                People & Culture
              </span>
              <span className="text-xs text-[#355E58] font-mono">
                {user.department === 'ceo' ? 'Executive Director View' : 'HR Governance'}
              </span>
            </div>
            <h1 className="text-xl md:text-2xl font-black tracking-tight text-[#053229] mt-0.5">
              Staff Governance, Attendance & Appraisals
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start md:self-auto">
          {activeTab === 'meetings' && (
            <button
              onClick={() => setIsMeetingModalOpen(true)}
              className="px-4 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] border border-[#A78D78]/30 rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4 text-[#72B0AB]" /> Schedule Review / Sync
            </button>
          )}

          {activeTab === 'leaves' && (
            <button
              onClick={() => setIsLeaveModalOpen(true)}
              className="px-4 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] border border-[#A78D78]/30 rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4 text-[#72B0AB]" /> Apply Leave for Staff
            </button>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-4 shadow-xs">
          <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#355E58]">Total Studio Staff</span>
          <div className="text-2xl font-black text-[#053229] mt-1">{staffList.length} Members</div>
          <p className="text-[11px] text-[#A78D78] mt-0.5 font-mono">Across 5 departments</p>
        </div>

        <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-4 shadow-xs">
          <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#355E58]">Active Personnel</span>
          <div className="text-2xl font-black text-emerald-800 mt-1">
            {staffList.filter((s) => s.is_active).length} Active
          </div>
          <p className="text-[11px] text-[#A78D78] mt-0.5 font-mono">Studio, site & hybrid</p>
        </div>

        <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-4 shadow-xs">
          <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#FE9179]">Pending Leave Requests</span>
          <div className="text-2xl font-black text-[#053229] mt-1">
            {pendingLeaves.length} <span className="text-xs font-bold text-[#FE9179]">Awaiting Signoff</span>
          </div>
          <p className="text-[11px] text-[#355E58] mt-0.5">Leave governance ledger</p>
        </div>

        <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-4 shadow-xs">
          <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#355E58]">Scheduled Syncs</span>
          <div className="text-2xl font-black text-[#053229] mt-1">
            {meetings.filter((m) => m.status === 'scheduled').length} Upcoming
          </div>
          <p className="text-[11px] text-[#A78D78] mt-0.5 font-mono">Appraisals & interviews</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-[#A78D78]/30 pb-3">
        <button
          onClick={() => setActiveTab('directory')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
            activeTab === 'directory'
              ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
              : 'bg-white border border-[#A78D78]/30 text-[#355E58] hover:bg-[#FAF8F5]'
          }`}
        >
          <Users2 className="w-3.5 h-3.5" />
          <span>Staff Directory ({staffList.length})</span>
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
          onClick={() => setActiveTab('meetings')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
            activeTab === 'meetings'
              ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
              : 'bg-white border border-[#A78D78]/30 text-[#355E58] hover:bg-[#FAF8F5]'
          }`}
        >
          <Calendar className="w-3.5 h-3.5" />
          <span>Appraisals & Reviews ({meetings.length})</span>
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
            <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-5 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
                <div className="relative w-full sm:w-80">
                  <Search className="w-3.5 h-3.5 text-[#355E58] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search name, designation, or email..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-3 py-1.5 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl text-xs text-[#053229] focus:outline-none focus:ring-1 focus:ring-[#72B0AB]"
                  />
                </div>

                <select
                  value={selectedDept}
                  onChange={(e) => setSelectedDept(e.target.value)}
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

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-[#FAF8F5] border-b border-[#A78D78]/20 text-[#355E58] font-mono uppercase text-[10px] tracking-wider">
                    <tr>
                      <th className="py-3 px-4">Staff Member</th>
                      <th className="py-3 px-4">Department</th>
                      <th className="py-3 px-4">Designation & Role</th>
                      <th className="py-3 px-4">Work Location</th>
                      <th className="py-3 px-4">COA Reg. No</th>
                      <th className="py-3 px-4 text-center">Leave Balance</th>
                      <th className="py-3 px-4 text-center">Status</th>
                      <th className="py-3 px-4 text-right">Edit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#A78D78]/15">
                    {filteredStaff.map((staff) => {
                      const balance = (staff.allocated_leaves_per_year || 18) - (staff.leaves_taken || 0);

                      return (
                        <tr key={staff.id} className="hover:bg-[#FAF8F5] transition-colors">
                          <td className="py-3 px-4">
                            <div className="font-bold text-[#053229] text-sm">{staff.full_name}</div>
                            <div className="text-[11px] font-mono text-[#355E58] flex items-center gap-1">
                              <Mail className="w-3 h-3 text-[#A78D78]" /> {staff.email}
                            </div>
                          </td>

                          <td className="py-3 px-4">
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-[#053229] text-[#E1D4C2]">
                              {staff.department.replace('_', ' ')}
                            </span>
                          </td>

                          <td className="py-3 px-4">
                            <div className="font-semibold text-[#053229]">{staff.designation || 'Staff Associate'}</div>
                            <div className="text-[10px] text-[#A78D78] line-clamp-1">{staff.role_title}</div>
                          </td>

                          <td className="py-3 px-4 capitalize font-semibold text-[#355E58]">
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3 h-3 text-[#A78D78]" /> {staff.work_location || 'Studio'}
                            </span>
                          </td>

                          <td className="py-3 px-4 font-mono text-[11px] text-[#355E58]">
                            {staff.coa_registration_number || <span className="text-[#A78D78]/50">—</span>}
                          </td>

                          <td className="py-3 px-4 text-center font-mono text-[11px]">
                            <span className="font-bold text-[#053229]">{balance}</span>
                            <span className="text-[#A78D78]"> / {staff.allocated_leaves_per_year || 18}</span>
                          </td>

                          <td className="py-3 px-4 text-center">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                staff.is_active
                                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                  : 'bg-zinc-100 text-zinc-500'
                              }`}
                            >
                              {staff.is_active ? 'Active' : 'Inactive'}
                            </span>
                          </td>

                          <td className="py-3 px-4 text-right">
                            <button
                              onClick={() => handleOpenEditStaff(staff)}
                              className="p-1.5 rounded-lg hover:bg-zinc-100 text-[#355E58] hover:text-[#053229] transition-colors cursor-pointer"
                              title="Edit Profile"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 2: LEAVE GOVERNANCE */}
          {activeTab === 'leaves' && (
            <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between border-b border-[#A78D78]/20 pb-3">
                <h3 className="font-bold text-sm text-[#053229]">Staff Leave Applications Ledger</h3>
                <span className="text-xs font-mono font-bold text-[#FE9179]">
                  {pendingLeaves.length} Pending Approval
                </span>
              </div>

              {leaveRequests.length === 0 ? (
                <div className="py-16 text-center text-xs text-[#355E58] border border-dashed border-[#A78D78]/30 rounded-xl">
                  No leave requests recorded yet. Click &quot;Apply Leave for Staff&quot; to log entries.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-[#FAF8F5] border-b border-[#A78D78]/20 text-[#355E58] font-mono uppercase text-[10px] tracking-wider">
                      <tr>
                        <th className="py-3 px-4">Staff Member</th>
                        <th className="py-3 px-4">Leave Type</th>
                        <th className="py-3 px-4">Date Range</th>
                        <th className="py-3 px-4">Days</th>
                        <th className="py-3 px-4">Reason / Notes</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Decision</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#A78D78]/15">
                      {leaveRequests.map((req) => (
                        <tr key={req.id} className="hover:bg-[#FAF8F5] transition-colors">
                          <td className="py-3 px-4">
                            <div className="font-bold text-[#053229]">{req.staff?.full_name || 'Staff Member'}</div>
                            <div className="text-[10px] font-mono text-[#355E58]">{req.staff?.department}</div>
                          </td>

                          <td className="py-3 px-4 font-semibold text-[#053229]">{req.leave_type}</td>

                          <td className="py-3 px-4 font-mono text-[11px] text-[#355E58]">
                            {req.start_date} &rarr; {req.end_date}
                          </td>

                          <td className="py-3 px-4 font-mono font-bold text-[#053229]">
                            {req.days_count} {req.days_count === 1 ? 'day' : 'days'}
                          </td>

                          <td className="py-3 px-4 text-[#355E58] max-w-xs">{req.reason}</td>

                          <td className="py-3 px-4">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                req.status === 'approved'
                                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                  : req.status === 'rejected'
                                  ? 'bg-red-50 text-red-800 border border-red-200'
                                  : 'bg-amber-50 text-amber-800 border border-amber-200'
                              }`}
                            >
                              {req.status}
                            </span>
                          </td>

                          <td className="py-3 px-4 text-right">
                            {req.status === 'pending' ? (
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  onClick={() => handleLeaveDecision(req.id, req.user_id, req.days_count, 'rejected')}
                                  className="px-2.5 py-1 text-xs font-bold text-red-600 hover:bg-red-50 rounded-lg border border-red-200 cursor-pointer"
                                >
                                  Reject
                                </button>
                                <button
                                  onClick={() => handleLeaveDecision(req.id, req.user_id, req.days_count, 'approved')}
                                  className="px-3 py-1 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-lg text-xs font-bold shadow-xs cursor-pointer"
                                >
                                  Approve
                                </button>
                              </div>
                            ) : (
                              <span className="text-[#A78D78] font-mono text-[11px]">Decided</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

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
        </>
      )}

      {/* EDIT STAFF MODAL */}
      {isEditStaffModalOpen && editingStaff && (
        <div className="fixed inset-0 z-50 bg-[#053229]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#A78D78]/30 rounded-3xl w-full max-w-lg p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#A78D78]/20 pb-3">
              <div>
                <span className="text-[10px] font-mono font-bold uppercase text-[#355E58]">Staff Record</span>
                <h3 className="font-bold text-[#053229] text-base">{editingStaff.full_name}</h3>
              </div>
              <button onClick={() => setIsEditStaffModalOpen(false)} className="text-[#355E58] hover:text-[#053229]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveStaff} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Designation</label>
                  <input
                    type="text"
                    placeholder="Senior Project Architect"
                    value={staffForm.designation}
                    onChange={(e) => setStaffForm({ ...staffForm, designation: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Work Location</label>
                  <select
                    value={staffForm.work_location}
                    onChange={(e) => setStaffForm({ ...staffForm, work_location: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none"
                  >
                    <option value="studio">Studio</option>
                    <option value="site">On-Site</option>
                    <option value="hybrid">Hybrid</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Role / Focus Title</label>
                <input
                  type="text"
                  placeholder="GFC Documentation & Design Concepts"
                  value={staffForm.role_title}
                  onChange={(e) => setStaffForm({ ...staffForm, role_title: e.target.value })}
                  className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">COA Reg. No. (If Arch)</label>
                  <input
                    type="text"
                    placeholder="CA/2021/44120"
                    value={staffForm.coa_registration_number}
                    onChange={(e) => setStaffForm({ ...staffForm, coa_registration_number: e.target.value })}
                    className="w-full mt-1 px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Allocated Leaves / Year</label>
                  <input
                    type="number"
                    min={0}
                    value={staffForm.allocated_leaves_per_year}
                    onChange={(e) => setStaffForm({ ...staffForm, allocated_leaves_per_year: Number(e.target.value) })}
                    className="w-full mt-1 px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="isActiveToggle"
                  checked={staffForm.is_active}
                  onChange={(e) => setStaffForm({ ...staffForm, is_active: e.target.checked })}
                  className="w-4 h-4 rounded text-[#053229] focus:ring-0 cursor-pointer"
                />
                <label htmlFor="isActiveToggle" className="text-xs font-bold text-[#053229] cursor-pointer">
                  Active Staff Member
                </label>
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-[#A78D78]/20">
                <button
                  type="button"
                  onClick={() => setIsEditStaffModalOpen(false)}
                  className="px-4 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#355E58] hover:bg-[#FAF8F5] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={staffSaving}
                  className="px-5 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50"
                >
                  {staffSaving && <Loader2 className="w-4 h-4 animate-spin text-[#72B0AB]" />}
                  <span>Save Profile</span>
                </button>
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

      {/* APPLY LEAVE MODAL */}
      {isLeaveModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#053229]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#A78D78]/30 rounded-3xl w-full max-w-lg p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#A78D78]/20 pb-3">
              <h3 className="font-bold text-[#053229] text-base">Apply Leave on Behalf of Staff</h3>
              <button onClick={() => setIsLeaveModalOpen(false)} className="text-[#355E58] hover:text-[#053229]">
                <X className="w-5 h-5" />
              </button>
            </div>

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
                      {s.full_name} ({s.department})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Leave Category</label>
                <select
                  value={leaveForm.leave_type}
                  onChange={(e) => setLeaveForm({ ...leaveForm, leave_type: e.target.value })}
                  className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none"
                >
                  <option value="Casual Leave">Casual Leave</option>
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
                    onChange={(e) => setLeaveForm({ ...leaveForm, start_date: e.target.value })}
                    className="w-full mt-1 px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs text-[#053229] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">End Date</label>
                  <input
                    type="date"
                    required
                    value={leaveForm.end_date}
                    onChange={(e) => setLeaveForm({ ...leaveForm, end_date: e.target.value })}
                    className="w-full mt-1 px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs text-[#053229] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Total Days Count</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={leaveForm.days_count}
                  onChange={(e) => setLeaveForm({ ...leaveForm, days_count: Number(e.target.value) })}
                  className="w-full mt-1 px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] focus:outline-none"
                />
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Reason / Justification</label>
                <textarea
                  rows={2}
                  required
                  placeholder="Personal family commitment / medical leave..."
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
                  <span>Submit Leave</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}