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
import { SavedMatrixView, SavedViewSortRule } from '@/lib/savedViews';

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
      setName(initialName || '');
      setIsDefault(isInitialDefault || false);
      setSaving(false);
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
        className="bg-[#FAF8F5] dark:bg-[#0E1E1B] w-full max-w-lg rounded-3xl border border-[#A78D78]/30 shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95 duration-150 text-[#053229] dark:text-[#E1D4C2]"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#A78D78]/20 bg-[#F2EDE4]/60 dark:bg-[#071613] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#053229] dark:bg-[#72B0AB]/20 flex items-center justify-center text-[#E1D4C2] dark:text-[#72B0AB] shadow-sm">
              <BookmarkPlus className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold tracking-tight">Save Matrix View</h3>
              <p className="text-[11px] text-[#355E58] dark:text-[#BCDDDC]/80">
                Capture the current multi-column sorts, filters &amp; layout for quick recall.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#355E58] hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* View Name Input */}
          <div>
            <label className="text-[11px] font-bold uppercase tracking-wider text-[#355E58] dark:text-[#BCDDDC] block mb-1.5">
              View Name <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., High Probability Turnkey, Priority WIP, Q4 Matrix..."
              className="w-full px-3.5 py-2.5 bg-white dark:bg-black/20 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] dark:text-white placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-[#053229] dark:focus:ring-[#72B0AB] transition-all"
            />
          </div>

          {/* Configuration Summary Card */}
          <div className="p-3.5 rounded-2xl bg-white/70 dark:bg-white/5 border border-[#A78D78]/20 space-y-3">
            <div className="flex items-center justify-between text-[11px] font-bold text-[#355E58] dark:text-[#BCDDDC]">
              <span className="flex items-center gap-1.5">
                <Info className="w-3.5 h-3.5 text-[#72B0AB]" />
                Snapshot Included in View
              </span>
              <span className="font-mono text-[10px] bg-[#053229]/10 text-[#053229] dark:text-[#BCDDDC] px-2 py-0.5 rounded-full">
                Active Rules
              </span>
            </div>

            {/* Sorts */}
            <div>
              <span className="text-[10px] font-mono text-[#A78D78] uppercase block mb-1">
                Multi-Sort Sequence ({currentSortRules.length})
              </span>
              <div className="flex flex-wrap gap-1.5">
                {currentSortRules.map((sr, idx) => (
                  <span
                    key={idx}
                    className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-[#053229]/10 dark:bg-[#72B0AB]/20 text-[#053229] dark:text-[#BCDDDC] border border-[#053229]/20 flex items-center gap-1"
                  >
                    <ArrowUpDown className="w-2.5 h-2.5 text-[#72B0AB]" />
                    {sr.columnId}: {sr.direction === 'desc' ? 'Max→Min' : 'Min→Max'}
                  </span>
                ))}
                {currentSortRules.length === 0 && (
                  <span className="text-[10px] text-zinc-400 italic">No custom sort applied (Default)</span>
                )}
              </div>
            </div>

            {/* Filters */}
            <div>
              <span className="text-[10px] font-mono text-[#A78D78] uppercase block mb-1">
                Active Column Filters ({activeFilterCount})
              </span>
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(currentFilters).map(([col, vals]) => {
                  if (!vals || vals.length === 0) return null;
                  return (
                    <span
                      key={col}
                      className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-amber-500/10 text-amber-800 dark:text-amber-200 border border-amber-500/30 flex items-center gap-1"
                    >
                      <Filter className="w-2.5 h-2.5 text-amber-600" />
                      {col}: {vals.join(', ')}
                    </span>
                  );
                })}
                {activeFilterCount === 0 && (
                  <span className="text-[10px] text-zinc-400 italic">All rows visible (No active filters)</span>
                )}
              </div>
            </div>

            {/* Columns */}
            <div className="flex items-center justify-between text-[11px] text-[#355E58] dark:text-[#BCDDDC] pt-1 border-t border-[#A78D78]/15">
              <span className="flex items-center gap-1">
                <Columns3 className="w-3.5 h-3.5 text-[#A78D78]" />
                Visible Columns:
              </span>
              <span className="font-mono font-bold">{visibleColumnsCount} columns displayed</span>
            </div>
          </div>

          {/* Default View Checkbox */}
          <label className="flex items-center gap-2.5 cursor-pointer text-xs font-semibold select-none pt-1">
            <input
              type="checkbox"
              checked={isDefault}
              onChange={(e) => setIsDefault(e.target.checked)}
              className="w-4 h-4 rounded text-[#053229] accent-[#053229] dark:accent-[#72B0AB] cursor-pointer"
            />
            <span className="flex items-center gap-1.5">
              <Star className={`w-3.5 h-3.5 ${isDefault ? 'text-amber-500 fill-amber-500' : 'text-zinc-400'}`} />
              Set as my default opening view for this studio
            </span>
          </label>

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#A78D78]/20">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2 rounded-xl border border-[#A78D78]/30 text-xs font-bold text-[#355E58] dark:text-[#BCDDDC] hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !name.trim()}
              className="px-5 py-2 rounded-xl bg-[#053229] hover:bg-[#074337] dark:bg-[#72B0AB] dark:hover:bg-[#5fa5a0] text-[#FAF8F5] dark:text-[#053229] text-xs font-bold shadow-md hover:shadow transition-all disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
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

