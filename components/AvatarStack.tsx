'use client';

import React from 'react';

const AVATAR_PALETTE_VARS = [
  'var(--avatar-1)',
  'var(--avatar-2)',
  'var(--avatar-3)',
  'var(--avatar-4)',
  'var(--avatar-5)',
  'var(--avatar-6)',
  'var(--avatar-7)',
  'var(--avatar-8)',
] as const;

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return (parts[0] || '').slice(0, 2).toUpperCase();
}

export function getDeterministicAvatarColor(seed: string): string {
  const clean = seed.trim().toLowerCase();
  let hash = 0;
  for (let i = 0; i < clean.length; i += 1) {
    hash = (hash * 31 + clean.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE_VARS[hash % AVATAR_PALETTE_VARS.length];
}

export interface AvatarStackProps {
  members: string[];
  maxVisible?: number;
  emptySlot?: React.ReactNode;
  className?: string;
}

/**
 * Overlapping 24px circular avatar stack with deterministic data-layer palette and +N overflow chip.
 */
export default function AvatarStack({
  members,
  maxVisible = 3,
  emptySlot = null,
  className = '',
}: AvatarStackProps) {
  if (members.length === 0) {
    return <>{emptySlot}</>;
  }

  const visible = members.slice(0, maxVisible);
  const overflowCount = Math.max(0, members.length - maxVisible);

  return (
    <span className={`inline-flex items-center -space-x-[6px] ${className}`}>
      {visible.map((member) => {
        const initials = getInitials(member);
        const bgColor = getDeterministicAvatarColor(initials || member);
        return (
          <span
            key={member}
            title={member}
            style={{ backgroundColor: bgColor }}
            className="w-6 h-6 rounded-full ring-2 ring-[var(--surface)] text-white text-[11px] font-medium flex items-center justify-center shrink-0"
          >
            {initials}
          </span>
        );
      })}
      {overflowCount > 0 && (
        <span
          className="w-6 h-6 rounded-full ring-2 ring-[var(--surface)] bg-[var(--surface)] border border-[var(--row-divider)] text-[var(--ink-secondary)] text-[11px] font-medium flex items-center justify-center shrink-0"
          title={members.slice(maxVisible).join(', ')}
        >
          +{overflowCount}
        </span>
      )}
    </span>
  );
}
