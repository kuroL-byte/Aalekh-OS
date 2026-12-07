'use client';

import React, { useMemo } from 'react';
import { Clock, X } from 'lucide-react';
import { formatMeetingClock12h, normalizeMeetingTimeHHMM } from '@/lib/projectMilestones';

export interface TimePicker12hProps {
  value?: string | null;
  onChange: (nextVal: string) => void;
  outputFormat?: '24h' | '12h';
  allowClear?: boolean;
  disabled?: boolean;
  className?: string;
  compact?: boolean;
  ariaLabel?: string;
  title?: string;
}

const HOURS_12 = ['12', '01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11'];
const MINUTES_60 = Array.from({ length: 60 }, (_, idx) => String(idx).padStart(2, '0'));

function toOutputValue(h12: string, min: string, period: 'AM' | 'PM', outputFormat: '24h' | '12h'): string {
  const hNum = Number(h12);
  let h24 = hNum % 12;
  if (period === 'PM') h24 += 12;
  const hh24 = String(h24).padStart(2, '0');
  const mm = min.padStart(2, '0');
  if (outputFormat === '12h') {
    return formatMeetingClock12h(`${hh24}:${mm}`);
  }
  return `${hh24}:${mm}`;
}

export default function TimePicker12h({
  value,
  onChange,
  outputFormat = '24h',
  allowClear = true,
  disabled = false,
  className = '',
  compact = false,
  ariaLabel,
  title,
}: TimePicker12hProps) {
  const parsed = useMemo(() => {
    const hhmm = normalizeMeetingTimeHHMM(value);
    if (!hhmm) {
      return { isSet: false, hour12: '', minute: '', period: 'AM' as 'AM' | 'PM' };
    }
    const [hStr, mStr] = hhmm.split(':');
    const h24 = Number(hStr);
    const period: 'AM' | 'PM' = h24 >= 12 ? 'PM' : 'AM';
    const h12 = String(h24 % 12 || 12).padStart(2, '0');
    return { isSet: true, hour12: h12, minute: mStr, period };
  }, [value]);

  const handleHourChange = (nextH12: string) => {
    if (!nextH12) {
      onChange('');
      return;
    }
    const nextMin = parsed.isSet ? parsed.minute : '00';
    onChange(toOutputValue(nextH12, nextMin, parsed.period, outputFormat));
  };

  const handleMinuteChange = (nextMin: string) => {
    if (!nextMin) {
      onChange('');
      return;
    }
    const nextH12 = parsed.isSet ? parsed.hour12 : '09';
    onChange(toOutputValue(nextH12, nextMin, parsed.period, outputFormat));
  };

  const handlePeriodChange = (nextPeriod: 'AM' | 'PM') => {
    const nextH12 = parsed.isSet ? parsed.hour12 : '09';
    const nextMin = parsed.isSet ? parsed.minute : '00';
    onChange(toOutputValue(nextH12, nextMin, nextPeriod, outputFormat));
  };

  return (
    <div
      title={title}
      aria-label={ariaLabel}
      className={`inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 ${
        compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-1 text-[11px]'
      } font-mono text-slate-900 dark:text-slate-100 ${disabled ? 'opacity-60 pointer-events-none' : ''} ${className}`}
    >
      {!compact && <Clock className="w-3 h-3 text-sky-500 shrink-0" />}

      <select
        value={parsed.hour12}
        disabled={disabled}
        aria-label={ariaLabel ? `${ariaLabel} hour` : 'Hour'}
        onChange={(e) => handleHourChange(e.target.value)}
        className="bg-transparent font-bold focus:outline-none cursor-pointer appearance-none px-0.5 text-center"
      >
        <option value="" className="bg-white dark:bg-slate-900 text-slate-500">--</option>
        {HOURS_12.map((h) => (
          <option key={h} value={h} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
            {h}
          </option>
        ))}
      </select>

      <span className="text-slate-400 font-bold select-none">:</span>

      <select
        value={parsed.minute}
        disabled={disabled}
        aria-label={ariaLabel ? `${ariaLabel} minute` : 'Minute'}
        onChange={(e) => handleMinuteChange(e.target.value)}
        className="bg-transparent font-bold focus:outline-none cursor-pointer appearance-none px-0.5 text-center"
      >
        <option value="" className="bg-white dark:bg-slate-900 text-slate-500">--</option>
        {MINUTES_60.map((m) => (
          <option key={m} value={m} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
            {m}
          </option>
        ))}
      </select>

      <div className="inline-flex items-center rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 ml-0.5 shrink-0">
        {(['AM', 'PM'] as const).map((mer) => {
          const active = parsed.isSet ? parsed.period === mer : mer === 'AM';
          return (
            <button
              key={mer}
              type="button"
              disabled={disabled}
              onClick={() => handlePeriodChange(mer)}
              className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold leading-none transition-colors cursor-pointer ${
                active
                  ? parsed.isSet
                    ? 'bg-[#053229] dark:bg-sky-500 text-white dark:text-slate-950 shadow-2xs'
                    : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
              }`}
            >
              {mer}
            </button>
          );
        })}
      </div>

      {allowClear && parsed.isSet && !disabled && (
        <button
          type="button"
          onClick={() => onChange('')}
          title="Clear time"
          aria-label="Clear time"
          className="p-0.5 rounded text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
        >
          <X className="w-2.5 h-2.5" />
        </button>
      )}
    </div>
  );
}
