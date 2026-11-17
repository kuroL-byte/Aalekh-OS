'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabaseClient';
import { useAuth, getDepartmentHome } from '@/context/AuthContext';
import { isExecutiveRole } from '@/lib/projectAccess';
import {
  Search,
  LayoutDashboard,
  FolderKanban,
  Compass,
  HardHat,
  Truck,
  Users2,
  Landmark,
  Shield,
  FileText,
  ListTodo,
  Palette,
  ArrowRight,
  Sparkles,
  X,
  Building2,
  CalendarDays,
  Lock,
} from 'lucide-react';

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenLeaveModal?: () => void;
  onOpenDailyTasks?: () => void;
  onOpenThemeSettings?: () => void;
  onOpenSecuritySettings?: () => void;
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
}: CommandPaletteProps) {
  const router = useRouter();
  const supabase = createClient();
  const { user } = useAuth();
  const isExec = isExecutiveRole(user?.department, user?.role_title, user?.designation);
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

  // Fetch recent projects for instant search
  useEffect(() => {
    if (!isOpen) return;

    let isMounted = true;
    async function loadProjects() {
      setLoadingProjects(true);
      try {
        const { data: pData } = await supabase
          .from('projects')
          .select('id, project_name, name, project_code')
          .limit(20);

        const { data: cpData } = await supabase
          .from('ceo_pipeline_projects')
          .select('id, project_name, company_name, typology')
          .limit(20);

        if (!isMounted) return;

        const combined: Array<{ id: string; name: string; code: string; type?: string }> = [];

        if (pData) {
          pData.forEach((p) => {
            combined.push({
              id: p.id,
              name: p.project_name || p.name || 'Untitled Project',
              code: p.project_code || 'PRJ',
              type: 'Studio Project',
            });
          });
        }

        if (cpData) {
          cpData.forEach((cp) => {
            if (!combined.some((item) => item.id === cp.id || item.name.toLowerCase().trim() === (cp.project_name || '').toLowerCase().trim())) {
              combined.push({
                id: cp.id,
                name: cp.project_name || cp.company_name || 'Pipeline Commission',
                code: cp.typology || 'Pipeline',
                type: 'Commission',
              });
            }
          });
        }

        setProjects(combined);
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
  }, [isOpen, supabase]);

  const navigationItems: PaletteItem[] = useMemo(() => {
    const items: PaletteItem[] = [];

    if (isExec) {
      items.push(
        {
          id: 'nav-dashboard',
          title: 'Executive Cockpit',
          subtitle: 'CEO Master Matrix & Pipeline KPIs',
          category: 'Navigation',
          icon: LayoutDashboard,
          badge: 'CEO',
          badgeColor: 'bg-emerald-100 text-emerald-800 border-emerald-200',
          action: () => {
            router.push('/dashboard');
            onClose();
          },
        },
        {
          id: 'nav-projects',
          title: 'Portfolio & Project Grid',
          subtitle: 'Unified Project Hub, BOQs & Dossiers',
          category: 'Navigation',
          icon: FolderKanban,
          badge: 'CEO',
          badgeColor: 'bg-[#72B0AB]/20 text-[#053229] border-[#72B0AB]/40',
          action: () => {
            router.push('/projects');
            onClose();
          },
        }
      );
    }

    items.push(
      {
        id: 'nav-architecture',
        title: 'Architecture Hub',
        subtitle: 'GFC Drawings, Concept Boards & Snag Lists',
        category: 'Navigation',
        icon: Compass,
        action: () => {
          router.push('/architecture');
          onClose();
        },
      },
      {
        id: 'nav-site',
        title: 'Civil & Site Operations',
        subtitle: 'Daily Site Reports, Snag Audits & BOQs',
        category: 'Navigation',
        icon: HardHat,
        action: () => {
          router.push('/site');
          onClose();
        },
      },
      {
        id: 'nav-procurement',
        title: 'Procurement & Inventory',
        subtitle: 'Vendor POs, Indents & Material Tracking',
        category: 'Navigation',
        icon: Truck,
        action: () => {
          router.push('/procurement');
          onClose();
        },
      },
      {
        id: 'nav-hr',
        title: 'People & HR Workspace',
        subtitle: 'Staff Directory, Attendance & Leave Verification',
        category: 'Navigation',
        icon: Users2,
        action: () => {
          router.push('/hr');
          onClose();
        },
      },
      ...((user?.department || '').toLowerCase().trim() === 'finance' || isExec
        ? [
            {
              id: 'nav-finance',
              title: 'Finance & Contracts Hub',
              subtitle: 'Commercial Invoicing, ARC Contracts & P&L',
              category: 'Navigation' as const,
              icon: Landmark,
              action: () => {
                router.push('/finance');
                onClose();
              },
            },
          ]
        : []),
      {
        id: 'nav-admin',
        title: 'Admin & Operations',
        subtitle: 'Ledger Audit, Permissions & System Logs',
        category: 'Navigation',
        icon: Shield,
        action: () => {
          router.push('/admin');
          onClose();
        },
      });

      return items;
    },
    [isExec, router, onClose]
  );

  const actionItems: PaletteItem[] = useMemo(
    () => [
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
    [onClose, onOpenLeaveModal, onOpenDailyTasks, onOpenThemeSettings, onOpenSecuritySettings]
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
      return [...navigationItems, ...actionItems, ...projectItems.slice(0, 5)];
    }

    return [...navigationItems, ...projectItems, ...actionItems].filter((item) => {
      const matchTitle = item.title.toLowerCase().includes(q);
      const matchSubtitle = item.subtitle ? item.subtitle.toLowerCase().includes(q) : false;
      const matchCategory = item.category.toLowerCase().includes(q);
      return matchTitle || matchSubtitle || matchCategory;
    });
  }, [query, navigationItems, actionItems, projectItems]);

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
            placeholder="Search workspaces, projects, actions... (Ctrl + K)"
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
                      ? 'bg-[#053229] text-white shadow-xs'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-800 dark:text-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`p-2 rounded-lg shrink-0 ${
                        isSelected
                          ? 'bg-white/15 text-[#72B0AB]'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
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
                                ? 'bg-white/20 text-[#BCDDDC] border-white/20'
                                : item.badgeColor || 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </div>
                      {item.subtitle && (
                        <span
                          className={`text-xs truncate block mt-0.5 ${
                            isSelected ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'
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
                          ? 'text-[#72B0AB] bg-white/10'
                          : 'text-slate-400 bg-slate-100 dark:bg-slate-800'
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
          <span>Archemist OS 2.0 Command System</span>
        </div>
      </div>
    </div>
  );
}

