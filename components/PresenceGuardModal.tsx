'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '@/context/AuthContext';
import { createClient } from '@/lib/supabaseClient';
import { studioToast } from '@/lib/toast';
import { Clock, AlertTriangle, ShieldCheck, LogOut, CheckCircle2 } from 'lucide-react';

export default function PresenceGuardModal() {
  const { user, signOut } = useAuth();
  const supabase = createClient();

  const [isOpen, setIsOpen] = useState(false);
  const [countdown, setCountdown] = useState(300); // 5 minutes (300 seconds)
  const [submitting, setSubmitting] = useState(false);
  const countdownIntervalRef = useRef<NodeJS.Timeout | null>(null);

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
      let isLate = false;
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
        isLate = true;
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

  // 2. Post-06:30 PM Presence Double-Confirmation Guard
  useEffect(() => {
    if (!user?.id) return;

    const checkEveningPresence = () => {
      const now = new Date();
      const hours = now.getHours();
      const minutes = now.getMinutes();
      const totalMinutes = hours * 60 + minutes;

      // 06:30 PM is 18:30 (1110 minutes), 06:45 PM is 18:45 (1125 minutes)
      const todayStr = now.toISOString().split('T')[0];

      // Check if after 06:30 PM (>= 1110 mins)
      if (totalMinutes >= 1110 && totalMinutes < 1440) {
        // Slot 1: 18:30 to 18:44 -> 'slot_1830'
        // Slot 2: 18:45 onwards -> 'slot_1845'
        const slotKey = totalMinutes < 1125 ? `presence_prompt_${todayStr}_1830` : `presence_prompt_${todayStr}_1845`;
        const alreadyAnswered = sessionStorage.getItem(slotKey);

        if (!alreadyAnswered && !isOpen) {
          setIsOpen(true);
          setCountdown(300); // 5 minute countdown
        }
      }
    };

    // Run check immediately and then every 30 seconds
    checkEveningPresence();
    const interval = setInterval(checkEveningPresence, 30000);

    return () => clearInterval(interval);
  }, [user?.id, isOpen]);

  // Countdown timer when modal is open
  useEffect(() => {
    if (isOpen) {
      countdownIntervalRef.current = setInterval(() => {
        setCountdown((prev) => {
          if (prev <= 1) {
            clearInterval(countdownIntervalRef.current!);
            handleAutoTimeout();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } else {
      if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
    }

    return () => {
      if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
    };
  }, [isOpen]);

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
      const slotKey = totalMinutes < 1125 ? `presence_prompt_${todayStr}_1830` : `presence_prompt_${todayStr}_1845`;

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
          status: 'site', // Or keep present with Overtime notes
          check_out: currentOutTime,
          notes: `Overtime Presence Verified via Shift Heartbeat at ${currentOutTime}`,
        }),
      });

      sessionStorage.setItem(slotKey, 'confirmed_ot');
      studioToast.success('Overtime Logged', 'Presence confirmed: studio shift extended with active heartbeat.');
      setIsOpen(false);
    } catch (err) {
      console.error('Error confirming overtime:', err);
    } finally {
      setSubmitting(false);
    }
  };

  // Handler: User Leaves Now OR 5-Min Auto-Timeout
  const handleAutoTimeout = async () => {
    if (!user?.id) return;
    setSubmitting(true);

    try {
      const todayStr = new Date().toISOString().split('T')[0];

      // 1. Log AUTO_TIMEOUT in system_login_activity
      await supabase.from('system_login_activity').insert({
        user_id: user.id,
        event_type: 'AUTO_TIMEOUT',
        is_confirmed_active: false,
      });

      // 2. Stamp clock_out cleanly at 06:30 PM
      await fetch('/api/hr/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: user.id,
          date: todayStr,
          check_out: '06:30 PM',
          notes: 'Shift Concluded at 06:30 PM: Presence check auto-timeout completed.',
        }),
      });

      studioToast.info('Shift Concluded', 'Clock-out stamped at 06:30 PM. Logging out for the evening...');
      setIsOpen(false);

      // Sign out
      setTimeout(() => {
        signOut();
      }, 1200);
    } catch (err) {
      console.error('Timeout handler error:', err);
      signOut();
    }
  };

  if (!isOpen) return null;

  const minutesRemaining = Math.floor(countdown / 60);
  const secondsRemaining = countdown % 60;

  return (
    <div className="fixed inset-0 z-[100] bg-[#053229]/80 backdrop-blur-md flex items-center justify-center p-4">
      <div className="bg-white border-2 border-[#A78D78]/40 rounded-3xl w-full max-w-lg shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="px-6 py-5 bg-[#053229] text-[#E1D4C2] flex items-center justify-between border-b border-[#72B0AB]/20">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-[#72B0AB]/20 border border-[#72B0AB]/40 text-[#72B0AB]">
              <Clock className="w-6 h-6 animate-pulse" />
            </div>
            <div>
              <h3 className="font-bold text-base text-[#E1D4C2]">Studio Shift Completed</h3>
              <p className="text-xs text-[#BCDDDC] font-mono">Presence Confirmation Guard</p>
            </div>
          </div>
          <div className="text-right">
            <span className="font-mono text-xs px-2.5 py-1 rounded-full font-bold bg-[#FAF8F5]/10 text-[#FE9179] border border-[#FE9179]/30">
              {String(minutesRemaining).padStart(2, '0')}:{String(secondsRemaining).padStart(2, '0')}
            </span>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4">
          <div className="p-4 rounded-2xl bg-[#FAF8F5] border border-[#A78D78]/25 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-[#053229]">
              <AlertTriangle className="w-4 h-4 text-[#B89D47]" />
              <span>Are you still working in the studio?</span>
            </div>
            <p className="text-xs text-[#355E58] leading-relaxed">
              Standard office shift hours conclude at <strong className="text-[#053229]">06:30 PM</strong>.
              If you are working overtime, please confirm your active studio presence.
              Unanswered confirmations automatically clock out at 06:30 PM and close your session.
            </p>
          </div>

          <div className="flex items-center justify-between text-[11px] font-mono text-[#A78D78] px-1">
            <span>Staff: {user?.full_name}</span>
            <span>Policy: Shift Concluded (06:30 PM)</span>
          </div>

          {/* Action Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            <button
              type="button"
              disabled={submitting}
              onClick={handleAutoTimeout}
              className="w-full py-3 px-4 rounded-xl border border-[#A78D78]/30 bg-white hover:bg-[#FAF8F5] text-[#355E58] font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <LogOut className="w-4 h-4 text-[#A78D78]" />
              <span>No, Leaving Now</span>
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={handleConfirmOvertime}
              className="w-full py-3 px-4 rounded-xl bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] font-bold text-xs flex items-center justify-center gap-2 transition-all shadow-md hover:shadow-lg cursor-pointer"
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
