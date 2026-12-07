'use client';

import React, { useState, useEffect, useRef } from 'react';
import { createClient } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';
import { studioToast } from '@/lib/toast';
import { formatISTTime } from '@/lib/shiftGovernance';
import {
  X,
  Send,
  Loader2,
  AlertTriangle,
  ArrowRightCircle,
  Package,
  FileText,
  Clock,
  User,
  Radio,
  Filter,
  Building2,
  MessageSquare,
} from 'lucide-react';
import PrioritySelector from '@/components/PrioritySelector';
import { CeoPriority, dispatchCeoUpdate } from '@/lib/ceoNotifications';
import ProjectChatBox from '@/components/ProjectChatBox';

export interface ProjectNote {
  id: string;
  project_id: string;
  user_id?: string | null;
  author_name: string;
  department: 'ceo' | 'architecture' | 'site_engineering' | 'procurement' | 'hr' | string;
  note_type: 'general' | 'blocker' | 'next_move' | 'material_update' | 'staffing_update' | string;
  content: string;
  created_at: string;
  updated_at?: string;
}

export interface ProjectNotesModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: {
    id: string;
    name?: string;
    project_name?: string;
    company_name?: string;
    client_name?: string;
    status?: string;
    project_code?: string;
  } | null;
  currentDepartment: 'architecture' | 'site_engineering' | 'procurement' | 'ceo' | 'hr' | string;
}

