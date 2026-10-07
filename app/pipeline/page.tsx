'use client';

import React, { useEffect, useState, useMemo } from 'react';
import { createClient } from '@/lib/supabaseClient';
import {
  Layers,
  Clock,
  ShieldAlert,
  ArrowRight,
  Filter,
  Search,
  Building,
  Briefcase,
  AlertCircle,
  ExternalLink
} from 'lucide-react';

/*
|--------------------------------------------------------------------------
| TYPES & INTERFACES
|--------------------------------------------------------------------------
*/

interface Project {
  id: string;
  project_code: string;
  project_name: string;
  client_name: string;
  total_budget: number;
  current_stage: string;
  priority?: string;
  created_at: string;
}

interface Blocker {
  id: string;
  title: string;
  priority: string;
  description: string;
  project_id: string;
  created_at: string;
}

export const PIPELINE_STAGES = [
  'STAGE_01_LEAD_INTAKE',
  'STAGE_02_SITE_MEASUREMENT',
  'STAGE_03_CONCEPT_DESIGN',
  'STAGE_04_3D_VISUALIZATION',
  'STAGE_05_WORKING_DRAWINGS',
  'STAGE_06_MATERIAL_SELECTION',
  'STAGE_07_BOQ_CALCULATION',
  'STAGE_08_CLIENT_SIGN_OFF',
  'STAGE_09_PROCUREMENT',
  'STAGE_10_VENDOR_ALLOCATION',
  'STAGE_11_SITE_EXECUTION',
  'STAGE_12_QUALITY_AUDIT',
  'STAGE_13_SNAGGING',
  'STAGE_14_DEEP_CLEANING',
  'STAGE_15_FINAL_HANDOVER',
  'STAGE_16_POST_OCCUPANCY',
] as const;

/*
|--------------------------------------------------------------------------
| PRIORITY COLOR MAPPING
|--------------------------------------------------------------------------
*/

const getPriorityStyle = (priority?: string) => {
  const normalized = priority?.toLowerCase();

  switch (normalized) {
    case 'critical':
      return {
        badge: 'bg-red-50 text-red-700 border-red-200',
        dot: 'bg-red-600',
        border: 'border-red-300',
        cardBg: 'bg-red-50/40 hover:bg-red-50/80',
        tag: 'CRITICAL',
      };
    case 'urgent':
      return {
        badge: 'bg-orange-50 text-orange-700 border-orange-200',
        dot: 'bg-orange-600',
        border: 'border-orange-300',
        cardBg: 'bg-orange-50/40 hover:bg-orange-50/80',
        tag: 'URGENT',
      };
    case 'important':
      return {
        badge: 'bg-green-50 text-green-700 border-green-200',
        dot: 'bg-green-600',
        border: 'border-green-300',
        cardBg: 'bg-green-50/40 hover:bg-green-50/80',
        tag: 'IMPORTANT',
      };
    default:
      return {
        badge: 'bg-gray-100 text-gray-600 border-gray-200',
        dot: 'bg-gray-400',
        border: 'border-gray-200',
        cardBg: 'bg-white hover:bg-gray-50',
        tag: 'OTHER',
      };
  }
};

