'use client';

import React, { useState, useEffect } from 'react';
import {
  BookmarkPlus,
  X,
  ArrowUpDown,
  Filter,
  Columns3,
  Check,
  Star,
  Info,
} from 'lucide-react';
import { SavedViewSortRule } from '@/lib/savedViews';

export interface SaveViewModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (name: string, isDefault: boolean) => Promise<void>;
  currentSortRules: SavedViewSortRule[];
  currentFilters: Record<string, string[]>;
  visibleColumnsCount: number;
  initialName?: string;
  isInitialDefault?: boolean;
}

export default function SaveViewModal({
  isOpen,
  onClose,
  onSave,
  currentSortRules,
  currentFilters,
  visibleColumnsCount,
  initialName = '',
  isInitialDefault = false,
}: SaveViewModalProps) {
  const [name, setName] = useState(initialName);
  const [isDefault, setIsDefault] = useState(isInitialDefault);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      queueMicrotask(() => {
        setName(initialName || '');
        setIsDefault(isInitialDefault || false);
        setSaving(false);
      });
    }
  }, [isOpen, initialName, isInitialDefault]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    setSaving(true);
    try {
      await onSave(name.trim(), isDefault);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const activeFilterCount = Object.keys(currentFilters).filter(
    (k) => currentFilters[k]?.length > 0
  ).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-[var(--surface)] w-full max-w-lg rounded-3xl border border-[var(--border)] shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95 duration-150 text-[var(--ink)]"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[var(--row-divider)] bg-[color-mix(in_srgb,var(--accent)_7%,var(--surface))] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[var(--accent)] flex items-center justify-center text-white shadow-sm">
              <BookmarkPlus className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold tracking-tight">Save Matrix View</h3>
              <p className="text-[11px] text-[var(--ink-secondary)]">
                Capture the current multi-column sorts, filters &amp; layout for quick recall.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--ink-secondary)] hover:bg-[var(--row-divider)] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* View Name Input */}
          <div>
            <label className="text-[11px] font-bold uppercase tracking-wider text-[var(--ink-secondary)] block mb-1.5">
              View Name <span className="text-[var(--priority-critical)]">*</span>
            </label>
            <input
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., High Probability Turnkey, Priority WIP, Q4 Matrix..."
              className="w-full px-3.5 py-2.5 bg-[var(--surface)] border border-[var(--border)] rounded-xl text-xs font-semibold text-[var(--ink)] placeholder:text-[var(--ink-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/30 transition-all"
            />
          </div>

          {/* Configuration Summary Card */}
          <div className="p-3.5 rounded-2xl bg-[var(--canvas)]/60 border border-[var(--border)] space-y-3">
            <div className="flex items-center justify-between text-[11px] font-bold text-[var(--ink-secondary)]">
              <span className="flex items-center gap-1.5">
                <Info className="w-3.5 h-3.5 text-[var(--accent)]" />
                Snapshot Included in View
              </span>
              <span className="font-mono text-[10px] bg-[color-mix(in_srgb,var(--accent)_14%,var(--surface))] text-[var(--accent)] px-2 py-0.5 rounded-full">
                Active Rules
              </span>
            </div>

            {/* Sorts */}
            <div>
              <span className="text-[10px] font-mono text-[var(--ink-secondary)] uppercase block mb-1">
                Multi-Sort Sequence ({currentSortRules.length})
              </span>
              <div className="flex flex-wrap gap-1.5">
                {currentSortRules.map((sr, idx) => (
                  <span
                    key={idx}
                    className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-[color-mix(in_srgb,var(--accent)_12%,var(--surface))] text-[var(--ink)] border border-[var(--accent)]/25 flex items-center gap-1"
                  >
                    <ArrowUpDown className="w-2.5 h-2.5 text-[var(--accent)]" />
                    {sr.columnId}: {sr.direction === 'desc' ? 'Max→Min' : 'Min→Max'}
                  </span>
                ))}
                {currentSortRules.length === 0 && (
                  <span className="text-[10px] text-[var(--ink-secondary)] italic">No custom sort applied (Default)</span>
                )}
              </div>
            </div>

            {/* Filters */}
            <div>
              <span className="text-[10px] font-mono text-[var(--ink-secondary)] uppercase block mb-1">
                Active Column Filters ({activeFilterCount})
              </span>
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(currentFilters).map(([col, vals]) => {
                  if (!vals || vals.length === 0) return null;
                  return (
                    <span
                      key={col}
                      className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-[color-mix(in_srgb,var(--status-lead)_14%,var(--surface))] text-[var(--ink)] border border-[var(--status-lead)]/30 flex items-center gap-1"
                    >
                      <Filter className="w-2.5 h-2.5 text-[var(--status-lead)]" />
                      {col}: {vals.join(', ')}
                    </span>
                  );
                })}
                {activeFilterCount === 0 && (
                  <span className="text-[10px] text-[var(--ink-secondary)] italic">All rows visible (No active filters)</span>
                )}
              </div>
            </div>

            {/* Columns */}
            <div className="flex items-center justify-between text-[11px] text-[var(--ink-secondary)] pt-1 border-t border-[var(--row-divider)]">
              <span className="flex items-center gap-1">
                <Columns3 className="w-3.5 h-3.5 text-[var(--ink-secondary)]" />
                Visible Columns:
              </span>
              <span className="font-mono font-bold text-[var(--ink)]">{visibleColumnsCount} columns displayed</span>
            </div>
          </div>

          {/* Default View Checkbox */}
          <label className="flex items-center gap-2.5 cursor-pointer text-xs font-semibold select-none pt-1">
            <input
              type="checkbox"
              checked={isDefault}
              onChange={(e) => setIsDefault(e.target.checked)}
              className="w-4 h-4 rounded accent-[var(--accent)] cursor-pointer"
            />
            <span className="flex items-center gap-1.5">
              <Star className={`w-3.5 h-3.5 ${isDefault ? 'text-[var(--status-lead)] fill-[var(--status-lead)]' : 'text-[var(--ink-secondary)]'}`} />
              Set as my default opening view for this studio
            </span>
          </label>

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[var(--row-divider)]">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2 rounded-xl border border-[var(--border)] text-xs font-bold text-[var(--ink-secondary)] hover:bg-[var(--row-divider)] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !name.trim()}
              className="px-5 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-strong)] text-white text-xs font-bold shadow-md hover:shadow transition-all disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              {saving ? 'Saving View...' : 'Save View'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
