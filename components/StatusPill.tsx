'use client';

import React from 'react';

export interface StatusMeta {
  label: string;
  colorVar: string;
}

const STATUS_META_MAP: Record<string, StatusMeta> = {
  enq: { label: 'ENQ', colorVar: 'var(--status-enq)' },
  lead: { label: 'LEAD', colorVar: 'var(--status-lead)' },
  ref: { label: 'REF', colorVar: 'var(--status-ref)' },
  wip: { label: 'WIP', colorVar: 'var(--status-wip)' },
  shelved: { label: 'Shelved', colorVar: 'var(--status-shelved)' },
  shelfed: { label: 'Shelved', colorVar: 'var(--status-shelved)' },
  completed: { label: 'Completed', colorVar: 'var(--status-completed)' },
};

export function getStatusMeta(status?: string | null): StatusMeta | null {
  const key = String(status || '').trim().toLowerCase();
  if (!key) return null;
  return STATUS_META_MAP[key] || null;
}

export interface StatusPillProps {
  status?: string | null;
  className?: string;
}

/**
 * Tinted status badge with leading dot driven solely by fixed data-layer CSS variables.
 */
export default function StatusPill({ status, className = '' }: StatusPillProps) {
  const meta = getStatusMeta(status);
  const label = meta?.label || (status ? String(status).trim() : '—');
  const colorVar = meta?.colorVar || 'var(--ink-secondary)';

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${className}`}
      style={{
        backgroundColor: meta
          ? `color-mix(in srgb, ${colorVar} 14%, var(--surface))`
          : 'var(--row-divider)',
        color: meta
          ? `color-mix(in srgb, ${colorVar} 55%, var(--pill-text-mix))`
          : 'var(--ink-secondary)',
      }}
    >
      <span
        className="w-1.5 h-1.5 rounded-full shrink-0"
        style={{ backgroundColor: colorVar }}
      />
      <span>{label}</span>
    </span>
  );
}
