'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { studioToast } from '@/lib/toast';
import NotesListPane from './NotesListPane';
import NoteTipTapEditor from './NoteTipTapEditor';
import NotesContextPanel from './NotesContextPanel';
import NotesCommandPalette from './NotesCommandPalette';
import QuickSiteNoteFab from './QuickSiteNoteFab';
import {
  EMPTY_COUNTS,
  NOTE_COLOR_CONFIG,
  NOTE_TYPE_CONFIG,
  NOTE_TYPES,
  extractPlainTextFromTipTap,
  type LinkableEntityOption,
  type NoteActionItemRecord,
  type NoteActivityLogRecord,
  type NoteAttachmentRecord,
  type NoteColorKey,
  type NoteLinkRecord,
  type NoteListItem,
  type NoteRecord,
  type NotesCountsSummary,
  type NoteSmartView,
  type NoteType,
  type NoteVersionRecord,
  type NoteVisibility,
  type ProjectReferenceOption,
  type StudioStaffOption,
  type TipTapNode,
} from '@/lib/notes/types';
import {
  fetchNoteReferencesCached,
  fetchNotesListCached,
  invalidateNotesCaches,
  uploadNoteAttachmentFile,
} from '@/lib/notes/clientData';
import { exportNoteAsAalekhPdf } from '@/lib/notes/pdfExport';
import {
  ArrowLeft,
  CheckCircle2,
  CloudOff,
  FileDown,
  FileText,
  FolderKanban,
  Globe,
  Loader2,
  Lock,
  PanelRight,
  Pin,
  Plus,
  Trash2,
  Users,
  X,
} from 'lucide-react';

interface PresenceViewer {
  userId: string;
  fullName: string;
}

type SaveStatus = 'saved' | 'saving' | 'error';

