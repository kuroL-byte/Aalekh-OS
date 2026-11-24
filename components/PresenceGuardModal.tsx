'use client';

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useAuth } from '@/context/AuthContext';
import { createClient } from '@/lib/supabaseClient';
import { studioToast } from '@/lib/toast';
import { getISTNow } from '@/lib/shiftGovernance';
import { sendWebNotification } from '@/lib/webNotifications';
import { Clock, AlertTriangle, LogOut, CheckCircle2 } from 'lucide-react';

const COUNTDOWN_DURATION_SECONDS = 300; // 5-minute overtime confirmation window

export default function PresenceGuardModal() {
  const { user, signOut } = useAuth();
  const supabase = useMemo(() => createClient(), []);

  const [isOpen, setIsOpen] = useState(false);
  const [countdown, setCountdown] = useState(COUNTDOWN_DURATION_SECONDS);
  const [submitting, setSubmitting] = useState(false);
  const countdownIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const loggedLoginSessionKeysRef = useRef<Set<string>>(new Set());

  // CEO login (`jayesh@archemist.com`) always logs login time normally,
  // but is exempt from post-06:30 PM overtime popup & auto-logout restriction.
  const isExemptCeoLogin =
    (user?.email || '').toLowerCase().trim() === 'jayesh@archemist.com';

  // Helper to read persistent deadline from storage
  const getStoredDeadline = (): number | null => {
    if (typeof window === 'undefined') return null;
    const stored = sessionStorage.getItem('archemist_ot_deadline');
    return stored ? Number(stored) : null;
  };

  // 1. Morning System Login & Clock-in Integration (IST + preserves first device login)
  useEffect(() => {
    if (!user?.id) return;

    const ist = getISTNow();
    const todayStr = ist.dateStr;
    const sessionKey = `sys_login_logged_${user.id}_${todayStr}`;
    const alreadyLogged =
      loggedLoginSessionKeysRef.current.has(sessionKey) ||
      Boolean(sessionStorage.getItem(sessionKey));

    if (!alreadyLogged) {
      loggedLoginSessionKeysRef.current.add(sessionKey);
      sessionStorage.setItem(sessionKey, 'true');
      const totalMinutes = ist.totalMinutes;

      // 09:30 AM = 570 mins, 09:45 AM = 585 mins, 10:15 AM = 615 mins
      let effectiveCheckIn = '09:30 AM';
      let notes = 'On-Time (Morning Grace Buffer Applied)';

      if (totalMinutes <= 585) {
        effectiveCheckIn = '09:30 AM';
        notes = 'On-Time: Login within morning 15-min buffer stamped at 09:30 AM';
      } else if (totalMinutes <= 615) {
        effectiveCheckIn = ist.timeShortStr;
        notes = 'Grace Period: Logged in between 09:45 AM and 10:15 AM';
      } else {
        effectiveCheckIn = ist.timeShortStr;
        notes = 'Late Remark: First login recorded after 10:15 AM';
      }

      // Record in Supabase system_login_activity
      supabase
        .from('system_login_activity')
        .insert({
          user_id: user.id,
          event_type: 'LOGIN',
          is_confirmed_active: true,
        })
        .then(({ error }) => {
          if (error) {
            console.warn('System login activity record notice:', error.message);
          }
        });

      // Synchronize with attendance ledger while preserving first device / laptop check-in
      fetch('/api/hr/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: user.id,
          date: todayStr,
          status: 'present',
          check_in: effectiveCheckIn,
          location: 'Studio',
          notes,
          updated_by: 'studio_os_auth',
          preserve_existing_check_in: true,
        }),
      }).catch((e) => console.warn('Attendance sync notice:', e));
    }
  }, [user, supabase]);

  // Handler: User Leaves Now OR Auto-Timeout Expires -> DIRECT LOGOUT
  const handleAutoTimeout = useCallback(async () => {
    if (!user?.id || isExemptCeoLogin) return;
    setSubmitting(true);

    const todayStr = getISTNow().dateStr;
    sessionStorage.removeItem('archemist_ot_deadline');
    sessionStorage.removeItem('archemist_ot_current_slot');
    sessionStorage.removeItem('archemist_active_overtime');

    try {
      // 1. Log AUTO_TIMEOUT in system_login_activity
      supabase
        .from('system_login_activity')
        .insert({
          user_id: user.id,
          event_type: 'AUTO_TIMEOUT',
          is_confirmed_active: false,
        })
        .then();

      // 2. Stamp clock_out cleanly at 06:30 PM
      fetch('/api/hr/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: user.id,
          date: todayStr,
          check_out: '06:30 PM',
          notes: 'Shift Concluded at 06:30 PM: 5-minute overtime check unconfirmed, auto-logout executed.',
        }),
      }).catch((e) => console.warn('Attendance auto-timeout record notice:', e));

      void sendWebNotification({
        title: 'Archemist OS: Shift Concluded (Logged Out)',
        body: 'Overtime check timed out after 5 minutes. Clock-out was stamped at 06:30 PM IST.',
        url: '/login',
        tag: 'archemist-overtime-logged-out',
      });

      studioToast.error('Shift Concluded', 'Overtime unconfirmed within 5 minutes. Stamping clock-out at 06:30 PM and logging out...');
      setIsOpen(false);

      // 3. Direct, immediate sign-out
      await signOut();
    } catch (err) {
      console.error('Timeout handler error:', err);
    } finally {
      if (typeof window !== 'undefined') {
        localStorage.clear();
        sessionStorage.clear();
        window.location.replace('/login');
      }
    }
  }, [isExemptCeoLogin, signOut, supabase, user]);

  // Handler: User Confirms Overtime
  const handleConfirmOvertime = async () => {
    if (!user?.id) return;
    setSubmitting(true);

    try {
      const ist = getISTNow();
      const todayStr = ist.dateStr;
      const totalMinutes = ist.totalMinutes;
      const slotMinutes = Math.floor((totalMinutes - 1110) / 45) * 45 + 1110;
      const slotKey =
        sessionStorage.getItem('archemist_ot_current_slot') ||
        `presence_prompt_${todayStr}_slot_${slotMinutes}`;

      // 1. Insert HEARTBEAT in Supabase system_login_activity
      await supabase.from('system_login_activity').insert({
        user_id: user.id,
        event_type: 'HEARTBEAT',
        is_confirmed_active: true,
      });

      // 2. Accrue Overtime in attendance record
      const currentOutTime = ist.timeShortStr;

      await fetch('/api/hr/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: user.id,
          date: todayStr,
          status: 'ot',
          check_out: currentOutTime,
          notes: `Overtime Presence Verified via Shift Heartbeat at ${currentOutTime}`,
        }),
      });

      sessionStorage.removeItem('archemist_ot_deadline');
      sessionStorage.removeItem('archemist_ot_current_slot');
      sessionStorage.setItem(slotKey, 'confirmed_ot');
      sessionStorage.setItem(
        'archemist_active_overtime',
        JSON.stringify({
          confirmedAt: new Date().toISOString(),
          date: todayStr,
        })
      );

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('archemist_overtime_status_changed'));
      }

      studioToast.success('Overtime Logged', 'Presence confirmed: studio shift extended with active heartbeat (next check-in in 45 mins).');
      setIsOpen(false);
    } catch (err) {
      console.error('Error confirming overtime:', err);
    } finally {
      setSubmitting(false);
    }
  };

  // 2. Post-06:30 PM Presence & Overtime Guard (Every 45-min recurring slots, 5-min window)
  useEffect(() => {
    if (!user?.id) return;

    if (isExemptCeoLogin) {
      if (typeof window !== 'undefined') {
        sessionStorage.removeItem('archemist_ot_deadline');
        sessionStorage.removeItem('archemist_ot_current_slot');
      }
      const closeTimer = window.setTimeout(() => {
        setIsOpen(false);
      }, 0);
      return () => window.clearTimeout(closeTimer);
    }

    const notifyOvertimeWebAlert = (slotKey: string, remainingSeconds: number) => {
      const mins = Math.max(1, Math.ceil(remainingSeconds / 60));
      void sendWebNotification({
        title: `⏰ Archemist OS: Confirm Overtime (${mins} min window)`,
        body: 'Standard shift ended at 06:30 PM IST. Click to open Archemist Studio OS & confirm overtime before auto-logout.',
        url: '/dashboard',
        tag: 'archemist-overtime-guard',
        requireInteraction: true,
        dedupeKey: `${slotKey}_ot_open`,
      });
    };

    const checkEveningPresence = () => {
      const ist = getISTNow();
      const totalMinutes = ist.totalMinutes;
      const todayStr = ist.dateStr;

      // Check if after 06:30 PM IST (18:30 = 1110 minutes)
      if (totalMinutes >= 1110 && totalMinutes < 1440) {
        // Calculate current 45-minute slot after 18:30
        const slotMinutes = Math.floor((totalMinutes - 1110) / 45) * 45 + 1110;
        const slotKey = `presence_prompt_${todayStr}_slot_${slotMinutes}`;
        const alreadyAnswered = sessionStorage.getItem(slotKey);

        const storedDeadline = getStoredDeadline();
        if (storedDeadline) {
          const remaining = Math.ceil((storedDeadline - Date.now()) / 1000);
          if (remaining <= 0) {
            handleAutoTimeout();
            return;
          }
          setCountdown(remaining);
          setIsOpen(true);
          notifyOvertimeWebAlert(slotKey, remaining);
          return;
        }

        if (!alreadyAnswered && !isOpen) {
          const deadline = Date.now() + COUNTDOWN_DURATION_SECONDS * 1000;
          sessionStorage.setItem('archemist_ot_deadline', String(deadline));
          sessionStorage.setItem('archemist_ot_current_slot', slotKey);
          setCountdown(COUNTDOWN_DURATION_SECONDS);
          setIsOpen(true);
          notifyOvertimeWebAlert(slotKey, COUNTDOWN_DURATION_SECONDS);
        }
      }
    };

    // Check immediately and poll every 15 seconds
    checkEveningPresence();
    const interval = setInterval(checkEveningPresence, 15000);

    return () => clearInterval(interval);
  }, [user?.id, isOpen, isExemptCeoLogin, handleAutoTimeout]);

  // Countdown timer when modal is open + 1-minute final Chrome/Edge warning
  useEffect(() => {
    if (isOpen && !isExemptCeoLogin) {
      countdownIntervalRef.current = setInterval(() => {
        const storedDeadline = getStoredDeadline();
        const activeSlotKey =
          (typeof window !== 'undefined' && sessionStorage.getItem('archemist_ot_current_slot')) ||
          `slot_${getISTNow().dateStr}`;

        if (storedDeadline) {
          const remaining = Math.max(0, Math.ceil((storedDeadline - Date.now()) / 1000));
          setCountdown(remaining);
          if (remaining === 60) {
            void sendWebNotification({
              title: '⚠️ 1 Minute Left — Confirm Overtime Now',
              body: 'Open Archemist Studio OS and click "Yes, Working Overtime" before auto clock-out.',
              url: '/dashboard',
              tag: 'archemist-overtime-urgent',
              requireInteraction: true,
              dedupeKey: `${activeSlotKey}_ot_1min`,
            });
          }
          if (remaining <= 0) {
            if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
            handleAutoTimeout();
          }
        } else {
          setCountdown((prev) => {
            const next = prev - 1;
            if (next === 60) {
              void sendWebNotification({
                title: '⚠️ 1 Minute Left — Confirm Overtime Now',
                body: 'Open Archemist Studio OS and click "Yes, Working Overtime" before auto clock-out.',
                url: '/dashboard',
                tag: 'archemist-overtime-urgent',
                requireInteraction: true,
                dedupeKey: `${activeSlotKey}_ot_1min`,
              });
            }
            if (prev <= 1) {
              if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
              handleAutoTimeout();
              return 0;
            }
            return next;
          });
        }
      }, 1000);
    } else {
      if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
    }

    return () => {
      if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
    };
  }, [isOpen, isExemptCeoLogin, handleAutoTimeout]);

  if (!isOpen || isExemptCeoLogin) return null;

  const minutesRemaining = Math.floor(countdown / 60);
  const secondsRemaining = countdown % 60;
  const progressPercent = Math.max(0, Math.min(100, (countdown / COUNTDOWN_DURATION_SECONDS) * 100));

  return (
    <div className="fixed inset-0 z-[130] bg-[#053229]/85 backdrop-blur-md flex items-center justify-center p-4">
      <div className="bg-white border-2 border-red-500/30 rounded-3xl w-full max-w-lg shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        
        {/* Header */}
        <div className="px-6 py-5 bg-[#053229] text-[#E1D4C2] flex items-center justify-between border-b border-[#72B0AB]/20">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-red-500/20 border border-red-400/40 text-[#FE9179]">
              <Clock className="w-6 h-6 animate-pulse" />
            </div>
            <div>
              <h3 className="font-bold text-base text-[#E1D4C2]">Overtime Presence Check (5-Min Window)</h3>
              <p className="text-xs text-[#BCDDDC] font-mono">Regular Shift Ended at 06:30 PM IST</p>
            </div>
          </div>
          <div className="text-right">
            <div className="font-mono text-sm px-3 py-1 rounded-full font-black bg-red-500/20 text-[#FE9179] border border-red-500/40 animate-pulse">
              {String(minutesRemaining).padStart(2, '0')}:{String(secondsRemaining).padStart(2, '0')}
            </div>
            <span className="text-[9px] font-mono text-[#A78D78] uppercase block mt-0.5">Time Left (5:00)</span>
          </div>
        </div>

        {/* Progress Countdown Bar */}
        <div className="w-full h-1.5 bg-zinc-200 overflow-hidden">
          <div
            className={`h-full transition-all duration-1000 ${
              countdown <= 60 ? 'bg-red-600' : countdown <= 150 ? 'bg-amber-500' : 'bg-[#72B0AB]'
            }`}
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        {/* Body */}
        <div className="p-6 space-y-4">
          <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200/80 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-950">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>Are you still working Overtime in the Studio OS?</span>
            </div>
            <ul className="text-xs text-amber-900 leading-relaxed space-y-1.5 list-disc pl-4">
              <li>
                Standard office hours conclude at <strong className="font-bold text-amber-950">06:30 PM IST</strong>.
              </li>
              <li>
                Click <strong className="font-bold text-[#053229]">&ldquo;Yes, Working Overtime&rdquo;</strong> to stay signed in, record Overtime (<span className="font-mono font-bold">OT</span>) on your attendance card, and continue working (next check-in appears in 45 mins).
              </li>
            </ul>
            <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-[11px] text-red-900 font-mono">
              <strong>5-Minute Auto-Logout Timer:</strong> If this countdown reaches 00:00 without confirmation,
              your clock-out is stamped at 06:30 PM and your session signs out automatically.
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] font-mono text-[#A78D78] px-1">
            <span>Staff: <strong className="text-[#053229]">{user?.full_name}</strong></span>
            <span>Overtime Guard &bull; 5-Min Grace</span>
          </div>

          {/* Action Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            <button
              type="button"
              disabled={submitting}
              onClick={handleAutoTimeout}
              className="w-full py-3 px-4 rounded-xl border border-red-200 bg-red-50/60 hover:bg-red-100 text-red-800 font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
            >
              <LogOut className="w-4 h-4 text-red-600" />
              <span>No, Clock Out &amp; Logout</span>
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={handleConfirmOvertime}
              className="w-full py-3 px-4 rounded-xl bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] font-bold text-xs flex items-center justify-center gap-2 transition-all shadow-md hover:shadow-lg cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4 text-[#72B0AB]" />
              <span>Yes, Working Overtime</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
