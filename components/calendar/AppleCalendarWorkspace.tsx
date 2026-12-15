'use client';

import React, { useMemo, useState } from 'react';
import {
  Bell,
  Calendar as CalendarIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Link2,
  Mail,
  MapPin,
  PanelLeft,
  Plus,
  RefreshCw,
  Users,
  X,
} from 'lucide-react';
import {
  formatMeetingTimeRange,
  formatShortDate,
  getMeetingModeMeta,
  MeetingMode,
  normalizeMeetingTimeHHMM,
} from '@/lib/projectMilestones';
import {
  PROJECT_HIGHLIGHT_THEMES,
  ProjectHighlightMap,
} from '@/lib/projectHighlights';
import {
  buildGoogleCalendarUrl,
  formatShortDayHeader,
  shiftYmd,
} from '@/components/calendar/CalendarWorkspacePrimitives';

export type AppleCalendarViewMode = 'day' | 'week' | 'month' | 'year';

export type CalendarLayerKey = 'meetings' | 'tasks' | 'milestones' | 'leaves' | 'attendance';

export interface UnifiedCalendarEvent {
  id: string;
  rawId?: string;
  layer: CalendarLayerKey;
  title: string;
  date: string; // YYYY-MM-DD
  startTime?: string | null; // HH:MM or 12h
  endTime?: string | null; // HH:MM or 12h
  projectId?: string | null;
  projectName?: string | null;
  subtitle?: string | null;
  notes?: string | null;
  meetingLink?: string | null;
  meetingMode?: MeetingMode | null;
  meetingLocation?: string | null;
  reminderMinutes?: number | null;
  attendees?: string[];
  attendeeIds?: string[];
  rsvpByUser?: Record<string, 'accepted' | 'maybe' | 'declined'>;
  statusTag?: string | null;
  isCompleted?: boolean;
  priority?: string | null;
  accentColor: 'sky' | 'emerald' | 'amber' | 'rose' | 'violet';
  canToggleComplete?: boolean;
}

interface AppleCalendarWorkspaceProps {
  title?: string;
  todayStr: string;
  selectedDate: string;
  onSelectDate: (dateStr: string) => void;
  events: UnifiedCalendarEvent[];
  loading?: boolean;
  currentUserId?: string | null;
  projects?: Array<{ id: string; name: string }>;
  projectHighlights?: ProjectHighlightMap;
  // Optional scope toggle (My Schedule | All Studio)
  visibilityScope?: 'my_schedule' | 'all_studio';
  onChangeVisibilityScope?: (scope: 'my_schedule' | 'all_studio') => void;
  // Header action buttons
  onRefresh?: () => void;
  onOpenSyncModal?: () => void;
  isSynced?: boolean;
  // Quick-add / Event actions
  onClickPlus?: () => void;
  quickAddPanel?: React.ReactNode;
  onToggleTaskComplete?: (event: UnifiedCalendarEvent) => Promise<void> | void;
  onUpdateReminder?: (event: UnifiedCalendarEvent, reminderMinutes: number | null) => Promise<void> | void;
  onUpdateMeetingNotes?: (event: UnifiedCalendarEvent, notes: string) => Promise<void> | void;
  onRespondRsvp?: (
    event: UnifiedCalendarEvent,
    decision: 'accepted' | 'maybe' | 'declined'
  ) => Promise<void> | void;
  extraFooterInspector?: React.ReactNode;
}

const LAYER_CONFIG: Array<{
  key: CalendarLayerKey;
  label: string;
  group: 'Work & Schedule' | 'Studio Operations';
  dotClass: string;
  checkClass: string;
}> = [
  {
    key: 'meetings',
    label: 'Scheduled Meetings',
    group: 'Work & Schedule',
    dotClass: 'bg-sky-500',
    checkClass: 'accent-sky-500',
  },
  {
    key: 'tasks',
    label: 'Tasks & Deliverables',
    group: 'Work & Schedule',
    dotClass: 'bg-emerald-500',
    checkClass: 'accent-emerald-500',
  },
  {
    key: 'milestones',
    label: 'Deadlines & Milestones',
    group: 'Work & Schedule',
    dotClass: 'bg-amber-500',
    checkClass: 'accent-amber-500',
  },
  {
    key: 'leaves',
    label: 'Studio Leaves',
    group: 'Studio Operations',
    dotClass: 'bg-rose-500',
    checkClass: 'accent-rose-500',
  },
  {
    key: 'attendance',
    label: 'Attendance & Shifts',
    group: 'Studio Operations',
    dotClass: 'bg-violet-500',
    checkClass: 'accent-violet-500',
  },
];

const ACCENT_STYLES: Record<
  UnifiedCalendarEvent['accentColor'],
  { pill: string; block: string; dot: string }
> = {
  sky: {
    pill: 'bg-sky-500/15 text-sky-900 dark:text-sky-200 border-sky-500/35',
    block: 'bg-sky-500/20 border-l-4 border-sky-500 text-slate-900 dark:text-sky-100',
    dot: 'bg-sky-500',
  },
  emerald: {
    pill: 'bg-emerald-500/15 text-emerald-900 dark:text-emerald-200 border-emerald-500/35',
    block: 'bg-emerald-500/20 border-l-4 border-emerald-500 text-slate-900 dark:text-emerald-100',
    dot: 'bg-emerald-500',
  },
  amber: {
    pill: 'bg-amber-500/15 text-amber-900 dark:text-amber-200 border-amber-500/35',
    block: 'bg-amber-500/20 border-l-4 border-amber-500 text-slate-900 dark:text-amber-100',
    dot: 'bg-amber-500',
  },
  rose: {
    pill: 'bg-rose-500/15 text-rose-900 dark:text-rose-200 border-rose-500/35',
    block: 'bg-rose-500/20 border-l-4 border-rose-500 text-slate-900 dark:text-rose-100',
    dot: 'bg-rose-500',
  },
  violet: {
    pill: 'bg-violet-500/15 text-violet-900 dark:text-violet-200 border-violet-500/35',
    block: 'bg-violet-500/20 border-l-4 border-violet-500 text-slate-900 dark:text-violet-100',
    dot: 'bg-violet-500',
  },
};

const HOURS = Array.from({ length: 16 }).map((_, i) => i + 7); // 7 AM -> 10 PM
const HOUR_HEIGHT_PX = 52;

