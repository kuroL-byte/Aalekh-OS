'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { FileText, FolderKanban, Plus, Search, X } from 'lucide-react';
import {
  NOTE_TYPE_CONFIG,
  NOTE_TYPES,
  type NoteListItem,
  type NoteType,
  type ProjectReferenceOption,
} from '@/lib/notes/types';
import { formatRelativeMonoTime } from '@/lib/notes/clientData';

interface NotesCommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  notes: NoteListItem[];
  projects: ProjectReferenceOption[];
  onSelectNote: (noteId: string) => void;
  onFilterByType: (type: NoteType) => void;
  onFilterByProject: (projectId: string) => void;
  onCreateFromTemplate: (type: NoteType) => void;
}

type CommandEntry =
  | { kind: 'create'; type: NoteType; label: string }
  | { kind: 'filter_type'; type: NoteType; label: string }
  | { kind: 'filter_project'; project: ProjectReferenceOption; label: string }
  | { kind: 'note'; note: NoteListItem; label: string };

export default function NotesCommandPalette({
  isOpen,
  onClose,
  notes,
  projects,
  onSelectNote,
  onFilterByType,
  onFilterByProject,
  onCreateFromTemplate,
}: NotesCommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  const items = useMemo<CommandEntry[]>(() => {
    const q = query.trim().toLowerCase();
    const out: CommandEntry[] = [];

    notes
      .filter(
        (n) =>
          !q ||
          n.title.toLowerCase().includes(q) ||
          (n.project_name || '').toLowerCase().includes(q) ||
          n.note_type.toLowerCase().includes(q) ||
          n.content_text.toLowerCase().includes(q)
      )
      .slice(0, 8)
      .forEach((n) => {
        out.push({ kind: 'note', note: n, label: n.title });
      });

    NOTE_TYPES.filter(
      (t) => !q || t.toLowerCase().includes(q) || `new ${t}`.toLowerCase().includes(q)
    ).forEach((t) => {
      out.push({ kind: 'create', type: t, label: `New ${t} Note from Template` });
    });

    NOTE_TYPES.filter((t) => !q || `filter ${t}`.toLowerCase().includes(q) || t.toLowerCase().includes(q))
      .slice(0, 4)
      .forEach((t) => {
        out.push({ kind: 'filter_type', type: t, label: `Filter by Type: ${t}` });
      });

    projects
      .filter(
        (p) =>
          !q ||
          p.project_name.toLowerCase().includes(q) ||
          p.project_code.toLowerCase().includes(q)
      )
      .slice(0, 5)
      .forEach((p) => {
        out.push({
          kind: 'filter_project',
          project: p,
          label: `Filter Project: ${p.project_name}`,
        });
      });

    return out;
  }, [notes, projects, query]);

  const safeSelectedIndex = Math.min(selectedIndex, Math.max(0, items.length - 1));

  const executeEntry = (entry: CommandEntry) => {
    if (entry.kind === 'note') {
      onSelectNote(entry.note.id);
    } else if (entry.kind === 'create') {
      onCreateFromTemplate(entry.type);
    } else if (entry.kind === 'filter_type') {
      onFilterByType(entry.type);
    } else if (entry.kind === 'filter_project') {
      onFilterByProject(entry.project.id);
    }
    onClose();
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          items.length === 0 ? 0 : (prev + 1) % items.length
        );
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          items.length === 0 ? 0 : (prev - 1 + items.length) % items.length
        );
      } else if (e.key === 'Enter' && items[safeSelectedIndex]) {
        e.preventDefault();
        executeEntry(items[safeSelectedIndex]);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  });

  if (!isOpen) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[130] bg-black/45 flex items-start justify-center pt-[12dvh] px-3 sm:px-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-[8px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-[#FFFFFF] dark:bg-[#102236] overflow-hidden"
      >
        <div className="px-3.5 py-2.5 border-b border-[#D8E4F0] dark:border-[#1E3A5F] flex items-center gap-2.5">
          <Search className="w-4 h-4 text-[#476582] shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder="Jump to note, filter by project/type, or create from template..."
            className="flex-1 bg-transparent text-base md:text-sm text-[#0F2742] dark:text-[#E6EFEC] placeholder:text-[#476582] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0 p-1.5 rounded-[6px] text-[#476582] hover:text-[#0F2742] dark:hover:text-[#E6EFEC] cursor-pointer flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[58dvh] overflow-y-auto divide-y divide-[#D8E4F0]/60 dark:divide-[#1E3A5F]/60">
          {items.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#476582]">
              No matching notes, templates, or projects.
            </div>
          ) : (
            items.map((entry, idx) => {
              const active = idx === safeSelectedIndex;
              return (
                <button
                  key={`${entry.kind}-${idx}-${entry.label}`}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => executeEntry(entry)}
                  className={`w-full min-h-[44px] px-3.5 py-2 text-left text-xs flex items-center justify-between gap-3 cursor-pointer ${
                    active
                      ? 'bg-[#3B82C4] text-white'
                      : 'text-[#0F2742] dark:text-[#E6EFEC] hover:bg-[#F2F7FC] dark:hover:bg-[#0B1726]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {entry.kind === 'note' && (
                      <FileText className="w-3.5 h-3.5 shrink-0 opacity-75" />
                    )}
                    {entry.kind === 'create' && (
                      <Plus className="w-3.5 h-3.5 shrink-0 text-[#3B82C4]" />
                    )}
                    {entry.kind === 'filter_type' && (
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{
                          backgroundColor: NOTE_TYPE_CONFIG[entry.type].color,
                        }}
                      />
                    )}
                    {entry.kind === 'filter_project' && (
                      <FolderKanban className="w-3.5 h-3.5 shrink-0 text-[#C8A15A]" />
                    )}
                    <span className="font-medium truncate">{entry.label}</span>
                  </div>

                  <span
                    className={`font-mono text-[10px] shrink-0 ${
                      active ? 'text-white/75' : 'text-[#476582]'
                    }`}
                  >
                    {entry.kind === 'note'
                      ? `${entry.note.note_type} · ${formatRelativeMonoTime(
                          entry.note.updated_at
                        )}`
                      : entry.kind === 'create'
                      ? 'Template'
                      : 'Filter'}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="px-3.5 py-2 border-t border-[#D8E4F0] dark:border-[#1E3A5F] bg-[#F2F7FC] dark:bg-[#0B1726] flex items-center justify-between text-[10px] font-mono text-[#476582]">
          <span>↑ ↓ Navigate · ↵ Open · Esc Close</span>
          <span>Studio Notes Command</span>
        </div>
      </div>
    </div>
  );
}
