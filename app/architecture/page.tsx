'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabaseClient';
import { useAuth, getDepartmentHome } from '@/context/AuthContext';
import { cachedQuery, invalidateQueryCache } from '@/lib/queryCache';
import { compressImage } from '@/lib/compressImage';
import { studioToast } from '@/lib/toast';
import ApplyLeaveModal from '@/components/ApplyLeaveModal';
import {
  Compass,
  FileText,
  Upload,
  Clock,
  Download,
  Building,
  Sparkles,
  CheckCircle2,
  X,
  Loader2,
  CalendarDays,
  StickyNote,
  ListTodo,
  Shield,
} from 'lucide-react';
import ProjectNotesModal from '@/components/ProjectNotesModal';
import DailyTasksModal from '@/components/DailyTasksModal';
import EmployeePersonalCalendar from '@/components/EmployeePersonalCalendar';
import PrioritySelector from '@/components/PrioritySelector';
import { CeoPriority, dispatchCeoUpdate } from '@/lib/ceoNotifications';
import {
  crossReferenceWithCeoMatrix,
  filterProjectsForUser,
  isExecutiveRole,
} from '@/lib/projectAccess';
import { resolveValidProjectsFkId } from '@/lib/projectFk';

interface Project {
  id: string;
  project_code: string;
  project_name: string;
  client_name: string;
  current_stage: string;
  name?: string;
  company_name?: string;
  status?: string;
  project_owner?: string | null;
  project_manager_id?: string | null;
  site_lead_id?: string | null;
  team?: string | null;
}

interface Drawing {
  id: string;
  project_id: string;
  drawing_code: string;
  drawing_title: string;
  drawing_type: string;
  version: string;
  file_url: string;
  status: 'draft' | 'internal_review' | 'gfc_released' | 'superseded';
}

interface ConceptBoard {
  id: string;
  project_id: string;
  concept_title: string;
  narrative_description?: string;
  board_url: string;
  revision_round: number;
  status: 'internal_draft' | 'client_presented' | 'approved';
  created_at: string;
}

interface SnagItem {
  id: string;
  project_id: string;
  location_room: string;
  trade_category: string;
  description: string;
  severity: string;
  status: string;
  photo_before_url?: string;
  closed_at?: string;
}

