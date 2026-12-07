'use client';

import React, { useState } from 'react';
import {
  ChevronDown,
  FileText,
  Inbox,
  Pin,
  Plus,
  Share2,
  User,
  X,
} from 'lucide-react';
import {
  NOTE_TYPE_CONFIG,
  NOTE_TYPES,
  type NotesCountsSummary,
  type NoteSmartView,
  type NoteType,
} from '@/lib/notes/types';

interface NotesLeftSidebarProps {
  activeView: NoteSmartView;
  activeType: NoteType | '';
  counts: NotesCountsSummary;
  onSelectView: (view: NoteSmartView) => void;
  onSelectType: (type: NoteType | '') => void;
  onCreateNote: (type: NoteType, useTemplate?: boolean) => void;
  onCloseMobile?: () => void;
}

export default function NotesLeftSidebar({
  activeView,
  activeType,
  counts,
  onSelectView,
  onSelectType,
  onCreateNote,
  onCloseMobile,
}: NotesLeftSidebarProps) {
  const [templateMenuOpen, setTemplateMenuOpen] = useState(false);

  const smartViews: Array<{
    id: NoteSmartView;
    label: string;
    icon: React.ElementType;
    count: number;
  }> = [
    { id: 'all', label: 'All', icon: Inbox, count: counts.all },
    { id: 'pinned', label: 'Pinned', icon: Pin, count: counts.pinned },
    { id: 'mine', label: 'Mine', icon: User, count: counts.mine },
    { id: 'shared', label: 'Shared', icon: Share2, count: counts.shared },
  ];

  return (
    <div className="h-full flex flex-col bg-[#053229] text-white select-none border-r border-[#0A4A3C]">
      {/* Brand / Header + Mobile Close */}
      <div className="px-4 py-3.5 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-6 h-6 rounded-[8px] bg-[#1FA37A] text-[#053229] flex items-center justify-center shrink-0">
            <FileText className="w-3.5 h-3.5" />
          </div>
          <span className="font-bold text-sm tracking-tight truncate">Notes</span>
        </div>

        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            className="md:hidden min-h-[44px] min-w-[44px] p-2 rounded-[8px] text-white/75 hover:text-white hover:bg-[#0A4A3C] flex items-center justify-center cursor-pointer"
            aria-label="Close navigation sheet"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Primary CTA + Template Picker */}
      <div className="p-3 relative shrink-0">
        <div className="flex items-stretch rounded-[8px] overflow-hidden border border-[#1FA37A]/50">
          <button
            type="button"
            onClick={() => {
              onCreateNote(activeType || 'Design', true);
              onCloseMobile?.();
            }}
            className="flex-1 min-h-[44px] md:min-h-[36px] px-3 py-2 bg-[#1FA37A] hover:bg-[#2DBE8C] text-[#053229] font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
            <span>+ New Note</span>
          </button>
          <button
            type="button"
            onClick={() => setTemplateMenuOpen((p) => !p)}
            aria-label="Choose note template"
            className="min-h-[44px] md:min-h-[36px] px-2.5 bg-[#0A4A3C] hover:bg-[#116150] text-white border-l border-white/15 flex items-center justify-center cursor-pointer"
          >
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform ${
                templateMenuOpen ? 'rotate-180' : ''
              }`}
            />
          </button>
        </div>

        {templateMenuOpen && (
          <div className="absolute left-3 right-3 top-full mt-1.5 z-40 rounded-[8px] bg-[#0B1613] border border-[#1A332D] p-1.5 space-y-0.5">
            <div className="px-2 py-1 text-[10px] font-mono uppercase tracking-wider text-white/50">
              Start From Template
            </div>
            {NOTE_TYPES.map((t) => {
              const cfg = NOTE_TYPE_CONFIG[t];
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setTemplateMenuOpen(false);
                    onCreateNote(t, true);
                    onCloseMobile?.();
                  }}
                  className="w-full min-h-[44px] md:min-h-0 px-2.5 py-1.5 rounded-[6px] hover:bg-[#0A4A3C] text-left text-xs flex items-center gap-2 cursor-pointer"
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: cfg.color }}
                  />
                  <span className="font-semibold text-white">{cfg.label}</span>
                  <span className="text-[10px] text-white/55 truncate ml-auto">
                    Template
                  </span>
                </button>
              );
            })}
            <div className="border-t border-white/10 pt-1 mt-1">
              <button
                type="button"
                onClick={() => {
                  setTemplateMenuOpen(false);
                  onCreateNote('Design', false);
                  onCloseMobile?.();
                }}
                className="w-full min-h-[44px] md:min-h-0 px-2.5 py-1.5 rounded-[6px] hover:bg-[#0A4A3C] text-left text-xs text-white/80 cursor-pointer"
              >
                Blank Note (No Template)
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Scrollable Navigation Sections */}
      <div className="flex-1 overflow-y-auto px-2.5 pb-4 space-y-4">
        {/* Smart Views */}
        <div className="space-y-0.5">
          <div className="px-2 py-1 text-[10px] font-mono uppercase tracking-wider text-white/45">
            Views
          </div>
          {smartViews.map((v) => {
            const Icon = v.icon;
            const isActive = activeView === v.id && !activeType;
            return (
              <button
                key={v.id}
                type="button"
                onClick={() => {
                  onSelectType('');
                  onSelectView(v.id);
                  onCloseMobile?.();
                }}
                className={`w-full min-h-[44px] md:min-h-[34px] px-2.5 py-1.5 rounded-[8px] text-xs font-medium flex items-center justify-between transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#0A4A3C] text-white border border-white/15'
                    : 'text-white/75 hover:bg-[#0A4A3C]/60 hover:text-white border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Icon
                    className={`w-3.5 h-3.5 shrink-0 ${
                      isActive ? 'text-[#1FA37A]' : 'text-white/60'
                    }`}
                  />
                  <span className="truncate">{v.label}</span>
                </span>
                <span className="font-mono text-[11px] text-white/65 tabular-nums">
                  {v.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="h-px bg-white/10 mx-1" />

        {/* Note Types */}
        <div className="space-y-0.5">
          <div className="px-2 py-1 text-[10px] font-mono uppercase tracking-wider text-white/45 flex items-center justify-between">
            <span>Note Types</span>
            {activeType && (
              <button
                type="button"
                onClick={() => onSelectType('')}
                className="text-[10px] text-[#1FA37A] hover:underline cursor-pointer normal-case"
              >
                Reset
              </button>
            )}
          </div>

          {NOTE_TYPES.map((typeKey) => {
            const cfg = NOTE_TYPE_CONFIG[typeKey];
            const isSelected = activeType === typeKey;
            return (
              <button
                key={typeKey}
                type="button"
                onClick={() => {
                  onSelectType(isSelected ? '' : typeKey);
                  onCloseMobile?.();
                }}
                className={`w-full min-h-[44px] md:min-h-[34px] px-2.5 py-1.5 rounded-[8px] text-xs font-medium flex items-center justify-between transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[#0A4A3C] text-white border border-white/15'
                    : 'text-white/75 hover:bg-[#0A4A3C]/60 hover:text-white border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: cfg.color }}
                  />
                  <span className="truncate">{cfg.label}</span>
                </span>
                <span className="font-mono text-[11px] text-white/65 tabular-nums">
                  {counts.byType[typeKey] ?? 0}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
