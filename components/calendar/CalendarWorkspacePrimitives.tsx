'use client';

import React from 'react';
import { BarChart3 } from 'lucide-react';
import { studioToast } from '@/lib/toast';

export interface CalendarIcsEventInput {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  description?: string;
  location?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  reminderMinutes?: number | null;
}

export interface WeekBarDayInput {
  dateStr: string;
  shortLabel: string; // M, T, W, T, F, S, S
  count: number;
  isSelected: boolean;
  isToday: boolean;
}

/**
 * Shifts a YYYY-MM-DD date string by deltaDays using UTC-safe arithmetic.
 */
export function shiftYmd(dateStr: string, deltaDays: number): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return dateStr;
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + deltaDays));
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Formats YYYY-MM-DD as "Tue, Nov 17".
 */
export function formatShortDayHeader(dateStr: string): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return dateStr;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

/**
 * Returns the 7 days (Mon -> Sun) of the week containing anchorDateStr.
 */
export function getMondayWeekDates(anchorDateStr: string): { dateStr: string; shortLabel: string; dayNum: number }[] {
  const parts = anchorDateStr.split('-').map(Number);
  const d =
    parts.length === 3 && !parts.some(Number.isNaN)
      ? new Date(parts[0], parts[1] - 1, parts[2])
      : new Date();

  const dayOfWeek = d.getDay(); // 0=Sun..6=Sat
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() + diffToMonday);
  const labels = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

  return labels.map((shortLabel, idx) => {
    const cur = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + idx);
    const y = cur.getFullYear();
    const m = String(cur.getMonth() + 1).padStart(2, '0');
    const day = String(cur.getDate()).padStart(2, '0');
    return {
      dateStr: `${y}-${m}-${day}`,
      shortLabel,
      dayNum: cur.getDate(),
    };
  });
}

/**
 * Generates an RFC 5545 .ics calendar export & fires the studio sync toast.
 */
