'use client';

import React, { useState, useMemo, useEffect } from 'react';
import {
  X,
  Building2,
  Briefcase,
  Search,
  ChevronRight,
  Palette
} from 'lucide-react';
import { PipelineProjectData } from './ProjectDetailsModal';
import {
  PROJECT_HIGHLIGHT_THEMES,
  PROJECT_HIGHLIGHTS_EVENT,
  ProjectHighlightMap,
  ProjectHighlightThemeId,
  getHighlightTheme,
  getProjectHighlights,
  setCompanyProjectsHighlight,
  setProjectHighlight,
} from '@/lib/projectHighlights';
import { studioToast } from '@/lib/toast';

interface CompanyProjectsModalProps {
  companyName: string;
  allProjects: PipelineProjectData[];
  isOpen: boolean;
  onClose: () => void;
  onSelectProject: (project: PipelineProjectData) => void;
}

export default function CompanyProjectsModal({
  companyName,
  allProjects,
  isOpen,
  onClose,
  onSelectProject,
}: CompanyProjectsModalProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [highlights, setHighlights] = useState<ProjectHighlightMap>({});

  // Sync highlight colors whenever modal opens or changes happen globally
  useEffect(() => {
    const refreshHighlights = () => setHighlights(getProjectHighlights());
    refreshHighlights();
    window.addEventListener(PROJECT_HIGHLIGHTS_EVENT, refreshHighlights);
    return () => window.removeEventListener(PROJECT_HIGHLIGHTS_EVENT, refreshHighlights);
  }, [isOpen]);

  // Close on ESC key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Reset search when modal opens or company changes
  useEffect(() => {
    if (isOpen) {
      setSearchTerm('');
    }
  }, [isOpen, companyName]);

  const normalizedCompanyName = companyName.trim().toLowerCase();

  // Filter all projects for this company
  const companyProjects = useMemo(() => {
    if (!normalizedCompanyName) return [];
    return allProjects.filter((p) => {
      const pComp = (p.company_name || '').trim().toLowerCase();
      return pComp === normalizedCompanyName || (normalizedCompanyName.length > 2 && pComp.includes(normalizedCompanyName));
    });
  }, [allProjects, normalizedCompanyName]);

  // Filtered by in-modal search
  const filteredList = useMemo(() => {
    if (!searchTerm.trim()) return companyProjects;
    const term = searchTerm.toLowerCase();
    return companyProjects.filter(
      (p) =>
        (p.project_name || '').toLowerCase().includes(term) ||
        (p.typology || '').toLowerCase().includes(term) ||
        (p.status || '').toLowerCase().includes(term) ||
        (p.priority || '').toLowerCase().includes(term) ||
        (p.project_owner || '').toLowerCase().includes(term)
    );
  }, [companyProjects, searchTerm]);

  // Statistics
  const totalValue = useMemo(() => {
    return companyProjects.reduce((sum, p) => sum + (Number(p.ticket_size) || 0), 0);
  }, [companyProjects]);

  const wipCount = useMemo(() => {
    return companyProjects.filter((p) => (p.status || '').toLowerCase() === 'wip').length;
  }, [companyProjects]);

  const leadCount = useMemo(() => {
    return companyProjects.filter((p) => (p.status || '').toLowerCase() === 'lead').length;
  }, [companyProjects]);

  const handleHighlightAllCompany = (themeId: ProjectHighlightThemeId) => {
    const ids = companyProjects.map((p) => p.id);
    if (ids.length === 0) return;
    const nextMap = setCompanyProjectsHighlight(ids, themeId);
    setHighlights({ ...nextMap });
    const theme = getHighlightTheme(themeId);
    studioToast.success(
      themeId === 'none' ? 'Company Highlights Cleared' : `Company Theme: ${theme.label}`,
      `Updated ${ids.length} project${ids.length > 1 ? 's' : ''} under ${companyName}.`
    );
  };

  const handleHighlightSingleProject = (
    e: React.MouseEvent,
    prj: PipelineProjectData,
    themeId: ProjectHighlightThemeId
  ) => {
    e.stopPropagation();
    const nextMap = setProjectHighlight(prj.id, themeId);
    setHighlights({ ...nextMap });
  };

  if (!isOpen) return null;

  const formatINR = (val: number) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(val || 0);
  };

  const getStatusStyle = (status: string) => {
    switch ((status || '').toLowerCase()) {
      case 'wip':
        return 'bg-emerald-500/15 text-emerald-800 border-emerald-500/30';
      case 'lead':
        return 'bg-blue-500/15 text-blue-800 border-blue-500/30';
      case 'enq':
        return 'bg-amber-500/15 text-amber-800 border-amber-500/30';
      case 'completed':
        return 'bg-teal-500/15 text-teal-800 border-teal-500/30';
      case 'shelfed':
        return 'bg-zinc-500/15 text-zinc-700 border-zinc-400';
      default:
        return 'bg-zinc-100 text-zinc-800 border-zinc-300';
    }
  };

  const getPriorityStyle = (priority: string) => {
    switch ((priority || '').toLowerCase()) {
      case 'critical':
        return 'bg-red-500/15 text-red-800 border-red-500/30';
      case 'urgent':
        return 'bg-amber-500/15 text-amber-800 border-amber-500/30';
      case 'important':
        return 'bg-indigo-500/15 text-indigo-800 border-indigo-500/30';
      default:
        return 'bg-zinc-100 text-zinc-600 border-zinc-200';
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-[#053229]/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 md:p-8 animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-[#FAF8F5] border border-[#A78D78]/30 rounded-3xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150 text-[#053229]"
      >
        {/* =========================================================
            HEADER BAR
        ========================================================= */}
        <div className="bg-[#053229] text-[#E1D4C2] px-6 py-4.5 border-b border-[#A78D78]/30 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#72B0AB] text-[#053229] font-black flex items-center justify-center text-base shadow-sm shrink-0">
              <Building2 className="w-5 h-5 text-[#053229]" />
            </div>
            <div className="min-w-0">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#BCDDDC]">
                Corporate Portfolio Overview &bull; Archemist Studio OS
              </span>
              <h2 className="text-base sm:text-lg font-bold text-white truncate max-w-md">
                {companyName || 'Corporate Client Portfolio'}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-[#E1D4C2] transition-colors cursor-pointer"
            title="Close (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* =========================================================
            SUMMARY METRICS STRIP
        ========================================================= */}
        <div className="bg-white border-b border-[#A78D78]/20 px-6 py-3.5 grid grid-cols-2 sm:grid-cols-4 gap-3 shrink-0 text-center sm:text-left select-none">
          <div className="space-y-0.5">
            <span className="text-[10px] font-mono font-bold uppercase text-[#355E58]">
              Total Commissions
            </span>
            <div className="text-base font-extrabold text-[#053229]">
              {companyProjects.length}
            </div>
          </div>

          <div className="space-y-0.5">
            <span className="text-[10px] font-mono font-bold uppercase text-[#355E58]">
              Active Execution (WIP)
            </span>
            <div className="text-base font-extrabold text-emerald-800">
              {wipCount}
            </div>
          </div>

          <div className="space-y-0.5">
            <span className="text-[10px] font-mono font-bold uppercase text-[#355E58]">
              Leads / Proposals
            </span>
            <div className="text-base font-extrabold text-blue-800">
              {leadCount}
            </div>
          </div>

          <div className="space-y-0.5">
            <span className="text-[10px] font-mono font-bold uppercase text-[#355E58]">
              Portfolio Valuation
            </span>
            <div className="text-base font-extrabold text-emerald-700 font-mono">
              {formatINR(totalValue)}
            </div>
          </div>
        </div>

        {/* =========================================================
            SEARCH BAR & COMPANY HIGHLIGHT THEME BAR
        ========================================================= */}
        <div className="bg-[#FAF8F5] px-6 py-3 border-b border-[#A78D78]/15 space-y-2.5 shrink-0">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Filter company commissions..."
                className="w-full pl-8 pr-3 py-1.5 bg-white border border-[#A78D78]/30 rounded-xl text-xs text-[#053229] focus:outline-none focus:ring-1 focus:ring-[#053229] placeholder:text-zinc-400 shadow-2xs"
              />
            </div>

            <span className="text-[11px] text-[#355E58] font-mono hidden sm:inline">
              Click any commission to open full project details
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 flex-wrap pt-1 border-t border-[#A78D78]/10">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#355E58] flex items-center gap-1.5">
              <Palette className="w-3.5 h-3.5 text-[#053229]" />
              Highlight All Company Commissions:
            </span>
            <div className="flex items-center gap-1.5 flex-wrap">
              {PROJECT_HIGHLIGHT_THEMES.map((theme) => (
                <button
                  key={theme.id}
                  type="button"
                  onClick={() => handleHighlightAllCompany(theme.id)}
                  title={`Apply ${theme.label} highlight to all ${companyProjects.length} company commissions`}
                  className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border border-[#A78D78]/30 bg-white hover:border-[#053229] text-[#053229] transition-all cursor-pointer"
                  style={theme.id !== 'none' ? { backgroundColor: theme.rowBgHex } : undefined}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full border border-black/15 shrink-0"
                    style={{ backgroundColor: theme.swatchHex }}
                  />
                  <span>{theme.id === 'none' ? 'Clear' : theme.label.replace('Pastel ', '')}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* =========================================================
            PROJECT LIST CARDS
        ========================================================= */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3">
          {filteredList.length === 0 ? (
            <div className="text-center py-12 space-y-2">
              <Briefcase className="w-8 h-8 text-zinc-300 mx-auto" />
              <p className="text-xs font-semibold text-zinc-500">
                {searchTerm
                  ? `No commissions matched "${searchTerm}"`
                  : `No projects found registered under "${companyName}".`}
              </p>
            </div>
          ) : (
            filteredList.map((prj) => {
              const prjThemeId = highlights[String(prj.id)] || 'none';
              const prjTheme = getHighlightTheme(prjThemeId);
              return (
              <div
                key={prj.id}
                onClick={() => {
                  onSelectProject(prj);
                }}
                style={
                  prjThemeId !== 'none'
                    ? {
                        backgroundColor: prjTheme.rowBgHex,
                        borderLeftWidth: '4px',
                        borderLeftColor: prjTheme.accentHex,
                      }
                    : undefined
                }
                className="group bg-white hover:bg-[#FAF8F5] border border-[#A78D78]/25 hover:border-[#053229]/40 rounded-2xl p-4 transition-all duration-150 shadow-2xs hover:shadow-md cursor-pointer flex items-center justify-between gap-4"
              >
                <div className="min-w-0 space-y-1.5 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${getStatusStyle(
                        prj.status
                      )}`}
                    >
                      {prj.status || 'UNASSIGNED'}
                    </span>

                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider border ${getPriorityStyle(
                        prj.priority
                      )}`}
                    >
                      {prj.priority || 'NORMAL'}
                    </span>

                    {prj.typology && (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-zinc-100 text-zinc-700">
                        {prj.typology}
                      </span>
                    )}

                    {/* Per-project quick highlight swatches */}
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 ml-1 px-1.5 py-0.5 rounded-full bg-white/80 border border-[#A78D78]/25"
                      title="Highlight this project in Master Commission Matrix"
                    >
                      {PROJECT_HIGHLIGHT_THEMES.map((theme) => {
                        const isPicked = prjThemeId === theme.id;
                        return (
                          <button
                            key={theme.id}
                            type="button"
                            onClick={(e) => handleHighlightSingleProject(e, prj, theme.id)}
                            title={theme.id === 'none' ? 'Clear highlight' : theme.label}
                            className={`w-3.5 h-3.5 rounded-full border transition-transform cursor-pointer ${
                              isPicked
                                ? 'ring-2 ring-[#053229] scale-110 border-[#053229]'
                                : 'border-black/20 hover:scale-110'
                            }`}
                            style={{ backgroundColor: theme.swatchHex }}
                          />
                        );
                      })}
                    </div>
                  </div>

                  <h3 className="font-bold text-sm text-[#053229] group-hover:text-emerald-950 transition-colors">
                    {prj.project_name || 'Untitled Commission'}
                  </h3>

                  <div className="flex items-center gap-3 text-xs text-[#355E58] flex-wrap">
                    {prj.project_owner && (
                      <span>
                        Lead: <strong className="text-[#053229] font-semibold">{prj.project_owner}</strong>
                      </span>
                    )}
                    {prj.team && (
                      <span>
                        Team: <span className="font-mono text-zinc-600">{prj.team}</span>
                      </span>
                    )}
                    {prj.referred_by && (
                      <span className="text-[11px] text-zinc-500">
                        Ref: {prj.referred_by}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0 text-right">
                  <div>
                    <span className="text-[10px] font-mono uppercase text-[#355E58] block">
                      Ticket Size
                    </span>
                    <strong className="text-sm font-mono font-bold text-[#053229]">
                      {formatINR(prj.ticket_size)}
                    </strong>
                  </div>

                  <div className="w-8 h-8 rounded-xl bg-[#053229]/5 group-hover:bg-[#053229] group-hover:text-[#E1D4C2] text-[#053229] flex items-center justify-center transition-all shadow-2xs">
                    <ChevronRight className="w-4 h-4" />
                  </div>
                </div>
              </div>
              );
            })
          )}
        </div>

        {/* =========================================================
            FOOTER BAR
        ========================================================= */}
        <div className="bg-white border-t border-[#A78D78]/20 px-6 py-3 flex items-center justify-between gap-4 shrink-0">
          <span className="text-[11px] font-mono text-[#355E58]">
            Showing {filteredList.length} of {companyProjects.length} commissions for {companyName}
          </span>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 border border-[#A78D78]/30 hover:bg-[#FAF8F5] text-[#053229] rounded-xl text-xs font-semibold transition-all cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
