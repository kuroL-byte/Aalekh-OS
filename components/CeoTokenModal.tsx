'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Crown,
  Loader2,
  MapPin,
  Play,
  RefreshCw,
  Send,
  ShieldCheck,
  Ticket,
  Trash2,
  Video,
  X,
  XCircle,
} from 'lucide-react';
import { createClient } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';
import { studioToast } from '@/lib/toast';
import TimePicker12h from '@/components/TimePicker12h';
import {
  CEO_DURATION_OPTIONS,
  CEO_MEETING_MODE_OPTIONS,
  CEO_PREFERRED_WINDOWS,
  canManageCeoTokens,
  computeEndTimeFromDuration,
  findCeoSlotConflicts,
  formatTime12hLabel,
  isActiveCeoTokenStatus,
  isJayeshCeoActor,
  type CeoBusySlot,
  type CeoMeetingMode,
  type CeoMeetingTokenRecord,
  type CeoTokenPriority,
} from '@/lib/ceoTokens';

interface ProjectOption {
  id: string;
  name: string;
}

interface CeoTokenModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: 'my_token' | 'queue';
  onUpdated?: () => void;
}

function todayYmd(): string {
  return new Date().toISOString().split('T')[0];
}

function getStatusBadgeClass(status: string): string {
  switch (status) {
    case 'SCHEDULED':
      return 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-emerald-500/35';
    case 'IN_PROGRESS':
      return 'bg-sky-500/15 text-sky-800 dark:text-sky-200 border-sky-500/35';
    case 'PENDING':
      return 'bg-amber-500/15 text-amber-900 dark:text-amber-200 border-amber-500/35';
    case 'DECLINED':
      return 'bg-rose-500/15 text-rose-800 dark:text-rose-200 border-rose-500/35';
    case 'CANCELLED':
      return 'bg-slate-200/80 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-300';
    default:
      return 'bg-teal-500/15 text-teal-800 dark:text-teal-200 border-teal-500/35';
  }
}

export default function CeoTokenModal(props: CeoTokenModalProps) {
  if (!props.isOpen) return null;
  return <CeoTokenModalInner key={props.initialTab || 'default'} {...props} />;
}

