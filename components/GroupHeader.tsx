'use client';

import React from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import StatusPill, { getStatusMeta } from '@/components/StatusPill';
import PriorityFlag from '@/components/PriorityFlag';
import { getHighlightDisplayName, getHighlightTheme } from '@/lib/projectHighlights';

export interface GroupHeaderProps {
  groupKey: string;
  groupBy: 'status' | 'priority' | 'color' | 'segregation' | 'typology' | 'project_owner' | 'none';
  count: number;
  isCollapsed: boolean;
  colSpan: number;
  onToggle: () => void;
  formattedTotal?: string | null;
  onDragOver?: React.DragEventHandler<HTMLTableRowElement>;
  onDragLeave?: React.DragEventHandler<HTMLTableRowElement>;
  onDrop?: React.DragEventHandler<HTMLTableRowElement>;
  isDropTarget?: boolean;
}

/**
 * Pipeline Matrix group header row with 9% status tint, 3px left accent border, StatusPill, and item count.
 */
export default function GroupHeader({
  groupKey,
  groupBy,
  count,
  isCollapsed,
  colSpan,
  onToggle,
  formattedTotal,
  onDragOver,
  onDragLeave,
  onDrop,
  isDropTarget = false,
}: GroupHeaderProps) {
  const statusMeta = groupBy === 'status' ? getStatusMeta(groupKey) : null;
  const colorMeta = groupBy === 'color' ? getHighlightTheme(groupKey) : null;
  const rowStyle: React.CSSProperties = statusMeta
    ? {
        backgroundColor: isDropTarget
          ? `color-mix(in srgb, ${statusMeta.colorVar} 24%, var(--surface))`
          : `color-mix(in srgb, ${statusMeta.colorVar} 9%, var(--surface))`,
        boxShadow: isDropTarget
          ? `inset 4px 0 0 ${statusMeta.colorVar}, inset 0 0 0 1px ${statusMeta.colorVar}`
          : `inset 3px 0 0 ${statusMeta.colorVar}`,
      }
    : colorMeta && colorMeta.id !== 'none'
    ? {
        backgroundColor: isDropTarget
          ? `color-mix(in srgb, ${colorMeta.swatchHex} 32%, var(--surface))`
          : `color-mix(in srgb, ${colorMeta.swatchHex} 14%, var(--surface))`,
        boxShadow: isDropTarget
          ? `inset 4px 0 0 ${colorMeta.accentHex}, inset 0 0 0 1px ${colorMeta.accentHex}`
          : `inset 3px 0 0 ${colorMeta.accentHex}`,
      }
    : {
        backgroundColor: 'color-mix(in srgb, var(--ink) 3%, var(--surface))',
      };

  const displayLabel =
    groupBy === 'color' ? getHighlightDisplayName(groupKey) : groupKey;

  return (
    <tr
      style={rowStyle}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      className={`border-y border-[var(--row-divider)] transition-colors ${
        isDropTarget ? 'ring-1 ring-[var(--accent)]' : ''
      }`}
    >
      <td colSpan={colSpan} className="px-3 py-1.5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onToggle}
            className="inline-flex items-center gap-2 text-xs font-medium text-[var(--ink)] cursor-pointer"
          >
            {isCollapsed ? (
              <ChevronRight className="w-3.5 h-3.5 text-[var(--ink-secondary)]" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-[var(--ink-secondary)]" />
            )}
            {statusMeta ? (
              <StatusPill status={groupKey} />
            ) : groupBy === 'priority' ? (
              <PriorityFlag priority={groupKey === 'Unset' ? '' : groupKey} />
            ) : colorMeta ? (
              <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--ink)]">
                <span
                  className="w-2.5 h-2.5 rounded-full border border-black/20 shrink-0"
                  style={{
                    backgroundColor:
                      colorMeta.id === 'none' ? 'transparent' : colorMeta.accentHex,
                  }}
                />
                <span>{displayLabel}</span>
              </span>
            ) : (
              <span className="font-semibold text-[var(--ink)]">{groupKey}</span>
            )}
            <span className="font-mono text-[11px] text-[var(--ink-secondary)]">
              {count}
            </span>
            {isDropTarget && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--accent)] text-white">
                Drop to move to {displayLabel}
              </span>
            )}
          </button>

          {formattedTotal && (
            <span className="font-mono text-xs text-[var(--ink-secondary)]">
              {formattedTotal}
            </span>
          )}
        </div>
      </td>
    </tr>
  );
}
