'use client';

import React, { useState } from 'react';
import {
  Calendar,
  Filter,
  Lock,
  Pin,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  NOTE_COLOR_CONFIG,
  NOTE_TYPE_CONFIG,
  NOTE_TYPES,
  type NoteListItem,
  type NoteType,
  type ProjectReferenceOption,
  type StudioStaffOption,
} from '@/lib/notes/types';
import { useTheme } from '@/context/ThemeContext';
import { formatRelativeMonoTime } from '@/lib/notes/clientData';

interface NotesListPaneProps {
  notes: NoteListItem[];
  selectedNoteId: string | null;
  loading: boolean;
  hasMore: boolean;
  loadingMore: boolean;
  searchQuery: string;
  filterType: NoteType | '';
  filterProjectId: string;
  filterOwnerId: string;
  filterFrom: string;
  filterTo: string;
  projects: ProjectReferenceOption[];
  staff: StudioStaffOption[];
  onSearchChange: (q: string) => void;
  onFilterTypeChange: (t: NoteType | '') => void;
  onFilterProjectChange: (pid: string) => void;
  onFilterOwnerChange: (oid: string) => void;
  onFilterDateChange: (from: string, to: string) => void;
  onClearFilters: () => void;
  onSelectNote: (noteId: string) => void;
  onTogglePin: (note: NoteListItem, e: React.MouseEvent) => void;
  onLoadMore: () => void;
  onOpenCommandPalette: () => void;
  onOpenMobileSidebar?: () => void;
}

