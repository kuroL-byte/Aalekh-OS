'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';
import { getAccessibleHelpGuides, HelpModuleId } from '@/lib/helpGuides';
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  CheckCircle2,
  Compass,
  FolderOpen,
  HardHat,
  HelpCircle,
  Keyboard,
  Landmark,
  Layers,
  NotebookPen,
  Search,
  Sparkles,
  Users2,
  X,
} from 'lucide-react';

export function getOnboardingDismissStorageKey(userId: string): string {
  return `archemist_onboarding_dismissed_${userId}`;
}

const MODULE_ICON_MAP: Record<HelpModuleId, React.ComponentType<{ className?: string }>> = {
  executive: Layers,
  site: HardHat,
  finance: Landmark,
  notes: NotebookPen,
  'lan-drive': FolderOpen,
  hr: Users2,
};

interface GetStartedModalProps {
  forceOpen?: boolean;
  onCloseForceOpen?: () => void;
  isOpen?: boolean;
  onClose?: () => void;
}

export default function GetStartedModal({
  forceOpen = false,
  onCloseForceOpen,
  isOpen,
  onClose,
}: GetStartedModalProps) {
  const router = useRouter();
  const { user, markOnboardingCompleted } = useAuth();
  const supabase = useMemo(() => createClient(), []);
  const [autoOpen, setAutoOpen] = useState(false);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [saving, setSaving] = useState(false);

  // Check Supabase profile + localStorage cache cleanly after mount so there is zero flicker on navigation
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      if (!user?.id || user.onboarding_completed !== false) {
        setAutoOpen(false);
        return;
      }
      try {
        const cached = localStorage.getItem(getOnboardingDismissStorageKey(user.id)) === 'true';
        setAutoOpen(!cached);
      } catch {
        setAutoOpen(true);
      }
    });
    return () => {
      active = false;
    };
  }, [user?.id, user?.onboarding_completed]);

  const effectiveOpen = Boolean(forceOpen || isOpen || autoOpen);

  const accessibleModules = useMemo(() => getAccessibleHelpGuides(user), [user]);

  const roleLabel = useMemo(() => {
    if (!user) return 'Studio Member';
    if (user.designation && user.designation.trim()) return user.designation.trim();
    if (user.role_title && user.role_title.trim()) return user.role_title.trim();
    const dept = (user.department || 'studio').replace(/_/g, ' ').trim();
    return dept.replace(/\b\w/g, (ch) => ch.toUpperCase());
  }, [user]);

  const finishOnboarding = useCallback(
    async (navigateTo?: string) => {
      if (saving) return;
      setSaving(true);
      try {
        if (user?.id) {
          try {
            localStorage.setItem(getOnboardingDismissStorageKey(user.id), 'true');
          } catch {
            // ignore storage errors on restricted browsers
          }
          markOnboardingCompleted();
          await supabase
            .from('user_profiles')
            .update({ onboarding_completed: true })
            .eq('id', user.id);
        }
      } catch (err) {
        console.warn('Could not persist onboarding_completed flag:', err);
      } finally {
        setSaving(false);
        setAutoOpen(false);
        setStep(1);
        onCloseForceOpen?.();
        onClose?.();
        if (navigateTo) {
          router.push(navigateTo);
        }
      }
    },
    [markOnboardingCompleted, onClose, onCloseForceOpen, router, saving, supabase, user?.id]
  );

  useEffect(() => {
    if (!effectiveOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        void finishOnboarding();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [effectiveOpen, finishOnboarding]);

  if (!effectiveOpen || !user) return null;

  return (
    <div
      className="fixed inset-0 z-[130] bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 pb-[max(1rem,env(safe-area-inset-bottom))]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="get-started-title"
      onClick={() => void finishOnboarding()}
    >
      <div
        className="glass-strong w-full max-w-2xl max-h-[90dvh] rounded-[20px] border border-[var(--glass-border)] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Accent Strip & Progress */}
        <div className="px-5 sm:px-6 pt-5 pb-4 border-b border-[var(--glass-border)] flex items-start justify-between gap-3 shrink-0 bg-[#053229]/95 text-white">
          <div className="space-y-1.5 min-w-0">
            <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-[#1FA37A]/20 border border-[#1FA37A]/45 text-[#6EE7B7] text-[11px] font-mono font-semibold">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>STEP {step} OF 3 • STUDIO ONBOARDING</span>
            </div>
            <h2
              id="get-started-title"
              className="text-lg sm:text-xl font-bold tracking-tight text-white truncate"
            >
              {step === 1 && `Welcome to Archemist Studio OS, ${user.full_name.split(' ')[0]}`}
              {step === 2 && 'Your Role-Tailored Workspace'}
              {step === 3 && 'Quick Tips & Ready to Go'}
            </h2>
          </div>

          <button
            type="button"
            onClick={() => void finishOnboarding()}
            disabled={saving}
            aria-label="Close onboarding walkthrough"
            className="min-w-[44px] min-h-[44px] rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Interactive Step Content */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-4">
          {/* Step Progress Bar */}
          <div className="grid grid-cols-3 gap-2">
            {[1, 2, 3].map((idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setStep(idx as 1 | 2 | 3)}
                className={`h-2 rounded-full transition-all cursor-pointer ${
                  idx <= step
                    ? 'bg-[#1FA37A]'
                    : 'bg-black/10 dark:bg-white/10 hover:bg-black/20 dark:hover:bg-white/20'
                }`}
                aria-label={`Jump to step ${idx}`}
              />
            ))}
          </div>

          {step === 1 && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl border border-[var(--glass-border)] bg-white/60 dark:bg-white/5 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <div className="text-xs font-mono uppercase tracking-wider text-[var(--muted)]">
                    Signed-In Identity
                  </div>
                  <div className="text-base font-bold text-[var(--text)] truncate">
                    {user.full_name}
                  </div>
                  <div className="text-xs font-mono text-[var(--muted)] truncate">
                    {user.email}
                  </div>
                </div>
                <span className="px-3 py-1 rounded-full text-xs font-mono font-bold bg-[#053229] text-[#6EE7B7] border border-[#1FA37A]/40">
                  {roleLabel}
                </span>
              </div>

              <p className="text-sm text-[var(--text)] leading-relaxed">
                Everything you need for architecture, site delivery, finance approvals, notes, and schedules lives in one glass workspace. Master two keyboard shortcuts to move twice as fast:
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-4 rounded-2xl border border-[var(--glass-border)] bg-white/60 dark:bg-white/5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="w-9 h-9 rounded-xl bg-[#1FA37A]/15 border border-[#1FA37A]/35 text-[#1FA37A] flex items-center justify-center">
                      <Search className="w-4 h-4" />
                    </span>
                    <kbd className="px-2 py-0.5 rounded-lg text-xs font-mono font-bold bg-[#053229] text-white">
                      ⌘K / Ctrl+K
                    </kbd>
                  </div>
                  <h3 className="text-sm font-bold text-[var(--text)]">Instant Command Search</h3>
                  <p className="text-xs text-[var(--muted)] leading-relaxed">
                    Open the Command Palette anytime to jump across projects, daily tasks, leave forms, or department spaces.
                  </p>
                </div>

                <div className="p-4 rounded-2xl border border-[var(--glass-border)] bg-white/60 dark:bg-white/5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="w-9 h-9 rounded-xl bg-[#1FA37A]/15 border border-[#1FA37A]/35 text-[#1FA37A] flex items-center justify-center">
                      <Keyboard className="w-4 h-4" />
                    </span>
                    <kbd className="px-2 py-0.5 rounded-lg text-xs font-mono font-bold bg-[#053229] text-white">
                      ⌘B / Ctrl+B
                    </kbd>
                  </div>
                  <h3 className="text-sm font-bold text-[var(--text)]">Collapsible Studio Rail</h3>
                  <p className="text-xs text-[var(--muted)] leading-relaxed">
                    Collapse the left sidebar into a slim icon rail with hover flyout menus when viewing wide tables or drawings.
                  </p>
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3">
              <p className="text-xs sm:text-sm text-[var(--muted)] leading-relaxed">
                Based on your <strong className="text-[var(--text)]">{roleLabel}</strong> access, these modules are unlocked in your workspace. Click any card to jump directly in:
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {accessibleModules.map((mod) => {
                  const Icon = MODULE_ICON_MAP[mod.id] || Compass;
                  return (
                    <button
                      key={mod.id}
                      type="button"
                      onClick={() => void finishOnboarding(mod.route)}
                      className="min-h-[44px] p-3.5 rounded-2xl border border-[var(--glass-border)] bg-white/65 dark:bg-white/5 hover:border-[#1FA37A] hover:bg-[#1FA37A]/10 text-left transition-all cursor-pointer group flex items-start gap-3"
                    >
                      <div className="w-9 h-9 rounded-xl bg-[#053229] text-[#1FA37A] flex items-center justify-center shrink-0 mt-0.5">
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="text-xs font-bold text-[var(--text)] group-hover:text-[#1FA37A] flex items-center justify-between gap-1">
                          <span className="truncate">{mod.title}</span>
                          <ArrowRight className="w-3.5 h-3.5 shrink-0 opacity-60 group-hover:translate-x-0.5 transition-transform" />
                        </div>
                        <p className="text-[11px] text-[var(--muted)] leading-snug line-clamp-2">
                          {mod.shortDescription}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3">
              <div className="p-4 rounded-2xl border border-[var(--glass-border)] bg-white/65 dark:bg-white/5 flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#1FA37A]/15 border border-[#1FA37A]/35 text-[#1FA37A] flex items-center justify-center shrink-0">
                  <NotebookPen className="w-4 h-4" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-[var(--text)]">
                    Private &amp; Shared Studio Notes (`/notes`)
                  </h3>
                  <p className="text-xs text-[var(--muted)] leading-relaxed">
                    Keep personal scratch MOMs private under <strong className="text-[var(--text)]">Mine</strong>, or share notes selectively. Type <code className="font-mono text-[#1FA37A]">/checklist</code> to convert bullets directly into tracked tasks.
                  </p>
                </div>
              </div>

              <div className="p-4 rounded-2xl border border-[var(--glass-border)] bg-white/65 dark:bg-white/5 flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#1FA37A]/15 border border-[#1FA37A]/35 text-[#1FA37A] flex items-center justify-center shrink-0">
                  <Bot className="w-4 h-4" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-[var(--text)]">
                    HR Policy Assistant (`/assistant`)
                  </h3>
                  <p className="text-xs text-[var(--muted)] leading-relaxed">
                    Need leave quota, shift timing (09:30 AM – 06:30 PM IST), or expense compliance answers? Ask the Policy Assistant anytime from the sidebar or floating widget.
                  </p>
                </div>
              </div>

              <div className="p-4 rounded-2xl border border-[#1FA37A]/40 bg-[#1FA37A]/10 flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#053229] text-[#6EE7B7] flex items-center justify-center shrink-0">
                  <HelpCircle className="w-4 h-4" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-[var(--text)]">
                    Need a Refresher? Click `?` in the Top Bar
                  </h3>
                  <p className="text-xs text-[var(--muted)] leading-relaxed">
                    The contextual <strong className="text-[var(--text)]">? Help</strong> button next to your notification bell opens step-by-step instructions tailored to whichever screen you are on.
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer Actions */}
        <div className="px-5 sm:px-6 py-3.5 border-t border-[var(--glass-border)] bg-black/5 dark:bg-black/25 flex items-center justify-between gap-2 shrink-0 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            disabled={saving}
            onClick={() => void finishOnboarding()}
            className="min-h-[44px] px-4 rounded-xl text-xs font-semibold text-[var(--muted)] hover:text-[var(--text)] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-50"
          >
            Skip
          </button>

          <div className="flex items-center gap-2">
            {step > 1 && (
              <button
                type="button"
                onClick={() => setStep((prev) => (prev > 1 ? ((prev - 1) as 1 | 2 | 3) : prev))}
                className="min-h-[44px] px-4 rounded-xl border border-[var(--glass-border)] bg-white/70 dark:bg-white/5 hover:bg-white dark:hover:bg-white/10 text-xs font-bold text-[var(--text)] flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
            )}

            {step < 3 ? (
              <button
                type="button"
                onClick={() => setStep((prev) => (prev < 3 ? ((prev + 1) as 1 | 2 | 3) : prev))}
                className="min-h-[44px] px-5 rounded-xl bg-[#053229] hover:bg-[#074337] text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer border border-[#1FA37A]/35"
              >
                <span>Next</span>
                <ArrowRight className="w-3.5 h-3.5 text-[#6EE7B7]" />
              </button>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={() => void finishOnboarding()}
                className="min-h-[44px] px-5 rounded-xl bg-[#1FA37A] hover:bg-[#10B981] text-[#042119] text-xs font-extrabold flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{saving ? 'Saving...' : 'Get Started'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
