'use client';

import React from 'react';
import { Flag } from 'lucide-react';

const PRIORITY_META_MAP: Record<
  string,
  { colorVar: string; weightClass: string; filled: boolean }
> = {
  critical: {
    colorVar: 'var(--priority-critical)',
    weightClass: 'font-semibold',
    filled: true,
  },
  urgent: {
    colorVar: 'var(--priority-urgent)',
    weightClass: 'font-medium',
    filled: true,
  },
  important: {
    colorVar: 'var(--priority-important)',
    weightClass: 'font-medium',
    filled: true,
  },
  other: {
    colorVar: 'var(--priority-other)',
    weightClass: 'font-normal',
    filled: false,
  },
};

export function getPriorityColorVar(priority?: string | null): string | null {
  const key = String(priority || '').trim().toLowerCase();
  return PRIORITY_META_MAP[key]?.colorVar || null;
}

export interface PriorityFlagProps {
  priority?: string | null;
  className?: string;
}

/**
 * Priority indicator rendered as a colored flag icon and label from the data layer.
 */
export default function PriorityFlag({ priority, className = '' }: PriorityFlagProps) {
  const clean = String(priority || '').trim();
  const meta = PRIORITY_META_MAP[clean.toLowerCase()];
  const colorVar = meta?.colorVar || 'var(--ink-secondary)';

  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs whitespace-nowrap ${
        meta?.weightClass || 'font-normal'
      } ${className}`}
      style={{ color: colorVar }}
    >
      <Flag
        className="w-3.5 h-3.5 shrink-0"
        style={{
          color: colorVar,
          fill: meta?.filled ? colorVar : 'none',
        }}
      />
      <span>{clean || '—'}</span>
    </span>
  );
}