export default function NotesListPane({
  notes,
  selectedNoteId,
  loading,
  hasMore,
  loadingMore,
  searchQuery,
  filterType,
  filterProjectId,
  filterOwnerId,
  filterFrom,
  filterTo,
  projects,
  staff,
  onSearchChange,
  onFilterTypeChange,
  onFilterProjectChange,
  onFilterOwnerChange,
  onFilterDateChange,
  onClearFilters,
  onSelectNote,
  onTogglePin,
  onLoadMore,
  onOpenCommandPalette,
  onOpenMobileSidebar,
}: NotesListPaneProps) {
  const { isDarkMode } = useTheme();
  const [showFilters, setShowFilters] = useState(false);

  const activeFilterCount =
    (filterType ? 1 : 0) +
    (filterProjectId ? 1 : 0) +
    (filterOwnerId ? 1 : 0) +
    (filterFrom || filterTo ? 1 : 0);

  return (
    <div className="h-full flex flex-col bg-[#FFFFFF] dark:bg-[#102236] border-r border-[#D8E4F0] dark:border-[#1E3A5F] text-[#0F2742] dark:text-[#E6EFEC]">
      {/* Search + Command Trigger + Filters */}
      <div className="p-3 border-b border-[#D8E4F0] dark:border-[#1E3A5F] space-y-2 shrink-0">
        <div className="flex items-center gap-1.5">
          {onOpenMobileSidebar && (
            <button
              type="button"
              onClick={onOpenMobileSidebar}
              className="md:hidden min-h-[44px] min-w-[44px] p-2 rounded-[8px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-[#F2F7FC] dark:bg-[#0B1726] text-[#1E4E79] dark:text-[#60A5FA] flex items-center justify-center shrink-0 cursor-pointer"
              aria-label="Open folders and views"
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>
          )}

          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-[#476582] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search notes..."
              className="w-full pl-8 pr-12 py-2 md:py-1.5 rounded-[8px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-[#F2F7FC] dark:bg-[#0B1726] text-base md:text-xs text-[#0F2742] dark:text-[#E6EFEC] placeholder:text-[#476582] focus:outline-none focus:border-[#3B82C4] dark:focus:border-[#60A5FA]"
            />
            <button
              type="button"
              onClick={onOpenCommandPalette}
              title="Open Command Palette (Cmd+K / Ctrl+K)"
              className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded-[6px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-white dark:bg-[#102236] font-mono text-[10px] text-[#476582] hover:text-[#0F2742] dark:hover:text-[#E6EFEC] absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
            >
              ⌘K
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowFilters((p) => !p)}
            className={`min-h-[44px] min-w-[44px] md:min-h-[32px] md:min-w-[32px] p-1.5 rounded-[8px] border flex items-center justify-center relative cursor-pointer transition-colors ${
              showFilters || activeFilterCount > 0
                ? 'border-[#3B82C4] bg-[#3B82C4]/10 text-[#1E4E79] dark:text-[#60A5FA]'
                : 'border-[#D8E4F0] dark:border-[#1E3A5F] bg-[#F2F7FC] dark:bg-[#0B1726] text-[#476582]'
            }`}
            title="Filter notes"
          >
            <Filter className="w-3.5 h-3.5" />
            {activeFilterCount > 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#3B82C4] dark:bg-[#60A5FA] text-white dark:text-[#0B1726] font-mono text-[9px] font-bold flex items-center justify-center">
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>

        {/* Compact Filter Chips / Popout */}
        {(showFilters || activeFilterCount > 0) && (
          <div className="p-2.5 rounded-[8px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-[#F2F7FC] dark:bg-[#0B1726] space-y-2 text-xs">
            <div className="grid grid-cols-2 gap-1.5">
              <select
                value={filterType}
                onChange={(e) => onFilterTypeChange((e.target.value as NoteType) || '')}
                aria-label="Filter by Type"
                className="w-full px-2 py-1.5 rounded-[6px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-white dark:bg-[#102236] text-base md:text-[11px] font-medium focus:outline-none"
              >
                <option value="">All Types</option>
                {NOTE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>

              <select
                value={filterOwnerId}
                onChange={(e) => onFilterOwnerChange(e.target.value)}
                aria-label="Filter by Owner"
                className="w-full px-2 py-1.5 rounded-[6px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-white dark:bg-[#102236] text-base md:text-[11px] font-medium focus:outline-none"
              >
                <option value="">All Owners</option>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name}
                  </option>
                ))}
              </select>
            </div>

            <select
              value={filterProjectId}
              onChange={(e) => onFilterProjectChange(e.target.value)}
              aria-label="Filter by Project"
              className="w-full px-2 py-1.5 rounded-[6px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-white dark:bg-[#102236] text-base md:text-[11px] font-medium focus:outline-none"
            >
              <option value="">All Projects</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.project_code} · {p.project_name}
                </option>
              ))}
            </select>

            <div className="grid grid-cols-2 gap-1.5 items-center">
              <div className="relative">
                <input
                  type="date"
                  value={filterFrom}
                  onChange={(e) => onFilterDateChange(e.target.value, filterTo)}
                  aria-label="From date"
                  className="w-full px-2 py-1 rounded-[6px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-white dark:bg-[#102236] font-mono text-base md:text-[11px] focus:outline-none"
                />
              </div>
              <div className="relative">
                <input
                  type="date"
                  value={filterTo}
                  onChange={(e) => onFilterDateChange(filterFrom, e.target.value)}
                  aria-label="To date"
                  className="w-full px-2 py-1 rounded-[6px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-white dark:bg-[#102236] font-mono text-base md:text-[11px] focus:outline-none"
                />
              </div>
            </div>

            {activeFilterCount > 0 && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={onClearFilters}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#D64545] hover:underline cursor-pointer"
                >
                  <X className="w-3 h-3" /> Clear filters
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Note List Rows */}
      <div className="flex-1 overflow-y-auto divide-y divide-[#D8E4F0] dark:divide-[#1E3A5F]">
        {loading && notes.length === 0 ? (
          <div className="p-3 space-y-2.5">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="p-3 rounded-[8px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-[#F2F7FC]/70 dark:bg-[#0B1726]/60 space-y-2 animate-pulse"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="h-3.5 w-14 rounded bg-[#D8E4F0] dark:bg-[#1E3A5F]" />
                  <div className="h-3 w-8 rounded bg-[#D8E4F0] dark:bg-[#1E3A5F]" />
                </div>
                <div className="h-4 w-3/4 rounded bg-[#D8E4F0] dark:bg-[#1E3A5F]" />
                <div className="h-3 w-full rounded bg-[#D8E4F0] dark:bg-[#1E3A5F]" />
              </div>
            ))}
          </div>
        ) : notes.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <Calendar className="w-7 h-7 mx-auto text-[#476582]/60" />
            <p className="text-xs font-semibold text-[#0F2742] dark:text-[#E6EFEC]">
              No matching notes
            </p>
            <p className="text-[11px] text-[#476582]">
              Try clearing active filters or create a fresh note using <strong>+ New Note</strong>.
            </p>
          </div>
        ) : (
          <>
            {notes.map((note) => {
              const cfg = NOTE_TYPE_CONFIG[note.note_type] || NOTE_TYPE_CONFIG.Design;
              const isSelected = note.id === selectedNoteId;
              const colorKey = note.color || 'default';
              const colorCfg =
                colorKey !== 'default' ? NOTE_COLOR_CONFIG[colorKey] : null;
              return (
                <div
                  key={note.id}
                  onClick={() => onSelectNote(note.id)}
                  style={
                    colorCfg
                      ? {
                          backgroundColor: isDarkMode ? colorCfg.darkBg : colorCfg.lightBg,
                        }
                      : undefined
                  }
                  className={`px-3.5 py-3 cursor-pointer transition-colors relative group ${
                    isSelected
                      ? colorCfg
                        ? 'border-l-[3px] border-l-[#3B82C4] dark:border-l-[#60A5FA] ring-1 ring-inset ring-[#3B82C4]/30'
                        : 'bg-[#F2F7FC] dark:bg-[#0B1726] border-l-[3px] border-l-[#3B82C4] dark:border-l-[#60A5FA]'
                      : colorCfg
                      ? 'hover:brightness-95 border-l-[3px] border-l-transparent'
                      : 'hover:bg-[#F2F7FC]/65 dark:hover:bg-[#0B1726]/55 border-l-[3px] border-l-transparent'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[6px] text-[10px] font-bold tracking-tight shrink-0"
                        style={{
                          backgroundColor: cfg.bgSoft,
                          color: cfg.color,
                        }}
                      >
                        <span
                          className="w-1.5 h-1.5 rounded-full"
                          style={{ backgroundColor: cfg.color }}
                        />
                        {cfg.label}
                      </span>

                      {note.visibility === 'private' && (
                        <Lock
                          className="w-3 h-3 text-[#476582] shrink-0"
                          aria-label="Private note"
                        />
                      )}

                      {note.project_name && (
                        <span className="text-[10px] font-medium text-[#476582] truncate">
                          {note.project_name}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-mono text-[10px] text-[#476582]">
                        {formatRelativeMonoTime(note.updated_at)}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => onTogglePin(note, e)}
                        className={`p-1 rounded-[6px] transition-opacity cursor-pointer ${
                          note.is_pinned
                            ? 'text-[#C8A15A] opacity-100'
                            : 'text-[#476582] opacity-0 group-hover:opacity-100 hover:text-[#0F2742] dark:hover:text-[#E6EFEC]'
                        }`}
                        title={note.is_pinned ? 'Unpin note' : 'Pin note'}
                      >
                        <Pin
                          className={`w-3 h-3 ${note.is_pinned ? 'fill-current' : ''}`}
                        />
                      </button>
                    </div>
                  </div>

                  <h3 className="text-xs font-bold text-[#0F2742] dark:text-[#E6EFEC] truncate">
                    {note.title || 'Untitled Note'}
                  </h3>

                  <p className="text-[11px] text-[#476582] truncate mt-0.5">
                    {note.content_text || 'Empty note...'}
                  </p>
                </div>
              );
            })}

            {hasMore && (
              <div className="p-3 flex justify-center">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={onLoadMore}
                  className="min-h-[44px] md:min-h-[34px] px-4 py-1.5 rounded-[8px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-[#F2F7FC] dark:bg-[#0B1726] hover:bg-white dark:hover:bg-[#102236] font-mono text-xs font-semibold text-[#1E4E79] dark:text-[#60A5FA] cursor-pointer disabled:opacity-50"
                >
                  {loadingMore ? 'Loading...' : 'Load more'}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