export default function ProjectNotesModal({
  isOpen,
  onClose,
  project,
  currentDepartment,
}: ProjectNotesModalProps) {
  const { user } = useAuth();
  const supabase = createClient();

  const [notes, setNotes] = useState<ProjectNote[]>([]);
  const [hasMoreNotes, setHasMoreNotes] = useState(false);
  const [loadingOlderNotes, setLoadingOlderNotes] = useState(false);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [content, setContent] = useState('');
  const [selectedType, setSelectedType] = useState<'general' | 'blocker' | 'next_move' | 'material_update' | 'staffing_update'>('general');
  const [notePriority, setNotePriority] = useState<CeoPriority>('Normal');
  const [activeFilter, setActiveFilter] = useState<'all' | 'blocker' | 'next_move' | 'material_update' | 'staffing_update'>('all');
  const [modalTab, setModalTab] = useState<'chat' | 'notes'>('chat');

  const notesEndRef = useRef<HTMLDivElement | null>(null);

  // Normalizing project display name
  const projectName = project?.name || project?.project_name || 'Commission';
  const companyName = project?.company_name || project?.client_name || '';

  // Load existing notes & bind real-time channel
  useEffect(() => {
    const targetProjectId = project?.id;
    if (!isOpen || !targetProjectId) return;

    let isMounted = true;

    async function fetchNotes() {
      if (isMounted) setLoading(true);
      try {
        const { data, error } = await supabase
          .from('project_notes')
          .select('id, project_id, user_id, author_name, department, note_type, content, created_at, updated_at')
          .eq('project_id', targetProjectId)
          .order('created_at', { ascending: false })
          .limit(51);

        if (error) {
          console.error('Error fetching project_notes:', error);
          studioToast.error('Failed to load notes', error.message);
        } else if (isMounted && data) {
          const rows = data as ProjectNote[];
          setHasMoreNotes(rows.length > 50);
          setNotes(rows.slice(0, 50));
        }
      } catch (err: unknown) {
        console.error('Fetch notes exception:', err);
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    const initTimer = window.setTimeout(() => {
      void fetchNotes();
    }, 0);

    // Setup Supabase Realtime channel for live multi-user synchronization
    const channel = supabase
      .channel(`project-notes-${targetProjectId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'project_notes',
          filter: `project_id=eq.${targetProjectId}`,
        },
        (payload) => {
          const newNote = payload.new as ProjectNote;
          setNotes((prev) => {
            if (prev.some((n) => n.id === newNote.id)) return prev;
            return [newNote, ...prev];
          });
        }
      )
      .subscribe();

    return () => {
      isMounted = false;
      window.clearTimeout(initTimer);
      supabase.removeChannel(channel);
    };
  }, [isOpen, project?.id, supabase]);

  // Handle ESC key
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

  const handleSubmitNote = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = content.trim();
    if (!trimmed) {
      studioToast.error('Validation Error', 'Note content cannot be empty.');
      return;
    }

    setSubmitting(true);

    // Compute author name
    const metadataFullName = (user as { user_metadata?: { full_name?: string } } | null)?.user_metadata?.full_name;
    const authorName =
      user?.full_name ||
      metadataFullName ||
      user?.email?.split('@')[0] ||
      (currentDepartment === 'ceo' ? 'Executive Director' : 'Studio Member');

    const payload = {
      project_id: project.id,
      user_id: user?.id || null,
      author_name: authorName,
      department: currentDepartment,
      note_type: selectedType,
      content: trimmed,
    };

    try {
      const { data, error } = await supabase
        .from('project_notes')
        .insert([payload])
        .select()
        .single();

      if (error) {
        throw error;
      }

      if (data) {
        setNotes((prev) => {
          if (prev.some((n) => n.id === data.id)) return prev;
          return [data as ProjectNote, ...prev];
        });
      }

      const effectivePriority: CeoPriority =
        selectedType === 'blocker' && (notePriority === 'Low' || notePriority === 'Normal')
          ? 'Critical'
          : notePriority;

      await dispatchCeoUpdate({
        projectId: project.id,
        senderId: user?.id || null,
        sourceModule:
          selectedType === 'blocker'
            ? 'BLOCKER'
            : (currentDepartment || 'NOTES').toUpperCase(),
        title: `${selectedType === 'blocker' ? 'Project Blocker' : 'Project Note'} · ${projectName}`,
        message: `${authorName} (${getDepartmentBadge(currentDepartment).label}): ${trimmed}`,
        priority: effectivePriority,
      });

      setContent('');
      setNotePriority('Normal');
      studioToast.success(
        selectedType === 'blocker' ? 'Blocker Logged' : 'Note Recorded',
        'Synced live across Architecture, Civil & Site, and CEO Updates.'
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Database error';
      studioToast.error('Failed to post note', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const getDepartmentBadge = (dept: string) => {
    const d = (dept || '').toLowerCase().trim();
    switch (d) {
      case 'ceo':
      case 'executive':
      case 'super_admin':
        return {
          label: 'Executive CEO',
          className: 'bg-[#053229] text-[#E1D4C2] border-[#053229]',
        };
      case 'architecture':
      case 'architect':
      case 'design':
        return {
          label: 'Architecture Desk',
          className: 'bg-[#72B0AB]/15 text-[#053229] border border-[#72B0AB]/40',
        };
      case 'site_engineering':
      case 'site':
      case 'civil':
        return {
          label: 'Civil & Site Lead',
          className: 'bg-[#B89D47]/15 text-[#735a16] border border-[#B89D47]/40',
        };
      case 'procurement':
        return {
          label: 'Procurement & Vendor',
          className: 'bg-sky-50 text-[#0284c7] border border-sky-300',
        };
      case 'hr':
      case 'people':
      case 'people_ops':
        return {
          label: 'HR & People Ops',
          className: 'bg-emerald-50 text-emerald-800 border border-emerald-300',
        };
      default:
        return {
          label: dept.toUpperCase(),
          className: 'bg-zinc-100 text-zinc-700 border border-zinc-200',
        };
    }
  };

  const getTypeBadge = (type: string) => {
    switch (type) {
      case 'blocker':
        return {
          label: 'Blocker / Constraint',
          icon: <AlertTriangle className="w-3 h-3 text-red-600" />,
          className: 'bg-rose-50 text-rose-700 border border-rose-200',
        };
      case 'next_move':
        return {
          label: 'Next Move',
          icon: <ArrowRightCircle className="w-3 h-3 text-purple-600" />,
          className: 'bg-purple-50 text-purple-700 border border-purple-200',
        };
      case 'material_update':
        return {
          label: 'Material Update',
          icon: <Package className="w-3 h-3 text-sky-600" />,
          className: 'bg-sky-50 text-sky-700 border border-sky-200',
        };
      case 'staffing_update':
      case 'hr_update':
        return {
          label: 'Staffing & HR Note',
          icon: <User className="w-3 h-3 text-emerald-600" />,
          className: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
        };
      default:
        return {
          label: 'General',
          icon: <FileText className="w-3 h-3 text-zinc-500" />,
          className: 'bg-zinc-100 text-zinc-700 border border-zinc-200',
        };
    }
  };

  const formatNoteTime = (isoString: string) => {
    if (!isoString) return '';
    return formatISTTime(isoString, false);
  };

  const filteredNotes = notes.filter((n) => {
    if (activeFilter === 'all') return true;
    if (activeFilter === 'staffing_update') {
      return n.note_type === 'staffing_update' || n.note_type === 'hr_update';
    }
    return n.note_type === activeFilter;
  });

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-6 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150">
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl bg-white border border-[#A78D78]/30 rounded-3xl shadow-2xl flex flex-col max-h-[92dvh] overflow-hidden select-none"
      >
        {/* Modal Header */}
        <div className="p-4 sm:p-5 bg-[#FAF8F5] border-b border-[#A78D78]/20 flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] font-mono uppercase tracking-wider font-bold text-[#355E58] bg-[#053229]/5 border border-[#A78D78]/30 px-2 py-0.5 rounded-full flex items-center gap-1.5">
                <Radio className="w-2.5 h-2.5 text-emerald-600 animate-pulse" />
                Live Cross-Department Sync
              </span>
              {project.status && (
                <span className="text-[10px] font-mono uppercase font-bold text-zinc-600 bg-white border border-zinc-200 px-2 py-0.5 rounded-full">
                  {project.status}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <Building2 className="w-5 h-5 text-[#053229] shrink-0" />
              <h2 className="text-base sm:text-lg font-black text-[#053229] truncate tracking-tight">
                {projectName}
              </h2>
            </div>

            {companyName && (
              <p className="text-xs text-[#355E58] font-medium flex items-center gap-1.5">
                <span>Commission Portfolio:</span>
                <span className="font-bold text-[#053229]">{companyName}</span>
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white border border-[#A78D78]/30 text-zinc-400 hover:text-zinc-800 hover:bg-zinc-100 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            title="Close (ESC)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher: Live Team Chat Room vs Structured Blocker/Stage Notes */}
        <div className="px-4 sm:px-5 py-2 bg-[#FAF8F5] border-b border-[#A78D78]/20 flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setModalTab('chat')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              modalTab === 'chat'
                ? 'bg-gradient-to-r from-[#0f172a] via-[#1e3a8a] to-[#0d9488] text-white shadow-xs'
                : 'bg-white border border-[#A78D78]/25 text-[#355E58] hover:text-[#053229]'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>💬 Live Team Chat &amp; Theme</span>
          </button>

          <button
            type="button"
            onClick={() => setModalTab('notes')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              modalTab === 'notes'
                ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
                : 'bg-white border border-[#A78D78]/25 text-[#355E58] hover:text-[#053229]'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Structured Notes &amp; Blockers ({notes.length})</span>
          </button>
        </div>

        {modalTab === 'chat' ? (
          <div className="p-4 bg-slate-50/70 dark:bg-slate-950/60 overflow-hidden">
            <ProjectChatBox
              projectId={project.id}
              projectName={projectName}
              heightClass="h-[520px]"
            />
          </div>
        ) : (
        <>
        {/* Filter Toolbar */}
        <div className="px-4 sm:px-5 py-2.5 bg-white border-b border-[#A78D78]/15 flex items-center justify-between gap-2 flex-wrap text-xs">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[10px] font-mono uppercase font-bold text-zinc-400 mr-1 flex items-center gap-1">
              <Filter className="w-3 h-3" /> Filter:
            </span>
            {(
              [
                { id: 'all', label: `All Notes (${notes.length})` },
                { id: 'blocker', label: `Blockers (${notes.filter((n) => n.note_type === 'blocker').length})` },
                { id: 'next_move', label: `Next Moves (${notes.filter((n) => n.note_type === 'next_move').length})` },
                { id: 'material_update', label: `Materials (${notes.filter((n) => n.note_type === 'material_update').length})` },
                { id: 'staffing_update', label: `Staffing/HR (${notes.filter((n) => n.note_type === 'staffing_update' || n.note_type === 'hr_update').length})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setActiveFilter(f.id)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer ${
                  activeFilter === f.id
                    ? 'bg-[#053229] text-[#E1D4C2] shadow-2xs'
                    : 'bg-zinc-50 hover:bg-zinc-100 text-zinc-600 border border-zinc-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <span className="text-[10px] font-mono text-zinc-400">
            Realtime updates active
          </span>
        </div>

        {/* Notes Scrollable Feed */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 bg-[#FAF8F5]/30">
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center text-xs font-mono font-bold text-[#355E58]">
              <Loader2 className="w-5 h-5 animate-spin mb-2 text-[#72B0AB]" />
              Syncing cross-department project feed...
            </div>
          ) : filteredNotes.length === 0 ? (
            <div className="py-14 text-center border-2 border-dashed border-[#A78D78]/25 rounded-2xl p-6 bg-white/70">
              <FileText className="w-8 h-8 text-zinc-300 mx-auto mb-2" />
              <p className="text-xs font-bold text-zinc-700">No project notes or blockers logged yet.</p>
              <p className="text-[11px] text-zinc-400 mt-1 max-w-sm mx-auto">
                Post an architectural revision, site impediment, or procurement delivery timeline below. All connected studio hubs will receive it instantly.
              </p>
            </div>
          ) : (
            filteredNotes.map((note) => {
              const deptBadge = getDepartmentBadge(note.department);
              const typeBadge = getTypeBadge(note.note_type);

              return (
                <div
                  key={note.id}
                  className="p-3.5 bg-white border border-[#A78D78]/20 rounded-2xl shadow-xs space-y-2 hover:border-[#A78D78]/40 transition-colors"
                >
                  {/* Note Meta Bar */}
                  <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`text-[10px] font-mono uppercase font-black px-2 py-0.5 rounded-full ${deptBadge.className}`}
                      >
                        {deptBadge.label}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full inline-flex items-center gap-1 ${typeBadge.className}`}
                      >
                        {typeBadge.icon}
                        <span>{typeBadge.label}</span>
                      </span>
                    </div>

                    <div className="flex items-center gap-2 text-[10px] font-mono text-zinc-400">
                      <span className="flex items-center gap-1 font-bold text-zinc-600">
                        <User className="w-3 h-3 text-[#72B0AB]" />
                        {note.author_name}
                      </span>
                      <span>&bull;</span>
                      <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {formatNoteTime(note.created_at)}
                      </span>
                    </div>
                  </div>

                  {/* Note Content */}
                  <p className="text-xs text-zinc-800 whitespace-pre-wrap leading-relaxed select-text font-medium">
                    {note.content}
                  </p>
                </div>
              );
            })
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
                      .select('id, project_id, user_id, author_name, department, note_type, content, created_at, updated_at')
                      .eq('project_id', project.id)
                      .order('created_at', { ascending: false })
                      .range(notes.length, notes.length + 50);
                    if (Array.isArray(data)) {
                      const rows = data as ProjectNote[];
                      setHasMoreNotes(rows.length > 50);
                      const pageRows = rows.slice(0, 50);
                      setNotes((prev) => {
                        const seen = new Set(prev.map((n) => n.id));
                        return [...prev, ...pageRows.filter((n) => !seen.has(n.id))];
                      });
                    }
                  } finally {
                    setLoadingOlderNotes(false);
                  }
                }}
                className="px-3.5 py-1.5 rounded-xl border border-[#A78D78]/35 bg-white hover:bg-[#FAF8F5] text-xs font-mono font-bold text-[#053229] cursor-pointer disabled:opacity-50"
              >
                {loadingOlderNotes ? 'Loading older...' : 'Load older'}
              </button>
            </div>
          )}
          <div ref={notesEndRef} />
        </div>

        {/* New Note Form */}
        <form
          onSubmit={handleSubmitNote}
          className="p-4 sm:p-5 bg-white border-t border-[#A78D78]/20 space-y-3"
        >
          {/* Note Type Selector */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                Note Category:
              </span>
              {(
                [
                  { id: 'general', label: 'General', icon: <FileText className="w-3 h-3" /> },
                  { id: 'staffing_update', label: 'Staffing / HR Note', icon: <User className="w-3 h-3 text-emerald-500" /> },
                  { id: 'blocker', label: 'Blocker / Constraint', icon: <AlertTriangle className="w-3 h-3 text-red-500" /> },
                  { id: 'next_move', label: 'Next Move', icon: <ArrowRightCircle className="w-3 h-3 text-purple-500" /> },
                  { id: 'material_update', label: 'Material Update', icon: <Package className="w-3 h-3 text-sky-500" /> },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setSelectedType(t.id);
                    if (t.id === 'blocker' && (notePriority === 'Low' || notePriority === 'Normal')) {
                      setNotePriority('Critical');
                    }
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 transition-all cursor-pointer ${
                    selectedType === t.id
                      ? 'bg-[#053229] text-[#E1D4C2] shadow-2xs'
                      : 'bg-zinc-50 hover:bg-zinc-100 text-zinc-600 border border-zinc-200'
                  }`}
                >
                  {t.icon}
                  <span>{t.label}</span>
                </button>
              ))}
            </div>

            <span className="text-[10px] font-mono text-[#355E58]">
              Broadcasting as <strong className="text-[#053229]">{getDepartmentBadge(currentDepartment).label}</strong>
            </span>
          </div>

          <PrioritySelector
            value={notePriority}
            onChange={setNotePriority}
            compact
            label="CEO Priority Level"
          />

          {/* Text Input */}
          <div className="relative">
            <textarea
              required
              rows={3}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder={`Write cross-departmental note, site constraint, or procurement update for ${projectName}...`}
              className="w-full px-3.5 py-2.5 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-2xl text-xs text-[#053229] placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-[#053229] focus:bg-white transition-all resize-none"
            />
          </div>

          {/* Form Actions */}
          <div className="flex items-center justify-between gap-2">
            <p className="text-[10px] text-zinc-400 font-mono">
              Press Post to sync instantly to Architecture, Civil & Site, and Procurement.
            </p>

            <button
              type="submit"
              disabled={submitting || !content.trim()}
              className="px-4 py-2 bg-[#053229] text-[#E1D4C2] hover:bg-[#355E58] rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-sm transition-all cursor-pointer disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Posting...</span>
                </>
              ) : (
                <>
                  <Send className="w-3.5 h-3.5" />
                  <span>Post Note</span>
                </>
              )}
            </button>
          </div>
        </form>
        </>
        )}
      </div>
    </div>
  );
}
