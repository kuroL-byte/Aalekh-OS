'use client';

import React from 'react';
import { AtSign } from 'lucide-react';

export interface MentionProfileOption {
  id: string;
  full_name: string;
  email: string;
  department?: string | null;
}

/**
 * Finds an active `@query` token ending at `cursorPos` inside `value`.
 */
export function getActiveMentionToken(
  value: string,
  cursorPos?: number | null
): { start: number; end: number; query: string } | null {
  const pos = typeof cursorPos === 'number' && cursorPos >= 0 ? cursorPos : value.length;
  const before = value.slice(0, pos);
  // Match `@` at start or after whitespace/open-paren, followed by up to 24 non-`@`/newline chars
  const match = before.match(/(?:^|[\s,(])@([^\s@][^@\n]{0,24})?$/) || before.match(/(?:^|[\s,(])@$/);
  if (!match) return null;
  const atIndex = before.lastIndexOf('@');
  if (atIndex === -1) return null;
  const afterAt = before.slice(atIndex + 1);
  if (afterAt.includes('\n')) return null;
  return {
    start: atIndex,
    end: pos,
    query: afterAt,
  };
}

/**
 * Replaces the active `@query` span with `@Full Name ` and returns updated value & cursor position.
 */
export function insertMentionIntoText(
  value: string,
  token: { start: number; end: number },
  profile: MentionProfileOption
): { nextValue: string; nextCursor: number } {
  const insertText = `@${profile.full_name} `;
  const nextValue = value.slice(0, token.start) + insertText + value.slice(token.end);
  return {
    nextValue,
    nextCursor: token.start + insertText.length,
  };
}

interface MentionSuggestionPopoverProps {
  query: string | null;
  profiles: MentionProfileOption[];
  onSelect: (profile: MentionProfileOption) => void;
  positionClass?: string;
}

export default function MentionSuggestionPopover({
  query,
  profiles,
  onSelect,
  positionClass = 'bottom-full left-0 mb-1.5',
}: MentionSuggestionPopoverProps) {
  if (query === null) return null;

  const q = query.trim().toLowerCase();
  const filtered = profiles
    .filter((p) => {
      if (!q) return true;
      return (
        (p.full_name || '').toLowerCase().includes(q) ||
        (p.email || '').toLowerCase().includes(q) ||
        (p.department || '').toLowerCase().includes(q)
      );
    })
    .slice(0, 6);

  if (filtered.length === 0) return null;

  return (
    <div
      className={`absolute ${positionClass} z-[130] w-64 max-w-[90vw] glass-panel border border-sky-400/35 rounded-xl shadow-2xl p-1.5 space-y-0.5 animate-in fade-in zoom-in-95 duration-100`}
    >
      <div className="px-2 py-1 text-[9px] font-mono uppercase tracking-wider text-slate-500 dark:text-sky-300 flex items-center gap-1 border-b border-slate-200/70 dark:border-white/10">
        <AtSign className="w-2.5 h-2.5" />
        <span>Mention &amp; Email Notify</span>
      </div>
      <div className="max-h-44 overflow-y-auto space-y-0.5">
        {filtered.map((p) => (
          <button
            key={p.id}
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              onSelect(p);
            }}
            className="w-full px-2 py-1.5 rounded-lg text-left hover:bg-sky-500/15 dark:hover:bg-sky-500/20 flex items-center justify-between gap-2 transition-colors cursor-pointer"
          >
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                {p.full_name}
              </div>
              <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate">
                {p.email}
              </div>
            </div>
            <span className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-white/10 text-[9px] font-mono uppercase text-slate-700 dark:text-sky-300 shrink-0">
              {p.department || 'Studio'}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