function CeoTokenModalInner({
  onClose,
  initialTab,
  onUpdated,
}: CeoTokenModalProps) {
  const { user } = useAuth();
  const supabase = useMemo(() => createClient(), []);

  const isJayesh = isJayeshCeoActor({
    id: user?.id,
    email: user?.email,
    full_name: user?.full_name,
    department: user?.department,
    role_title: user?.role_title,
    designation: user?.designation,
  });

  const isManagerClient = canManageCeoTokens({
    id: user?.id,
    email: user?.email,
    full_name: user?.full_name,
    department: user?.department,
    role_title: user?.role_title,
    designation: user?.designation,
  });

  const [activeTab, setActiveTab] = useState<'my_token' | 'queue'>(
    initialTab || (isManagerClient ? 'queue' : 'my_token')
  );
  const [loading, setLoading] = useState(true);
  const [isCeoManager, setIsCeoManager] = useState(isManagerClient);
  const [canRaiseToken, setCanRaiseToken] = useState(!isJayesh);
  const [activeToken, setActiveToken] = useState<CeoMeetingTokenRecord | null>(null);
  const [queuePosition, setQueuePosition] = useState<number | null>(null);
  const [myTokens, setMyTokens] = useState<CeoMeetingTokenRecord[]>([]);
  const [allTokens, setAllTokens] = useState<CeoMeetingTokenRecord[]>([]);
  const [busySlots, setBusySlots] = useState<CeoBusySlot[]>([]);
  const [projects, setProjects] = useState<ProjectOption[]>([]);

  // Raise Token Form state
  const [title, setTitle] = useState('');
  const [agenda, setAgenda] = useState('');
  const [projectId, setProjectId] = useState('');
  const [priority, setPriority] = useState<CeoTokenPriority>('Normal');
  const [durationMins, setDurationMins] = useState<number>(15);
  const [preferredDate, setPreferredDate] = useState<string>(todayYmd());
  const [preferredWindow, setPreferredWindow] = useState<string>('Flexible');
  const [meetingMode, setMeetingMode] = useState<CeoMeetingMode>('in_office');
  const [submitting, setSubmitting] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);

  // Manager Queue Desk state
  const [queueFilter, setQueueFilter] = useState<'PENDING' | 'SCHEDULED' | 'ALL'>('PENDING');
  const [scheduleInspectDate, setScheduleInspectDate] = useState<string>(todayYmd());
  const [schedulingTokenId, setSchedulingTokenId] = useState<string | null>(null);
  const [slotDate, setSlotDate] = useState<string>(todayYmd());
  const [slotStartTime, setSlotStartTime] = useState<string>('11:00');
  const [slotEndTime, setSlotEndTime] = useState<string>('11:15');
  const [slotMode, setSlotMode] = useState<CeoMeetingMode>('in_office');
  const [slotLocationOrLink, setSlotLocationOrLink] = useState<string>('Jayesh Sir Cabin');
  const [slotNotes, setSlotNotes] = useState<string>('');
  const [allowOverlap, setAllowOverlap] = useState<boolean>(false);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  const [decliningTokenId, setDecliningTokenId] = useState<string | null>(null);
  const [declineReason, setDeclineReason] = useState<string>('');
  const [completingTokenId, setCompletingTokenId] = useState<string | null>(null);
  const [outcomeNotes, setOutcomeNotes] = useState<string>('');

  const broadcastUpdate = useCallback(() => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('archemist_ceo_tokens_updated'));
    }
    if (onUpdated) onUpdated();
  }, [onUpdated]);

  const loadTokenData = useCallback(async () => {
    try {
      const res = await fetch('/api/ceo-tokens', { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data?.success) {
        setIsCeoManager(Boolean(data.isCeoManager));
        setCanRaiseToken(Boolean(data.canRaiseToken));
        setActiveToken(data.activeToken || null);
        setQueuePosition(typeof data.queuePosition === 'number' ? data.queuePosition : null);
        setMyTokens(Array.isArray(data.myTokens) ? data.myTokens : []);
        setBusySlots(Array.isArray(data.busySlots) ? data.busySlots : []);
        if (Array.isArray(data.allTokens)) {
          setAllTokens(data.allTokens);
        }
      }
    } catch {
      // ignore transient error
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve()
      .then(() => {
        if (!active) return;
        return Promise.all([
          loadTokenData(),
          supabase
            .from('projects')
            .select('id, project_name, name, project_code')
            .order('created_at', { ascending: false })
            .limit(80)
            .then(({ data }) => {
              if (!active || !Array.isArray(data)) return;
              setProjects(
                data.map(
                  (p: {
                    id: string;
                    project_name?: string | null;
                    name?: string | null;
                    project_code?: string | null;
                  }) => ({
                    id: p.id,
                    name: p.project_name || p.name || p.project_code || 'Project',
                  })
                )
              );
            }),
        ]);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [loadTokenData, supabase]);

  const busyOnPreferredDate = useMemo(() => {
    const d = preferredDate || todayYmd();
    return busySlots.filter((s) => s.date === d);
  }, [busySlots, preferredDate]);

  const busyOnInspectDate = useMemo(() => {
    const d = scheduleInspectDate || todayYmd();
    return busySlots.filter((s) => s.date === d);
  }, [busySlots, scheduleInspectDate]);

  const slotConflicts = useMemo(() => {
    if (!schedulingTokenId) return [];
    return findCeoSlotConflicts(busySlots, {
      scheduledDate: slotDate,
      startTime: slotStartTime,
      endTime: slotEndTime,
      excludeTokenId: schedulingTokenId,
    });
  }, [busySlots, schedulingTokenId, slotDate, slotStartTime, slotEndTime]);

  const handleRaiseToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      studioToast.error('Topic Required', 'Please enter a concise topic for Jayesh Sir.');
      return;
    }
    setSubmitting(true);
    try {
      const selectedProj = projects.find((p) => p.id === projectId);
      const res = await fetch('/api/ceo-tokens', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          agenda: agenda.trim() || undefined,
          projectId: selectedProj?.id || null,
          projectName: selectedProj?.name || null,
          priority,
          requestedDurationMins: durationMins,
          preferredDate: preferredDate || null,
          preferredWindow,
          meetingMode,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Could not raise CEO meeting token.');
      }

      studioToast.success(
        `Token ${data.token?.token_code || 'Raised'}`,
        data.message || 'Your meeting token is now in Jayesh Sir / HR queue.'
      );
      setTitle('');
      setAgenda('');
      await loadTokenData();
      broadcastUpdate();
    } catch (err: unknown) {
      studioToast.error(
        'Cannot Raise Token',
        err instanceof Error ? err.message : 'Error raising CEO token.'
      );
      await loadTokenData();
    } finally {
      setSubmitting(false);
    }
  };

  const handleWithdrawActiveToken = async () => {
    if (!activeToken) return;
    setWithdrawing(true);
    try {
      const res = await fetch(`/api/ceo-tokens/${encodeURIComponent(activeToken.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'withdraw' }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Could not withdraw token.');
      }
      studioToast.success('Token Withdrawn', data.message || 'You can raise a fresh token anytime.');
      await loadTokenData();
      broadcastUpdate();
    } catch (err: unknown) {
      studioToast.error('Withdraw Failed', err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setWithdrawing(false);
    }
  };

  const startSlotAllocator = (tok: CeoMeetingTokenRecord) => {
    const initialDate = tok.scheduled_date || tok.preferred_date || todayYmd();
    const initialStart = tok.scheduled_start_time || '11:00';
    const initialEnd =
      tok.scheduled_end_time ||
      computeEndTimeFromDuration(initialStart, tok.requested_duration_mins || 15);
    setSchedulingTokenId(tok.id);
    setDecliningTokenId(null);
    setCompletingTokenId(null);
    setSlotDate(initialDate);
    setScheduleInspectDate(initialDate);
    setSlotStartTime(initialStart);
    setSlotEndTime(initialEnd);
    setSlotMode(tok.meeting_mode || 'in_office');
    setSlotLocationOrLink(
      tok.scheduled_location_or_link ||
        (tok.meeting_mode === 'online' ? 'Google Meet / Online Link' : 'Jayesh Sir Cabin')
    );
    setSlotNotes(tok.ceo_notes || '');
    setAllowOverlap(false);
  };

  const handleConfirmSlot = async (tok: CeoMeetingTokenRecord) => {
    setActionBusyId(tok.id);
    try {
      const isReschedule = tok.status === 'SCHEDULED' || tok.status === 'IN_PROGRESS';
      const res = await fetch(`/api/ceo-tokens/${encodeURIComponent(tok.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: isReschedule ? 'reschedule' : 'schedule',
          scheduledDate: slotDate,
          scheduledStartTime: slotStartTime,
          scheduledEndTime: slotEndTime,
          meetingMode: slotMode,
          scheduledLocationOrLink: slotLocationOrLink.trim() || undefined,
          ceoNotes: slotNotes.trim() || undefined,
          allowOverlap,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Could not assign meeting slot.');
      }
      studioToast.success('Slot Allotted', data.message || 'Employee & Jayesh Sir notified.');
      setSchedulingTokenId(null);
      await loadTokenData();
      broadcastUpdate();
    } catch (err: unknown) {
      studioToast.error('Schedule Failed', err instanceof Error ? err.message : 'Error assigning slot.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleLifecycleAction = async (
    tok: CeoMeetingTokenRecord,
    action: 'start' | 'complete' | 'decline',
    notes?: string
  ) => {
    setActionBusyId(tok.id);
    try {
      const res = await fetch(`/api/ceo-tokens/${encodeURIComponent(tok.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          ...(action === 'decline' ? { ceoNotes: notes } : { outcomeNotes: notes }),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Could not update token status.');
      }
      studioToast.success('Token Updated', data.message || `${tok.token_code} updated.`);
      setDecliningTokenId(null);
      setDeclineReason('');
      setCompletingTokenId(null);
      setOutcomeNotes('');
      await loadTokenData();
      broadcastUpdate();
    } catch (err: unknown) {
      studioToast.error('Action Failed', err instanceof Error ? err.message : 'Error updating token.');
    } finally {
      setActionBusyId(null);
    }
  };

  const filteredQueueTokens = useMemo(() => {
    if (queueFilter === 'PENDING') return allTokens.filter((t) => t.status === 'PENDING');
    if (queueFilter === 'SCHEDULED') {
      return allTokens.filter((t) => t.status === 'SCHEDULED' || t.status === 'IN_PROGRESS');
    }
    return allTokens;
  }, [allTokens, queueFilter]);

  const pendingBadgeCount = allTokens.filter((t) => t.status === 'PENDING').length;
  const pastMyTokens = myTokens.filter((t) => !isActiveCeoTokenStatus(t.status));

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[130] bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-[#0b1322] border border-slate-200 dark:border-sky-400/20 rounded-3xl w-full max-w-4xl max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden"
      >
        {/* Top Header */}
        <div className="px-5 sm:px-6 py-4 bg-gradient-to-r from-[#053229] via-[#09473a] to-[#0f172a] text-[#E1D4C2] flex items-center justify-between gap-3 shrink-0 border-b border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-400/20 border border-amber-300/40 text-amber-300 flex items-center justify-center shrink-0">
              <Crown className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-bold text-base text-white truncate">
                Jayesh Sir (CEO) • Meeting Token Desk
              </h2>
              <p className="text-[11px] text-[#BCDDDC]/85 truncate">
                1 active token at a time per employee • Booked CEO slots block double-booking • Only Jayesh Sir &amp; HR assign slots
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadTokenData()}
              className="p-2 rounded-xl hover:bg-white/10 text-white/80 cursor-pointer"
              title="Refresh queue"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl hover:bg-white/10 text-white cursor-pointer"
              aria-label="Close CEO token modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Role Tabs */}
        <div className="px-5 sm:px-6 py-2.5 bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            {isCeoManager && (
              <button
                type="button"
                onClick={() => setActiveTab('queue')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  activeTab === 'queue'
                    ? 'bg-[#053229] text-white shadow-xs'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
                <span>{isJayesh ? 'My CEO Meeting Queue' : 'HR • CEO Slot Coordinator'}</span>
                {pendingBadgeCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black">
                    {pendingBadgeCount}
                  </span>
                )}
              </button>
            )}
            {!isJayesh && (
              <button
                type="button"
                onClick={() => setActiveTab('my_token')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  activeTab === 'my_token'
                    ? 'bg-[#053229] text-white shadow-xs'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10'
                }`}
              >
                <Ticket className="w-3.5 h-3.5 text-emerald-400" />
                <span>My Token Request</span>
                {activeToken && (
                  <span className="px-1.5 py-0.2 rounded-full bg-emerald-400 text-slate-950 text-[10px] font-black font-mono">
                    {activeToken.token_code}
                  </span>
                )}
              </button>
            )}
          </div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
            Target: <strong className="text-slate-800 dark:text-white">Jayesh Kulkarni (CEO)</strong> only
          </span>
        </div>

        {/* Modal Body */}
        <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-5">
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs font-mono text-slate-500">
              <Loader2 className="w-6 h-6 animate-spin text-[#053229] dark:text-sky-400" />
              <span>Syncing Jayesh Sir&apos;s meeting tokens &amp; booked schedule...</span>
            </div>
          ) : activeTab === 'queue' && isCeoManager ? (
            /* ================= MANAGER VIEW (JAYESH SIR + HR ONLY) ================= */
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Left 8 cols: Queue List */}
              <div className="lg:col-span-8 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 gap-1">
                    {(
                      [
                        { id: 'PENDING', label: `Pending (${allTokens.filter((t) => t.status === 'PENDING').length})` },
                        {
                          id: 'SCHEDULED',
                          label: `Scheduled (${allTokens.filter((t) => t.status === 'SCHEDULED' || t.status === 'IN_PROGRESS').length})`,
                        },
                        { id: 'ALL', label: `All (${allTokens.length})` },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setQueueFilter(tab.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                          queueFilter === tab.id
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredQueueTokens.length === 0 ? (
                  <div className="py-12 text-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-500">
                    No tokens in this view.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredQueueTokens.map((tok) => {
                      const isScheduling = schedulingTokenId === tok.id;
                      const isDeclining = decliningTokenId === tok.id;
                      const isCompleting = completingTokenId === tok.id;
                      const busy = actionBusyId === tok.id;

                      return (
                        <div
                          key={tok.id}
                          className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900/70 p-4 space-y-3 shadow-2xs"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="px-2 py-0.5 rounded-lg bg-[#053229] text-amber-300 text-[11px] font-mono font-extrabold">
                                  {tok.token_code}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase ${getStatusBadgeClass(
                                    tok.status
                                  )}`}
                                >
                                  {tok.status.replace('_', ' ')}
                                </span>
                                {tok.priority !== 'Normal' && (
                                  <span
                                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                      tok.priority === 'Urgent'
                                        ? 'bg-rose-100 text-rose-800'
                                        : 'bg-amber-100 text-amber-900'
                                    }`}
                                  >
                                    {tok.priority}
                                  </span>
                                )}
                                <span className="text-xs font-bold text-slate-800 dark:text-white">
                                  {tok.requester_name}
                                </span>
                                {tok.requester_department && (
                                  <span className="text-[10px] font-mono uppercase text-slate-500">
                                    • {tok.requester_department.replace('_', ' ')}
                                  </span>
                                )}
                              </div>
                              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                                {tok.title}
                              </h4>
                              {tok.agenda && (
                                <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap">
                                  {tok.agenda}
                                </p>
                              )}
                              <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 pt-0.5">
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="w-3 h-3" /> {tok.requested_duration_mins} mins
                                </span>
                                {tok.preferred_date && (
                                  <span className="inline-flex items-center gap-1">
                                    <Calendar className="w-3 h-3" /> Pref: {tok.preferred_date} ({tok.preferred_window || 'Flexible'})
                                  </span>
                                )}
                                {tok.project_name && (
                                  <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium">
                                    {tok.project_name}
                                  </span>
                                )}
                              </div>
                            </div>

                            {tok.scheduled_date && tok.scheduled_start_time && (
                              <div className="px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-700/40 text-right shrink-0">
                                <div className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
                                  Allotted Slot
                                </div>
                                <div className="text-xs font-extrabold text-emerald-900 dark:text-white">
                                  {tok.scheduled_date}
                                </div>
                                <div className="text-[11px] font-mono font-bold text-emerald-800 dark:text-emerald-200">
                                  {formatTime12hLabel(tok.scheduled_start_time)} –{' '}
                                  {formatTime12hLabel(tok.scheduled_end_time)}
                                </div>
                                {tok.assigned_by_name && (
                                  <div className="text-[10px] text-emerald-700/80 dark:text-emerald-300/80">
                                    By {tok.assigned_by_name}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>

                          {/* Action Bar */}
                          {isActiveCeoTokenStatus(tok.status) && !isScheduling && !isDeclining && !isCompleting && (
                            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-white/10">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => startSlotAllocator(tok)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#053229] hover:bg-[#084a3c] text-white text-xs font-bold cursor-pointer"
                              >
                                <Calendar className="w-3.5 h-3.5 text-amber-300" />
                                <span>
                                  {tok.status === 'PENDING' ? 'Assign Time Slot' : 'Reschedule Slot'}
                                </span>
                              </button>

                              {tok.status === 'SCHEDULED' && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleLifecycleAction(tok, 'start')}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer"
                                >
                                  <Play className="w-3.5 h-3.5" />
                                  <span>Call In / Start</span>
                                </button>
                              )}

                              {(tok.status === 'SCHEDULED' || tok.status === 'IN_PROGRESS') && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => {
                                    setCompletingTokenId(tok.id);
                                    setOutcomeNotes('');
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>Mark Completed</span>
                                </button>
                              )}

                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  setDecliningTokenId(tok.id);
                                  setDeclineReason('');
                                }}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-bold cursor-pointer"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                <span>Decline</span>
                              </button>
                            </div>
                          )}

                          {/* Slot Allocation Form */}
                          {isScheduling && (
                            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-white/10 space-y-3">
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                <div>
                                  <label className="block text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300 mb-1">
                                    Meeting Date
                                  </label>
                                  <input
                                    type="date"
                                    value={slotDate}
                                    onChange={(e) => {
                                      setSlotDate(e.target.value);
                                      setScheduleInspectDate(e.target.value);
                                    }}
                                    className="w-full h-9 px-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-slate-900 text-xs font-semibold"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300 mb-1">
                                    Start Time
                                  </label>
                                  <TimePicker12h
                                    value={slotStartTime}
                                    onChange={(next) => {
                                      setSlotStartTime(next);
                                      if (next) {
                                        setSlotEndTime(
                                          computeEndTimeFromDuration(
                                            next,
                                            tok.requested_duration_mins || 15
                                          )
                                        );
                                      }
                                    }}
                                    outputFormat="24h"
                                    allowClear={false}
                                    compact
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300 mb-1">
                                    End Time
                                  </label>
                                  <TimePicker12h
                                    value={slotEndTime}
                                    onChange={setSlotEndTime}
                                    outputFormat="24h"
                                    allowClear={false}
                                    compact
                                  />
                                </div>
                              </div>

                              {slotConflicts.length > 0 && (
                                <div className="rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-xs text-rose-800 space-y-1.5">
                                  <div className="font-bold flex items-center gap-1.5">
                                    <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
                                    Jayesh Sir already has {slotConflicts.length} booked slot(s) overlapping this time:
                                  </div>
                                  <ul className="text-[11px] pl-5 list-disc space-y-0.5">
                                    {slotConflicts.map((c) => (
                                      <li key={c.id}>
                                        {formatTime12hLabel(c.startTime)}–{formatTime12hLabel(c.endTime)} •{' '}
                                        <strong>{c.label}</strong>
                                      </li>
                                    ))}
                                  </ul>
                                  <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={allowOverlap}
                                      onChange={(e) => setAllowOverlap(e.target.checked)}
                                      className="accent-rose-600"
                                    />
                                    <span>Override conflict &amp; assign anyway</span>
                                  </label>
                                </div>
                              )}

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                <div>
                                  <label className="block text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300 mb-1">
                                    Mode &amp; Venue / Link
                                  </label>
                                  <div className="flex gap-1.5">
                                    <select
                                      value={slotMode}
                                      onChange={(e) => setSlotMode(e.target.value as CeoMeetingMode)}
                                      className="h-9 px-2 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-slate-900 text-xs font-semibold"
                                    >
                                      {CEO_MEETING_MODE_OPTIONS.map((m) => (
                                        <option key={m.id} value={m.id}>
                                          {m.label}
                                        </option>
                                      ))}
                                    </select>
                                    <input
                                      type="text"
                                      value={slotLocationOrLink}
                                      onChange={(e) => setSlotLocationOrLink(e.target.value)}
                                      placeholder="Cabin / Meet URL"
                                      className="flex-1 h-9 px-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-slate-900 text-xs"
                                    />
                                  </div>
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300 mb-1">
                                    Note for Employee / CEO
                                  </label>
                                  <input
                                    type="text"
                                    value={slotNotes}
                                    onChange={(e) => setSlotNotes(e.target.value)}
                                    placeholder="Bring BOQ sheets / Site summary..."
                                    className="w-full h-9 px-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-slate-900 text-xs"
                                  />
                                </div>
                              </div>

                              <div className="flex justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setSchedulingTokenId(null)}
                                  className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-semibold cursor-pointer"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  disabled={busy || (slotConflicts.length > 0 && !allowOverlap)}
                                  onClick={() => void handleConfirmSlot(tok)}
                                  className="px-3.5 py-1.5 rounded-xl bg-[#053229] hover:bg-[#084a3c] disabled:opacity-45 text-white text-xs font-bold cursor-pointer"
                                >
                                  {busy ? 'Saving...' : 'Confirm Slot & Notify'}
                                </button>
                              </div>
                            </div>
                          )}

                          {/* Complete Form */}
                          {isCompleting && (
                            <div className="p-3 rounded-xl bg-emerald-50/80 border border-emerald-200 space-y-2">
                              <input
                                type="text"
                                value={outcomeNotes}
                                onChange={(e) => setOutcomeNotes(e.target.value)}
                                placeholder="Optional meeting summary / next steps..."
                                className="w-full h-9 px-3 rounded-xl border border-emerald-200 bg-white text-xs"
                              />
                              <div className="flex justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setCompletingTokenId(null)}
                                  className="px-3 py-1 rounded-lg border border-slate-300 text-xs cursor-pointer"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleLifecycleAction(tok, 'complete', outcomeNotes)}
                                  className="px-3 py-1 rounded-lg bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                                >
                                  Confirm Completed
                                </button>
                              </div>
                            </div>
                          )}

                          {/* Decline Form */}
                          {isDeclining && (
                            <div className="p-3 rounded-xl bg-rose-50/80 border border-rose-200 space-y-2">
                              <input
                                type="text"
                                value={declineReason}
                                onChange={(e) => setDeclineReason(e.target.value)}
                                placeholder="Reason / feedback (e.g. Share summary in Project Chat first)"
                                className="w-full h-9 px-3 rounded-xl border border-rose-200 bg-white text-xs"
                              />
                              <div className="flex justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setDecliningTokenId(null)}
                                  className="px-3 py-1 rounded-lg border border-slate-300 text-xs cursor-pointer"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  disabled={busy || !declineReason.trim()}
                                  onClick={() => void handleLifecycleAction(tok, 'decline', declineReason)}
                                  className="px-3 py-1 rounded-lg bg-rose-600 disabled:opacity-45 text-white text-xs font-bold cursor-pointer"
                                >
                                  Confirm Decline
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Right 4 cols: Jayesh Sir Daily Busy Timeline */}
              <div className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50/80 dark:bg-slate-900/50 p-4 space-y-3">
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-[#053229] dark:text-sky-400" />
                    <span>Jayesh Sir&apos;s Booked Slots</span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Combined CEO tokens &amp; scheduled studio meetings
                  </p>
                </div>
                <input
                  type="date"
                  value={scheduleInspectDate}
                  onChange={(e) => setScheduleInspectDate(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-slate-900 text-xs font-semibold"
                />
                {busyOnInspectDate.length === 0 ? (
                  <div className="py-6 text-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold">
                    No CEO meetings booked on {scheduleInspectDate}. Day is open.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-80 overflow-y-auto">
                    {busyOnInspectDate.map((slot) => (
                      <div
                        key={slot.id}
                        className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-bold text-[#053229] dark:text-sky-300">
                            {formatTime12hLabel(slot.startTime)} – {formatTime12hLabel(slot.endTime)}
                          </span>
                          <span
                            className={`px-1.5 py-0.2 rounded text-[9px] font-bold uppercase ${
                              slot.source === 'ceo_token'
                                ? 'bg-amber-100 text-amber-900'
                                : 'bg-indigo-100 text-indigo-800'
                            }`}
                          >
                            {slot.source === 'ceo_token' ? 'Token' : 'Meeting'}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-700 dark:text-slate-200 font-medium">
                          {slot.label}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* ================= EMPLOYEE VIEW (1 ACTIVE TOKEN AT A TIME) ================= */
            <div className="space-y-5">
              {activeToken ? (
                <div className="rounded-2xl border-2 border-[#053229]/25 dark:border-emerald-500/35 bg-gradient-to-br from-emerald-50/70 via-white to-amber-50/40 dark:from-slate-900 dark:via-slate-900 dark:to-emerald-950/30 p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2.5 py-1 rounded-xl bg-[#053229] text-amber-300 font-mono text-xs font-extrabold">
                          Active Token {activeToken.token_code}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-lg border text-[11px] font-bold uppercase ${getStatusBadgeClass(
                            activeToken.status
                          )}`}
                        >
                          {activeToken.status.replace('_', ' ')}
                        </span>
                        {queuePosition && (
                          <span className="text-[11px] font-mono font-bold text-amber-800 dark:text-amber-300">
                            • Queue #{queuePosition}
                          </span>
                        )}
                      </div>
                      <h3 className="text-base font-extrabold text-slate-900 dark:text-white pt-1">
                        {activeToken.title}
                      </h3>
                      {activeToken.agenda && (
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          {activeToken.agenda}
                        </p>
                      )}
                    </div>

                    {activeToken.status === 'PENDING' && (
                      <button
                        type="button"
                        disabled={withdrawing}
                        onClick={() => void handleWithdrawActiveToken()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-bold cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{withdrawing ? 'Withdrawing...' : 'Withdraw Token'}</span>
                      </button>
                    )}
                  </div>

                  {/* Assigned Slot or Waiting Status */}
                  {activeToken.scheduled_date && activeToken.scheduled_start_time ? (
                    <div className="rounded-xl bg-emerald-600 text-white p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
                      <div className="space-y-0.5">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-100">
                          Confirmed Time Slot with Jayesh Sir (CEO)
                        </div>
                        <div className="text-sm font-extrabold">
                          {activeToken.scheduled_date} •{' '}
                          {formatTime12hLabel(activeToken.scheduled_start_time)} –{' '}
                          {formatTime12hLabel(activeToken.scheduled_end_time)} IST
                        </div>
                        <div className="text-xs text-emerald-100 flex flex-wrap items-center gap-3">
                          <span className="inline-flex items-center gap-1">
                            {activeToken.meeting_mode === 'online' ? (
                              <Video className="w-3.5 h-3.5" />
                            ) : (
                              <MapPin className="w-3.5 h-3.5" />
                            )}
                            {activeToken.scheduled_location_or_link ||
                              (activeToken.meeting_mode === 'online'
                                ? 'Online Call'
                                : 'Jayesh Sir Cabin')}
                          </span>
                          {activeToken.assigned_by_name && (
                            <span>• Allotted by {activeToken.assigned_by_name}</span>
                          )}
                        </div>
                      </div>
                      <span className="px-3 py-1 rounded-lg bg-white/15 text-xs font-bold">
                        Synced to Calendar
                      </span>
                    </div>
                  ) : (
                    <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-950">
                      Waiting for <strong>Jayesh Sir or HR</strong> to review your token and assign an exact time slot. Only 1 active token can be held at a time.
                    </div>
                  )}

                  {activeToken.ceo_notes && (
                    <div className="text-xs text-slate-700 dark:text-slate-200 bg-white/70 dark:bg-slate-800/70 rounded-xl px-3 py-2 border border-slate-200/80">
                      <strong>CEO / HR Note:</strong> {activeToken.ceo_notes}
                    </div>
                  )}
                </div>
              ) : canRaiseToken ? (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  {/* Raise Token Form (Left 7 cols) */}
                  <form onSubmit={handleRaiseToken} className="lg:col-span-7 space-y-3.5">
                    <div className="rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-white/10 px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-200">
                      Raise <strong>1 token at a time</strong> to request time with{' '}
                      <strong>Jayesh Sir (CEO)</strong>. HR or Jayesh Sir will allot a free slot on his calendar.
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                        Meeting Topic / Agenda *
                      </label>
                      <input
                        type="text"
                        required
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder="e.g. Croda BOQ rate approval & site manpower plan"
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-slate-900 text-xs font-semibold outline-none focus:border-[#053229]"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                        Context / Key Decision Needed
                      </label>
                      <textarea
                        rows={2}
                        value={agenda}
                        onChange={(e) => setAgenda(e.target.value)}
                        placeholder="Summarize what needs Jayesh Sir's input so the slot stays focused..."
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-slate-900 text-xs outline-none focus:border-[#053229]"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                          Project (Optional)
                        </label>
                        <select
                          value={projectId}
                          onChange={(e) => setProjectId(e.target.value)}
                          className="w-full h-9 px-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-slate-900 text-xs"
                        >
                          <option value="">General / Non-project</option>
                          {projects.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                          Priority
                        </label>
                        <select
                          value={priority}
                          onChange={(e) => setPriority(e.target.value as CeoTokenPriority)}
                          className="w-full h-9 px-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-slate-900 text-xs font-semibold"
                        >
                          <option value="Normal">Normal</option>
                          <option value="High">High</option>
                          <option value="Urgent">Urgent</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                          Duration
                        </label>
                        <select
                          value={durationMins}
                          onChange={(e) => setDurationMins(Number(e.target.value))}
                          className="w-full h-9 px-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-slate-900 text-xs font-semibold"
                        >
                          {CEO_DURATION_OPTIONS.map((d) => (
                            <option key={d} value={d}>
                              {d} mins
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                          Preferred Date
                        </label>
                        <input
                          type="date"
                          value={preferredDate}
                          onChange={(e) => setPreferredDate(e.target.value)}
                          className="w-full h-9 px-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-slate-900 text-xs font-semibold"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                          Mode
                        </label>
                        <select
                          value={meetingMode}
                          onChange={(e) => setMeetingMode(e.target.value as CeoMeetingMode)}
                          className="w-full h-9 px-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-slate-900 text-xs font-semibold"
                        >
                          {CEO_MEETING_MODE_OPTIONS.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                        Preferred Time Window
                      </label>
                      <select
                        value={preferredWindow}
                        onChange={(e) => setPreferredWindow(e.target.value)}
                        className="w-full h-9 px-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-slate-900 text-xs font-semibold"
                      >
                        {CEO_PREFERRED_WINDOWS.map((w) => (
                          <option key={w} value={w}>
                            {w}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="pt-1 flex justify-end">
                      <button
                        type="submit"
                        disabled={submitting || !title.trim()}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#053229] hover:bg-[#084a3c] disabled:opacity-45 text-white text-xs font-bold shadow-sm cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5 text-amber-300" />
                        <span>{submitting ? 'Raising Token...' : 'Raise CEO Meeting Token'}</span>
                      </button>
                    </div>
                  </form>

                  {/* Right 5 cols: Jayesh Sir Busy Slots Preview for Selected Date */}
                  <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50/80 dark:bg-slate-900/50 p-4 space-y-3">
                    <div>
                      <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Clock className="w-4 h-4 text-amber-600" />
                        <span>Jayesh Sir&apos;s Busy Slots ({preferredDate || todayYmd()})</span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Slots already booked by meetings or other tokens appear below so you can request an open window.
                      </p>
                    </div>
                    {busyOnPreferredDate.length === 0 ? (
                      <div className="py-6 text-center rounded-xl border border-dashed border-emerald-300 bg-emerald-50/60 text-xs font-semibold text-emerald-800">
                        No booked meetings detected for Jayesh Sir on {preferredDate || todayYmd()}.
                      </div>
                    ) : (
                      <div className="space-y-2 max-h-64 overflow-y-auto">
                        {busyOnPreferredDate.map((slot) => (
                          <div
                            key={slot.id}
                            className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-rose-200/70 dark:border-rose-500/20 flex items-center justify-between gap-2 text-xs"
                          >
                            <span className="font-mono font-bold text-slate-800 dark:text-slate-100">
                              {formatTime12hLabel(slot.startTime)} – {formatTime12hLabel(slot.endTime)}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 text-[10px] font-bold">
                              Booked
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : null}

              {/* Token History */}
              {pastMyTokens.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-white/10">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Previous CEO Meeting Tokens ({pastMyTokens.length})
                  </div>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {pastMyTokens.map((tok) => (
                      <div
                        key={tok.id}
                        className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/80 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-mono font-bold text-slate-700 dark:text-slate-200 mr-2">
                            {tok.token_code}
                          </span>
                          <span className="font-semibold text-slate-800 dark:text-white">
                            {tok.title}
                          </span>
                          {(tok.outcome_notes || tok.ceo_notes) && (
                            <span className="block text-[11px] text-slate-500 truncate">
                              Note: {tok.outcome_notes || tok.ceo_notes}
                            </span>
                          )}
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase ${getStatusBadgeClass(
                            tok.status
                          )}`}
                        >
                          {tok.status}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