function toYmd(y: number, mIdx: number, d: number): string {
  return `${y}-${String(mIdx + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function parseYmd(ymd: string): { y: number; mIdx: number; d: number } {
  const parts = ymd.split('-').map(Number);
  if (parts.length === 3 && !parts.some(Number.isNaN)) {
    return { y: parts[0], mIdx: parts[1] - 1, d: parts[2] };
  }
  const now = new Date();
  return { y: now.getFullYear(), mIdx: now.getMonth(), d: now.getDate() };
}

function timeToMinutes(val?: string | null): number | null {
  const hhmm = normalizeMeetingTimeHHMM(val);
  if (!hhmm) return null;
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function extractUrls(text?: string | null): string[] {
  if (!text) return [];
  const matches = text.match(/https?:\/\/[^\s)]+/gi);
  return matches ? Array.from(new Set(matches)) : [];
}

function formatHourLabel(h: number): string {
  if (h === 12) return 'Midday';
  const mer = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${h12} ${mer}`;
}

function isMainWeekEvent(ev: UnifiedCalendarEvent): boolean {
  if (ev.layer === 'meetings' || ev.layer === 'milestones' || ev.layer === 'leaves') {
    return true;
  }
  if (ev.layer === 'tasks') {
    const p = (ev.priority || '').toLowerCase();
    return p === 'urgent' || p === 'high' || p === 'critical';
  }
  return false;
}

const LAYER_ORDER: Record<CalendarLayerKey, number> = {
  meetings: 0,
  milestones: 1,
  tasks: 2,
  leaves: 3,
  attendance: 4,
};

