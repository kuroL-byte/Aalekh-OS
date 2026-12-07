'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';
import { isExecutiveRole } from '@/lib/projectAccess';
import { FEATURE_FLAGS } from '@/lib/featureFlags';
import type { HrProjectNote } from '@/app/api/project-details/route';
import type { DailyTask } from '@/app/api/tasks/daily/route';
import ProjectChatBox from '@/components/ProjectChatBox';
import { studioToast } from '@/lib/toast';
import { formatISTTime, toIstIsoTimestamp } from '@/lib/shiftGovernance';
import {
  formatMeetingTimeRange,
  formatShortDate,
  normalizeMeetingTimeHHMM,
  sortMeetingsChronologically,
  MEETING_MODE_OPTIONS,
  MeetingMode,
  getMeetingModeMeta,
  type ProjectMeetingItem,
} from '@/lib/projectMilestones';
import TimePicker12h from '@/components/TimePicker12h';
import { dispatchCeoUpdate } from '@/lib/ceoNotifications';
import {
  PROJECT_HIGHLIGHT_THEMES,
  PROJECT_HIGHLIGHTS_EVENT,
  ProjectHighlightThemeId,
  getHighlightTheme,
  getProjectHighlights,
  setProjectHighlight,
} from '@/lib/projectHighlights';
import {
  X,
  Send,
  Calendar,
  Kanban,
  ArrowRight,
  Palette,
  AtSign,
  Plus,
  Check,
  Clock,
  Tag,
  FileText,
  Users,
  Trash2,
  MessageSquare,
  Edit2,
  Lock,
  Sparkles,
  Target,
  CheckCircle2,
  Circle,
} from 'lucide-react';

export interface ProjectDossierData {
  id: string;
  project_code: string;
  project_name: string;
  company_name?: string;
  client_name?: string;
  ticket_size: number;
  current_stage: string;
  status: string;
  project_owner?: string;
  team?: string;
  location?: string;
  priority?: string;
}

export interface ProjectNoteItem {
  id: string;
  project_id: string;
  content: string;
  author_name: string;
  category?: string;
  created_at: string;
}

interface StudioEmployee {
  id: string;
  full_name: string;
  email: string;
  department?: string;
  designation?: string;
}

type EntryMode = 'general' | 'meeting' | 'task' | 'sprint' | 'meeting_notes' | 'action_item';

const ENTRY_MODES: { id: EntryMode; label: string; category: string }[] = [
  { id: 'general', label: 'General Note', category: 'executive_update' },
  { id: 'meeting', label: 'Schedule Meeting', category: 'meeting' },
  { id: 'task', label: 'New Task', category: 'task_scheduled' },
  { id: 'sprint', label: 'Sprint Task', category: 'sprint_task' },
  { id: 'meeting_notes', label: 'Meeting Notes', category: 'meeting_notes' },
  { id: 'action_item', label: 'Action Item', category: 'action_item' },
];

const DEFAULT_SUB_OPTIONS = [
  'Design Review',
  'Client Decision',
  'Site Escalation',
  'Billing / BOQ',
  'Follow-up Required',
  'Internal Sync',
];

const SUB_OPTIONS_STORAGE_KEY = 'archemist_dossier_suboptions_v1';

interface ProjectDossierDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  project: ProjectDossierData | null;
}