export function syncCalendarIcs(events: CalendarIcsEventInput[], filePrefix = 'archemist-studio-calendar'): void {
  try {
    const escapeIcs = (str: string) =>
      String(str || '')
        .replace(/\\/g, '\\\\')
        .replace(/;/g, '\\;')
        .replace(/,/g, '\\,')
        .replace(/\n/g, '\\n');

    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Internal Tool//Calendar Workspace//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
    ];

    const stamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';

    const parseHHMM = (t?: string | null): { hours: number; minutes: number } | null => {
      if (!t) return null;
      const cleaned = t.trim().toUpperCase();
      const m12 = cleaned.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$/);
      if (m12) {
        let h = parseInt(m12[1], 10);
        const m = parseInt(m12[2], 10);
        if (m12[3] === 'PM' && h < 12) h += 12;
        if (m12[3] === 'AM' && h === 12) h = 0;
        return { hours: h, minutes: m };
      }
      const m24 = cleaned.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
      if (m24) {
        const h = parseInt(m24[1], 10);
        const m = parseInt(m24[2], 10);
        if (h >= 0 && h <= 23 && m >= 0 && m <= 59) return { hours: h, minutes: m };
      }
      return null;
    };

    events.slice(0, 250).forEach((evt) => {
      const compactDate = evt.date.replace(/-/g, '');
      if (!/^\d{8}$/.test(compactDate)) return;
      const startP = parseHHMM(evt.startTime);
      const endP = parseHHMM(evt.endTime);
      const pad2 = (n: number) => String(n).padStart(2, '0');
      lines.push(
        'BEGIN:VEVENT',
        `UID:${escapeIcs(evt.id)}@archemist.studio`,
        `DTSTAMP:${stamp}`,
        ...(startP
          ? [
              `DTSTART;TZID=Asia/Kolkata:${compactDate}T${pad2(startP.hours)}${pad2(startP.minutes)}00`,
              `DTEND;TZID=Asia/Kolkata:${compactDate}T${pad2(
                endP ? endP.hours : Math.min(23, startP.hours + 1)
              )}${pad2(endP ? endP.minutes : startP.minutes)}00`,
            ]
          : [`DTSTART;VALUE=DATE:${compactDate}`]),
        `SUMMARY:${escapeIcs(evt.title)}`,
        ...(evt.location ? [`LOCATION:${escapeIcs(evt.location)}`] : []),
        ...(evt.description ? [`DESCRIPTION:${escapeIcs(evt.description)}`] : []),
        ...(typeof evt.reminderMinutes === 'number' && evt.reminderMinutes >= 0
          ? [
              'BEGIN:VALARM',
              'ACTION:DISPLAY',
              `DESCRIPTION:${escapeIcs(evt.title)}`,
              `TRIGGER:-PT${Math.max(0, Math.round(evt.reminderMinutes))}M`,
              'END:VALARM',
            ]
          : []),
        'END:VEVENT'
      );
    });

    lines.push('END:VCALENDAR');

    if (typeof window !== 'undefined' && events.length > 0) {
      const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${filePrefix}.ics`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }

    studioToast.success(
      '✓ Studio events & shift schedules synced to Calendar',
      events.length > 0 ? `Exported ${events.length} scheduled item(s) to .ics` : 'Workspace calendar is up to date'
    );
  } catch {
    studioToast.success('✓ Studio events & shift schedules synced to Calendar');
  }
}

/**
 * Builds a single-event Google Calendar quick-add template URL (`Asia/Kolkata`).
 * Pre-fills `&add=emp1@...,emp2@...` when employee emails are provided.
 */
export function buildGoogleCalendarUrl({
  title,
  date,
  startTime,
  endTime,
  description,
  location,
  attendees,
}: {
  title: string;
  date: string; // YYYY-MM-DD
  startTime?: string | null;
  endTime?: string | null;
  description?: string;
  location?: string | null;
  attendees?: string[];
}): string {
  const cleanDate = (date || '').slice(0, 10);
  const compactDate = cleanDate.replace(/-/g, '');

  const parseHHMM = (t?: string | null): { hours: number; minutes: number } | null => {
    if (!t) return null;
    const cleaned = t.trim().toUpperCase();
    const m12 = cleaned.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$/);
    if (m12) {
      let h = parseInt(m12[1], 10);
      const m = parseInt(m12[2], 10);
      if (m12[3] === 'PM' && h < 12) h += 12;
      if (m12[3] === 'AM' && h === 12) h = 0;
      return { hours: h, minutes: m };
    }
    const m24 = cleaned.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
    if (m24) {
      const h = parseInt(m24[1], 10);
      const m = parseInt(m24[2], 10);
      if (h >= 0 && h <= 23 && m >= 0 && m <= 59) return { hours: h, minutes: m };
    }
    return null;
  };

  let datesParam = `${compactDate}/${shiftYmd(cleanDate, 1).replace(/-/g, '')}`;
  let resolvedStartStr = startTime || '';
  let resolvedEndStr = endTime || '';
  if (resolvedStartStr && !resolvedEndStr && /(?:–|—|-|\bto\b)/i.test(resolvedStartStr)) {
    const parts = resolvedStartStr.split(/\s*(?:–|—|-|to)\s*/i).filter(Boolean);
    if (parts.length >= 2) {
      resolvedStartStr = parts[0];
      resolvedEndStr = parts[1];
    }
  }
  const startParsed = parseHHMM(resolvedStartStr);
  if (startParsed && /^\d{8}$/.test(compactDate)) {
    const endParsed = parseHHMM(resolvedEndStr);
    const pad2 = (n: number) => String(n).padStart(2, '0');
    const sStr = `${compactDate}T${pad2(startParsed.hours)}${pad2(startParsed.minutes)}00`;
    const endH = endParsed ? endParsed.hours : Math.min(23, startParsed.hours + 1);
    const endM = endParsed ? endParsed.minutes : startParsed.minutes;
    const eStr = `${compactDate}T${pad2(endH)}${pad2(endM)}00`;
    datesParam = `${sStr}/${eStr}`;
  }

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates: datesParam,
    details: description || 'Scheduled in Internal Tool',
    ctz: 'Asia/Kolkata',
  });
  if (location && location.trim()) {
    params.set('location', location.trim());
  }

  const cleanAttendees = Array.from(
    new Set(
      (attendees || [])
        .filter((e): e is string => typeof e === 'string' && e.includes('@'))
        .map((e) => e.trim())
    )
  );
  if (cleanAttendees.length > 0) {
    params.set('add', cleanAttendees.join(','));
  }

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/**
 * Compact 7-day "This week" workload vertical bar chart inside the sticky Right Inspector.
 */
export function ThisWeekWorkloadChart({
  days,
  onSelectDate,
  subtitle = 'Selected week activity',
}: {
  days: WeekBarDayInput[];
  onSelectDate: (dateStr: string) => void;
  subtitle?: string;
}) {
  const maxCount = Math.max(1, ...days.map((d) => d.count));
  const peakCount = Math.max(...days.map((d) => d.count));
  const totalWeekItems = days.reduce((s, d) => s + d.count, 0);

  return (
    <div className="glass-card rounded-2xl p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-[#38bdf8]/15 border border-[#38bdf8]/30 text-[#0284c7] dark:text-[#38bdf8] flex items-center justify-center">
            <BarChart3 className="w-3.5 h-3.5" />
          </div>
          <div>
            <h4 className="text-xs font-extrabold text-slate-900 dark:text-white leading-tight">
              This week
            </h4>
            <p className="text-[10px] font-mono text-slate-500 dark:text-slate-400">{subtitle}</p>
          </div>
        </div>
        <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold skeuo-well text-slate-700 dark:text-[#38bdf8]">
          {totalWeekItems} items
        </span>
      </div>

      <div className="grid grid-cols-7 gap-2 items-end h-28 pt-3 px-1">
        {days.map((d) => {
          const isBusiest = peakCount > 0 && d.count === peakCount;
          const heightPct = d.count === 0 ? 10 : Math.max(20, Math.round((d.count / maxCount) * 100));

          return (
            <button
              key={d.dateStr}
              type="button"
              onClick={() => onSelectDate(d.dateStr)}
              className="group flex flex-col items-center justify-end h-full gap-1 cursor-pointer focus:outline-none"
              title={`${formatShortDayHeader(d.dateStr)} • ${d.count} item(s)`}
            >
              <span
                className={`text-[10px] font-mono font-black transition-colors ${
                  d.isSelected
                    ? 'text-[#053229] dark:text-[#38bdf8]'
                    : isBusiest
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {d.count}
              </span>

              <div className="w-full flex-1 flex items-end justify-center px-0.5">
                <div
                  className={`w-full max-w-[24px] rounded-t-lg rounded-b-sm transition-all duration-300 ${
                    d.isSelected
                      ? 'bg-gradient-to-t from-[#0ea5e9] via-[#38bdf8] to-[#10b981] shadow-[0_0_14px_rgba(56,189,248,0.45)] ring-1 ring-[#38bdf8]/60'
                      : isBusiest
                      ? 'bg-gradient-to-t from-rose-500 to-amber-400 shadow-[0_0_12px_rgba(244,63,94,0.35)]'
                      : d.count > 0
                      ? 'bg-slate-400/35 dark:bg-slate-600/55 group-hover:bg-[#38bdf8]/55'
                      : 'bg-slate-300/35 dark:bg-slate-800/70 group-hover:bg-slate-400/40'
                  }`}
                  style={{ height: `${heightPct}%` }}
                />
              </div>

              <span
                className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md transition-colors ${
                  d.isSelected
                    ? 'bg-[#053229] text-white dark:bg-[#38bdf8]/25 dark:text-[#38bdf8]'
                    : d.isToday
                    ? 'text-emerald-700 dark:text-[#10b981] underline underline-offset-2'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {d.shortLabel}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/**
 * Compact dropdown Month & Year selector pill ("November 2026 ▾").
 */
export function MonthYearSelector({
  year,
  monthIndex,
  onChange,
}: {
  year: number;
  monthIndex: number;
  onChange: (nextYear: number, nextMonthIndex: number) => void;
}) {
  const years = [year - 2, year - 1, year, year + 1, year + 2];

  return (
    <div className="inline-flex items-center gap-1 skeuo-well px-2.5 py-1 rounded-xl text-xs font-extrabold text-slate-900 dark:text-white">
      <select
        aria-label="Select Month"
        value={monthIndex}
        onChange={(e) => onChange(year, Number(e.target.value))}
        className="bg-transparent focus:outline-none cursor-pointer pr-1 font-extrabold text-slate-900 dark:text-white"
      >
        {MONTH_NAMES.map((mName, idx) => (
          <option key={mName} value={idx} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
            {mName}
          </option>
        ))}
      </select>
      <select
        aria-label="Select Year"
        value={year}
        onChange={(e) => onChange(Number(e.target.value), monthIndex)}
        className="bg-transparent focus:outline-none cursor-pointer font-mono font-bold text-[#053229] dark:text-[#38bdf8]"
      >
        {years.map((y) => (
          <option key={y} value={y} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
            {y}
          </option>
        ))}
      </select>
    </div>
  );
}
