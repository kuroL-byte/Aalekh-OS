'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabaseClient';
import { useAuth, getDepartmentHome } from '@/context/AuthContext';
import { isExecutiveRole } from '@/lib/projectAccess';
import {
  Building2,
  ChevronDown,
  Search,
  Check,
  FolderKanban,
  Sparkles,
  ExternalLink,
} from 'lucide-react';

interface ProjectOption {
  id: string;
  name: string;
  code: string;
  client?: string;
  status?: string;
  source: 'projects' | 'ceo_pipeline';
}

export default function GlobalProjectSwitcher() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const currentProjectId = searchParams.get('project');
  const { user } = useAuth();
  const supabase = createClient();
  const isExec = isExecutiveRole(user?.department, user?.role_title, user?.designation);

  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [loading, setLoading] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close on outside click
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Fetch projects from both tables
  useEffect(() => {
    let isMounted = true;
    async function fetchProjectList() {
      setLoading(true);
      try {
        const { data: pData } = await supabase
          .from('projects')
          .select('id, project_name, name, project_code, client_name, status')
          .limit(30);

        const { data: cpData } = await supabase
          .from('ceo_pipeline_projects')
          .select('id, project_name, company_name, typology, status')
          .limit(30);

        if (!isMounted) return;

        const list: ProjectOption[] = [];

        if (pData) {
          pData.forEach((p) => {
            list.push({
              id: p.id,
              name: p.project_name || p.name || 'Untitled Project',
              code: p.project_code || 'PRJ',
              client: p.client_name || undefined,
              status: p.status || 'Active',
              source: 'projects',
            });
          });
        }

        if (cpData) {
          cpData.forEach((cp) => {
            if (!list.some((item) => item.id === cp.id || item.name.toLowerCase().trim() === (cp.project_name || '').toLowerCase().trim())) {
              list.push({
                id: cp.id,
                name: cp.project_name || cp.company_name || 'Commission',
                code: cp.typology || 'Pipeline',
                client: cp.company_name || undefined,
                status: cp.status || 'Lead',
                source: 'ceo_pipeline',
              });
            }
          });
        }

        setProjects(list);
      } catch (err) {
        console.warn('Failed to load project switcher list:', err);
      } finally {
        if (!isMounted) setLoading(false);
      }
    }

    fetchProjectList();
    return () => {
      isMounted = false;
    };
  }, [supabase]);

  const activeProject = projects.find((p) => p.id === currentProjectId);

  const filteredProjects = projects.filter((p) => {
    if (!searchTerm.trim()) return true;
    const term = searchTerm.toLowerCase();
    return (
      p.name.toLowerCase().includes(term) ||
      p.code.toLowerCase().includes(term) ||
      (p.client && p.client.toLowerCase().includes(term))
    );
  });

  const handleSelect = (proj?: ProjectOption) => {
    setIsOpen(false);
    if (!proj) {
      if (isExec) {
        router.push('/projects');
      } else {
        router.push(getDepartmentHome(user?.department));
      }
    } else {
      if (isExec) {
        router.push(`/projects?project=${encodeURIComponent(proj.id)}`);
      } else {
        router.push(`${getDepartmentHome(user?.department)}?project=${encodeURIComponent(proj.id)}`);
      }
    }
  };

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 transition-all text-xs font-semibold shadow-2xs group cursor-pointer"
        title="Switch Studio Commission or View Portfolio"
      >
        <div className="w-5 h-5 rounded-md bg-[#053229] text-[#72B0AB] flex items-center justify-center shrink-0">
          <Building2 className="w-3 h-3" />
        </div>
        <div className="text-left max-w-[140px] sm:max-w-[190px] truncate">
          <span className="block truncate leading-tight font-bold text-[11px] sm:text-xs">
            {activeProject ? activeProject.name : 'All Studio Projects'}
          </span>
          <span className="block text-[9px] font-mono text-slate-400 dark:text-slate-500 uppercase tracking-wider leading-none mt-0.5 truncate">
            {activeProject ? `${activeProject.code} • ${activeProject.status || 'Active'}` : (isExec ? 'Global Portfolio' : 'Commissions')}
          </span>
        </div>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-300 transition-transform ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {isOpen && (
        <div className="absolute left-0 top-full mt-1.5 w-72 sm:w-80 bg-white dark:bg-[#0c1815] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl z-[90] p-2 animate-in fade-in slide-in-from-top-1 duration-150">
          {/* Search box inside dropdown */}
          <div className="relative mb-2">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
            <input
              type="text"
              placeholder="Filter project directory..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-200 pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 focus:outline-none focus:border-[#053229]"
              autoFocus
            />
          </div>

          {/* Quick Option: All Studio Projects */}
          <div
            onClick={() => handleSelect()}
            className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer mb-1 transition-all ${
              !currentProjectId
                ? 'bg-[#053229] text-[#E1D4C2]'
                : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            <div className="flex items-center gap-2">
              <FolderKanban className="w-3.5 h-3.5 text-[#72B0AB]" />
              <span>{isExec ? 'All Studio Projects (Portfolio)' : 'All My Projects'}</span>
            </div>
            {!currentProjectId && <Check className="w-3.5 h-3.5 text-[#72B0AB]" />}
          </div>

          <div className="h-px bg-slate-100 dark:bg-slate-800 my-1" />

          {/* Project List */}
          <div className="max-h-56 overflow-y-auto space-y-0.5">
            {filteredProjects.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">
                {loading ? 'Loading projects...' : 'No projects found'}
              </div>
            ) : (
              filteredProjects.map((p) => {
                const isSelected = p.id === currentProjectId;
                return (
                  <div
                    key={`${p.source}-${p.id}`}
                    onClick={() => handleSelect(p)}
                    className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs cursor-pointer transition-all ${
                      isSelected
                        ? 'bg-[#053229] text-[#E1D4C2]'
                        : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <div className="truncate pr-2">
                      <div className="font-semibold truncate">{p.name}</div>
                      <div
                        className={`text-[10px] font-mono flex items-center gap-1.5 mt-0.5 ${
                          isSelected ? 'text-[#BCDDDC]' : 'text-slate-400'
                        }`}
                      >
                        <span className="uppercase font-bold">{p.code}</span>
                        {p.client && <span>• {p.client}</span>}
                      </div>
                    </div>
                    {isSelected && <Check className="w-3.5 h-3.5 text-[#72B0AB] shrink-0" />}
                  </div>
                );
              })
            )}
          </div>

          {/* Footer Action: Portfolio Hub (Executive Only) */}
          <div className="pt-2 mt-1 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between px-1">
            <span className="text-[10px] font-mono text-slate-400">
              {projects.length} Commissions Indexed
            </span>
            {isExec && (
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  router.push('/projects');
                }}
                className="text-[11px] font-bold text-[#053229] dark:text-[#72B0AB] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <span>Portfolio Hub</span>
                <ExternalLink className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
