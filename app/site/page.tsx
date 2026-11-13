'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabaseClient';
import { useAuth, getDepartmentHome } from '@/context/AuthContext';
import { studioToast } from '@/lib/toast';
import {
  HardHat,
  CalendarDays,
  AlertTriangle,
  Plus,
  SunMedium,
  Camera,
  Clock,
  Building,
  X,
  Loader2,
  FileSpreadsheet,
  MapPin,
  FileText,
  ShieldAlert,
  StickyNote,
  ListTodo
} from 'lucide-react';
import ProjectNotesModal from '@/components/ProjectNotesModal';
import DailyTasksModal from '@/components/DailyTasksModal';
import EmployeePersonalCalendar from '@/components/EmployeePersonalCalendar';
import MultiPhotoUploader, { uploadMultipleSitePhotos } from '@/components/MultiPhotoUploader';
import PhotoLightboxModal from '@/components/PhotoLightboxModal';
import PrioritySelector from '@/components/PrioritySelector';
import {
  CeoPriority,
  dispatchCeoUpdate,
  getPriorityVisuals,
} from '@/lib/ceoNotifications';
import {
  decodeDsrGeneralNotes,
  encodeDsrGeneralNotes,
  extractDsrPhotoUrls,
} from '@/lib/dsrUtils';

interface Project {
  id: string;
  project_code: string;
  project_name: string;
  name?: string;
  company_name?: string;
  status?: string;
}

interface DailyReport {
  id: string;
  project_id: string;
  report_date: string;
  priority: CeoPriority;
  weather_conditions: string;
  labor_count_civil: number;
  labor_count_carpentry: number;
  labor_count_electrical: number;
  machinery_active: string;
  work_completed_today: string;
  delays_or_impediments?: string;
  photos?: string[];
  created_at: string;
  project?: { project_code: string; project_name: string; name?: string };
}

interface Snag {
  id: string;
  project_id: string;
  location_room: string;
  trade_category: string;
  description: string;
  severity: 'cosmetic' | 'moderate' | 'critical';
  photo_before_url?: string;
  status: string;
  created_at: string;
  project?: { project_code: string; project_name: string };
}

interface BOQItem {
  id: string;
  project_id: string;
  item_code: string;
  category: string;
  description: string;
  unit: string;
  estimated_qty: number;
  executed_qty: number;
  rate: number;
  project?: { project_code: string; project_name: string };
}

interface SiteSurvey {
  id: string;
  project_id: string;
  survey_type: string;
  surveyor_agency: string;
  benchmark_datum?: string;
  file_url: string;
  conducted_at: string;
  notes?: string;
  project?: { project_code: string; project_name: string };
}

