'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';
import { studioToast } from '@/lib/toast';
import { dispatchCeoUpdate } from '@/lib/ceoNotifications';
import { isExecutiveRole } from '@/lib/projectAccess';
import { FEATURE_FLAGS } from '@/lib/featureFlags';
import CompanyAutocompleteInput, { CompanySuggestionOption } from '@/components/CompanyAutocompleteInput';
import MentionSuggestionPopover, {
  getActiveMentionToken,
  insertMentionIntoText,
} from '@/components/MentionSuggestionPopover';
import ProjectChatBox from '@/components/ProjectChatBox';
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
  IndianRupee,
  Play,
  Square,
  MessageSquare,
  Send,
  Loader2,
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
  existingCompanies?: CompanySuggestionOption[];
  onClose: () => void;
  onProjectUpdated: (updatedProject: PipelineProjectData) => void;
  onProjectDeleted?: (projectId: string) => void;
}

export default function ProjectDetailsModal({
  project,
  isOpen,
  existingCompanies = [],
  onClose,
  onProjectUpdated,
  onProjectDeleted,
}: ProjectDetailsModalProps) {
  const { user } = useAuth();
  const router = useRouter();
  const supabase = createClient();

  const handleOpenInFinance = () => {
    if (!project?.id) return;
    onClose();
    router.push(`/finance?projectId=${encodeURIComponent(project.id)}&tab=projects`);
  };

  const [activeTab, setActiveTab] = useState<'details' | 'scope' | 'intelligence' | 'chat' | 'permissions'>('details');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [teamProfiles, setTeamProfiles] = useState<UserProfileOption[]>([]);

  // Tactile Skeuomorphic Start/Stop Project Focus Timer
  const [isTimerRunning, setIsTimerRunning] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    if (!isTimerRunning) return;
    const interval = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [isTimerRunning]);

  useEffect(() => {
    if (!isOpen) {
      setIsTimerRunning(false);
    }
  }, [isOpen]);

  const formatElapsedClock = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  const handleToggleProjectTimer = () => {
    if (isTimerRunning) {
      setIsTimerRunning(false);
      studioToast.info(
        'Focus Timer Stopped',
        `Logged ${formatElapsedClock(elapsedSeconds)} for ${formData.project_name || 'Project'}.`
      );
    } else {
      setIsTimerRunning(true);
      studioToast.success('Focus Timer Started', `Tracking session on ${formData.project_name || 'Project'}.`);
    }
  };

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
  const [meetingNotes, setMeetingNotes] = useState('');
  const initialNotesSnapshotRef = React.useRef<{ notes: string; nextSteps: string; meetingNotes: string }>({
    notes: '',
    nextSteps: '',
    meetingNotes: '',
  });
  const [permissions, setPermissions] = useState<{
    can_edit_users: string[];
    can_view_users: string[];
  }>({
    can_edit_users: [],
    can_view_users: [],
  });

  // Activity Stream & @Mention Comments
  const [activityNotes, setActivityNotes] = useState<
    Array<{ id: string; content: string; author_name: string; created_at: string; category?: string }>
  >([]);
  const [commentInput, setCommentInput] = useState('');
  const [postingComment, setPostingComment] = useState(false);
  const [commentMentionToken, setCommentMentionToken] = useState<{
    start: number;
    end: number;
    query: string;
  } | null>(null);
  const commentBoxRef = React.useRef<HTMLTextAreaElement>(null);

  // Determine permissions
  const userDept = (user?.department || '').toLowerCase().trim();
  const isCEO = isExecutiveRole(
    user?.department,
    user?.role_title,
    user?.designation,
    user?.email,
    user?.full_name
  );
  const isHR = userDept === 'hr';
  const hasExplicitEditRight =
    permissions.can_edit_users?.includes(user?.id || '') ||
    permissions.can_edit_users?.includes(user?.email || '');
  const canEdit = isCEO || isHR || hasExplicitEditRight;

  // Load user profiles for member assignment dropdowns
  useEffect(() => {
    async function loadTeamProfiles() {
      try {
        const res = await fetch('/api/hr/employees', { cache: 'no-store' });
        const json = await res.json();
        if (json?.success && Array.isArray(json.employees)) {
          const activeProfiles = json.employees
            .filter((e: any) => e.is_active !== false && (e.full_name || '').trim())
            .map((e: any) => ({
              id: e.id,
              full_name: String(e.full_name || '').trim(),
              email: e.email || '',
              department: e.department || 'architecture',
              designation: e.designation || e.role_title || '',
            }));
          setTeamProfiles(activeProfiles);
          return;
        }
      } catch {
        // fallback below
      }

      try {
        const { data, error } = await supabase
          .from('user_profiles')
          .select('id, full_name, email, department, designation')
          .order('full_name', { ascending: true });
        if (data && !error) {
          setTeamProfiles(
            (data as UserProfileOption[]).map((p) => ({
              ...p,
              full_name: String(p.full_name || '').trim(),
            }))
          );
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
        const [res, notesRes] = await Promise.all([
          fetch(`/api/project-details?projectId=${encodeURIComponent(currentProjectId)}`),
          supabase
            .from('project_notes')
            .select('id, content, author_name, created_at, category')
            .eq('project_id', currentProjectId)
            .order('created_at', { ascending: false })
            .limit(30),
        ]);
        const json = await res.json();
        if (json.success && json.details) {
          const d = json.details;
          setPrincipalArchitect(d.principal_architect || '');
          const rawMembers =
            Array.isArray(d.team_members) && d.team_members.length > 0
              ? d.team_members
              : (project?.team || '')
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean);
          setTeamMembers(rawMembers);
          setDescription(d.description || '');
          setNotes(d.notes || '');
          setNextSteps(d.next_steps || '');
          setMeetingNotes(d.meeting_notes || '');
          initialNotesSnapshotRef.current = {
            notes: d.notes || '',
            nextSteps: d.next_steps || '',
            meetingNotes: d.meeting_notes || '',
          };
          setPermissions(d.permissions || { can_edit_users: [], can_view_users: [] });
        }
        if (notesRes.data) {
          setActivityNotes(notesRes.data);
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

  if (!isOpen || !project) return null;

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
    const alreadyExists = teamMembers.some((m) => m.toLowerCase() === trimmed.toLowerCase());
    const nextMembers = alreadyExists ? teamMembers : [...teamMembers, trimmed];
    if (!alreadyExists) {
      setTeamMembers(nextMembers);
      setFormData((prev) => ({
        ...prev,
        team: nextMembers.join(', '),
        team_value: nextMembers.length,
      }));
    }
    setNewMemberInput('');
  };

  const handleRemoveTeamMember = (name: string) => {
    const nextMembers = teamMembers.filter((m) => m !== name);
    setTeamMembers(nextMembers);
    setFormData((prev) => ({
      ...prev,
      team: nextMembers.join(', '),
      team_value: nextMembers.length,
    }));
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
      const resolvedTeamStr = teamMembers.join(', ');
      const resolvedTeamCount = teamMembers.length;
      const coreUpdates = {
        company_name: formData.company_name.trim(),
        project_name: formData.project_name.trim(),
        referred_by: formData.referred_by.trim(),
        probability: formData.probability,
        priority: formData.priority,
        status: formData.status,
        typology: formData.typology,
        ticket_size: Number(formData.ticket_size) || 0,
        project_owner: formData.project_owner.trim(),
        team: resolvedTeamStr,
        team_value: resolvedTeamCount,
      };

      // 1. Save Core Table via verified server API first, fallback to browser client
      let coreSaved = false;
      try {
        const patchRes = await fetch('/api/pipeline/update', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: project.id,
            actorId: user?.id,
            updates: coreUpdates,
          }),
        });
        const patchJson = await patchRes.json().catch(() => null);
        if (patchRes.ok && patchJson?.success) {
          coreSaved = true;
        }
      } catch {
        // fallback below
      }

      if (!coreSaved) {
        const { error: sbError } = await supabase
          .from('ceo_pipeline_projects')
          .update({
            ...coreUpdates,
            updated_at: new Date().toISOString(),
          })
          .eq('id', project.id);

        if (sbError) {
          console.warn('Supabase core update notice:', sbError.message);
        }
      }

      // 2. Update Extended Details via API: /api/project-details
      const extRes = await fetch('/api/project-details', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: project.id,
          updatedBy: user?.full_name || user?.email || 'CEO',
          details: {
            principal_architect: principalArchitect,
            team_members: teamMembers,
            description,
            notes,
            next_steps: nextSteps,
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

      await dispatchCeoUpdate({
        projectId: project.id,
        senderId: user?.id || null,
        sourceModule: 'PROJECT_UPDATE',
        title: `Project Updated · ${formData.project_name.trim()}`,
        message: `${user?.full_name || user?.email || 'Leadership'} updated status (${formData.status}) & dossier specifications.`,
        priority: formData.priority === 'Critical' || formData.priority === 'Urgent' ? formData.priority : 'Normal',
      });

      const prevSnap = initialNotesSnapshotRef.current;
      const newlyAddedLines: string[] = [];
      if (notes !== prevSnap.notes) {
        const prevSet = new Set(prevSnap.notes.split(/\r?\n/));
        notes.split(/\r?\n/).forEach((line) => {
          if (!prevSet.has(line)) newlyAddedLines.push(line);
        });
      }
      if (nextSteps !== prevSnap.nextSteps) {
        const prevSet = new Set(prevSnap.nextSteps.split(/\r?\n/));
        nextSteps.split(/\r?\n/).forEach((line) => {
          if (!prevSet.has(line)) newlyAddedLines.push(line);
        });
      }
      if (meetingNotes !== prevSnap.meetingNotes) {
        const prevSet = new Set(prevSnap.meetingNotes.split(/\r?\n/));
        meetingNotes.split(/\r?\n/).forEach((line) => {
          if (!prevSet.has(line)) newlyAddedLines.push(line);
        });
      }
      const deltaNotesText = newlyAddedLines.join('\n').trim();
      initialNotesSnapshotRef.current = { notes, nextSteps, meetingNotes };

      if (deltaNotesText.includes('@')) {
        fetch('/api/notifications/mention', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: deltaNotesText,
            taskTitle: `Project Dossier · ${formData.project_name.trim()}`,
            priority: formData.priority,
            senderId: user?.id || null,
            senderName: user?.full_name || user?.email || 'Studio Leadership',
            senderEmail: user?.email,
            linkUrl: FEATURE_FLAGS.ENABLE_SCRUM_MASTER_VIEW
              ? `/projects/${project.id}`
              : `/dashboard?project=${encodeURIComponent(project.id)}`,
            projectId: project.id,
            skipCeoAlert: true,
          }),
        }).catch(() => {});
      }

      studioToast.success('Project Saved', `"${formData.project_name}" updated successfully.`);
    } catch (err: any) {
      studioToast.error('Save Failed', err.message || 'Could not update project details.');
    } finally {
      setSaving(false);
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = commentInput.trim();
    if (!text || !project?.id) return;

    setPostingComment(true);
    try {
      const authorName = user?.full_name || user?.email || 'Studio Member';
      const { data: insertedNote, error } = await supabase
        .from('project_notes')
        .insert({
          project_id: project.id,
          content: text,
          author_name: authorName,
          category: 'comment',
        })
        .select('id, content, author_name, created_at, category')
        .maybeSingle();

      if (!error && insertedNote) {
        setActivityNotes((prev) => [insertedNote, ...prev]);
      } else {
        setActivityNotes((prev) => [
          {
            id: `local-${Date.now()}`,
            content: text,
            author_name: authorName,
            created_at: new Date().toISOString(),
            category: 'comment',
          },
          ...prev,
        ]);
      }

      let notifiedNames: string[] = [];
      if (text.includes('@')) {
        try {
          const mRes = await fetch('/api/notifications/mention', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text,
              taskTitle: `Project Comment · ${formData.project_name || project.project_name}`,
              priority: formData.priority,
              senderId: user?.id || null,
              senderName: authorName,
              senderEmail: user?.email,
              linkUrl: FEATURE_FLAGS.ENABLE_SCRUM_MASTER_VIEW
              ? `/projects/${project.id}`
              : `/dashboard?project=${encodeURIComponent(project.id)}`,
              projectId: project.id,
            }),
          });
          const mData = await mRes.json();
          if (mData?.success && Array.isArray(mData.notifiedNames)) {
            notifiedNames = mData.notifiedNames;
          }
        } catch {
          // non-blocking
        }
      }

      await dispatchCeoUpdate({
        projectId: project.id,
        senderId: user?.id || null,
        sourceModule: 'PROJECT_COMMENT',
        title: `${formData.project_name || project.project_name} · Comment`,
        message: `${authorName}: ${text}`,
        priority: formData.priority === 'Critical' || formData.priority === 'Urgent' ? formData.priority : 'Normal',
      });

      setCommentInput('');
      setCommentMentionToken(null);
      studioToast.success(
        'Comment Posted',
        notifiedNames.length > 0
          ? `Posted & sent email alerts to ${notifiedNames.join(', ')}.`
          : 'Added to project activity stream.'
      );
    } catch (err: any) {
      studioToast.error('Post Failed', err?.message || 'Could not post comment.');
    } finally {
      setPostingComment(false);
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
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 md:p-8 animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="glass-panel rounded-3xl w-full max-w-4xl max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150 text-[#053229] dark:text-[#E1D4C2]"
      >
        {/* =========================================================
            HEADER BAR
        ========================================================= */}
        <div className="bg-gradient-to-r from-[#053229] via-[#09473a] to-[#053229] text-[#E1D4C2] px-6 py-4.5 border-b border-white/15 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#10b981] to-[#0d9488] text-white font-black flex items-center justify-center text-base skeuo-btn shrink-0">
              <Compass className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#BCDDDC]">
                  {formData.company_name || 'Commission Details'} &bull; Internal Tool
                </span>
                {canEdit ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#10b981]/20 text-emerald-300 border border-[#10b981]/40">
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
            {/* Tactile Skeuomorphic Start / Stop Timer Control */}
            <div className="hidden md:flex items-center gap-1.5 px-2 py-1 rounded-xl bg-black/30 border border-white/15 shadow-[inset_0_2px_4px_rgba(0,0,0,0.4)]">
              <Clock className={`w-3.5 h-3.5 ${isTimerRunning ? 'text-emerald-400 animate-pulse' : 'text-[#BCDDDC]/70'}`} />
              <span className="font-mono text-xs font-bold text-white px-1">
                {formatElapsedClock(elapsedSeconds)}
              </span>
              <button
                type="button"
                onClick={handleToggleProjectTimer}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer skeuo-btn ${
                  isTimerRunning
                    ? 'bg-rose-600 hover:bg-rose-700 text-white'
                    : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                }`}
                title={isTimerRunning ? 'Stop Project Session Timer' : 'Start Project Session Timer'}
              >
                {isTimerRunning ? (
                  <>
                    <Square className="w-2.5 h-2.5 fill-current" />
                    <span>Stop</span>
                  </>
                ) : (
                  <>
                    <Play className="w-2.5 h-2.5 fill-current" />
                    <span>Start</span>
                  </>
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={handleOpenInFinance}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white/10 hover:bg-white/20 text-[#E1D4C2] border border-white/20 font-bold text-xs rounded-xl transition-all skeuo-btn cursor-pointer"
              title="Open this project inside Internal Tool Finance"
            >
              <IndianRupee className="w-3.5 h-3.5 text-[#10b981]" />
              <span>Open in Finance OS</span>
            </button>

            {canEdit && (
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-gradient-to-r from-[#10b981] to-[#0d9488] hover:brightness-110 text-white font-bold text-xs rounded-xl skeuo-btn cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Saving...' : 'Save Changes'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-[#E1D4C2] transition-colors cursor-pointer skeuo-btn"
              title="Close modal (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* =========================================================
            NAVIGATION TABS (.skeuo-well)
        ========================================================= */}
        <div className="border-b border-[#053229]/10 dark:border-white/10 px-6 py-2.5 flex items-center justify-between gap-3 overflow-x-auto shrink-0 select-none">
          <div className="skeuo-well p-1 rounded-xl flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab('details')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'details'
                  ? 'bg-[#053229] text-[#E1D4C2] dark:bg-[#10b981] dark:text-[#031410] skeuo-btn'
                  : 'text-[#355E58] dark:text-[#BCDDDC]/80 hover:text-[#053229] dark:hover:text-white'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>Project Overview</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('scope')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'scope'
                  ? 'bg-[#053229] text-[#E1D4C2] dark:bg-[#10b981] dark:text-[#031410] skeuo-btn'
                  : 'text-[#355E58] dark:text-[#BCDDDC]/80 hover:text-[#053229] dark:hover:text-white'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Scope & Description</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('intelligence')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'intelligence'
                  ? 'bg-[#053229] text-[#E1D4C2] dark:bg-[#10b981] dark:text-[#031410] skeuo-btn'
                  : 'text-[#355E58] dark:text-[#BCDDDC]/80 hover:text-[#053229] dark:hover:text-white'
              }`}
            >
              <StickyNote className="w-3.5 h-3.5" />
              <span>Notes & Next Steps</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('chat')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'chat'
                  ? 'bg-[#053229] text-[#E1D4C2] dark:bg-[#10b981] dark:text-[#031410] skeuo-btn'
                  : 'text-[#355E58] dark:text-[#BCDDDC]/80 hover:text-[#053229] dark:hover:text-white'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>💬 Team Chat &amp; Notes</span>
            </button>

            {(isCEO || isHR) && (
              <button
                type="button"
                onClick={() => setActiveTab('permissions')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                  activeTab === 'permissions'
                    ? 'bg-[#053229] text-[#E1D4C2] dark:bg-[#10b981] dark:text-[#031410] skeuo-btn'
                    : 'text-[#355E58] dark:text-[#BCDDDC]/80 hover:text-[#053229] dark:hover:text-white'
                }`}
              >
                <Shield className="w-3.5 h-3.5" />
                <span>Permissions & Team Access</span>
              </button>
            )}
          </div>

          <div className="hidden sm:flex items-center gap-2 text-xs font-mono text-[#355E58] dark:text-[#BCDDDC]">
            <span className="font-semibold text-[#053229] dark:text-[#E1D4C2]">Valuation:</span>
            <span className="text-emerald-700 dark:text-emerald-400 font-bold">{formatINR(formData.ticket_size)}</span>
          </div>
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
                    <CompanyAutocompleteInput
                      value={formData.company_name}
                      suggestions={existingCompanies}
                      onChange={(nextVal) => setFormData({ ...formData, company_name: nextVal })}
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

                {/* Ticket Size / Budget */}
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
              {/* Right-Hand / Activity Comment Stream with @Mention Notifications */}
              <div className="bg-white dark:bg-slate-900/60 border border-[#A78D78]/25 dark:border-sky-400/20 rounded-2xl p-5 space-y-3.5 shadow-2xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-sky-600 dark:text-[#38bdf8]" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#053229] dark:text-white">
                      Project Activity Stream &amp; @Mention Alerts
                    </h3>
                  </div>
                  <span className="text-[10px] font-mono text-[#355E58] dark:text-sky-300">
                    Type @Name to notify &amp; email teammates
                  </span>
                </div>

                <form onSubmit={handlePostComment} className="space-y-2 relative">
                  <MentionSuggestionPopover
                    query={commentMentionToken ? commentMentionToken.query : null}
                    profiles={teamProfiles}
                    onSelect={(profile) => {
                      if (!commentMentionToken) return;
                      const { nextValue, nextCursor } = insertMentionIntoText(
                        commentInput,
                        commentMentionToken,
                        profile
                      );
                      setCommentInput(nextValue);
                      setCommentMentionToken(null);
                      window.setTimeout(() => {
                        commentBoxRef.current?.focus();
                        commentBoxRef.current?.setSelectionRange(nextCursor, nextCursor);
                      }, 0);
                    }}
                  />

                  <div className="flex flex-col sm:flex-row gap-2">
                    <textarea
                      ref={commentBoxRef}
                      rows={2}
                      value={commentInput}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCommentInput(val);
                        setCommentMentionToken(getActiveMentionToken(val, e.target.selectionStart));
                      }}
                      onClick={(e) =>
                        setCommentMentionToken(
                          getActiveMentionToken(e.currentTarget.value, e.currentTarget.selectionStart)
                        )
                      }
                      placeholder="Write a project update or @Mention a team member (e.g. @Rohit review GFC drawings)..."
                      className="flex-1 px-3.5 py-2 bg-[#FAF8F5] dark:bg-slate-950/70 border border-[#A78D78]/30 dark:border-slate-700 rounded-xl text-xs text-[#053229] dark:text-white focus:outline-none focus:ring-1 focus:ring-sky-500"
                    />
                    <button
                      type="submit"
                      disabled={postingComment || !commentInput.trim()}
                      className="px-4 py-2 bg-[#053229] hover:bg-[#074337] dark:bg-sky-600 dark:hover:bg-sky-500 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 self-end sm:self-stretch"
                    >
                      {postingComment ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                      <span>Post &amp; Notify</span>
                    </button>
                  </div>
                </form>

                {activityNotes.length > 0 && (
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1 pt-1">
                    {activityNotes.map((note) => (
                      <div
                        key={note.id}
                        className="p-3 rounded-xl bg-[#FAF8F5] dark:bg-slate-950/60 border border-[#A78D78]/20 dark:border-white/10 space-y-1"
                      >
                        <div className="flex items-center justify-between text-[10px] font-mono text-[#355E58] dark:text-slate-400">
                          <span className="font-bold text-[#053229] dark:text-sky-300">
                            {note.author_name}
                          </span>
                          <span>
                            {new Date(note.created_at).toLocaleString('en-IN', {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        <p className="text-xs text-[#053229] dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                          {note.content}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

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

              {/* Next Steps / Action Items */}
              <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-5 space-y-3 shadow-2xs">
                <div className="flex items-center gap-2">
                  <ListTodo className="w-4 h-4 text-emerald-600" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#053229]">
                    Next Steps & Actionable Milestones
                  </h3>
                </div>
                {canEdit ? (
                  <textarea
                    rows={4}
                    value={nextSteps}
                    onChange={(e) => setNextSteps(e.target.value)}
                    placeholder="1. Release revised GFC layout drawings by Friday&#10;2. Site verification of HVAC ducting clearances&#10;3. Finalize sample board with client MD..."
                    className="w-full px-3.5 py-2.5 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl text-xs leading-relaxed text-[#053229] focus:outline-none focus:ring-1 focus:ring-[#053229] shadow-inner font-mono"
                  />
                ) : (
                  <div className="p-3.5 bg-[#FAF8F5] border border-[#A78D78]/20 rounded-xl text-xs text-[#053229] whitespace-pre-wrap font-mono">
                    {nextSteps || <span className="text-zinc-400 italic font-sans">No next steps defined yet.</span>}
                  </div>
                )}
              </div>

              {/* Meeting Notes */}
              <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-5 space-y-3 shadow-2xs">
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-purple-600" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#053229]">
                    Client & Stakeholder Meeting Notes
                  </h3>
                </div>
                {canEdit ? (
                  <textarea
                    rows={5}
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

          {/* TAB 3.5: LIVE INTER-DEPARTMENTAL TEAM CHAT & THEME STUDIO */}
          {activeTab === 'chat' && (
            <div className="space-y-4">
              <ProjectChatBox
                projectId={project.id}
                projectName={formData.project_name || project.project_name}
                assignedMemberNames={Array.from(
                  new Set([
                    ...teamMembers,
                    ...(formData.team || '')
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean),
                  ])
                )}
                heightClass="h-[520px]"
              />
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
              onClick={handleOpenInFinance}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#72B0AB]/15 hover:bg-[#72B0AB]/25 border border-[#72B0AB]/40 text-[#053229] rounded-xl text-xs font-bold transition-all cursor-pointer"
            >
              <IndianRupee className="w-3.5 h-3.5 text-[#053229]" />
              <span>₹ Open in Finance OS</span>
            </button>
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
