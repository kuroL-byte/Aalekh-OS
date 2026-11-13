'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createClient } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';
import { studioToast } from '@/lib/toast';
import {
  formatMilestonesAsBullets,
  formatShortDate,
  MilestoneActivityLog,
  normalizeLegacyNextSteps,
  ProjectMeetingItem,
  ProjectMilestoneItem,
  TaggedColleague,
} from '@/lib/projectMilestones';
import { getStudioTodayDateStr } from '@/lib/leaveWorkflow';
import { dispatchCeoUpdate } from '@/lib/ceoNotifications';
import {
  X,
  Building2,
  Calendar,
  User,
  Shield,
  Clock,
  Sparkles,
  FileText,
  StickyNote,
  ListTodo,
  Users2,
  Layers,
  Save,
  Trash2,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Lock,
  Unlock,
  Plus,
  Compass,
  DollarSign,
  Check,
  AtSign,
  Bell,
  History
} from 'lucide-react';

export interface PipelineProjectData {
  id: string;
  company_name: string;
  project_name: string;
  referred_by: string;
  probability: string;
  priority: string;
  status: string;
  typology: string;
  ticket_size: number;
  project_owner: string;
  team: string;
  team_value: number;
  sr_no?: string;
  created_at?: string;
  updated_at?: string;
}

export interface UserProfileOption {
  id: string;
  full_name: string;
  email: string;
  department: string;
  designation?: string;
}

interface ProjectDetailsModalProps {
  project: PipelineProjectData | null;
  isOpen: boolean;
  onClose: () => void;
  onProjectUpdated: (updatedProject: PipelineProjectData) => void;
  onProjectDeleted?: (projectId: string) => void;
  hideValuation?: boolean;
}

