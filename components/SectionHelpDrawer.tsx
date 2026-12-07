'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import {
  getAccessibleHelpGuides,
  HelpModuleId,
  resolveGuideForPath,
} from '@/lib/helpGuides';
import {
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  HelpCircle,
  Keyboard,
  Lightbulb,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';

interface SectionHelpDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onReplayTour: () => void;
}

export default function SectionHelpDrawer({
  isOpen,
  onClose,
  onReplayTour,
}: SectionHelpDrawerProps) {
  const pathname = usePathname() || '/dashboard';
  const { user } = useAuth();

  const accessibleGuides = useMemo(() => getAccessibleHelpGuides(user), [user]);
  const contextualGuide = useMemo(
    () => resolveGuideForPath(pathname, accessibleGuides),
    [pathname, accessibleGuides]
  );

  const [selectedGuideId, setSelectedGuideId] = useState<HelpModuleId | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  // Auto-sync to current route whenever drawer opens or route changes
  useEffect(() => {
    if (!isOpen) return;
    const t = window.setTimeout(() => {
      setSearchQuery('');
      if (contextualGuide) {
        setSelectedGuideId(contextualGuide.id);
      }
    }, 0);
    return () => window.clearTimeout(t);
  }, [isOpen, contextualGuide]);

  // Esc key closes drawer
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  const filteredGuides = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return accessibleGuides;
    return accessibleGuides.filter(
      (g) =>
        g.title.toLowerCase().includes(q) ||
        g.shortLabel.toLowerCase().includes(q) ||
        g.summary.toLowerCase().includes(q) ||
        g.quickSteps.some(
          (st) => st.title.toLowerCase().includes(q) || st.description.toLowerCase().includes(q)
        ) ||
        g.shortcuts.some(
          (sc) => sc.keys.toLowerCase().includes(q) || sc.description.toLowerCase().includes(q)
        )
    );
  }, [accessibleGuides, searchQuery]);

  const activeGuide = useMemo(() => {
    if (filteredGuides.length === 0) return null;
    const byId = filteredGuides.find((g) => g.id === selectedGuideId);
    if (byId) return byId;
    const byContext = filteredGuides.find((g) => g.id === contextualGuide?.id);
    return byContext || filteredGuides[0];
  }, [contextualGuide?.id, filteredGuides, selectedGuideId]);

  if (!isOpen || !user) return null;

  return (
    <div
      className="fixed inset-0 z-[125] bg-black/50 backdrop-blur-xs flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="section-help-title"
      onClick={onClose}
    >
      <aside
        className="glass-strong w-full sm:w-[420px] h-[100dvh] border-l border-[var(--glass-border)] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-5 pt-4 pb-3 border-b border-[var(--glass-border)] space-y-3 shrink-0 bg-[#053229] text-white">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#1FA37A]/25 border border-[#1FA37A]/45 text-[#6EE7B7] flex items-center justify-center shrink-0">
                <HelpCircle className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 id="section-help-title" className="text-sm font-bold text-white truncate">
                  Studio Section Help
                </h2>
                <p className="text-[11px] font-mono text-white/75 truncate">
                  Contextual guide for {pathname}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close help drawer"
              className="min-w-[44px] min-h-[44px] rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Search Input */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-white/60 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search any workflow, shortcut or tip..."
              className="w-full min-h-[44px] pl-9 pr-3 rounded-xl bg-white/10 border border-white/20 text-xs text-white placeholder:text-white/55 focus:outline-none focus:border-[#1FA37A]"
            />
          </div>

          {/* Browse All Accessible Section Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            {filteredGuides.map((g) => {
              const isSelected = g.id === activeGuide?.id;
              const isCurrentRoute = g.id === contextualGuide?.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setSelectedGuideId(g.id)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-full text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-all flex items-center gap-1.5 border ${
                    isSelected
                      ? 'bg-[#1FA37A] text-[#042119] border-[#1FA37A] font-bold shadow-xs'
                      : 'bg-white/10 text-white/85 border-white/15 hover:bg-white/20'
                  }`}
                >
                  <span>{g.shortLabel}</span>
                  {isCurrentRoute && (
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isSelected ? 'bg-[#053229]' : 'bg-[#6EE7B7]'
                      }`}
                      title="Current section"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-5">
          {!activeGuide ? (
            <div className="py-12 text-center space-y-2 text-xs text-[var(--muted)]">
              <BookOpen className="w-7 h-7 mx-auto text-[#1FA37A] opacity-75" />
              <p>No help topics match &ldquo;{searchQuery}&rdquo;.</p>
            </div>
          ) : (
            <>
              {/* Title & Summary */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider bg-[#1FA37A]/15 text-[#1FA37A] border border-[#1FA37A]/35">
                    {activeGuide.badge}
                  </span>
                  {activeGuide.id !== contextualGuide?.id && (
                    <Link
                      href={activeGuide.route}
                      onClick={onClose}
                      className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[#053229] text-white text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-[#074337] transition-colors"
                    >
                      <span>Open {activeGuide.shortLabel}</span>
                      <ArrowUpRight className="w-3 h-3 text-[#6EE7B7]" />
                    </Link>
                  )}
                </div>
                <h3 className="text-base font-bold text-[var(--text)] leading-snug">
                  {activeGuide.title}
                </h3>
                <p className="text-xs text-[var(--muted)] leading-relaxed">
                  {activeGuide.summary}
                </p>
              </div>

              {/* Numbered Quick Steps */}
              <div className="space-y-2.5">
                <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-[var(--muted)]">
                  Quick Steps
                </div>
                <ol className="space-y-2.5">
                  {activeGuide.quickSteps.map((st, idx) => (
                    <li
                      key={st.title}
                      className="p-3 rounded-2xl border border-[var(--glass-border)] bg-white/65 dark:bg-white/5 flex items-start gap-2.5"
                    >
                      <span className="w-6 h-6 rounded-lg bg-[#053229] text-[#6EE7B7] font-mono font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                        {idx + 1}
                      </span>
                      <div className="space-y-0.5 min-w-0">
                        <div className="text-xs font-bold text-[var(--text)] flex items-center gap-1.5">
                          <span>{st.title}</span>
                          <CheckCircle2 className="w-3 h-3 text-[#1FA37A] shrink-0" />
                        </div>
                        <p className="text-xs text-[var(--muted)] leading-relaxed">
                          {st.description}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>

              {/* Shortcuts */}
              {activeGuide.shortcuts.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-[var(--muted)] flex items-center gap-1.5">
                    <Keyboard className="w-3.5 h-3.5 text-[#1FA37A]" />
                    <span>Shortcuts &amp; Commands</span>
                  </div>
                  <div className="rounded-2xl border border-[var(--glass-border)] bg-white/60 dark:bg-white/5 divide-y divide-[var(--glass-border)]">
                    {activeGuide.shortcuts.map((sc) => (
                      <div
                        key={sc.keys}
                        className="px-3 py-2.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="text-[var(--muted)]">{sc.description}</span>
                        <kbd className="px-2 py-0.5 rounded-lg bg-[#053229] text-white font-mono text-[11px] font-semibold shrink-0">
                          {sc.keys}
                        </kbd>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Pro Tips */}
              {activeGuide.proTips.length > 0 && (
                <div className="p-3.5 rounded-2xl border border-[#1FA37A]/35 bg-[#1FA37A]/10 space-y-2">
                  <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#1FA37A] flex items-center gap-1.5">
                    <Lightbulb className="w-3.5 h-3.5" />
                    <span>Pro Tips</span>
                  </div>
                  <ul className="space-y-1.5 text-xs text-[var(--text)] leading-relaxed list-disc pl-4">
                    {activeGuide.proTips.map((tip) => (
                      <li key={tip}>{tip}</li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer with Replay Onboarding */}
        <div className="px-4 sm:px-5 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] border-t border-[var(--glass-border)] bg-black/5 dark:bg-black/25 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={() => {
              onClose();
              onReplayTour();
            }}
            className="w-full min-h-[44px] px-4 rounded-xl bg-[#053229] hover:bg-[#074337] text-white text-xs font-bold flex items-center justify-center gap-2 border border-[#1FA37A]/35 cursor-pointer transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[#6EE7B7]" />
            <span>Replay Get Started Tour</span>
          </button>
        </div>
      </aside>
    </div>
  );
}
