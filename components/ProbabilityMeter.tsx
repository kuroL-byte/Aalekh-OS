'use client';

import React from 'react';

export interface ProbabilityMeterProps {
  probability?: string | null;
  className?: string;
}

/**
 * Three-segment probability meter (14x5px segments, 3px gap, 2px radius) using fixed data hues.
 */
export default function ProbabilityMeter({
  probability,
  className = '',
}: ProbabilityMeterProps) {
  const clean = String(probability || '').trim();
  const lower = clean.toLowerCase();

  let filledSegments = 0;
  let fillColor = 'var(--prob-empty)';

  if (lower === 'low') {
    filledSegments = 1;
    fillColor = 'var(--prob-low)';
  } else if (lower === 'medium') {
    filledSegments = 2;
    fillColor = 'var(--prob-medium)';
  } else if (lower === 'high') {
    filledSegments = 3;
    fillColor = 'var(--prob-high)';
  }

  return (
    <span className={`inline-flex items-center gap-2 whitespace-nowrap ${className}`}>
      <span className="inline-flex items-center gap-[3px]" aria-hidden="true">
        {[1, 2, 3].map((segment) => (
          <span
            key={segment}
            className="w-[14px] h-[5px] rounded-[2px] block"
            style={{
              backgroundColor:
                segment <= filledSegments ? fillColor : 'var(--prob-empty)',
            }}
          />
        ))}
      </span>
      <span className="text-xs text-[var(--ink-secondary)]">{clean || '—'}</span>
    </span>
  );
}
