'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '@/context/AuthContext';
import { createClient } from '@/lib/supabaseClient';
import { studioToast } from '@/lib/toast';
import { Clock, AlertTriangle, LogOut, CheckCircle2 } from 'lucide-react';

const COUNTDOWN_DURATION_SECONDS = 60; // 60-second urgent overtime confirmation window

export default function PresenceGuardModal() {
  const { user, signOut } = useAuth();
  const supabase = createClient();

  const [isOpen, setIsOpen] = useState(false);
  const [countdown, setCountdown] = useState(COUNTDOWN_DURATION_SECONDS);
  const [submitting, setSubmitting] = useState(false);
  const countdownIntervalRef = useRef<NodeJS.Timeout | null>(null);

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

  // 1. Morning System Login & Clock-in Integration
  useEffect(() => {
    if (!user?.id) return;

    const todayStr = new Date().toISOString().split('T')[0];
    const sessionKey = `sys_login_logged_${user.id}_${todayStr}`;
    const alreadyLogged = sessionStorage.getItem(sessionKey);

    if (!alreadyLogged) {
      const now = new Date();
      const hours = now.getHours();
      const minutes = now.getMinutes();
      const totalMinutes = hours * 60 + minutes;

      // 09:30 AM = 570 mins, 09:45 AM = 585 mins, 10:15 AM = 615 mins
      let effectiveCheckIn = '09:30 AM';
      let notes = 'On-Time (Morning Grace Buffer Applied)';

      if (totalMinutes <= 585) {
        // Up to 09:45 AM -> Effective 09:30 AM
        effectiveCheckIn = '09:30 AM';
        notes = 'On-Time: Login within morning 15-min buffer stamped at 09:30 AM';
      } else if (totalMinutes <= 615) {
        // Between 09:46 AM and 10:15 AM
        const period = hours >= 12 ? 'PM' : 'AM';
        const displayHours = hours % 12 || 12;
        effectiveCheckIn = `${String(displayHours).padStart(2, '0')}:${String(minutes).padStart(2, '0')} ${period}`;
        notes = 'Grace Period: Logged in between 09:45 AM and 10:15 AM';
      } else {
        // After 10:15 AM -> Late Remark
        const period = hours >= 12 ? 'PM' : 'AM';
        const displayHours = hours % 12 || 12;
        effectiveCheckIn = `${String(displayHours).padStart(2, '0')}:${String(minutes).padStart(2, '0')} ${period}`;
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

      // Synchronize with attendance ledger
      fetch('/api/hr/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: user.id,
          date: todayStr,
          status: 'present',
          check_in: effectiveCheckIn,
          check_out: '06:30 PM',
          location: 'Studio',
          notes: notes,
        }),
      }).catch((e) => console.warn('Attendance sync notice:', e));

      sessionStorage.setItem(sessionKey, 'true');
    }
  }, [user, supabase]);

  // Handler: User Leaves Now OR Auto-Timeout Expires -> DIRECT LOGOUT
  const handleAutoTimeout = async () => {
    if (!user?.id || isExemptCeoLogin) return;
    setSubmitting(true);

    const todayStr = new Date().toISOString().split('T')[0];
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
          notes: 'Shift Concluded at 06:30 PM: Presence check unconfirmed, auto-logout executed.',
        }),
      }).catch((e) => console.warn('Attendance auto-timeout record notice:', e));

      studioToast.error('Shift Concluded', 'Overtime unconfirmed. Stamping clock-out at 06:30 PM and logging out directly...');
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
  };

  // Handler: User Confirms Overtime
  const handleConfirmOvertime = async () => {
    if (!user?.id) return;
    setSubmitting(true);

    try {
      const now = new Date();
      const todayStr = now.toISOString().split('T')[0];
      const hours = now.getHours();
      const minutes = now.getMinutes();
      const totalMinutes = hours * 60 + minutes;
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
      const period = hours >= 12 ? 'PM' : 'AM';
      const displayHours = hours % 12 || 12;
      const currentOutTime = `${String(displayHours).padStart(2, '0')}:${String(minutes).padStart(2, '0')} ${period}`;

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
          confirmedAt: now.toISOString(),
          date: todayStr,
        })
      );

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('archemist_overtime_status_changed'));
      }

      studioToast.success('Overtime Logged', 'Presence confirmed: studio shift extended with active heartbeat.');
      setIsOpen(false);
    } catch (err) {
      console.error('Error confirming overtime:', err);
    } finally {
      setSubmitting(false);
    }
  };

  // 2. Post-06:30 PM Presence & Overtime Guard (Every 45-min recurring slots)
  useEffect(() => {
    if (!user?.id) return;

    if (isExemptCeoLogin) {
      if (typeof window !== 'undefined') {
        sessionStorage.removeItem('archemist_ot_deadline');
        sessionStorage.removeItem('archemist_ot_current_slot');
      }
      setIsOpen(false);
      return;
    }

    const checkEveningPresence = () => {
      const now = new Date();
      const hours = now.getHours();
      const minutes = now.getMinutes();
      const totalMinutes = hours * 60 + minutes;
      const todayStr = now.toISOString().split('T')[0];

      // Check if after 06:30 PM (18:30 = 1110 minutes)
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
          return;
        }

        if (!alreadyAnswered && !isOpen) {
          const deadline = Date.now() + COUNTDOWN_DURATION_SECONDS * 1000;
          sessionStorage.setItem('archemist_ot_deadline', String(deadline));
          sessionStorage.setItem('archemist_ot_current_slot', slotKey);
          setCountdown(COUNTDOWN_DURATION_SECONDS);
          setIsOpen(true);
        }
      }
    };

    // Check immediately and poll every 15 seconds
    checkEveningPresence();
    const interval = setInterval(checkEveningPresence, 15000);

    return () => clearInterval(interval);
  }, [user?.id, isOpen, isExemptCeoLogin]);

  // Countdown timer when modal is open
  useEffect(() => {
    if (isOpen && !isExemptCeoLogin) {
      countdownIntervalRef.current = setInterval(() => {
        const storedDeadline = getStoredDeadline();
        if (storedDeadline) {
          const remaining = Math.max(0, Math.ceil((storedDeadline - Date.now()) / 1000));
          setCountdown(remaining);
          if (remaining <= 0) {
            if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
            handleAutoTimeout();
          }
        } else {
          setCountdown((prev) => {
            if (prev <= 1) {
              if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
              handleAutoTimeout();
              return 0;
            }
            return prev - 1;
          });
        }
      }, 1000);
    } else {
      if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
    }

    return () => {
      if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
    };
  }, [isOpen, isExemptCeoLogin]);

  if (!isOpen || isExemptCeoLogin) return null;

  const minutesRemaining = Math.floor(countdown / 60);
  const secondsRemaining = countdown % 60;
  const progressPercent = Math.max(0, Math.min(100, (countdown / COUNTDOWN_DURATION_SECONDS) * 100));

  return (
    <div className="fixed inset-0 z-[100] bg-[#053229]/85 backdrop-blur-md flex items-center justify-center p-4">
      <div className="bg-white border-2 border-red-500/30 rounded-3xl w-full max-w-lg shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        
        {/* Header */}
        <div className="px-6 py-5 bg-[#053229] text-[#E1D4C2] flex items-center justify-between border-b border-[#72B0AB]/20">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-red-500/20 border border-red-400/40 text-[#FE9179]">
              <Clock className="w-6 h-6 animate-pulse" />
            </div>
            <div>
              <h3 className="font-bold text-base text-[#E1D4C2]">Overtime Presence Guard</h3>
              <p className="text-xs text-[#BCDDDC] font-mono">Shift Completed &bull; 06:30 PM Policy</p>
            </div>
          </div>
          <div className="text-right">
            <div className="font-mono text-sm px-3 py-1 rounded-full font-black bg-red-500/20 text-[#FE9179] border border-red-500/40 animate-pulse">
              {String(minutesRemaining).padStart(2, '0')}:{String(secondsRemaining).padStart(2, '0')}
            </div>
            <span className="text-[9px] font-mono text-[#A78D78] uppercase block mt-0.5">Time Remaining</span>
          </div>
        </div>

        {/* Progress Countdown Bar */}
        <div className="w-full h-1.5 bg-zinc-200 overflow-hidden">
          <div
            className={`h-full transition-all duration-1000 ${
              countdown <= 15 ? 'bg-red-600' : countdown <= 30 ? 'bg-amber-500' : 'bg-[#72B0AB]'
            }`}
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        {/* Body */}
        <div className="p-6 space-y-4">
          <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200/80 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-950">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>Confirm Your Studio Overtime Presence</span>
            </div>
            <p className="text-xs text-amber-900 leading-relaxed">
              Standard office shift hours conclude at <strong className="font-bold text-amber-950">06:30 PM</strong>.
              If you are sitting overtime, you must confirm your active presence.
            </p>
            <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-[11px] text-red-900 font-mono">
              <strong>Direct Auto-Logout Notice:</strong> If this counter reaches 00:00 without confirmation,
              the system will automatically stamp your clock-out at 06:30 PM and log you out immediately.
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] font-mono text-[#A78D78] px-1">
            <span>Staff: <strong className="text-[#053229]">{user?.full_name}</strong></span>
            <span>Policy: Post-06:30 PM Double Guard</span>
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
