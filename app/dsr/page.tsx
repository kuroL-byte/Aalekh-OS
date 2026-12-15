'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';
import { toast } from 'sonner';
import {
  AlertOctagon,
  Building2,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  HardHat,
  Images,
  Loader2,
  Send,
  ShieldAlert,
  Sparkles,
  Users,
} from 'lucide-react';
import MultiPhotoUploader, { uploadMultipleSitePhotos } from '@/components/MultiPhotoUploader';
import PhotoLightboxModal from '@/components/PhotoLightboxModal';
import PrioritySelector from '@/components/PrioritySelector';
import {
  CeoPriority,
  dispatchCeoUpdate,
  formatRelativeTime,
  getPriorityVisuals,
} from '@/lib/ceoNotifications';
import {
  decodeDsrGeneralNotes,
  encodeDsrGeneralNotes,
  extractDsrPhotoUrls,
} from '@/lib/dsrUtils';

interface DsrProjectOption {
  id: string;
  project_code: string | null;
  project_name: string | null;
  name: string | null;
  company_name: string | null;
  current_stage?: string | null;
}

interface DailySiteReportRow {
  id: string;
  project_id: string;
  supervisor_id: string | null;
  submitted_by: string | null;
  report_date: string;
  labor_count: number | null;
  total_labor_count: number | null;
  site_photos: string[] | null;
  photo_urls: string[] | null;
  general_notes: string | null;
  work_completed_notes: string | null;
  report_status: string | null;
  created_at: string;
}

