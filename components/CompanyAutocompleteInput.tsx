'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Building2, Check, Sparkles } from 'lucide-react';

export interface CompanySuggestionOption {
  name: string;
  count?: number;
}

interface CompanyAutocompleteInputProps {
  value: string;
  suggestions: CompanySuggestionOption[];
  onChange?: (nextValue: string) => void;
  onCommit?: (finalValue: string) => void;
  onClick?: (e: React.MouseEvent<HTMLInputElement>) => void;
  onDoubleClick?: (e: React.MouseEvent<HTMLInputElement>) => void;
  readOnly?: boolean;
  required?: boolean;
  placeholder?: string;
  className?: string;
  title?: string;
  emptyShowAll?: boolean;
  dataRowId?: string;
}

function renderHighlightedMatch(text: string, query: string) {
  const q = query.trim();
  if (!q) return text;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return text;
  const before = text.slice(0, idx);
  const match = text.slice(idx, idx + q.length);
  const after = text.slice(idx + q.length);
  return (
    <>
      {before}
      <span className="bg-amber-200/70 text-[#053229] font-extrabold rounded-xs px-0.5">
        {match}
      </span>
      {after}
    </>
  );
}

export default function CompanyAutocompleteInput({
  value,
  suggestions,
  onChange,
  onCommit,
  onClick,
  onDoubleClick,
  readOnly = false,
  required = false,
  placeholder = 'Company...',
  className = '',
  title,
  emptyShowAll = false,
  dataRowId,
}: CompanyAutocompleteInputProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [draft, setDraft] = useState<string>(value || '');
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [isFocused, setIsFocused] = useState<boolean>(false);
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [dropdownRect, setDropdownRect] = useState<{
    top: number;
    left: number;
    width: number;
    openUpwards: boolean;
  } | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Keep draft synchronized with external value when not actively typing
  useEffect(() => {
    if (!isFocused) {
      setDraft(value || '');
    }
  }, [value, isFocused]);

  const updatePosition = useCallback(() => {
    if (!inputRef.current) return;
    const rect = inputRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUpwards = spaceBelow < 230 && rect.top > 240;
    setDropdownRect({
      top: openUpwards ? rect.top - 4 : rect.bottom + 4,
      left: Math.max(8, Math.min(rect.left, window.innerWidth - Math.max(rect.width, 240) - 8)),
      width: Math.max(rect.width, 240),
      openUpwards,
    });
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    updatePosition();
    window.addEventListener('scroll', updatePosition, true);
    window.addEventListener('resize', updatePosition);
    return () => {
      window.removeEventListener('scroll', updatePosition, true);
      window.removeEventListener('resize', updatePosition);
    };
  }, [isOpen, updatePosition]);

  const filteredSuggestions = useMemo(() => {
    const q = draft.trim().toLowerCase();
    if (!q) {
      if (!emptyShowAll) return [];
      return [...suggestions]
        .sort((a, b) => (b.count || 0) - (a.count || 0) || a.name.localeCompare(b.name))
        .slice(0, 12);
    }

    const scored: { opt: CompanySuggestionOption; score: number }[] = [];
    for (const opt of suggestions) {
      const lower = opt.name.toLowerCase();
      if (lower === q) {
        scored.push({ opt, score: 4 });
      } else if (lower.startsWith(q)) {
        scored.push({ opt, score: 3 });
      } else if (lower.split(/[\s\-_/]+/).some((word) => word.startsWith(q))) {
        scored.push({ opt, score: 2 });
      } else if (lower.includes(q)) {
        scored.push({ opt, score: 1 });
      }
    }

    return scored
      .sort(
        (a, b) =>
          b.score - a.score ||
          (b.opt.count || 0) - (a.opt.count || 0) ||
          a.opt.name.localeCompare(b.opt.name)
      )
      .slice(0, 12)
      .map((s) => s.opt);
  }, [draft, suggestions, emptyShowAll]);

  const topCompletionHint = useMemo(() => {
    const q = draft.trim();
    if (!q || filteredSuggestions.length === 0) return null;
    const first = filteredSuggestions[0].name;
    if (first.toLowerCase().startsWith(q.toLowerCase()) && first.length > q.length) {
      return first;
    }
    return null;
  }, [draft, filteredSuggestions]);

  const selectSuggestion = (chosenName: string) => {
    setDraft(chosenName);
    setIsOpen(false);
    onChange?.(chosenName);
    if (chosenName !== (value || '')) {
      onCommit?.(chosenName);
    }
  };

  const handleFocus = () => {
    if (readOnly) return;
    setIsFocused(true);
    setActiveIndex(0);
    if (draft.trim().length > 0 || emptyShowAll) {
      setIsOpen(true);
      updatePosition();
    } else {
      setIsOpen(false);
    }
  };

  const handleBlur = () => {
    setIsFocused(false);
    setIsOpen(false);
    if (draft !== (value || '')) {
      onCommit?.(draft);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (readOnly) return;

    if (e.key === 'ArrowDown') {
      if (!isOpen) {
        setIsOpen(true);
        updatePosition();
      }
      if (filteredSuggestions.length > 0) {
        e.preventDefault();
        setActiveIndex((prev) => (prev + 1) % filteredSuggestions.length);
      }
    } else if (e.key === 'ArrowUp') {
      if (isOpen && filteredSuggestions.length > 0) {
        e.preventDefault();
        setActiveIndex(
          (prev) => (prev - 1 + filteredSuggestions.length) % filteredSuggestions.length
        );
      }
    } else if (e.key === 'Tab' && isOpen && topCompletionHint) {
      e.preventDefault();
      selectSuggestion(topCompletionHint);
    } else if (e.key === 'Enter') {
      if (isOpen && filteredSuggestions.length > 0 && filteredSuggestions[activeIndex]) {
        e.preventDefault();
        selectSuggestion(filteredSuggestions[activeIndex].name);
      } else {
        setIsOpen(false);
        inputRef.current?.blur();
      }
    } else if (e.key === 'Escape') {
      setIsOpen(false);
    }
  };

  const showDropdown =
    mounted &&
    !readOnly &&
    isOpen &&
    dropdownRect &&
    (draft.trim().length > 0 || emptyShowAll) &&
    filteredSuggestions.length > 0;

  return (
    <>
      <input
        ref={inputRef}
        type="text"
        value={draft}
        readOnly={readOnly}
        required={required}
        placeholder={placeholder}
        title={title}
        data-company-input={dataRowId}
        autoComplete="off"
        onFocus={handleFocus}
        onBlur={handleBlur}
        onClick={onClick}
        onDoubleClick={onDoubleClick}
        onKeyDown={handleKeyDown}
        onChange={(e) => {
          const next = e.target.value;
          setDraft(next);
          setActiveIndex(0);
          if (next.trim().length > 0 || emptyShowAll) {
            setIsOpen(true);
            updatePosition();
          } else {
            setIsOpen(false);
          }
          onChange?.(next);
        }}
        className={className}
      />

      {showDropdown &&
        createPortal(
          <div
            style={{
              position: 'fixed',
              top: dropdownRect.openUpwards ? undefined : `${dropdownRect.top}px`,
              bottom: dropdownRect.openUpwards
                ? `${window.innerHeight - dropdownRect.top}px`
                : undefined,
              left: `${dropdownRect.left}px`,
              width: `${dropdownRect.width}px`,
            }}
            className="z-[200] bg-white border border-[#A78D78]/40 rounded-xl shadow-2xl overflow-hidden animate-in fade-in duration-100"
          >
            <div className="px-2.5 py-1.5 bg-[#FAF8F5] border-b border-[#A78D78]/20 flex items-center justify-between gap-2 text-[10px] font-mono uppercase tracking-wider text-[#355E58]">
              <span className="flex items-center gap-1 font-bold">
                <Sparkles className="w-3 h-3 text-[#053229]" />
                {draft.trim() ? 'Matching Companies' : 'Existing Companies'}
              </span>
              {topCompletionHint && (
                <span className="text-[9px] text-zinc-400">Tab/Enter to fill</span>
              )}
            </div>

            <div className="max-h-52 overflow-y-auto py-1">
              {filteredSuggestions.map((opt, idx) => {
                const isActive = idx === activeIndex;
                const isExact = opt.name.toLowerCase() === draft.trim().toLowerCase();
                return (
                  <button
                    key={opt.name}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      selectSuggestion(opt.name);
                    }}
                    onMouseEnter={() => setActiveIndex(idx)}
                    className={`w-full px-3 py-1.5 text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#053229]/10 text-[#053229]'
                        : 'text-zinc-800 hover:bg-[#FAF8F5]'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0 truncate font-semibold">
                      <Building2 className="w-3.5 h-3.5 text-[#52796F] shrink-0" />
                      <span className="truncate">
                        {renderHighlightedMatch(opt.name, draft)}
                      </span>
                    </span>
                    <span className="flex items-center gap-1.5 shrink-0">
                      {typeof opt.count === 'number' && opt.count > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-zinc-100 text-zinc-500 font-mono text-[9px]">
                          {opt.count}
                        </span>
                      )}
                      {isExact && <Check className="w-3.5 h-3.5 text-emerald-600" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
