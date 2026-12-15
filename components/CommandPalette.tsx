'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabaseClient';
import { useAuth, getDepartmentHome } from '@/context/AuthContext';
import {
  crossReferenceWithCeoMatrix,
  filterProjectsForUser,
  isExecutiveRole,
} from '@/lib/projectAccess';
import {
  Search,
  ListTodo,
  Palette,
  ArrowRight,
  Sparkles,
  X,
  Building2,
  CalendarDays,
  Crown,
  Lock,
} from 'lucide-react';

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenLeaveModal?: () => void;
  onOpenDailyTasks?: () => void;
  onOpenThemeSettings?: () => void;
  onOpenSecuritySettings?: () => void;
  onOpenCeoTokens?: () => void;
}

interface PaletteItem {
  id: string;
  title: string;
  subtitle?: string;
  category: 'Navigation' | 'Projects' | 'Actions';
  icon: React.ElementType;
  badge?: string;
  badgeColor?: string;
  action: () => void;
}

export default function CommandPalette({
  isOpen,
  onClose,
  onOpenLeaveModal,
  onOpenDailyTasks,
  onOpenThemeSettings,
  onOpenSecuritySettings,
  onOpenCeoTokens,
}: CommandPaletteProps) {
  const router = useRouter();
  const supabase = createClient();
  const { user } = useAuth();
  const isExec = isExecutiveRole(
    user?.department,
    user?.role_title,
    user?.designation,
    user?.email,
    user?.full_name
  );
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [projects, setProjects] = useState<Array<{ id: string; name: string; code: string; type?: string }>>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Focus input when opened
  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  // Fetch CEO Matrix cross-referenced projects accessible to this employee
  useEffect(() => {
    if (!isOpen || !user) return;

    let isMounted = true;
    async function loadProjects() {
      setLoadingProjects(true);
      try {
        const [{ data: cpData }, { data: pData }, extRes] = await Promise.all([
          supabase
            .from('ceo_pipeline_projects')
            .select('id, project_name, company_name, sr_no, status, typology, team, project_owner')
            .order('created_at', { ascending: false }),
          supabase
            .from('projects')
            .select('id, project_name, name, project_code, client_name, company_name, status, project_owner, project_manager_id, site_lead_id'),
          fetch('/api/project-details', { cache: 'no-store' })
            .then((r) => r.json())
            .catch(() => ({ allDetails: {} })),
        ]);

        if (!isMounted) return;

        const ceoList = (cpData || []) as Array<Record<string, any>>;
        const projList = (pData || []) as Array<Record<string, any>>;
        const extMap = extRes?.allDetails || {};

        // Cross-reference strictly against CEO Matrix (excludes dummy rows & keeps newly added CEO rows)
        const combined = crossReferenceWithCeoMatrix(projList, ceoList);

        const allowed = isExec
          ? combined
          : filterProjectsForUser(combined, user, ceoList as never[], extMap);

        setProjects(
          allowed.map((p) => ({
            id: p.id,
            name: p.project_name,
            code: p.project_code || p.typology || 'PRJ',
            type: p.company_name ? `${p.company_name} • ${p.status}` : p.status,
          }))
        );
      } catch (err) {
        console.warn('Failed to fetch projects for command palette:', err);
      } finally {
        if (isMounted) setLoadingProjects(false);
      }
    }

    loadProjects();
    return () => {
      isMounted = false;
    };
  }, [isOpen, user, isExec, supabase]);

  const actionItems: PaletteItem[] = useMemo(
    () => [
      {
        id: 'action-ceo-token',
        title: 'Meet Jayesh Sir (CEO Meeting Token)',
        subtitle: 'Raise 1 token at a time or manage Jayesh Sir meeting queue',
        category: 'Actions',
        icon: Crown,
        action: () => {
          onClose();
          onOpenCeoTokens?.();
        },
      },
      {
        id: 'action-leave',
        title: 'Apply for Leave / Check Balance',
        subtitle: 'Submit leave request or check approval quota ledger',
        category: 'Actions',
        icon: CalendarDays,
        action: () => {
          onClose();
          onOpenLeaveModal?.();
        },
      },
      {
        id: 'action-tasks',
        title: 'Open Daily Tasks Sheet',
        subtitle: 'Log deliverables, track focus items & completions',
        category: 'Actions',
        icon: ListTodo,
        action: () => {
          onClose();
          onOpenDailyTasks?.();
        },
      },
      {
        id: 'action-theme',
        title: 'System Theme & Preferences',
        subtitle: 'Toggle light/dark mode and brand color themes',
        category: 'Actions',
        icon: Palette,
        action: () => {
          onClose();
          onOpenThemeSettings?.();
        },
      },
      {
        id: 'action-security',
        title: 'Security Settings & Password',
        subtitle: 'Manage credentials, 2FA, and device sessions',
        category: 'Actions',
        icon: Lock,
        action: () => {
          onClose();
          onOpenSecuritySettings?.();
        },
      },
    ],
    [onClose, onOpenCeoTokens, onOpenLeaveModal, onOpenDailyTasks, onOpenThemeSettings, onOpenSecuritySettings]
  );

  const projectItems: PaletteItem[] = useMemo(() => {
    return projects.map((p) => ({
      id: `proj-${p.id}`,
      title: p.name,
      subtitle: `${p.code} • ${p.type || 'Project'}`,
      category: 'Projects',
      icon: Building2,
      badge: p.code,
      action: () => {
        if (isExec) {
          router.push(`/projects?project=${encodeURIComponent(p.id)}`);
        } else {
          router.push(`${getDepartmentHome(user?.department)}?project=${encodeURIComponent(p.id)}`);
        }
        onClose();
      },
    }));
  }, [projects, isExec, user?.department, router, onClose]);

  const allItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return [...projectItems.slice(0, 12), ...actionItems];
    }

    return [...projectItems, ...actionItems].filter((item) => {
      const matchTitle = item.title.toLowerCase().includes(q);
      const matchSubtitle = item.subtitle ? item.subtitle.toLowerCase().includes(q) : false;
      const matchCategory = item.category.toLowerCase().includes(q);
      return matchTitle || matchSubtitle || matchCategory;
    });
  }, [query, actionItems, projectItems]);

  // Handle keyboard arrow navigation & enter
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (!isOpen) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev < allItems.length - 1 ? prev + 1 : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev > 0 ? prev - 1 : allItems.length - 1));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (allItems[selectedIndex]) {
          allItems[selectedIndex].action();
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, selectedIndex, allItems, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[120] flex items-start justify-center pt-16 sm:pt-24 px-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div
        className="w-full max-w-2xl bg-white dark:bg-[#0c1815] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[80vh] transition-all"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input Bar */}
        <div className="relative flex items-center px-4 py-3.5 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-[#0c1815]">
          <Search className="w-5 h-5 text-slate-400 dark:text-slate-500 mr-3 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            placeholder="Search accessible projects & quick actions... (Ctrl + K)"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            className="w-full bg-transparent text-sm sm:text-base font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
          />
          {query ? (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setSelectedIndex(0);
                inputRef.current?.focus();
              }}
              className="p-1 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            <kbd className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-mono font-semibold text-slate-500 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md">
              ESC
            </kbd>
          )}
        </div>

        {/* Results List */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {allItems.length === 0 ? (
            <div className="py-12 text-center text-slate-500 dark:text-slate-400 text-sm">
              <Sparkles className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600 animate-pulse" />
              <p className="font-semibold text-slate-700 dark:text-slate-300">No matching results found</p>
              <p className="text-xs text-slate-400 mt-1">Try searching for a project code, workspace name, or studio action.</p>
            </div>
          ) : (
            allItems.map((item, index) => {
              const Icon = item.icon;
              const isSelected = index === selectedIndex;

              return (
                <div
                  key={item.id}
                  onClick={() => item.action()}
                  onMouseEnter={() => setSelectedIndex(index)}
                  className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl cursor-pointer transition-all ${
                    isSelected
                      ? 'bg-[var(--accent)] text-white shadow-xs'
                      : 'hover:bg-[var(--row-divider)] text-[var(--ink)]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`p-2 rounded-lg shrink-0 ${
                        isSelected
                          ? 'bg-white/20 text-white'
                          : 'bg-[var(--row-divider)] text-[var(--ink-secondary)]'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="truncate">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-xs sm:text-sm truncate block">{item.title}</span>
                        {item.badge && (
                          <span
                            className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${
                              isSelected
                                ? 'bg-white/20 text-white border-white/25'
                                : item.badgeColor || 'bg-[var(--row-divider)] text-[var(--ink-secondary)] border-[var(--border)]'
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </div>
                      {item.subtitle && (
                        <span
                          className={`text-xs truncate block mt-0.5 ${
                            isSelected ? 'text-white/80' : 'text-[var(--ink-secondary)]'
                          }`}
                        >
                          {item.subtitle}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 ml-3">
                    <span
                      className={`text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded-md ${
                        isSelected
                          ? 'text-white bg-white/15'
                          : 'text-[var(--ink-secondary)] bg-[var(--row-divider)]'
                      }`}
                    >
                      {item.category}
                    </span>
                    <ArrowRight
                      className={`w-3.5 h-3.5 transition-transform ${
                        isSelected ? 'text-white translate-x-0.5' : 'text-slate-300 dark:text-slate-600'
                      }`}
                    />
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer shortcuts */}
        <div className="px-4 py-2.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-[#081210] flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-3">
            <span>
              <kbd className="px-1.5 py-0.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-[10px]">↑</kbd>{' '}
              <kbd className="px-1.5 py-0.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-[10px]">↓</kbd>{' '}
              Navigate
            </span>
            <span>
              <kbd className="px-1.5 py-0.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-[10px]">↵</kbd>{' '}
              Select
            </span>
          </div>
          <span>Internal Tool Command System</span>
        </div>
      </div>
    </div>
  );
}

