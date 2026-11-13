'use client';

import React from 'react';
import { CEO_PRIORITIES, CeoPriority } from '@/lib/ceoNotifications';
import { AlertTriangle, Flame } from 'lucide-react';

interface PrioritySelectorProps {
  value: CeoPriority;
  onChange: (next: CeoPriority) => void;
  label?: string;
  theme?: 'light' | 'dark';
  compact?: boolean;
}

export default function PrioritySelector({
  value,
  onChange,
  label = 'CEO Priority Level',
  theme = 'light',
  compact = false,
}: PrioritySelectorProps) {
  const isDark = theme === 'dark';

  const getBtnStyle = (p: CeoPriority, active: boolean) => {
    if (!active) {
      return isDark
        ? 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-600'
        : 'bg-white border-[#A78D78]/30 text-[#355E58] hover:bg-[#FAF8F5]';
    }
    switch (p) {
      case 'Critical':
        return 'bg-rose-700 border-rose-700 text-white shadow-sm';
      case 'Urgent':
        return 'bg-rose-600 border-rose-600 text-white shadow-sm';
      case 'High':
        return 'bg-amber-500 border-amber-600 text-white shadow-sm';
      case 'Normal':
        return 'bg-[#053229] border-[#053229] text-[#E1D4C2] shadow-sm';
      case 'Low':
        return 'bg-zinc-600 border-zinc-600 text-white shadow-sm';
    }
  };

  return (
    <div className="space-y-1.5">
      <label
        className={`text-[10px] font-mono uppercase font-bold tracking-wider flex items-center gap-1.5 ${
          isDark ? 'text-slate-300' : 'text-[#355E58]'
        }`}
      >
        {value === 'Critical' || value === 'Urgent' ? (
          <Flame className="w-3.5 h-3.5 text-rose-500" />
        ) : (
          <AlertTriangle className="w-3.5 h-3.5 text-[#B89D47]" />
        )}
        <span>{label}</span>
      </label>

      <div className={`grid grid-cols-5 ${compact ? 'gap-1' : 'gap-1.5'}`}>
        {CEO_PRIORITIES.map((priority) => {
          const active = value === priority;
          return (
            <button
              key={priority}
              type="button"
              onClick={() => onChange(priority)}
              className={`rounded-xl border font-bold transition-all cursor-pointer ${
                compact ? 'py-1.5 px-1 text-[10px]' : 'py-2 px-1.5 text-[11px]'
              } ${getBtnStyle(priority, active)}`}
            >
              {priority}
            </button>
          );
        })}
      </div>
    </div>
  );
}

