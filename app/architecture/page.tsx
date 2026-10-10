'use client';

import React, { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';
import { studioToast } from '@/lib/toast';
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
  AlertCircle
} from 'lucide-react';

interface Project {
  id: string;
  project_code: string;
  project_name: string;
  client_name: string;
  current_stage: string;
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
  closed_at?: string;
}

export default function ArchitectureStudioMaster() {
  const { user } = useAuth();
  const supabase = createClient();

  const [projects, setProjects] = useState<Project[]>([]);
  const [drawings, setDrawings] = useState<Drawing[]>([]);
  const [concepts, setConcepts] = useState<ConceptBoard[]>([]);
  const [snags, setSnags] = useState<SnagItem[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>('all');
  const [activeTab, setActiveTab] = useState<'gfc' | 'concepts' | 'snags'>('gfc');
  const [loading, setLoading] = useState(true);

  // GFC Modal State
  const [isGfcModalOpen, setIsGfcModalOpen] = useState(false);
  const [gfcUploading, setGfcUploading] = useState(false);
  const [gfcFile, setGfcFile] = useState<File | null>(null);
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
  const [conceptForm, setConceptForm] = useState({
    project_id: '',
    concept_title: '',
    narrative_description: '',
    revision_round: 1,
    status: 'internal_draft' as const,
  });

  useEffect(() => {
    loadAllStudioData();
  }, []);

  async function loadAllStudioData() {
    setLoading(true);

    const [projectsRes, drawingsRes, conceptsRes, snagsRes] = await Promise.all([
      supabase.from('projects').select('id, project_code, project_name, client_name, current_stage').order('created_at', { ascending: false }),
      supabase.from('architectural_drawings').select('*').order('created_at', { ascending: false }),
      supabase.from('design_concepts').select('*').order('created_at', { ascending: false }),
      supabase.from('snag_items').select('*').order('created_at', { ascending: false }),
    ]);

    if (projectsRes.data) {
      const projData = projectsRes.data as Project[];
      setProjects(projData);
      if (projData.length > 0 && !gfcForm.project_id) {
        setGfcForm((prev) => ({ ...prev, project_id: projData[0].id }));
        setConceptForm((prev) => ({ ...prev, project_id: projData[0].id }));
      }
    }
    if (drawingsRes.data) setDrawings(drawingsRes.data as Drawing[]);
    if (conceptsRes.data) setConcepts(conceptsRes.data as ConceptBoard[]);
    if (snagsRes.data) setSnags(snagsRes.data as SnagItem[]);

    setLoading(false);
  }

  // --- GFC UPLOAD ---
  const handleGfcSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gfcFile || !gfcForm.project_id) return;
    setGfcUploading(true);

    try {
      const sanitized = gfcFile.name.replace(/[^a-zA-Z0-9.-]/g, '_');
      const filePath = `${gfcForm.project_id}/${Date.now()}_${sanitized}`;

      const { error: storageErr } = await supabase.storage.from('gfc-drawings').upload(filePath, gfcFile);
      if (storageErr) throw storageErr;

      const { data: pubData } = supabase.storage.from('gfc-drawings').getPublicUrl(filePath);

      const { error: insertErr } = await supabase.from('architectural_drawings').insert({
        project_id: gfcForm.project_id,
        drawing_code: gfcForm.drawing_code.trim(),
        drawing_title: gfcForm.drawing_title.trim(),
        drawing_type: gfcForm.drawing_type,
        version: gfcForm.version.trim(),
        status: gfcForm.status,
        file_url: pubData.publicUrl,
      });

      if (insertErr) throw insertErr;

      studioToast.success('Sheet Released', `Issued ${gfcForm.drawing_code} to site register.`);
      setIsGfcModalOpen(false);
      setGfcFile(null);
      loadAllStudioData();
    } catch (err: unknown) {
      studioToast.error('Release Failed', err instanceof Error ? err.message : 'Upload error');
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
      const sanitized = conceptFile.name.replace(/[^a-zA-Z0-9.-]/g, '_');
      const filePath = `concepts/${conceptForm.project_id}/${Date.now()}_${sanitized}`;

      const { error: storageErr } = await supabase.storage.from('design-renders').upload(filePath, conceptFile);
      if (storageErr) throw storageErr;

      const { data: pubData } = supabase.storage.from('design-renders').getPublicUrl(filePath);

      const { error: insertErr } = await supabase.from('design_concepts').insert({
        project_id: conceptForm.project_id,
        concept_title: conceptForm.concept_title.trim(),
        narrative_description: conceptForm.narrative_description.trim() || null,
        board_url: pubData.publicUrl,
        revision_round: Number(conceptForm.revision_round),
        status: conceptForm.status,
        uploaded_by: user?.id,
      });

      if (insertErr) throw insertErr;

      studioToast.success('Concept Saved', `Moodboard added for client review.`);
      setIsConceptModalOpen(false);
      setConceptFile(null);
      loadAllStudioData();
    } catch (err: unknown) {
      studioToast.error('Upload Failed', err instanceof Error ? err.message : 'Upload error');
    } finally {
      setConceptUploading(false);
    }
  };

  // --- CLOSE SNAG (ARCHITECTURAL CLEARANCE) ---
  const handleVerifySnag = async (snagId: string) => {
    try {
      const { error } = await supabase
        .from('snag_items')
        .update({
          status: 'arch_verified_closed',
          verified_by: user?.id || null,
          closed_at: new Date().toISOString(),
        })
        .eq('id', snagId);

      if (error) {
        throw error;
      }

      studioToast.success('Snag Verified & Closed', 'Defect verified on-site and closed out.');

      setSnags((prev) =>
        prev.map((s) => (s.id === snagId ? { ...s, status: 'arch_verified_closed', closed_at: new Date().toISOString() } : s))
      );
    } catch (err: unknown) {
      console.error('Snag verification error:', err);
      studioToast.error('Closeout Failed', err instanceof Error ? err.message : 'Could not close snag.');
    }
  };

  const filteredDrawings = selectedProjectId === 'all'
    ? drawings
    : drawings.filter((d) => d.project_id === selectedProjectId);

  const filteredConcepts = selectedProjectId === 'all'
    ? concepts
    : concepts.filter((c) => c.project_id === selectedProjectId);

  const filteredSnags = selectedProjectId === 'all'
    ? snags
    : snags.filter((s) => s.project_id === selectedProjectId);

  const pendingSnags = filteredSnags.filter((s) => s.status !== 'arch_verified_closed');

  return (
    <div className="min-h-screen bg-[#F7F6F2] p-4 md:p-6 space-y-6 font-sans">
      
      {/* Studio Header */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-zinc-900 text-white rounded-xl shadow-md">
            <Compass className="w-8 h-8 text-emerald-400" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-zinc-950 tracking-tight">Architecture Command Studio</h1>
            <p className="text-xs text-zinc-500 mt-0.5">
              GFC Technical Drawing Sets, Creative Concept Boards & Field Snag Verifications
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start md:self-auto">
          {activeTab === 'gfc' && (
            <button
              onClick={() => setIsGfcModalOpen(true)}
              className="px-4 py-2 bg-zinc-900 hover:bg-black text-white rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-xs cursor-pointer"
            >
              <Upload className="w-4 h-4 text-emerald-400" /> Issue GFC Sheet
            </button>
          )}

          {activeTab === 'concepts' && (
            <button
              onClick={() => setIsConceptModalOpen(true)}
              className="px-4 py-2 bg-zinc-900 hover:bg-black text-white rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-xs cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-emerald-400" /> Upload Concept Board
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-zinc-200 pb-3">
        <button
          onClick={() => setActiveTab('gfc')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
            activeTab === 'gfc'
              ? 'bg-zinc-900 text-white shadow-xs'
              : 'bg-white border border-zinc-200 text-zinc-600 hover:bg-zinc-50'
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          <span>GFC Technical Register ({drawings.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('concepts')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
            activeTab === 'concepts'
              ? 'bg-zinc-900 text-white shadow-xs'
              : 'bg-white border border-zinc-200 text-zinc-600 hover:bg-zinc-50'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Design Concept Boards ({concepts.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('snags')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
            activeTab === 'snags'
              ? 'bg-zinc-900 text-white shadow-xs'
              : 'bg-white border border-zinc-200 text-zinc-600 hover:bg-zinc-50'
          }`}
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>Snag Verification Queue ({pendingSnags.length})</span>
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-24 text-zinc-400 text-xs font-mono">
          <Clock className="w-5 h-5 animate-spin mr-2" /> Synchronizing Studio Workspaces...
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Projects Sidebar */}
          <div className="lg:col-span-3 space-y-3">
            <h2 className="text-xs font-bold text-zinc-950 uppercase tracking-wider flex items-center gap-2">
              <Building className="w-4 h-4 text-zinc-700" /> Active Commissions
            </h2>

            <button
              onClick={() => setSelectedProjectId('all')}
              className={`w-full text-left p-3 rounded-xl border text-xs transition-all cursor-pointer ${
                selectedProjectId === 'all'
                  ? 'bg-zinc-900 text-white border-zinc-900 shadow-xs'
                  : 'bg-white text-zinc-800 border-zinc-200 hover:bg-zinc-50'
              }`}
            >
              <div className="font-bold">All Projects</div>
              <div className={selectedProjectId === 'all' ? 'text-zinc-300 text-[11px]' : 'text-zinc-400 text-[11px]'}>
                Studio-wide view
              </div>
            </button>

            {projects.map((p) => (
              <div
                key={p.id}
                onClick={() => setSelectedProjectId(p.id)}
                className={`p-3 rounded-xl border cursor-pointer transition-all ${
                  selectedProjectId === p.id
                    ? 'bg-white border-zinc-900 shadow-sm ring-1 ring-zinc-900'
                    : 'bg-white border-zinc-200 hover:border-zinc-300'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[10px] font-bold text-zinc-500 bg-zinc-100 px-1.5 py-0.5 rounded">
                    {p.project_code}
                  </span>
                  <span className="font-bold text-zinc-950 text-xs truncate">{p.project_name}</span>
                </div>
                <p className="text-[11px] text-zinc-500 mt-1 truncate">{p.client_name}</p>
              </div>
            ))}
          </div>

          {/* Main Workspace */}
          <div className="lg:col-span-9 bg-white border border-zinc-200 rounded-2xl p-5 shadow-xs space-y-4">
            
            {/* GFC TAB */}
            {activeTab === 'gfc' && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-zinc-100 text-zinc-400 font-semibold uppercase text-[10px]">
                      <th className="pb-3">Code</th>
                      <th className="pb-3">Title</th>
                      <th className="pb-3">Type</th>
                      <th className="pb-3">Version</th>
                      <th className="pb-3">Status</th>
                      <th className="pb-3 text-right">PDF File</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {filteredDrawings.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-12 text-center text-xs text-zinc-400">
                          No architectural drawings logged for this selection.
                        </td>
                      </tr>
                    ) : (
                      filteredDrawings.map((dwg) => (
                        <tr key={dwg.id} className="hover:bg-zinc-50/70 transition-colors">
                          <td className="py-3 font-mono font-bold text-zinc-900">{dwg.drawing_code}</td>
                          <td className="py-3 font-semibold text-zinc-800">{dwg.drawing_title}</td>
                          <td className="py-3 uppercase text-[10px] text-zinc-500">{dwg.drawing_type}</td>
                          <td className="py-3 font-mono font-bold text-zinc-600">{dwg.version}</td>
                          <td className="py-3">
                            <span className="px-2 py-0.5 rounded text-[9px] font-bold uppercase bg-emerald-50 text-emerald-700 border border-emerald-200">
                              {dwg.status.replace('_', ' ')}
                            </span>
                          </td>
                          <td className="py-3 text-right">
                            <a
                              href={dwg.file_url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-zinc-700 hover:text-black font-semibold text-[11px]"
                            >
                              <Download className="w-3.5 h-3.5" /> Sheet
                            </a>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* CONCEPTS TAB */}
            {activeTab === 'concepts' && (
              <div className="space-y-4">
                {filteredConcepts.length === 0 ? (
                  <div className="py-16 text-center text-xs text-zinc-400 border border-dashed border-zinc-200 rounded-xl">
                    No concept boards or moodboards uploaded for this selection.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {filteredConcepts.map((c) => (
                      <div key={c.id} className="border border-zinc-200 rounded-2xl overflow-hidden shadow-xs flex flex-col justify-between">
                        <div>
                          <div className="aspect-video bg-zinc-100 border-b border-zinc-100 overflow-hidden">
                            <img src={c.board_url} alt={c.concept_title} className="w-full h-full object-cover" />
                          </div>
                          <div className="p-4 space-y-1">
                            <div className="flex items-center justify-between">
                              <h3 className="font-bold text-zinc-950 text-sm">{c.concept_title}</h3>
                              <span className="text-[10px] font-mono font-bold bg-zinc-100 px-1.5 py-0.5 rounded">
                                Rev {c.revision_round}
                              </span>
                            </div>
                            {c.narrative_description && (
                              <p className="text-xs text-zinc-500 line-clamp-2">{c.narrative_description}</p>
                            )}
                          </div>
                        </div>

                        <div className="p-4 pt-0 flex items-center justify-between">
                          <span className="px-2 py-0.5 rounded text-[9px] font-bold uppercase bg-blue-50 text-blue-700 border border-blue-200">
                            {c.status.replace('_', ' ')}
                          </span>
                          <a
                            href={c.board_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-bold text-zinc-800 hover:underline"
                          >
                            <Download className="w-3.5 h-3.5" /> Full Board
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* SNAGS TAB (CLEANS CLOSED ITEMS INSTANTLY) */}
            {activeTab === 'snags' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between text-xs text-zinc-500 pb-2 border-b border-zinc-100">
                  <span className="font-semibold">
                    Showing defects requiring architectural sign-off ({pendingSnags.length} Pending)
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-zinc-100 text-zinc-400 font-semibold uppercase text-[10px]">
                        <th className="pb-3">Location</th>
                        <th className="pb-3">Trade</th>
                        <th className="pb-3">Defect Description</th>
                        <th className="pb-3">Severity</th>
                        <th className="pb-3">Status</th>
                        <th className="pb-3 text-right">Architect Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {pendingSnags.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-12 text-center text-xs text-emerald-700 font-semibold">
                            ✓ All field snags verified and closed out. No pending defects in this queue.
                          </td>
                        </tr>
                      ) : (
                        pendingSnags.map((snag) => (
                          <tr key={snag.id} className="hover:bg-zinc-50/70 transition-colors">
                            <td className="py-3 font-bold text-zinc-900">{snag.location_room}</td>
                            <td className="py-3 uppercase text-[10px] text-zinc-500">{snag.trade_category}</td>
                            <td className="py-3 text-zinc-700 max-w-xs">{snag.description}</td>
                            <td className="py-3 uppercase font-mono text-[10px]">{snag.severity}</td>
                            <td className="py-3">
                              <span className="px-2 py-0.5 rounded text-[9px] font-bold uppercase bg-amber-50 text-amber-700 border border-amber-200">
                                {snag.status.replace(/_/g, ' ')}
                              </span>
                            </td>
                            <td className="py-3 text-right">
                              <button
                                onClick={() => handleVerifySnag(snag.id)}
                                className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-all shadow-xs cursor-pointer"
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
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-zinc-200 rounded-3xl w-full max-w-lg p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
              <h3 className="font-bold text-zinc-950 text-base">Issue GFC Technical Drawing Sheet</h3>
              <button onClick={() => setIsGfcModalOpen(false)} className="text-zinc-400 hover:text-zinc-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleGfcSubmit} className="space-y-3.5">
              <div>
                <label className="text-[11px] font-bold text-zinc-700 uppercase block mb-1">Project</label>
                <select
                  value={gfcForm.project_id}
                  onChange={(e) => setGfcForm({ ...gfcForm, project_id: e.target.value })}
                  className="w-full px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl text-xs font-semibold text-zinc-900 focus:outline-none"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>{p.project_code} • {p.project_name}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-zinc-700 uppercase block mb-1">Drawing Code</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. ARCH-WD-101"
                    value={gfcForm.drawing_code}
                    onChange={(e) => setGfcForm({ ...gfcForm, drawing_code: e.target.value })}
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs font-semibold text-zinc-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-zinc-700 uppercase block mb-1">Revision</label>
                  <input
                    type="text"
                    required
                    value={gfcForm.version}
                    onChange={(e) => setGfcForm({ ...gfcForm, version: e.target.value })}
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs font-semibold text-zinc-900 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold text-zinc-700 uppercase block mb-1">Sheet Title</label>
                <input
                  type="text"
                  required
                  placeholder="Master Bedroom Joinery & Wardrobe Details"
                  value={gfcForm.drawing_title}
                  onChange={(e) => setGfcForm({ ...gfcForm, drawing_title: e.target.value })}
                  className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs font-semibold text-zinc-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-zinc-700 uppercase block mb-1">Drawing Sheet (PDF)</label>
                <input
                  type="file"
                  required
                  accept=".pdf,application/pdf"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) setGfcFile(e.target.files[0]);
                  }}
                  className="w-full text-xs text-zinc-600 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-zinc-900 file:text-white cursor-pointer"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-zinc-100">
                <button
                  type="button"
                  onClick={() => setIsGfcModalOpen(false)}
                  className="px-4 py-2 border border-zinc-200 rounded-xl text-xs font-bold text-zinc-700 hover:bg-zinc-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={gfcUploading}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50"
                >
                  {gfcUploading && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Release Drawing</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CONCEPT MODAL */}
      {isConceptModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-zinc-200 rounded-3xl w-full max-w-lg p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
              <h3 className="font-bold text-zinc-950 text-base">Upload Design Concept Board</h3>
              <button onClick={() => setIsConceptModalOpen(false)} className="text-zinc-400 hover:text-zinc-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConceptSubmit} className="space-y-3.5">
              <div>
                <label className="text-[11px] font-bold text-zinc-700 uppercase block mb-1">Project</label>
                <select
                  value={conceptForm.project_id}
                  onChange={(e) => setConceptForm({ ...conceptForm, project_id: e.target.value })}
                  className="w-full px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl text-xs font-semibold text-zinc-900 focus:outline-none"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>{p.project_code} • {p.project_name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[11px] font-bold text-zinc-700 uppercase block mb-1">Concept Title</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Minimalist Wabi-Sabi Living Lounge"
                  value={conceptForm.concept_title}
                  onChange={(e) => setConceptForm({ ...conceptForm, concept_title: e.target.value })}
                  className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs font-semibold text-zinc-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-zinc-700 uppercase block mb-1">Design Narrative</label>
                <textarea
                  rows={3}
                  placeholder="Materiality palette based on lime plaster, raw oak, and soft diffuse ambient lighting..."
                  value={conceptForm.narrative_description}
                  onChange={(e) => setConceptForm({ ...conceptForm, narrative_description: e.target.value })}
                  className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs font-semibold text-zinc-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-zinc-700 uppercase block mb-1">Concept Artwork / Moodboard</label>
                <input
                  type="file"
                  required
                  accept="image/*"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) setConceptFile(e.target.files[0]);
                  }}
                  className="w-full text-xs text-zinc-600 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-zinc-900 file:text-white cursor-pointer"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-zinc-100">
                <button
                  type="button"
                  onClick={() => setIsConceptModalOpen(false)}
                  className="px-4 py-2 border border-zinc-200 rounded-xl text-xs font-bold text-zinc-700 hover:bg-zinc-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={conceptUploading}
                  className="px-5 py-2 bg-zinc-900 hover:bg-black text-white rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50"
                >
                  {conceptUploading && <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />}
                  <span>Save Concept Board</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}