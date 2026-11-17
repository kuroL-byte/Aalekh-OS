'use client';

import React, { useState } from 'react';
import { createClient } from '@/lib/supabaseClient';
import { studioToast } from '@/lib/toast';
import { getDepartmentHome, TAB_SESSION_MARKER } from '@/context/AuthContext';
import { logUserAuthEvent } from '@/lib/authLogger';
import { Loader2, Eye, EyeOff, Lock, Mail, Sparkles, AlertOctagon, ShieldAlert } from 'lucide-react';

interface LoginErrorState {
  code: 'ERR_INVALID_CREDENTIALS' | 'ERR_EMAIL_UNCONFIRMED' | 'ERR_RATE_LIMITED' | 'ERR_AUTH_GATEWAY';
  title: string;
  message: string;
  hint: string;
  highlightFields: boolean;
}

function mapAuthError(rawMessage: string): LoginErrorState {
  const lower = rawMessage.toLowerCase();
  if (
    lower.includes('invalid login credentials') ||
    lower.includes('invalid_credentials') ||
    lower.includes('wrong password') ||
    lower.includes('user not found') ||
    lower.includes('invalid email or password')
  ) {
    return {
      code: 'ERR_INVALID_CREDENTIALS',
      title: 'Wrong Email or Password',
      message: 'The password or studio email entered does not match our access directory.',
      hint: 'Check Caps Lock and spelling on your @archemist.com credentials, or contact HR / Super Admin.',
      highlightFields: true,
    };
  }
  if (lower.includes('email not confirmed')) {
    return {
      code: 'ERR_EMAIL_UNCONFIRMED',
      title: 'Account Verification Pending',
      message: 'Your studio account email has not been confirmed yet.',
      hint: 'Check your inbox for a confirmation link or contact your administrator.',
      highlightFields: false,
    };
  }
  if (lower.includes('too many requests') || lower.includes('rate limit')) {
    return {
      code: 'ERR_RATE_LIMITED',
      title: 'Too Many Login Attempts',
      message: 'Authentication temporarily throttled for security protection.',
      hint: 'Please wait 30–60 seconds before attempting to sign in again.',
      highlightFields: false,
    };
  }
  return {
    code: 'ERR_AUTH_GATEWAY',
    title: 'Authentication Error',
    message: rawMessage || 'Unable to verify credentials right now.',
    hint: 'Please retry or check your network connection.',
    highlightFields: false,
  };
}

