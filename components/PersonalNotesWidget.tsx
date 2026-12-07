'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';
import { studioToast } from '@/lib/toast';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Edit3,
  Loader2,
  Lock,
  Pin,
  PinOff,
  Plus,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';

export interface EmployeePersonalNote {
  id: string;
  user_id: string;
  title: string;
  content: string;
  is_pinned: boolean;
  created_at: string;
  updated_at: string;
}

const PERSONAL_NOTE_COLUMNS =
  'id, user_id, title, content, is_pinned, created_at, updated_at';

function sortPersonalNotes(notes: EmployeePersonalNote[]): EmployeePersonalNote[] {
  return [...notes].sort((a, b) => {
    if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
    return (b.updated_at || b.created_at).localeCompare(a.updated_at || a.created_at);
  });
}

function formatNoteTimestamp(iso?: string): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export default function PersonalNotesWidget() {
  const { user, loading: authLoading } = useAuth();
  const supabase = useMemo(() => createClient(), []);

  const [notes, setNotes] = useState<EmployeePersonalNote[]>([]);
  const [loading, setLoading] = useState(false);
  const [tableMissing, setTableMissing] = useState(false);
  const [isExpanded, setIsExpanded] = useState(true);
  const [isComposing, setIsComposing] = useState(false);

  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');
  const [newPinned, setNewPinned] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const userId = user?.id || '';

  const fetchNotes = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('employee_personal_notes')
        .select(PERSONAL_NOTE_COLUMNS)
        .eq('user_id', userId)
        .order('is_pinned', { ascending: false })
        .order('updated_at', { ascending: false })
        .limit(50);

      if (error) {
        const msg = (error.message || '').toLowerCase();
        if (
          msg.includes('employee_personal_notes') &&
          (msg.includes('does not exist') || msg.includes('schema cache'))
        ) {
          setTableMissing(true);
        }
        return;
      }

      setTableMissing(false);
      setNotes(sortPersonalNotes((data as EmployeePersonalNote[]) || []));
    } finally {
      setLoading(false);
    }
  }, [supabase, userId]);

  useEffect(() => {
    if (authLoading || !userId) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (!cancelled) {
        void fetchNotes();
      }
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [authLoading, userId, fetchNotes]);

  const handleCreateNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId) return;
    const trimmedTitle = newTitle.trim();
    const trimmedContent = newContent.trim();
    if (!trimmedTitle && !trimmedContent) {
      studioToast.info('Empty Note', 'Write a title or note before saving.');
      return;
    }

    const nowIso = new Date().toISOString();
    const tempId = `temp-${Date.now()}`;
    const optimisticNote: EmployeePersonalNote = {
      id: tempId,
      user_id: userId,
      title: trimmedTitle,
      content: trimmedContent,
      is_pinned: newPinned,
      created_at: nowIso,
      updated_at: nowIso,
    };

    const previousNotes = notes;
    setNotes((prev) => sortPersonalNotes([optimisticNote, ...prev]));
    setNewTitle('');
    setNewContent('');
    setNewPinned(false);
    setIsComposing(false);
    setSubmitting(true);

    try {
      const { data, error } = await supabase
        .from('employee_personal_notes')
        .insert({
          user_id: userId,
          title: trimmedTitle,
          content: trimmedContent,
          is_pinned: optimisticNote.is_pinned,
        })
        .select(PERSONAL_NOTE_COLUMNS)
        .single();

      if (error) throw error;

      setNotes((prev) =>
        sortPersonalNotes(
          prev.map((n) => (n.id === tempId ? (data as EmployeePersonalNote) : n))
        )
      );
      studioToast.success('Note Saved', 'Stored privately to your workspace.');
    } catch (err: unknown) {
      setNotes(previousNotes);
      const msg = err instanceof Error ? err.message : 'Could not save personal note';
      studioToast.error('Save Failed', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleTogglePin = async (note: EmployeePersonalNote) => {
    if (!userId || note.id.startsWith('temp-')) return;
    const nextPinned = !note.is_pinned;
    const nowIso = new Date().toISOString();
    const previousNotes = notes;

    setNotes((prev) =>
      sortPersonalNotes(
        prev.map((n) =>
          n.id === note.id ? { ...n, is_pinned: nextPinned, updated_at: nowIso } : n
        )
      )
    );

    const { data, error } = await supabase
      .from('employee_personal_notes')
      .update({ is_pinned: nextPinned, updated_at: nowIso })
      .eq('id', note.id)
      .eq('user_id', userId)
      .select(PERSONAL_NOTE_COLUMNS)
      .single();

    if (error) {
      setNotes(previousNotes);
      studioToast.error('Pin Failed', error.message || 'Could not update note pin status');
      return;
    }

    if (data) {
      setNotes((prev) =>
        sortPersonalNotes(
          prev.map((n) => (n.id === note.id ? (data as EmployeePersonalNote) : n))
        )
      );
    }
  };

  const handleSaveEdit = async (note: EmployeePersonalNote) => {
    if (!userId || note.id.startsWith('temp-')) return;
    const trimmedTitle = editTitle.trim();
    const trimmedContent = editContent.trim();
    if (!trimmedTitle && !trimmedContent) {
      studioToast.info('Empty Note', 'Note cannot be completely empty.');
      return;
    }

    const nowIso = new Date().toISOString();
    const previousNotes = notes;
    setSavingEdit(true);

    setNotes((prev) =>
      sortPersonalNotes(
        prev.map((n) =>
          n.id === note.id
            ? { ...n, title: trimmedTitle, content: trimmedContent, updated_at: nowIso }
            : n
        )
      )
    );
    setEditingId(null);

    const { data, error } = await supabase
      .from('employee_personal_notes')
      .update({
        title: trimmedTitle,
        content: trimmedContent,
        updated_at: nowIso,
      })
      .eq('id', note.id)
      .eq('user_id', userId)
      .select(PERSONAL_NOTE_COLUMNS)
      .single();

    setSavingEdit(false);

    if (error) {
      setNotes(previousNotes);
      studioToast.error('Update Failed', error.message || 'Could not update note');
      return;
    }

    if (data) {
      setNotes((prev) =>
        sortPersonalNotes(
          prev.map((n) => (n.id === note.id ? (data as EmployeePersonalNote) : n))
        )
      );
    }
  };

  const handleDeleteNote = async (note: EmployeePersonalNote) => {
    if (!userId || note.id.startsWith('temp-')) return;
    const previousNotes = notes;
    setNotes((prev) => prev.filter((n) => n.id !== note.id));

    const { error } = await supabase
      .from('employee_personal_notes')
      .delete()
      .eq('id', note.id)
      .eq('user_id', userId);

    if (error) {
      setNotes(previousNotes);
      studioToast.error('Delete Failed', error.message || 'Could not delete personal note');
      return;
    }

    studioToast.info('Note Deleted', 'Removed from your private notes.');
  };

  if (authLoading || !userId) return null;

  return (
    <section
      aria-label="Notes"
      className="bg-white border border-[#A78D78]/25 rounded-2xl shadow-xs overflow-hidden transition-all"
    >
      {/* Header Strip */}
      <div className="px-4 sm:px-5 py-3.5 bg-[#FAF8F5] border-b border-[#A78D78]/20 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 flex-wrap min-w-0">
          <div className="w-8 h-8 rounded-xl bg-[#053229] text-[#72B0AB] flex items-center justify-center shrink-0 shadow-2xs">
            <StickyNote className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm font-bold text-[#053229] tracking-tight">
                Notes
              </h2>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-mono font-bold">
                <Lock className="w-2.5 h-2.5 shrink-0" />
                <span>Private · Only visible to you</span>
              </span>
            </div>
            <p className="text-[11px] text-[#355E58] mt-0.5">
              Quick private reminders, checklists &amp; thoughts scoped strictly to your login
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setIsExpanded(true);
              setIsComposing((prev) => !prev);
            }}
            className="min-h-[44px] md:min-h-0 px-3 py-1.5 rounded-xl bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs"
          >
            <Plus className="w-3.5 h-3.5 text-[#72B0AB]" />
            <span>{isComposing ? 'Close Editor' : 'New Note'}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            className="min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0 p-2 rounded-xl border border-[#A78D78]/30 bg-white hover:bg-[#FAF8F5] text-[#355E58] cursor-pointer flex items-center justify-center"
            aria-label={isExpanded ? 'Collapse notes' : 'Expand notes'}
            title={isExpanded ? 'Collapse' : 'Expand'}
          >
            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {isExpanded && (
        <div className="p-4 sm:p-5 space-y-4">
          {tableMissing && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 font-medium">
              Table <code className="font-mono font-bold">public.employee_personal_notes</code> is pending Supabase migration setup. Once created, notes sync privately here.
            </div>
          )}

          {/* New Note Composer */}
          {isComposing && (
            <form
              onSubmit={handleCreateNote}
              className="p-3.5 sm:p-4 rounded-2xl bg-[#FAF8F5] border border-[#A78D78]/30 space-y-2.5 animate-in fade-in duration-150"
            >
              <div className="flex items-center justify-between gap-2">
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Note title (optional)..."
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-white border border-[#A78D78]/30 text-base md:text-xs font-bold text-[#053229] placeholder:text-slate-400 focus:outline-none focus:border-[#053229]"
                />
                <button
                  type="button"
                  onClick={() => setNewPinned((p) => !p)}
                  className={`min-h-[44px] md:min-h-0 px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shrink-0 ${
                    newPinned
                      ? 'bg-[#053229] text-[#E1D4C2] border-[#053229]'
                      : 'bg-white text-[#355E58] border-[#A78D78]/30 hover:bg-white/80'
                  }`}
                  title={newPinned ? 'Unpin note' : 'Pin to top'}
                >
                  <Pin className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{newPinned ? 'Pinned' : 'Pin'}</span>
                </button>
              </div>

              <textarea
                rows={3}
                value={newContent}
                onChange={(e) => setNewContent(e.target.value)}
                placeholder="Write a private note, rough calculation, or call follow-up..."
                className="w-full px-3 py-2.5 rounded-xl bg-white border border-[#A78D78]/30 text-base md:text-xs text-[#053229] placeholder:text-slate-400 focus:outline-none focus:border-[#053229] resize-y"
              />

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsComposing(false);
                    setNewTitle('');
                    setNewContent('');
                    setNewPinned(false);
                  }}
                  className="min-h-[44px] md:min-h-0 px-3.5 py-1.5 rounded-xl border border-[#A78D78]/30 bg-white text-xs font-bold text-[#355E58] hover:bg-[#FAF8F5] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || (!newTitle.trim() && !newContent.trim())}
                  className="min-h-[44px] md:min-h-0 px-4 py-1.5 rounded-xl bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#72B0AB]" />
                  ) : (
                    <Check className="w-3.5 h-3.5 text-[#72B0AB]" />
                  )}
                  <span>Save Private Note</span>
                </button>
              </div>
            </form>
          )}

          {/* Notes Grid */}
          {loading && notes.length === 0 ? (
            <div className="py-6 flex items-center justify-center gap-2 text-xs font-mono text-[#355E58]">
              <Loader2 className="w-4 h-4 animate-spin text-[#72B0AB]" />
              <span>Loading your private notes...</span>
            </div>
          ) : notes.length === 0 ? (
            <div className="py-5 px-4 text-center rounded-xl border border-dashed border-[#A78D78]/30 bg-[#FAF8F5]/60 text-xs text-[#355E58]">
              No notes yet. Click <strong>New Note</strong> above to capture reminders only visible to you.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {notes.map((note) => {
                const isEditing = editingId === note.id;
                return (
                  <div
                    key={note.id}
                    className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-2.5 transition-all ${
                      note.is_pinned
                        ? 'bg-[#FAF8F5] border-[#053229]/35 ring-1 ring-[#72B0AB]/30 shadow-2xs'
                        : 'bg-white border-[#A78D78]/25 hover:border-[#A78D78]/50'
                    }`}
                  >
                    {isEditing ? (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          placeholder="Title..."
                          className="w-full px-2.5 py-1.5 rounded-lg bg-[#FAF8F5] border border-[#A78D78]/30 text-base md:text-xs font-bold text-[#053229] focus:outline-none focus:border-[#053229]"
                        />
                        <textarea
                          rows={3}
                          value={editContent}
                          onChange={(e) => setEditContent(e.target.value)}
                          placeholder="Note content..."
                          className="w-full px-2.5 py-1.5 rounded-lg bg-[#FAF8F5] border border-[#A78D78]/30 text-base md:text-xs text-[#053229] focus:outline-none focus:border-[#053229] resize-y"
                        />
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="min-h-[44px] md:min-h-0 px-2.5 py-1 rounded-lg text-xs font-bold text-[#355E58] hover:bg-slate-100 cursor-pointer flex items-center gap-1"
                          >
                            <X className="w-3 h-3" /> Cancel
                          </button>
                          <button
                            type="button"
                            disabled={savingEdit}
                            onClick={() => void handleSaveEdit(note)}
                            className="min-h-[44px] md:min-h-0 px-3 py-1 rounded-lg bg-[#053229] text-[#E1D4C2] text-xs font-bold hover:bg-[#355E58] cursor-pointer flex items-center gap-1 disabled:opacity-50"
                          >
                            <Check className="w-3 h-3 text-[#72B0AB]" /> Save
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              {note.is_pinned && (
                                <Pin className="w-3.5 h-3.5 text-[#053229] shrink-0 fill-current" />
                              )}
                              <h3 className="font-bold text-xs text-[#053229] truncate">
                                {note.title || 'Untitled Note'}
                              </h3>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => void handleTogglePin(note)}
                                className="min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0 p-1.5 rounded-lg text-[#355E58] hover:text-[#053229] hover:bg-[#FAF8F5] cursor-pointer flex items-center justify-center"
                                title={note.is_pinned ? 'Unpin' : 'Pin to top'}
                              >
                                {note.is_pinned ? (
                                  <PinOff className="w-3.5 h-3.5" />
                                ) : (
                                  <Pin className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingId(note.id);
                                  setEditTitle(note.title || '');
                                  setEditContent(note.content || '');
                                }}
                                className="min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0 p-1.5 rounded-lg text-[#355E58] hover:text-[#053229] hover:bg-[#FAF8F5] cursor-pointer flex items-center justify-center"
                                title="Edit note"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteNote(note)}
                                className="min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0 p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer flex items-center justify-center"
                                title="Delete note"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {note.content && (
                            <p className="text-xs text-[#355E58] whitespace-pre-wrap break-words leading-relaxed">
                              {note.content}
                            </p>
                          )}
                        </div>

                        <div className="pt-2 border-t border-[#A78D78]/15 flex items-center justify-between text-[10px] font-mono text-slate-400">
                          <span>{formatNoteTimestamp(note.updated_at || note.created_at)}</span>
                          {note.is_pinned && (
                            <span className="text-[#053229] font-bold uppercase">Pinned</span>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
