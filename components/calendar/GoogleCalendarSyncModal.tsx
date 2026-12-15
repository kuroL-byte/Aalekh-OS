'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Link2,
  Loader2,
  Mail,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { studioToast } from '@/lib/toast';
import { buildGoogleCalendarUrl } from '@/components/calendar/CalendarWorkspacePrimitives';

export interface GoogleSyncEventItem {
  key: string;
  title: string;
  description?: string;
  date: string; // YYYY-MM-DD
  startTime?: string;
  endTime?: string;
  attendees?: string[];
}

interface GoogleCalendarSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  userId?: string;
  events: GoogleSyncEventItem[];
  lastSyncedAt?: string | null;
  onSyncCompleted?: (result: { syncedCount: number; mode: string; syncedAt: string }) => void;
}

export default function GoogleCalendarSyncModal({
  isOpen,
  onClose,
  userId,
  events,
  lastSyncedAt,
  onSyncCompleted,
}: GoogleCalendarSyncModalProps) {
  const [pushing, setPushing] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [syncResult, setSyncResult] = useState<{
    syncedCount: number;
    mode: string;
    syncedAt: string;
  } | null>(null);

  const totalInvitesCount = useMemo(
    () =>
      events.reduce((sum, ev) => {
        const uniq = new Set(
          (ev.attendees || []).filter((e) => typeof e === 'string' && e.includes('@'))
        );
        return sum + uniq.size;
      }, 0),
    [events]
  );

  const [signedSubPath, setSignedSubPath] = useState<string>('');

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    const qs = userId ? `&userId=${encodeURIComponent(userId)}` : '';
    fetch(`/api/calendar/ics?action=signed_url${qs}`)
      .then((r) => r.json())
      .then((data) => {
        if (active && data?.success && data.subscriptionPath) {
          setSignedSubPath(String(data.subscriptionPath));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isOpen, userId]);

  const subscriptionUrl = useMemo(() => {
    const base = typeof window !== 'undefined' ? window.location.origin : 'https://studio.archemist.in';
    if (signedSubPath) return `${base}${signedSubPath}`;
    const qs = userId ? `?userId=${encodeURIComponent(userId)}` : '';
    return `${base}/api/calendar/ics${qs}`;
  }, [userId, signedSubPath]);

  const downloadIcsUrl = useMemo(() => {
    const qs = userId
      ? `?download=true&userId=${encodeURIComponent(userId)}`
      : '?download=true';
    return `/api/calendar/ics${qs}`;
  }, [userId]);

  if (!isOpen) return null;

  const requestGoogleOAuthToken = (clientId: string): Promise<string | null> => {
    return new Promise((resolve) => {
      if (typeof window === 'undefined') {
        resolve(null);
        return;
      }

      const redirectUri = `${window.location.origin}${window.location.pathname}`;
      const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      authUrl.searchParams.set('client_id', clientId);
      authUrl.searchParams.set('redirect_uri', redirectUri);
      authUrl.searchParams.set('response_type', 'token');
      authUrl.searchParams.set('scope', 'https://www.googleapis.com/auth/calendar.events');
      authUrl.searchParams.set('include_granted_scopes', 'true');
      authUrl.searchParams.set('prompt', 'select_account');

      const popup = window.open(
        authUrl.toString(),
        'archemist_gcal_oauth',
        'width=520,height=640,scrollbars=yes'
      );

      if (!popup) {
        resolve(null);
        return;
      }

      const timeoutAt = Date.now() + 60_000;
      const timer = window.setInterval(() => {
        try {
          if (popup.closed || Date.now() > timeoutAt) {
            window.clearInterval(timer);
            resolve(null);
            return;
          }
          if (popup.location.origin === window.location.origin) {
            const hashParams = new URLSearchParams(popup.location.hash.replace(/^#/, ''));
            const token = hashParams.get('access_token');
            const err = hashParams.get('error');
            if (token || err) {
              window.clearInterval(timer);
              popup.close();
              resolve(token || null);
            }
          }
        } catch {
          // Cross-origin while user is on accounts.google.com — keep polling
        }
      }, 350);
    });
  };

  const handleDirectPush = async () => {
    setPushing(true);
    try {
      const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
      let googleAccessToken: string | undefined;

      if (clientId && clientId.trim().length > 0) {
        const token = await requestGoogleOAuthToken(clientId.trim());
        if (token) {
          googleAccessToken = token;
        }
      }

      const res = await fetch('/api/calendar/google-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          googleAccessToken,
          userId,
          events,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Sync failed');
      }

      const finalCount = typeof data.syncedCount === 'number' ? data.syncedCount : events.length;
      const syncedAt = data.syncedAt || new Date().toISOString();
      const summary = {
        syncedCount: finalCount,
        mode: data.mode || 'ICS_FEED_SYNC',
        syncedAt,
      };

      setSyncResult(summary);
      onSyncCompleted?.(summary);
      studioToast.success(
        `✓ ${finalCount} studio items synced to Google Calendar`,
        summary.mode === 'GOOGLE_API_DIRECT'
          ? totalInvitesCount > 0
            ? `Pushed to Google Calendar & dispatched ${totalInvitesCount} RSVP email invite(s).`
            : 'Pushed directly to your primary Google Calendar.'
          : totalInvitesCount > 0
          ? `Sync mapping saved with ${totalInvitesCount} attendee email invite(s) ready.`
          : 'Live studio feed & sync mapping recorded.'
      );
    } catch (err: unknown) {
      studioToast.error(
        'Google Calendar Sync Failed',
        err instanceof Error ? err.message : 'Unable to sync studio events'
      );
    } finally {
      setPushing(false);
    }
  };

  const handleCopySubscriptionUrl = async () => {
    try {
      await navigator.clipboard.writeText(subscriptionUrl);
      setCopiedUrl(true);
      studioToast.success('Subscription URL Copied', 'Paste into Google Calendar -> Add Calendar -> From URL');
      window.setTimeout(() => setCopiedUrl(false), 2200);
    } catch {
      studioToast.error('Copy Failed', 'Please select and copy the subscription URL manually.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-[120] bg-black/60 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="glass-panel rounded-3xl w-full max-w-xl shadow-2xl overflow-hidden border border-[#38bdf8]/25 text-slate-900 dark:text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-[#0f172a] via-[#172554] to-[#064e3b] text-white flex items-center justify-between border-b border-white/15">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#38bdf8]/20 border border-[#38bdf8]/40 flex items-center justify-center text-[#38bdf8] shadow-[0_0_16px_rgba(56,189,248,0.3)]">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black tracking-tight flex items-center gap-2">
                <span>Google Calendar Sync Hub</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-[#10b981]/20 text-emerald-300 border border-[#10b981]/35">
                  Asia/Kolkata
                </span>
              </h3>
              <p className="text-[11px] text-slate-300 font-mono flex items-center gap-2 flex-wrap">
                <span>{events.length} studio deadlines, shifts, leaves &amp; tasks ready</span>
                {totalInvitesCount > 0 && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#38bdf8]/20 text-[#38bdf8] border border-[#38bdf8]/35 text-[10px]">
                    <Mail className="w-3 h-3" />
                    {totalInvitesCount} RSVP email{totalInvitesCount > 1 ? 's' : ''} (sendUpdates=all)
                  </span>
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-white/10 text-slate-300 hover:text-white transition-colors cursor-pointer"
            aria-label="Close sync modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 space-y-4 max-h-[82vh] overflow-y-auto">
          {/* Option 1: 1-Click Direct Google Calendar Push */}
          <div className="glass-card rounded-2xl p-4 space-y-3 border border-[#38bdf8]/30">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-black text-slate-900 dark:text-white">
                  <Zap className="w-4 h-4 text-[#38bdf8]" />
                  <span>1. 1-Click Direct Google Calendar Push</span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                  {process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID
                    ? 'Authorize via Google OAuth popup to insert or update studio events directly in your primary Google Calendar.'
                    : 'Runs instant server sync mapping across your studio schedule and activates your live feed immediately.'}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 flex-wrap pt-1">
              <button
                type="button"
                onClick={handleDirectPush}
                disabled={pushing}
                className="px-4 py-2 rounded-xl text-xs font-bold skeuo-btn bg-gradient-to-r from-[#2563eb] via-[#0ea5e9] to-[#10b981] text-white border border-white/25 shadow-[0_0_18px_rgba(56,189,248,0.3)] flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {pushing ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Syncing {events.length} items...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Push {events.length} Events to Google Calendar</span>
                  </>
                )}
              </button>

              {(syncResult || lastSyncedAt) && (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold text-emerald-700 dark:text-[#10b981]">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Synced {syncResult ? `(${syncResult.syncedCount} items)` : ''}
                </span>
              )}
            </div>
          </div>

          {/* Option 2: Live Auto-Sync Subscription URL */}
          <div className="glass-card rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-black text-slate-900 dark:text-white">
                <Link2 className="w-4 h-4 text-[#10b981]" />
                <span>2. Live Auto-Sync Subscription URL</span>
              </div>
              <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold uppercase bg-emerald-500/15 text-emerald-700 dark:text-[#10b981] border border-[#10b981]/30">
                Recommended for Teams
              </span>
            </div>

            <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
              In Google Calendar, open <strong>Add Calendar &rarr; From URL</strong> and paste this live RFC-5545 feed URL for automatic studio deadline, milestone, and leave updates:
            </p>

            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={subscriptionUrl}
                onClick={(e) => e.currentTarget.select()}
                className="flex-1 px-3 py-2 rounded-xl skeuo-well text-[11px] font-mono text-slate-800 dark:text-[#38bdf8] focus:outline-none truncate"
              />
              <button
                type="button"
                onClick={handleCopySubscriptionUrl}
                className="px-3 py-2 rounded-xl text-xs font-bold skeuo-btn bg-white/85 dark:bg-slate-800/80 border border-slate-300/60 dark:border-slate-400/20 text-slate-800 dark:text-white flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                {copiedUrl ? <Check className="w-3.5 h-3.5 text-[#10b981]" /> : <Copy className="w-3.5 h-3.5 text-[#38bdf8]" />}
                <span>{copiedUrl ? 'Copied' : 'Copy URL'}</span>
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                Prefer offline import?
              </span>
              <a
                href={downloadIcsUrl}
                download="archemist-studio-calendar.ics"
                className="px-3 py-1.5 rounded-xl text-[11px] font-bold skeuo-btn bg-white/85 dark:bg-slate-800/80 border border-slate-300/60 dark:border-slate-400/20 text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5 text-[#10b981]" />
                <span>Download .ics File</span>
              </a>
            </div>
          </div>

          {/* Option 3: Quick Individual GCal Links Preview */}
          <div className="glass-card rounded-2xl p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black text-slate-900 dark:text-white">
                3. Per-Item Instant &ldquo;GCal ↗&rdquo; Links
              </span>
              <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                Available in Day Inspector
              </span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              Every milestone, meeting, shift log, leave, and task card in the right-hand Day Inspector includes a direct <strong className="text-[#38bdf8]">GCal ↗</strong> quick-add link.
            </p>
            {events.slice(0, 3).length > 0 && (
              <div className="space-y-1.5 pt-1">
                {events.slice(0, 3).map((ev) => (
                  <div
                    key={ev.key}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl skeuo-well text-[11px]"
                  >
                    <span className="truncate font-semibold text-slate-800 dark:text-slate-200">
                      {ev.date} &bull; {ev.title}
                    </span>
                    <a
                      href={buildGoogleCalendarUrl(ev)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-mono font-bold text-[#0284c7] dark:text-[#38bdf8] hover:underline shrink-0"
                    >
                      <span>GCal</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