export default function QuickDsrPage() {
  const supabase = useMemo(() => createClient(), []);
  const { user } = useAuth();

  const [projects, setProjects] = useState<DsrProjectOption[]>([]);
  const [recentReports, setRecentReports] = useState<DailySiteReportRow[]>([]);
  const [hasMoreReports, setHasMoreReports] = useState(false);
  const [loadingOlderReports, setLoadingOlderReports] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Form state
  const [projectId, setProjectId] = useState('');
  const [reportDate, setReportDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [workCompleted, setWorkCompleted] = useState('');
  const [laborCount, setLaborCount] = useState('12');
  const [weather, setWeather] = useState('Clear / Sunny');
  const [remarks, setRemarks] = useState('');
  const [priority, setPriority] = useState<CeoPriority>('Normal');
  const [photoFiles, setPhotoFiles] = useState<File[]>([]);
  const [isL1Blocker, setIsL1Blocker] = useState(false);
  const [blockerDetail, setBlockerDetail] = useState('');
  const [lastSubmitted, setLastSubmitted] = useState<{
    projectName: string;
    photoCount: number;
    priority: CeoPriority;
  } | null>(null);

  // Lightbox state
  const [lightboxPhotos, setLightboxPhotos] = useState<string[]>([]);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  const [lightboxTitle, setLightboxTitle] = useState('DSR Visual Evidence');
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [{ data: projData }, { data: rptData }] = await Promise.all([
        supabase
          .from('projects')
          .select('id, project_code, project_name, name, company_name, current_stage')
          .order('last_updated_at', { ascending: false })
          .limit(200),
        supabase
          .from('daily_site_reports')
          .select(
            'id, project_id, supervisor_id, submitted_by, report_date, labor_count, total_labor_count, site_photos, photo_urls, general_notes, work_completed_notes, report_status, created_at'
          )
          .order('created_at', { ascending: false })
          .limit(51),
      ]);

      const projList = (projData || []) as DsrProjectOption[];
      setProjects(projList);
      if (projList.length > 0 && !projectId) {
        setProjectId(projList[0].id);
      }
      const fetchedReports = (rptData || []) as DailySiteReportRow[];
      setHasMoreReports(fetchedReports.length > 50);
      setRecentReports(fetchedReports.slice(0, 50));
    } catch (err) {
      console.error('Failed loading DSR workspace:', err);
      toast.error('Failed to load studio projects or DSR feed.');
    } finally {
      setLoading(false);
    }
  }, [supabase, projectId]);

  const handleLoadOlderReports = useCallback(async () => {
    if (loadingOlderReports || !hasMoreReports) return;
    setLoadingOlderReports(true);
    try {
      const { data } = await supabase
        .from('daily_site_reports')
        .select(
          'id, project_id, supervisor_id, submitted_by, report_date, labor_count, total_labor_count, site_photos, photo_urls, general_notes, work_completed_notes, report_status, created_at'
        )
        .order('created_at', { ascending: false })
        .range(recentReports.length, recentReports.length + 50);

      if (Array.isArray(data)) {
        const fetched = data as DailySiteReportRow[];
        setHasMoreReports(fetched.length > 50);
        const pageRows = fetched.slice(0, 50);
        setRecentReports((prev) => {
          const seen = new Set(prev.map((r) => r.id));
          return [...prev, ...pageRows.filter((r) => !seen.has(r.id))];
        });
      }
    } finally {
      setLoadingOlderReports(false);
    }
  }, [supabase, loadingOlderReports, hasMoreReports, recentReports.length]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const projectLookup = useMemo(() => {
    const map = new Map<string, DsrProjectOption>();
    projects.forEach((p) => map.set(p.id, p));
    return map;
  }, [projects]);

  const getProjectLabel = (proj?: DsrProjectOption | null) => {
    if (!proj) return 'Studio Project';
    const title = proj.project_name || proj.name || 'Untitled Project';
    return proj.project_code ? `${proj.project_code} — ${title}` : title;
  };

  const handleToggleBlocker = (checked: boolean) => {
    setIsL1Blocker(checked);
    if (checked && (priority === 'Low' || priority === 'Normal' || priority === 'High')) {
      setPriority('Critical');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!projectId) {
      toast.error('Please select a project.');
      return;
    }
    if (!workCompleted.trim()) {
      toast.error('Please enter work completed notes.');
      return;
    }

    setSubmitting(true);
    try {
      const selectedProject = projectLookup.get(projectId);
      const selectedProjectTitle = getProjectLabel(selectedProject);
      const parsedLabor = Math.max(0, parseInt(laborCount || '0', 10) || 0);
      const effectivePriority: CeoPriority = isL1Blocker && priority !== 'Critical' ? 'Critical' : priority;

      // 1. Concurrent upload of all selected site photos (Promise.all)
      let uploadedUrls: string[] = [];
      if (photoFiles.length > 0) {
        uploadedUrls = await uploadMultipleSitePhotos(supabase, projectId, photoFiles, 'dsr');
      }

      // 2. Encode priority & structured context safely into general_notes alongside live DB columns
      const encodedNotes = encodeDsrGeneralNotes({
        priority: effectivePriority,
        weather_conditions: weather,
        labor_count_civil: parsedLabor,
        labor_count_carpentry: 0,
        labor_count_electrical: 0,
        machinery_active: 'Standard Site Tools',
        delays_or_impediments: isL1Blocker
          ? blockerDetail.trim() || workCompleted.trim()
          : remarks.trim(),
        general_remarks: remarks.trim(),
      });

      const { error: dsrError } = await supabase.from('daily_site_reports').insert({
        project_id: projectId,
        supervisor_id: user?.id || null,
        submitted_by: user?.id || null,
        report_date: reportDate,
        labor_count: parsedLabor,
        total_labor_count: parsedLabor,
        work_completed_notes: workCompleted.trim(),
        general_notes: encodedNotes,
        photo_urls: uploadedUrls,
        site_photos: uploadedUrls,
      });

      if (dsrError) {
        throw new Error(dsrError.message);
      }

      // 3. Optional L1 Blocker escalation
      if (isL1Blocker) {
        const blockerDesc =
          blockerDetail.trim() || `Urgent DSR L1 Escalation: ${workCompleted.trim()}`;
        const { data: blockerRow, error: blockerErr } = await supabase
          .from('blocker_alerts')
          .insert({
            project_id: projectId,
            reported_by: user?.id || null,
            category: 'Site Execution',
            severity: 'CRITICAL',
            description: blockerDesc,
            status: 'OPEN',
          })
          .select()
          .single();

        if (!blockerErr && blockerRow) {
          fetch('/api/webhooks/blocker', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              record: {
                ...blockerRow,
                title: `L1 Blocker · ${selectedProject?.project_code || selectedProject?.project_name || 'Site Execution'}`,
                photo_proof_url: uploadedUrls[0] || null,
              },
            }),
          }).catch(() => {});
        }
      }

      // 4. Dispatch real-time CEO Notification + ClickUp Board bubble trigger
      const reporterName = user?.full_name || 'Site Engineer';
      const notifResult = await dispatchCeoUpdate({
        projectId,
        senderId: user?.id || null,
        sourceModule: isL1Blocker ? 'BLOCKER' : 'DSR',
        title: isL1Blocker
          ? `L1 Blocker DSR · ${selectedProject?.project_code || 'Site'}`
          : `Site DSR (${parsedLabor} workers · ${uploadedUrls.length} photos)`,
        message: `${reporterName}: ${workCompleted.trim()}${
          isL1Blocker && blockerDetail.trim() ? ` | Blocker: ${blockerDetail.trim()}` : ''
        }`,
        priority: effectivePriority,
        mediaUrls: uploadedUrls,
      });

      if (!notifResult.success) {
        console.warn('CEO notification dispatch notice:', notifResult.error);
      }

      toast.success(
        `DSR logged (${uploadedUrls.length} photo${uploadedUrls.length === 1 ? '' : 's'}) with ${effectivePriority} priority!`
      );

      setLastSubmitted({
        projectName: selectedProjectTitle,
        photoCount: uploadedUrls.length,
        priority: effectivePriority,
      });

      setWorkCompleted('');
      setRemarks('');
      setPhotoFiles([]);
      setIsL1Blocker(false);
      setBlockerDetail('');
      setPriority('Normal');

      await loadData();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to submit DSR.';
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const openLightbox = (photos: string[], index: number, title: string) => {
    setLightboxPhotos(photos);
    setLightboxIndex(index);
    setLightboxTitle(title);
    setLightboxOpen(true);
  };

  return (
    <div className="min-h-screen bg-[#07110F] text-slate-100 p-4 sm:p-8">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-[#0D1F1B] border border-[#1E3F37] rounded-3xl p-6 shadow-xl">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <HardHat className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-emerald-400 font-bold">
                  Field Telemetry · Live CEO Sync
                </span>
              </div>
              <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                Quick Daily Site Report (DSR)
              </h1>
              <p className="text-xs text-slate-400 mt-0.5">
                Multi-photo batch upload, manpower tracking & real-time CEO priority alerts
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs font-mono">
            <div className="px-3 py-2 rounded-xl bg-slate-900/70 border border-slate-800 text-slate-300 flex items-center gap-2">
              <Users className="w-4 h-4 text-emerald-400" />
              <span>{user?.full_name || 'Site Operations'}</span>
            </div>
          </div>
        </header>

        {lastSubmitted && (
          <div className="bg-emerald-950/60 border border-emerald-500/40 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-sm text-emerald-200">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
              <span>
                Dispatched DSR for <strong className="text-white">{lastSubmitted.projectName}</strong>{' '}
                with <strong>{lastSubmitted.photoCount}</strong> photo(s) at{' '}
                <strong className="text-emerald-300">{lastSubmitted.priority}</strong> CEO priority.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setLastSubmitted(null)}
              className="text-xs font-mono text-emerald-300 hover:text-white underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Multi-Photo DSR Form */}
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-6 bg-[#0D1F1B] border border-[#1E3F37] rounded-3xl p-6 space-y-5 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-sm font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-2">
                <Sparkles className="w-4 h-4" />
                Submit Site Update
              </h2>
              <span className="text-[10px] font-mono text-slate-400">Auto-notifies CEO Updates</span>
            </div>

            {/* Project + Date */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2 space-y-1.5">
                <label className="text-[10px] font-mono uppercase font-bold tracking-wider text-slate-300 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Active Project *</span>
                </label>
                <select
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-emerald-500"
                >
                  {projects.length === 0 && <option value="">Loading studio projects...</option>}
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {getProjectLabel(p)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-mono uppercase font-bold tracking-wider text-slate-300 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Report Date</span>
                </label>
                <input
                  type="date"
                  value={reportDate}
                  onChange={(e) => setReportDate(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            {/* Priority Selector */}
            <PrioritySelector
              value={priority}
              onChange={setPriority}
              theme="dark"
              label="CEO Priority Level (Sets Executive Update Severity)"
            />

            {/* Labor + Weather */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-[10px] font-mono uppercase font-bold tracking-wider text-slate-300">
                  Total Workforce On Site
                </label>
                <input
                  type="number"
                  min={0}
                  value={laborCount}
                  onChange={(e) => setLaborCount(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] font-mono uppercase font-bold tracking-wider text-slate-300">
                  Site Weather Condition
                </label>
                <select
                  value={weather}
                  onChange={(e) => setWeather(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-emerald-500"
                >
                  <option value="Clear / Sunny">Clear / Sunny</option>
                  <option value="Cloudy / Overcast">Cloudy / Overcast</option>
                  <option value="Heavy Rain (Exterior Halted)">Heavy Rain (Exterior Halted)</option>
                  <option value="High Wind / Dust Alert">High Wind / Dust Alert</option>
                </select>
              </div>
            </div>

            {/* Work Completed */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-mono uppercase font-bold tracking-wider text-slate-300">
                Work Completed Today & Inspection Summary *
              </label>
              <textarea
                rows={4}
                required
                value={workCompleted}
                onChange={(e) => setWorkCompleted(e.target.value)}
                placeholder="e.g., Completed acoustic paneling in Zone B, pouring slab reinforcement check complete..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>

            {/* General Remarks */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-mono uppercase font-bold tracking-wider text-slate-300">
                Material Requests / Site Remarks (Optional)
              </label>
              <input
                type="text"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="e.g., Need gypsum board batch #4 delivery before Thursday..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>

            {/* Multi-Photo Drag-and-Drop Uploader */}
            <MultiPhotoUploader
              files={photoFiles}
              onChange={setPhotoFiles}
              disabled={submitting}
              theme="dark"
              label="Multi-Photo Site Evidence (Select 3+ Photos at Once)"
              helperText="Drag & drop multiple images or click to upload concurrently to Supabase Storage"
            />

            {/* L1 Blocker Toggle */}
            <div
              className={`rounded-2xl border p-4 transition-colors ${
                isL1Blocker
                  ? 'bg-rose-950/40 border-rose-500/60'
                  : 'bg-slate-950/60 border-slate-800'
              }`}
            >
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isL1Blocker}
                  onChange={(e) => handleToggleBlocker(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded accent-rose-600"
                />
                <div className="space-y-0.5">
                  <span className="text-xs font-bold text-rose-300 flex items-center gap-1.5">
                    <AlertOctagon className="w-4 h-4 text-rose-500" />
                    Raise Critical L1 Blocker Alert to CEO
                  </span>
                  <p className="text-[11px] text-slate-400">
                    Automatically creates a critical blocker alert and elevates CEO priority to Critical.
                  </p>
                </div>
              </label>

              {isL1Blocker && (
                <div className="mt-3">
                  <input
                    type="text"
                    value={blockerDetail}
                    onChange={(e) => setBlockerDetail(e.target.value)}
                    placeholder="Describe the stoppage, hazard, or critical dependency..."
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-rose-500/40 text-xs text-rose-100 placeholder:text-rose-300/40 focus:outline-none focus:border-rose-400"
                  />
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-[#052922] font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-lg shadow-emerald-950/60"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Uploading Photos & Syncing CEO Pulse...</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>
                    Publish DSR ({photoFiles.length} Photo{photoFiles.length === 1 ? '' : 's'} ·{' '}
                    {priority})
                  </span>
                </>
              )}
            </button>
          </form>

          {/* Right Column: Recent DSR Activity Feed & Multi-Photo Lightbox */}
          <section className="lg:col-span-6 bg-[#0D1F1B] border border-[#1E3F37] rounded-3xl p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h2 className="text-sm font-bold uppercase tracking-wider text-white flex items-center gap-2">
                  <Images className="w-4 h-4 text-emerald-400" />
                  Recent Studio DSR Feed
                </h2>
                <p className="text-[11px] text-slate-400">
                  Click any photo gallery thumbnail to inspect full-resolution evidence
                </p>
              </div>
              <button
                type="button"
                onClick={loadData}
                className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 hover:border-emerald-500/50 text-xs font-mono text-slate-300 cursor-pointer"
              >
                Refresh
              </button>
            </div>

            {loading ? (
              <div className="py-12 flex items-center justify-center gap-2 text-xs font-mono text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Loading site telemetry...</span>
              </div>
            ) : recentReports.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400">
                No DSR submissions found yet. Submit the first report on the left.
              </div>
            ) : (
              <div className="space-y-3 max-h-[760px] overflow-y-auto pr-1">
                {recentReports.map((rpt) => {
                  const meta = decodeDsrGeneralNotes(
                    rpt.general_notes,
                    rpt.total_labor_count || rpt.labor_count
                  );
                  const photos = extractDsrPhotoUrls(rpt);
                  const proj = projectLookup.get(rpt.project_id);
                  const projTitle = getProjectLabel(proj);
                  const vis = getPriorityVisuals(meta.priority, true);

                  return (
                    <article
                      key={rpt.id}
                      className="rounded-2xl bg-slate-950/70 border border-slate-800 hover:border-slate-700 p-4 space-y-3 transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`text-[10px] font-mono uppercase font-bold px-2 py-0.5 rounded-full border ${vis.badgeClass}`}
                            >
                              {meta.priority}
                            </span>
                            <span className="text-[11px] font-mono text-slate-400 flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {rpt.report_date} · {formatRelativeTime(rpt.created_at)}
                            </span>
                          </div>
                          <h3 className="text-sm font-bold text-white mt-1.5 truncate">
                            {projTitle}
                          </h3>
                        </div>

                        <div className="shrink-0 text-right">
                          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 border border-slate-800 text-[11px] font-mono text-emerald-300">
                            <Users className="w-3 h-3" />
                            {rpt.total_labor_count || rpt.labor_count || 0} workers
                          </span>
                        </div>
                      </div>

                      <p className="text-xs text-slate-200 leading-relaxed whitespace-pre-line">
                        {rpt.work_completed_notes || 'No execution narrative provided.'}
                      </p>

                      {meta.delays_or_impediments && (
                        <div className="px-3 py-2 rounded-xl bg-rose-950/40 border border-rose-500/30 text-[11px] text-rose-200 flex items-start gap-2">
                          <ShieldAlert className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                          <span>{meta.delays_or_impediments}</span>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-slate-400">
                        <span>Weather: {meta.weather_conditions}</span>
                        <span className="flex items-center gap-1 text-emerald-400">
                          <Camera className="w-3 h-3" />
                          {photos.length} Photo{photos.length === 1 ? '' : 's'}
                        </span>
                      </div>

                      {photos.length > 0 && (
                        <div className="grid grid-cols-4 gap-2 pt-1">
                          {photos.slice(0, 4).map((url, idx) => {
                            const remaining = photos.length - 4;
                            const showMore = idx === 3 && remaining > 0;
                            return (
                              <button
                                key={`${rpt.id}-img-${idx}`}
                                type="button"
                                onClick={() => openLightbox(photos, idx, `${projTitle} — ${rpt.report_date}`)}
                                className="relative aspect-square rounded-xl overflow-hidden border border-slate-700 hover:border-emerald-400 transition-colors cursor-pointer group"
                              >
                                <img
                                  src={url}
                                  alt={`Site evidence ${idx + 1}`}
                                  loading="lazy"
                                  decoding="async"
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-150"
                                />
                                {showMore && (
                                  <div className="absolute inset-0 bg-black/70 flex items-center justify-center text-xs font-bold text-white">
                                    +{remaining}
                                  </div>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </article>
                  );
                })}
                {hasMoreReports && (
                  <div className="pt-2 flex justify-center">
                    <button
                      type="button"
                      onClick={handleLoadOlderReports}
                      disabled={loadingOlderReports}
                      className="px-4 py-1.5 rounded-xl bg-slate-900 border border-slate-700 hover:border-emerald-500/50 text-xs font-mono font-bold text-emerald-300 cursor-pointer disabled:opacity-50"
                    >
                      {loadingOlderReports ? 'Loading older...' : 'Load older'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </div>

      <PhotoLightboxModal
        photos={lightboxPhotos}
        initialIndex={lightboxIndex}
        title={lightboxTitle}
        isOpen={lightboxOpen}
        onClose={() => setLightboxOpen(false)}
      />
    </div>
  );
}
