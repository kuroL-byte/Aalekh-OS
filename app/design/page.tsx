'use client';

import React, { useEffect, useState, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';
import {
  Compass,
  FileText,
  Upload,
  Clock,
  Download,
  MoreVertical,
  Palette,
  HardHat,
  GitPullRequest,
  Building,
  CheckCircle2,
  LayoutDashboard,
  ListTodo
} from 'lucide-react';
import DailyTasksModal from '@/components/DailyTasksModal';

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

export default function ArchitectureDashboard() {
  const router = useRouter();
  const { user } = useAuth();
  const supabase = createClient();

  // Redirect to full Architecture command studio
  useEffect(() => {
    router.replace('/architecture');
  }, [router]);

  const [projects, setProjects] = useState<Project[]>([]);
  const [drawings, setDrawings] = useState<Drawing[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>('all');
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [isDailyTasksOpen, setIsDailyTasksOpen] = useState(false);

  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    async function loadArchitectureData() {
      setLoading(true);

      const [projectsRes, drawingsRes] = await Promise.all([
        supabase.from('projects').select('id, project_code, project_name, client_name, current_stage').order('created_at', { ascending: false }),
        supabase.from('architectural_drawings').select('*').order('created_at', { ascending: false }),
      ]);

      if (projectsRes.data) setProjects(projectsRes.data as Project[]);
      if (drawingsRes.data) setDrawings(drawingsRes.data as Drawing[]);

      setLoading(false);
    }

    loadArchitectureData();
  }, [supabase]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setActiveMenuId(null);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const getDrawingStatusBadge = (status: Drawing['status']) => {
    switch (status) {
      case 'gfc_released':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'internal_review':
        return 'bg-amber-50 text-amber-700 border-amber-200';
      case 'superseded':
        return 'bg-zinc-100 text-zinc-500 border-zinc-200';
      default:
        return 'bg-blue-50 text-blue-700 border-blue-200';
    }
  };

  const filteredDrawings = selectedProjectId === 'all'
    ? drawings
    : drawings.filter((d) => d.project_id === selectedProjectId);

  return (
    <div className="min-h-screen bg-[#F7F6F2] p-4 md:p-6 space-y-6">
      
      <div className="bg-white border border-zinc-200 rounded-2xl p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-zinc-900 text-white rounded-xl shadow-md">
            <Compass className="w-8 h-8 text-emerald-400" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-zinc-950 tracking-tight">Architecture Command</h1>
            <p className="text-xs text-zinc-500 mt-0.5">
              GFC Drawing Packages, Project Stage Links & Structural Revisions
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start md:self-auto flex-wrap">
          <button
            type="button"
            onClick={() => setIsDailyTasksOpen(true)}
            className="px-3.5 py-2 bg-white hover:bg-zinc-50 text-zinc-900 border border-zinc-200 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-xs cursor-pointer"
            title="Daily tasks and execution checklist"
          >
            <ListTodo className="w-3.5 h-3.5 text-emerald-600" />
            <span>Daily Tasks</span>
          </button>

          {user?.department !== 'ceo' && (
            <button className="px-4 py-2 bg-zinc-900 hover:bg-black text-white rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-xs">
              <Upload className="w-4 h-4 text-emerald-400" /> Issue GFC Drawing
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20 text-zinc-400 text-xs">
          <Clock className="w-5 h-5 animate-spin mr-2" /> Loading Project Schematics...
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">

          <div className="lg:col-span-4 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold text-zinc-950 uppercase tracking-wider flex items-center gap-2">
                <Building className="w-4 h-4 text-zinc-700" /> Active Projects
              </h2>
              <span className="text-xs font-semibold text-zinc-500">{projects.length} Total</span>
            </div>

            <div className="space-y-2">
              <button
                onClick={() => setSelectedProjectId('all')}
                className={`w-full text-left p-3 rounded-xl border text-xs transition-all ${
                  selectedProjectId === 'all'
                    ? 'bg-zinc-900 text-white border-zinc-900 shadow-xs'
                    : 'bg-white text-zinc-800 border-zinc-200 hover:bg-zinc-50'
                }`}
              >
                <span className="font-bold block">All Projects</span>
                <span className={selectedProjectId === 'all' ? 'text-zinc-300 text-[11px]' : 'text-zinc-400 text-[11px]'}>
                  View all technical drawings
                </span>
              </button>

              {projects.map((project) => {
                const isSelected = selectedProjectId === project.id;
                const isMenuOpen = activeMenuId === project.id;

                return (
                  <div
                    key={project.id}
                    className={`relative p-3.5 rounded-xl border transition-all ${
                      isSelected
                        ? 'bg-white border-zinc-900 shadow-sm'
                        : 'bg-white border-zinc-200 hover:border-zinc-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div
                        onClick={() => setSelectedProjectId(project.id)}
                        className="cursor-pointer flex-1"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[10px] font-bold text-zinc-500 bg-zinc-100 px-1.5 py-0.2 rounded">
                            {project.project_code}
                          </span>
                          <span className="font-bold text-zinc-950 text-xs truncate max-w-[170px]">
                            {project.project_name}
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-500 mt-1 truncate">{project.client_name}</p>
                      </div>

                      <div className="relative">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveMenuId(isMenuOpen ? null : project.id);
                          }}
                          className="p-1 rounded-lg hover:bg-zinc-100 text-zinc-500 hover:text-zinc-900 transition-colors"
                        >
                          <MoreVertical className="w-4 h-4" />
                        </button>

                        {isMenuOpen && (
                          <div
                            ref={menuRef}
                            className="absolute right-0 top-7 w-48 bg-white border border-zinc-200 rounded-xl shadow-xl z-50 py-1 text-xs"
                          >
                            <div className="px-3 py-1.5 text-[10px] font-bold uppercase text-zinc-400 border-b border-zinc-100">
                              Cross-Department Link
                            </div>
                            <button
                              onClick={() => {
                                setActiveMenuId(null);
                                router.push(`/design?projectId=${project.id}`);
                              }}
                              className="w-full px-3 py-2 text-left hover:bg-zinc-50 flex items-center gap-2 text-zinc-700 hover:text-zinc-950"
                            >
                              <Palette className="w-3.5 h-3.5 text-zinc-500" />
                              <span>Open in Design Studio</span>
                            </button>
                            <button
                              onClick={() => {
                                setActiveMenuId(null);
                                router.push(`/site?projectId=${project.id}`);
                              }}
                              className="w-full px-3 py-2 text-left hover:bg-zinc-50 flex items-center gap-2 text-zinc-700 hover:text-zinc-950"
                            >
                              <HardHat className="w-3.5 h-3.5 text-zinc-500" />
                              <span>Open in Site Ops</span>
                            </button>
                            <button
                              onClick={() => {
                                setActiveMenuId(null);
                                router.push(`/dashboard`);
                              }}
                              className="w-full px-3 py-2 text-left hover:bg-zinc-50 flex items-center gap-2 text-zinc-700 hover:text-zinc-950"
                            >
                              <LayoutDashboard className="w-3.5 h-3.5 text-zinc-500" />
                              <span>View in Cockpit</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-8 bg-white border border-zinc-200 rounded-2xl p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
              <div className="flex items-center gap-2 font-bold text-zinc-950 text-sm">
                <FileText className="w-4 h-4 text-emerald-600" />
                Good For Construction (GFC) Register
              </div>
              <span className="text-xs text-zinc-500 font-semibold">{filteredDrawings.length} Sheets</span>
            </div>

            {filteredDrawings.length === 0 ? (
              <div className="py-16 text-center text-xs text-zinc-400 border border-dashed border-zinc-200 rounded-xl">
                No architectural drawings logged for the selected project.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-zinc-100 text-zinc-400 font-semibold uppercase text-[10px]">
                      <th className="pb-3">Code</th>
                      <th className="pb-3">Title</th>
                      <th className="pb-3">Type</th>
                      <th className="pb-3">Version</th>
                      <th className="pb-3">Status</th>
                      <th className="pb-3 text-right">Drawing File</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {filteredDrawings.map((dwg) => (
                      <tr key={dwg.id} className="hover:bg-zinc-50/70 transition-colors">
                        <td className="py-3 font-mono font-bold text-zinc-900">{dwg.drawing_code}</td>
                        <td className="py-3 font-semibold text-zinc-800">{dwg.drawing_title}</td>
                        <td className="py-3 uppercase text-[10px] text-zinc-500">{dwg.drawing_type}</td>
                        <td className="py-3 font-mono font-bold text-zinc-600">{dwg.version}</td>
                        <td className="py-3">
                          <span className={`px-2 py-0.5 rounded text-[9px] font-bold uppercase border ${getDrawingStatusBadge(dwg.status)}`}>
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
                            <Download className="w-3.5 h-3.5" /> PDF
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

        </div>
      )}
      <DailyTasksModal
        isOpen={isDailyTasksOpen}
        onClose={() => setIsDailyTasksOpen(false)}
        userName={user?.full_name || 'Design Lead'}
        department="design"
        userId={user?.id || ''}
      />
    </div>
  );
}