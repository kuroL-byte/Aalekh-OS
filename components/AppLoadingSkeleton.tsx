import React from 'react';

interface SkeletonBlockProps {
  className?: string;
  tone?: 'surface' | 'sidebar';
}

export function SkeletonBlock({
  className = '',
  tone = 'surface',
}: SkeletonBlockProps) {
  return (
    <div
      aria-hidden="true"
      className={`${
        tone === 'sidebar' ? 'skeleton-shimmer-sidebar' : 'skeleton-shimmer'
      } rounded-lg ${className}`}
    />
  );
}

/**
 * Reusable inner page skeleton displayed inside EnterpriseAppShell
 * during Next.js route transitions (`app/loading.tsx`) and inside AppBootSkeleton.
 */
export function WorkspaceContentSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading workspace content"
      className="w-full p-3 sm:p-5 space-y-5"
    >
      {/* Top Banner Card Skeleton */}
      <div className="glass-card-static rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <SkeletonBlock className="w-11 h-11 rounded-xl shrink-0" />
          <div className="space-y-2 flex-1 min-w-0">
            <SkeletonBlock className="h-5 w-48 sm:w-64 rounded-md" />
            <SkeletonBlock className="h-3.5 w-64 sm:w-80 rounded-md" />
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <SkeletonBlock className="h-9 w-24 rounded-xl" />
          <SkeletonBlock className="h-9 w-32 rounded-xl" />
        </div>
      </div>

      {/* 4-Card KPI Summary Strip Skeleton */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="glass-card-static rounded-2xl p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <SkeletonBlock className="h-3 w-24 rounded" />
              <SkeletonBlock className="h-7 w-7 rounded-lg" />
            </div>
            <SkeletonBlock className="h-7 w-28 rounded-md" />
            <SkeletonBlock className="h-3 w-36 rounded" />
          </div>
        ))}
      </div>

      {/* Main Split Workspace: Left Table / Project Grid + Right Activity Rail */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 glass-card-static rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border)]">
            <div className="flex items-center gap-2">
              <SkeletonBlock className="h-8 w-24 rounded-xl" />
              <SkeletonBlock className="h-8 w-28 rounded-xl" />
              <SkeletonBlock className="h-8 w-20 rounded-xl" />
            </div>
            <SkeletonBlock className="h-8 w-44 rounded-xl" />
          </div>

          <div className="space-y-3">
            {[0, 1, 2, 3, 4, 5].map((row) => (
              <div
                key={row}
                className="flex items-center justify-between gap-4 py-2.5 border-b border-[var(--row-divider)] last:border-b-0"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <SkeletonBlock className="w-8 h-8 rounded-xl shrink-0" />
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <SkeletonBlock className="h-3.5 w-3/5 rounded" />
                    <SkeletonBlock className="h-2.5 w-2/5 rounded" />
                  </div>
                </div>
                <div className="hidden sm:flex items-center gap-2.5 shrink-0">
                  <SkeletonBlock className="h-6 w-20 rounded-full" />
                  <SkeletonBlock className="h-6 w-16 rounded-lg" />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-4 space-y-4">
          <div className="glass-card-static rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <SkeletonBlock className="h-4 w-32 rounded" />
              <SkeletonBlock className="h-5 w-14 rounded-full" />
            </div>
            {[0, 1, 2, 3].map((item) => (
              <div key={item} className="flex items-start gap-2.5 py-1.5">
                <SkeletonBlock className="w-2.5 h-2.5 rounded-full mt-1 shrink-0" />
                <div className="space-y-1.5 flex-1">
                  <SkeletonBlock className="h-3 w-4/5 rounded" />
                  <SkeletonBlock className="h-2.5 w-1/2 rounded" />
                </div>
              </div>
            ))}
          </div>

          <div className="glass-card-static rounded-2xl p-4 space-y-3">
            <SkeletonBlock className="h-4 w-28 rounded" />
            <SkeletonBlock className="h-24 w-full rounded-xl" />
          </div>
        </div>
      </div>

      <span className="sr-only">Loading Studio OS workspace...</span>
    </div>
  );
}

/**
 * Full-viewport skeleton displayed when the app initially hydrates auth/session
 * or redirects between protected workspace routes.
 */
export function AppBootSkeleton({
  variant = 'workspace',
}: {
  variant?: 'workspace' | 'login';
}) {
  if (variant === 'login') {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Loading login portal"
        className="min-h-[100dvh] w-full flex items-center justify-center p-4 relative"
      >
        <div className="app-bg fixed inset-0 -z-10 pointer-events-none" aria-hidden="true" />
        <div className="glass-panel w-full max-w-md rounded-3xl p-7 sm:p-8 space-y-5">
          <div className="flex items-center gap-3">
            <SkeletonBlock className="w-11 h-11 rounded-2xl shrink-0" />
            <div className="space-y-2 flex-1">
              <SkeletonBlock className="h-5 w-40 rounded-md" />
              <SkeletonBlock className="h-3 w-52 rounded-md" />
            </div>
          </div>
          <div className="space-y-3 pt-2">
            <SkeletonBlock className="h-11 w-full rounded-xl" />
            <SkeletonBlock className="h-11 w-full rounded-xl" />
            <SkeletonBlock className="h-11 w-full rounded-xl" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      style={{ '--sidebar-w': '248px' } as React.CSSProperties}
      role="status"
      aria-busy="true"
      aria-label="Loading Archemist Studio OS"
      className="min-h-[100dvh] lg:h-[100dvh] w-full flex text-[var(--text)] antialiased relative overflow-hidden"
    >
      <div className="app-bg fixed inset-0 -z-10 pointer-events-none" aria-hidden="true" />

      {/* Desktop Floating Glass Sidebar Skeleton */}
      <aside className="hidden lg:flex fixed left-3 top-3 bottom-3 w-[248px] glass-sidebar rounded-3xl p-3.5 flex-col justify-between z-20">
        <div className="space-y-4">
          <div className="flex items-center gap-2.5 px-1.5 py-1">
            <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center text-white font-black text-sm shrink-0">
              A
            </div>
            <div className="space-y-1.5 flex-1">
              <SkeletonBlock tone="sidebar" className="h-3.5 w-28" />
              <SkeletonBlock tone="sidebar" className="h-2.5 w-20 opacity-75" />
            </div>
          </div>

          <SkeletonBlock tone="sidebar" className="h-9 w-full rounded-xl opacity-85" />

          <div className="space-y-2 pt-2">
            {[0, 1, 2, 3, 4, 5, 6].map((item) => (
              <div key={item} className="flex items-center gap-2.5 px-2 py-1.5">
                <SkeletonBlock tone="sidebar" className="w-4 h-4 rounded shrink-0" />
                <SkeletonBlock
                  tone="sidebar"
                  className={`h-3.5 rounded ${
                    item % 2 === 0 ? 'w-32' : 'w-24'
                  }`}
                />
              </div>
            ))}
          </div>
        </div>

        <div className="pt-3 border-t border-white/15 flex items-center gap-2.5 px-1.5">
          <SkeletonBlock tone="sidebar" className="w-8 h-8 rounded-full shrink-0" />
          <div className="space-y-1.5 flex-1">
            <SkeletonBlock tone="sidebar" className="h-3 w-24" />
            <SkeletonBlock tone="sidebar" className="h-2.5 w-16 opacity-75" />
          </div>
        </div>
      </aside>

      {/* Main Content Column Skeleton matching EnterpriseAppShell */}
      <div className="shell-main-column flex-1 flex flex-col min-w-0 min-h-[100dvh] lg:h-[100dvh] p-2.5 sm:p-3 gap-2.5 relative z-10">
        {/* TopBar Skeleton */}
        <div className="h-12 shrink-0 rounded-2xl glass-card-static px-3 sm:px-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <SkeletonBlock className="lg:hidden w-8 h-8 rounded-xl" />
            <SkeletonBlock className="h-7 w-40 sm:w-56 rounded-xl" />
          </div>
          <div className="flex items-center gap-2">
            <SkeletonBlock className="h-7 w-20 rounded-xl hidden sm:block" />
            <SkeletonBlock className="h-8 w-8 rounded-xl" />
            <SkeletonBlock className="h-8 w-8 rounded-xl" />
            <SkeletonBlock className="h-8 w-8 rounded-full" />
          </div>
        </div>

        {/* Workspace Stage */}
        <main className="flex-1 min-h-0 overflow-hidden rounded-3xl glass-panel">
          <WorkspaceContentSkeleton />
        </main>
      </div>

      <span className="sr-only">Loading Archemist Studio OS...</span>
    </div>
  );
}