export default function NotesWorkspace() {
  const { user, loading: authLoading } = useAuth();
  const { isDarkMode } = useTheme();
  const router = useRouter();
  const searchParams = useSearchParams();
  const supabase = useMemo(() => createClient(), []);

  // Zone 1 & 2 state (initialized from URL params controlled by main Internal Tool Sidebar)
  const initialViewParam = searchParams.get('view');
  const initialTypeParam = searchParams.get('type');
  const [activeView, setActiveView] = useState<NoteSmartView>(
    initialViewParam === 'pinned' || initialViewParam === 'mine' || initialViewParam === 'shared'
      ? initialViewParam
      : 'all'
  );
  const [filterType, setFilterType] = useState<NoteType | ''>(
    initialTypeParam && NOTE_TYPES.includes(initialTypeParam as NoteType)
      ? (initialTypeParam as NoteType)
      : ''
  );
  const [filterProjectId, setFilterProjectId] = useState<string>('');
  const [filterOwnerId, setFilterOwnerId] = useState<string>('');
  const [filterFrom, setFilterFrom] = useState<string>('');
  const [filterTo, setFilterTo] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [debouncedQuery, setDebouncedQuery] = useState<string>('');

  const [notes, setNotes] = useState<NoteListItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [counts, setCounts] = useState<NotesCountsSummary>(EMPTY_COUNTS);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  // References (staff & projects via lib/queryCache)
  const [staff, setStaff] = useState<StudioStaffOption[]>([]);
  const [projects, setProjects] = useState<ProjectReferenceOption[]>([]);

  // Active Note & Zone 4 state
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(
    () => searchParams.get('note') || null
  );
  const [activeNote, setActiveNote] = useState<NoteRecord | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [links, setLinks] = useState<NoteLinkRecord[]>([]);
  const [actionItems, setActionItems] = useState<NoteActionItemRecord[]>([]);
  const [attachments, setAttachments] = useState<NoteAttachmentRecord[]>([]);
  const [versions, setVersions] = useState<NoteVersionRecord[]>([]);
  const [activityLogs, setActivityLogs] = useState<NoteActivityLogRecord[]>([]);
  const [backlinks, setBacklinks] = useState<NoteListItem[]>([]);

  // Editor live metadata & autosave state
  const [draftTitle, setDraftTitle] = useState('');
  const [tagInput, setTagInput] = useState('');
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const [saveErrorMsg, setSaveErrorMsg] = useState<string>('');
  const [presenceViewers, setPresenceViewers] = useState<PresenceViewer[]>([]);

  const getAuthHeaders = useCallback(
    async (withJson = false): Promise<Record<string, string>> => {
      const headers: Record<string, string> = {};
      if (withJson) headers['Content-Type'] = 'application/json';
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.access_token) {
          headers.Authorization = `Bearer ${session.access_token}`;
        }
      } catch {
        // cookie auth still applies
      }
      return headers;
    },
    [supabase]
  );
  const autosaveTimerRef = useRef<number | null>(null);
  const htmlGetterRef = useRef<() => string>(() => '');
  const handledActionRef = useRef<boolean>(false);

  // Layout panels / mobile stack state
  const [isContextOpen, setIsContextOpen] = useState(true);
  const [isMobileContextOpen, setIsMobileContextOpen] = useState(false);
  const [mobilePane, setMobilePane] = useState<'list' | 'editor'>('list');
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);

  // Broadcast live Notes counts & filter state to main Sidebar
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('archemist_notes_counts', { detail: counts }));
  }, [counts]);

  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('archemist_notes_nav', { detail: { view: activeView, type: filterType } })
    );
  }, [activeView, filterType]);

  // Listen to filter/view clicks and + New Note triggers from the main Sidebar
  useEffect(() => {
    const onSidebarFilter = (evt: Event) => {
      const detail = (evt as CustomEvent<{ view?: NoteSmartView; type?: NoteType | '' }>).detail;
      if (!detail) return;
      if (detail.view) setActiveView(detail.view);
      if (detail.type !== undefined) setFilterType(detail.type);
    };
    window.addEventListener('archemist_notes_filter', onSidebarFilter);
    return () => window.removeEventListener('archemist_notes_filter', onSidebarFilter);
  }, []);

  // Debounce search input
  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQuery(searchQuery), 220);
    return () => window.clearTimeout(t);
  }, [searchQuery]);

  // Global Cmd+K / Ctrl+K listener inside /notes
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen((p) => !p);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Redirect to login if unauthenticated
  useEffect(() => {
    if (!authLoading && !user) {
      router.replace('/login');
    }
  }, [authLoading, user, router]);

  // Load studio staff + projects via cachedQuery once user is ready
  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    void fetchNoteReferencesCached(supabase).then((refs) => {
      if (!cancelled) {
        setStaff(refs.staff);
        setProjects(refs.projects);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [user?.id, supabase]);

  const loadNotesList = useCallback(
    async (offset = 0, append = false) => {
      if (!user?.id) return;
      if (append) {
        setLoadingMore(true);
      } else {
        setLoadingList(true);
      }
      try {
        const res = await fetchNotesListCached({
          q: debouncedQuery,
          view: activeView,
          type: filterType,
          projectId: filterProjectId,
          ownerId: filterOwnerId,
          from: filterFrom,
          to: filterTo,
          limit: 50,
          offset,
        });
        setHasMore(res.hasMore);
        setCounts(res.counts);
        setNotes((prev) => {
          if (!append) return res.notes;
          const seen = new Set(prev.map((n) => n.id));
          return [...prev, ...res.notes.filter((n) => !seen.has(n.id))];
        });

        if (!append && !selectedNoteId && res.notes.length > 0) {
          setSelectedNoteId(res.notes[0].id);
        }
      } catch (err: unknown) {
        studioToast.error(
          'Notes Sync Warning',
          err instanceof Error ? err.message : 'Unable to fetch notes'
        );
      } finally {
        setLoadingList(false);
        setLoadingMore(false);
      }
    },
    [
      user?.id,
      debouncedQuery,
      activeView,
      filterType,
      filterProjectId,
      filterOwnerId,
      filterFrom,
      filterTo,
      selectedNoteId,
    ]
  );

  useEffect(() => {
    if (!user?.id) return;
    const t = window.setTimeout(() => {
      void loadNotesList(0, false);
    }, 0);
    return () => window.clearTimeout(t);
  }, [user?.id, loadNotesList]);

  // Fetch full selected note details
  const loadNoteDetail = useCallback(async (noteId: string) => {
    setLoadingDetail(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/notes/${encodeURIComponent(noteId)}`, {
        headers,
        cache: 'no-store',
      });
      const json = (await res.json()) as {
        success?: boolean;
        note?: NoteRecord;
        links?: NoteLinkRecord[];
        actionItems?: NoteActionItemRecord[];
        attachments?: NoteAttachmentRecord[];
        versions?: NoteVersionRecord[];
        activityLogs?: NoteActivityLogRecord[];
        backlinks?: NoteListItem[];
        error?: string;
      };
      if (!res.ok || !json.success || !json.note) {
        throw new Error(json.error || 'Note unavailable');
      }
      setActiveNote(json.note);
      setDraftTitle(json.note.title);
      setLinks(json.links || []);
      setActionItems(json.actionItems || []);
      setAttachments(json.attachments || []);
      setVersions(json.versions || []);
      setActivityLogs(json.activityLogs || []);
      setBacklinks(json.backlinks || []);
      setSaveErrorMsg('');
      setSaveStatus('saved');
    } catch (err: unknown) {
      studioToast.error(
        'Load Failed',
        err instanceof Error ? err.message : 'Could not open selected note'
      );
    } finally {
      setLoadingDetail(false);
    }
  }, [getAuthHeaders]);

  useEffect(() => {
    if (!user?.id || !selectedNoteId) return;
    const t = window.setTimeout(() => {
      void loadNoteDetail(selectedNoteId);
    }, 0);
    return () => window.clearTimeout(t);
  }, [user?.id, selectedNoteId, loadNoteDetail]);

  // Realtime Presence per active note (always cleans up channel on switch/unmount)
  useEffect(() => {
    if (!user?.id || !selectedNoteId) {
      return;
    }

    const channel = supabase.channel(`note-presence-${selectedNoteId}`, {
      config: { presence: { key: user.id } },
    });

    channel
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState<PresenceViewer>();
        const viewers: PresenceViewer[] = [];
        const seen = new Set<string>();
        Object.values(state).forEach((entries) => {
          entries.forEach((entry) => {
            if (entry?.userId && !seen.has(entry.userId)) {
              seen.add(entry.userId);
              viewers.push({
                userId: entry.userId,
                fullName: entry.fullName || 'Studio Member',
              });
            }
          });
        });
        setPresenceViewers(viewers);
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track({
            userId: user.id,
            fullName: user.full_name || user.email?.split('@')[0] || 'Member',
          });
        }
      });

    return () => {
      setPresenceViewers([]);
      supabase.removeChannel(channel);
    };
  }, [supabase, user?.id, user?.full_name, user?.email, selectedNoteId]);

  // Persist note edits to PATCH /api/notes/[id]
  const commitPatch = useCallback(
    async (
      noteId: string,
      payload: Record<string, unknown>,
      refreshList = false
    ) => {
      setSaveStatus('saving');
      setSaveErrorMsg('');
      try {
        const headers = await getAuthHeaders(true);
        const res = await fetch(`/api/notes/${encodeURIComponent(noteId)}`, {
          method: 'PATCH',
          headers,
          body: JSON.stringify(payload),
        });
        const json = (await res.json()) as {
          success?: boolean;
          note?: NoteRecord;
          links?: NoteLinkRecord[];
          actionItems?: NoteActionItemRecord[];
          versions?: NoteVersionRecord[];
          error?: string;
        };
        if (!res.ok || !json.success || !json.note) {
          throw new Error(json.error || `Save failed (HTTP ${res.status})`);
        }
        setActiveNote(json.note);
        if (json.links) setLinks(json.links);
        if (json.actionItems) setActionItems(json.actionItems);
        if (json.versions) setVersions(json.versions);

        // Optimistically keep Zone 2 list row synced
        setNotes((prev) =>
          prev.map((row) =>
            row.id === noteId
              ? {
                  ...row,
                  title: json.note!.title,
                  note_type: json.note!.note_type,
                  visibility: json.note!.visibility,
                  is_pinned: json.note!.is_pinned,
                  project_id: json.note!.project_id,
                  project_name: json.note!.project_name,
                  content_text: json.note!.content_text,
                  updated_at: json.note!.updated_at,
                  tags: json.note!.tags || row.tags,
                  color: json.note!.color || row.color,
                }
              : row
          )
        );
        invalidateNotesCaches();
        setSaveErrorMsg('');
        setSaveStatus('saved');

        if (refreshList) {
          void loadNotesList(0, false);
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Unable to save note changes';
        setSaveErrorMsg(msg);
        setSaveStatus('error');
      }
    },
    [getAuthHeaders, loadNotesList]
  );

  // Debounced 800ms autosave for editor & title changes
  const scheduleAutosave = useCallback(
    (noteId: string, patch: Record<string, unknown>) => {
      setSaveStatus('saving');
      if (autosaveTimerRef.current) {
        window.clearTimeout(autosaveTimerRef.current);
      }
      autosaveTimerRef.current = window.setTimeout(() => {
        void commitPatch(noteId, patch, false);
      }, 800);
    },
    [commitPatch]
  );

  useEffect(() => {
    return () => {
      if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
    };
  }, []);

  const handleSelectNote = (noteId: string) => {
    if (autosaveTimerRef.current) {
      window.clearTimeout(autosaveTimerRef.current);
    }
    setSelectedNoteId(noteId);
    setMobilePane('editor');
  };

  const handleCreateNote = useCallback(async (
    noteType: NoteType,
    useTemplate = false,
    overrides?: {
      title?: string;
      content_json?: TipTapNode;
      visibility?: NoteVisibility;
    }
  ): Promise<NoteRecord | null> => {
    try {
      const selectedProj = filterProjectId
        ? projects.find((p) => p.id === filterProjectId)
        : undefined;

      const headers = await getAuthHeaders(true);
      const res = await fetch('/api/notes', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          note_type: noteType,
          useTemplate,
          title: overrides?.title,
          content_json: overrides?.content_json,
          visibility: overrides?.visibility || (selectedProj ? 'project' : 'team'),
          project_id: selectedProj?.id || null,
          project_name: selectedProj?.project_name || null,
        }),
      });
      const json = (await res.json()) as {
        success?: boolean;
        note?: NoteRecord;
        error?: string;
      };
      if (!res.ok || !json.success || !json.note) {
        throw new Error(json.error || 'Could not create note');
      }
      invalidateNotesCaches();
      setSelectedNoteId(json.note.id);
      setMobilePane('editor');
      void loadNotesList(0, false);
      return json.note;
    } catch (err: unknown) {
      studioToast.error(
        'Create Failed',
        err instanceof Error ? err.message : 'Unable to create note'
      );
      return null;
    }
  }, [filterProjectId, projects, loadNotesList, getAuthHeaders]);

  useEffect(() => {
    if (!user?.id) return;
    if (searchParams.get('action') === 'new' && !handledActionRef.current) {
      handledActionRef.current = true;
      const t = window.setTimeout(() => {
        void handleCreateNote(filterType || 'Design', false);
        router.replace('/notes');
      }, 0);
      return () => window.clearTimeout(t);
    }
    const onNewAction = (evt: Event) => {
      const detail = (evt as CustomEvent<{ action?: string; type?: NoteType; useTemplate?: boolean }>).detail;
      if (detail?.action === 'new') {
        void handleCreateNote(detail.type || filterType || 'Design', detail.useTemplate ?? false);
      }
    };
    window.addEventListener('archemist_notes_action', onNewAction);
    return () => window.removeEventListener('archemist_notes_action', onNewAction);
  }, [user?.id, searchParams, filterType, handleCreateNote, router]);

  const handleTogglePin = async (note: NoteListItem, e: React.MouseEvent) => {
    e.stopPropagation();
    const nextPinned = !note.is_pinned;
    setNotes((prev) =>
      prev.map((n) => (n.id === note.id ? { ...n, is_pinned: nextPinned } : n))
    );
    await commitPatch(note.id, { is_pinned: nextPinned }, true);
  };

  const handleDeleteActiveNote = async () => {
    if (!activeNote) return;
    if (activeNote.owner_id !== user?.id) {
      studioToast.error('Owner Only', 'Only the note owner can delete this note.');
      return;
    }
    const deletingId = activeNote.id;
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/notes/${encodeURIComponent(deletingId)}`, {
        method: 'DELETE',
        headers,
      });
      const json = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Delete failed');
      }
      invalidateNotesCaches();
      setActiveNote(null);
      setSelectedNoteId(null);
      setMobilePane('list');
      studioToast.info('Note Deleted', 'Removed note from workspace.');
      void loadNotesList(0, false);
    } catch (err: unknown) {
      studioToast.error(
        'Delete Failed',
        err instanceof Error ? err.message : 'Could not delete note'
      );
    }
  };

  const handleUploadAttachment = async (
    file: File,
    kind: 'photo' | 'voice' | 'file'
  ): Promise<string | null> => {
    if (!activeNote) return null;
    try {
      const attachment = await uploadNoteAttachmentFile(
        supabase,
        activeNote.id,
        file,
        kind
      );
      setAttachments((prev) => [attachment, ...prev]);
      return attachment.public_url || null;
    } catch (err: unknown) {
      studioToast.error(
        'Upload Failed',
        err instanceof Error ? err.message : 'Could not upload file'
      );
      return null;
    }
  };

  const handleAddTag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeNote) return;
    const cleaned = tagInput.trim().replace(/^#/, '');
    if (!cleaned) return;
    const nextTags = Array.from(new Set([...(activeNote.tags || []), cleaned]));
    setTagInput('');
    await commitPatch(activeNote.id, { tags: nextTags });
  };

  const handleRemoveTag = async (tag: string) => {
    if (!activeNote) return;
    const nextTags = (activeNote.tags || []).filter((t) => t !== tag);
    await commitPatch(activeNote.id, { tags: nextTags });
  };

  const handleCreateTaskFromActionItem = async (item: NoteActionItemRecord) => {
    if (!activeNote) return;
    const headers = await getAuthHeaders(true);
    const res = await fetch(
      `/api/notes/${encodeURIComponent(activeNote.id)}/action-items/create-task`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          actionItemId: item.id,
          assigneeId: item.assignee_id,
          dueDate: item.due_date,
          priority: activeNote.note_type === 'Blocker' ? 'Critical' : 'High',
        }),
      }
    );
    const json = (await res.json()) as {
      success?: boolean;
      actionItem?: NoteActionItemRecord;
      error?: string;
    };
    if (!res.ok || !json.success || !json.actionItem) {
      studioToast.error('Task Creation Failed', json.error || 'Could not create daily task');
      return;
    }
    setActionItems((prev) =>
      prev.map((a) => (a.id === item.id ? json.actionItem! : a))
    );
    window.dispatchEvent(new Event('archemist_tasks_updated'));
    studioToast.success('Task Created', 'Added action item to Daily Tasks.');
  };

  const handleRestoreVersion = async (versionId: string) => {
    if (!activeNote) return;
    const headers = await getAuthHeaders();
    const res = await fetch(
      `/api/notes/${encodeURIComponent(activeNote.id)}/versions/${encodeURIComponent(
        versionId
      )}/restore`,
      { method: 'POST', headers }
    );
    const json = (await res.json()) as { success?: boolean; error?: string };
    if (!res.ok || !json.success) {
      studioToast.error('Restore Failed', json.error || 'Could not restore snapshot');
      return;
    }
    invalidateNotesCaches();
    await loadNoteDetail(activeNote.id);
    studioToast.success('Snapshot Restored', 'Reverted note content to selected version.');
  };

  // Mobile Quick Site Note handlers
  const handleQuickCameraCapture = async (file: File) => {
    const created = await handleCreateNote('Site', false, {
      title: `Site Photo · ${new Date().toLocaleDateString('en-IN')}`,
    });
    if (!created) return;
    try {
      const att = await uploadNoteAttachmentFile(supabase, created.id, file, 'photo');
      if (att.public_url) {
        const docWithPhoto: TipTapNode = {
          type: 'doc',
          content: [
            {
              type: 'image',
              attrs: { src: att.public_url, alt: att.file_name },
            },
            { type: 'paragraph' },
          ],
        };
        await commitPatch(created.id, { content_json: docWithPhoto }, true);
        await loadNoteDetail(created.id);
      }
    } catch (err: unknown) {
      studioToast.error(
        'Photo Upload Failed',
        err instanceof Error ? err.message : 'Unable to attach site photo'
      );
    }
  };

  const handleQuickVoiceCapture = async (file: File, transcript?: string) => {
    const created = await handleCreateNote('Site', false, {
      title: `Site Voice Memo · ${new Date().toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
      })}`,
    });
    if (!created) return;
    try {
      const att = await uploadNoteAttachmentFile(supabase, created.id, file, 'voice');
      if (att.public_url) {
        const docWithAudio: TipTapNode = {
          type: 'doc',
          content: [
            {
              type: 'audioAttachment',
              attrs: {
                src: att.public_url,
                title: att.file_name,
                transcript: transcript?.trim() || '',
              },
            },
            { type: 'paragraph' },
          ],
        };
        await commitPatch(created.id, { content_json: docWithAudio }, true);
        await loadNoteDetail(created.id);
      }
    } catch (err: unknown) {
      studioToast.error(
        'Voice Upload Failed',
        err instanceof Error ? err.message : 'Unable to attach voice memo'
      );
    }
  };

  const handleQuickTextSubmit = async (title: string, text: string) => {
    await handleCreateNote('Site', false, {
      title,
      content_json: {
        type: 'doc',
        content: text
          ? [{ type: 'paragraph', content: [{ type: 'text', text }] }]
          : [{ type: 'paragraph' }],
      },
    });
  };

  if (authLoading || !user) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center bg-[#F2F7FC] dark:bg-[#0B1726]">
        <Loader2 className="w-6 h-6 animate-spin text-[#1E4E79] dark:text-[#60A5FA]" />
      </div>
    );
  }

  return (
    <div className="h-[calc(100dvh-4.5rem)] min-h-[540px] flex overflow-hidden bg-transparent text-[var(--text)] border-t border-[var(--border)] relative">
      {/* ZONE 2 — Note List (340px Desktop, full pane on mobile list view; Notes menu lives inside main Sidebar) */}
      <section
        className={`${
          mobilePane === 'list' ? 'flex' : 'hidden md:flex'
        } w-full md:w-[340px] shrink-0 h-full flex-col`}
      >
        <NotesListPane
          notes={notes}
          selectedNoteId={selectedNoteId}
          loading={loadingList}
          hasMore={hasMore}
          loadingMore={loadingMore}
          searchQuery={searchQuery}
          filterType={filterType}
          filterProjectId={filterProjectId}
          filterOwnerId={filterOwnerId}
          filterFrom={filterFrom}
          filterTo={filterTo}
          projects={projects}
          staff={staff}
          onSearchChange={setSearchQuery}
          onFilterTypeChange={setFilterType}
          onFilterProjectChange={setFilterProjectId}
          onFilterOwnerChange={setFilterOwnerId}
          onFilterDateChange={(from, to) => {
            setFilterFrom(from);
            setFilterTo(to);
          }}
          onClearFilters={() => {
            setFilterType('');
            setFilterProjectId('');
            setFilterOwnerId('');
            setFilterFrom('');
            setFilterTo('');
            setSearchQuery('');
          }}
          onSelectNote={handleSelectNote}
          onTogglePin={(n, e) => void handleTogglePin(n, e)}
          onLoadMore={() => void loadNotesList(notes.length, true)}
          onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
        />
      </section>

      {/* ZONE 3 — TipTap Editor Canvas (flex-1) */}
      <main
        style={
          activeNote?.color && activeNote.color !== 'default'
            ? {
                backgroundColor: isDarkMode
                  ? NOTE_COLOR_CONFIG[activeNote.color]?.darkBg
                  : NOTE_COLOR_CONFIG[activeNote.color]?.lightBg,
              }
            : undefined
        }
        className={`${
          mobilePane === 'editor' ? 'flex' : 'hidden md:flex'
        } flex-1 min-w-0 h-full flex-col bg-[#FFFFFF] dark:bg-[#102236] transition-colors duration-200`}
      >
        {loadingDetail && !activeNote ? (
          <div className="flex-1 flex items-center justify-center gap-2 text-xs font-mono text-[#476582]">
            <Loader2 className="w-4 h-4 animate-spin text-[#3B82C4]" />
            <span>Opening note...</span>
          </div>
        ) : !activeNote ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
            <div className="w-12 h-12 rounded-[8px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-[#F2F7FC] dark:bg-[#0B1726] flex items-center justify-center">
              <FileText className="w-6 h-6 text-[#3B82C4]" />
            </div>
            <h2 className="text-sm font-bold">Select or create a studio note</h2>
            <p className="text-xs text-[#476582] max-w-sm">
              Capture MOMs, site walks, BOQ checks, and client briefs with automatic task extraction and Aalekh Enterprises PDF exports.
            </p>
            <button
              type="button"
              onClick={() => void handleCreateNote('Design', false)}
              className="min-h-[44px] md:min-h-[36px] px-4 py-2 rounded-[8px] bg-[#3B82C4] hover:bg-[#2E6DA4] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4 text-[#BAE6FD]" />
              <span>Create First Note</span>
            </button>
          </div>
        ) : (
          <>
            {/* Editor Top Controls & Presence Bar */}
            <div className="px-3 sm:px-6 py-2.5 border-b border-[#D8E4F0] dark:border-[#1E3A5F] flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobilePane('list')}
                  className="md:hidden min-h-[44px] min-w-[44px] p-2 rounded-[8px] border border-[#D8E4F0] dark:border-[#1E3A5F] text-[#1E4E79] dark:text-[#60A5FA] flex items-center justify-center cursor-pointer"
                  aria-label="Back to notes list"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>

                {/* Autosave Status */}
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[6px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-[#F2F7FC] dark:bg-[#0B1726] font-mono text-[10px] text-[#476582]">
                  {saveStatus === 'saving' ? (
                    <>
                      <Loader2 className="w-3 h-3 animate-spin text-[#E0A030]" />
                      <span>Saving...</span>
                    </>
                  ) : saveStatus === 'error' ? (
                    <span
                      className="inline-flex items-center gap-1.5"
                      title={saveErrorMsg || 'Could not reach server or autosave failed'}
                    >
                      <CloudOff className="w-3 h-3 text-[#D64545]" />
                      <span className="text-[#D64545]">
                        {saveErrorMsg ? `Save Error: ${saveErrorMsg}` : 'Offline / Error'}
                      </span>
                    </span>
                  ) : (
                    <>
                      <CheckCircle2 className="w-3 h-3 text-[#3B82C4]" />
                      <span>Saved</span>
                    </>
                  )}
                </span>

                {/* Presence Avatars */}
                {presenceViewers.length > 0 && (
                  <div
                    className="hidden sm:flex items-center -space-x-1.5"
                    title={`Viewing now: ${presenceViewers
                      .map((v) => v.fullName)
                      .join(', ')}`}
                  >
                    {presenceViewers.slice(0, 4).map((viewer) => (
                      <span
                        key={viewer.userId}
                        className="w-6 h-6 rounded-full bg-[#3B82C4] text-white border border-white dark:border-[#102236] text-[10px] font-bold flex items-center justify-center"
                      >
                        {viewer.fullName.charAt(0).toUpperCase()}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    void commitPatch(activeNote.id, {
                      is_pinned: !activeNote.is_pinned,
                    }, true)
                  }
                  className={`min-h-[40px] md:min-h-[30px] p-1.5 px-2.5 rounded-[8px] border text-xs font-medium flex items-center gap-1 cursor-pointer ${
                    activeNote.is_pinned
                      ? 'border-[#C8A15A] bg-[#C8A15A]/15 text-[#C8A15A]'
                      : 'border-[#D8E4F0] dark:border-[#1E3A5F] text-[#476582] hover:text-[#0F2742]'
                  }`}
                  title="Pin / Unpin note"
                >
                  <Pin className={`w-3.5 h-3.5 ${activeNote.is_pinned ? 'fill-current' : ''}`} />
                </button>

                <button
                  type="button"
                  onClick={() =>
                    exportNoteAsAalekhPdf({
                      note: activeNote,
                      renderedHtml: htmlGetterRef.current(),
                      actionItems,
                    })
                  }
                  className="min-h-[40px] md:min-h-[30px] px-2.5 py-1 rounded-[8px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-[#F2F7FC] dark:bg-[#0B1726] hover:border-[#3B82C4] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  title="Export branded PDF (Aalekh Enterprises)"
                >
                  <FileDown className="w-3.5 h-3.5 text-[#1E4E79] dark:text-[#60A5FA]" />
                  <span className="hidden sm:inline">Export PDF</span>
                </button>

                {activeNote.owner_id === user.id && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteActiveNote()}
                    className="min-h-[40px] md:min-h-[30px] p-1.5 rounded-[8px] border border-[#D8E4F0] dark:border-[#1E3A5F] text-[#476582] hover:text-[#D64545] hover:border-[#D64545]/50 cursor-pointer flex items-center justify-center"
                    title="Delete note"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    if (window.innerWidth < 1024) {
                      setIsMobileContextOpen(true);
                    } else {
                      setIsContextOpen((p) => !p);
                    }
                  }}
                  className={`min-h-[40px] md:min-h-[30px] p-1.5 px-2.5 rounded-[8px] border text-xs font-semibold flex items-center gap-1 cursor-pointer ${
                    isContextOpen
                      ? 'border-[#3B82C4] bg-[#3B82C4] text-white'
                      : 'border-[#D8E4F0] dark:border-[#1E3A5F] text-[#476582]'
                  }`}
                  title="Toggle context panel"
                >
                  <PanelRight className="w-3.5 h-3.5" />
                  <span className="hidden xl:inline">Context</span>
                </button>
              </div>
            </div>

            {/* Title + Compact Metadata Bar */}
            <div className="px-4 sm:px-6 pt-4 pb-3 border-b border-[#D8E4F0] dark:border-[#1E3A5F] space-y-2.5 shrink-0">
              <input
                type="text"
                value={draftTitle}
                onChange={(e) => {
                  const next = e.target.value;
                  setDraftTitle(next);
                  scheduleAutosave(activeNote.id, { title: next });
                }}
                placeholder="Note Title..."
                className="w-full bg-transparent text-lg sm:text-xl font-bold tracking-tight text-[#0F2742] dark:text-[#E6EFEC] placeholder:text-[#476582] focus:outline-none"
              />

              <div className="flex flex-wrap items-center gap-2 text-xs">
                {/* Note Type Selector */}
                <select
                  value={activeNote.note_type}
                  onChange={(e) =>
                    void commitPatch(activeNote.id, {
                      note_type: e.target.value as NoteType,
                    }, true)
                  }
                  aria-label="Note Type"
                  className="px-2 py-1 rounded-[6px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-[#F2F7FC] dark:bg-[#0B1726] text-base md:text-xs font-semibold cursor-pointer"
                  style={{
                    color: NOTE_TYPE_CONFIG[activeNote.note_type]?.color,
                  }}
                >
                  {NOTE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>

                {/* Linked Project Selector */}
                <div className="inline-flex items-center gap-1 rounded-[6px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-[#F2F7FC] dark:bg-[#0B1726] px-2 py-1">
                  <FolderKanban className="w-3.5 h-3.5 text-[#476582]" />
                  <select
                    value={activeNote.project_id || ''}
                    onChange={(e) => {
                      const pid = e.target.value || null;
                      const proj = projects.find((p) => p.id === pid);
                      void commitPatch(
                        activeNote.id,
                        {
                          project_id: pid,
                          project_name: proj?.project_name || null,
                        },
                        true
                      );
                    }}
                    aria-label="Link project"
                    className="bg-transparent text-base md:text-xs font-medium max-w-[180px] focus:outline-none cursor-pointer"
                  >
                    <option value="">No Linked Project</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.project_code} · {p.project_name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Visibility Toggle: private | team | project */}
                <div className="inline-flex items-center rounded-[6px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-[#F2F7FC] dark:bg-[#0B1726] p-0.5">
                  {(
                    [
                      { id: 'private', label: 'Private', icon: Lock },
                      { id: 'team', label: 'Team', icon: Users },
                      { id: 'project', label: 'Project', icon: Globe },
                    ] as const
                  ).map((vis) => {
                    const VIcon = vis.icon;
                    const active = activeNote.visibility === vis.id;
                    return (
                      <button
                        key={vis.id}
                        type="button"
                        onClick={() =>
                          void commitPatch(activeNote.id, { visibility: vis.id }, true)
                        }
                        className={`px-2 py-0.5 rounded-[5px] text-[11px] font-medium flex items-center gap-1 cursor-pointer ${
                          active
                            ? 'bg-[#3B82C4] text-white'
                            : 'text-[#476582] hover:text-[#0F2742] dark:hover:text-[#E6EFEC]'
                        }`}
                      >
                        <VIcon className="w-3 h-3" />
                        <span>{vis.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Tags Pills & Inline Add */}
                <div className="flex items-center gap-1 flex-wrap">
                  {(activeNote.tags || []).map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-[#F2F7FC] dark:bg-[#0B1726] font-mono text-[10px] text-[#476582]"
                    >
                      #{tag}
                      <button
                        type="button"
                        onClick={() => void handleRemoveTag(tag)}
                        className="hover:text-[#D64545] cursor-pointer"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </span>
                  ))}
                  <form onSubmit={handleAddTag} className="inline-flex">
                    <input
                      type="text"
                      value={tagInput}
                      onChange={(e) => setTagInput(e.target.value)}
                      placeholder="+ tag"
                      className="w-20 focus:w-28 transition-all px-2 py-0.5 rounded-[6px] border border-dashed border-[#D8E4F0] dark:border-[#1E3A5F] bg-transparent font-mono text-base md:text-[11px] text-[#476582] focus:outline-none focus:border-[#3B82C4]"
                    />
                  </form>
                </div>
              </div>
            </div>

            {/* Rich TipTap Editor */}
            <NoteTipTapEditor
              key={activeNote.id}
              noteId={activeNote.id}
              initialContent={activeNote.content_json}
              staff={staff}
              noteColor={activeNote.color || 'default'}
              onChangeColor={(nextColor: NoteColorKey) => {
                setActiveNote((prev) => (prev ? { ...prev, color: nextColor } : prev));
                setNotes((prev) =>
                  prev.map((row) =>
                    row.id === activeNote.id ? { ...row, color: nextColor } : row
                  )
                );
                void commitPatch(activeNote.id, { color: nextColor }, false);
              }}
              onContentChange={(doc) => {
                const text = extractPlainTextFromTipTap(doc);
                scheduleAutosave(activeNote.id, {
                  content_json: doc,
                  content_text: text,
                });
              }}
              onContentCommit={(doc) => {
                if (autosaveTimerRef.current) {
                  window.clearTimeout(autosaveTimerRef.current);
                  autosaveTimerRef.current = null;
                }
                const text = extractPlainTextFromTipTap(doc);
                void commitPatch(
                  activeNote.id,
                  {
                    content_json: doc,
                    content_text: text,
                  },
                  false
                );
              }}
              onUploadFile={handleUploadAttachment}
              onGetAuthHeaders={getAuthHeaders}
              onGetHtml={(getter) => {
                htmlGetterRef.current = getter;
              }}
            />
          </>
        )}
      </main>

      {/* ZONE 4 — Desktop Context Panel (320px collapsible) */}
      {isContextOpen && activeNote && (
        <aside className="hidden lg:block w-[320px] shrink-0 h-full">
          <NotesContextPanel
            supabase={supabase}
            noteId={activeNote.id}
            links={links}
            actionItems={actionItems}
            attachments={attachments}
            backlinks={backlinks}
            versions={versions}
            activityLogs={activityLogs}
            staff={staff}
            onAddLink={async (entity: LinkableEntityOption) => {
              await commitPatch(activeNote.id, {
                addLink: {
                  entity_type: entity.entity_type,
                  entity_id: entity.entity_id,
                  entity_label: entity.entity_label,
                },
              });
            }}
            onRemoveLink={async (linkId) => {
              await commitPatch(activeNote.id, { removeLinkId: linkId });
            }}
            onUpdateActionItem={async (itemId, patch) => {
              await commitPatch(activeNote.id, {
                updateActionItem: { id: itemId, ...patch },
              });
            }}
            onCreateTaskFromActionItem={handleCreateTaskFromActionItem}
            onRestoreVersion={handleRestoreVersion}
            onSelectBacklink={handleSelectNote}
          />
        </aside>
      )}

      {/* Mobile Zone 4 Context Sheet */}
      {isMobileContextOpen && activeNote && (
        <div
          onClick={() => setIsMobileContextOpen(false)}
          className="fixed inset-0 z-50 lg:hidden bg-black/50 flex justify-end"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm h-[100dvh] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
          >
            <NotesContextPanel
              supabase={supabase}
              noteId={activeNote.id}
              links={links}
              actionItems={actionItems}
              attachments={attachments}
              backlinks={backlinks}
              versions={versions}
              activityLogs={activityLogs}
              staff={staff}
              onAddLink={async (entity) => {
                await commitPatch(activeNote.id, {
                  addLink: {
                    entity_type: entity.entity_type,
                    entity_id: entity.entity_id,
                    entity_label: entity.entity_label,
                  },
                });
              }}
              onRemoveLink={async (linkId) => {
                await commitPatch(activeNote.id, { removeLinkId: linkId });
              }}
              onUpdateActionItem={async (itemId, patch) => {
                await commitPatch(activeNote.id, {
                  updateActionItem: { id: itemId, ...patch },
                });
              }}
              onCreateTaskFromActionItem={handleCreateTaskFromActionItem}
              onRestoreVersion={handleRestoreVersion}
              onSelectBacklink={(id) => {
                setIsMobileContextOpen(false);
                handleSelectNote(id);
              }}
              onCloseMobile={() => setIsMobileContextOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Mobile Floating Quick Site Note FAB */}
      <QuickSiteNoteFab
        onQuickCameraCapture={handleQuickCameraCapture}
        onQuickVoiceCapture={handleQuickVoiceCapture}
        onQuickTextSubmit={handleQuickTextSubmit}
      />

      {/* Global Cmd+K Command Palette */}
      <NotesCommandPalette
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        notes={notes}
        projects={projects}
        onSelectNote={handleSelectNote}
        onFilterByType={(t) => setFilterType(t)}
        onFilterByProject={(pid) => setFilterProjectId(pid)}
        onCreateFromTemplate={(t) => void handleCreateNote(t, false)}
      />
    </div>
  );
}
