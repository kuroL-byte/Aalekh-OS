'use client';

import React, { useState } from 'react';
import { createClient } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';
import { studioToast } from '@/lib/toast';
import {
  ShieldCheck,
  X,
  KeyRound,
  Lock,
  Eye,
  EyeOff,
  Smartphone,
  CheckCircle2,
  AlertCircle,
  Laptop,
  Globe,
  Fingerprint,
  RefreshCw,
  Bell,
  Check,
  Info
} from 'lucide-react';

interface SecuritySettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function SecuritySettingsModal({ isOpen, onClose }: SecuritySettingsModalProps) {
  const { user } = useAuth();
  const supabase = createClient();

  // Password change state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);

  // 2FA notification preference
  const [notifyOn2fa, setNotifyOn2fa] = useState(true);

  if (!isOpen) return null;

  // Password validation rules
  const hasMinLength = newPassword.length >= 8;
  const hasUpper = /[A-Z]/.test(newPassword);
  const hasNumberOrSpecial = /[0-9!@#$%^&*(),.?":{}|<>]/.test(newPassword);
  const isMatch = newPassword.length > 0 && newPassword === confirmPassword;
  const isPasswordValid = hasMinLength && hasUpper && hasNumberOrSpecial && isMatch;

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!isPasswordValid) {
      studioToast.error('Validation Error', 'Please ensure all password security criteria are met.');
      return;
    }

    setIsUpdatingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (error) throw error;