export default function ArchitectureStudioMaster() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();

  const [projects, setProjects] = useState<Project[]>([]);
  const [drawings, setDrawings] = useState<Drawing[]>([]);
  const [drawingsHasMore, setDrawingsHasMore] = useState(false);
  const [loadingMoreDrawings, setLoadingMoreDrawings] = useState(false);
  const [drawingsRawCount, setDrawingsRawCount] = useState(0);
  const [concepts, setConcepts] = useState<ConceptBoard[]>([]);
  const [snags, setSnags] = useState<SnagItem[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>('all');
  const [activeTab, setActiveTab] = useState<'gfc' | 'concepts' | 'snags' | 'schedule'>('gfc');
  const [loading, setLoading] = useState(true);
  const [tabLoading, setTabLoading] = useState(false);
  const projectsLoadedRef = useRef(false);

  const [isLeaveModalOpen, setIsLeaveModalOpen] = useState(false);
  const [isDailyTasksOpen, setIsDailyTasksOpen] = useState(false);
  const [notesModalOpen, setNotesModalOpen] = useState(false);
  const [selectedNotesProject, setSelectedNotesProject] = useState<Project | null>(null);

  const handleOpenNotes = (proj: Project) => {
    setSelectedNotesProject(proj);
    setNotesModalOpen(true);
  };

  // GFC Modal State
  const [isGfcModalOpen, setIsGfcModalOpen] = useState(false);
  const [gfcUploading, setGfcUploading] = useState(false);
  const [gfcFile, setGfcFile] = useState<File | null>(null);
  const [gfcPriority, setGfcPriority] = useState<CeoPriority>('High');
  const [gfcForm, setGfcForm] = useState({
    project_id: '',
    drawing_code: '',
    drawing_title: '',
    drawing_type: 'architectural',
    version: 'GFC-R0',
    status: 'gfc_released' as const,
  });

  // Concept Modal State
  const [isConceptModalOpen, setIsConceptModalOpen] = useState(false);
  const [conceptUploading, setConceptUploading] = useState(false);
  const [conceptFile, setConceptFile] = useState<File | null>(null);
  const [conceptPriority, setConceptPriority] = useState<CeoPriority>('Normal');
  const [conceptForm, setConceptForm] = useState({
    project_id: '',
    concept_title: '',
    narrative_description: '',
    revision_round: 1,
    status: 'internal_draft' as const,
  });

  // Strict Department Route Guard
  useEffect(() => {
    if (!authLoading) {
      if (!user) {
        window.location.href = '/login';
        return;
      }
      const dept = (user.department || '').toLowerCase().trim();
      const canEnter =
        dept === 'architecture' ||
        isExecutiveRole(
          user.department,
          user.role_title,
          user.designation,
          user.email,
          user.full_name
        );
      if (!canEnter) {
        studioToast.error('Access Restricted', 'Architecture hub is restricted to Architects and Executive leadership.');
        router.replace(getDepartmentHome(dept));
      }
    }
  }, [user, authLoading, router]);

  const isExecUser = useMemo(
    () =>
      isExecutiveRole(
        user?.department,
        user?.role_title,
        user?.designation,
        user?.email,
        user?.full_name
      ),
    [user?.department, user?.role_title, user?.designation, user?.email, user?.full_name]
  );

  const allowedProjectIds = useMemo(() => new Set(projects.map((p) => p.id)), [projects]);

  const loadBaseProjects = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [projectsRes, pipelineRes, extDetailsRes] = await cachedQuery(
        `arch:projects:${user.id}`,
        30_000,
        () =>
          Promise.all([
            supabase
              .from('projects')
              .select('id, project_code, project_name, client_name, current_stage, name, company_name, status, project_owner, project_manager_id, site_lead_id')
              .order('name', { ascending: true }),
            supabase
              .from('ceo_pipeline_projects')
              .select('id, project_name, company_name, sr_no, status, typology, project_owner, team'),
            fetch('/api/project-details')
              .then((r) => r.json())
              .catch(() => ({ allDetails: {} })),
          ])
      );

      const crossReferenced = crossReferenceWithCeoMatrix(
        projectsRes.data || [],
        pipelineRes.data || []
      ) as Project[];

      // Enforce strict architect project assignment boundary against live CEO Matrix
      const allowedProjects = filterProjectsForUser(
        crossReferenced,
        user,
        pipelineRes.data || [],
        extDetailsRes?.allDetails || {}
      );

      setProjects(allowedProjects);

      const allowedIds = new Set(allowedProjects.map((p) => p.id));
      const urlProjectId =
        typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search).get('project') || ''
          : '';

      if (allowedProjects.length > 0) {
        if (urlProjectId && allowedIds.has(urlProjectId)) {
          setSelectedProjectId(urlProjectId);
        } else {
          setSelectedProjectId((prev) => (prev !== 'all' && !allowedIds.has(prev) ? 'all' : prev));
        }
        const preferredId =
          urlProjectId && allowedIds.has(urlProjectId) ? urlProjectId : allowedProjects[0].id;
        setGfcForm((prev) => ({ ...prev, project_id: prev.project_id || preferredId }));
        setConceptForm((prev) => ({ ...prev, project_id: prev.project_id || preferredId }));
      } else {
        setSelectedProjectId('all');
        setGfcForm((prev) => ({ ...prev, project_id: '' }));
        setConceptForm((prev) => ({ ...prev, project_id: '' }));
      }
      projectsLoadedRef.current = true;
    } catch (err) {
      console.warn('Failed to load architecture projects:', err);
    } finally {
      setLoading(false);
    }
  }, [user]);

  const loadDrawingsPage = useCallback(
    async (offset = 0, append = false) => {
      if (!user || !projectsLoadedRef.current) return;
      if (selectedProjectId === 'all' && !isExecUser && allowedProjectIds.size === 0) {
        setDrawings([]);
        setDrawingsHasMore(false);
        setDrawingsRawCount(0);
        return;
      }

      if (append) {
        setLoadingMoreDrawings(true);
      } else {
        setTabLoading(true);
      }
      try {
        const cacheKey = `drawings:${user.id}:${selectedProjectId}:page:${offset}:50`;
        const res = await cachedQuery(cacheKey, 30_000, async () => {
          let query = supabase
            .from('architectural_drawings')
            .select(
              'id, project_id, drawing_code, drawing_title, drawing_type, version, file_url, status, created_at'
            )
            .order('created_at', { ascending: false });

          if (selectedProjectId !== 'all') {
            query = query.eq('project_id', selectedProjectId);
          } else if (!isExecUser) {
            query = query.in('project_id', Array.from(allowedProjectIds));
          }

          const { data, error } = await query.range(offset, offset + 50);
          if (error) throw error;
          return (data || []) as Drawing[];
        });

        const hasMore = res.length > 50;
        const pageRows = res.slice(0, 50);

        setDrawingsHasMore(hasMore);
        setDrawingsRawCount(append ? offset + pageRows.length : pageRows.length);
        setDrawings((prev) => {
          if (!append) return pageRows;
          const seen = new Set(prev.map((d) => d.id));
          return [...prev, ...pageRows.filter((d) => !seen.has(d.id))];
        });
      } catch (err) {
        console.warn('Failed to fetch architectural_drawings:', err);
      } finally {
        setTabLoading(false);
        setLoadingMoreDrawings(false);
      }
    },
    [allowedProjectIds, isExecUser, selectedProjectId, user]
  );

  const loadTabAssets = useCallback(
    async (tab: 'gfc' | 'concepts' | 'snags' | 'schedule') => {
      if (!user || !projectsLoadedRef.current || tab === 'schedule') return;
      if (tab === 'gfc') {
        await loadDrawingsPage(0, false);
        return;
      }

      if (selectedProjectId === 'all' && !isExecUser && allowedProjectIds.size === 0) {
        if (tab === 'concepts') setConcepts([]);
        if (tab === 'snags') setSnags([]);
        return;
      }

      setTabLoading(true);
      try {
        if (tab === 'concepts') {
          const cacheKey = `concepts:${user.id}:${selectedProjectId}:page:0:50`;
          const rawConcepts = await cachedQuery(cacheKey, 30_000, async () => {
            let query = supabase
              .from('design_concepts')
              .select(
                'id, project_id, concept_title, narrative_description, board_url, revision_round, status, created_at'
              )
              .order('created_at', { ascending: false });

            if (selectedProjectId !== 'all') {
              query = query.eq('project_id', selectedProjectId);
            } else if (!isExecUser) {
              query = query.in('project_id', Array.from(allowedProjectIds));
            }

            const { data, error } = await query.limit(50);
            if (error) throw error;
            return (data || []) as ConceptBoard[];
          });
          setConcepts(rawConcepts);
        } else if (tab === 'snags') {
          const cacheKey = `snags:${user.id}:${selectedProjectId}:page:0:50`;
          const rawSnags = await cachedQuery(cacheKey, 30_000, async () => {
            let query = supabase
              .from('snag_items')
              .select(
                'id, project_id, location_room, trade_category, description, severity, status, photo_before_url, closed_at, created_at'
              )
              .order('created_at', { ascending: false });

            if (selectedProjectId !== 'all') {
              query = query.eq('project_id', selectedProjectId);
            } else if (!isExecUser) {
              query = query.in('project_id', Array.from(allowedProjectIds));
            }

            const { data, error } = await query.limit(50);
            if (error) throw error;
            return (data || []) as SnagItem[];
          });
          setSnags(rawSnags);
        }
      } catch (err) {
        console.warn(`Failed to fetch ${tab} assets:`, err);
      } finally {
        setTabLoading(false);
      }
    },
    [allowedProjectIds, isExecUser, loadDrawingsPage, selectedProjectId, user]
  );

  const loadDrawingsPageRef = useRef(loadDrawingsPage);
  const loadTabAssetsRef = useRef(loadTabAssets);
  useEffect(() => {
    loadDrawingsPageRef.current = loadDrawingsPage;
    loadTabAssetsRef.current = loadTabAssets;
  }, [loadDrawingsPage, loadTabAssets]);

  useEffect(() => {
    const dept = (user?.department || '').toLowerCase().trim();
    const canLoad = user && (dept === 'architecture' || isExecUser);
    if (canLoad) {
      const initTimer = window.setTimeout(() => {
        void loadBaseProjects();
      }, 0);

      const ch = supabase
        .channel('architecture-ceo-sync')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'ceo_pipeline_projects' }, () => {
          invalidateQueryCache(`arch:projects:${user.id}`);
          void loadBaseProjects();
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'projects' }, () => {
          invalidateQueryCache(`arch:projects:${user.id}`);
          void loadBaseProjects();
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'architectural_drawings' }, () => {
          invalidateQueryCache('drawings:');
          if (projectsLoadedRef.current) void loadDrawingsPageRef.current(0, false);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'design_concepts' }, () => {
          invalidateQueryCache('concepts:');
          if (projectsLoadedRef.current) void loadTabAssetsRef.current('concepts');
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'snag_items' }, () => {
          invalidateQueryCache('snags:');
          if (projectsLoadedRef.current) void loadTabAssetsRef.current('snags');
        })
        .subscribe();

      return () => {
        window.clearTimeout(initTimer);
        supabase.removeChannel(ch);
      };
    }
  }, [user, isExecUser, loadBaseProjects]);

  useEffect(() => {
    if (!loading && projectsLoadedRef.current) {
      void Promise.all([
        loadDrawingsPage(0, false),
        loadTabAssets('concepts'),
        loadTabAssets('snags'),
      ]);
    }
  }, [selectedProjectId, loading, projects.length, loadDrawingsPage, loadTabAssets]);

  /**
   * Resolves a project_id against public.projects before Storage/DB writes.
   * Auto-syncs pipeline-only ceo_pipeline_projects rows so FK inserts never fail.
   */
  const ensureProjectExistsInDb = useCallback(
    async (candidateProjectId: string): Promise<string> => {
      const existingFk = await resolveValidProjectsFkId(supabase, candidateProjectId);
      if (existingFk) return existingFk;

      const syncRes = await fetch('/api/projects/sync-from-ceo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId: candidateProjectId }),
      });
      const syncJson = await syncRes.json().catch(() => ({}));
      if (!syncRes.ok || !syncJson?.success || !syncJson?.syncedId) {
        throw new Error(
          syncJson?.error || 'Project is not synced to studio projects yet. Please retry or contact Admin.'
        );
      }

      if (user?.id) {
        invalidateQueryCache(`arch:projects:${user.id}`);
      }
      return String(syncJson.syncedId);
    },
    [user?.id]
  );

  // --- GFC UPLOAD ---
  const handleGfcSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gfcFile || !gfcForm.project_id) return;
    setGfcUploading(true);

    try {
      const targetProjectId = await ensureProjectExistsInDb(gfcForm.project_id);
      const sanitized = gfcFile.name.replace(/[^a-zA-Z0-9.-]/g, '_');
      const filePath = `${targetProjectId}/${Date.now()}_${sanitized}`;

      const { error: storageErr } = await supabase.storage.from('gfc-drawings').upload(filePath, gfcFile, {
        cacheControl: '3600',
        upsert: true,
      });
      if (storageErr) throw storageErr;

      const { data: pubData } = supabase.storage.from('gfc-drawings').getPublicUrl(filePath);

      if (gfcForm.status === 'gfc_released' && gfcForm.drawing_code.trim()) {
        await supabase
          .from('architectural_drawings')
          .update({ status: 'superseded' })
          .eq('project_id', targetProjectId)
          .ilike('drawing_code', gfcForm.drawing_code.trim())
          .eq('status', 'gfc_released');
      }

      const { data: insertedDwg, error: insertErr } = await supabase
        .from('architectural_drawings')
        .insert({
          project_id: targetProjectId,
          drawing_code: gfcForm.drawing_code.trim(),
          drawing_title: gfcForm.drawing_title.trim(),
          drawing_type: gfcForm.drawing_type,
          version: gfcForm.version.trim(),
          status: gfcForm.status,
          file_url: pubData.publicUrl,
          uploaded_by: user?.id || null,
        })
        .select()
        .single();

      if (insertErr) throw insertErr;

      // Optimistic update + cache invalidation for architectural drawings
      invalidateQueryCache('drawings:');
      if (insertedDwg) {
        setDrawings((prev) => [
          insertedDwg as Drawing,
          ...prev.map((d) =>
            gfcForm.status === 'gfc_released' &&
            d.project_id === targetProjectId &&
            d.drawing_code.toLowerCase() === gfcForm.drawing_code.trim().toLowerCase() &&
            d.status === 'gfc_released'
              ? { ...d, status: 'superseded' as const }
              : d
          ),
        ]);
      }

      // Automatically sync upload event to cross-department Project Notes
      try {
        const noteContent = `📐 [GFC Drawing Issued] ${gfcForm.drawing_code.trim()}: "${gfcForm.drawing_title.trim()}" (Rev: ${gfcForm.version.trim()}, Type: ${gfcForm.drawing_type}). Sheet released to site register. File: ${pubData.publicUrl}`;
        await supabase.from('project_notes').insert({
          project_id: targetProjectId,
          user_id: user?.id || null,
          author_name: user?.full_name || 'Architect',
          department: 'architecture',
          note_type: 'general',
          content: noteContent,
        });
      } catch (noteErr) {
        console.warn('Auto project_notes log warning:', noteErr);
      }

      // Atomically append event to extended project details API
      try {
        const timeStr = new Date().toLocaleString('en-IN');
        await fetch('/api/project-details', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId: targetProjectId,
            updatedBy: user?.full_name || 'Architect',
            appendNote: `[${timeStr} - Architecture Desk] Released GFC Drawing: ${gfcForm.drawing_code.trim()} - "${gfcForm.drawing_title.trim()}" (${gfcForm.version.trim()})`,
          }),
        });
      } catch (extErr) {
        console.warn('Sync to project-details warning:', extErr);
      }

      await dispatchCeoUpdate({
        projectId: targetProjectId,
        senderId: user?.id || null,
        sourceModule: 'ARCHITECTURE',
        title: `GFC Released · ${gfcForm.drawing_code.trim()} (${gfcForm.version.trim()})`,
        message: `${user?.full_name || 'Architect'} released GFC sheet "${gfcForm.drawing_title.trim()}" (${gfcForm.drawing_type}).`,
        priority: gfcPriority,
      });

      studioToast.success('Sheet Released', `Issued ${gfcForm.drawing_code} & updated Project Notes.`);
      setIsGfcModalOpen(false);
      setGfcFile(null);
      setGfcPriority('High');
      void loadDrawingsPage(0, false);
    } catch (err: unknown) {
      const msg = (err as { message?: string })?.message || 'Upload error';
      studioToast.error('Release Failed', msg);
    } finally {
      setGfcUploading(false);
    }
  };

  // --- CONCEPT UPLOAD ---
  const handleConceptSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!conceptFile || !conceptForm.project_id) return;
    setConceptUploading(true);

    try {
      const targetProjectId = await ensureProjectExistsInDb(conceptForm.project_id);
      const preparedBoard = await compressImage(conceptFile);
      const sanitized = preparedBoard.name.replace(/[^a-zA-Z0-9.-]/g, '_');
      const filePath = `concepts/${targetProjectId}/${Date.now()}_${sanitized}`;

      const { error: storageErr } = await supabase.storage.from('design-renders').upload(filePath, preparedBoard, {
        cacheControl: '3600',
        upsert: true,
      });
      if (storageErr) throw storageErr;

      const { data: pubData } = supabase.storage.from('design-renders').getPublicUrl(filePath);

      const { data: insertedConcept, error: insertErr } = await supabase
        .from('design_concepts')
        .insert({
          project_id: targetProjectId,
          concept_title: conceptForm.concept_title.trim(),
          narrative_description: conceptForm.narrative_description.trim() || null,
          board_url: pubData.publicUrl,
          revision_round: Number(conceptForm.revision_round),
          status: conceptForm.status,
          uploaded_by: user?.id || null,
        })
        .select()
        .single();

      if (insertErr) throw insertErr;

      // Optimistic state update
      if (insertedConcept) {
        setConcepts((prev) => [insertedConcept as ConceptBoard, ...prev]);
      }

      // Automatically sync upload event to cross-department Project Notes
      try {
        const noteContent = `🎨 [Concept Board Uploaded] "${conceptForm.concept_title.trim()}" (Rev: ${conceptForm.revision_round}). ${conceptForm.narrative_description.trim() ? `Narrative: ${conceptForm.narrative_description.trim()} | ` : ''}Board Artwork: ${pubData.publicUrl}`;
        await supabase.from('project_notes').insert({
          project_id: targetProjectId,
          user_id: user?.id || null,
          author_name: user?.full_name || 'Architect',
          department: 'architecture',
          note_type: 'general',
          content: noteContent,
        });
      } catch (noteErr) {
        console.warn('Auto project_notes log warning:', noteErr);
      }

      // Atomically append event to extended project details API
      try {
        const timeStr = new Date().toLocaleString('en-IN');
        await fetch('/api/project-details', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId: targetProjectId,
            updatedBy: user?.full_name || 'Architect',
            appendNote: `[${timeStr} - Architecture Desk] Uploaded Concept Board: "${conceptForm.concept_title.trim()}" (Rev ${conceptForm.revision_round})`,
          }),
        });
      } catch (extErr) {
        console.warn('Sync to project-details warning:', extErr);
      }

      await dispatchCeoUpdate({
        projectId: targetProjectId,
        senderId: user?.id || null,
        sourceModule: 'ARCHITECTURE',
        title: `Concept Board · ${conceptForm.concept_title.trim()} (Rev ${conceptForm.revision_round})`,
        message: `${user?.full_name || 'Architect'} uploaded design board (${conceptForm.status.replace('_', ' ')}).`,
        priority: conceptPriority,
        mediaUrls: [pubData.publicUrl],
      });

      studioToast.success('Concept Saved', `Moodboard added & updated Project Notes.`);
      setIsConceptModalOpen(false);
      setConceptFile(null);
      setConceptPriority('Normal');
      invalidateQueryCache('concepts:');
      void loadTabAssets('concepts');
    } catch (err: unknown) {
      const msg = (err as { message?: string })?.message || 'Upload error';
      studioToast.error('Upload Failed', msg);
    } finally {
      setConceptUploading(false);
    }
  };

  // --- PERMANENT FIX FOR SNAG VERIFICATION & CLOSEOUT ---
  const handleVerifySnag = async (snagId: string) => {
    try {
      const targetSnag = snags.find((s) => s.id === snagId);
      const closedAt = new Date().toISOString();
      let resolvedStatus = 'arch_verified_closed';

      // 1. Prepare safe update payload
      const updateData: Record<string, unknown> = {
        status: resolvedStatus,
        closed_at: closedAt,
      };

      if (user?.id) {
        updateData.verified_by = user.id;
      }

      // 2. Perform write
      const { error } = await supabase
        .from('snag_items')
        .update(updateData)
        .eq('id', snagId);

      if (error) {
        // Fallback: try standard 'closed' if enum requires it
        resolvedStatus = 'closed';
        const fallbackPayload: Record<string, unknown> = {
          status: resolvedStatus,
          closed_at: closedAt,
        };
        if (user?.id) {
          fallbackPayload.verified_by = user.id;
        }
        const fallbackRes = await supabase
          .from('snag_items')
          .update(fallbackPayload)
          .eq('id', snagId);

        if (fallbackRes.error) {
          const minimalRes = await supabase
            .from('snag_items')
            .update({ status: resolvedStatus, closed_at: closedAt })
            .eq('id', snagId);
          if (minimalRes.error) throw minimalRes.error;
        }
      }

      if (targetSnag?.project_id) {
        try {
          await supabase.from('project_notes').insert({
            project_id: targetSnag.project_id,
            user_id: user?.id || null,
            author_name: user?.full_name || 'Architect',
            department: 'architecture',
            note_type: 'general',
            content: `✅ [Snag Verified & Closed] ${targetSnag.location_room} (${targetSnag.trade_category}): "${targetSnag.description}"`,
          });
        } catch (noteErr) {
          console.warn('Auto project_notes snag log warning:', noteErr);
        }

        await dispatchCeoUpdate({
          projectId: targetSnag.project_id,
          senderId: user?.id || null,
          sourceModule: 'ARCHITECTURE',
          title: `Snag Closed · ${targetSnag.location_room}`,
          message: `${user?.full_name || 'Architect'} verified and closed [${targetSnag.trade_category}] defect: ${targetSnag.description}`,
          priority: targetSnag.severity === 'critical' ? 'High' : 'Normal',
        });
      }

      studioToast.success('Snag Verified & Closed', 'Defect verified on-site and closed out.');
      invalidateQueryCache('snags:');

      // Update state immediately so item leaves active queue
      setSnags((prev) =>
        prev.map((s) => (s.id === snagId ? { ...s, status: resolvedStatus, closed_at: closedAt } : s))
      );
    } catch (err: unknown) {
      console.error('Snag verification error:', err);
      const msg = (err as { message?: string })?.message || 'Database rejected snag update';
      studioToast.error('Closeout Failed', msg);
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
  if (userDept !== 'architecture' && !isExecUser) {
    return null;
  }

  const filteredDrawings = selectedProjectId === 'all'
    ? drawings
    : drawings.filter((d) => d.project_id === selectedProjectId);

  const filteredConcepts = selectedProjectId === 'all'
    ? concepts
    : concepts.filter((c) => c.project_id === selectedProjectId);

  const filteredSnags = selectedProjectId === 'all'
    ? snags
    : snags.filter((s) => s.project_id === selectedProjectId);

  // Consider both 'arch_verified_closed' and 'closed' as resolved
  const pendingSnags = filteredSnags.filter(
    (s) => s.status !== 'arch_verified_closed' && s.status !== 'closed'
  );

  return (
    <div className="min-h-[100dvh] overflow-x-hidden bg-[#FAF8F5] text-[#053229] p-4 md:p-6 space-y-6 font-sans selection:bg-[#A78D78] selection:text-white">
      
      {/* Studio Header */}
      <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-[#053229] text-[#E1D4C2] rounded-xl shadow-md">
            <Compass className="w-8 h-8 text-[#72B0AB]" />
          </div>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-2xl font-bold tracking-tight text-[#053229]">Architecture Command Studio</h1>
              {isExecUser ? (
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#053229]/10 text-[#053229] border border-[#053229]/20 font-mono">
                  Executive Cockpit • All Studio Projects ({projects.length})
                </span>
              ) : (
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-800 border border-emerald-500/30 font-mono flex items-center gap-1">
                  <Shield className="w-3 h-3 text-emerald-600" />
                  Assigned Commissions Only ({projects.length})
                </span>
              )}
            </div>
            <p className="text-xs text-[#355E58] mt-0.5">
              {isExecUser
                ? 'GFC Technical Drawing Sets, Creative Concept Boards & Field Snag Verifications'
                : 'Project workspace scoped strictly to your assigned architectural commissions.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
          {/* Daily Tasks Option */}
          <button
            type="button"
            onClick={() => setIsDailyTasksOpen(true)}
            className="px-3.5 py-2 bg-white border border-[#A78D78]/30 hover:bg-[#FAF8F5] text-[#053229] rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-2xs cursor-pointer"
            title="Daily tasks and execution checklist"
          >
            <ListTodo className="w-3.5 h-3.5 text-[#72B0AB]" />
            <span>Daily Tasks</span>
          </button>

          {/* Department Leave Option (Architects) */}
          {!isExecUser && (
            <button
              onClick={() => setIsLeaveModalOpen(true)}
              className="px-3.5 py-2 bg-white border border-[#A78D78]/30 hover:bg-[#FAF8F5] text-[#053229] rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-2xs cursor-pointer"
            >
              <CalendarDays className="w-3.5 h-3.5 text-[#A78D78]" /> Apply Leave
            </button>
          )}

          {activeTab === 'gfc' && (
            <button
              onClick={() => {
                if (projects.length === 0) {
                  studioToast.error('No Project Allocated', 'You must be assigned to at least one project to issue GFC sheets.');
                  return;
                }
                if (selectedProjectId !== 'all') {
                  setGfcForm((prev) => ({ ...prev, project_id: selectedProjectId }));
                }
                setIsGfcModalOpen(true);
              }}
              className="px-4 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-xs cursor-pointer"
            >
              <Upload className="w-4 h-4 text-[#72B0AB]" /> Issue GFC Sheet
            </button>
          )}

          {activeTab === 'concepts' && (
            <button
              onClick={() => {
                if (projects.length === 0) {
                  studioToast.error('No Project Allocated', 'You must be assigned to at least one project to upload concept boards.');
                  return;
                }
                if (selectedProjectId !== 'all') {
                  setConceptForm((prev) => ({ ...prev, project_id: selectedProjectId }));
                }
                setIsConceptModalOpen(true);
              }}
              className="px-4 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-xs cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-[#72B0AB]" /> Upload Concept Board
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-[#A78D78]/30 pb-3 overflow-x-auto">
        <button
          onClick={() => setActiveTab('gfc')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
            activeTab === 'gfc'
              ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
              : 'bg-white border border-[#A78D78]/30 text-[#355E58] hover:bg-[#FAF8F5]'
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          <span>GFC Technical Register ({filteredDrawings.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('concepts')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
            activeTab === 'concepts'
              ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
              : 'bg-white border border-[#A78D78]/30 text-[#355E58] hover:bg-[#FAF8F5]'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Design Concept Boards ({filteredConcepts.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('snags')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
            activeTab === 'snags'
              ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
              : 'bg-white border border-[#A78D78]/30 text-[#355E58] hover:bg-[#FAF8F5]'
          }`}
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>Snag Verification Queue ({pendingSnags.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('schedule')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
            activeTab === 'schedule'
              ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
              : 'bg-white border border-[#A78D78]/30 text-[#355E58] hover:bg-[#FAF8F5]'
          }`}
        >
          <CalendarDays className="w-3.5 h-3.5" />
          <span>My Attendance &amp; Duty Calendar</span>
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-24 text-xs font-mono font-bold text-[#355E58]">
          <Clock className="w-5 h-5 animate-spin mr-2 text-[#72B0AB]" /> Synchronizing Studio Workspaces...
        </div>
      ) : activeTab === 'schedule' ? (
        <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-6 shadow-xs">
          <div className="mb-4 pb-3 border-b border-[#A78D78]/20 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-[#053229]">Architecture Design &bull; Personal Attendance &amp; Coverage</h2>
              <p className="text-xs text-[#355E58]">Monthly check-in/checkout hours, absent colleague coverage, and task warnings</p>
            </div>
          </div>
          <EmployeePersonalCalendar
            onOpenDailyTasks={() => setIsDailyTasksOpen(true)}
            onOpenLeaveModal={() => setIsLeaveModalOpen(true)}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Projects Sidebar */}
          <div className="lg:col-span-3 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider flex items-center gap-2 text-[#355E58]">
                <Building className="w-4 h-4 text-[#053229]" />
                {isExecUser ? 'Active Commissions' : 'My Assigned Commissions'}
              </h2>
              <span className="text-[10px] font-mono text-[#355E58] bg-[#E1D4C2]/50 px-2 py-0.5 rounded-full font-bold">
                {projects.length} Total
              </span>
            </div>

            {projects.length === 0 ? (
              <div className="p-5 bg-white border border-[#A78D78]/30 rounded-2xl text-center space-y-2.5 shadow-2xs">
                <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-700 flex items-center justify-center mx-auto">
                  <Shield className="w-5 h-5" />
                </div>
                <h4 className="text-xs font-bold text-[#053229]">No Assigned Projects</h4>
                <p className="text-[11px] text-[#355E58] leading-relaxed">
                  You are currently not assigned to any studio commissions. You will only be able to view projects where you are assigned as project lead or team member.
                </p>
              </div>
            ) : (
              <button
                onClick={() => setSelectedProjectId('all')}
                className={`w-full text-left p-3 rounded-xl border text-xs transition-all cursor-pointer ${
                  selectedProjectId === 'all'
                    ? 'bg-[#053229] text-[#E1D4C2] border-[#053229] shadow-xs'
                    : 'bg-white text-[#053229] border-[#A78D78]/30 hover:bg-[#FAF8F5]'
                }`}
              >
                <div className="font-bold">
                  {isExecUser ? 'All Projects' : 'All My Projects'}
                </div>
                <div className={selectedProjectId === 'all' ? 'text-[#BCDDDC] text-[10px]' : 'text-[#355E58] text-[10px]'}>
                  {isExecUser ? 'Studio-wide master view' : `Showing all ${projects.length} assigned commissions`}
                </div>
              </button>
            )}

            {projects.map((p, idx) => (
              <div
                key={`arch-proj-${p.id}-${idx}`}
                onClick={() => {
                  setSelectedProjectId(p.id);
                  setGfcForm((prev) => ({ ...prev, project_id: p.id }));
                  setConceptForm((prev) => ({ ...prev, project_id: p.id }));
                }}
                className={`p-3 rounded-xl border cursor-pointer transition-all ${
                  selectedProjectId === p.id
                    ? 'bg-white border-[#053229] shadow-sm ring-1 ring-[#053229]'
                    : 'bg-white border-[#A78D78]/30 hover:border-[#A78D78]'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-2 truncate">
                    <span className="font-mono text-[10px] font-bold text-[#355E58] bg-[#E1D4C2]/50 px-1.5 py-0.5 rounded shrink-0">
                      {p.project_code || 'PRJ'}
                    </span>
                    <span className="font-bold text-[#053229] text-xs truncate">{p.project_name}</span>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpenNotes(p);
                    }}
                    className="p-1 hover:bg-[#FAF8F5] text-zinc-400 hover:text-[#053229] rounded transition-colors cursor-pointer shrink-0"
                    title={`Notes for ${p.project_name}`}
                  >
                    <StickyNote className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex items-center justify-between text-[11px] text-[#355E58] mt-1.5">
                  <p className="truncate">{p.client_name || p.company_name}</p>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpenNotes(p);
                    }}
                    className="text-[10px] font-bold text-[#053229] hover:underline flex items-center gap-1 shrink-0 ml-1"
                  >
                    <StickyNote className="w-3 h-3 text-[#72B0AB]" /> Notes
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Main Workspace */}
          <div className="lg:col-span-9 bg-white border border-[#A78D78]/25 rounded-2xl p-5 shadow-xs space-y-4">
            
            {/* Active Project Toolbar with Notes Trigger */}
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#A78D78]/15 flex-wrap">
              <div>
                <span className="text-[10px] font-mono uppercase font-bold text-zinc-400 block">
                  Active Commission Scope
                </span>
                <span className="text-sm font-black text-[#053229]">
                  {selectedProjectId === 'all'
                    ? 'All Studio Projects (Multi-Project View)'
                    : projects.find((p) => p.id === selectedProjectId)?.project_name || 'Selected Project'}
                </span>
              </div>

              {selectedProjectId !== 'all' ? (
                (() => {
                  const activeProj = projects.find((p) => p.id === selectedProjectId);
                  if (!activeProj) return null;
                  return (
                    <button
                      type="button"
                      onClick={() => handleOpenNotes(activeProj)}
                      className="px-3.5 py-1.5 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors"
                    >
                      <StickyNote className="w-3.5 h-3.5 text-[#72B0AB]" />
                      <span>Project Notes & Blockers</span>
                    </button>
                  );
                })()
              ) : projects.length > 0 ? (
                <button
                  type="button"
                  onClick={() => handleOpenNotes(projects[0])}
                  className="px-3.5 py-1.5 bg-[#FAF8F5] hover:bg-zinc-100 text-[#053229] border border-[#A78D78]/30 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <StickyNote className="w-3.5 h-3.5 text-[#72B0AB]" />
                  <span>Quick Notes</span>
                </button>
              ) : null}
            </div>
            
            {/* GFC TAB */}
            {activeTab === 'gfc' && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FAF8F5] border-b border-[#A78D78]/20 text-[#355E58] font-mono uppercase text-[10px]">
                    <tr>
                      <th className="py-3 px-3">Code</th>
                      <th className="py-3 px-3">Title</th>
                      <th className="py-3 px-3">Type</th>
                      <th className="py-3 px-3">Version</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 px-3 text-right">PDF File</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#A78D78]/15">
                    {filteredDrawings.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-12 text-center text-xs text-[#355E58]">
                          No architectural drawings logged for this selection.
                        </td>
                      </tr>
                    ) : (
                      filteredDrawings.map((dwg) => (
                        <tr key={dwg.id} className="hover:bg-[#FAF8F5] transition-colors">
                          <td className="py-3 px-3 font-mono font-bold text-[#053229]">{dwg.drawing_code}</td>
                          <td className="py-3 px-3 font-semibold text-[#053229]">{dwg.drawing_title}</td>
                          <td className="py-3 px-3 uppercase text-[10px] text-[#355E58]">{dwg.drawing_type}</td>
                          <td className="py-3 px-3 font-mono font-bold text-[#355E58]">{dwg.version}</td>
                          <td className="py-3 px-3">
                            <span className="px-2 py-0.5 rounded text-[9px] font-bold uppercase bg-emerald-50 text-emerald-800 border border-emerald-200">
                              {dwg.status.replace('_', ' ')}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right">
                            <a
                              href={dwg.file_url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[#053229] hover:underline font-semibold text-[11px]"
                            >
                              <Download className="w-3.5 h-3.5 text-[#72B0AB]" /> Sheet
                            </a>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
                {tabLoading && drawings.length === 0 && (
                  <div className="py-6 text-center text-xs font-mono text-[#355E58]">
                    Loading architectural drawings...
                  </div>
                )}
                {drawingsHasMore && (
                  <div className="pt-4 flex justify-center">
                    <button
                      type="button"
                      disabled={loadingMoreDrawings}
                      onClick={() => void loadDrawingsPage(drawingsRawCount, true)}
                      className="px-4 py-1.5 rounded-xl border border-[#A78D78]/35 bg-[#FAF8F5] hover:bg-white text-xs font-mono font-bold text-[#053229] cursor-pointer disabled:opacity-50"
                    >
                      {loadingMoreDrawings ? 'Loading more...' : 'Load more'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* CONCEPTS TAB */}
            {activeTab === 'concepts' && (
              <div className="space-y-4">
                {filteredConcepts.length === 0 ? (
                  <div className="py-16 text-center text-xs text-[#355E58] border border-dashed border-[#A78D78]/30 rounded-xl">
                    No concept boards or moodboards uploaded for this selection.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {filteredConcepts.map((c) => (
                      <div key={c.id} className="border border-[#A78D78]/20 rounded-2xl overflow-hidden shadow-xs flex flex-col justify-between bg-white">
                        <div>
                          <div className="aspect-video bg-[#FAF8F5] border-b border-[#A78D78]/15 overflow-hidden">
                            <img
                              src={c.board_url}
                              alt={c.concept_title}
                              loading="lazy"
                              decoding="async"
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="p-4 space-y-1">
                            <div className="flex items-center justify-between">
                              <h3 className="font-bold text-[#053229] text-sm">{c.concept_title}</h3>
                              <span className="text-[10px] font-mono font-bold bg-[#E1D4C2]/50 text-[#053229] px-1.5 py-0.5 rounded">
                                Rev {c.revision_round}
                              </span>
                            </div>
                            {c.narrative_description && (
                              <p className="text-xs text-[#355E58] line-clamp-2">{c.narrative_description}</p>
                            )}
                          </div>
                        </div>

                        <div className="p-4 pt-0 flex items-center justify-between">
                          <span className="px-2 py-0.5 rounded text-[9px] font-bold uppercase bg-blue-50 text-blue-800 border border-blue-200">
                            {c.status.replace('_', ' ')}
                          </span>
                          <a
                            href={c.board_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-bold text-[#053229] hover:underline"
                          >
                            <Download className="w-3.5 h-3.5 text-[#72B0AB]" /> Full Board
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* SNAGS TAB */}
            {activeTab === 'snags' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between text-xs text-[#355E58] pb-2 border-b border-[#A78D78]/15">
                  <span className="font-semibold">
                    Showing defects requiring architectural sign-off ({pendingSnags.length} Pending)
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#A78D78]/20 text-[#355E58] font-mono uppercase text-[10px]">
                        <th className="pb-3 px-2">Location</th>
                        <th className="pb-3 px-2">Trade</th>
                        <th className="pb-3 px-2">Defect Description</th>
                        <th className="pb-3 px-2">Severity</th>
                        <th className="pb-3 px-2">Status</th>
                        <th className="pb-3 px-2 text-right">Architect Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#A78D78]/15">
                      {pendingSnags.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-12 text-center text-xs text-emerald-800 font-semibold">
                            ✓ All field snags verified and closed out. No pending defects in this queue.
                          </td>
                        </tr>
                      ) : (
                        pendingSnags.map((snag) => (
                          <tr key={snag.id} className="hover:bg-[#FAF8F5] transition-colors">
                            <td className="py-3 px-2 font-bold text-[#053229]">{snag.location_room}</td>
                            <td className="py-3 px-2 uppercase text-[10px] text-[#355E58]">{snag.trade_category}</td>
                            <td className="py-3 px-2 text-[#355E58] max-w-xs">{snag.description}</td>
                            <td className="py-3 px-2 uppercase font-mono text-[10px] text-[#053229]">{snag.severity}</td>
                            <td className="py-3 px-2">
                              <span className="px-2 py-0.5 rounded text-[9px] font-bold uppercase bg-amber-50 text-amber-800 border border-amber-200">
                                {snag.status.replace(/_/g, ' ')}
                              </span>
                            </td>
                            <td className="py-3 px-2 text-right">
                              <button
                                onClick={() => handleVerifySnag(snag.id)}
                                className="px-3 py-1 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-lg text-xs font-bold transition-all shadow-xs cursor-pointer"
                              >
                                Verify & Close
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

          </div>
        </div>
      )}

      {/* GFC MODAL */}
      {isGfcModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#053229]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#A78D78]/30 rounded-3xl w-full max-w-lg p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#A78D78]/20 pb-3">
              <h3 className="font-bold text-[#053229] text-base">Issue GFC Technical Drawing Sheet</h3>
              <button onClick={() => setIsGfcModalOpen(false)} className="text-[#355E58] hover:text-[#053229]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleGfcSubmit} className="space-y-3.5">
              <div>
                <label className="text-[10px] font-mono font-bold text-[#355E58] uppercase block mb-1">Project</label>
                <select
                  value={gfcForm.project_id}
                  onChange={(e) => setGfcForm({ ...gfcForm, project_id: e.target.value })}
                  className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>{p.project_code} • {p.project_name}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-mono font-bold text-[#355E58] uppercase block mb-1">Drawing Code</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. ARCH-WD-101"
                    value={gfcForm.drawing_code}
                    onChange={(e) => setGfcForm({ ...gfcForm, drawing_code: e.target.value })}
                    className="w-full px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-mono font-bold text-[#355E58] uppercase block mb-1">Revision</label>
                  <input
                    type="text"
                    required
                    value={gfcForm.version}
                    onChange={(e) => setGfcForm({ ...gfcForm, version: e.target.value })}
                    className="w-full px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="text-[10px] font-mono font-bold text-[#355E58] uppercase block mb-1">Sheet Title</label>
                <input
                  type="text"
                  required
                  placeholder="Master Bedroom Joinery & Wardrobe Details"
                  value={gfcForm.drawing_title}
                  onChange={(e) => setGfcForm({ ...gfcForm, drawing_title: e.target.value })}
                  className="w-full px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                />
              </div>

              <div>
                <label className="text-[10px] font-mono font-bold text-[#355E58] uppercase block mb-1">Drawing Sheet (PDF)</label>
                <input
                  type="file"
                  required
                  accept=".pdf,application/pdf"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) setGfcFile(e.target.files[0]);
                  }}
                  className="w-full text-xs text-[#355E58] file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-[#053229] file:text-[#E1D4C2] cursor-pointer"
                />
              </div>

              <PrioritySelector
                value={gfcPriority}
                onChange={setGfcPriority}
                compact
                label="CEO Release Priority"
              />

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-[#A78D78]/20">
                <button
                  type="button"
                  onClick={() => setIsGfcModalOpen(false)}
                  className="px-4 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#355E58] hover:bg-[#FAF8F5]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={gfcUploading}
                  className="px-5 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50"
                >
                  {gfcUploading && <Loader2 className="w-4 h-4 animate-spin text-[#72B0AB]" />}
                  <span>Release Drawing</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CONCEPT MODAL */}
      {isConceptModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#053229]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#A78D78]/30 rounded-3xl w-full max-w-lg p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#A78D78]/20 pb-3">
              <h3 className="font-bold text-[#053229] text-base">Upload Design Concept Board</h3>
              <button onClick={() => setIsConceptModalOpen(false)} className="text-[#355E58] hover:text-[#053229]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConceptSubmit} className="space-y-3.5">
              <div>
                <label className="text-[10px] font-mono font-bold text-[#355E58] uppercase block mb-1">Project</label>
                <select
                  value={conceptForm.project_id}
                  onChange={(e) => setConceptForm({ ...conceptForm, project_id: e.target.value })}
                  className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>{p.project_code} • {p.project_name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[10px] font-mono font-bold text-[#355E58] uppercase block mb-1">Concept Title</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Minimalist Wabi-Sabi Living Lounge"
                  value={conceptForm.concept_title}
                  onChange={(e) => setConceptForm({ ...conceptForm, concept_title: e.target.value })}
                  className="w-full px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                />
              </div>

              <div>
                <label className="text-[10px] font-mono font-bold text-[#355E58] uppercase block mb-1">Design Narrative</label>
                <textarea
                  rows={3}
                  placeholder="Materiality palette based on lime plaster, raw oak, and soft diffuse ambient lighting..."
                  value={conceptForm.narrative_description}
                  onChange={(e) => setConceptForm({ ...conceptForm, narrative_description: e.target.value })}
                  className="w-full px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                />
              </div>

              <div>
                <label className="text-[10px] font-mono font-bold text-[#355E58] uppercase block mb-1">Concept Artwork / Moodboard</label>
                <input
                  type="file"
                  required
                  accept="image/*"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) setConceptFile(e.target.files[0]);
                  }}
                  className="w-full text-xs text-[#355E58] file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-[#053229] file:text-[#E1D4C2] cursor-pointer"
                />
              </div>

              <PrioritySelector
                value={conceptPriority}
                onChange={setConceptPriority}
                compact
                label="CEO Review Priority"
              />

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-[#A78D78]/20">
                <button
                  type="button"
                  onClick={() => setIsConceptModalOpen(false)}
                  className="px-4 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#355E58] hover:bg-[#FAF8F5]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={conceptUploading}
                  className="px-5 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50"
                >
                  {conceptUploading && <Loader2 className="w-4 h-4 animate-spin text-[#72B0AB]" />}
                  <span>Save Concept Board</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Leave Modal for Architects */}
      <ApplyLeaveModal
        isOpen={isLeaveModalOpen}
        onClose={() => setIsLeaveModalOpen(false)}
      />

      {/* Cross-Departmental Real-time Project Notes Modal */}
      <ProjectNotesModal
        isOpen={notesModalOpen}
        onClose={() => {
          setNotesModalOpen(false);
          setSelectedNotesProject(null);
        }}
        project={selectedNotesProject}
        currentDepartment="architecture"
      />

      <DailyTasksModal
        isOpen={isDailyTasksOpen}
        onClose={() => setIsDailyTasksOpen(false)}
        userName={user?.full_name || 'Architect'}
        department="architecture"
        userId={user?.id || ''}
      />
    </div>
  );
}