export default function PipelinePage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [blockers, setBlockers] = useState<Blocker[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPriority, setSelectedPriority] = useState<string>('all');

  const supabase = createClient();

  useEffect(() => {
    async function fetchPipelineData() {
      setLoading(true);

      const [projectsRes, blockersRes] = await Promise.all([
        supabase.from('projects').select('*').order('created_at', { ascending: false }),
        supabase.from('blocker_alerts').select('*').order('created_at', { ascending: false }),
      ]);

      if (projectsRes.data) setProjects(projectsRes.data);
      if (blockersRes.data) setBlockers(blockersRes.data);

      setLoading(false);
    }

    fetchPipelineData();
  }, []);

  const formatStageName = (stage: string) => {
    return stage
      .replace('STAGE_', '')
      .replace(/_/g, ' ')
      .replace(/^\d+\s*/, '');
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(amount || 0);
  };

  // Filter Projects by Search and Priority
  const filteredProjects = useMemo(() => {
    return projects.filter((project) => {
      const matchesSearch =
        project.project_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        project.project_code.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (project.client_name && project.client_name.toLowerCase().includes(searchQuery.toLowerCase()));

      const matchesPriority =
        selectedPriority === 'all' ||
        (project.priority && project.priority.toLowerCase() === selectedPriority.toLowerCase());

      return matchesSearch && matchesPriority;
    });
  }, [projects, searchQuery, selectedPriority]);

  // Aggregate stats
  const totalPipelineValue = useMemo(() => {
    return projects.reduce((acc, p) => acc + (Number(p.total_budget) || 0), 0);
  }, [projects]);

  return (
    <div className="min-h-screen bg-[#F7F6F2] text-gray-900 p-4 md:p-6 space-y-6">

      {/* =========================================================
          HEADER & PORTFOLIO METRICS
      ========================================================= */}
      <div className="bg-white border border-gray-200 rounded-2xl p-6 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-gray-900 text-white rounded-xl shadow-md">
            <Layers className="w-8 h-8 text-emerald-400" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold text-gray-900 tracking-tight">16-Stage Relational Pipeline</h1>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold">
                Live Ops
              </span>
            </div>
            <p className="text-xs text-gray-500 mt-0.5">
              Macro Project Movement from Intake to Post-Occupancy
            </p>
          </div>
        </div>

        <div className="flex items-center gap-6 divide-x divide-gray-200 self-end lg:self-center">
          <div className="text-right pr-6">
            <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider">Active Pipeline</p>
            <p className="text-xl font-bold text-gray-900">{projects.length} Projects</p>
          </div>

          <div className="text-right pl-6">
            <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider">Total Committed Value</p>
            <p className="text-xl font-mono font-bold text-emerald-600">{formatCurrency(totalPipelineValue)}</p>
          </div>

          <div className="text-right pl-6">
            <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider">Active Blockers</p>
            <p className="text-xl font-bold text-red-600">{blockers.length}</p>
          </div>
        </div>
      </div>

      {/* =========================================================
          FILTER & CONTROL TOOLBAR
      ========================================================= */}
      <div className="flex flex-col md:flex-row items-center justify-between gap-4">
        {/* Search */}
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search code, project, or client..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2 bg-white border border-gray-200 rounded-xl text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-900 shadow-sm"
          />
        </div>

        {/* Priority Filter Chips */}
        <div className="flex items-center gap-2 overflow-x-auto w-full md:w-auto">
          <span className="text-xs font-semibold text-gray-400 flex items-center gap-1 mr-1">
            <Filter className="w-3.5 h-3.5" /> Priority:
          </span>
          {['all', 'critical', 'urgent', 'important', 'other'].map((p) => {
            const isActive = selectedPriority === p;
            return (
              <button
                key={p}
                onClick={() => setSelectedPriority(p)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-all whitespace-nowrap ${
                  isActive
                    ? 'bg-gray-900 text-white shadow-sm'
                    : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-100'
                }`}
              >
                {p}
              </button>
            );
          })}
        </div>
      </div>

      {/* =========================================================
          ACTIVE CRITICAL BLOCKERS STRIP
      ========================================================= */}
      {blockers.length > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 shadow-sm">
          <div className="flex items-center gap-2 mb-3 text-red-800 font-bold text-xs uppercase tracking-wider">
            <ShieldAlert className="w-4 h-4 text-red-600" />
            Active L1 Site Blockers Triggering Auto-Escalation
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {blockers.map((b) => {
              const style = getPriorityStyle(b.priority);
              return (
                <div key={b.id} className={`p-3 bg-white border ${style.border} rounded-lg shadow-xs text-xs space-y-1`}>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-gray-900 truncate">{b.title}</span>
                    <span className={`px-2 py-0.5 rounded text-[9px] font-bold uppercase ${style.badge}`}>
                      {b.priority}
                    </span>
                  </div>
                  <p className="text-gray-500 line-clamp-2 text-[11px] leading-relaxed">{b.description}</p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* =========================================================
          16-STAGE KANBAN CANVAS
      ========================================================= */}
      {loading ? (
        <div className="flex items-center justify-center py-24 text-gray-500 text-xs">
          <Clock className="w-5 h-5 animate-spin mr-2" />
          Synchronizing 16-Stage Architecture Pipeline...
        </div>
      ) : (
        <div className="overflow-x-auto pb-6">
          <div className="flex gap-4 min-w-[3400px]">
            {PIPELINE_STAGES.map((stageKey, idx) => {
              const stageNum = String(idx + 1).padStart(2, '0');
              const stageProjects = filteredProjects.filter((p) => p.current_stage === stageKey);
              const isLastStage = idx === PIPELINE_STAGES.length - 1;

              return (
                <div
                  key={stageKey}
                  className="w-80 shrink-0 bg-white border border-gray-200/90 rounded-2xl p-4 flex flex-col shadow-xs transition-all hover:border-gray-300"
                >
                  {/* Stage Top Bar */}
                  <div className="flex items-center justify-between pb-3 border-b border-gray-100 mb-3">
                    <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-gray-100 text-gray-600 border border-gray-200">
                      STAGE {stageNum}
                    </span>
                    <span className="text-xs font-bold text-gray-500 bg-gray-50 px-2 py-0.5 rounded-full border border-gray-200">
                      {stageProjects.length}
                    </span>
                  </div>

                  {/* Stage Title */}
                  <h3 className="text-xs font-bold text-gray-900 uppercase tracking-wider mb-4 h-8 flex items-center">
                    {formatStageName(stageKey)}
                  </h3>

                  {/* Projects in Stage */}
                  <div className="space-y-3 flex-1 min-h-[300px]">
                    {stageProjects.length === 0 ? (
                      <div className="h-full min-h-[200px] border border-dashed border-gray-200 rounded-xl flex items-center justify-center p-4 text-center text-xs text-gray-400">
                        No projects in this stage
                      </div>
                    ) : (
                      stageProjects.map((prj) => {
                        const style = getPriorityStyle(prj.priority);

                        return (
                          <div
                            key={prj.id}
                            className={`p-3.5 border ${style.border} ${style.cardBg} rounded-xl shadow-xs transition-all hover:shadow-md cursor-pointer`}
                          >
                            <div className="flex items-center justify-between mb-1.5">
                              <span className="font-mono text-[10px] text-gray-500 font-semibold">
                                {prj.project_code}
                              </span>
                              {prj.priority && (
                                <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase border ${style.badge}`}>
                                  {prj.priority}
                                </span>
                              )}
                            </div>

                            <h4 className="font-bold text-gray-900 text-sm mb-1 truncate">
                              {prj.project_name}
                            </h4>

                            <div className="flex items-center gap-1.5 text-xs text-gray-500 mb-3">
                              <Building className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                              <span className="truncate">{prj.client_name || 'Individual Client'}</span>
                            </div>

                            <div className="pt-2.5 border-t border-gray-200/60 flex items-center justify-between text-xs">
                              <span className="text-[10px] font-semibold text-gray-400 uppercase">Budget</span>
                              <span className="font-mono font-bold text-gray-900">
                                {formatCurrency(prj.total_budget)}
                              </span>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}