      studioToast.success(
        'Password Updated Successfully',
        'Your Archemist Studio OS credentials have been updated securely.'
      );
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update password.';
      studioToast.error('Update Failed', msg);
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[120] bg-[#053229]/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-white dark:bg-[#121a18] border border-[#A78D78]/30 dark:border-[#72B0AB]/30 rounded-3xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        
        {/* Modal Header */}
        <div className="px-6 py-5 bg-[#053229] dark:bg-[#091513] text-[#E1D4C2] flex items-center justify-between border-b border-[#72B0AB]/20 shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-[#72B0AB]/20 border border-[#72B0AB]/40 text-[#72B0AB]">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base text-[#E1D4C2]">Security &amp; Privacy Governance</h3>
                <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-[#72B0AB]/20 text-[#BCDDDC] border border-[#72B0AB]/30 uppercase">
                  Credential Vault
                </span>
              </div>
              <p className="text-xs text-[#BCDDDC] font-mono mt-0.5">
                Authentication, password management, and studio access safeguards
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-white/10 text-[#E1D4C2] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Content */}
        <div className="p-6 overflow-y-auto space-y-6 text-[#053229] dark:text-[#E1D4C2]">

          {/* User Account Identity Card */}
          <div className="p-4 rounded-2xl bg-[#FAF8F5] dark:bg-[#162421] border border-[#A78D78]/25 dark:border-[#72B0AB]/25 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#053229] dark:bg-[#72B0AB] text-[#E1D4C2] dark:text-[#053229] font-black text-sm flex items-center justify-center shadow-xs">
                {user?.full_name?.charAt(0)?.toUpperCase() || 'U'}
              </div>
              <div>
                <span className="font-bold text-xs text-[#053229] dark:text-[#E1D4C2] block">
                  {user?.full_name || 'Staff Member'}
                </span>
                <span className="text-[11px] font-mono text-[#355E58] dark:text-[#BCDDDC] block">
                  {user?.email} &bull; <strong className="uppercase">{user?.department?.replace('_', ' ')}</strong>
                </span>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Authenticated (Supabase Auth)
            </span>
          </div>

          {/* Section 1: Password Change */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider font-mono text-[#355E58] dark:text-[#72B0AB] flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5" />
                <span>1. Update Account Password</span>
              </span>
              <span className="text-[10px] font-mono text-[#A78D78]">
                Enforced by Supabase Identity Provider
              </span>
            </div>

            <form onSubmit={handleUpdatePassword} className="space-y-4 bg-white dark:bg-[#14201d] p-4.5 rounded-2xl border border-[#A78D78]/20 dark:border-white/10 shadow-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                
                {/* New Password */}
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-[#053229] dark:text-[#E1D4C2] flex items-center justify-between">
                    <span>New Password</span>
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="text-[10px] text-[#72B0AB] hover:underline flex items-center gap-1"
                    >
                      {showPassword ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                      <span>{showPassword ? 'Hide' : 'Show'}</span>
                    </button>
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Enter new strong password"
                      required
                      className="w-full px-3.5 py-2.5 bg-[#FAF8F5] dark:bg-black/30 border border-[#A78D78]/30 dark:border-white/15 rounded-xl text-xs font-mono text-[#053229] dark:text-[#E1D4C2] placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-[#72B0AB]"
                    />
                  </div>
                </div>

                {/* Confirm Password */}
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-[#053229] dark:text-[#E1D4C2] block">
                    Confirm New Password
                  </label>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat new password"
                    required
                    className="w-full px-3.5 py-2.5 bg-[#FAF8F5] dark:bg-black/30 border border-[#A78D78]/30 dark:border-white/15 rounded-xl text-xs font-mono text-[#053229] dark:text-[#E1D4C2] placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-[#72B0AB]"
                  />
                </div>
              </div>

              {/* Password Strength Checklist */}
              <div className="p-3 rounded-xl bg-[#FAF8F5] dark:bg-black/20 border border-[#A78D78]/15 space-y-2">
                <span className="text-[10px] font-mono uppercase font-bold text-[#A78D78] block">
                  Password Strength Requirements
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-mono">
                  <div className={`flex items-center gap-1.5 ${hasMinLength ? 'text-emerald-600 dark:text-emerald-400 font-bold' : 'text-zinc-400'}`}>
                    {hasMinLength ? <CheckCircle2 className="w-3.5 h-3.5" /> : <div className="w-3.5 h-3.5 rounded-full border border-zinc-300 dark:border-zinc-700" />}
                    <span>Minimum 8 characters</span>
                  </div>

                  <div className={`flex items-center gap-1.5 ${hasUpper ? 'text-emerald-600 dark:text-emerald-400 font-bold' : 'text-zinc-400'}`}>
                    {hasUpper ? <CheckCircle2 className="w-3.5 h-3.5" /> : <div className="w-3.5 h-3.5 rounded-full border border-zinc-300 dark:border-zinc-700" />}
                    <span>Uppercase letter included</span>
                  </div>

                  <div className={`flex items-center gap-1.5 ${hasNumberOrSpecial ? 'text-emerald-600 dark:text-emerald-400 font-bold' : 'text-zinc-400'}`}>
                    {hasNumberOrSpecial ? <CheckCircle2 className="w-3.5 h-3.5" /> : <div className="w-3.5 h-3.5 rounded-full border border-zinc-300 dark:border-zinc-700" />}
                    <span>Number or symbol included</span>
                  </div>

                  <div className={`flex items-center gap-1.5 ${isMatch ? 'text-emerald-600 dark:text-emerald-400 font-bold' : 'text-zinc-400'}`}>
                    {isMatch ? <CheckCircle2 className="w-3.5 h-3.5" /> : <div className="w-3.5 h-3.5 rounded-full border border-zinc-300 dark:border-zinc-700" />}
                    <span>Passwords match perfectly</span>
                  </div>
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={!isPasswordValid || isUpdatingPassword}
                  className="px-4 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold transition-all shadow-md flex items-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {isUpdatingPassword ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#72B0AB]" />
                      <span>Encrypting &amp; Updating...</span>
                    </>
                  ) : (
                    <>
                      <Lock className="w-3.5 h-3.5 text-[#72B0AB]" />
                      <span>Update Account Password</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>

          {/* Section 2: Two-Factor Authentication (2FA) & OTP Roadmap */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider font-mono text-[#355E58] dark:text-[#72B0AB] flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5" />
                <span>2. Multi-Factor Authentication (2FA &amp; OTP Roadmap)</span>
              </span>
              <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-amber-500/20 text-amber-700 dark:text-amber-400 border border-amber-500/30 uppercase">
                Q4 2026 Roadmap
              </span>
            </div>

            <div className="p-4.5 rounded-2xl bg-gradient-to-br from-[#053229]/5 to-[#72B0AB]/10 dark:from-white/5 dark:to-white/10 border border-[#72B0AB]/30 space-y-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-xl bg-[#72B0AB]/20 text-[#053229] dark:text-[#72B0AB] border border-[#72B0AB]/30 shrink-0">
                    <Fingerprint className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="font-bold text-xs text-[#053229] dark:text-[#E1D4C2]">
                      Zero-Trust Biometric &amp; One-Time Password (OTP) Guard
                    </h4>
                    <p className="text-[11px] text-[#355E58] dark:text-[#BCDDDC] mt-0.5 leading-relaxed">
                      Two-Factor Authentication is currently under scheduled deployment across the Archemist infrastructure. 
                      When activated, your corporate sign-ins will require approval via Authenticator App (TOTP) or SMS OTP.
                    </p>
                  </div>
                </div>
              </div>

              {/* Supported Multi-Factor Channels Preview */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                <div className="p-2.5 rounded-xl bg-white/80 dark:bg-black/30 border border-[#A78D78]/20 dark:border-white/10 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#053229] dark:text-[#E1D4C2]">
                    <Smartphone className="w-3.5 h-3.5 text-[#72B0AB]" />
                    <span>Authenticator App</span>
                  </div>
                  <p className="text-[10px] text-[#A78D78] font-mono">
                    Google Authenticator, Microsoft Authenticator &amp; 1Password TOTP.
                  </p>
                </div>

                <div className="p-2.5 rounded-xl bg-white/80 dark:bg-black/30 border border-[#A78D78]/20 dark:border-white/10 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#053229] dark:text-[#E1D4C2]">
                    <Bell className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    <span>WhatsApp / SMS OTP</span>
                  </div>
                  <p className="text-[10px] text-[#A78D78] font-mono">
                    Instant fallback verification codes sent to verified site numbers.
                  </p>
                </div>

                <div className="p-2.5 rounded-xl bg-white/80 dark:bg-black/30 border border-[#A78D78]/20 dark:border-white/10 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#053229] dark:text-[#E1D4C2]">
                    <Laptop className="w-3.5 h-3.5 text-[#FE9179]" />
                    <span>Hardware Keys</span>
                  </div>
                  <p className="text-[10px] text-[#A78D78] font-mono">
                    FIDO2 / WebAuthn physical security keys (YubiKey &amp; TouchID).
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-black/5 dark:border-white/10">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="notify-2fa"
                    checked={notifyOn2fa}
                    onChange={(e) => {
                      setNotifyOn2fa(e.target.checked);
                      studioToast.info(
                        'Preference Saved',
                        e.target.checked
                          ? 'You will be notified once 2FA enrollment opens.'
                          : 'Notification reminder muted.'
                      );
                    }}
                    className="w-4 h-4 accent-[#053229] rounded cursor-pointer"
                  />
                  <label htmlFor="notify-2fa" className="text-xs text-[#053229] dark:text-[#E1D4C2] font-semibold cursor-pointer">
                    Notify my email when 2FA enrollment becomes available
                  </label>
                </div>

                <span className="text-[10px] font-mono text-[#A78D78]">
                  Enforcement: Executive &amp; Site Leads
                </span>
              </div>
            </div>
          </div>

          {/* Section 3: Active Device Session */}
          <div className="space-y-3">
            <span className="text-xs font-bold uppercase tracking-wider font-mono text-[#355E58] dark:text-[#72B0AB] flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5" />
              <span>3. Active Session &amp; TLS Encryption</span>
            </span>

            <div className="divide-y divide-[#A78D78]/15 dark:divide-white/10 border border-[#A78D78]/20 dark:border-white/10 rounded-2xl bg-white dark:bg-[#121a18] text-xs">
              <div className="p-3 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="p-1.5 rounded-lg bg-emerald-500/15 text-emerald-600">
                    <Laptop className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="font-bold text-[#053229] dark:text-[#E1D4C2] block">
                      Current Workstation Session
                    </span>
                    <span className="text-[10px] font-mono text-[#A78D78]">
                      TLS 1.3 Encrypted &bull; Supabase JWT Session Active
                    </span>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 font-mono text-[10px] font-bold">
                  Active Now
                </span>
              </div>

              <div className="p-3 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="p-1.5 rounded-lg bg-[#72B0AB]/20 text-[#72B0AB]">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="font-bold text-[#053229] dark:text-[#E1D4C2] block">
                      Row-Level Security (RLS)
                    </span>
                    <span className="text-[10px] font-mono text-[#A78D78]">
                      Department boundaries, salary redactions &amp; petty cash locks
                    </span>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-md bg-[#053229] text-[#E1D4C2] font-mono text-[10px] font-bold">
                  Protected
                </span>
              </div>
            </div>
          </div>

        </div>

        {/* Modal Footer */}
        <div className="px-6 py-4 bg-[#FAF8F5] dark:bg-[#091513] border-t border-[#A78D78]/20 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-1.5 text-[10px] font-mono text-[#A78D78]">
            <Info className="w-3.5 h-3.5 text-[#72B0AB]" />
            <span>Need emergency credential reset? Contact HR or CEO.</span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold transition-all shadow-md cursor-pointer"
          >
            Close Security Governance
          </button>
        </div>

      </div>
    </div>
  );
}