export default function ProjectDossierDrawer({
  isOpen,
  onClose,
  project,
}: ProjectDossierDrawerProps) {
  const router = useRouter();
  const { user } = useAuth();
  const supabase = useMemo(() => createClient(), []);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const isHrUser = (user?.department || '').toLowerCase().trim() === 'hr';
  const isCeoOrExec = isExecutiveRole(
    user?.department,
    user?.role_title,
    user?.designation,
    user?.email,
    user?.full_name
  );

  const [notes, setNotes] = useState<ProjectNoteItem[]>([]);
  const [hasMoreNotes, setHasMoreNotes] = useState<boolean>(false);
  const [loadingOlderNotes, setLoadingOlderNotes] = useState<boolean>(false);
  const [drawerTab, setDrawerTab] = useState<'dossier' | 'chat'>('dossier');
  const [loadingNotes, setLoadingNotes] = useState<boolean>(false);
  const [newNoteContent, setNewNoteContent] = useState<string>('');
  const [isSubmittingNote, setIsSubmittingNote] = useState<boolean>(false);

  // Synced HR Notes & CEO Comments State
  const [hrNotes, setHrNotes] = useState<HrProjectNote[]>([]);
  const [loadingHrNotes, setLoadingHrNotes] = useState<boolean>(false);
  const [hrNoteDraft, setHrNoteDraft] = useState<string>('');
  const [savingHrNote, setSavingHrNote] = useState<boolean>(false);
  const [editingHrNoteId, setEditingHrNoteId] = useState<string | null>(null);
  const [editingHrNoteText, setEditingHrNoteText] = useState<string>('');
  const [ceoCommentDrafts, setCeoCommentDrafts] = useState<Record<string, string>>({});
  const [postingCommentId, setPostingCommentId] = useState<string | null>(null);

  // Highlight Theme State
  const [activeHighlightId, setActiveHighlightId] = useState<ProjectHighlightThemeId>('none');

  // Entry Mode & Meeting Fields
  const [entryMode, setEntryMode] = useState<EntryMode>('general');
  const [meetingTitle, setMeetingTitle] = useState<string>('');
  const [meetingDate, setMeetingDate] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [meetingTime, setMeetingTime] = useState<string>('11:00');
  const [meetingEndTime, setMeetingEndTime] = useState<string>('');
  const [meetingReminder, setMeetingReminder] = useState<string>('30');
  const [meetingLink, setMeetingLink] = useState<string>('');

  // Project Deadline & Linked Tasks State
  const [projectDeadline, setProjectDeadline] = useState<string>('');
  const [savingDeadline, setSavingDeadline] = useState<boolean>(false);
  const [linkedProjectTasks, setLinkedProjectTasks] = useState<DailyTask[]>([]);
  const [taskStartTime, setTaskStartTime] = useState<string>('');
  const [taskEndTime, setTaskEndTime] = useState<string>('');

  // Scheduled Meetings State (Chronological Display + Edit)
  const [scheduledMeetings, setScheduledMeetings] = useState<ProjectMeetingItem[]>([]);
  const [loadingMeetings, setLoadingMeetings] = useState<boolean>(false);
  const [editingMeetingId, setEditingMeetingId] = useState<string | null>(null);
  const [editMeetingTitle, setEditMeetingTitle] = useState<string>('');
  const [editMeetingDate, setEditMeetingDate] = useState<string>('');
  const [editMeetingStartTime, setEditMeetingStartTime] = useState<string>('');
  const [editMeetingEndTime, setEditMeetingEndTime] = useState<string>('');
  const [editMeetingNotes, setEditMeetingNotes] = useState<string>('');
  const [editMeetingMode, setEditMeetingMode] = useState<MeetingMode>('in_office');
  const [editMeetingLocation, setEditMeetingLocation] = useState<string>('');
  const [meetingMode, setMeetingMode] = useState<MeetingMode>('in_office');
  const [meetingLocation, setMeetingLocation] = useState<string>('');
  const [sprintCategory, setSprintCategory] = useState<'architecture' | 'site' | 'procurement' | 'approvals' | 'commercials' | 'snag'>('architecture');
  const [sprintPoints, setSprintPoints] = useState<number>(3);
  const [savingMeetingId, setSavingMeetingId] = useState<string | null>(null);

  // Schedule Task Fields (Start Date + End Date Deadline + Employee Assignee)
  const [taskTitle, setTaskTitle] = useState<string>('');
  const [taskAssigneeId, setTaskAssigneeId] = useState<string>('');
  const [taskStartDate, setTaskStartDate] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [taskEndDate, setTaskEndDate] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [taskPriority, setTaskPriority] = useState<'Normal' | 'High' | 'Urgent' | 'Critical'>('High');

  // Sub-Options as Selectable + Custom Addable Choices
  const [availableSubOptions, setAvailableSubOptions] = useState<string[]>(DEFAULT_SUB_OPTIONS);
  const [selectedSubOptions, setSelectedSubOptions] = useState<string[]>([]);
  const [newSubOptionInput, setNewSubOptionInput] = useState<string>('');
  const [showAddSubOption, setShowAddSubOption] = useState<boolean>(false);

  // Employee Mentions (@Employee)
  const [employees, setEmployees] = useState<StudioEmployee[]>([]);
  const [mentionedEmployees, setMentionedEmployees] = useState<StudioEmployee[]>([]);
  const [showMentionPicker, setShowMentionPicker] = useState<boolean>(false);
  const [mentionSearch, setMentionSearch] = useState<string>('');

  // Inline @mention autocomplete inside textarea
  const [inlineMentionQuery, setInlineMentionQuery] = useState<string | null>(null);
  const [inlineMentionIndex, setInlineMentionIndex] = useState<number>(0);

  // Load saved custom sub-options on mount
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const t = window.setTimeout(() => {
      try {
        const saved = window.localStorage.getItem(SUB_OPTIONS_STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setAvailableSubOptions(
              Array.from(new Set([...DEFAULT_SUB_OPTIONS, ...parsed.map(String)]))
            );
          }
        }
      } catch {
        // ignore storage errors
      }
    }, 0);
    return () => window.clearTimeout(t);
  }, []);

  // Sync highlight theme when drawer opens or highlights change elsewhere
  useEffect(() => {
    if (!project?.id) return;
    const syncHighlight = () => {
      const map = getProjectHighlights();
      setActiveHighlightId(map[String(project.id)] || 'none');
    };
    syncHighlight();
    window.addEventListener(PROJECT_HIGHLIGHTS_EVENT, syncHighlight);
    return () => window.removeEventListener(PROJECT_HIGHLIGHTS_EVENT, syncHighlight);
  }, [project?.id, isOpen]);

  // Fetch studio employees for @mentions
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    async function loadEmployees() {
      try {
        const res = await fetch('/api/hr/employees');
        const json = await res.json();
        if (!cancelled && json?.success && Array.isArray(json.employees)) {
          const activeList: StudioEmployee[] = (json.employees as Array<Record<string, unknown>>)
            .filter((emp) => emp.is_active !== false && (emp.full_name || emp.email))
            .map((emp) => ({
              id: String(emp.id),
              full_name: String(emp.full_name || String(emp.email || '').split('@')[0] || 'Team Member'),
              email: String(emp.email || ''),
              department: String(emp.department || ''),
              designation: String(emp.designation || emp.role_title || ''),
            }));
          setEmployees(activeList);
          return;
        }
      } catch {
        // fallback below
      }

      try {
        const { data } = await supabase
          .from('user_profiles')
          .select('id, full_name, email, department, role_title')
          .order('full_name', { ascending: true });
        if (!cancelled && Array.isArray(data)) {
          setEmployees(
            (data as Array<Record<string, unknown>>).map((prof) => ({
              id: String(prof.id),
              full_name: String(prof.full_name || String(prof.email || '').split('@')[0] || 'Team Member'),
              email: String(prof.email || ''),
              department: String(prof.department || ''),
              designation: String(prof.role_title || ''),
            }))
          );
        }
      } catch {
        // ignore fallback failure
      }
    }

    loadEmployees();
    return () => {
      cancelled = true;
    };
  }, [isOpen, supabase]);

  // Load project notes + synced HR Notes + Scheduled Meetings + Linked Project Tasks
  const loadScheduledMeetings = React.useCallback(async (projectId: string) => {
    setLoadingMeetings(true);
    try {
      const [res, tasksRes] = await Promise.all([
        fetch(
          `/api/project-details?projectId=${encodeURIComponent(projectId)}`,
          { cache: 'no-store' }
        ),
        fetch(
          `/api/tasks/daily?projectId=${encodeURIComponent(projectId)}&userId=ALL&range=all`,
          { cache: 'no-store' }
        )
          .then((r) => r.json())
          .catch(() => null),
      ]);
      const json = await res.json();
      const raw = json?.details?.scheduled_meetings;
      if (json?.success && Array.isArray(raw)) {
        setScheduledMeetings(sortMeetingsChronologically(raw as ProjectMeetingItem[]));
      } else {
        setScheduledMeetings([]);
      }
      if (json?.success && json?.details?.project_deadline) {
        setProjectDeadline(String(json.details.project_deadline));
      } else {
        setProjectDeadline('');
      }
      if (tasksRes?.success && Array.isArray(tasksRes.tasks)) {
        setLinkedProjectTasks(tasksRes.tasks);
      } else {
        setLinkedProjectTasks([]);
      }
    } catch {
      setScheduledMeetings([]);
      setLinkedProjectTasks([]);
    } finally {
      setLoadingMeetings(false);
    }
  }, []);

  const loadHrNotes = React.useCallback(async (projectId: string) => {
    setLoadingHrNotes(true);
    try {
      const res = await fetch(
        `/api/hr/project-notes?projectId=${encodeURIComponent(projectId)}`,
        { cache: 'no-store' }
      );
      const json = await res.json();
      if (json?.success && Array.isArray(json.notes)) {
        setHrNotes(json.notes);
      } else {
        setHrNotes([]);
      }
    } catch {
      setHrNotes([]);
    } finally {
      setLoadingHrNotes(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen || !project?.id) return;

    async function fetchNotes() {
      setLoadingNotes(true);
      try {
        const { data, error } = await supabase
          .from('project_notes')
          .select('id, project_id, user_id, author_name, department, note_type, category, content, created_at')
          .eq('project_id', project!.id)
          .order('created_at', { ascending: false })
          .limit(51);

        if (!error && data) {
          setHasMoreNotes(data.length > 50);
          setNotes(data.slice(0, 50));
        } else {
          setNotes([
            {
              id: 'note_default_1',
              project_id: project!.id,
              content: `Milestone Completed: @${project!.project_owner || 'Rohit Kadam'} (Scheduled Review: Nov 18, 2026)`,
              author_name: 'Anagh Kulkarni',
              created_at: '2026-11-13T10:00:00Z',
            },
          ]);
        }
      } catch {
        setNotes([
          {
            id: 'note_default_1',
            project_id: project!.id,
            content: `Milestone Completed: @${project!.project_owner || 'Rohit Kadam'} (Scheduled Review: Nov 18, 2026)`,
            author_name: 'Anagh Kulkarni',
            created_at: '2026-11-13T10:00:00Z',
          },
        ]);
      } finally {
        setLoadingNotes(false);
      }
    }

    const initTimer = window.setTimeout(() => {
      void fetchNotes();
      void loadHrNotes(project.id);
      void loadScheduledMeetings(project.id);
    }, 0);

    const channel = supabase
      .channel(`dossier_hr_notes_${project.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'project_notes',
          filter: `project_id=eq.${project.id}`,
        },
        () => {
          void fetchNotes();
          void loadHrNotes(project.id);
        }
      )
      .subscribe();

    const onHrNotesSync = () => loadHrNotes(project.id);
    window.addEventListener('archemist_hr_notes_updated', onHrNotesSync);

    return () => {
      window.clearTimeout(initTimer);
      supabase.removeChannel(channel);
      window.removeEventListener('archemist_hr_notes_updated', onHrNotesSync);
    };
  }, [isOpen, project, supabase, loadHrNotes, loadScheduledMeetings]);

  const handleAddHrNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!project?.id || !hrNoteDraft.trim() || !isHrUser) return;
    setSavingHrNote(true);
    try {
      const res = await fetch('/api/hr/project-notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_note',
          projectId: project.id,
          projectName: project.project_name,
          content: hrNoteDraft.trim(),
          userId: user?.id,
          userEmail: user?.email,
          userName: user?.full_name || user?.email,
          userDepartment: user?.department,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to post HR Note');

      setHrNotes(data.notes || []);
      setHrNoteDraft('');
      window.dispatchEvent(new Event('archemist_hr_notes_updated'));
      studioToast.success('HR Note Added', 'Synced with HR Commission Sheet & CEO Dashboard.');
    } catch (err: unknown) {
      studioToast.error('Save Failed', err instanceof Error ? err.message : 'Unable to add HR note');
    } finally {
      setSavingHrNote(false);
    }
  };

  const handleSaveEditHrNote = async (noteId: string) => {
    if (!project?.id || !editingHrNoteText.trim() || !isHrUser) return;
    setSavingHrNote(true);
    try {
      const res = await fetch('/api/hr/project-notes', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: project.id,
          noteId,
          content: editingHrNoteText.trim(),
          userId: user?.id,
          userEmail: user?.email,
          userName: user?.full_name || user?.email,
          userDepartment: user?.department,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to update HR note');
      setHrNotes(data.notes || []);
      setEditingHrNoteId(null);
      setEditingHrNoteText('');
      window.dispatchEvent(new Event('archemist_hr_notes_updated'));
      studioToast.success('HR Note Updated', 'Changes synced to HR Sheet.');
    } catch (err: unknown) {
      studioToast.error('Update Failed', err instanceof Error ? err.message : 'Unable to update HR note');
    } finally {
      setSavingHrNote(false);
    }
  };

  const handleDeleteHrNote = async (noteId: string) => {
    if (!project?.id || !isHrUser) return;
    try {
      const qs = new URLSearchParams({
        projectId: project.id,
        noteId,
        ...(user?.id ? { userId: user.id } : {}),
        ...(user?.email ? { userEmail: user.email } : {}),
        ...(user?.department ? { userDepartment: user.department } : {}),
      });
      const res = await fetch(`/api/hr/project-notes?${qs.toString()}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Delete failed');
      setHrNotes(data.notes || []);
      window.dispatchEvent(new Event('archemist_hr_notes_updated'));
      studioToast.info('HR Note Deleted', 'Removed from synced HR notes.');
    } catch (err: unknown) {
      studioToast.error('Delete Failed', err instanceof Error ? err.message : 'Unable to delete HR note');
    }
  };

  const handlePostCeoComment = async (noteId: string) => {
    const commentText = (ceoCommentDrafts[noteId] || '').trim();
    if (!project?.id || !commentText || !isCeoOrExec) return;
    setPostingCommentId(noteId);
    try {
      const res = await fetch('/api/hr/project-notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'add_comment',
          projectId: project.id,
          projectName: project.project_name,
          noteId,
          content: commentText,
          userId: user?.id,
          userEmail: user?.email,
          userName: user?.full_name || user?.email,
          userDepartment: user?.department,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to add comment');

      setHrNotes(data.notes || []);
      setCeoCommentDrafts((prev) => ({ ...prev, [noteId]: '' }));
      window.dispatchEvent(new Event('archemist_hr_notes_updated'));
      studioToast.success('Comment Synced', 'Your comment is visible on HR Viewable Sheet.');
    } catch (err: unknown) {
      studioToast.error('Comment Failed', err instanceof Error ? err.message : 'Unable to post comment');
    } finally {
      setPostingCommentId(null);
    }
  };

  // Reset transient inputs when switching project
  useEffect(() => {
    if (!isOpen) return;
    const t = window.setTimeout(() => {
      setInlineMentionQuery(null);
      setShowMentionPicker(false);
      setMentionSearch('');
    }, 0);
    return () => window.clearTimeout(t);
  }, [isOpen, project?.id]);

  const activeTheme = getHighlightTheme(activeHighlightId);

  const filteredInlineEmployees = useMemo(() => {
    if (inlineMentionQuery === null) return [];
    const q = inlineMentionQuery.toLowerCase();
    return employees
      .filter(
        (e) =>
          e.full_name.toLowerCase().includes(q) ||
          (e.department || '').toLowerCase().includes(q) ||
          (e.email || '').toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [employees, inlineMentionQuery]);

  const filteredPickerEmployees = useMemo(() => {
    const q = mentionSearch.trim().toLowerCase();
    if (!q) return employees;
    return employees.filter(
      (e) =>
        e.full_name.toLowerCase().includes(q) ||
        (e.department || '').toLowerCase().includes(q) ||
        (e.email || '').toLowerCase().includes(q)
    );
  }, [employees, mentionSearch]);

  if (!isOpen || !project) return null;

  const handleSelectHighlight = (themeId: ProjectHighlightThemeId) => {
    setProjectHighlight(project.id, themeId);
    setActiveHighlightId(themeId);
    const chosen = getHighlightTheme(themeId);
    studioToast.success(
      themeId === 'none' ? 'Highlight Cleared' : `Highlighted: ${chosen.label}`,
      `${project.project_name} updated in Master Commission Matrix.`
    );
  };

  const toggleSubOption = (opt: string) => {
    setSelectedSubOptions((prev) =>
      prev.includes(opt) ? prev.filter((item) => item !== opt) : [...prev, opt]
    );
  };

  const handleAddCustomSubOption = () => {
    const cleaned = newSubOptionInput.trim();
    if (!cleaned) return;
    if (!availableSubOptions.some((o) => o.toLowerCase() === cleaned.toLowerCase())) {
      const updated = [...availableSubOptions, cleaned];
      setAvailableSubOptions(updated);
      try {
        window.localStorage.setItem(SUB_OPTIONS_STORAGE_KEY, JSON.stringify(updated));
      } catch {
        // ignore storage errors
      }
    }
    if (!selectedSubOptions.includes(cleaned)) {
      setSelectedSubOptions((prev) => [...prev, cleaned]);
    }
    setNewSubOptionInput('');
    setShowAddSubOption(false);
  };

  const handleRemoveCustomSubOption = (opt: string) => {
    if (DEFAULT_SUB_OPTIONS.includes(opt)) return;
    const updated = availableSubOptions.filter((o) => o !== opt);
    setAvailableSubOptions(updated);
    setSelectedSubOptions((prev) => prev.filter((o) => o !== opt));
    try {
      window.localStorage.setItem(SUB_OPTIONS_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // ignore storage errors
    }
  };

  const handleToggleEmployeeMention = (emp: StudioEmployee, insertTag = false) => {
    const already = mentionedEmployees.some((m) => m.id === emp.id);
    if (already && !insertTag) {
      setMentionedEmployees((prev) => prev.filter((m) => m.id !== emp.id));
      return;
    }

    if (!already) {
      setMentionedEmployees((prev) => [...prev, emp]);
    }

    if (insertTag) {
      const tag = `@${emp.full_name}`;
      if (!newNoteContent.includes(tag)) {
        setNewNoteContent((prev) => {
          const spacer = prev && !prev.endsWith(' ') && !prev.endsWith('\n') ? ' ' : '';
          return `${prev}${spacer}${tag} `;
        });
      }
    }
  };

  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setNewNoteContent(val);

    const cursor = e.target.selectionStart ?? val.length;
    const textBeforeCursor = val.slice(0, cursor);
    const match = textBeforeCursor.match(/(?:^|\s)@([A-Za-z0-9._\s]{0,28})$/);

    if (match) {
      setInlineMentionQuery(match[1].trimStart());
      setInlineMentionIndex(0);
    } else {
      setInlineMentionQuery(null);
    }
  };

  const handleInsertInlineMention = (emp: StudioEmployee) => {
    const textarea = textareaRef.current;
    const val = newNoteContent;
    const cursor = textarea?.selectionStart ?? val.length;
    const textBeforeCursor = val.slice(0, cursor);
    const textAfterCursor = val.slice(cursor);

    const replacedBefore = textBeforeCursor.replace(
      /(^|\s)@([A-Za-z0-9._\s]{0,28})$/,
      `$1@${emp.full_name} `
    );

    const nextText = `${replacedBefore}${textAfterCursor}`;
    setNewNoteContent(nextText);
    setInlineMentionQuery(null);

    if (!mentionedEmployees.some((m) => m.id === emp.id)) {
      setMentionedEmployees((prev) => [...prev, emp]);
    }

    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(replacedBefore.length, replacedBefore.length);
      }
    });
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (inlineMentionQuery === null || filteredInlineEmployees.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setInlineMentionIndex((prev) => (prev + 1) % filteredInlineEmployees.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setInlineMentionIndex(
        (prev) => (prev - 1 + filteredInlineEmployees.length) % filteredInlineEmployees.length
      );
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      handleInsertInlineMention(filteredInlineEmployees[inlineMentionIndex]);
    } else if (e.key === 'Escape') {
      setInlineMentionQuery(null);
    }
  };

  const handlePostNote = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawBody = newNoteContent.trim();
    const isMeetingFlow = entryMode === 'meeting' || entryMode === 'meeting_notes';
    const isSprintFlow = entryMode === 'sprint';
    const isTaskFlow = entryMode === 'task';
    if (
      !rawBody &&
      !(isMeetingFlow && meetingTitle.trim()) &&
      !((isTaskFlow || isSprintFlow) && taskTitle.trim())
    ) {
      return;
    }

    if (isMeetingFlow) {
      const cleanStart = normalizeMeetingTimeHHMM(meetingTime);
      const cleanEnd = normalizeMeetingTimeHHMM(meetingEndTime);
      if (cleanStart && cleanEnd && cleanEnd < cleanStart) {
        studioToast.error('Invalid Time Range', 'Meeting end time cannot be earlier than start time.');
        return;
      }
    }

    if (isTaskFlow || isSprintFlow) {
      if (taskStartDate && taskEndDate && taskEndDate < taskStartDate) {
        studioToast.error('Invalid Dates', 'End date (deadline) cannot be earlier than start date.');
        return;
      }
      if (isTaskFlow && !taskAssigneeId && mentionedEmployees.length === 0) {
        studioToast.error('Select Employee', 'Please select an employee to schedule this task for.');
        return;
      }
    }

    setIsSubmittingNote(true);
    try {
      const { data: userRes } = await supabase.auth.getUser();
      const actorId = userRes?.user?.id || null;
      let authorName = userRes?.user?.email || 'CEO / Executive';

      if (actorId) {
        const currentEmp = employees.find((emp) => emp.id === actorId);
        if (currentEmp?.full_name) {
          authorName = currentEmp.full_name;
        }
      }

      // Collect both explicitly tagged employees and any @Name typed directly in the text
      const resolvedMentionMap = new Map<string, StudioEmployee>();
      mentionedEmployees.forEach((emp) => resolvedMentionMap.set(emp.id, emp));
      if ((isTaskFlow || isSprintFlow) && taskAssigneeId) {
        const assignedEmp = employees.find((emp) => emp.id === taskAssigneeId);
        if (assignedEmp) resolvedMentionMap.set(assignedEmp.id, assignedEmp);
      }
      const lowerContent = `${meetingTitle} ${taskTitle} ${rawBody}`.toLowerCase();
      employees.forEach((emp) => {
        if (emp.full_name && lowerContent.includes(`@${emp.full_name.toLowerCase()}`)) {
          resolvedMentionMap.set(emp.id, emp);
        }
      });
      const finalMentions = Array.from(resolvedMentionMap.values());

      const cleanMeetingStart = isMeetingFlow ? normalizeMeetingTimeHHMM(meetingTime) : '';
      const cleanMeetingEnd = isMeetingFlow ? normalizeMeetingTimeHHMM(meetingEndTime) : '';
      const formattedMeetingTimeRange = isMeetingFlow
        ? formatMeetingTimeRange(cleanMeetingStart || meetingTime, cleanMeetingEnd)
        : '';

      const modeConfig = ENTRY_MODES.find((m) => m.id === entryMode) || ENTRY_MODES[0];
      const headerParts: string[] = [];
      if (entryMode !== 'general') {
        headerParts.push(modeConfig.label);
      }
      if (selectedSubOptions.length > 0) {
        headerParts.push(selectedSubOptions.join(', '));
      }
      if (isMeetingFlow && meetingDate) {
        headerParts.push(
          `${meetingDate}${cleanMeetingStart ? ` · ${formattedMeetingTimeRange}` : ''}`
        );
      }
      if (isTaskFlow) {
        headerParts.push(`Start: ${taskStartDate}`);
        headerParts.push(`Deadline: ${taskEndDate}`);
        headerParts.push(`Priority: ${taskPriority}`);
      }

      const lines: string[] = [];
      if (headerParts.length > 0) {
        lines.push(`[${headerParts.join(' · ')}]`);
      }
      if (isMeetingFlow && meetingTitle.trim()) {
        lines.push(`Meeting: ${meetingTitle.trim()}`);
      }
      if (isTaskFlow) {
        const primaryEmp = employees.find((emp) => emp.id === taskAssigneeId) || finalMentions[0];
        if (primaryEmp) {
          lines.push(`Assigned To: @${primaryEmp.full_name}`);
        }
        if (taskTitle.trim()) {
          lines.push(`Task: ${taskTitle.trim()}`);
        }
      }
      if (rawBody) {
        lines.push(rawBody);
      }
      if (finalMentions.length > 0) {
        const notAlreadyInline = finalMentions.filter(
          (emp) => !rawBody.toLowerCase().includes(`@${emp.full_name.toLowerCase()}`)
        );
        if (notAlreadyInline.length > 0 && !isTaskFlow) {
          lines.push(`Mentioned: ${notAlreadyInline.map((emp) => `@${emp.full_name}`).join(', ')}`);
        }
      }

      const formattedContent = lines.join('\n');

      // 1. Save into project_notes timeline
      const { data, error } = await supabase
        .from('project_notes')
        .insert({
          project_id: project.id,
          content: formattedContent,
          author_name: authorName,
          category: modeConfig.category,
        })
        .select();

      if (!error && data && data.length > 0) {
        setNotes((prev) => {
          const inserted = data[0];
          return prev.some((n) => n.id === inserted.id) ? prev : [inserted, ...prev];
        });
      } else {
        const localId = `note_${Date.now()}`;
        setNotes((prev) => [
          {
            id: localId,
            project_id: project.id,
            content: formattedContent,
            author_name: authorName,
            category: modeConfig.category,
            created_at: new Date().toISOString(),
          },
          ...prev,
        ]);
      }

      // 2. Sync Meeting / Meeting Notes into /api/project-details
      if (isMeetingFlow) {
        try {
          const detailRes = await fetch(
            `/api/project-details?projectId=${encodeURIComponent(project.id)}`
          );
          const detailJson = await detailRes.json();
          const existingDetails = detailJson?.details || {};

          const attendeeNames = finalMentions.map((m) => m.full_name);
          const resolvedMeetingDate = meetingDate || new Date().toISOString().slice(0, 10);
          const nextMeetingItem: ProjectMeetingItem = {
            id: `mtg_${Date.now()}`,
            title: meetingTitle.trim() || `${project.project_name} ${modeConfig.label}`,
            meeting_date: resolvedMeetingDate,
            meeting_time: cleanMeetingStart || null,
            end_time: cleanMeetingEnd || null,
            start_at:
              cleanMeetingStart && resolvedMeetingDate
                ? toIstIsoTimestamp(resolvedMeetingDate, cleanMeetingStart)
                : null,
            end_at:
              cleanMeetingEnd && resolvedMeetingDate
                ? toIstIsoTimestamp(resolvedMeetingDate, cleanMeetingEnd)
                : null,
            attendees: attendeeNames.join(', ') || null,
            attendee_ids: finalMentions.map((m) => m.id),
            attendee_emails: finalMentions.map((m) => m.email).filter(Boolean),
            notes: rawBody || null,
            meeting_mode: meetingMode,
            meeting_location: meetingLocation.trim() || null,
            meeting_link: meetingLink.trim() || null,
            reminder_minutes: meetingReminder ? Number(meetingReminder) : null,
            reminder_method: 'both',
            created_by_id: actorId,
            created_by_name: authorName,
            created_at: new Date().toISOString(),
          };

          const existingMeetings: ProjectMeetingItem[] = Array.isArray(
            existingDetails.scheduled_meetings
          )
            ? existingDetails.scheduled_meetings
            : [];
          const nextMeetingsList =
            entryMode === 'meeting'
              ? sortMeetingsChronologically([nextMeetingItem, ...existingMeetings])
              : sortMeetingsChronologically(existingMeetings);

          const updatedMeetingNotesBlock =
            entryMode === 'meeting_notes' || rawBody
              ? `${existingDetails.meeting_notes ? `${existingDetails.meeting_notes}\n\n` : ''}--- ${
                  nextMeetingItem.title
                } (${nextMeetingItem.meeting_date}${
                  cleanMeetingStart ? ` · ${formattedMeetingTimeRange}` : ''
                })${
                  selectedSubOptions.length > 0 ? ` [${selectedSubOptions.join(', ')}]` : ''
                } ---\n${
                  attendeeNames.length > 0 ? `Attendees: ${attendeeNames.join(', ')}\n` : ''
                }${rawBody}`
              : existingDetails.meeting_notes || '';

          await fetch('/api/project-details', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              projectId: project.id,
              updatedBy: authorName,
              details: {
                project_name: project.project_name,
                company_name: project.company_name || undefined,
                scheduled_meetings: nextMeetingsList,
                meeting_notes: updatedMeetingNotesBlock,
              },
            }),
          });
          if (entryMode === 'meeting') {
            setScheduledMeetings(nextMeetingsList);
          }
        } catch (syncErr) {
          console.warn('Non-blocking project-details meeting sync:', syncErr);
        }
      }

      // 2b. Create Scheduled Task(s) with Start Date, End Date (Deadline), Time A-B & Project Link in daily_tasks
      if (isTaskFlow && finalMentions.length > 0) {
        try {
          const cleanTaskLabel = taskTitle.trim() || rawBody.slice(0, 120);
          await Promise.all(
            finalMentions.map((emp) =>
              fetch('/api/tasks/daily', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  userId: emp.id,
                  title: cleanTaskLabel,
                  task_date: taskStartDate,
                  start_date: taskStartDate,
                  due_date: taskEndDate,
                  start_time: taskStartTime || null,
                  end_time: taskEndTime || null,
                  project_id: project.id,
                  project_name: project.project_name,
                  priority: taskPriority,
                  status: 'pending',
                  senderId: actorId,
                  senderName: authorName,
                  linkUrl: FEATURE_FLAGS.ENABLE_SCRUM_MASTER_VIEW
                    ? `/projects/${project.id}`
                    : '/tasks',
                  explicitRecipientIds: [emp.id],
                }),
              })
            )
          );
          void loadScheduledMeetings(project.id);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new Event('archemist_tasks_updated'));
          }
        } catch (taskErr) {
          console.warn('Non-blocking scheduled task creation warning:', taskErr);
        }
      }

      // 2c. Create Sprint Task on Scrum Board when entryMode === 'sprint'
      if (isSprintFlow) {
        try {
          const assignedEmp = employees.find((emp) => emp.id === taskAssigneeId) || finalMentions[0] || null;
          await fetch(`/api/projects/${encodeURIComponent(project.id)}/scrum`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'create_task',
              task: {
                title: taskTitle.trim() || rawBody.slice(0, 120),
                description: rawBody || undefined,
                category: sprintCategory,
                priority: taskPriority,
                storyPoints: sprintPoints,
                assigneeName: assignedEmp?.full_name || authorName,
                dueDate: taskEndDate || undefined,
                startTime: taskStartTime || undefined,
                endTime: taskEndTime || undefined,
              },
            }),
          });
        } catch (sprintErr) {
          console.warn('Non-blocking sprint task creation warning:', sprintErr);
        }
      }

      // 3. Notify mentioned / scheduled employees via single unified channel (no duplicate bell/CEO alerts)
      if (!isTaskFlow && !isSprintFlow && (finalMentions.length > 0 || rawBody.includes('@'))) {
        try {
          await fetch('/api/notifications/mention', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text: rawBody || formattedContent,
              taskTitle:
                entryMode === 'meeting'
                  ? `Meeting: ${meetingTitle.trim() || project.project_name}${
                      cleanMeetingStart ? ` (${formattedMeetingTimeRange})` : ''
                    }`
                  : entryMode === 'meeting_notes'
                  ? `Meeting Notes: ${project.project_name}`
                  : `${project.project_name} · ${modeConfig.label}`,
              dueDate: isMeetingFlow ? meetingDate : undefined,
              priority: selectedSubOptions.includes('Site Escalation') ? 'Urgent' : 'Normal',
              senderId: actorId || null,
              senderName: authorName,
              senderEmail: user?.email,
              linkUrl: isMeetingFlow
                ? '/calendar'
                : FEATURE_FLAGS.ENABLE_SCRUM_MASTER_VIEW
                ? `/projects/${project.id}`
                : `/dashboard?project=${encodeURIComponent(project.id)}`,
              projectId: project.id,
              explicitRecipientIds: finalMentions.map((m) => m.id),
              skipCeoAlert: true,
            }),
          });
        } catch (notifyErr) {
          console.warn('Non-blocking mention notification failure:', notifyErr);
        }
      }

      // 4. Broadcast executive update
      dispatchCeoUpdate({
        projectId: project.id,
        senderId: actorId,
        sourceModule: isMeetingFlow ? 'MEETING_DOSSIER' : isTaskFlow ? 'TASK_DOSSIER' : 'PROJECT_DOSSIER',
        title: `${project.project_name} · ${modeConfig.label}`,
        message: formattedContent,
        priority: isTaskFlow
          ? taskPriority
          : selectedSubOptions.includes('Site Escalation')
          ? 'Urgent'
          : 'Normal',
      });

      setNewNoteContent('');
      setMeetingTitle('');
      setMeetingEndTime('');
      setMeetingLink('');
      setMeetingLocation('');
      setTaskTitle('');
      setTaskStartTime('');
      setTaskEndTime('');
      setTaskAssigneeId('');
      setMentionedEmployees([]);
      setSelectedSubOptions([]);
      setShowMentionPicker(false);

      studioToast.success(
        `${modeConfig.label} Recorded`,
        finalMentions.length > 0
          ? `Added to dossier & notified ${finalMentions.length} colleague${
              finalMentions.length > 1 ? 's' : ''
            }.`
          : 'Added to project dossier timeline.'
      );
    } catch {
      studioToast.error('Note Failed', 'Could not record update.');
    } finally {
      setIsSubmittingNote(false);
    }
  };

  const handleStartEditMeeting = (mtg: ProjectMeetingItem) => {
    setEditingMeetingId(mtg.id);
    setEditMeetingTitle(mtg.title || '');
    setEditMeetingDate(mtg.meeting_date || new Date().toISOString().slice(0, 10));
    setEditMeetingStartTime(normalizeMeetingTimeHHMM(mtg.meeting_time || mtg.start_at));
    setEditMeetingEndTime(normalizeMeetingTimeHHMM(mtg.end_time || mtg.end_at));
    setEditMeetingMode(mtg.meeting_mode || 'in_office');
    setEditMeetingLocation(mtg.meeting_location || '');
    setEditMeetingNotes(mtg.notes || '');
  };

  const handleSaveEditedMeeting = async (meetingId: string) => {
    if (!project?.id) return;
    const cleanTitle = editMeetingTitle.trim();
    const cleanDate = editMeetingDate.trim() || new Date().toISOString().slice(0, 10);
    const cleanStart = normalizeMeetingTimeHHMM(editMeetingStartTime);
    const cleanEnd = normalizeMeetingTimeHHMM(editMeetingEndTime);

    if (!cleanTitle) {
      studioToast.error('Title Required', 'Please enter a meeting title.');
      return;
    }
    if (cleanStart && cleanEnd && cleanEnd < cleanStart) {
      studioToast.error('Invalid Time Range', 'End time cannot be earlier than start time.');
      return;
    }

    setSavingMeetingId(meetingId);
    try {
      const detailRes = await fetch(
        `/api/project-details?projectId=${encodeURIComponent(project.id)}`,
        { cache: 'no-store' }
      );
      const detailJson = await detailRes.json();
      const existingDetails = detailJson?.details || {};
      const existingMeetings: ProjectMeetingItem[] = Array.isArray(existingDetails.scheduled_meetings)
        ? existingDetails.scheduled_meetings
        : scheduledMeetings;

      const updatedMeetings = sortMeetingsChronologically(
        existingMeetings.map((mtg) =>
          mtg.id === meetingId
            ? {
                ...mtg,
                title: cleanTitle,
                meeting_date: cleanDate,
                meeting_time: cleanStart || null,
                end_time: cleanEnd || null,
                start_at: cleanStart ? toIstIsoTimestamp(cleanDate, cleanStart) : null,
                end_at: cleanEnd ? toIstIsoTimestamp(cleanDate, cleanEnd) : null,
                meeting_mode: editMeetingMode,
                meeting_location: editMeetingLocation.trim() || null,
                notes: editMeetingNotes.trim() || null,
              }
            : mtg
        )
      );

      const res = await fetch('/api/project-details', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: project.id,
          updatedBy: user?.full_name || user?.email || 'Studio User',
          details: {
            project_name: project.project_name,
            company_name: project.company_name || undefined,
            scheduled_meetings: updatedMeetings,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Failed to update meeting');

      setScheduledMeetings(updatedMeetings);
      setEditingMeetingId(null);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('archemist_tasks_updated'));
      }
      studioToast.success('Meeting Updated', 'Meeting date & timing updated chronologically.');
    } catch (err: unknown) {
      studioToast.error('Update Failed', err instanceof Error ? err.message : 'Unable to save meeting');
    } finally {
      setSavingMeetingId(null);
    }
  };

  const handleDeleteScheduledMeeting = async (meetingId: string) => {
    if (!project?.id) return;
    setSavingMeetingId(meetingId);
    try {
      const detailRes = await fetch(
        `/api/project-details?projectId=${encodeURIComponent(project.id)}`,
        { cache: 'no-store' }
      );
      const detailJson = await detailRes.json();
      const existingDetails = detailJson?.details || {};
      const existingMeetings: ProjectMeetingItem[] = Array.isArray(existingDetails.scheduled_meetings)
        ? existingDetails.scheduled_meetings
        : scheduledMeetings;

      const nextMeetings = sortMeetingsChronologically(
        existingMeetings.filter((mtg) => mtg.id !== meetingId)
      );

      const res = await fetch('/api/project-details', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: project.id,
          updatedBy: user?.full_name || user?.email || 'Studio User',
          details: {
            scheduled_meetings: nextMeetings,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Failed to delete meeting');

      setScheduledMeetings(nextMeetings);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('archemist_tasks_updated'));
      }
      studioToast.info('Meeting Removed', 'Removed from scheduled meetings.');
    } catch (err: unknown) {
      studioToast.error('Delete Failed', err instanceof Error ? err.message : 'Unable to delete meeting');
    } finally {
      setSavingMeetingId(null);
    }
  };

  const formattedTicket =
    project.ticket_size >= 100000
      ? `₹${(project.ticket_size / 100000).toFixed(1)} L`
      : `₹${project.ticket_size.toLocaleString()}`;

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-black/40 backdrop-blur-xs flex justify-end animate-in fade-in duration-200">
      <div className="w-full max-w-xl bg-white dark:bg-[#0c1815] h-[100dvh] max-h-[100dvh] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] shadow-2xl flex flex-col border-l border-slate-200 dark:border-slate-800 animate-in slide-in-from-right duration-200">
        {/* HEADER BAR */}
        <div
          className="p-5 border-b border-slate-100 dark:border-slate-800/80 flex items-start justify-between gap-4 shrink-0 transition-colors"
          style={
            activeHighlightId !== 'none'
              ? {
                  backgroundColor: activeTheme.rowBgHex,
                  borderBottomColor: `${activeTheme.accentHex}33`,
                }
              : undefined
          }
        >
          <div className="flex items-center gap-3">
            <div className="w-12 h-10 rounded-xl bg-[#053229] border border-[#72B0AB]/40 text-[#BCDDDC] font-black text-xs font-mono flex items-center justify-center shrink-0">
              {project.project_code || 'PRJ'}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-xl font-extrabold text-slate-900 dark:text-white leading-tight">
                  {project.project_name}
                </h2>
                {activeHighlightId !== 'none' && (
                  <span
                    className="px-2 py-0.5 rounded-full text-[10px] font-bold border"
                    style={{
                      backgroundColor: activeTheme.swatchHex,
                      color: activeTheme.badgeTextHex,
                      borderColor: `${activeTheme.accentHex}55`,
                    }}
                  >
                    {activeTheme.label}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 font-medium mt-0.5">
                {project.company_name || project.client_name || 'Client Commission'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            title="Close Drawer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* ROW HIGHLIGHT THEME BAR */}
        <div className="px-5 py-2.5 bg-slate-50/80 dark:bg-slate-900/70 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 flex-wrap shrink-0">
          <div className="flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase tracking-wider text-slate-500">
            <Palette className="w-3.5 h-3.5 text-[#053229]" />
            <span>Highlight Theme</span>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {PROJECT_HIGHLIGHT_THEMES.map((theme) => {
              const isSelected = activeHighlightId === theme.id;
              return (
                <button
                  key={theme.id}
                  type="button"
                  onClick={() => handleSelectHighlight(theme.id)}
                  title={theme.label}
                  className={`flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-semibold border transition-all cursor-pointer ${
                    isSelected
                      ? 'ring-2 ring-[#053229] border-[#053229] text-slate-900 shadow-2xs scale-[1.03]'
                      : 'border-slate-200 bg-white hover:border-slate-300 text-slate-600'
                  }`}
                  style={
                    theme.id !== 'none'
                      ? { backgroundColor: isSelected ? theme.swatchHex : theme.rowBgHex }
                      : undefined
                  }
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full border border-black/15 shrink-0"
                    style={{ backgroundColor: theme.swatchHex }}
                  />
                  <span>{theme.id === 'none' ? 'None' : theme.label.replace('Pastel ', '')}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* DRAWER MODE TABS: DOSSIER vs LIVE PROJECT CHAT */}
        <div className="px-5 py-2 bg-white dark:bg-[#0c1815] border-b border-slate-100 dark:border-slate-800 flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setDrawerTab('dossier')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              drawerTab === 'dossier'
                ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Dossier &amp; HR Notes</span>
          </button>

          <button
            type="button"
            onClick={() => setDrawerTab('chat')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              drawerTab === 'chat'
                ? 'bg-gradient-to-r from-[#0f172a] via-[#1e3a8a] to-[#0d9488] text-white shadow-sm'
                : 'bg-sky-50 dark:bg-sky-950/30 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800/50 hover:bg-sky-100'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>💬 Live Chat Room &amp; Theme</span>
          </button>
        </div>

        {/* DRAWER BODY */}
        {drawerTab === 'chat' ? (
          <div className="flex-1 overflow-hidden p-4 sm:p-5 bg-slate-50/70 dark:bg-slate-950/50">
            <ProjectChatBox
              projectId={project.id}
              projectName={project.project_name}
              assignedMemberNames={(project.team || '')
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)}
              heightClass="h-full"
            />
          </div>
        ) : (
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6 text-xs">
          {/* TOP 3 STAT CARDS */}
          <div className="grid grid-cols-3 gap-3">
            <div className="p-3.5 rounded-2xl bg-slate-50/70 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400 block mb-1">
                CONTRACT VALUE
              </span>
              <div className="text-base sm:text-lg font-black text-slate-900 dark:text-white font-mono">
                {formattedTicket}
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50/70 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400 block mb-1">
                STAGE
              </span>
              <div className="text-xs font-extrabold text-slate-800 dark:text-slate-200 truncate uppercase mt-1">
                {project.current_stage || 'STAGE_01_CLIENT_BRIEF'}
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50/70 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400 block mb-1">
                STATUS
              </span>
              <div className="mt-1">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold font-mono bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  {project.status || 'WIP'}
                </span>
              </div>
            </div>
          </div>

          {/* SECTION 2: QUICK CROSS-HUB WORKSPACES */}
          <div className="space-y-2">
            <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-400 block">
              QUICK CROSS-HUB WORKSPACES
            </span>
            <div className="grid grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => router.push(`/architecture?project=${encodeURIComponent(project.id)}`)}
                className="p-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-[#053229] dark:hover:border-[#72B0AB] text-left transition-all cursor-pointer shadow-2xs group"
              >
                <span className="block font-bold text-xs text-slate-800 dark:text-slate-200 group-hover:text-[#053229] dark:group-hover:text-[#72B0AB]">
                  Architecture
                </span>
                <span className="block text-[10px] font-mono text-slate-400 mt-0.5">
                  Drawings &amp; Specs
                </span>
              </button>

              <button
                type="button"
                onClick={() => router.push(`/site?project=${encodeURIComponent(project.id)}`)}
                className="p-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-[#053229] dark:hover:border-[#72B0AB] text-left transition-all cursor-pointer shadow-2xs group"
              >
                <span className="block font-bold text-xs text-slate-800 dark:text-slate-200 group-hover:text-[#053229] dark:group-hover:text-[#72B0AB]">
                  Civil &amp; Site
                </span>
                <span className="block text-[10px] font-mono text-slate-400 mt-0.5">
                  DSR &amp; Snag List
                </span>
              </button>

              <button
                type="button"
                onClick={() => router.push(`/finance?project=${encodeURIComponent(project.id)}`)}
                className="p-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-[#053229] dark:hover:border-[#72B0AB] text-left transition-all cursor-pointer shadow-2xs group"
              >
                <span className="block font-bold text-xs text-slate-800 dark:text-slate-200 group-hover:text-[#053229] dark:group-hover:text-[#72B0AB]">
                  Financials
                </span>
                <span className="block text-[10px] font-mono text-slate-400 mt-0.5">
                  ARC &amp; Invoicing
                </span>
              </button>
            </div>
          </div>

          {/* SECTION 3: ASSIGNMENT & LEADERSHIP */}
          <div className="p-4 rounded-2xl bg-slate-50/70 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 space-y-2.5">
            <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-400 block">
              ASSIGNMENT &amp; LEADERSHIP
            </span>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500">Project Owner:</span>
              <span className="font-bold text-slate-900 dark:text-slate-100">
                {project.project_owner || 'Sarang'}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500">Design &amp; Ops Team:</span>
              <span className="font-bold text-slate-900 dark:text-slate-100">
                {project.team || 'Architecture Studio'}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500">Regional Site:</span>
              <span className="font-bold text-slate-900 dark:text-slate-100">
                {project.location || 'Mumbai, MH'}
              </span>
            </div>
          </div>

          {/* SECTION 3.4: PROJECT TARGET DEADLINE & LINKED TASKS */}
          <div className="p-4 rounded-2xl bg-slate-50/70 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Target className="w-3.5 h-3.5 text-rose-500" />
                Project Deadline &amp; Linked Tasks ({linkedProjectTasks.length})
              </span>
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={projectDeadline}
                  onChange={(e) => setProjectDeadline(e.target.value)}
                  className="px-2 py-1 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-[11px] font-mono"
                  title="Overall Project Target Deadline"
                />
                <button
                  type="button"
                  disabled={savingDeadline}
                  onClick={async () => {
                    setSavingDeadline(true);
                    try {
                      await Promise.all([
                        fetch('/api/project-details', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({
                            projectId: project.id,
                            updatedBy: user?.full_name || user?.email || 'Studio User',
                            details: {
                              project_name: project.project_name,
                              project_deadline: projectDeadline || null,
                            },
                          }),
                        }),
                        fetch('/api/pipeline/update', {
                          method: 'PATCH',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({
                            id: project.id,
                            actorId: user?.id || '',
                            updates: { deadline: projectDeadline || null },
                          }),
                        }).catch(() => null),
                      ]);
                      studioToast.success('Project Deadline Updated');
                    } finally {
                      setSavingDeadline(false);
                    }
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[#053229] text-[#E1D4C2] text-[10px] font-bold cursor-pointer disabled:opacity-50"
                >
                  {savingDeadline ? '...' : 'Save'}
                </button>
              </div>
            </div>

            {linkedProjectTasks.length === 0 ? (
              <p className="text-[11px] text-slate-400">
                No tasks linked to this project yet. Use &ldquo;Schedule Task&rdquo; below or link tasks from Daily Tasks.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                {linkedProjectTasks.map((lt) => (
                  <div
                    key={lt.id}
                    className="p-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={async () => {
                        const nextDone = !lt.is_completed;
                        setLinkedProjectTasks((prev) =>
                          prev.map((x) =>
                            x.id === lt.id
                              ? { ...x, is_completed: nextDone, status: nextDone ? 'completed' : 'pending' }
                              : x
                          )
                        );
                        await fetch('/api/tasks/daily', {
                          method: 'PATCH',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({
                            taskId: lt.id,
                            is_completed: nextDone,
                            status: nextDone ? 'completed' : 'pending',
                          }),
                        });
                        if (typeof window !== 'undefined') {
                          window.dispatchEvent(new Event('archemist_tasks_updated'));
                        }
                      }}
                      className="flex items-center gap-2 min-w-0 text-left cursor-pointer flex-1"
                    >
                      {lt.is_completed ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      ) : (
                        <Circle className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      )}
                      <span
                        className={`truncate text-[11px] font-semibold ${
                          lt.is_completed ? 'line-through text-slate-400' : 'text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {lt.title}
                      </span>
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0 text-[10px] font-mono text-slate-400">
                      {(lt.start_time || lt.end_time) && (
                        <span className="text-sky-600">{formatMeetingTimeRange(lt.start_time, lt.end_time)}</span>
                      )}
                      {lt.due_date && <span>Due {formatShortDate(lt.due_date)}</span>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* SECTION 3.5: HR NOTES & EXECUTIVE FEEDBACK (SYNCED WITH HR SHEET) */}
          <div className="p-4 rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200/80 dark:border-emerald-800/40 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-emerald-900 dark:text-emerald-200">
                  HR Notes &amp; Executive Feedback
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-emerald-700 text-white">
                  Synced with HR Sheet
                </span>
                <span className="text-[10px] font-mono text-emerald-700 dark:text-emerald-300 font-bold">
                  {hrNotes.length} {hrNotes.length === 1 ? 'Note' : 'Notes'}
                </span>
              </div>
            </div>

            {/* HR-only Note Composer */}
            {isHrUser ? (
              <form onSubmit={handleAddHrNote} className="space-y-2">
                <textarea
                  value={hrNoteDraft}
                  onChange={(e) => setHrNoteDraft(e.target.value)}
                  rows={2}
                  placeholder="Write an HR project note (synced live with CEO Dashboard)..."
                  className="w-full rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/50 px-3 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 resize-none"
                />
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono text-emerald-700 dark:text-emerald-300">
                    HR Author Access Active
                  </span>
                  <button
                    type="submit"
                    disabled={savingHrNote || !hrNoteDraft.trim()}
                    className="px-3 py-1.5 rounded-lg bg-[#053229] text-[#E1D4C2] text-[11px] font-bold hover:bg-[#053229]/90 disabled:opacity-40 cursor-pointer flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {savingHrNote ? 'Syncing...' : 'Add HR Note'}
                  </button>
                </div>
              </form>
            ) : (
              <div className="flex items-center justify-between text-[10px] font-mono text-emerald-800/80 dark:text-emerald-300/80 bg-white/70 dark:bg-slate-900/40 px-2.5 py-1.5 rounded-lg border border-emerald-200/60 dark:border-emerald-800/30">
                <span className="flex items-center gap-1.5">
                  <Lock className="w-3 h-3 text-emerald-700 dark:text-emerald-400" />
                  Note creation/editing is restricted to HR.
                </span>
                {isCeoOrExec && (
                  <span className="font-bold text-emerald-800 dark:text-emerald-300">
                    CEO can comment below
                  </span>
                )}
              </div>
            )}

            {/* Notes List */}
            {loadingHrNotes ? (
              <div className="py-4 text-center text-[11px] font-mono text-slate-500">
                Syncing HR notes...
              </div>
            ) : hrNotes.length === 0 ? (
              <div className="py-4 text-center text-[11px] text-slate-500 border border-dashed border-emerald-300/60 dark:border-emerald-800/40 rounded-xl bg-white/50 dark:bg-slate-900/20">
                No HR notes recorded for this project yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {hrNotes.map((note) => {
                  const isEditing = editingHrNoteId === note.id;
                  const comments = note.comments || [];
                  const draftComment = ceoCommentDrafts[note.id] || '';
                  const isPosting = postingCommentId === note.id;

                  return (
                    <div
                      key={note.id}
                      className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200/70 dark:border-emerald-800/40 space-y-2 shadow-2xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/50 text-emerald-900 dark:text-emerald-200 text-[9px] font-mono font-bold uppercase">
                            HR Note
                          </span>
                          <strong className="text-xs text-slate-900 dark:text-white">
                            {note.author_name}
                          </strong>
                          <span className="text-[10px] font-mono text-slate-400">
                            {formatISTTime(note.updated_at || note.created_at, false)}
                            {note.updated_at && note.updated_at !== note.created_at ? ' (edited)' : ''}
                          </span>
                        </div>

                        {isHrUser && !isEditing && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingHrNoteId(note.id);
                                setEditingHrNoteText(note.content);
                              }}
                              className="p-1 rounded hover:bg-emerald-50 dark:hover:bg-emerald-900/40 text-slate-500 hover:text-emerald-700 cursor-pointer"
                              title="Edit HR note"
                            >
                              <Edit2 className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteHrNote(note.id)}
                              className="p-1 rounded hover:bg-red-50 dark:hover:bg-red-900/30 text-slate-500 hover:text-red-600 cursor-pointer"
                              title="Delete HR note"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>

                      {isEditing ? (
                        <div className="space-y-1.5">
                          <textarea
                            value={editingHrNoteText}
                            onChange={(e) => setEditingHrNoteText(e.target.value)}
                            rows={2}
                            className="w-full rounded-lg bg-slate-50 dark:bg-slate-950 border border-emerald-300 dark:border-emerald-700 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none"
                          />
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingHrNoteId(null);
                                setEditingHrNoteText('');
                              }}
                              className="px-2 py-1 rounded text-[10px] font-bold text-slate-500 hover:bg-slate-100 cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={savingHrNote || !editingHrNoteText.trim()}
                              onClick={() => handleSaveEditHrNote(note.id)}
                              className="px-2.5 py-1 rounded bg-emerald-700 text-white text-[10px] font-bold hover:bg-emerald-800 disabled:opacity-40 cursor-pointer flex items-center gap-1"
                            >
                              <Check className="w-3 h-3" />
                              Save
                            </button>
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                          {note.content}
                        </p>
                      )}

                      {/* Executive / CEO Comments Thread */}
                      {comments.length > 0 && (
                        <div className="pl-3 border-l-2 border-amber-400/70 space-y-1.5 pt-1">
                          {comments.map((c) => (
                            <div
                              key={c.id}
                              className="p-2 rounded-lg bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/70 dark:border-amber-800/30 text-[11px]"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-amber-950 dark:text-amber-200 flex items-center gap-1">
                                  <MessageSquare className="w-2.5 h-2.5 text-amber-600" />
                                  {c.author_name}
                                  <span className="text-[9px] font-mono uppercase px-1 py-0.2 rounded bg-amber-200/70 dark:bg-amber-800/50 text-amber-900 dark:text-amber-200">
                                    {c.author_role || 'CEO'}
                                  </span>
                                </span>
                                <span className="text-[9px] font-mono text-slate-400">
                                  {formatISTTime(c.created_at, false)}
                                </span>
                              </div>
                              <p className="text-slate-700 dark:text-slate-200 mt-0.5 whitespace-pre-wrap">
                                {c.content}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* CEO / Executive Comment Input */}
                      {isCeoOrExec && (
                        <div className="flex items-center gap-1.5 pt-1">
                          <input
                            type="text"
                            value={draftComment}
                            onChange={(e) =>
                              setCeoCommentDrafts((prev) => ({
                                ...prev,
                                [note.id]: e.target.value,
                              }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault();
                                handlePostCeoComment(note.id);
                              }
                            }}
                            placeholder="Add CEO comment on this HR note..."
                            className="flex-1 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-[11px] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-600"
                          />
                          <button
                            type="button"
                            disabled={isPosting || !draftComment.trim()}
                            onClick={() => handlePostCeoComment(note.id)}
                            className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[10px] font-bold disabled:opacity-40 cursor-pointer flex items-center gap-1 shrink-0"
                          >
                            <Send className="w-3 h-3" />
                            {isPosting ? '...' : 'Comment'}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* SECTION 4: PROJECT NOTES, MEETINGS & TIMELINE */}
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-mono font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                PROJECT NOTES, MEETINGS &amp; TIMELINE
              </span>
              <span className="text-[11px] font-mono text-slate-400 font-semibold">
                {notes.length} Entries Recorded
              </span>
            </div>

            <form
              onSubmit={handlePostNote}
              className="space-y-3 p-3.5 rounded-2xl bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800"
            >
              {/* Entry Mode Creation Type Dropdown */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="text-[10px] font-mono font-bold uppercase text-slate-500">
                  Entry / Creation Type
                </label>
                <select
                  value={entryMode}
                  onChange={(e) => setEntryMode(e.target.value as EntryMode)}
                  aria-label="Entry or creation type"
                  className="flex-1 sm:flex-initial min-w-[180px] px-3 py-1.5 rounded-xl text-xs font-bold bg-[#053229] text-[#E1D4C2] border border-[#053229] cursor-pointer focus:outline-none"
                >
                  {ENTRY_MODES.map((m) => (
                    <option key={m.id} value={m.id} className="bg-white text-slate-900">
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Meeting / Meeting Notes Structured Inputs */}
              {(entryMode === 'meeting' || entryMode === 'meeting_notes') && (
                <div className="space-y-2 pt-0.5">
                  <div>
                    <label className="text-[9px] font-mono font-bold uppercase text-slate-500 block mb-1">
                      Meeting Topic
                    </label>
                    <input
                      type="text"
                      value={meetingTitle}
                      onChange={(e) => setMeetingTitle(e.target.value)}
                      placeholder={
                        entryMode === 'meeting'
                          ? 'Meeting topic (e.g., Client Design Review)'
                          : 'Meeting title (optional)'
                      }
                      className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-2.5 py-1.5 text-base md:text-xs focus:outline-none focus:border-[#053229]"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div>
                      <label className="text-[9px] font-mono font-bold uppercase text-slate-500 block mb-1">
                        Date *
                      </label>
                      <input
                        type="date"
                        value={meetingDate}
                        onChange={(e) => setMeetingDate(e.target.value)}
                        className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-2.5 py-1.5 text-base md:text-xs font-mono focus:outline-none focus:border-[#053229]"
                      />
                    </div>
                    <div>
                      <label className="text-[9px] font-mono font-bold uppercase text-slate-500 block mb-1">
                        Start Time *
                      </label>
                      <TimePicker12h
                        value={meetingTime}
                        onChange={setMeetingTime}
                        compact
                        ariaLabel="Meeting Start Time"
                      />
                    </div>
                    <div>
                      <label className="text-[9px] font-mono font-bold uppercase text-slate-500 block mb-1">
                        End Time (Optional)
                      </label>
                      <TimePicker12h
                        value={meetingEndTime}
                        onChange={setMeetingEndTime}
                        compact
                        allowClear
                        ariaLabel="Meeting End Time"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <select
                      value={meetingMode}
                      onChange={(e) => setMeetingMode(e.target.value as MeetingMode)}
                      aria-label="Meeting Location Type"
                      className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-2.5 py-1.5 text-xs font-semibold focus:outline-none"
                    >
                      {MEETING_MODE_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={meetingLocation}
                      onChange={(e) => setMeetingLocation(e.target.value)}
                      placeholder="Venue / Site address / Client office..."
                      className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-2.5 py-1.5 text-xs focus:outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <select
                      value={meetingReminder}
                      onChange={(e) => setMeetingReminder(e.target.value)}
                      className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-2.5 py-1.5 text-xs font-mono focus:outline-none"
                    >
                      <option value="">Reminder: None</option>
                      <option value="10">Alert 10 min before</option>
                      <option value="15">Alert 15 min before</option>
                      <option value="30">Alert 30 min before</option>
                      <option value="60">Alert 1 hr before</option>
                    </select>
                    <input
                      type="url"
                      value={meetingLink}
                      onChange={(e) => setMeetingLink(e.target.value)}
                      placeholder="Meeting URL (Teams / Meet)..."
                      className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-2.5 py-1.5 text-xs focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {/* Schedule Task / Sprint Task Inputs */}
              {(entryMode === 'task' || entryMode === 'sprint') && (
                <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-[#053229]/20 space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <div className="sm:col-span-7">
                      <label className="text-[9px] font-mono font-bold uppercase text-slate-500 block mb-1">
                        Assign Employee {entryMode === 'task' ? '*' : ''}
                      </label>
                      <select
                        value={taskAssigneeId}
                        onChange={(e) => setTaskAssigneeId(e.target.value)}
                        className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[#053229]"
                      >
                        <option value="">Select Employee...</option>
                        {employees.map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            {emp.full_name} {emp.department ? `(${emp.department})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-5">
                      <label className="text-[9px] font-mono font-bold uppercase text-slate-500 block mb-1">
                        Priority
                      </label>
                      <select
                        value={taskPriority}
                        onChange={(e) =>
                          setTaskPriority(e.target.value as 'Normal' | 'High' | 'Urgent' | 'Critical')
                        }
                        className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[#053229]"
                      >
                        <option value="Normal">Normal</option>
                        <option value="High">High</option>
                        <option value="Urgent">Urgent</option>
                        <option value="Critical">Critical</option>
                      </select>
                    </div>
                  </div>

                  {entryMode === 'sprint' && (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[9px] font-mono font-bold uppercase text-slate-500 block mb-1">
                          Sprint Category
                        </label>
                        <select
                          value={sprintCategory}
                          onChange={(e) =>
                            setSprintCategory(
                              e.target.value as
                                | 'architecture'
                                | 'site'
                                | 'procurement'
                                | 'approvals'
                                | 'commercials'
                                | 'snag'
                            )
                          }
                          className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100"
                        >
                          <option value="architecture">Architecture / Design</option>
                          <option value="site">Civil / Site Eng</option>
                          <option value="procurement">Procurement &amp; BOQ</option>
                          <option value="approvals">Approvals &amp; NOC</option>
                          <option value="commercials">Commercials</option>
                          <option value="snag">Snag &amp; Handover</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-[9px] font-mono font-bold uppercase text-slate-500 block mb-1">
                          Story Points
                        </label>
                        <select
                          value={sprintPoints}
                          onChange={(e) => setSprintPoints(Number(e.target.value))}
                          className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs font-mono text-slate-800 dark:text-slate-100"
                        >
                          {[1, 2, 3, 5, 8].map((pt) => (
                            <option key={pt} value={pt}>
                              {pt} pt{pt === 1 ? '' : 's'}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="text-[9px] font-mono font-bold uppercase text-slate-500 block mb-1">
                      Task Title / Deliverable *
                    </label>
                    <input
                      type="text"
                      value={taskTitle}
                      onChange={(e) => setTaskTitle(e.target.value)}
                      placeholder="e.g., Issue GFC lighting & HVAC layout for floor 2"
                      className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#053229]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="text-[9px] font-mono font-bold uppercase text-slate-500 block mb-1">
                        Start Date
                      </label>
                      <input
                        type="date"
                        value={taskStartDate}
                        onChange={(e) => {
                          const nextStart = e.target.value;
                          setTaskStartDate(nextStart);
                          if (taskEndDate && nextStart && taskEndDate < nextStart) {
                            setTaskEndDate(nextStart);
                          }
                        }}
                        className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs font-mono focus:outline-none focus:border-[#053229]"
                      />
                    </div>
                    <div>
                      <label className="text-[9px] font-mono font-bold uppercase text-rose-600 block mb-1">
                        End Date (Deadline)
                      </label>
                      <input
                        type="date"
                        min={taskStartDate}
                        value={taskEndDate}
                        onChange={(e) => setTaskEndDate(e.target.value)}
                        className="w-full bg-slate-50 dark:bg-slate-800 border border-rose-200 dark:border-rose-500/40 rounded-xl px-2.5 py-1.5 text-xs font-mono focus:outline-none focus:border-rose-500"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[9px] font-mono font-bold uppercase text-slate-500 block mb-1">
                        Start Time (A)
                      </label>
                      <TimePicker12h
                        value={taskStartTime}
                        onChange={setTaskStartTime}
                        compact
                        allowClear
                        ariaLabel="Task Start Time A"
                      />
                    </div>
                    <div>
                      <label className="text-[9px] font-mono font-bold uppercase text-slate-500 block mb-1">
                        End Time (B)
                      </label>
                      <TimePicker12h
                        value={taskEndTime}
                        onChange={setTaskEndTime}
                        compact
                        allowClear
                        ariaLabel="Task End Time B"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Sub-Options as Selectable + Custom Addable Choices */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                    <Tag className="w-3 h-3" />
                    Sub-Options (Optional Choices)
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAddSubOption((prev) => !prev)}
                    className="text-[10px] font-bold text-[#053229] hover:underline flex items-center gap-0.5 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add Sub-Option</span>
                  </button>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  {availableSubOptions.map((opt) => {
                    const isPicked = selectedSubOptions.includes(opt);
                    const isCustom = !DEFAULT_SUB_OPTIONS.includes(opt);
                    return (
                      <div
                        key={opt}
                        className={`inline-flex items-center rounded-lg border text-[10px] font-semibold transition-all ${
                          isPicked
                            ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                            : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => toggleSubOption(opt)}
                          className="px-2 py-0.5 flex items-center gap-1 cursor-pointer"
                        >
                          {isPicked && <Check className="w-2.5 h-2.5 text-emerald-700" />}
                          <span>{opt}</span>
                        </button>
                        {isCustom && (
                          <button
                            type="button"
                            onClick={() => handleRemoveCustomSubOption(opt)}
                            title="Remove custom sub-option"
                            className="pr-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-2.5 h-2.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                {showAddSubOption && (
                  <div className="flex items-center gap-1.5 pt-1">
                    <input
                      type="text"
                      value={newSubOptionInput}
                      onChange={(e) => setNewSubOptionInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddCustomSubOption();
                        }
                      }}
                      placeholder="New sub-option label (e.g., GFC Sign-off)..."
                      className="flex-1 bg-white border border-slate-200 rounded-lg px-2.5 py-1 text-[11px] focus:outline-none focus:border-[#053229]"
                    />
                    <button
                      type="button"
                      onClick={handleAddCustomSubOption}
                      className="px-2.5 py-1 rounded-lg bg-[#053229] text-[#E1D4C2] text-[11px] font-bold cursor-pointer"
                    >
                      Add
                    </button>
                  </div>
                )}
              </div>

              {/* Employee Mention Chips + Picker */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setShowMentionPicker((prev) => !prev)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white border border-slate-200 hover:border-[#053229] text-[11px] font-bold text-[#053229] cursor-pointer transition-colors"
                    >
                      <AtSign className="w-3 h-3 text-[#52796F]" />
                      <span>Mention Employee</span>
                    </button>
                    {mentionedEmployees.map((emp) => (
                      <span
                        key={emp.id}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#053229]/10 text-[#053229] border border-[#053229]/20 text-[10px] font-bold"
                      >
                        @{emp.full_name}
                        <button
                          type="button"
                          onClick={() => handleToggleEmployeeMention(emp)}
                          className="hover:text-rose-600 cursor-pointer"
                          title="Remove mention"
                        >
                          <X className="w-2.5 h-2.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                  <span className="text-[10px] text-slate-400 font-mono">
                    Type @ in box to tag
                  </span>
                </div>

                {showMentionPicker && (
                  <div className="p-2.5 rounded-xl bg-white border border-slate-200 shadow-sm space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-mono font-bold uppercase text-slate-500 flex items-center gap-1">
                        <Users className="w-3 h-3" />
                        Select Employees to Tag &amp; Notify
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowMentionPicker(false)}
                        className="text-[10px] text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        Done
                      </button>
                    </div>
                    <input
                      type="text"
                      value={mentionSearch}
                      onChange={(e) => setMentionSearch(e.target.value)}
                      placeholder="Search studio staff by name or dept..."
                      className="w-full px-2.5 py-1 rounded-lg border border-slate-200 text-[11px] focus:outline-none focus:border-[#053229]"
                    />
                    <div className="max-h-36 overflow-y-auto flex flex-wrap gap-1.5">
                      {filteredPickerEmployees.length === 0 ? (
                        <span className="text-[11px] text-slate-400 px-1">
                          No matching employees found.
                        </span>
                      ) : (
                        filteredPickerEmployees.map((emp) => {
                          const isMentioned = mentionedEmployees.some((m) => m.id === emp.id);
                          return (
                            <button
                              key={emp.id}
                              type="button"
                              onClick={() => handleToggleEmployeeMention(emp, true)}
                              className={`px-2 py-1 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer flex items-center gap-1 ${
                                isMentioned
                                  ? 'bg-[#053229] text-[#E1D4C2] border-[#053229]'
                                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              {isMentioned && <Check className="w-3 h-3 text-[#72B0AB]" />}
                              <span>{emp.full_name}</span>
                              {emp.department && (
                                <span className="text-[9px] opacity-70 uppercase">
                                  ({emp.department})
                                </span>
                              )}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Note / Meeting Notes Textarea with inline @Autocomplete */}
              <div className="relative">
                <textarea
                  ref={textareaRef}
                  rows={3}
                  value={newNoteContent}
                  onChange={handleTextareaChange}
                  onKeyDown={handleTextareaKeyDown}
                  placeholder={
                    entryMode === 'meeting'
                      ? 'Agenda, room/link, and type @ to invite or mention employees...'
                      : entryMode === 'task'
                      ? 'Task instructions, scope notes, or type @employee to tag additional staff...'
                      : entryMode === 'meeting_notes'
                      ? 'Record discussion points, decisions, and type @employee to assign follow-ups...'
                      : 'Broadcast an update or type @employee to mention any team member...'
                  }
                  className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 text-xs focus:outline-none focus:border-[#053229] dark:focus:border-[#72B0AB] transition-colors resize-none placeholder:text-slate-400"
                />

                {inlineMentionQuery !== null && filteredInlineEmployees.length > 0 && (
                  <div className="absolute left-2 right-2 bottom-full mb-1 z-30 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
                    <div className="px-2.5 py-1 bg-slate-50 border-b border-slate-100 text-[10px] font-mono uppercase text-slate-400">
                      Mention Employee
                    </div>
                    {filteredInlineEmployees.map((emp, idx) => (
                      <button
                        key={emp.id}
                        type="button"
                        onClick={() => handleInsertInlineMention(emp)}
                        className={`w-full px-3 py-1.5 text-left text-xs flex items-center justify-between transition-colors cursor-pointer ${
                          idx === inlineMentionIndex
                            ? 'bg-[#053229]/10 text-[#053229] font-bold'
                            : 'hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        <span>@{emp.full_name}</span>
                        <span className="text-[10px] font-mono text-slate-400 uppercase">
                          {emp.department || emp.designation || 'Team'}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-slate-400 font-mono flex items-center gap-1">
                  {entryMode === 'meeting' && (
                    <>
                      <Clock className="w-3 h-3" />
                      Syncs to Studio Calendar for tagged staff
                    </>
                  )}
                  {entryMode === 'task' && (
                    <>
                      <Clock className="w-3 h-3" />
                      Creates Employee Task with Start &amp; Deadline Dates
                    </>
                  )}
                  {entryMode === 'sprint' && (
                    <>
                      <Clock className="w-3 h-3" />
                      Creates Sprint Kanban Card on Project Scrum Board
                    </>
                  )}
                </span>
                <button
                  type="submit"
                  disabled={
                    isSubmittingNote ||
                    (!newNoteContent.trim() &&
                      !(
                        (entryMode === 'meeting' || entryMode === 'meeting_notes') &&
                        meetingTitle.trim()
                      ) &&
                      !((entryMode === 'task' || entryMode === 'sprint') && taskTitle.trim()))
                  }
                  className="px-4 py-2 rounded-xl bg-[#52796F] hover:bg-[#355E58] text-white font-bold text-xs flex items-center gap-2 transition-all disabled:opacity-50 cursor-pointer shadow-xs"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {entryMode === 'meeting'
                      ? 'Schedule & Notify'
                      : entryMode === 'task'
                      ? 'Schedule Task & Notify'
                      : entryMode === 'sprint'
                      ? 'Add Sprint Task'
                      : entryMode === 'meeting_notes'
                      ? 'Post Meeting Notes'
                      : entryMode === 'action_item'
                      ? 'Post Action Item'
                      : 'Post Note'}
                  </span>
                </button>
              </div>
            </form>

            {/* Chronological Scheduled Meetings List */}
            <div className="p-3.5 rounded-2xl bg-sky-50/60 dark:bg-sky-950/20 border border-sky-200/80 dark:border-sky-800/40 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-sky-950 dark:text-sky-200 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                  <span>Scheduled Meetings ({scheduledMeetings.length})</span>
                </span>
                <button
                  type="button"
                  onClick={() => setEntryMode('meeting')}
                  className="min-h-[44px] md:min-h-0 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-700 text-[10px] font-bold text-sky-800 dark:text-sky-300 hover:bg-sky-50 cursor-pointer flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Meeting</span>
                </button>
              </div>

              {loadingMeetings ? (
                <div className="py-3 text-center text-[11px] font-mono text-slate-500">
                  Loading scheduled meetings...
                </div>
              ) : scheduledMeetings.length === 0 ? (
                <div className="py-3 text-center text-[11px] text-slate-500 border border-dashed border-sky-300/60 dark:border-sky-800/40 rounded-xl bg-white/60 dark:bg-slate-900/30">
                  No meetings scheduled for this project yet.
                </div>
              ) : (
                <div className="space-y-2">
                  {scheduledMeetings.map((mtg) => {
                    const isEditingThis = editingMeetingId === mtg.id;
                    const isSavingThis = savingMeetingId === mtg.id;
                    const displayTime = formatMeetingTimeRange(
                      mtg.meeting_time || mtg.start_at,
                      mtg.end_time || mtg.end_at
                    );
                    const attendeesLabel = Array.isArray(mtg.attendees)
                      ? mtg.attendees.join(', ')
                      : mtg.attendees || '';

                    return (
                      <div
                        key={mtg.id}
                        className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-sky-200/70 dark:border-sky-800/40 space-y-2 shadow-2xs"
                      >
                        {isEditingThis ? (
                          <div className="space-y-2">
                            <input
                              type="text"
                              value={editMeetingTitle}
                              onChange={(e) => setEditMeetingTitle(e.target.value)}
                              placeholder="Meeting title..."
                              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-sky-300 dark:border-sky-700 text-base md:text-xs font-bold text-slate-900 dark:text-white focus:outline-none"
                            />
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <input
                                type="date"
                                value={editMeetingDate}
                                onChange={(e) => setEditMeetingDate(e.target.value)}
                                className="w-full px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-base md:text-xs font-mono focus:outline-none"
                              />
                              <TimePicker12h
                                value={editMeetingStartTime}
                                onChange={setEditMeetingStartTime}
                                compact
                                ariaLabel="Start Time"
                              />
                              <TimePicker12h
                                value={editMeetingEndTime}
                                onChange={setEditMeetingEndTime}
                                compact
                                allowClear
                                ariaLabel="End Time (Optional)"
                              />
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <select
                                value={editMeetingMode}
                                onChange={(e) => setEditMeetingMode(e.target.value as MeetingMode)}
                                className="w-full px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-base md:text-xs font-semibold focus:outline-none"
                              >
                                {MEETING_MODE_OPTIONS.map((opt) => (
                                  <option key={opt.id} value={opt.id}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                              <input
                                type="text"
                                value={editMeetingLocation}
                                onChange={(e) => setEditMeetingLocation(e.target.value)}
                                placeholder="Venue / Site address / Client office..."
                                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-base md:text-xs focus:outline-none"
                              />
                            </div>
                            <textarea
                              rows={2}
                              value={editMeetingNotes}
                              onChange={(e) => setEditMeetingNotes(e.target.value)}
                              placeholder="Agenda / room / link..."
                              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-base md:text-xs focus:outline-none resize-none"
                            />
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingMeetingId(null)}
                                className="min-h-[44px] md:min-h-0 px-2.5 py-1 rounded-lg text-[11px] font-bold text-slate-500 hover:bg-slate-100 cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={isSavingThis}
                                onClick={() => void handleSaveEditedMeeting(mtg.id)}
                                className="min-h-[44px] md:min-h-0 px-3 py-1 rounded-lg bg-[#053229] text-[#E1D4C2] text-[11px] font-bold hover:bg-[#355E58] cursor-pointer flex items-center gap-1 disabled:opacity-50"
                              >
                                <Check className="w-3 h-3 text-[#72B0AB]" />
                                <span>{isSavingThis ? 'Saving...' : 'Save Timing'}</span>
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 space-y-1">
                                <div className="font-bold text-xs text-slate-900 dark:text-white truncate">
                                  {mtg.title}
                                </div>
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#053229]/10 dark:bg-[#053229] text-[#053229] dark:text-[#E1D4C2] text-[10px] font-mono font-bold">
                                    <Calendar className="w-2.5 h-2.5" />
                                    {formatShortDate(mtg.meeting_date)}
                                  </span>
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-100 dark:bg-sky-900/50 text-sky-900 dark:text-sky-200 text-[10px] font-mono font-bold">
                                    <Clock className="w-2.5 h-2.5" />
                                    {displayTime}
                                  </span>
                                  {(() => {
                                    const modeMeta = getMeetingModeMeta(mtg.meeting_mode);
                                    return (
                                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-mono font-bold ${modeMeta.badgeClass}`}>
                                        {modeMeta.label}{mtg.meeting_location ? ` • ${mtg.meeting_location}` : ''}
                                      </span>
                                    );
                                  })()}
                                </div>
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleStartEditMeeting(mtg)}
                                  className="min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0 p-1.5 rounded-lg text-slate-500 hover:text-[#053229] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer flex items-center justify-center"
                                  title="Edit meeting timing & details"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={isSavingThis}
                                  onClick={() => void handleDeleteScheduledMeeting(mtg.id)}
                                  className="min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0 p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer flex items-center justify-center disabled:opacity-50"
                                  title="Delete scheduled meeting"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            {attendeesLabel && (
                              <div className="text-[11px] text-slate-500 dark:text-slate-300 flex items-center gap-1 flex-wrap">
                                <Users className="w-3 h-3 shrink-0" />
                                <span>{attendeesLabel}</span>
                              </div>
                            )}
                            {mtg.notes && (
                              <p className="text-[11px] text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                                {mtg.notes}
                              </p>
                            )}
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Chronological Notes Feed */}
            <div className="space-y-2.5 pt-2">
              {loadingNotes && notes.length === 0 ? (
                <div className="text-center py-4 text-slate-400 font-mono text-[11px]">
                  Loading project timeline...
                </div>
              ) : (
                notes.map((note) => (
                  <div
                    key={note.id}
                    className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 space-y-1.5 shadow-2xs"
                  >
                    <div className="flex items-center justify-between text-[11px] gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-bold text-slate-900 dark:text-slate-100 truncate">
                          {note.author_name}
                        </span>
                        {note.category && note.category !== 'executive_update' && (
                          <span className="px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 font-mono text-[9px] uppercase">
                            {note.category.replace('_', ' ')}
                          </span>
                        )}
                      </div>
                      <span className="text-slate-400 font-mono text-[10px] shrink-0">
                        {formatISTTime(note.created_at, false)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed font-medium whitespace-pre-wrap">
                      {note.content}
                    </p>
                  </div>
                ))
              )}
              {hasMoreNotes && (
                <div className="pt-1 flex justify-center">
                  <button
                    type="button"
                    disabled={loadingOlderNotes}
                    onClick={async () => {
                      if (!project?.id || loadingOlderNotes) return;
                      setLoadingOlderNotes(true);
                      try {
                        const { data } = await supabase
                          .from('project_notes')
                          .select('id, project_id, user_id, author_name, department, note_type, category, content, created_at')
                          .eq('project_id', project.id)
                          .order('created_at', { ascending: false })
                          .range(notes.length, notes.length + 50);
                        if (Array.isArray(data)) {
                          setHasMoreNotes(data.length > 50);
                          const pageRows = data.slice(0, 50);
                          setNotes((prev) => {
                            const seen = new Set(prev.map((n) => n.id));
                            return [...prev, ...pageRows.filter((n) => !seen.has(n.id))];
                          });
                        }
                      } finally {
                        setLoadingOlderNotes(false);
                      }
                    }}
                    className="px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-mono font-bold text-slate-700 dark:text-sky-300 cursor-pointer disabled:opacity-50"
                  >
                    {loadingOlderNotes ? 'Loading older...' : 'Load older'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
        )}

        {/* FOOTER CTA TO FULL SCRUM DASHBOARD */}
        {FEATURE_FLAGS.ENABLE_SCRUM_MASTER_VIEW && (
          <div className="p-4 bg-slate-50 dark:bg-slate-900/80 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
            <div className="text-[11px] text-slate-400 hidden sm:block font-mono">
              Double-click matrix row for full page
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                router.push(`/projects/${project.id}`);
              }}
              className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-[#053229] hover:bg-[#074337] active:scale-95 text-[#E1D4C2] font-bold text-xs flex items-center justify-center gap-2 transition-all shadow-xs cursor-pointer ml-auto"
            >
              <Kanban className="w-4 h-4 text-[#72B0AB]" />
              <span>Launch Full Scrum Analytics Dashboard</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