export default function CivilSiteMaster() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const supabase = createClient();

  const [projects, setProjects] = useState<Project[]>([]);
  const [reports, setReports] = useState<DailyReport[]>([]);
  const [snags, setSnags] = useState<Snag[]>([]);
  const [boqItems, setBoqItems] = useState<BOQItem[]>([]);
  const [surveys, setSurveys] = useState<SiteSurvey[]>([]);

  const [selectedProjectId, setSelectedProjectId] = useState<string>('all');
  const [activeTab, setActiveTab] = useState<'dsr' | 'snags' | 'boq' | 'surveys' | 'attendance'>('dsr');
  const [loading, setLoading] = useState(true);
  const [isDailyTasksOpen, setIsDailyTasksOpen] = useState(false);

  // DSR Modal
  const [isDsrModalOpen, setIsDsrModalOpen] = useState(false);
  const [dsrUploading, setDsrUploading] = useState(false);
  const [dsrPhotos, setDsrPhotos] = useState<File[]>([]);
  const [dsrPriority, setDsrPriority] = useState<CeoPriority>('Normal');
  const [dsrForm, setDsrForm] = useState({
    project_id: '',
    report_date: new Date().toISOString().split('T')[0],
    weather_conditions: 'Clear / Sunny',
    labor_count_civil: 12,
    labor_count_carpentry: 4,
    labor_count_electrical: 2,
    machinery_active: '1x Concrete Mixer, 1x Tower Hoist',
    work_completed_today: '',
    delays_or_impediments: '',
  });

  // Lightbox Gallery Modal
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxPhotos, setLightboxPhotos] = useState<string[]>([]);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  const [lightboxTitle, setLightboxTitle] = useState('Site Evidence');

  // Snag Modal
  const [isSnagModalOpen, setIsSnagModalOpen] = useState(false);
  const [snagUploading, setSnagUploading] = useState(false);
  const [snagPhoto, setSnagPhoto] = useState<File | null>(null);
  const [snagModalError, setSnagModalError] = useState<string | null>(null);
  const [snagForm, setSnagForm] = useState({
    project_id: '',
    location_room: '',
    trade_category: 'civil',
    severity: 'moderate' as 'cosmetic' | 'moderate' | 'critical',
    description: '',
  });

  // BOQ Modal
  const [isBoqModalOpen, setIsBoqModalOpen] = useState(false);
  const [boqSaving, setBoqSaving] = useState(false);
  const [boqForm, setBoqForm] = useState({
    project_id: '',
    item_code: '',
    category: 'Concrete & RCC',
    description: '',
    unit: 'cum',
    estimated_qty: 100,
    rate: 6500,
  });

  // Update Execution Quantity Modal
  const [isUpdateQtyOpen, setIsUpdateQtyOpen] = useState(false);
  const [selectedBoqItem, setSelectedBoqItem] = useState<BOQItem | null>(null);
  const [newExecutedQty, setNewExecutedQty] = useState<number>(0);
  const [qtyUpdating, setQtyUpdating] = useState(false);

  // Survey Modal
  const [isSurveyModalOpen, setIsSurveyModalOpen] = useState(false);
  const [surveyUploading, setSurveyUploading] = useState(false);
  const [surveyFile, setSurveyFile] = useState<File | null>(null);
  const [surveyForm, setSurveyForm] = useState({
    project_id: '',
    survey_type: 'topographic',
    surveyor_agency: '',
    benchmark_datum: '+100.000m MSL',
    conducted_at: new Date().toISOString().split('T')[0],
    notes: '',
  });

  // Cross-departmental Project Notes Modal
  const [notesModalOpen, setNotesModalOpen] = useState(false);
  const [selectedNotesProject, setSelectedNotesProject] = useState<Project | null>(null);

  const handleOpenNotes = (proj: Project) => {
    setSelectedNotesProject(proj);
    setNotesModalOpen(true);
  };

  // Strict Department Route Guard: Only CEO and Civil / Site Engineering are permitted
  useEffect(() => {
    if (!authLoading) {
      if (!user) {
        window.location.href = '/login';
        return;
      }
      const dept = (user.department || '').toLowerCase().trim();
      if (dept !== 'site_engineering' && dept !== 'ceo' && dept !== 'super_admin') {
        studioToast.error('Access Restricted', 'Civil & Site Operations is restricted to Site Engineers, CEO, and Super Admin.');
        router.replace(getDepartmentHome(dept));
      }
    }
  }, [user, authLoading, router]);

  useEffect(() => {
    const dept = (user?.department || '').toLowerCase().trim();
    if (user && (dept === 'site_engineering' || dept === 'ceo' || dept === 'super_admin')) {
      loadSiteData();
    }
  }, [user]);

  async function loadSiteData() {
    setLoading(true);

    const [projectsRes, reportsRes, snagsRes, boqRes, surveysRes] = await Promise.all([
      supabase
        .from('projects')
        .select('id, project_code, project_name, name, company_name, status')
        .order('name', { ascending: true }),
      supabase
        .from('daily_site_reports')
        .select(`
          id, project_id, supervisor_id, submitted_by, report_date,
          labor_count, total_labor_count, site_photos, photo_urls,
          general_notes, work_completed_notes, report_status, created_at,
          project:projects(project_code, project_name, name)
        `)
        .order('report_date', { ascending: false })
        .order('created_at', { ascending: false }),
      supabase
        .from('snag_items')
        .select(`
          id, project_id, location_room, trade_category, description,
          severity, photo_before_url, status, created_at,
          project:projects(project_code, project_name)
        `)
        .order('created_at', { ascending: false }),
      supabase
        .from('boq_line_items')
        .select(`
          id, project_id, item_code, category, description, unit,
          estimated_qty, executed_qty, rate,
          project:projects(project_code, project_name)
        `)
        .order('item_code', { ascending: true }),
      supabase
        .from('site_surveys')
        .select(`
          id, project_id, survey_type, surveyor_agency, benchmark_datum,
          file_url, conducted_at, notes,
          project:projects(project_code, project_name)
        `)
        .order('conducted_at', { ascending: false }),
    ]);

    if (projectsRes.data) {
      const projData = (projectsRes.data as any[]).map((p) => ({
        id: p.id,
        project_code: p.project_code || (p.name ? p.name.substring(0, 4).toUpperCase() : 'PROJ'),
        project_name: p.name || p.project_name || 'Untitled Project',
        name: p.name || p.project_name || 'Untitled Project',
        company_name: p.company_name || '',
        status: p.status || 'Active',
      })) as Project[];
      setProjects(projData);
      if (projData.length > 0) {
        setDsrForm((prev) => ({ ...prev, project_id: prev.project_id || projData[0].id }));
        setSnagForm((prev) => ({ ...prev, project_id: prev.project_id || projData[0].id }));
        setBoqForm((prev) => ({ ...prev, project_id: prev.project_id || projData[0].id }));
        setSurveyForm((prev) => ({ ...prev, project_id: prev.project_id || projData[0].id }));
      }
    }

    if (reportsRes.data) {
      const normalizedReports: DailyReport[] = (reportsRes.data as any[]).map((r) => {
        const meta = decodeDsrGeneralNotes(r.general_notes, r.total_labor_count || r.labor_count);
        const urls = extractDsrPhotoUrls(r);
        const projObj = Array.isArray(r.project) ? r.project[0] : r.project;
        return {
          id: r.id,
          project_id: r.project_id,
          report_date: r.report_date,
          priority: meta.priority,
          weather_conditions: meta.weather_conditions,
          labor_count_civil: meta.labor_count_civil,
          labor_count_carpentry: meta.labor_count_carpentry,
          labor_count_electrical: meta.labor_count_electrical,
          machinery_active: meta.machinery_active,
          work_completed_today: r.work_completed_notes || meta.general_remarks || 'Site update logged.',
          delays_or_impediments: meta.delays_or_impediments || undefined,
          photos: urls,
          created_at: r.created_at,
          project: projObj
            ? {
                project_code: projObj.project_code || 'PROJ',
                project_name: projObj.project_name || projObj.name || 'Studio Project',
                name: projObj.name,
              }
            : undefined,
        };
      });
      setReports(normalizedReports);
    }
    if (snagsRes.data) setSnags(snagsRes.data as unknown as Snag[]);
    if (boqRes.data) setBoqItems(boqRes.data as unknown as BOQItem[]);
    if (surveysRes.data) setSurveys(surveysRes.data as unknown as SiteSurvey[]);

    setLoading(false);
  }

  // --- DSR SUBMIT ---
  const handleDsrSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetProjId = dsrForm.project_id || projects[0]?.id;
    if (!targetProjId) return;

    setDsrUploading(true);

    try {
      const photoUrls = await uploadMultipleSitePhotos(supabase, targetProjId, dsrPhotos, 'dsr');

      const totalLabor =
        Number(dsrForm.labor_count_civil || 0) +
        Number(dsrForm.labor_count_carpentry || 0) +
        Number(dsrForm.labor_count_electrical || 0);

      const encodedNotes = encodeDsrGeneralNotes({
        priority: dsrPriority,
        weather_conditions: dsrForm.weather_conditions,
        labor_count_civil: Number(dsrForm.labor_count_civil || 0),
        labor_count_carpentry: Number(dsrForm.labor_count_carpentry || 0),
        labor_count_electrical: Number(dsrForm.labor_count_electrical || 0),
        machinery_active: dsrForm.machinery_active.trim(),
        delays_or_impediments: dsrForm.delays_or_impediments.trim(),
      });

      const { error: insertErr } = await supabase.from('daily_site_reports').insert({
        project_id: targetProjId,
        report_date: dsrForm.report_date,
        labor_count: totalLabor,
        total_labor_count: totalLabor,
        work_completed_notes: dsrForm.work_completed_today.trim(),
        general_notes: encodedNotes,
        photo_urls: photoUrls,
        site_photos: photoUrls,
        supervisor_id: user?.id || null,
        submitted_by: user?.id || null,
      });

      if (insertErr) throw insertErr;

      const projMeta = projects.find((p) => p.id === targetProjId);
      const authorName = user?.full_name || 'Site Engineer';

      await dispatchCeoUpdate({
        projectId: targetProjId,
        senderId: user?.id || null,
        sourceModule: 'DSR',
        title: `Site DSR · ${projMeta?.project_code || 'PROJ'} (${totalLabor} workers · ${photoUrls.length} photos)`,
        message: `${authorName}: ${dsrForm.work_completed_today.trim()}${
          dsrForm.delays_or_impediments.trim()
            ? ` | Delay: ${dsrForm.delays_or_impediments.trim()}`
            : ''
        }`,
        priority: dsrPriority,
        mediaUrls: photoUrls,
      });

      studioToast.success(
        'DSR Logged & CEO Notified',
        `Recorded ${dsrForm.report_date} (${photoUrls.length} photos · ${dsrPriority} priority)`
      );
      setIsDsrModalOpen(false);
      setDsrPhotos([]);
      setDsrPriority('Normal');
      loadSiteData();
    } catch (err: unknown) {
      studioToast.error('Submission Failed', err instanceof Error ? err.message : 'Error logging DSR');
    } finally {
      setDsrUploading(false);
    }
  };

  // --- SNAG SUBMIT ---
  const handleSnagSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSnagModalError(null);
    const targetProjId = snagForm.project_id || projects[0]?.id;
    if (!targetProjId) return;

    setSnagUploading(true);

    try {
      let photoUrl = '';
      if (snagPhoto) {
        const sanitized = snagPhoto.name.replace(/[^a-zA-Z0-9.-]/g, '_');
        const filePath = `snags/${targetProjId}/${Date.now()}_${sanitized}`;
        const { error: uploadErr } = await supabase.storage.from('site-logs').upload(filePath, snagPhoto, {
          cacheControl: '3600',
          upsert: true,
        });
        if (uploadErr) throw new Error(uploadErr.message);

        const { data: pubData } = supabase.storage.from('site-logs').getPublicUrl(filePath);
        photoUrl = pubData.publicUrl;
      }

      const loc = snagForm.location_room.trim();
      const desc = snagForm.description.trim();

      const { error: insertErr } = await supabase.from('snag_items').insert({
        project_id: targetProjId,
        location_room: loc,
        location: loc,
        trade_category: snagForm.trade_category,
        severity: snagForm.severity,
        description: desc,
        photo_before_url: photoUrl || null,
        photo_url: photoUrl || null,
        status: 'open',
        reported_by: user?.id || null,
      });

      if (insertErr) throw insertErr;

      const mappedPriority: CeoPriority =
        snagForm.severity === 'critical'
          ? 'Critical'
          : snagForm.severity === 'moderate'
          ? 'High'
          : 'Normal';

      await dispatchCeoUpdate({
        projectId: targetProjId,
        senderId: user?.id || null,
        sourceModule: 'SITE_SNAG',
        title: `${snagForm.severity.toUpperCase()} Snag Flagged (${loc})`,
        message: `${user?.full_name || 'Site Engineer'} flagged ${snagForm.trade_category} defect at ${loc}: ${desc}`,
        priority: mappedPriority,
        mediaUrls: photoUrl ? [photoUrl] : [],
      });

      studioToast.success('Snag Item Logged', `Defect logged in ${loc}`);
      setIsSnagModalOpen(false);
      setSnagPhoto(null);
      loadSiteData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error logging defect';
      setSnagModalError(msg);
      studioToast.error('Snag Error', msg);
    } finally {
      setSnagUploading(false);
    }
  };

  // --- BOQ CREATE ---
  const handleBoqSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetProjId = boqForm.project_id || projects[0]?.id;
    if (!targetProjId) return;

    setBoqSaving(true);
    try {
      const { error } = await supabase.from('boq_line_items').insert({
        project_id: targetProjId,
        item_code: boqForm.item_code.trim().toUpperCase(),
        category: boqForm.category,
        description: boqForm.description.trim(),
        unit: boqForm.unit,
        estimated_qty: Number(boqForm.estimated_qty),
        executed_qty: 0,
        rate: Number(boqForm.rate),
      });

      if (error) throw error;

      studioToast.success('BOQ Item Added', `Created ${boqForm.item_code}`);
      setIsBoqModalOpen(false);
      setBoqForm({
        project_id: projects[0]?.id || '',
        item_code: '',
        category: 'Concrete & RCC',
        description: '',
        unit: 'cum',
        estimated_qty: 100,
        rate: 6500,
      });
      loadSiteData();
    } catch (err: unknown) {
      studioToast.error('Failed to create BOQ item', err instanceof Error ? err.message : 'Database error');
    } finally {
      setBoqSaving(false);
    }
  };

  // --- BOQ EXECUTION UPDATE ---
  const handleUpdateExecutedQty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBoqItem) return;

    setQtyUpdating(true);
    try {
      const { error } = await supabase
        .from('boq_line_items')
        .update({ executed_qty: Number(newExecutedQty) })
        .eq('id', selectedBoqItem.id);

      if (error) throw error;

      studioToast.success('Progress Recorded', `Executed quantity set to ${newExecutedQty} ${selectedBoqItem.unit}`);
      setIsUpdateQtyOpen(false);
      loadSiteData();
    } catch (err: unknown) {
      studioToast.error('Update Failed', err instanceof Error ? err.message : 'Database error');
    } finally {
      setQtyUpdating(false);
    }
  };

  // --- SURVEY SUBMIT ---
  const handleSurveySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!surveyFile) {
      studioToast.error('File Required', 'Please attach the survey report or CAD drawing.');
      return;
    }

    const targetProjId = surveyForm.project_id || projects[0]?.id;
    if (!targetProjId) return;

    setSurveyUploading(true);
    try {
      const sanitized = surveyFile.name.replace(/[^a-zA-Z0-9.-]/g, '_');
      const filePath = `surveys/${targetProjId}/${Date.now()}_${sanitized}`;

      const { error: uploadErr } = await supabase.storage.from('site-logs').upload(filePath, surveyFile, {
        cacheControl: '3600',
        upsert: true,
      });

      if (uploadErr) throw new Error(uploadErr.message);

      const { data: pubData } = supabase.storage.from('site-logs').getPublicUrl(filePath);

      const { error: insertErr } = await supabase.from('site_surveys').insert({
        project_id: targetProjId,
        survey_type: surveyForm.survey_type,
        surveyor_agency: surveyForm.surveyor_agency.trim(),
        benchmark_datum: surveyForm.benchmark_datum.trim() || null,
        file_url: pubData.publicUrl,
        conducted_at: surveyForm.conducted_at,
        notes: surveyForm.notes.trim() || null,
        logged_by: user?.id || null,
      });

      if (insertErr) throw insertErr;

      studioToast.success('Survey Archived', `Uploaded ${surveyForm.survey_type} documentation`);
      setIsSurveyModalOpen(false);
      setSurveyFile(null);
      loadSiteData();
    } catch (err: unknown) {
      studioToast.error('Survey Upload Failed', err instanceof Error ? err.message : 'Error uploading survey');
    } finally {
      setSurveyUploading(false);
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
  if (userDept !== 'site_engineering' && userDept !== 'ceo' && userDept !== 'super_admin') {
    return null;
  }

  const filteredReports = selectedProjectId === 'all'
    ? reports
    : reports.filter((r) => r.project_id === selectedProjectId);

  const filteredSnags = selectedProjectId === 'all'
    ? snags
    : snags.filter((s) => s.project_id === selectedProjectId);

  const filteredBoq = selectedProjectId === 'all'
    ? boqItems
    : boqItems.filter((b) => b.project_id === selectedProjectId);

  const filteredSurveys = selectedProjectId === 'all'
    ? surveys
    : surveys.filter((s) => s.project_id === selectedProjectId);

  const totalEstimatedCost = filteredBoq.reduce((acc, curr) => acc + (curr.estimated_qty * curr.rate), 0);
  const totalExecutedCost = filteredBoq.reduce((acc, curr) => acc + (curr.executed_qty * curr.rate), 0);
  const overallBoqPercent = totalEstimatedCost > 0 ? Math.min(100, Math.round((totalExecutedCost / totalEstimatedCost) * 100)) : 0;

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#053229] p-4 md:p-6 space-y-6 font-sans selection:bg-[#A78D78] selection:text-white">
      
      {/* Top Banner */}
      <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-[#053229] text-[#E1D4C2] rounded-xl shadow-md">
            <HardHat className="w-8 h-8 text-[#72B0AB]" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#053229]">Civil Engineering & Site Operations</h1>
            <p className="text-xs text-[#355E58] mt-0.5">
              Daily Progress Logs (DSR), Defect Snags, BOQ Quantities & Geotechnical Strata Vault
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start md:self-auto flex-wrap">
          <button
            type="button"
            onClick={() => setIsDailyTasksOpen(true)}
            className="px-3.5 py-2 bg-white hover:bg-[#FAF8F5] text-[#053229] border border-[#A78D78]/30 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-2xs cursor-pointer"
            title="Daily tasks and execution checklist"
          >
            <ListTodo className="w-3.5 h-3.5 text-[#72B0AB]" />
            <span>Daily Tasks</span>
          </button>

          {activeTab === 'dsr' && (
            <button
              onClick={() => {
                setDsrPhotos([]);
                setDsrPriority('Normal');
                setIsDsrModalOpen(true);
              }}
              className="px-4 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] border border-[#A78D78]/30 rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4 text-[#72B0AB]" /> File Daily Site Report
            </button>
          )}
          {activeTab === 'snags' && (
            <button
              onClick={() => { setSnagPhoto(null); setSnagModalError(null); setIsSnagModalOpen(true); }}
              className="px-4 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] border border-[#A78D78]/30 rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-xs cursor-pointer"
            >
              <AlertTriangle className="w-4 h-4 text-[#FE9179]" /> Flag Site Snag / Defect
            </button>
          )}
          {activeTab === 'boq' && (
            <button
              onClick={() => setIsBoqModalOpen(true)}
              className="px-4 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] border border-[#A78D78]/30 rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4 text-[#72B0AB]" /> Add BOQ Item
            </button>
          )}
          {activeTab === 'surveys' && (
            <button
              onClick={() => { setSurveyFile(null); setIsSurveyModalOpen(true); }}
              className="px-4 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] border border-[#A78D78]/30 rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4 text-[#72B0AB]" /> Archive Site Survey
            </button>
          )}

          <button
            onClick={() => {
              const target = selectedProjectId !== 'all'
                ? projects.find((p) => p.id === selectedProjectId) || projects[0]
                : projects[0];
              if (target) handleOpenNotes(target);
            }}
            className="px-4 py-2 bg-[#B89D47]/15 hover:bg-[#B89D47]/25 text-[#053229] border border-[#B89D47]/40 rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-xs cursor-pointer"
            title="Site Notes & Blockers"
          >
            <StickyNote className="w-4 h-4 text-[#B89D47]" />
            <span>Site Notes &amp; Blockers</span>
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-[#A78D78]/30 pb-3 overflow-x-auto">
        <button
          onClick={() => setActiveTab('dsr')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shrink-0 cursor-pointer ${
            activeTab === 'dsr'
              ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
              : 'bg-white border border-[#A78D78]/30 text-[#355E58] hover:bg-[#FAF8F5]'
          }`}
        >
          <CalendarDays className="w-3.5 h-3.5" />
          <span>Daily Progress Logs ({reports.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('snags')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shrink-0 cursor-pointer ${
            activeTab === 'snags'
              ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
              : 'bg-white border border-[#A78D78]/30 text-[#355E58] hover:bg-[#FAF8F5]'
          }`}
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          <span>Snag & Defect Register ({snags.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('boq')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shrink-0 cursor-pointer ${
            activeTab === 'boq'
              ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
              : 'bg-white border border-[#A78D78]/30 text-[#355E58] hover:bg-[#FAF8F5]'
          }`}
        >
          <FileSpreadsheet className="w-3.5 h-3.5" />
          <span>BOQ Execution Progress ({boqItems.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('surveys')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shrink-0 cursor-pointer ${
            activeTab === 'surveys'
              ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
              : 'bg-white border border-[#A78D78]/30 text-[#355E58] hover:bg-[#FAF8F5]'
          }`}
        >
          <MapPin className="w-3.5 h-3.5" />
          <span>Surveys &amp; Geotech Vault ({surveys.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('attendance')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shrink-0 cursor-pointer ${
            activeTab === 'attendance'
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
          <Clock className="w-5 h-5 animate-spin mr-2 text-[#72B0AB]" /> Synchronizing Civil Workspaces...
        </div>
      ) : activeTab === 'attendance' ? (
        <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-6 shadow-xs">
          <div className="mb-4 pb-3 border-b border-[#A78D78]/20 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-[#053229]">Site Engineering &bull; Personal Attendance &amp; Delegated Coverage</h2>
              <p className="text-xs text-[#355E58]">Monthly check-in/checkout hours, absent colleague coverage, and task warnings</p>
            </div>
          </div>
          <EmployeePersonalCalendar
            onOpenDailyTasks={() => setIsDailyTasksOpen(true)}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Projects Selector Sidebar */}
          <div className="lg:col-span-3 space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider flex items-center gap-2 text-[#355E58]">
              <Building className="w-4 h-4 text-[#053229]" /> Select Commission
            </h2>

            <button
              onClick={() => setSelectedProjectId('all')}
              className={`w-full text-left p-3 rounded-xl border text-xs transition-all cursor-pointer ${
                selectedProjectId === 'all'
                  ? 'bg-[#053229] text-[#E1D4C2] border-[#053229] shadow-xs'
                  : 'bg-white text-[#053229] border-[#A78D78]/30 hover:bg-[#FAF8F5]'
              }`}
            >
              <div className="font-bold">All Projects</div>
              <div className={selectedProjectId === 'all' ? 'text-[#BCDDDC] text-[10px]' : 'text-[#355E58] text-[10px]'}>
                Studio aggregate view
              </div>
            </button>

            {projects.map((p, idx) => (
              <div
                key={`site-proj-${p.id}-${idx}`}
                onClick={() => setSelectedProjectId(p.id)}
                className={`p-3 rounded-xl border cursor-pointer transition-all ${
                  selectedProjectId === p.id
                    ? 'bg-white border-[#053229] shadow-sm ring-1 ring-[#053229]'
                    : 'bg-white border-[#A78D78]/30 hover:border-[#A78D78]'
                }`}
              >
                <div className="flex items-start justify-between gap-1">
                  <span className="font-mono text-[10px] font-bold text-[#355E58] bg-[#E1D4C2]/50 px-1.5 py-0.5 rounded">
                    {p.project_code}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpenNotes(p);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold text-[#053229] bg-[#E1D4C2]/40 hover:bg-[#B89D47]/20 hover:text-[#053229] rounded border border-[#A78D78]/30 transition-colors"
                    title="Site Notes & Blockers"
                  >
                    <StickyNote className="w-3 h-3 text-[#B89D47]" />
                    <span>Notes</span>
                  </button>
                </div>
                <div className="font-bold text-xs text-[#053229] mt-1 truncate">{p.project_name}</div>
              </div>
            ))}
          </div>

          {/* Main Content Area */}
          <div className="lg:col-span-9 space-y-4">

            {/* TAB 1: DSR */}
            {activeTab === 'dsr' && (
              <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-5 shadow-xs space-y-4">
                {filteredReports.length === 0 ? (
                  <div className="py-16 text-center text-xs text-[#355E58] border border-dashed border-[#A78D78]/30 rounded-xl">
                    No Daily Site Reports logged for this selection.
                  </div>
                ) : (
                  filteredReports.map((report) => {
                    const pVisual = getPriorityVisuals(report.priority, true);
                    const reportPhotos = report.photos || [];
                    return (
                    <div
                      key={report.id}
                      className="p-5 rounded-xl border border-[#A78D78]/20 bg-[#FAF8F5] space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#A78D78]/15 pb-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold bg-[#053229] text-[#E1D4C2] px-2.5 py-1 rounded-lg">
                            {report.report_date}
                          </span>
                          <span className={`text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded-full border ${pVisual.badgeClass}`}>
                            {report.priority}
                          </span>
                          <span className="font-bold text-sm text-[#053229]">
                            {report.project?.project_code} • {report.project?.project_name}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 text-xs font-mono text-[#355E58]">
                          <span className="inline-flex items-center gap-1">
                            <SunMedium className="w-3.5 h-3.5 text-[#B89D47]" />
                            {report.weather_conditions}
                          </span>
                          {reportPhotos.length > 0 && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-[#A78D78]/25 text-[10px] font-bold text-[#053229]">
                              <Camera className="w-3 h-3 text-[#72B0AB]" />
                              {reportPhotos.length} photo{reportPhotos.length === 1 ? '' : 's'}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 bg-white border border-[#A78D78]/20 rounded-xl p-3 text-center">
                        <div>
                          <span className="text-[10px] uppercase font-mono text-[#355E58] block">Civil Labor</span>
                          <span className="font-extrabold text-sm text-[#053229]">{report.labor_count_civil}</span>
                        </div>
                        <div>
                          <span className="text-[10px] uppercase font-mono text-[#355E58] block">Carpentry</span>
                          <span className="font-extrabold text-sm text-[#053229]">{report.labor_count_carpentry}</span>
                        </div>
                        <div>
                          <span className="text-[10px] uppercase font-mono text-[#355E58] block">Electrical</span>
                          <span className="font-extrabold text-sm text-[#053229]">{report.labor_count_electrical}</span>
                        </div>
                      </div>

                      <div className="space-y-1.5 text-xs">
                        <div className="font-bold text-[#053229]">Work Completed Today:</div>
                        <p className="text-[#355E58] bg-white p-3 rounded-xl border border-[#A78D78]/15 leading-relaxed">
                          {report.work_completed_today}
                        </p>
                      </div>

                      {report.delays_or_impediments && (
                        <div className="space-y-1 text-xs">
                          <div className="font-bold text-[#FE9179] flex items-center gap-1">
                            <AlertTriangle className="w-3.5 h-3.5" /> Delays & Impediments:
                          </div>
                          <p className="text-[#053229] bg-[#FDC1B4]/20 border border-[#FE9179]/30 p-2.5 rounded-xl">
                            {report.delays_or_impediments}
                          </p>
                        </div>
                      )}

                      {reportPhotos.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2.5 pt-2">
                          {reportPhotos.map((url, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => {
                                setLightboxPhotos(reportPhotos);
                                setLightboxIndex(idx);
                                setLightboxTitle(
                                  `${report.project?.project_code || ''} ${report.project?.project_name || 'Site DSR'} (${report.report_date})`
                                );
                                setLightboxOpen(true);
                              }}
                              className="relative w-16 h-16 rounded-xl border border-[#A78D78]/30 overflow-hidden hover:ring-2 hover:ring-[#053229] transition-all block cursor-pointer"
                              title="Click to inspect full resolution gallery"
                            >
                              <img src={url} alt={`Site evidence ${idx + 1}`} className="w-full h-full object-cover" />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                  })
                )}
              </div>
            )}

            {/* TAB 2: SNAGS */}
            {activeTab === 'snags' && (
              <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-5 shadow-xs overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FAF8F5] border-b border-[#A78D78]/20 text-[#355E58] font-mono uppercase text-[10px]">
                    <tr>
                      <th className="py-3 px-4">Location</th>
                      <th className="py-3 px-4">Trade</th>
                      <th className="py-3 px-4">Defect Description</th>
                      <th className="py-3 px-4">Severity</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Photo Proof</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#A78D78]/15">
                    {filteredSnags.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-12 text-center text-xs text-[#355E58]">
                          No defect snags recorded for this project.
                        </td>
                      </tr>
                    ) : (
                      filteredSnags.map((snag) => (
                        <tr key={snag.id} className="hover:bg-[#FAF8F5] transition-colors">
                          <td className="py-3 px-4">
                            <div className="font-bold text-[#053229]">{snag.location_room}</div>
                            <div className="text-[10px] font-mono text-[#355E58]">{snag.project?.project_code}</div>
                          </td>
                          <td className="py-3 px-4">
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-[#053229] text-[#E1D4C2]">
                              {snag.trade_category}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-[#355E58] max-w-xs">{snag.description}</td>
                          <td className="py-3 px-4">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              snag.severity === 'critical'
                                ? 'bg-[#FDC1B4] text-[#FE9179] border border-[#FE9179]'
                                : snag.severity === 'moderate'
                                ? 'bg-[#CFB97E]/30 text-[#B89D47]'
                                : 'bg-zinc-100 text-zinc-700'
                            }`}>
                              {snag.severity}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-white border border-[#A78D78]/30 text-[#053229]">
                              {snag.status.replace(/_/g, ' ')}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            {snag.photo_before_url ? (
                              <a
                                href={snag.photo_before_url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-bold text-[#053229] hover:underline"
                              >
                                <Camera className="w-3.5 h-3.5 text-[#72B0AB]" /> View
                              </a>
                            ) : (
                              <span className="text-[#355E58]/40">—</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* TAB 3: BOQ PROGRESS TRACKER */}
            {activeTab === 'boq' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-4 shadow-xs">
                    <span className="text-[10px] font-mono uppercase font-bold text-[#355E58] block">Estimated BOQ Budget</span>
                    <div className="text-xl font-black text-[#053229] mt-0.5">
                      ₹{totalEstimatedCost.toLocaleString('en-IN')}
                    </div>
                  </div>
                  <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-4 shadow-xs">
                    <span className="text-[10px] font-mono uppercase font-bold text-[#355E58] block">Executed Physical Value</span>
                    <div className="text-xl font-black text-[#053229] mt-0.5">
                      ₹{totalExecutedCost.toLocaleString('en-IN')}
                    </div>
                  </div>
                  <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-4 shadow-xs">
                    <span className="text-[10px] font-mono uppercase font-bold text-[#355E58] block">Physical Completion</span>
                    <div className="text-xl font-black text-[#053229] mt-0.5 flex items-center gap-2">
                      <span>{overallBoqPercent}%</span>
                      <div className="flex-1 h-2 bg-[#E1D4C2]/60 rounded-full overflow-hidden">
                        <div className="h-full bg-[#053229] rounded-full" style={{ width: `${overallBoqPercent}%` }} />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="bg-white border border-[#A78D78]/25 rounded-2xl shadow-xs overflow-x-auto p-4">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#FAF8F5] border-b border-[#A78D78]/20 text-[#355E58] font-mono uppercase text-[10px]">
                      <tr>
                        <th className="py-3 px-3">Item Code</th>
                        <th className="py-3 px-3">Category</th>
                        <th className="py-3 px-3">Scope Description</th>
                        <th className="py-3 px-3">Rate</th>
                        <th className="py-3 px-3">Estimated</th>
                        <th className="py-3 px-3">Executed</th>
                        <th className="py-3 px-3">Execution Progress</th>
                        <th className="py-3 px-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#A78D78]/15">
                      {filteredBoq.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="py-12 text-center text-xs text-[#355E58]">
                            No BOQ line items recorded for this project.
                          </td>
                        </tr>
                      ) : (
                        filteredBoq.map((item) => {
                          const pct = item.estimated_qty > 0 ? Math.round((item.executed_qty / item.estimated_qty) * 100) : 0;
                          const isOverrun = item.executed_qty > item.estimated_qty;

                          return (
                            <tr key={item.id} className="hover:bg-[#FAF8F5] transition-colors">
                              <td className="py-3 px-3 font-mono font-bold text-[#053229]">{item.item_code}</td>
                              <td className="py-3 px-3">
                                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#E1D4C2]/60 text-[#053229]">
                                  {item.category}
                                </span>
                              </td>
                              <td className="py-3 px-3 text-[#355E58] max-w-xs">{item.description}</td>
                              <td className="py-3 px-3 font-mono text-[#053229]">₹{item.rate}/{item.unit}</td>
                              <td className="py-3 px-3 font-mono font-bold text-[#355E58]">
                                {item.estimated_qty} {item.unit}
                              </td>
                              <td className="py-3 px-3 font-mono font-black text-[#053229]">
                                {item.executed_qty} {item.unit}
                              </td>
                              <td className="py-3 px-3 min-w-[140px]">
                                <div className="space-y-1">
                                  <div className="flex items-center justify-between font-mono text-[10px]">
                                    <span className={isOverrun ? 'text-[#FE9179] font-bold' : 'text-[#053229]'}>
                                      {pct}%
                                    </span>
                                    {isOverrun && (
                                      <span className="text-[9px] uppercase font-bold text-[#FE9179]">Overrun!</span>
                                    )}
                                  </div>
                                  <div className="w-full h-1.5 bg-[#E1D4C2]/60 rounded-full overflow-hidden">
                                    <div
                                      className={`h-full rounded-full transition-all ${
                                        isOverrun ? 'bg-[#FE9179]' : 'bg-[#053229]'
                                      }`}
                                      style={{ width: `${Math.min(100, pct)}%` }}
                                    />
                                  </div>
                                </div>
                              </td>
                              <td className="py-3 px-3 text-right">
                                <button
                                  onClick={() => {
                                    setSelectedBoqItem(item);
                                    setNewExecutedQty(item.executed_qty);
                                    setIsUpdateQtyOpen(true);
                                  }}
                                  className="px-2.5 py-1 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-lg text-[11px] font-bold transition-all shadow-xs cursor-pointer"
                                >
                                  Update Qty
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* TAB 4: SITE SURVEYS & GEOTECH VAULT */}
            {activeTab === 'surveys' && (
              <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-5 shadow-xs space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {filteredSurveys.length === 0 ? (
                    <div className="col-span-2 py-16 text-center text-xs text-[#355E58] border border-dashed border-[#A78D78]/30 rounded-xl">
                      No geotechnical or topographic surveys archived. Click &quot;Archive Site Survey&quot; to upload documentation.
                    </div>
                  ) : (
                    filteredSurveys.map((survey) => (
                      <div
                        key={survey.id}
                        className="p-4 rounded-xl border border-[#A78D78]/20 bg-[#FAF8F5] space-y-3 flex flex-col justify-between"
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-[#053229] text-[#E1D4C2]">
                              {survey.survey_type.replace('_', ' ')}
                            </span>
                            <span className="font-mono text-[11px] text-[#355E58]">{survey.conducted_at}</span>
                          </div>

                          <div>
                            <h3 className="font-bold text-sm text-[#053229]">{survey.surveyor_agency}</h3>
                            <div className="text-[11px] font-mono text-[#355E58] mt-0.5">
                              Commission: {survey.project?.project_code} • {survey.project?.project_name}
                            </div>
                          </div>

                          {survey.benchmark_datum && (
                            <div className="p-2 rounded-lg bg-white border border-[#A78D78]/20 font-mono text-[11px] text-[#053229]">
                              <span className="text-[#355E58] text-[10px] block uppercase font-bold">Benchmark Datum:</span>
                              {survey.benchmark_datum}
                            </div>
                          )}

                          {survey.notes && (
                            <p className="text-xs text-[#355E58] leading-relaxed italic">{survey.notes}</p>
                          )}
                        </div>

                        <div className="pt-2 border-t border-[#A78D78]/20 flex items-center justify-end">
                          <a
                            href={survey.file_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold transition-all shadow-xs"
                          >
                            <FileText className="w-3.5 h-3.5 text-[#72B0AB]" />
                            <span>Download Survey Sheet</span>
                          </a>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

          </div>
        </div>
      )}

      {/* DSR MODAL */}
      {isDsrModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#053229]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#A78D78]/30 rounded-3xl w-full max-w-xl p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#A78D78]/20 pb-3">
              <h3 className="font-bold text-[#053229] text-base">File Daily Site Progress Report (DSR)</h3>
              <button onClick={() => setIsDsrModalOpen(false)} className="text-[#355E58] hover:text-[#053229]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleDsrSubmit} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Assign Project</label>
                  <select
                    value={dsrForm.project_id || projects[0]?.id || ''}
                    onChange={(e) => setDsrForm({ ...dsrForm, project_id: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] bg-white focus:outline-none"
                  >
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>{p.project_code} • {p.project_name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Report Date</label>
                  <input
                    type="date"
                    required
                    value={dsrForm.report_date}
                    onChange={(e) => setDsrForm({ ...dsrForm, report_date: e.target.value })}
                    className="w-full mt-1 px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs text-[#053229] focus:outline-none"
                  />
                </div>
              </div>

              <div className="p-3 bg-[#FAF8F5] border border-[#A78D78]/20 rounded-2xl space-y-2">
                <span className="text-[10px] font-mono font-bold uppercase text-[#053229] block">
                  Active On-Site Manpower
                </span>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-[10px] font-mono text-[#355E58]">Civil Labor</label>
                    <input
                      type="number"
                      min={0}
                      value={dsrForm.labor_count_civil}
                      onChange={(e) => setDsrForm({ ...dsrForm, labor_count_civil: Number(e.target.value) })}
                      className="w-full mt-1 px-3 py-1.5 font-mono border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-mono text-[#355E58]">Carpentry</label>
                    <input
                      type="number"
                      min={0}
                      value={dsrForm.labor_count_carpentry}
                      onChange={(e) => setDsrForm({ ...dsrForm, labor_count_carpentry: Number(e.target.value) })}
                      className="w-full mt-1 px-3 py-1.5 font-mono border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-mono text-[#355E58]">Electrical</label>
                    <input
                      type="number"
                      min={0}
                      value={dsrForm.labor_count_electrical}
                      onChange={(e) => setDsrForm({ ...dsrForm, labor_count_electrical: Number(e.target.value) })}
                      className="w-full mt-1 px-3 py-1.5 font-mono border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Weather Condition</label>
                  <input
                    type="text"
                    value={dsrForm.weather_conditions}
                    onChange={(e) => setDsrForm({ ...dsrForm, weather_conditions: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Machinery Deployed</label>
                  <input
                    type="text"
                    value={dsrForm.machinery_active}
                    onChange={(e) => setDsrForm({ ...dsrForm, machinery_active: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Work Completed Today</label>
                <textarea
                  rows={3}
                  required
                  placeholder="Completed reinforcement shuttering for 2nd floor slab..."
                  value={dsrForm.work_completed_today}
                  onChange={(e) => setDsrForm({ ...dsrForm, work_completed_today: e.target.value })}
                  className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                />
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Delays / Obstacles Encountered</label>
                <textarea
                  rows={2}
                  placeholder="e.g. 2-hour concrete transit delay..."
                  value={dsrForm.delays_or_impediments}
                  onChange={(e) => setDsrForm({ ...dsrForm, delays_or_impediments: e.target.value })}
                  className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                />
              </div>

              <PrioritySelector
                value={dsrPriority}
                onChange={setDsrPriority}
                theme="light"
                label="CEO Alert Priority (Urgent/Critical bubbles project to top)"
              />

              <MultiPhotoUploader
                files={dsrPhotos}
                onChange={setDsrPhotos}
                disabled={dsrUploading}
                theme="light"
                label="Site Evidence Photos (Multi-Upload Supported)"
                helperText="Select or drag & drop multiple photos at once (uploaded concurrently via Promise.all)"
              />

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-[#A78D78]/20">
                <button
                  type="button"
                  onClick={() => setIsDsrModalOpen(false)}
                  className="px-4 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#355E58] hover:bg-[#FAF8F5] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={dsrUploading}
                  className="px-5 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50"
                >
                  {dsrUploading && <Loader2 className="w-4 h-4 animate-spin text-[#72B0AB]" />}
                  <span>Commit Daily Report</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* SNAG MODAL */}
      {isSnagModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#053229]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#A78D78]/30 rounded-3xl w-full max-w-lg p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#A78D78]/20 pb-3">
              <h3 className="font-bold text-[#053229] text-base">Flag Site Defect / Snag Item</h3>
              <button onClick={() => setIsSnagModalOpen(false)} className="text-[#355E58] hover:text-[#053229]">
                <X className="w-5 h-5" />
              </button>
            </div>

            {snagModalError && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-semibold flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 text-red-600" />
                <span>{snagModalError}</span>
              </div>
            )}

            <form onSubmit={handleSnagSubmit} className="space-y-3.5">
              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Assign Project</label>
                <select
                  value={snagForm.project_id || projects[0]?.id || ''}
                  onChange={(e) => setSnagForm({ ...snagForm, project_id: e.target.value })}
                  className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] bg-white focus:outline-none"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>{p.project_code} • {p.project_name}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Location / Room</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Master Bedroom 102"
                    value={snagForm.location_room}
                    onChange={(e) => setSnagForm({ ...snagForm, location_room: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Trade Discipline</label>
                  <select
                    value={snagForm.trade_category}
                    onChange={(e) => setSnagForm({ ...snagForm, trade_category: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none"
                  >
                    <option value="civil">Civil & RCC</option>
                    <option value="carpentry">Carpentry & Millwork</option>
                    <option value="plumbing">Plumbing & Sanitary</option>
                    <option value="electrical">Electrical</option>
                    <option value="paint">Finishing & Paint</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Severity Level</label>
                <div className="grid grid-cols-3 gap-2 mt-1">
                  {(['cosmetic', 'moderate', 'critical'] as const).map((sev) => (
                    <button
                      key={sev}
                      type="button"
                      onClick={() => setSnagForm({ ...snagForm, severity: sev })}
                      className={`py-1.5 rounded-xl text-xs font-bold uppercase transition-all cursor-pointer ${
                        snagForm.severity === sev
                          ? sev === 'critical'
                            ? 'bg-[#FE9179] text-white shadow-xs'
                            : 'bg-[#053229] text-[#E1D4C2] shadow-xs'
                          : 'bg-[#FAF8F5] border border-[#A78D78]/30 text-[#355E58]'
                      }`}
                    >
                      {sev}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Defect Description</label>
                <textarea
                  rows={3}
                  required
                  placeholder="Hairline settlement crack along wet-area masonry wall..."
                  value={snagForm.description}
                  onChange={(e) => setSnagForm({ ...snagForm, description: e.target.value })}
                  className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                />
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Defect Photo (Uses site-logs storage)</label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) setSnagPhoto(e.target.files[0]);
                  }}
                  className="w-full mt-1 text-xs text-[#355E58] file:mr-3 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-[#053229] file:text-[#E1D4C2] cursor-pointer"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-[#A78D78]/20">
                <button
                  type="button"
                  onClick={() => setIsSnagModalOpen(false)}
                  className="px-4 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#355E58] hover:bg-[#FAF8F5] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={snagUploading}
                  className="px-5 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50"
                >
                  {snagUploading && <Loader2 className="w-4 h-4 animate-spin text-[#72B0AB]" />}
                  <span>Flag Defect</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* BOQ CREATE MODAL */}
      {isBoqModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#053229]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#A78D78]/30 rounded-3xl w-full max-w-lg p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#A78D78]/20 pb-3">
              <h3 className="font-bold text-[#053229] text-base">Create BOQ Work Package Item</h3>
              <button onClick={() => setIsBoqModalOpen(false)} className="text-[#355E58] hover:text-[#053229]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleBoqSubmit} className="space-y-3.5">
              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Assign Project</label>
                <select
                  value={boqForm.project_id || projects[0]?.id || ''}
                  onChange={(e) => setBoqForm({ ...boqForm, project_id: e.target.value })}
                  className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] bg-white focus:outline-none"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>{p.project_code} • {p.project_name}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Item Code</label>
                  <input
                    type="text"
                    required
                    placeholder="BOQ-RCC-01"
                    value={boqForm.item_code}
                    onChange={(e) => setBoqForm({ ...boqForm, item_code: e.target.value })}
                    className="w-full mt-1 px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Category</label>
                  <select
                    value={boqForm.category}
                    onChange={(e) => setBoqForm({ ...boqForm, category: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none"
                  >
                    <option value="Earthwork">Earthwork & Piling</option>
                    <option value="Concrete & RCC">Concrete & RCC</option>
                    <option value="Masonry & Plaster">Masonry & Plaster</option>
                    <option value="Waterproofing">Waterproofing</option>
                    <option value="Finishes">Finishes & Flooring</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Scope Description</label>
                <textarea
                  rows={2}
                  required
                  placeholder="M30 Ready Mix Concrete including shuttering and reinforcement..."
                  value={boqForm.description}
                  onChange={(e) => setBoqForm({ ...boqForm, description: e.target.value })}
                  className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Est. Quantity</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={boqForm.estimated_qty}
                    onChange={(e) => setBoqForm({ ...boqForm, estimated_qty: Number(e.target.value) })}
                    className="w-full mt-1 px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Unit</label>
                  <select
                    value={boqForm.unit}
                    onChange={(e) => setBoqForm({ ...boqForm, unit: e.target.value })}
                    className="w-full mt-1 px-2.5 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none"
                  >
                    <option value="cum">cum</option>
                    <option value="sqm">sqm</option>
                    <option value="rft">rft</option>
                    <option value="ton">ton</option>
                    <option value="nos">nos</option>
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Rate (₹)</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={boqForm.rate}
                    onChange={(e) => setBoqForm({ ...boqForm, rate: Number(e.target.value) })}
                    className="w-full mt-1 px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] focus:outline-none"
                  />
                </div>
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-[#A78D78]/20">
                <button
                  type="button"
                  onClick={() => setIsBoqModalOpen(false)}
                  className="px-4 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#355E58] hover:bg-[#FAF8F5] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={boqSaving}
                  className="px-5 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50"
                >
                  {boqSaving && <Loader2 className="w-4 h-4 animate-spin text-[#72B0AB]" />}
                  <span>Save Item</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* UPDATE EXECUTED QUANTITY MODAL */}
      {isUpdateQtyOpen && selectedBoqItem && (
        <div className="fixed inset-0 z-50 bg-[#053229]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#A78D78]/30 rounded-3xl w-full max-w-sm p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#A78D78]/20 pb-3">
              <div>
                <span className="text-[10px] font-mono font-bold text-[#355E58]">{selectedBoqItem.item_code}</span>
                <h3 className="font-bold text-[#053229] text-sm">Update Executed Quantity</h3>
              </div>
              <button onClick={() => setIsUpdateQtyOpen(false)} className="text-[#355E58] hover:text-[#053229]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUpdateExecutedQty} className="space-y-4">
              <div className="bg-[#FAF8F5] p-3 rounded-xl border border-[#A78D78]/20 text-xs space-y-1">
                <div className="text-[#355E58]">{selectedBoqItem.description}</div>
                <div className="font-mono text-[#053229] font-bold">
                  Estimated: {selectedBoqItem.estimated_qty} {selectedBoqItem.unit}
                </div>
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                  Cumulative Executed Quantity ({selectedBoqItem.unit})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  required
                  value={newExecutedQty}
                  onChange={(e) => setNewExecutedQty(Number(e.target.value))}
                  className="w-full mt-1 px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-base font-bold text-[#053229] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#A78D78]/20">
                <button
                  type="button"
                  onClick={() => setIsUpdateQtyOpen(false)}
                  className="px-4 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#355E58] hover:bg-[#FAF8F5] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={qtyUpdating}
                  className="px-5 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50"
                >
                  {qtyUpdating && <Loader2 className="w-4 h-4 animate-spin text-[#72B0AB]" />}
                  <span>Commit Progress</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* SURVEY ARCHIVE MODAL */}
      {isSurveyModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#053229]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#A78D78]/30 rounded-3xl w-full max-w-lg p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#A78D78]/20 pb-3">
              <h3 className="font-bold text-[#053229] text-base">Archive Land / Geotechnical Survey</h3>
              <button onClick={() => setIsSurveyModalOpen(false)} className="text-[#355E58] hover:text-[#053229]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSurveySubmit} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Assign Project</label>
                  <select
                    value={surveyForm.project_id || projects[0]?.id || ''}
                    onChange={(e) => setSurveyForm({ ...surveyForm, project_id: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] bg-white focus:outline-none"
                  >
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>{p.project_code} • {p.project_name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Survey Type</label>
                  <select
                    value={surveyForm.survey_type}
                    onChange={(e) => setSurveyForm({ ...surveyForm, survey_type: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none"
                  >
                    <option value="topographic">Topographic Total Station</option>
                    <option value="boundary_benchmark">Boundary & Cadastral Demarcation</option>
                    <option value="soil_strata">Geotechnical / Soil Strata Report</option>
                    <option value="as_built">As-Built Execution Survey</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Surveyor / Agency Name</label>
                  <input
                    type="text"
                    required
                    placeholder="GeoTech Infra Labs Pvt Ltd"
                    value={surveyForm.surveyor_agency}
                    onChange={(e) => setSurveyForm({ ...surveyForm, surveyor_agency: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Benchmark Datum</label>
                  <input
                    type="text"
                    placeholder="+100.000m MSL or GTS Benchmark"
                    value={surveyForm.benchmark_datum}
                    onChange={(e) => setSurveyForm({ ...surveyForm, benchmark_datum: e.target.value })}
                    className="w-full mt-1 px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Date Conducted</label>
                <input
                  type="date"
                  required
                  value={surveyForm.conducted_at}
                  onChange={(e) => setSurveyForm({ ...surveyForm, conducted_at: e.target.value })}
                  className="w-full mt-1 px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs text-[#053229] focus:outline-none"
                />
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Survey Sheet / Report (PDF, DWG, Image)</label>
                <input
                  type="file"
                  required
                  accept=".pdf,image/*,.dwg"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) setSurveyFile(e.target.files[0]);
                  }}
                  className="w-full mt-1 text-xs text-[#355E58] file:mr-3 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-[#053229] file:text-[#E1D4C2] cursor-pointer"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-[#A78D78]/20">
                <button
                  type="button"
                  onClick={() => setIsSurveyModalOpen(false)}
                  className="px-4 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#355E58] hover:bg-[#FAF8F5] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={surveyUploading}
                  className="px-5 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50"
                >
                  {surveyUploading && <Loader2 className="w-4 h-4 animate-spin text-[#72B0AB]" />}
                  <span>Upload & Archive</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Cross-Departmental Project Notes Modal */}
      <ProjectNotesModal
        isOpen={notesModalOpen}
        onClose={() => setNotesModalOpen(false)}
        project={selectedNotesProject}
        currentDepartment="site_engineering"
      />

      <DailyTasksModal
        isOpen={isDailyTasksOpen}
        onClose={() => setIsDailyTasksOpen(false)}
        userName={user?.full_name || 'Site Engineer'}
        department="site_engineering"
        userId={user?.id || ''}
      />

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