export default function LoginPage() {
  const supabase = createClient();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorState, setErrorState] = useState<LoginErrorState | null>(null);
  const [failedAttempts, setFailedAttempts] = useState(0);

  // Architectural Studio Pendant Lamp state (defaults to ON for immediate login)
  const [lampOn, setLampOn] = useState(true);
  const [cordPulled, setCordPulled] = useState(false);

  const handleToggleLamp = () => {
    setCordPulled(true);
    setLampOn((prev) => !prev);
    window.setTimeout(() => setCordPulled(false), 240);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorState(null);
    setLoading(true);

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password: password.trim(),
      });

      if (error) throw error;

      if (data?.user) {
        // Fetch role from user_profiles table
        const { data: profile } = await supabase
          .from('user_profiles')
          .select('department, full_name')
          .eq('id', data.user.id)
          .maybeSingle();

        const resolvedDept = (
          profile?.department ||
          data.user.user_metadata?.department ||
          ''
        )
          .toLowerCase()
          .trim();
        const targetRoute = getDepartmentHome(resolvedDept);

        // Mark active tab session in sessionStorage so AuthContext does not double-log and recognizes the active tab
        if (typeof window !== 'undefined') {
          sessionStorage.setItem(
            `archemist_logged_session_${data.user.id}`,
            data.session?.access_token || 'active'
          );
          sessionStorage.setItem(TAB_SESSION_MARKER, 'true');
        }

        // Record audit LOGIN event
        await logUserAuthEvent(
          data.user.id,
          data.user.email || email.trim(),
          profile?.full_name ||
            data.user.user_metadata?.full_name ||
            (data.user.email || email).split('@')[0],
          'LOGIN'
        );

        studioToast.success('Welcome back', profile?.full_name || 'Signed in successfully');

        // Full page redirect flushes cached layout state and initializes route guards fresh
        window.location.href = targetRoute;
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Invalid login credentials.';
      const mapped = mapAuthError(msg);
      setFailedAttempts((prev) => prev + 1);
      setErrorState(mapped);
      studioToast.error(mapped.title, mapped.message);
      setLoading(false);
    }
  };

  return (
    <div
      className={`min-h-screen relative overflow-hidden flex flex-col items-center justify-center p-4 font-sans selection:bg-[#38bdf8] selection:text-[#040711] transition-colors duration-500 ${
        lampOn ? 'bg-[#040711] text-slate-100' : 'bg-[#02040a] text-slate-400'
      }`}
    >
      {/* Ambient Midnight Cobalt & Emerald Radial Spotlights */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
        <div
          className={`absolute inset-0 transition-opacity duration-500 ${
            lampOn ? 'opacity-100' : 'opacity-20'
          }`}
          style={{
            background:
              'radial-gradient(ellipse 65% 55% at 50% 28%, rgba(37, 99, 235, 0.28) 0%, rgba(16, 185, 129, 0.10) 45%, rgba(4, 7, 17, 0) 80%)',
          }}
        />
        <div
          className={`ambient-orb absolute -bottom-36 -left-24 w-[480px] h-[480px] rounded-full transition-opacity duration-500 ${
            lampOn ? 'opacity-[0.22]' : 'opacity-[0.04]'
          }`}
          style={{
            background: 'radial-gradient(circle, #2563eb 0%, transparent 72%)',
            filter: 'blur(120px)',
          }}
        />
        <div
          className={`ambient-orb absolute top-1/3 -right-24 w-[420px] h-[420px] rounded-full transition-opacity duration-500 ${
            lampOn ? 'opacity-[0.18]' : 'opacity-[0.03]'
          }`}
          style={{
            background: 'radial-gradient(circle, #10b981 0%, transparent 72%)',
            filter: 'blur(120px)',
            animationDelay: '-8s',
          }}
        />
      </div>

      {/* ARCHITECTURAL PENDANT LAMP + INTERACTIVE PULL CORD */}
      <div className="relative z-20 flex flex-col items-center select-none -mt-8 mb-2">
        {/* Ceiling Canopy & Suspension Stem */}
        <div className="w-16 h-1.5 rounded-b-full bg-gradient-to-r from-[#0f172a] via-[#38bdf8]/60 to-[#0f172a] shadow-md" />
        <div className="w-0.5 h-10 sm:h-12 bg-gradient-to-b from-[#38bdf8]/70 to-[#1e3a8a]" />

        {/* Pendant Lamp Assembly */}
        <div className="relative flex flex-col items-center">
          {/* Sculptural Trapezoid Cobalt/Titanium Shade */}
          <button
            type="button"
            onClick={handleToggleLamp}
            aria-label={lampOn ? 'Turn studio lamp off' : 'Turn studio lamp on'}
            title="Click lamp shade or pull cord to toggle studio lighting"
            className="group relative cursor-pointer focus:outline-none"
          >
            {/* Top Finial */}
            <div className="w-6 h-2.5 mx-auto rounded-t-lg bg-gradient-to-r from-[#2563eb]/70 via-[#38bdf8]/90 to-[#10b981]/70 border border-[#38bdf8]/40 shadow-xs" />
            {/* Shade Body */}
            <div
              className="w-36 h-11 relative flex items-end justify-center transition-all duration-300"
              style={{
                clipPath: 'polygon(22% 0%, 78% 0%, 100% 100%, 0% 100%)',
                background: lampOn
                  ? 'linear-gradient(160deg, #1e3a8a 0%, #0f172a 65%, #040711 100%)'
                  : 'linear-gradient(160deg, #0f172a 0%, #040711 100%)',
                boxShadow: 'inset 0 1px 2px rgba(255,255,255,0.25)',
              }}
            >
              <div className="w-full h-[2px] bg-gradient-to-r from-transparent via-[#38bdf8]/75 to-transparent" />
            </div>

            {/* Exposed Cyan-Emerald Luminous Core */}
            <div
              className={`w-8 h-3.5 -mt-1 mx-auto rounded-b-full transition-all duration-350 ${
                lampOn
                  ? 'bg-gradient-to-b from-sky-100 via-[#38bdf8] to-[#10b981] shadow-[0_0_28px_8px_rgba(56,189,248,0.55)]'
                  : 'bg-slate-900 border border-white/10 shadow-none'
              }`}
            />
          </button>

          {/* Interactive Hanging Pull Cord */}
          <button
            type="button"
            onClick={handleToggleLamp}
            aria-label="Pull studio lamp cord"
            title={lampOn ? 'Pull cord to dim studio' : 'Pull cord to illuminate login'}
            className="absolute -right-7 top-10 flex flex-col items-center group cursor-pointer focus:outline-none z-30"
          >
            <span
              className={`w-[2px] bg-gradient-to-b from-[#38bdf8]/80 to-[#10b981]/80 transition-all duration-200 ${
                cordPulled ? 'h-16' : 'h-12 group-hover:h-14'
              }`}
            />
            <span
              className={`w-3.5 h-4 rounded-full border transition-all duration-200 flex items-center justify-center ${
                lampOn
                  ? 'bg-gradient-to-b from-[#38bdf8] to-[#10b981] border-sky-100/70 shadow-[0_0_12px_rgba(56,189,248,0.75)]'
                  : 'bg-slate-900 border-white/25 shadow-md'
              }`}
            />
          </button>

          {/* Volumetric Cyan-Emerald Spotlight Cone */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 w-[540px] sm:w-[680px] h-[460px] transition-opacity duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              lampOn ? 'opacity-100' : 'opacity-0'
            }`}
            style={{
              clipPath: 'polygon(38% 0%, 62% 0%, 100% 100%, 0% 100%)',
              background:
                'radial-gradient(ellipse at 50% 0%, rgba(56,189,248,0.34) 0%, rgba(16,185,129,0.18) 46%, rgba(4,7,17,0) 82%)',
              filter: 'blur(12px)',
            }}
          />
        </div>
      </div>

      {/* MAIN STUDIO LOGIN STAGE */}
      <div
        className={`relative z-20 w-full max-w-md space-y-5 transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          lampOn
            ? 'opacity-100 translate-y-0'
            : 'opacity-40 translate-y-1 brightness-75'
        }`}
      >
        {/* Studio Brand Header */}
        <div className="text-center space-y-2">
          <div
            className={`w-12 h-12 rounded-2xl font-black text-xl flex items-center justify-center mx-auto transition-all duration-500 skeuo-btn ${
              lampOn
                ? 'bg-gradient-to-br from-[#2563eb] via-[#38bdf8] to-[#10b981] text-white border border-white/25 shadow-[0_0_28px_rgba(56,189,248,0.42)]'
                : 'bg-slate-900 text-slate-500 border border-white/10'
            }`}
          >
            A
          </div>
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-900/60 border border-[#38bdf8]/25 text-[10px] font-mono uppercase tracking-widest text-[#38bdf8]">
              <Sparkles className="w-3 h-3 text-[#38bdf8]" />
              <span>Archemist Studio OS v2</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
              Welcome Back to Archemist Studio OS
            </h1>
            <p className="text-xs text-slate-400">
              Sign in to access your role-secured architectural workspace
            </p>
          </div>
        </div>

        {/* Frosted Specular Midnight Glass Login Card */}
        <div
          className={`rounded-3xl p-6 sm:p-7 space-y-5 backdrop-blur-2xl transition-all duration-500 ${
            lampOn
              ? 'border border-[#38bdf8]/25 bg-gradient-to-b from-slate-900/75 via-slate-900/60 to-slate-950/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_25px_55px_-12px_rgba(0,0,0,0.8),0_0_40px_-10px_rgba(56,189,248,0.22)]'
              : 'border border-slate-800 bg-slate-950/65 shadow-2xl'
          }`}
        >
          {errorState && (
            <div
              role="alert"
              className="rounded-2xl p-3.5 bg-rose-500/15 border border-rose-500/50 text-rose-100 shadow-[0_0_24px_rgba(244,63,94,0.22)] backdrop-blur-md space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertOctagon className="w-4 h-4 text-rose-400 shrink-0" />
                  <span className="text-xs font-black tracking-wide text-white">
                    {errorState.title}
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded-md bg-rose-500/25 border border-rose-400/40 text-[9px] font-mono font-bold text-rose-200">
                  {errorState.code} {failedAttempts > 1 ? `• #${failedAttempts}` : ''}
                </span>
              </div>
              <p className="text-[11px] text-rose-200 leading-snug">{errorState.message}</p>
              <p className="text-[10px] font-mono text-rose-300/80 leading-snug">{errorState.hint}</p>
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#BCDDDC]">
                  Studio Email
                </label>
                {errorState?.highlightFields && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold text-rose-300">
                    <ShieldAlert className="w-3 h-3 text-rose-400" />
                    Verify Email
                  </span>
                )}
              </div>
              <div className="relative">
                <Mail
                  className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none ${
                    errorState?.highlightFields ? 'text-rose-400' : 'text-[#72B0AB]'
                  }`}
                />
                <input
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="name@archemist.com"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (errorState) setErrorState(null);
                  }}
                  aria-invalid={Boolean(errorState?.highlightFields)}
                  className={`w-full pl-10 pr-3.5 py-2.5 rounded-xl text-xs font-medium text-white placeholder:text-[#BCDDDC]/40 bg-black/35 shadow-[inset_0_2px_6px_rgba(0,0,0,0.55)] focus:outline-none transition-all ${
                    errorState?.highlightFields
                      ? 'border border-rose-500/75 ring-2 ring-rose-500/25 focus:border-rose-400'
                      : 'border border-white/12 focus:border-[#38bdf8]/60 focus:ring-2 focus:ring-[#38bdf8]/25'
                  }`}
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#BCDDDC]">
                  Password
                </label>
                {errorState?.highlightFields && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold text-rose-300">
                    <ShieldAlert className="w-3 h-3 text-rose-400" />
                    Wrong Credentials
                  </span>
                )}
              </div>
              <div className="relative">
                <Lock
                  className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none ${
                    errorState?.highlightFields ? 'text-rose-400' : 'text-[#72B0AB]'
                  }`}
                />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errorState) setErrorState(null);
                  }}
                  aria-invalid={Boolean(errorState?.highlightFields)}
                  className={`w-full pl-10 pr-10 py-2.5 rounded-xl text-xs font-medium text-white placeholder:text-[#BCDDDC]/40 bg-black/35 shadow-[inset_0_2px_6px_rgba(0,0,0,0.55)] focus:outline-none transition-all ${
                    errorState?.highlightFields
                      ? 'border border-rose-500/75 ring-2 ring-rose-500/25 focus:border-rose-400'
                      : 'border border-white/12 focus:border-[#38bdf8]/60 focus:ring-2 focus:ring-[#38bdf8]/25'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#BCDDDC]/60 hover:text-white cursor-pointer"
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className={`w-full py-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all skeuo-btn cursor-pointer disabled:opacity-50 mt-2 ${
                lampOn
                  ? 'bg-gradient-to-r from-[#2563eb] via-[#0ea5e9] to-[#10b981] hover:brightness-110 text-white border border-white/25 shadow-[0_8px_24px_-4px_rgba(56,189,248,0.45)]'
                  : 'bg-slate-900 text-slate-400 border border-slate-800'
              }`}
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin text-white" />
              ) : (
                <span>Sign In to Studio</span>
              )}
            </button>
          </form>
        </div>

        {/* Interactive Lamp State Control Footer */}
        <div className="flex items-center justify-between text-[11px] font-mono px-1">
          <span className="text-slate-500">Archemist Studio OS &bull; Role-Secured</span>
          <button
            type="button"
            onClick={handleToggleLamp}
            className="text-[#38bdf8]/85 hover:text-[#38bdf8] underline underline-offset-4 cursor-pointer"
          >
            {lampOn ? 'Dim Studio Lamp' : 'Illuminate Studio Lamp'}
          </button>
        </div>
      </div>
    </div>
  );
}