export default function ProjectDetailsModal({
  project,
  isOpen,
  onClose,
  onProjectUpdated,
  onProjectDeleted,
  hideValuation = false,
}: ProjectDetailsModalProps) {
  const { user } = useAuth();
  const supabase = createClient();

  const [activeTab, setActiveTab] = useState<'details' | 'scope' | 'intelligence' | 'permissions'>('details');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [teamProfiles, setTeamProfiles] = useState<UserProfileOption[]>([]);

  // Core Form Fields
  const [formData, setFormData] = useState<PipelineProjectData>({
    id: '',
    company_name: '',
    project_name: '',
    referred_by: '',
    probability: 'Medium',
    priority: 'Important',
    status: 'WIP',
    typology: 'Turnkey',
    ticket_size: 0,
    project_owner: '',
    team: '',
    team_value: 0,
    sr_no: '',
  });

  // Extended Details State
  const [principalArchitect, setPrincipalArchitect] = useState('');
  const [teamMembers, setTeamMembers] = useState<string[]>([]);
  const [newMemberInput, setNewMemberInput] = useState('');
  const [description, setDescription] = useState('');
  const [notes, setNotes] = useState('');
  const [nextSteps, setNextSteps] = useState('');
  const [milestones, setMilestones] = useState<ProjectMilestoneItem[]>([]);
  const [milestoneLogs, setMilestoneLogs] = useState<MilestoneActivityLog[]>([]);
  const [scheduledMeetings, setScheduledMeetings] = useState<ProjectMeetingItem[]>([]);
  const [meetingNotes, setMeetingNotes] = useState('');

  // Milestone Composer & '@' Mention Autocomplete State
  const [newMilestoneText, setNewMilestoneText] = useState('');
  const [newMilestoneReviewDate, setNewMilestoneReviewDate] = useState('');
  const [draftTaggedUsers, setDraftTaggedUsers] = useState<TaggedColleague[]>([]);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionAnchorIdx, setMentionAnchorIdx] = useState<number>(-1);
  const [activeMentionIndex, setActiveMentionIndex] = useState<number>(0);
  const [savingMilestone, setSavingMilestone] = useState(false);
  const milestoneInputRef = useRef<HTMLInputElement>(null);

  // Quick Meeting Scheduler State
  const [newMeetingTitle, setNewMeetingTitle] = useState('');
  const [newMeetingDate, setNewMeetingDate] = useState('');
  const [newMeetingTime, setNewMeetingTime] = useState('');

  const [permissions, setPermissions] = useState<{
    can_edit_users: string[];
    can_view_users: string[];
  }>({
    can_edit_users: [],
    can_view_users: [],
  });

  // Determine permissions
  const userDept = (user?.department || '').toLowerCase().trim();
  const isCEO = userDept === 'ceo' || userDept === 'super_admin';
  const isHR = userDept === 'hr';
  const hasExplicitEditRight =
    permissions.can_edit_users?.includes(user?.id || '') ||
    permissions.can_edit_users?.includes(user?.email || '');
  const canEdit = isCEO || isHR || hasExplicitEditRight;

  // Load user profiles for member assignment dropdowns
  useEffect(() => {
    async function loadTeamProfiles() {
      try {
        const { data, error } = await supabase
          .from('user_profiles')
          .select('id, full_name, email, department, designation')
          .order('full_name', { ascending: true });
        if (data && !error) {
          setTeamProfiles(data as UserProfileOption[]);
        }
      } catch (e) {
        console.error('Failed to load user profiles:', e);
      }
    }
    loadTeamProfiles();
  }, [supabase]);

  // Load project details whenever modal opens or project changes
  useEffect(() => {
    if (!project || !isOpen) return;

    setFormData({
      id: project.id,
      company_name: project.company_name || '',
      project_name: project.project_name || '',
      referred_by: project.referred_by || '',
      probability: project.probability || 'Medium',
      priority: project.priority || 'Important',
      status: project.status || 'WIP',
      typology: project.typology || 'Turnkey',
      ticket_size: Number(project.ticket_size) || 0,
      project_owner: project.project_owner || '',
      team: project.team || '',
      team_value: Number(project.team_value) || 0,
      sr_no: project.sr_no || '',
      created_at: project.created_at,
      updated_at: project.updated_at,
    });

    const currentProjectId = project.id;

    async function loadExtendedDetails() {
      setLoading(true);
      try {
        const res = await fetch(`/api/project-details?projectId=${encodeURIComponent(currentProjectId)}`);
        const json = await res.json();
        if (json.success && json.details) {
          const d = json.details;
          setPrincipalArchitect(d.principal_architect || '');
          setTeamMembers(Array.isArray(d.team_members) ? d.team_members : []);
          setDescription(d.description || '');
          setNotes(d.notes || '');
          setNextSteps(d.next_steps || '');
          setMilestones(normalizeLegacyNextSteps(d.next_steps, d.milestones));
          setMilestoneLogs(Array.isArray(d.milestone_logs) ? d.milestone_logs : []);
          setScheduledMeetings(Array.isArray(d.scheduled_meetings) ? d.scheduled_meetings : []);
          setMeetingNotes(d.meeting_notes || '');
          setPermissions(d.permissions || { can_edit_users: [], can_view_users: [] });
          setNewMilestoneText('');
          setNewMilestoneReviewDate('');
          setDraftTaggedUsers([]);
          setMentionQuery(null);
        }
      } catch (err) {
        console.error('Failed to load extended project details:', err);
      } finally {
        setLoading(false);
      }
    }

    loadExtendedDetails();
  }, [project, isOpen]);

  // Close on ESC
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const mentionCandidates = useMemo(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.toLowerCase().trim();
    return teamProfiles
      .filter(
        (p) =>
          !q ||
          (p.full_name || '').toLowerCase().includes(q) ||
          (p.department || '').toLowerCase().includes(q) ||
          (p.email || '').toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [mentionQuery, teamProfiles]);

  if (!isOpen || !project) return null;

  const todayStr = getStudioTodayDateStr();

  const persistExtendedDetails = async (
    nextMilestones: ProjectMilestoneItem[],
    nextLogs: MilestoneActivityLog[],
    nextMeetings: ProjectMeetingItem[]
  ) => {
    const bulletText = formatMilestonesAsBullets(nextMilestones);
    setNextSteps(bulletText);
    const res = await fetch('/api/project-details', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectId: project.id,
        updatedBy: user?.full_name || user?.email || 'CEO',
        details: {
          project_name: formData.project_name.trim() || project.project_name,
          company_name: formData.company_name.trim() || project.company_name,
          principal_architect: principalArchitect,
          team_members: teamMembers,
          description,
          notes,
          next_steps: bulletText,
          milestones: nextMilestones,
          milestone_logs: nextLogs,
          scheduled_meetings: nextMeetings,
          meeting_notes: meetingNotes,
          permissions,
        },
      }),
    });
    const json = await res.json();
    if (!json.success) {
      throw new Error(json.error || 'Failed to save milestone update');
    }
  };

  const handleMilestoneInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    const cursor = e.target.selectionStart ?? val.length;
    setNewMilestoneText(val);

    const beforeCursor = val.slice(0, cursor);
    const match = beforeCursor.match(/(?:^|\s)@([^\s@]*)$/);
    if (match) {
      const anchor = beforeCursor.lastIndexOf('@');
      setMentionAnchorIdx(anchor);
      setMentionQuery(match[1] || '');
      setActiveMentionIndex(0);
    } else {
      setMentionQuery(null);
      setMentionAnchorIdx(-1);
    }
  };

  const handleSelectMention = (candidate: UserProfileOption) => {
    const inputEl = milestoneInputRef.current;
    const cursor = inputEl?.selectionStart ?? newMilestoneText.length;
    const startIdx = mentionAnchorIdx >= 0 ? mentionAnchorIdx : newMilestoneText.lastIndexOf('@');

    if (startIdx >= 0) {
      const before = newMilestoneText.slice(0, startIdx);
      const after = newMilestoneText.slice(cursor);
      const mentionToken = `@${candidate.full_name} `;
      const nextText = `${before}${mentionToken}${after}`;
      setNewMilestoneText(nextText);
      setTimeout(() => {
        if (inputEl) {
          const nextCursor = before.length + mentionToken.length;
          inputEl.focus();
          inputEl.setSelectionRange(nextCursor, nextCursor);
        }
      }, 0);
    }

    setDraftTaggedUsers((prev) =>
      prev.some((t) => t.id === candidate.id)
        ? prev
        : [
            ...prev,
            {
              id: candidate.id,
              full_name: candidate.full_name,
              email: candidate.email,
              department: candidate.department,
            },
          ]
    );
    setMentionQuery(null);
    setMentionAnchorIdx(-1);
  };

  const handleAddMilestone = async () => {
    if (!canEdit) return;
    const cleanedTitle = newMilestoneText.trim();
    if (!cleanedTitle) {
      studioToast.error('Task Required', 'Enter a milestone or next step description.');
      return;
    }

    // Automatically match any typed @Name tokens even if typed manually after selecting
    const resolvedTagged = [...draftTaggedUsers];
    teamProfiles.forEach((p) => {
      if (
        p.full_name &&
        cleanedTitle.toLowerCase().includes(`@${p.full_name.toLowerCase().trim()}`) &&
        !resolvedTagged.some((t) => t.id === p.id)
      ) {
        resolvedTagged.push({
          id: p.id,
          full_name: p.full_name,
          email: p.email,
          department: p.department,
        });
      }
    });

    if (resolvedTagged.length > 0 && !newMilestoneReviewDate) {
      studioToast.error(
        'Review Date Required',
        'Please pick the review date so tagged team members see it on their calendar.'
      );
      return;
    }

    setSavingMilestone(true);
    try {
      const now = new Date().toISOString();
      const newItem: ProjectMilestoneItem = {
        id: `ms-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title: cleanedTitle,
        is_completed: false,
        review_date: newMilestoneReviewDate || null,
        tagged_users: resolvedTagged,
        created_by_id: user?.id || null,
        created_by_name: user?.full_name || user?.email || 'Executive Leadership',
        created_at: now,
      };

      const logEntry: MilestoneActivityLog = {
        id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        milestone_id: newItem.id,
        milestone_title: newItem.title,
        action: 'created',
        actor_id: user?.id || null,
        actor_name: user?.full_name || user?.email || 'Executive Leadership',
        timestamp: now,
        review_date: newItem.review_date,
        tagged_names: resolvedTagged.map((u) => u.full_name),
      };

      const nextMilestones = [...milestones, newItem];
      const nextLogs = [logEntry, ...milestoneLogs];
      setMilestones(nextMilestones);
      setMilestoneLogs(nextLogs);

      await persistExtendedDetails(nextMilestones, nextLogs, scheduledMeetings);

      await dispatchCeoUpdate({
        projectId: project.id,
        senderId: user?.id || null,
        sourceModule: 'MILESTONE',
        title: `New Milestone · ${formData.project_name || project.project_name || 'Commission'}`,
        message: `${user?.full_name || 'Leadership'} added next step: "${newItem.title}"${
          newItem.review_date ? ` (Review: ${formatShortDate(newItem.review_date)})` : ''
        }`,
        priority: resolvedTagged.length > 0 ? 'High' : 'Normal',
      });

      if (resolvedTagged.length > 0) {
        const reviewNote = newItem.review_date
          ? `Review Date: ${formatShortDate(newItem.review_date)}`
          : 'No review date specified';

        await fetch('/api/notifications', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userIds: resolvedTagged.map((u) => u.id),
            type: 'milestone_tag',
            title: `Tagged on ${formData.project_name || 'Project Milestone'}`,
            message: `${user?.full_name || 'Leadership'} assigned: "${newItem.title}" (${reviewNote}).`,
            projectId: project.id,
            projectName: formData.project_name || project.project_name,
            milestoneId: newItem.id,
            reviewDate: newItem.review_date,
            actorId: user?.id,
            actorName: user?.full_name || user?.email || 'Executive Leadership',
            syncDailyTask: Boolean(newItem.review_date),
            taskTitle: newItem.title,
          }),
        });

        studioToast.success(
          'Milestone Added & Team Notified',
          `${resolvedTagged.map((u) => u.full_name).join(', ')} notified${
            newItem.review_date ? ` & scheduled on ${formatShortDate(newItem.review_date)}` : ''
          }.`
        );
      } else {
        studioToast.success('Milestone Added', 'Added to project checklist.');
      }

      setNewMilestoneText('');
      setNewMilestoneReviewDate('');
      setDraftTaggedUsers([]);
      setMentionQuery(null);
    } catch (err: any) {
      studioToast.error('Save Failed', err.message || 'Could not add milestone.');
    } finally {
      setSavingMilestone(false);
    }
  };

  const handleToggleMilestone = async (target: ProjectMilestoneItem) => {
    if (!canEdit) return;
    const nextCompleted = !target.is_completed;
    const now = new Date().toISOString();
    const actorName = user?.full_name || user?.email || 'Studio Lead';

    const nextMilestones = milestones.map((m) =>
      m.id === target.id
        ? {
            ...m,
            is_completed: nextCompleted,
            completed_by_id: nextCompleted ? user?.id || null : null,
            completed_by_name: nextCompleted ? actorName : null,
            completed_at: nextCompleted ? now : null,
          }
        : m
    );

    const logEntry: MilestoneActivityLog = {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      milestone_id: target.id,
      milestone_title: target.title,
      action: nextCompleted ? 'completed' : 'reopened',
      actor_id: user?.id || null,
      actor_name: actorName,
      timestamp: now,
      review_date: target.review_date || null,
    };

    const nextLogs = [logEntry, ...milestoneLogs];
    setMilestones(nextMilestones);
    setMilestoneLogs(nextLogs);

    try {
      await persistExtendedDetails(nextMilestones, nextLogs, scheduledMeetings);

      if (nextCompleted) {
        // Log milestone completion into project_notes audit timeline as well
        await supabase.from('project_notes').insert({
          project_id: project.id,
          user_id: user?.id || null,
          author_name: actorName,
          department: userDept || 'ceo',
          note_type: 'general_update',
          content: `Milestone Completed: ${target.title}${
            target.review_date ? ` (Scheduled Review: ${formatShortDate(target.review_date)})` : ''
          }`,
        });

        await dispatchCeoUpdate({
          projectId: project.id,
          senderId: user?.id || null,
          sourceModule: 'MILESTONE',
          title: `Milestone Completed · ${formData.project_name || project.project_name || 'Commission'}`,
          message: `${actorName} completed milestone: "${target.title}".`,
          priority: 'Normal',
        });
        studioToast.success('Milestone Completed & Logged', `"${target.title}" recorded in completion log.`);
      } else {
        studioToast.info('Milestone Reopened', `"${target.title}" marked active again.`);
      }
    } catch (err: any) {
      studioToast.error('Sync Failed', err.message || 'Could not update milestone status.');
    }
  };

  const handleDeleteMilestone = async (milestoneId: string) => {
    if (!canEdit) return;
    const nextMilestones = milestones.filter((m) => m.id !== milestoneId);
    setMilestones(nextMilestones);
    try {
      await persistExtendedDetails(nextMilestones, milestoneLogs, scheduledMeetings);
      studioToast.success('Milestone Removed', 'Updated project checklist.');
    } catch (err: any) {
      studioToast.error('Delete Failed', err.message || 'Could not remove milestone.');
    }
  };

  const handleAddScheduledMeeting = async () => {
    if (!canEdit) return;
    if (!newMeetingTitle.trim() || !newMeetingDate) {
      studioToast.error('Meeting Details Required', 'Enter both meeting title and date.');
      return;
    }

    const meetingItem: ProjectMeetingItem = {
      id: `mtg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: newMeetingTitle.trim(),
      meeting_date: newMeetingDate,
      meeting_time: newMeetingTime || null,
      created_by_name: user?.full_name || user?.email || 'Executive Leadership',
      created_at: new Date().toISOString(),
    };

    const nextMeetings = [...scheduledMeetings, meetingItem];
    setScheduledMeetings(nextMeetings);
    try {
      await persistExtendedDetails(milestones, milestoneLogs, nextMeetings);
      setNewMeetingTitle('');
      setNewMeetingDate('');
      setNewMeetingTime('');
      studioToast.success('Meeting Scheduled', `Added to studio calendar on ${formatShortDate(meetingItem.meeting_date)}.`);
    } catch (err: any) {
      studioToast.error('Schedule Failed', err.message || 'Could not schedule meeting.');
    }
  };

  const formatINR = (val: number) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(val || 0);
  };

  const handleAddTeamMember = (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    if (!teamMembers.includes(trimmed)) {
      setTeamMembers([...teamMembers, trimmed]);
    }
    setNewMemberInput('');
  };

  const handleRemoveTeamMember = (name: string) => {
    setTeamMembers(teamMembers.filter((m) => m !== name));
  };

  const handleSave = async () => {
    if (!canEdit) {
      studioToast.error('Permission Denied', 'You do not have permission to edit this project.');
      return;
    }

    if (!formData.project_name.trim()) {
      studioToast.error('Validation Error', 'Project name is required.');
      return;
    }

    setSaving(true);
    try {
      // 1. Update Core Supabase Table: ceo_pipeline_projects
      const { error: sbError } = await supabase
        .from('ceo_pipeline_projects')
        .update({
          company_name: formData.company_name.trim(),
          project_name: formData.project_name.trim(),
          referred_by: formData.referred_by.trim(),
          probability: formData.probability,
          priority: formData.priority,
          status: formData.status,
          typology: formData.typology,
          ticket_size: Number(formData.ticket_size) || 0,
          project_owner: formData.project_owner.trim(),
          team: formData.team.trim() || teamMembers.join(', '),
          team_value: teamMembers.length || formData.team_value,
          updated_at: new Date().toISOString(),
        })
        .eq('id', project.id);

      if (sbError) {
        console.warn('Supabase core update notice:', sbError.message);
      }

      // 2. Update Extended Details via API: /api/project-details
      const syncedBullets = formatMilestonesAsBullets(milestones);
      const extRes = await fetch('/api/project-details', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: project.id,
          updatedBy: user?.full_name || user?.email || 'CEO',
          details: {
            project_name: formData.project_name.trim(),
            company_name: formData.company_name.trim(),
            principal_architect: principalArchitect,
            team_members: teamMembers,
            description,
            notes,
            next_steps: syncedBullets || nextSteps,
            milestones,
            milestone_logs: milestoneLogs,
            scheduled_meetings: scheduledMeetings,
            meeting_notes: meetingNotes,
            permissions,
          },
        }),
      });

      const extJson = await extRes.json();
      if (!extJson.success) {
        throw new Error(extJson.error || 'Failed to save extended details');
      }

      const updatedObj: PipelineProjectData = {
        ...formData,
        id: project.id,
        team: teamMembers.join(', ') || formData.team,
        team_value: teamMembers.length || formData.team_value,
        updated_at: new Date().toISOString(),
      };

      onProjectUpdated(updatedObj);
      studioToast.success('Project Saved', `"${formData.project_name}" updated successfully.`);
    } catch (err: any) {
      studioToast.error('Save Failed', err.message || 'Could not update project details.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!canEdit) return;
    if (!confirm(`Are you sure you want to permanently delete "${formData.project_name}"?`)) return;

    try {
      const { error } = await supabase.from('ceo_pipeline_projects').delete().eq('id', project.id);
      if (error) throw error;

      if (onProjectDeleted) {
        onProjectDeleted(project.id);
      }
      studioToast.success('Project Deleted', `"${formData.project_name}" removed from portfolio.`);
      onClose();
    } catch (err: any) {
      studioToast.error('Delete Failed', err.message || 'Could not delete project.');
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-[#053229]/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 md:p-8 animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-[#FAF8F5] border border-[#A78D78]/30 rounded-3xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150 text-[#053229]"
      >
        {/* =========================================================
            HEADER BAR
        ========================================================= */}
        <div className="bg-[#053229] text-[#E1D4C2] px-6 py-4.5 border-b border-[#A78D78]/30 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#72B0AB] text-[#053229] font-black flex items-center justify-center text-base shadow-sm shrink-0">
              <Compass className="w-5 h-5 text-[#053229]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#BCDDDC]">
                  {formData.company_name || 'Commission Details'} &bull; Archemist Studio OS
                </span>
                {canEdit ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#72B0AB]/20 text-[#72B0AB] border border-[#72B0AB]/40">
                    <Unlock className="w-2.5 h-2.5" /> CEO / HR Full CRUD
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#A78D78]/25 text-[#E1D4C2] border border-[#A78D78]/40">
                    <Lock className="w-2.5 h-2.5" /> View Only Mode
                  </span>
                )}
              </div>
              <h2 className="text-base sm:text-lg font-bold text-white truncate max-w-lg mt-0.5">
                {formData.project_name || 'Untitled Project Commission'}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {canEdit && (
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#72B0AB] hover:bg-[#8ec2bd] text-[#053229] font-bold text-xs rounded-xl shadow-xs transition-all active:scale-95 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Saving...' : 'Save Changes'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-[#E1D4C2] transition-colors cursor-pointer"
              title="Close modal (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* =========================================================
            NAVIGATION TABS
        ========================================================= */}
        <div className="bg-white border-b border-[#A78D78]/20 px-6 py-2.5 flex items-center justify-between gap-3 overflow-x-auto shrink-0 select-none">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('details')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'details'
                  ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
                  : 'text-[#355E58] hover:bg-[#FAF8F5]'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>Project Overview</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('scope')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'scope'
                  ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
                  : 'text-[#355E58] hover:bg-[#FAF8F5]'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Scope & Description</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('intelligence')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'intelligence'
                  ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
                  : 'text-[#355E58] hover:bg-[#FAF8F5]'
              }`}
            >
              <StickyNote className="w-3.5 h-3.5" />
              <span>Notes & Next Steps</span>
            </button>

            {(isCEO || isHR) && (
              <button
                type="button"
                onClick={() => setActiveTab('permissions')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                  activeTab === 'permissions'
                    ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
                    : 'text-[#355E58] hover:bg-[#FAF8F5]'
                }`}
              >
                <Shield className="w-3.5 h-3.5" />
                <span>Permissions & Team Access</span>
              </button>
            )}
          </div>

          {!hideValuation && (
            <div className="hidden sm:flex items-center gap-2 text-xs font-mono text-[#355E58]">
              <span className="font-semibold text-[#053229]">Valuation:</span>
              <span className="text-emerald-700 font-bold">{formatINR(formData.ticket_size)}</span>
            </div>
          )}
        </div>

        {/* =========================================================
            TAB CONTENT CONTAINER
        ========================================================= */}
        <div className="flex-1 overflow-y-auto p-6 md:p-8 space-y-6">
          {/* TAB 1: OVERVIEW & ARCHITECTURAL SPECS */}
          {activeTab === 'details' && (
            <div className="space-y-6">
              {/* Core Information Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4.5">
                {/* Project Name */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#053229] uppercase tracking-wider block">
                    Project Name *
                  </label>
                  {canEdit ? (
                    <input
                      type="text"
                      value={formData.project_name}
                      onChange={(e) => setFormData({ ...formData, project_name: e.target.value })}
                      placeholder="e.g. Croda - Admin MD Cabin 2nd Floor"
                      className="w-full px-3.5 py-2.5 bg-white border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] focus:outline-none focus:ring-1 focus:ring-[#053229] focus:border-[#053229] shadow-2xs"
                    />
                  ) : (
                    <div className="p-2.5 bg-white border border-[#A78D78]/20 rounded-xl text-xs font-bold text-[#053229]">
                      {formData.project_name || '—'}
                    </div>
                  )}
                </div>

                {/* Company / Client Name */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#053229] uppercase tracking-wider block">
                    Company / Client Name *
                  </label>
                  {canEdit ? (
                    <input
                      type="text"
                      value={formData.company_name}
                      onChange={(e) => setFormData({ ...formData, company_name: e.target.value })}
                      placeholder="e.g. Croda Chemicals Pvt Ltd"
                      className="w-full px-3.5 py-2.5 bg-white border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] focus:outline-none focus:ring-1 focus:ring-[#053229] focus:border-[#053229] shadow-2xs"
                    />
                  ) : (
                    <div className="p-2.5 bg-white border border-[#A78D78]/20 rounded-xl text-xs font-bold text-[#053229]">
                      {formData.company_name || '—'}
                    </div>
                  )}
                </div>

                {/* Principal Architect */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#053229] uppercase tracking-wider block">
                    Principal Architect (Lead Design)
                  </label>
                  {canEdit ? (
                    <div className="space-y-2">
                      <select
                        value={principalArchitect}
                        onChange={(e) => setPrincipalArchitect(e.target.value)}
                        className="w-full px-3.5 py-2.5 bg-white border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] focus:outline-none focus:ring-1 focus:ring-[#053229] shadow-2xs cursor-pointer"
                      >
                        <option value="">— Select Principal Architect —</option>
                        {teamProfiles
                          .filter((p) => p.department === 'architecture' || p.department === 'ceo')
                          .map((p) => (
                            <option key={p.id} value={p.full_name}>
                              {p.full_name} ({p.designation || p.department})
                            </option>
                          ))}
                        <option value="Other">Custom / Outside Architect</option>
                      </select>
                      {(!teamProfiles.some((p) => p.full_name === principalArchitect) && principalArchitect) && (
                        <input
                          type="text"
                          value={principalArchitect}
                          onChange={(e) => setPrincipalArchitect(e.target.value)}
                          placeholder="Type Architect Name..."
                          className="w-full px-3.5 py-2 bg-white border border-[#A78D78]/30 rounded-xl text-xs text-[#053229]"
                        />
                      )}
                    </div>
                  ) : (
                    <div className="p-2.5 bg-white border border-[#A78D78]/20 rounded-xl text-xs font-semibold text-[#053229]">
                      {principalArchitect || 'Not specified'}
                    </div>
                  )}
                </div>

                {/* Project Owner / Manager */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#053229] uppercase tracking-wider block">
                    Project Owner / Executive Lead
                  </label>
                  {canEdit ? (
                    <select
                      value={formData.project_owner}
                      onChange={(e) => setFormData({ ...formData, project_owner: e.target.value })}
                      className="w-full px-3.5 py-2.5 bg-white border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] focus:outline-none focus:ring-1 focus:ring-[#053229] shadow-2xs cursor-pointer"
                    >
                      <option value="">— Select Project Owner —</option>
                      {teamProfiles.map((p) => (
                        <option key={p.id} value={p.full_name}>
                          {p.full_name} ({p.department.toUpperCase()})
                        </option>
                      ))}
                      <option value="Sarang">Sarang</option>
                      <option value="Jayesh">Jayesh</option>
                    </select>
                  ) : (
                    <div className="p-2.5 bg-white border border-[#A78D78]/20 rounded-xl text-xs font-semibold text-[#053229]">
                      {formData.project_owner || 'Not specified'}
                    </div>
                  )}
                </div>

                {/* Ticket Size / Budget (Hidden when valuation column is hidden on Executive Pipeline) */}
                {!hideValuation && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-[#053229] uppercase tracking-wider block">
                      Ticket Size (Commission Value in ₹)
                    </label>
                    {canEdit ? (
                      <div className="space-y-1">
                        <input
                          type="number"
                          min="0"
                          step="1000"
                          value={formData.ticket_size || ''}
                          onChange={(e) =>
                            setFormData({ ...formData, ticket_size: parseFloat(e.target.value) || 0 })
                          }
                          placeholder="0"
                          className="w-full px-3.5 py-2.5 bg-white border border-[#A78D78]/30 rounded-xl text-xs font-mono font-bold text-[#053229] focus:outline-none focus:ring-1 focus:ring-[#053229] shadow-2xs"
                        />
                        <span className="text-[11px] font-mono text-[#355E58] block">
                          Preview: <strong className="text-emerald-800">{formatINR(formData.ticket_size)}</strong>
                        </span>
                      </div>
                    ) : (
                      <div className="p-2.5 bg-white border border-[#A78D78]/20 rounded-xl text-xs font-mono font-bold text-emerald-800">
                        {formatINR(formData.ticket_size)}
                      </div>
                    )}
                  </div>
                )}

                {/* Typology */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#053229] uppercase tracking-wider block">
                    Commission Typology
                  </label>
                  {canEdit ? (
                    <select
                      value={formData.typology}
                      onChange={(e) => setFormData({ ...formData, typology: e.target.value })}
                      className="w-full px-3.5 py-2.5 bg-white border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] focus:outline-none focus:ring-1 focus:ring-[#053229] shadow-2xs cursor-pointer"
                    >
                      <option value="Turnkey">Turnkey (Complete Fitout)</option>
                      <option value="EPC">EPC (Engineering, Procurement & Construction)</option>
                      <option value="Architectural">Architectural & Interior Design</option>
                      <option value="Self Redev">Self Redevelopment</option>
                      <option value="PMC">Project Management Consultancy (PMC)</option>
                    </select>
                  ) : (
                    <div className="p-2.5 bg-white border border-[#A78D78]/20 rounded-xl text-xs font-semibold text-[#053229]">
                      {formData.typology || '—'}
                    </div>
                  )}
                </div>

                {/* Status & Priority */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#053229] uppercase tracking-wider block">
                    Execution Status
                  </label>
                  {canEdit ? (
                    <select
                      value={formData.status}
                      onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                      className="w-full px-3.5 py-2.5 bg-white border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] focus:outline-none focus:ring-1 focus:ring-[#053229] shadow-2xs cursor-pointer"
                    >
                      <option value="Lead">Lead (Discovery / Initial Assessment)</option>
                      <option value="WIP">WIP (Work in Progress / Execution)</option>
                      <option value="ENQ">ENQ (Formal Enquiry / Proposal)</option>
                      <option value="REF">REF (Referral / Intake)</option>
                      <option value="Completed">Completed & Handed Over</option>
                      <option value="Shelfed">Shelfed / On Hold</option>
                    </select>
                  ) : (
                    <div className="p-2.5 bg-white border border-[#A78D78]/20 rounded-xl text-xs font-bold text-[#053229]">
                      {formData.status}
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#053229] uppercase tracking-wider block">
                    Priority Level
                  </label>
                  {canEdit ? (
                    <select
                      value={formData.priority}
                      onChange={(e) => setFormData({ ...formData, priority: e.target.value })}
                      className="w-full px-3.5 py-2.5 bg-white border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] focus:outline-none focus:ring-1 focus:ring-[#053229] shadow-2xs cursor-pointer"
                    >
                      <option value="Critical">Critical (Immediate CEO / Executive Attention)</option>
                      <option value="Urgent">Urgent (Expedited Milestone Action)</option>
                      <option value="Important">Important (Standard Operational Track)</option>
                      <option value="Other">Other / Backlog</option>
                    </select>
                  ) : (
                    <div className="p-2.5 bg-white border border-[#A78D78]/20 rounded-xl text-xs font-bold text-[#053229]">
                      {formData.priority}
                    </div>
                  )}
                </div>
              </div>

              {/* Team Members Section */}
              <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-5 space-y-3.5 shadow-2xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Users2 className="w-4 h-4 text-[#72B0AB]" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#053229]">
                      Assigned Team Members & Disciplines
                    </h3>
                  </div>
                  <span className="text-[11px] font-mono text-[#355E58]">
                    {teamMembers.length} {teamMembers.length === 1 ? 'member' : 'members'} allocated
                  </span>
                </div>

                {/* Team Badges List */}
                <div className="flex flex-wrap items-center gap-2">
                  {teamMembers.length === 0 ? (
                    <p className="text-xs text-zinc-400 italic">No assigned team members yet.</p>
                  ) : (
                    teamMembers.map((member) => (
                      <span
                        key={member}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#053229]/5 text-[#053229] border border-[#A78D78]/30 text-xs font-bold"
                      >
                        <User className="w-3 h-3 text-[#72B0AB]" />
                        <span>{member}</span>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => handleRemoveTeamMember(member)}
                            className="hover:text-red-600 transition-colors cursor-pointer ml-0.5"
                            title="Remove member"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </span>
                    ))
                  )}
                </div>

                {/* Add Member Row (for CEO & HR) */}
                {canEdit && (
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#A78D78]/15">
                    <select
                      value=""
                      onChange={(e) => {
                        if (e.target.value) handleAddTeamMember(e.target.value);
                      }}
                      className="px-3 py-1.5 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] cursor-pointer"
                    >
                      <option value="">+ Add Studio Staff Profile...</option>
                      {teamProfiles
                        .filter((p) => !teamMembers.includes(p.full_name))
                        .map((p) => (
                          <option key={p.id} value={p.full_name}>
                            {p.full_name} ({p.department.toUpperCase()} &bull; {p.designation || 'Staff'})
                          </option>
                        ))}
                    </select>

                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        placeholder="Or custom member name..."
                        value={newMemberInput}
                        onChange={(e) => setNewMemberInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddTeamMember(newMemberInput);
                          }
                        }}
                        className="px-3 py-1.5 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl text-xs text-[#053229]"
                      />
                      <button
                        type="button"
                        onClick={() => handleAddTeamMember(newMemberInput)}
                        className="px-3 py-1.5 bg-[#053229] text-[#E1D4C2] rounded-xl text-xs font-bold hover:bg-[#074337] transition-all cursor-pointer"
                      >
                        Add
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: SCOPE & DESCRIPTION BOX */}
          {activeTab === 'scope' && (
            <div className="space-y-5">
              <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-5 space-y-3 shadow-2xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-[#72B0AB]" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#053229]">
                      Project Scope & Architectural Brief
                    </h3>
                  </div>
                  <span className="text-[11px] font-mono text-[#355E58]">
                    {description.length} characters
                  </span>
                </div>

                <p className="text-xs text-[#355E58] leading-relaxed">
                  Provide detailed architectural intent, spatial layout specifications, structural constraints, site measurements, material palettes, and client requirements.
                </p>

                {canEdit ? (
                  <textarea
                    rows={12}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Enter comprehensive project brief, execution scope, design deliverables, technical specifications, and milestones..."
                    className="w-full px-4 py-3 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl text-xs leading-relaxed text-[#053229] font-sans focus:outline-none focus:ring-1 focus:ring-[#053229] focus:bg-white transition-all shadow-inner resize-y placeholder:text-zinc-400"
                  />
                ) : (
                  <div className="p-4 bg-[#FAF8F5] border border-[#A78D78]/20 rounded-xl text-xs text-[#053229] whitespace-pre-wrap leading-relaxed min-h-[160px]">
                    {description || <span className="text-zinc-400 italic">No project description entered yet.</span>}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: NOTES & INTELLIGENCE */}
          {activeTab === 'intelligence' && (
            <div className="space-y-6">
              {/* Internal Notes */}
              <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-5 space-y-3 shadow-2xs">
                <div className="flex items-center gap-2">
                  <StickyNote className="w-4 h-4 text-[#72B0AB]" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#053229]">
                    Internal Studio Notes & Site Context
                  </h3>
                </div>
                {canEdit ? (
                  <textarea
                    rows={4}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Internal executive observations, site hazards, vendor commitments, contractor remarks..."
                    className="w-full px-3.5 py-2.5 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl text-xs leading-relaxed text-[#053229] focus:outline-none focus:ring-1 focus:ring-[#053229] shadow-inner"
                  />
                ) : (
                  <div className="p-3.5 bg-[#FAF8F5] border border-[#A78D78]/20 rounded-xl text-xs text-[#053229] whitespace-pre-wrap">
                    {notes || <span className="text-zinc-400 italic">No internal notes logged.</span>}
                  </div>
                )}
              </div>

              {/* Next Steps & Actionable Milestones (Bullets-Only Interactive Checklist + @ Mention + Review Date + Completion Log) */}
              <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-5 space-y-4 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ListTodo className="w-4 h-4 text-emerald-600" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#053229]">
                      Next Steps &amp; Actionable Milestones
                    </h3>
                  </div>
                  <span className="text-[10px] font-mono px-2.5 py-0.5 rounded-full bg-[#FAF8F5] border border-[#A78D78]/25 text-[#355E58]">
                    {milestones.filter((m) => m.is_completed).length}/{milestones.length} Completed
                  </span>
                </div>

                {/* Bullets Checklist */}
                {milestones.length === 0 ? (
                  <div className="p-4 bg-[#FAF8F5] border border-dashed border-[#A78D78]/30 rounded-xl text-xs text-[#355E58] italic">
                    No actionable milestone bullets added yet. Use @name below to assign a task and review date.
                  </div>
                ) : (
                  <ul className="space-y-2 list-none m-0 p-0">
                    {milestones.map((item) => {
                      const isReviewToday = item.review_date === todayStr && !item.is_completed;
                      const isReviewOverdue =
                        Boolean(item.review_date) && item.review_date! < todayStr && !item.is_completed;
                      return (
                        <li
                          key={item.id}
                          className={`group flex items-start gap-3 p-3 rounded-xl border transition-all ${
                            item.is_completed
                              ? 'bg-emerald-50/50 border-emerald-200/80'
                              : isReviewToday
                              ? 'bg-amber-50/70 border-amber-300'
                              : 'bg-[#FAF8F5] border-[#A78D78]/25 hover:border-[#053229]/30'
                          }`}
                        >
                          <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#053229] shrink-0" />
                          <button
                            type="button"
                            onClick={() => handleToggleMilestone(item)}
                            aria-label={`Mark ${item.title} ${item.is_completed ? 'incomplete' : 'complete'}`}
                            className={`mt-0.5 w-4.5 h-4.5 rounded-md border flex items-center justify-center shrink-0 transition-all cursor-pointer ${
                              item.is_completed
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'bg-white border-[#A78D78]/60 hover:border-[#053229]'
                            }`}
                          >
                            {item.is_completed && <Check className="w-3 h-3 stroke-[3]" />}
                          </button>

                          <div className="flex-1 min-w-0 space-y-1.5">
                            <p
                              className={`text-xs leading-relaxed font-medium ${
                                item.is_completed ? 'line-through text-zinc-500' : 'text-[#053229]'
                              }`}
                            >
                              {item.title}
                            </p>

                            <div className="flex flex-wrap items-center gap-1.5">
                              {item.review_date && (
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold border ${
                                    item.is_completed
                                      ? 'bg-zinc-100 text-zinc-500 border-zinc-200'
                                      : isReviewToday
                                      ? 'bg-amber-100 text-amber-900 border-amber-300'
                                      : isReviewOverdue
                                      ? 'bg-rose-50 text-rose-700 border-rose-200'
                                      : 'bg-sky-50 text-sky-800 border-sky-200'
                                  }`}
                                >
                                  <Calendar className="w-3 h-3" />
                                  {isReviewToday
                                    ? `Review Today (${formatShortDate(item.review_date)})`
                                    : `Review: ${formatShortDate(item.review_date)}`}
                                </span>
                              )}

                              {item.tagged_users?.map((tagged) => (
                                <span
                                  key={tagged.id}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#053229]/10 text-[#053229] border border-[#053229]/15"
                                >
                                  <AtSign className="w-2.5 h-2.5" />
                                  {tagged.full_name}
                                </span>
                              ))}

                              {item.is_completed && item.completed_by_name && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-mono text-emerald-700">
                                  <CheckCircle2 className="w-3 h-3" />
                                  Completed by {item.completed_by_name}
                                  {item.completed_at ? ` · ${new Date(item.completed_at).toLocaleDateString('en-IN')}` : ''}
                                </span>
                              )}
                            </div>
                          </div>

                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => handleDeleteMilestone(item.id)}
                              title="Delete milestone"
                              className="opacity-0 group-hover:opacity-100 p-1 text-zinc-400 hover:text-rose-600 rounded-lg transition-all cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}

                {/* Interactive Add Task + @ Mention Composer */}
                {canEdit && (
                  <div className="pt-2 border-t border-[#A78D78]/20 space-y-2.5">
                    <div className="relative">
                      <div className="flex flex-col sm:flex-row gap-2">
                        <div className="relative flex-1">
                          <input
                            ref={milestoneInputRef}
                            type="text"
                            value={newMilestoneText}
                            onChange={handleMilestoneInputChange}
                            onKeyDown={(e) => {
                              if (mentionQuery !== null && mentionCandidates.length > 0) {
                                if (e.key === 'ArrowDown') {
                                  e.preventDefault();
                                  setActiveMentionIndex((prev) => (prev + 1) % mentionCandidates.length);
                                  return;
                                }
                                if (e.key === 'ArrowUp') {
                                  e.preventDefault();
                                  setActiveMentionIndex(
                                    (prev) => (prev - 1 + mentionCandidates.length) % mentionCandidates.length
                                  );
                                  return;
                                }
                                if (e.key === 'Enter' || e.key === 'Tab') {
                                  e.preventDefault();
                                  handleSelectMention(mentionCandidates[activeMentionIndex]);
                                  return;
                                }
                                if (e.key === 'Escape') {
                                  e.preventDefault();
                                  setMentionQuery(null);
                                  return;
                                }
                              } else if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddMilestone();
                              }
                            }}
                            placeholder="Type next milestone bullet... use @name to tag & notify an employee"
                            className="w-full px-3.5 py-2.5 bg-[#FAF8F5] border border-[#A78D78]/35 rounded-xl text-xs text-[#053229] focus:outline-none focus:ring-1 focus:ring-[#053229]"
                          />

                          {/* @ Mention Autocomplete Dropdown */}
                          {mentionQuery !== null && mentionCandidates.length > 0 && (
                            <div className="absolute left-0 right-0 top-full mt-1.5 z-30 bg-white border border-[#A78D78]/35 rounded-xl shadow-xl overflow-hidden max-h-56 overflow-y-auto">
                              <div className="px-3 py-1.5 bg-[#FAF8F5] border-b border-[#A78D78]/20 text-[10px] font-mono uppercase tracking-wider text-[#355E58] flex items-center gap-1.5">
                                <AtSign className="w-3 h-3 text-[#053229]" />
                                Tag Studio Member (notifies + adds to calendar)
                              </div>
                              {mentionCandidates.map((candidate, idx) => (
                                <button
                                  key={candidate.id}
                                  type="button"
                                  onClick={() => handleSelectMention(candidate)}
                                  className={`w-full px-3.5 py-2 text-left flex items-center justify-between text-xs transition-colors cursor-pointer ${
                                    idx === activeMentionIndex
                                      ? 'bg-[#053229] text-[#E1D4C2]'
                                      : 'hover:bg-[#FAF8F5] text-[#053229]'
                                  }`}
                                >
                                  <div>
                                    <div className="font-bold">{candidate.full_name}</div>
                                    <div
                                      className={`text-[10px] font-mono ${
                                        idx === activeMentionIndex ? 'text-[#BCDDDC]' : 'text-[#355E58]'
                                      }`}
                                    >
                                      {candidate.email}
                                    </div>
                                  </div>
                                  <span
                                    className={`text-[10px] uppercase font-mono px-2 py-0.5 rounded-full border ${
                                      idx === activeMentionIndex
                                        ? 'border-[#BCDDDC]/40 text-[#E1D4C2]'
                                        : 'border-[#A78D78]/30 text-[#355E58]'
                                    }`}
                                  >
                                    {candidate.department}
                                  </span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-[#FAF8F5] border border-[#A78D78]/35 rounded-xl">
                            <Calendar className="w-3.5 h-3.5 text-[#355E58]" />
                            <input
                              type="date"
                              value={newMilestoneReviewDate}
                              onChange={(e) => setNewMilestoneReviewDate(e.target.value)}
                              title="Review Date"
                              className="bg-transparent text-xs font-mono text-[#053229] focus:outline-none"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={handleAddMilestone}
                            disabled={savingMilestone}
                            className="px-3.5 py-2.5 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>{savingMilestone ? 'Adding...' : 'Add Step'}</span>
                          </button>
                        </div>
                      </div>
                    </div>

                    {draftTaggedUsers.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="font-mono text-[#355E58] flex items-center gap-1">
                          <Bell className="w-3 h-3 text-emerald-700" />
                          Will notify &amp; sync review calendar for:
                        </span>
                        {draftTaggedUsers.map((tagged) => (
                          <span
                            key={tagged.id}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-900 font-semibold"
                          >
                            @{tagged.full_name}
                            <button
                              type="button"
                              onClick={() =>
                                setDraftTaggedUsers((prev) => prev.filter((u) => u.id !== tagged.id))
                              }
                              className="text-emerald-700 hover:text-rose-700 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Milestone Completion & Activity Log */}
                {milestoneLogs.length > 0 && (
                  <div className="pt-3 border-t border-[#A78D78]/20 space-y-2">
                    <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#355E58]">
                      <History className="w-3.5 h-3.5" />
                      Milestone Completion &amp; Activity Log
                    </div>
                    <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                      {milestoneLogs.map((log) => (
                        <div
                          key={log.id}
                          className="flex items-start justify-between gap-3 text-[11px] px-2.5 py-1.5 rounded-lg bg-[#FAF8F5] border border-[#A78D78]/15"
                        >
                          <div className="text-[#053229]">
                            <span className="font-semibold">{log.actor_name}</span>{' '}
                            <span
                              className={
                                log.action === 'completed'
                                  ? 'text-emerald-700 font-semibold'
                                  : log.action === 'reopened'
                                  ? 'text-amber-700 font-semibold'
                                  : 'text-[#355E58]'
                              }
                            >
                              {log.action === 'completed'
                                ? 'completed'
                                : log.action === 'reopened'
                                ? 'reopened'
                                : 'added'}
                            </span>{' '}
                            &ldquo;{log.milestone_title}&rdquo;
                            {log.review_date ? ` · Review ${formatShortDate(log.review_date)}` : ''}
                          </div>
                          <span className="text-[10px] font-mono text-zinc-400 shrink-0">
                            {new Date(log.timestamp).toLocaleDateString('en-IN')}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Meeting Notes & Scheduled Studio Meetings */}
              <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-5 space-y-4 shadow-2xs">
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-purple-600" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#053229]">
                    Client &amp; Stakeholder Meeting Notes
                  </h3>
                </div>

                {/* Scheduled Project Meetings synced to Studio Calendar */}
                {scheduledMeetings.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {scheduledMeetings.map((mtg) => (
                      <div
                        key={mtg.id}
                        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-purple-50 border border-purple-200 text-xs text-purple-900"
                      >
                        <Calendar className="w-3.5 h-3.5 text-purple-600" />
                        <span className="font-semibold">{mtg.title}</span>
                        <span className="text-[11px] font-mono text-purple-700">
                          {formatShortDate(mtg.meeting_date)}
                          {mtg.meeting_time ? ` · ${mtg.meeting_time}` : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {canEdit && (
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-2.5 bg-[#FAF8F5] border border-[#A78D78]/20 rounded-xl">
                    <input
                      type="text"
                      value={newMeetingTitle}
                      onChange={(e) => setNewMeetingTitle(e.target.value)}
                      placeholder="Schedule meeting title (shows on Studio Calendar)..."
                      className="sm:col-span-5 px-3 py-1.5 bg-white border border-[#A78D78]/30 rounded-lg text-xs text-[#053229] focus:outline-none"
                    />
                    <input
                      type="date"
                      value={newMeetingDate}
                      onChange={(e) => setNewMeetingDate(e.target.value)}
                      className="sm:col-span-3 px-2.5 py-1.5 bg-white border border-[#A78D78]/30 rounded-lg text-xs font-mono text-[#053229] focus:outline-none"
                    />
                    <input
                      type="time"
                      value={newMeetingTime}
                      onChange={(e) => setNewMeetingTime(e.target.value)}
                      className="sm:col-span-2 px-2.5 py-1.5 bg-white border border-[#A78D78]/30 rounded-lg text-xs font-mono text-[#053229] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleAddScheduledMeeting}
                      className="sm:col-span-2 px-3 py-1.5 bg-purple-700 hover:bg-purple-800 text-white rounded-lg text-xs font-bold cursor-pointer transition-colors"
                    >
                      Schedule
                    </button>
                  </div>
                )}

                {canEdit ? (
                  <textarea
                    rows={4}
                    value={meetingNotes}
                    onChange={(e) => setMeetingNotes(e.target.value)}
                    placeholder="[Date - Attendees] Summary of discussion, decisions made, approved variations, client sign-offs..."
                    className="w-full px-3.5 py-2.5 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl text-xs leading-relaxed text-[#053229] focus:outline-none focus:ring-1 focus:ring-[#053229] shadow-inner"
                  />
                ) : (
                  <div className="p-3.5 bg-[#FAF8F5] border border-[#A78D78]/20 rounded-xl text-xs text-[#053229] whitespace-pre-wrap">
                    {meetingNotes || <span className="text-zinc-400 italic">No meeting notes recorded.</span>}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: PERMISSIONS & ASSIGNMENT (CEO & HR ONLY) */}
          {activeTab === 'permissions' && (isCEO || isHR) && (
            <div className="space-y-6">
              <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-5 space-y-4 shadow-2xs">
                <div className="flex items-center gap-2">
                  <Shield className="w-4 h-4 text-emerald-600" />
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#053229]">
                      Project Access & CRUD Delegation Control
                    </h3>
                    <p className="text-[11px] text-[#355E58] mt-0.5">
                      As CEO / HR, grant specific architects or site leads full CRUD update rights on this commission.
                    </p>
                  </div>
                </div>

                <div className="space-y-3 pt-2">
                  <h4 className="text-xs font-bold text-[#053229]">Studio Staff Access Matrix:</h4>
                  <div className="divide-y divide-zinc-100 border border-zinc-200 rounded-xl overflow-hidden bg-white">
                    {teamProfiles.map((profile) => {
                      const isSelf = profile.id === user?.id;
                      const isProfileCEOorHR = profile.department === 'ceo' || profile.department === 'hr';
                      const hasExplicitEdit = permissions.can_edit_users?.includes(profile.id);

                      return (
                        <div
                          key={profile.id}
                          className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                        >
                          <div>
                            <div className="font-bold text-[#053229]">
                              {profile.full_name} {isSelf && <span className="text-[10px] text-zinc-400 font-normal">(You)</span>}
                            </div>
                            <div className="text-[10px] font-mono text-[#355E58]">
                              {profile.email} &bull; <span className="uppercase font-semibold">{profile.department}</span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            {isProfileCEOorHR ? (
                              <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold border border-emerald-200">
                                Full Admin CRUD
                              </span>
                            ) : (
                              <label className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-700 cursor-pointer select-none">
                                <input
                                  type="checkbox"
                                  checked={hasExplicitEdit}
                                  onChange={(e) => {
                                    const checked = e.target.checked;
                                    setPermissions((prev) => {
                                      const currentList = prev.can_edit_users || [];
                                      const nextList = checked
                                        ? [...currentList, profile.id]
                                        : currentList.filter((uid) => uid !== profile.id);
                                      return { ...prev, can_edit_users: nextList };
                                    });
                                  }}
                                  className="rounded border-zinc-300 text-[#053229] focus:ring-[#053229]"
                                />
                                <span>Allow Project Edit</span>
                              </label>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Danger Zone: Delete Commission */}
              <div className="bg-red-50/60 border border-red-200/60 rounded-2xl p-5 flex items-center justify-between gap-4">
                <div>
                  <h4 className="text-xs font-bold text-red-900">Delete Commission Record</h4>
                  <p className="text-[11px] text-red-700 mt-0.5">
                    Permanently delete this project commission from the portfolio matrix. This action cannot be reversed.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDelete}
                  className="px-3.5 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs shrink-0 cursor-pointer"
                >
                  Delete Commission
                </button>
              </div>
            </div>
          )}
        </div>

        {/* =========================================================
            FOOTER BAR
        ========================================================= */}
        <div className="bg-white border-t border-[#A78D78]/20 px-6 py-3 flex items-center justify-between gap-4 shrink-0">
          <div className="text-[11px] font-mono text-[#355E58]">
            {project.created_at && (
              <span>
                Added on: {new Date(project.created_at).toLocaleDateString()}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-[#A78D78]/30 hover:bg-[#FAF8F5] text-[#053229] rounded-xl text-xs font-semibold transition-all cursor-pointer"
            >
              Close
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="px-5 py-2 bg-[#053229] hover:bg-[#074337] active:scale-95 text-[#E1D4C2] rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5 text-[#72B0AB]" />
                <span>{saving ? 'Saving...' : 'Save Changes'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