export default function AppleCalendarWorkspace({
  todayStr,
  selectedDate,
  onSelectDate,
  events,
  loading = false,
  currentUserId,
  projects = [],
  projectHighlights = {},
  visibilityScope,
  onChangeVisibilityScope,
  onRefresh,
  onOpenSyncModal,
  isSynced = false,
  onClickPlus,
  quickAddPanel,
  onToggleTaskComplete,
  onUpdateReminder,
  onUpdateMeetingNotes,
  onRespondRsvp,
  extraFooterInspector,
}: AppleCalendarWorkspaceProps) {
  const [viewMode, setViewMode] = useState<AppleCalendarViewMode>('week');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [visibleLayers, setVisibleLayers] = useState<Record<CalendarLayerKey, boolean>>({
    meetings: true,
    tasks: true,
    milestones: true,
    leaves: true,
    attendance: true,
  });
  const [projectFilter, setProjectFilter] = useState<string>('ALL');
  const [colorFilter, setColorFilter] = useState<string>('ALL');
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState<string>('');
  const [editingNotes, setEditingNotes] = useState(false);

  const { y: selY, mIdx: selMIdx } = parseYmd(selectedDate);
  const [miniCalDate, setMiniCalDate] = useState<{ y: number; mIdx: number }>(() => ({
    y: selY,
    mIdx: selMIdx,
  }));

  const filteredEvents = useMemo(() => {
    return events.filter((ev) => {
      if (!visibleLayers[ev.layer]) return false;
      if (projectFilter !== 'ALL' && ev.projectId !== projectFilter) return false;
      if (colorFilter !== 'ALL') {
        const hl = ev.projectId ? projectHighlights[ev.projectId] || 'none' : 'none';
        if (colorFilter === 'HIGHLIGHTED') {
          if (hl === 'none') return false;
        } else if (hl !== colorFilter) {
          return false;
        }
      }
      return true;
    });
  }, [events, visibleLayers, projectFilter, colorFilter, projectHighlights]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, UnifiedCalendarEvent[]>();
    filteredEvents.forEach((ev) => {
      const list = map.get(ev.date) || [];
      list.push(ev);
      map.set(ev.date, list);
    });
    return map;
  }, [filteredEvents]);

  const selectedDayEvents = useMemo(
    () => eventsByDate.get(selectedDate) || [],
    [eventsByDate, selectedDate]
  );

  const selectedEvent = useMemo(
    () => filteredEvents.find((e) => e.id === selectedEventId) || null,
    [filteredEvents, selectedEventId]
  );

  const selectedDateObj = useMemo(() => {
    const { y, mIdx, d } = parseYmd(selectedDate);
    return new Date(y, mIdx, d);
  }, [selectedDate]);

  const weekDates = useMemo(() => {
    const { y, mIdx, d } = parseYmd(selectedDate);
    const base = new Date(y, mIdx, d);
    const sun = new Date(base.getFullYear(), base.getMonth(), base.getDate() - base.getDay());
    return Array.from({ length: 7 }).map((_, idx) => {
      const cur = new Date(sun.getFullYear(), sun.getMonth(), sun.getDate() + idx);
      return toYmd(cur.getFullYear(), cur.getMonth(), cur.getDate());
    });
  }, [selectedDate]);

  const openDayView = (dateStr: string, eventId: string | null = null) => {
    onSelectDate(dateStr);
    setSelectedEventId(eventId);
    setEditingNotes(false);
    setViewMode('day');
  };

  const stepNavigation = (dir: -1 | 1) => {
    if (viewMode === 'day') {
      onSelectDate(shiftYmd(selectedDate, dir));
    } else if (viewMode === 'week') {
      onSelectDate(shiftYmd(selectedDate, dir * 7));
    } else if (viewMode === 'month') {
      const next = new Date(selY, selMIdx + dir, 1);
      onSelectDate(toYmd(next.getFullYear(), next.getMonth(), 1));
      setMiniCalDate({ y: next.getFullYear(), mIdx: next.getMonth() });
    } else {
      const next = new Date(selY + dir, selMIdx, 1);
      onSelectDate(toYmd(next.getFullYear(), next.getMonth(), 1));
      setMiniCalDate({ y: next.getFullYear(), mIdx: next.getMonth() });
    }
  };

  // Current IST time indicator line
  const nowMinutesIST = useMemo(() => {
    const now = new Date();
    const ist = new Date(now.getTime() + 330 * 60 * 1000);
    return ist.getUTCHours() * 60 + ist.getUTCMinutes();
  }, []);

  const renderDailyView = () => {
    const dayItems = [...selectedDayEvents].sort(
      (a, b) => LAYER_ORDER[a.layer] - LAYER_ORDER[b.layer]
    );
    const layerCounts = dayItems.reduce<Record<CalendarLayerKey, number>>(
      (acc, ev) => {
        acc[ev.layer] += 1;
        return acc;
      },
      { meetings: 0, tasks: 0, milestones: 0, leaves: 0, attendance: 0 }
    );

    return (
      <div className="flex flex-col flex-1 divide-y divide-slate-200/70 dark:divide-slate-700/50">
        {/* Daily Summary Header & User Inputs List (grows dynamically as tasks are added) */}
        <div className="p-4 space-y-3 bg-slate-50/50 dark:bg-slate-900/30">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                Daily View &bull; All User Inputs &amp; Schedule
              </div>
              <h2 className="text-base font-black text-slate-900 dark:text-white">
                {formatShortDayHeader(selectedDate)} &mdash; {dayItems.length}{' '}
                {dayItems.length === 1 ? 'Entry' : 'Entries'}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {LAYER_CONFIG.filter((l) => layerCounts[l.key] > 0).map((l) => (
                <span
                  key={l.key}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-white/80 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${l.dotClass}`} />
                  <span>
                    {layerCounts[l.key]} {l.key}
                  </span>
                </span>
              ))}
              {onClickPlus && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedEventId(null);
                    onClickPlus();
                  }}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#053229] text-white hover:opacity-90 flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Entry</span>
                </button>
              )}
            </div>
          </div>

          {dayItems.length === 0 ? (
            <div className="p-6 rounded-xl border border-dashed border-slate-300/70 dark:border-slate-700 text-center text-xs text-slate-500">
              No tasks, meetings, or logs recorded for {formatShortDayHeader(selectedDate)}.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {dayItems.map((ev) => {
                const isSel = selectedEventId === ev.id;
                return (
                  <div
                    key={ev.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      setSelectedEventId(ev.id);
                      setEditingNotes(false);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedEventId(ev.id);
                        setEditingNotes(false);
                      }
                    }}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer space-y-1.5 ${
                      isSel
                        ? 'bg-sky-500/10 border-sky-500 ring-1 ring-sky-400/50 shadow-sm'
                        : 'bg-white/85 dark:bg-slate-900/60 border-slate-200/80 dark:border-slate-800 hover:border-sky-400/60'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2 min-w-0">
                        {ev.canToggleComplete && onToggleTaskComplete ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void onToggleTaskComplete(ev);
                            }}
                            title={ev.isCompleted ? 'Reopen task' : 'Mark complete'}
                            className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 cursor-pointer ${
                              ev.isCompleted
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'border-slate-400 hover:border-emerald-500'
                            }`}
                          >
                            {ev.isCompleted && <Check className="w-3 h-3" />}
                          </button>
                        ) : (
                          <span
                            className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${
                              ACCENT_STYLES[ev.accentColor].dot
                            }`}
                          />
                        )}
                        <div className="min-w-0">
                          <div
                            className={`text-xs font-bold text-slate-900 dark:text-white leading-snug ${
                              ev.isCompleted ? 'line-through opacity-60' : ''
                            }`}
                          >
                            {ev.title}
                          </div>
                          {ev.subtitle && (
                            <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 break-words">
                              {ev.subtitle}
                            </div>
                          )}
                        </div>
                      </div>

                      <span className="text-[10px] font-mono font-semibold text-sky-700 dark:text-sky-300 shrink-0">
                        {ev.startTime || ev.endTime
                          ? formatMeetingTimeRange(ev.startTime, ev.endTime)
                          : 'All day'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                      <span
                        className={`px-1.5 py-0.5 rounded border uppercase font-bold ${
                          ACCENT_STYLES[ev.accentColor].pill
                        }`}
                      >
                        {ev.layer}
                      </span>
                      {ev.priority && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-400/30 font-bold">
                          {ev.priority}
                        </span>
                      )}
                      {ev.statusTag && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-300/60 dark:border-slate-700 font-bold">
                          {ev.statusTag}
                        </span>
                      )}
                      {ev.projectName && (
                        <span className="text-sky-700 dark:text-sky-300 font-semibold truncate max-w-[180px]">
                          {ev.projectName}
                        </span>
                      )}
                      {ev.meetingLocation && (
                        <span className="inline-flex items-center gap-0.5 text-slate-500 truncate max-w-[160px]">
                          <MapPin className="w-2.5 h-2.5 shrink-0" />
                          {ev.meetingLocation}
                        </span>
                      )}
                    </div>

                    {ev.notes && (
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 bg-slate-100/70 dark:bg-slate-800/50 px-2 py-1 rounded-lg line-clamp-2 whitespace-pre-wrap">
                        {ev.notes}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Hourly Clock Timeline for Selected Day */}
        <div className="min-h-[420px] flex flex-col">
          {renderTimelineColumns([selectedDate], false)}
        </div>
      </div>
    );
  };

  const renderTimelineColumns = (datesToRender: string[], isWeekHighlightOnly = false) => {
    const startMin = 7 * 60;
    const endMin = 23 * 60;

    return (
      <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
        {/* Column Day Headers */}
        <div
          className="grid border-b border-slate-200/80 dark:border-slate-700/60 bg-slate-50/70 dark:bg-slate-900/60 shrink-0"
          style={{
            gridTemplateColumns: `64px repeat(${datesToRender.length}, minmax(0, 1fr))`,
          }}
        >
          <div className="p-2 text-[10px] font-mono text-slate-400 flex items-end justify-end pr-2">
            {isWeekHighlightOnly ? 'highlights' : 'all-day'}
          </div>
          {datesToRender.map((dStr) => {
            const { y, mIdx, d } = parseYmd(dStr);
            const dt = new Date(y, mIdx, d);
            const dayName = dt.toLocaleDateString('en-US', { weekday: 'short' });
            const isToday = dStr === todayStr;
            const isSel = dStr === selectedDate;
            const totalDayItems = eventsByDate.get(dStr) || [];
            const visibleDayItems = isWeekHighlightOnly
              ? (() => {
                  const main = totalDayItems.filter(isMainWeekEvent);
                  if (main.length > 0) return main;
                  return totalDayItems.filter((ev) => ev.layer === 'tasks').slice(0, 2);
                })()
              : totalDayItems;
            const allDayItems = visibleDayItems.filter((ev) => timeToMinutes(ev.startTime) === null);
            const hiddenCount = Math.max(0, totalDayItems.length - visibleDayItems.length);
            const maxPills = isWeekHighlightOnly ? 2 : allDayItems.length;
            const overflowAllDay = Math.max(0, allDayItems.length - maxPills);
            const dailyPromptCount = hiddenCount + overflowAllDay;

            return (
              <div
                key={dStr}
                onClick={() => openDayView(dStr, null)}
                title="Click to open Daily View for all entries"
                className={`p-2 border-l border-slate-200/60 dark:border-slate-700/40 cursor-pointer space-y-1 hover:bg-sky-500/5 transition-colors ${
                  isSel ? 'bg-sky-500/8 dark:bg-sky-500/10' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {dayName}
                  </span>
                  <span
                    className={`w-6 h-6 rounded-full text-xs font-mono font-bold flex items-center justify-center ${
                      isToday
                        ? 'bg-rose-500 text-white'
                        : isSel
                        ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                        : 'text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {d}
                  </span>
                </div>
                <div className="space-y-0.5 max-h-28 overflow-y-auto">
                  {allDayItems.slice(0, maxPills).map((ev) => (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openDayView(dStr, ev.id);
                      }}
                      className={`w-full text-left px-1.5 py-0.5 rounded text-[10px] font-semibold truncate border cursor-pointer ${
                        ACCENT_STYLES[ev.accentColor].pill
                      }`}
                    >
                      {ev.title}
                    </button>
                  ))}
                  {isWeekHighlightOnly && dailyPromptCount > 0 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openDayView(dStr, null);
                      }}
                      className="w-full text-left text-[9px] font-mono font-bold text-sky-700 dark:text-sky-300 hover:underline px-1 cursor-pointer"
                    >
                      +{dailyPromptCount} in Daily &rarr;
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Scrollable Hourly Grid */}
        <div className="flex-1 overflow-y-auto relative">
          <div
            className="grid relative"
            style={{
              gridTemplateColumns: `64px repeat(${datesToRender.length}, minmax(0, 1fr))`,
              height: `${HOURS.length * HOUR_HEIGHT_PX}px`,
            }}
          >
            {/* Left Hour Axis */}
            <div className="relative border-r border-slate-200/70 dark:border-slate-700/50 select-none">
              {HOURS.map((h, i) => (
                <div
                  key={h}
                  style={{ top: `${i * HOUR_HEIGHT_PX}px`, height: `${HOUR_HEIGHT_PX}px` }}
                  className="absolute inset-x-0 pr-2 text-right"
                >
                  <span className="-mt-2 block text-[10px] font-mono text-slate-400 dark:text-slate-500">
                    {formatHourLabel(h)}
                  </span>
                </div>
              ))}
            </div>

            {/* Day Columns */}
            {datesToRender.map((dStr) => {
              const rawDayItems = eventsByDate.get(dStr) || [];
              const sourceItems = isWeekHighlightOnly
                ? rawDayItems.filter(isMainWeekEvent)
                : rawDayItems;
              const timedItems = sourceItems.filter(
                (ev) => timeToMinutes(ev.startTime) !== null
              );
              const isToday = dStr === todayStr;
              const nowTopPx =
                nowMinutesIST >= startMin && nowMinutesIST <= endMin
                  ? ((nowMinutesIST - startMin) / 60) * HOUR_HEIGHT_PX
                  : null;

              return (
                <div
                  key={dStr}
                  onClick={() => openDayView(dStr, null)}
                  className="relative border-l border-slate-200/60 dark:border-slate-700/40 cursor-pointer"
                >
                  {HOURS.map((h, idx) => (
                    <div
                      key={h}
                      style={{ top: `${idx * HOUR_HEIGHT_PX}px`, height: `${HOUR_HEIGHT_PX}px` }}
                      className={`absolute inset-x-0 border-b ${
                        h === 12
                          ? 'border-slate-300 dark:border-slate-600'
                          : 'border-slate-200/50 dark:border-slate-800/70'
                      }`}
                    />
                  ))}

                  {isToday && nowTopPx !== null && (
                    <div
                      style={{ top: `${nowTopPx}px` }}
                      className="absolute inset-x-0 z-20 pointer-events-none flex items-center"
                    >
                      <span className="w-2 h-2 rounded-full bg-rose-500 -ml-1" />
                      <div className="flex-1 h-[1.5px] bg-rose-500" />
                    </div>
                  )}

                  {timedItems.map((ev, evIdx) => {
                    const sMinRaw = timeToMinutes(ev.startTime) ?? 9 * 60;
                    const eMinRaw = timeToMinutes(ev.endTime) ?? sMinRaw + 60;
                    const clampedStart = Math.max(startMin, Math.min(endMin - 30, sMinRaw));
                    const clampedEnd = Math.max(clampedStart + 30, Math.min(endMin, eMinRaw));
                    const topPx = ((clampedStart - startMin) / 60) * HOUR_HEIGHT_PX;
                    const heightPx = Math.max(26, ((clampedEnd - clampedStart) / 60) * HOUR_HEIGHT_PX);
                    const isSelectedEv = selectedEventId === ev.id;

                    // Simple overlap horizontal offset when multiple events sit in same column
                    const overlapSiblings = timedItems.filter((other) => {
                      const os = timeToMinutes(other.startTime) ?? 0;
                      const oe = timeToMinutes(other.endTime) ?? os + 60;
                      return os < eMinRaw && oe > sMinRaw;
                    });
                    const sibIdx = Math.max(0, overlapSiblings.findIndex((o) => o.id === ev.id));
                    const totalSibs = Math.max(1, overlapSiblings.length);
                    const widthPct = 100 / totalSibs;
                    const leftPct = sibIdx * widthPct;

                    return (
                      <button
                        key={`${ev.id}-${evIdx}`}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openDayView(dStr, ev.id);
                        }}
                        style={{
                          top: `${topPx}px`,
                          height: `${heightPx}px`,
                          left: `calc(${leftPct}% + 2px)`,
                          width: `calc(${widthPct}% - 4px)`,
                        }}
                        className={`absolute z-10 rounded-lg px-2 py-1 text-left overflow-hidden shadow-xs transition-all cursor-pointer ${
                          ACCENT_STYLES[ev.accentColor].block
                        } ${isSelectedEv ? 'ring-2 ring-slate-900 dark:ring-white z-30' : 'hover:brightness-95'}`}
                      >
                        <div className="text-[11px] font-bold truncate leading-tight flex items-center gap-1">
                          <span className="truncate">{ev.title}</span>
                          {ev.layer === 'meetings' && ev.meetingMode && (
                            <span className="px-1 py-0.2 rounded text-[8px] font-mono uppercase bg-white/60 dark:bg-black/30 shrink-0">
                              {getMeetingModeMeta(ev.meetingMode).shortLabel}
                            </span>
                          )}
                        </div>
                        <div className="text-[9px] font-mono opacity-80 truncate">
                          {formatMeetingTimeRange(ev.startTime, ev.endTime)}
                          {ev.meetingLocation ? ` • ${ev.meetingLocation}` : ''}
                        </div>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  const renderMiniMonth = (targetY: number, targetMIdx: number, compact = false) => {
    const firstDow = new Date(targetY, targetMIdx, 1).getDay();
    const totalD = new Date(targetY, targetMIdx + 1, 0).getDate();
    const monthLabel = new Date(targetY, targetMIdx, 1).toLocaleDateString('en-US', {
      month: compact ? 'short' : 'long',
      year: compact ? undefined : 'numeric',
    });

    return (
      <div className="space-y-1.5">
        <div className="flex items-center justify-between px-1">
          <span
            className={`font-bold ${
              compact ? 'text-xs text-rose-500' : 'text-xs text-slate-800 dark:text-slate-100'
            }`}
          >
            {monthLabel}
          </span>
          {!compact && (
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => {
                  const prev = new Date(targetY, targetMIdx - 1, 1);
                  setMiniCalDate({ y: prev.getFullYear(), mIdx: prev.getMonth() });
                }}
                className="p-1 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = new Date(targetY, targetMIdx + 1, 1);
                  setMiniCalDate({ y: next.getFullYear(), mIdx: next.getMonth() });
                }}
                className="p-1 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-7 text-center text-[9px] font-mono font-bold text-slate-400">
          {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((lbl, idx) => (
            <div key={idx} className={idx === 0 ? 'text-rose-500' : ''}>
              {lbl}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-0.5 text-center">
          {Array.from({ length: firstDow }).map((_, i) => (
            <div key={`e-${i}`} className="h-6" />
          ))}
          {Array.from({ length: totalD }).map((_, idx) => {
            const dNum = idx + 1;
            const dStr = toYmd(targetY, targetMIdx, dNum);
            const isSel = dStr === selectedDate;
            const isToday = dStr === todayStr;
            const hasEvents = (eventsByDate.get(dStr) || []).length > 0;

            return (
              <button
                key={dStr}
                type="button"
                onClick={() => {
                  onSelectDate(dStr);
                  setSelectedEventId(null);
                  if (compact) setViewMode('day');
                }}
                className={`h-6 w-6 mx-auto rounded-full text-[10px] font-mono flex flex-col items-center justify-center relative cursor-pointer transition-colors ${
                  isToday
                    ? 'bg-rose-500 text-white font-black'
                    : isSel
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 font-bold'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                }`}
              >
                <span>{dNum}</span>
                {hasEvents && !isToday && !isSel && (
                  <span className="w-1 h-1 rounded-full bg-sky-500 absolute bottom-0.5" />
                )}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  const monthFirstDow = new Date(selY, selMIdx, 1).getDay();
  const monthDaysCount = new Date(selY, selMIdx + 1, 0).getDate();

  return (
    <div className="w-full min-h-[calc(100dvh-4rem)] px-3 sm:px-5 py-3 flex flex-col gap-3">
      {/* APPLE CALENDAR TOP BAR */}
      <div className="glass-card rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={() => setSidebarOpen((p) => !p)}
            className="p-2 rounded-xl skeuo-well text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-slate-800 cursor-pointer"
            title="Toggle Calendars Sidebar"
          >
            <PanelLeft className="w-4 h-4" />
          </button>

          {onClickPlus && (
            <button
              type="button"
              onClick={() => {
                setSelectedEventId(null);
                onClickPlus();
              }}
              className="p-2 rounded-xl skeuo-well text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-slate-800 cursor-pointer"
              title="Quick Add Event / Task / Meeting"
            >
              <Plus className="w-4 h-4" />
            </button>
          )}

          <div>
            <h1 className="text-lg sm:text-xl font-black tracking-tight text-slate-900 dark:text-white leading-none">
              {selectedDateObj.toLocaleDateString('en-GB', {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              })}
            </h1>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5">
              {selectedDateObj.toLocaleDateString('en-US', { weekday: 'long' })}
            </p>
          </div>
        </div>

        {/* Center Segmented View Switcher: Day | Week | Month | Year */}
        <div className="inline-flex items-center p-1 rounded-full glass-pill-nav">
          {(['day', 'week', 'month', 'year'] as AppleCalendarViewMode[]).map((vm) => (
            <button
              key={vm}
              type="button"
              onClick={() => setViewMode(vm)}
              className={`px-3.5 py-1 rounded-full text-xs font-bold capitalize transition-all cursor-pointer ${
                viewMode === vm
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-[#38bdf8]/25 dark:text-white dark:border dark:border-[#38bdf8]/40'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {vm}
            </button>
          ))}
        </div>

        {/* Right Controls: < Today >, Scope, Sync */}
        <div className="flex items-center gap-2 flex-wrap">
          {visibilityScope && onChangeVisibilityScope && (
            <div className="inline-flex items-center p-0.5 rounded-full bg-slate-200/80 dark:bg-slate-900 border border-slate-300/70 dark:border-slate-700 text-[11px] font-bold">
              {(
                [
                  { id: 'my_schedule', label: 'My Schedule' },
                  { id: 'all_studio', label: 'All Studio' },
                ] as const
              ).map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => {
                    setSelectedEventId(null);
                    onChangeVisibilityScope(sc.id);
                  }}
                  className={`px-3 py-1 rounded-full cursor-pointer transition-all ${
                    visibilityScope === sc.id
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  {sc.label}
                </button>
              ))}
            </div>
          )}

          <div className="inline-flex items-center gap-0.5 skeuo-well p-1 rounded-xl">
            <button
              type="button"
              onClick={() => stepNavigation(-1)}
              className="p-1.5 rounded-lg hover:bg-white/80 dark:hover:bg-slate-800 cursor-pointer"
              title="Previous"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                onSelectDate(todayStr);
                const { y, mIdx } = parseYmd(todayStr);
                setMiniCalDate({ y, mIdx });
              }}
              className="px-2.5 py-1 rounded-lg text-xs font-bold hover:bg-white/80 dark:hover:bg-slate-800 cursor-pointer"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => stepNavigation(1)}
              className="p-1.5 rounded-lg hover:bg-white/80 dark:hover:bg-slate-800 cursor-pointer"
              title="Next"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {onOpenSyncModal && (
            <button
              type="button"
              onClick={onOpenSyncModal}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold skeuo-btn border flex items-center gap-1.5 cursor-pointer ${
                isSynced
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-400/40'
                  : 'bg-gradient-to-r from-[#2563eb] via-[#0ea5e9] to-[#10b981] text-white border-white/25'
              }`}
            >
              {isSynced ? <Check className="w-3.5 h-3.5" /> : <CalendarIcon className="w-3.5 h-3.5" />}
              <span>{isSynced ? 'Synced' : 'Export / .ics'}</span>
            </button>
          )}

          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="p-2 rounded-xl skeuo-well text-slate-700 dark:text-slate-200 cursor-pointer"
              title="Refresh Calendar"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-sky-500' : ''}`} />
            </button>
          )}
        </div>
      </div>

      {/* 3-PANE APPLE CALENDAR BODY */}
      <div className="flex-1 grid grid-cols-1 xl:grid-cols-12 gap-3.5 items-stretch min-h-0">
        {/* LEFT SIDEBAR: Calendar Layers + Filters + Mini Month */}
        {sidebarOpen && (
          <aside className="xl:col-span-2 glass-card-static rounded-2xl p-3.5 space-y-4">
            {(['Work & Schedule', 'Studio Operations'] as const).map((groupName) => (
              <div key={groupName} className="space-y-1.5">
                <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400 px-1">
                  {groupName}
                </div>
                {LAYER_CONFIG.filter((l) => l.group === groupName).map((layer) => (
                  <label
                    key={layer.key}
                    className="flex items-center gap-2 px-1.5 py-1 rounded-lg hover:bg-slate-200/50 dark:hover:bg-slate-800/60 cursor-pointer text-xs text-slate-800 dark:text-slate-200"
                  >
                    <input
                      type="checkbox"
                      checked={visibleLayers[layer.key]}
                      onChange={(e) =>
                        setVisibleLayers((prev) => ({ ...prev, [layer.key]: e.target.checked }))
                      }
                      className={`rounded ${layer.checkClass} cursor-pointer`}
                    />
                    <span className={`w-2 h-2 rounded-full shrink-0 ${layer.dotClass}`} />
                    <span className="truncate font-medium">{layer.label}</span>
                  </label>
                ))}
              </div>
            ))}

            {/* Project & Color Highlight Filters */}
            {projects.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-slate-200/70 dark:border-slate-700/50">
                <select
                  value={projectFilter}
                  onChange={(e) => setProjectFilter(e.target.value)}
                  aria-label="Filter by Project"
                  className="w-full px-2 py-1.5 rounded-lg skeuo-well text-[11px] font-semibold text-slate-800 dark:text-slate-200 truncate"
                >
                  <option value="ALL">All Projects</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>

                <select
                  value={colorFilter}
                  onChange={(e) => setColorFilter(e.target.value)}
                  aria-label="Filter by Color Coding"
                  className="w-full px-2 py-1.5 rounded-lg skeuo-well text-[11px] font-semibold text-slate-800 dark:text-slate-200"
                >
                  <option value="ALL">All Color Codes</option>
                  <option value="HIGHLIGHTED">Any Highlighted</option>
                  {PROJECT_HIGHLIGHT_THEMES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.id === 'none' ? 'Uncolored' : t.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700/50">
              {renderMiniMonth(miniCalDate.y, miniCalDate.mIdx)}
            </div>
          </aside>
        )}

        {/* CENTER MAIN CALENDAR CANVAS */}
        <div
          className={`${
            sidebarOpen ? 'xl:col-span-7' : 'xl:col-span-9'
          } glass-card-static rounded-2xl overflow-hidden flex flex-col min-h-[640px] ${
            viewMode === 'week' ? 'xl:h-[calc(100dvh-11rem)]' : ''
          }`}
        >
          {viewMode === 'day' && renderDailyView()}
          {viewMode === 'week' && renderTimelineColumns(weekDates, true)}

          {viewMode === 'month' && (
            <div className="flex flex-col flex-1 overflow-y-auto">
              <div className="grid grid-cols-7 border-b border-slate-200/80 dark:border-slate-700/60 bg-slate-100/70 dark:bg-slate-900/60 text-center font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500 py-2">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, idx) => (
                  <div key={d} className={idx === 0 ? 'text-rose-500' : ''}>
                    {d}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1 p-1.5 flex-1">
                {Array.from({ length: monthFirstDow }).map((_, i) => (
                  <div key={`m-empty-${i}`} className="min-h-[96px] rounded-xl bg-slate-500/5 opacity-40" />
                ))}
                {Array.from({ length: monthDaysCount }).map((_, idx) => {
                  const dNum = idx + 1;
                  const dStr = toYmd(selY, selMIdx, dNum);
                  const dayItems = eventsByDate.get(dStr) || [];
                  const isToday = dStr === todayStr;
                  const isSel = dStr === selectedDate;
                  return (
                    <div
                      key={dStr}
                      onClick={() => openDayView(dStr, null)}
                      className={`min-h-[96px] p-1.5 rounded-xl border cursor-pointer flex flex-col gap-1 transition-all ${
                        isSel
                          ? 'bg-sky-500/10 border-sky-400 ring-1 ring-sky-400/50'
                          : 'bg-white/60 dark:bg-slate-900/40 border-slate-200/60 dark:border-slate-800 hover:bg-white/90 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={`w-6 h-6 rounded-full text-xs font-mono font-bold flex items-center justify-center ${
                            isToday
                              ? 'bg-rose-500 text-white'
                              : isSel
                              ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                              : 'text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {dNum}
                        </span>
                        {dayItems.length > 3 && (
                          <span className="text-[9px] font-mono font-bold text-sky-600 dark:text-sky-300">
                            +{dayItems.length - 3} more
                          </span>
                        )}
                      </div>
                      <div className="space-y-0.5 overflow-hidden">
                        {dayItems.slice(0, 3).map((ev) => (
                          <button
                            key={ev.id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openDayView(dStr, ev.id);
                            }}
                            className={`w-full text-left px-1.5 py-0.5 rounded text-[9px] font-semibold border truncate cursor-pointer flex items-center gap-1 ${
                              ACCENT_STYLES[ev.accentColor].pill
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                ACCENT_STYLES[ev.accentColor].dot
                              }`}
                            />
                            <span className="truncate">{ev.title}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {viewMode === 'year' && (
            <div className="p-4 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {Array.from({ length: 12 }).map((_, mIdx) => (
                <div
                  key={mIdx}
                  className="p-3 rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-white/60 dark:bg-slate-900/40"
                >
                  {renderMiniMonth(selY, mIdx, true)}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* RIGHT INSPECTOR PANEL (Apple Calendar Event Detail + Day Agenda + Quick Add) */}
        <div className="xl:col-span-3 space-y-4 sticky top-20">
          {selectedEvent ? (
            <div className="glass-card-static rounded-2xl p-4 space-y-3.5">
              <div className="flex items-start justify-between gap-2 border-b border-slate-200/70 dark:border-slate-700/50 pb-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                        ACCENT_STYLES[selectedEvent.accentColor].dot
                      }`}
                    />
                    <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                      {selectedEvent.layer}
                    </span>
                    {selectedEvent.layer === 'meetings' && (
                      <span
                        className={`px-1.5 py-0.5 rounded-md text-[9px] font-mono font-bold border ${
                          getMeetingModeMeta(selectedEvent.meetingMode).badgeClass
                        }`}
                      >
                        {getMeetingModeMeta(selectedEvent.meetingMode).label}
                      </span>
                    )}
                  </div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white leading-snug">
                    {selectedEvent.title}
                  </h3>
                  {selectedEvent.subtitle && (
                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      {selectedEvent.subtitle}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {selectedEvent.priority && (
                      <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-400/30">
                        {selectedEvent.priority}
                      </span>
                    )}
                    {selectedEvent.statusTag && (
                      <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-300/60 dark:border-slate-700">
                        {selectedEvent.statusTag}
                      </span>
                    )}
                  </div>
                  {selectedEvent.projectName && (
                    <div className="text-xs font-semibold text-sky-700 dark:text-sky-300">
                      {selectedEvent.projectName}
                    </div>
                  )}
                  {selectedEvent.meetingLocation && (
                    <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-amber-500 shrink-0" />
                      <span>{selectedEvent.meetingLocation}</span>
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedEventId(null)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                  title="Back to Day Agenda"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Date & Time A to B */}
              <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between text-slate-700 dark:text-slate-200">
                  <span className="font-semibold">{formatShortDate(selectedEvent.date)}</span>
                  <span className="font-mono font-bold text-sky-700 dark:text-sky-300">
                    {selectedEvent.startTime || selectedEvent.endTime
                      ? formatMeetingTimeRange(selectedEvent.startTime, selectedEvent.endTime)
                      : 'All day'}
                  </span>
                </div>

                {/* Alert / Reminder Selector */}
                {(selectedEvent.layer === 'meetings' || selectedEvent.layer === 'tasks') && (
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-slate-500 flex items-center gap-1">
                      <Bell className="w-3.5 h-3.5 text-amber-500" />
                      Alert
                    </span>
                    <select
                      value={
                        selectedEvent.reminderMinutes !== null &&
                        selectedEvent.reminderMinutes !== undefined
                          ? String(selectedEvent.reminderMinutes)
                          : ''
                      }
                      onChange={(e) => {
                        const val = e.target.value === '' ? null : Number(e.target.value);
                        void onUpdateReminder?.(selectedEvent, val);
                      }}
                      className="px-2 py-1 rounded-lg skeuo-well text-[11px] font-mono text-slate-800 dark:text-slate-200"
                    >
                      <option value="">None</option>
                      <option value="0">At time of event</option>
                      <option value="10">10 minutes before</option>
                      <option value="15">15 minutes before</option>
                      <option value="30">30 minutes before</option>
                      <option value="60">1 hour before</option>
                      <option value="1440">1 day before</option>
                    </select>
                  </div>
                )}
              </div>

              {/* Attendees & RSVP */}
              {selectedEvent.attendees && selectedEvent.attendees.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-slate-200/70 dark:border-slate-700/50">
                  <div className="text-[10px] font-mono font-bold uppercase text-slate-400 flex items-center gap-1">
                    <Users className="w-3 h-3" /> Attendees ({selectedEvent.attendees.length})
                  </div>
                  <div className="space-y-1 max-h-28 overflow-y-auto">
                    {selectedEvent.attendees.map((att) => (
                      <div
                        key={att}
                        className="flex items-center gap-1.5 text-[11px] text-slate-700 dark:text-slate-300 truncate"
                      >
                        <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                        <span className="truncate">{att}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Join Links & Meeting Notes */}
              {(selectedEvent.meetingLink ||
                extractUrls(selectedEvent.notes).length > 0 ||
                selectedEvent.layer === 'meetings') && (
                <div className="space-y-2 pt-2 border-t border-slate-200/70 dark:border-slate-700/50 text-xs">
                  {selectedEvent.meetingLink && (
                    <a
                      href={selectedEvent.meetingLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1.5 text-sky-600 dark:text-sky-400 font-semibold hover:underline break-all"
                    >
                      <Link2 className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{selectedEvent.meetingLink}</span>
                    </a>
                  )}
                  {extractUrls(selectedEvent.notes).map((url) => (
                    <a
                      key={url}
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1.5 text-sky-600 dark:text-sky-400 hover:underline text-[11px] break-all"
                    >
                      <ExternalLink className="w-3 h-3 shrink-0" />
                      <span className="truncate">{url}</span>
                    </a>
                  ))}

                  {selectedEvent.layer === 'meetings' && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-mono font-bold uppercase text-slate-400">
                          Meeting Notes &amp; Updates
                        </span>
                        {onUpdateMeetingNotes && !editingNotes && (
                          <button
                            type="button"
                            onClick={() => {
                              setNoteDraft(selectedEvent.notes || '');
                              setEditingNotes(true);
                            }}
                            className="text-[10px] font-bold text-sky-600 hover:underline cursor-pointer"
                          >
                            Edit Notes
                          </button>
                        )}
                      </div>
                      {editingNotes ? (
                        <div className="space-y-1.5">
                          <textarea
                            rows={3}
                            value={noteDraft}
                            onChange={(e) => setNoteDraft(e.target.value)}
                            className="w-full p-2 rounded-xl skeuo-well text-xs text-slate-900 dark:text-white focus:outline-none"
                          />
                          <div className="flex justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingNotes(false)}
                              className="px-2 py-1 text-[10px] text-slate-500 cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await onUpdateMeetingNotes?.(selectedEvent, noteDraft);
                                setEditingNotes(false);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#053229] text-white text-[10px] font-bold cursor-pointer"
                            >
                              Save Notes
                            </button>
                          </div>
                        </div>
                      ) : (
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 whitespace-pre-wrap bg-slate-100/60 dark:bg-slate-900/50 p-2 rounded-xl">
                          {selectedEvent.notes || 'No meeting notes logged yet.'}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Actions: Task Complete / RSVP Decline-Maybe-Accept / Google Calendar */}
              <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700/50 space-y-2">
                {selectedEvent.canToggleComplete && onToggleTaskComplete && (
                  <button
                    type="button"
                    onClick={() => void onToggleTaskComplete(selectedEvent)}
                    className="w-full py-1.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                  >
                    {selectedEvent.isCompleted ? 'Reopen Task' : 'Mark Task Completed'}
                  </button>
                )}

                {selectedEvent.layer === 'meetings' && onRespondRsvp && currentUserId && (
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['declined', 'maybe', 'accepted'] as const).map((dec) => {
                      const active = selectedEvent.rsvpByUser?.[currentUserId] === dec;
                      const label = dec === 'declined' ? 'Decline' : dec === 'maybe' ? 'Maybe' : 'Accept';
                      return (
                        <button
                          key={dec}
                          type="button"
                          onClick={() => void onRespondRsvp(selectedEvent, dec)}
                          className={`py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer transition-all ${
                            active
                              ? dec === 'accepted'
                                ? 'bg-emerald-600 text-white border-emerald-500'
                                : dec === 'declined'
                                ? 'bg-rose-600 text-white border-rose-500'
                                : 'bg-amber-500 text-white border-amber-400'
                              : 'skeuo-well text-slate-700 dark:text-slate-200 border-slate-300/50 dark:border-slate-700'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                )}

                <a
                  href={buildGoogleCalendarUrl({
                    title: selectedEvent.title,
                    date: selectedEvent.date,
                    startTime: selectedEvent.startTime,
                    endTime: selectedEvent.endTime,
                    location:
                      selectedEvent.meetingLocation ||
                      (selectedEvent.layer === 'meetings' && selectedEvent.meetingMode
                        ? getMeetingModeMeta(selectedEvent.meetingMode).label
                        : undefined),
                    description: selectedEvent.notes || selectedEvent.subtitle || undefined,
                    attendees: selectedEvent.attendees,
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-1.5 rounded-xl text-xs font-bold skeuo-well text-sky-700 dark:text-sky-300 flex items-center justify-center gap-1.5 hover:underline"
                >
                  <span>Open in Google Calendar</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          ) : (
            <div className="glass-card-static rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 border-b border-slate-200/70 dark:border-slate-700/50 pb-2.5">
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                    Selected Day Agenda
                  </div>
                  <h3 className="text-sm font-black text-slate-900 dark:text-white">
                    {formatShortDayHeader(selectedDate)} ({selectedDayEvents.length})
                  </h3>
                </div>
                {viewMode !== 'day' && (
                  <button
                    type="button"
                    onClick={() => setViewMode('day')}
                    className="px-2 py-1 rounded-lg text-[10px] font-bold text-sky-700 dark:text-sky-300 bg-sky-500/10 hover:bg-sky-500/20 cursor-pointer shrink-0"
                  >
                    Open Daily &rarr;
                  </button>
                )}
              </div>

              <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
                {selectedDayEvents.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center">
                    No items scheduled for {formatShortDayHeader(selectedDate)}.
                  </p>
                ) : (
                  selectedDayEvents.map((ev) => (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => {
                        setSelectedEventId(ev.id);
                        setEditingNotes(false);
                      }}
                      className="w-full text-left p-2.5 rounded-xl glass-card hover:border-sky-400/50 transition-all cursor-pointer space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white truncate">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              ACCENT_STYLES[ev.accentColor].dot
                            }`}
                          />
                          <span className={`truncate ${ev.isCompleted ? 'line-through opacity-60' : ''}`}>
                            {ev.title}
                          </span>
                        </span>
                        {(ev.startTime || ev.endTime) && (
                          <span className="text-[10px] font-mono text-sky-600 dark:text-sky-300 shrink-0 flex items-center gap-0.5">
                            <Clock className="w-2.5 h-2.5" />
                            {formatMeetingTimeRange(ev.startTime, ev.endTime)}
                          </span>
                        )}
                      </div>
                      {(ev.projectName || ev.subtitle || (ev.layer === 'meetings' && ev.meetingMode)) && (
                        <div className="text-[10px] font-mono text-slate-500 truncate flex items-center gap-1.5">
                          {ev.layer === 'meetings' && ev.meetingMode && (
                            <span
                              className={`px-1.5 py-0.2 rounded border text-[9px] font-bold shrink-0 ${
                                getMeetingModeMeta(ev.meetingMode).badgeClass
                              }`}
                            >
                              {getMeetingModeMeta(ev.meetingMode).shortLabel}
                            </span>
                          )}
                          {ev.priority && (
                            <span className="px-1 py-0.2 rounded bg-amber-500/15 text-amber-800 dark:text-amber-300 text-[9px] font-bold shrink-0">
                              {ev.priority}
                            </span>
                          )}
                          <span className="truncate">
                            {ev.meetingLocation || ev.subtitle || ev.projectName}
                          </span>
                        </div>
                      )}
                      {ev.notes && (
                        <p className="text-[10px] text-slate-500 dark:text-slate-400 line-clamp-1">
                          {ev.notes}
                        </p>
                      )}
                    </button>
                  ))
                )}
              </div>

              {quickAddPanel}
            </div>
          )}

          {extraFooterInspector}
        </div>
      </div>
    </div>
  );
}
