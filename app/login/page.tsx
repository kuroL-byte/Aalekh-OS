'use client';

import React, { useState } from 'react';
import { createClient } from '@/lib/supabaseClient';
import { studioToast } from '@/lib/toast';
import { getDepartmentHome, TAB_SESSION_MARKER } from '@/context/AuthContext';
import { logUserAuthEvent } from '@/lib/authLogger';
import { Loader2, Eye, EyeOff, Lock, Mail, Sparkles } from 'lucide-react';

export default function LoginPage() {
  const supabase = createClient();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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
    setErrorMsg(null);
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
      setErrorMsg(msg);
      studioToast.error('Login Failed', msg);
      setLoading(false);
    }
  };

  return (
    <div
      className={`min-h-screen relative overflow-hidden flex flex-col items-center justify-center p-4 font-sans selection:bg-[#10b981] selection:text-[#031410] transition-colors duration-500 ${
        lampOn ? 'bg-[#031410] text-[#E1D4C2]' : 'bg-[#010907] text-[#E1D4C2]/60'
      }`}
    >
      {/* Ambient Deep Studio Glows */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
        <div
          className={`absolute -top-24 left-1/2 -translate-x-1/2 w-[620px] h-[420px] rounded-full transition-opacity duration-500 ${
            lampOn ? 'opacity-25' : 'opacity-0'
          }`}
          style={{
            background: 'radial-gradient(circle, rgba(245,158,11,0.55) 0%, rgba(16,185,129,0.22) 55%, transparent 75%)',
            filter: 'blur(90px)',
          }}
        />
        <div
          className={`ambient-orb absolute -bottom-36 -left-24 w-[480px] h-[480px] rounded-full transition-opacity duration-500 ${
            lampOn ? 'opacity-[0.16]' : 'opacity-[0.04]'
          }`}
          style={{
            background: 'radial-gradient(circle, #10b981 0%, transparent 72%)',
            filter: 'blur(120px)',
          }}
        />
        <div
          className={`ambient-orb absolute top-1/3 -right-24 w-[420px] h-[420px] rounded-full transition-opacity duration-500 ${
            lampOn ? 'opacity-[0.12]' : 'opacity-[0.03]'
          }`}
          style={{
            background: 'radial-gradient(circle, #f59e0b 0%, transparent 72%)',
            filter: 'blur(120px)',
            animationDelay: '-8s',
          }}
        />
      </div>

      {/* ARCHITECTURAL PENDANT LAMP + INTERACTIVE PULL CORD */}
      <div className="relative z-20 flex flex-col items-center select-none -mt-8 mb-2">
        {/* Ceiling Canopy & Suspension Stem */}
        <div className="w-16 h-1.5 rounded-b-full bg-gradient-to-r from-[#053229] via-[#72B0AB]/60 to-[#053229] shadow-md" />
        <div className="w-0.5 h-10 sm:h-12 bg-gradient-to-b from-[#72B0AB]/70 to-[#094b3d]" />

        {/* Pendant Lamp Assembly */}
        <div className="relative flex flex-col items-center">
          {/* Sculptural Trapezoid Brass/Emerald Shade */}
          <button
            type="button"
            onClick={handleToggleLamp}
            aria-label={lampOn ? 'Turn studio lamp off' : 'Turn studio lamp on'}
            title="Click lamp shade or pull cord to toggle studio lighting"
            className="group relative cursor-pointer focus:outline-none"
          >
            {/* Top Finial */}
            <div className="w-6 h-2.5 mx-auto rounded-t-lg bg-gradient-to-r from-amber-500/70 via-amber-300/90 to-amber-500/70 border border-amber-200/40 shadow-xs" />
            {/* Shade Body */}
            <div
              className="w-36 h-11 relative flex items-end justify-center transition-all duration-300"
              style={{
                clipPath: 'polygon(22% 0%, 78% 0%, 100% 100%, 0% 100%)',
                background: lampOn
                  ? 'linear-gradient(160deg, #115e4d 0%, #053229 65%, #031c16 100%)'
                  : 'linear-gradient(160deg, #0a251e 0%, #031410 100%)',
                boxShadow: 'inset 0 1px 2px rgba(255,255,255,0.25)',
              }}
            >
              <div className="w-full h-[2px] bg-gradient-to-r from-transparent via-amber-300/60 to-transparent" />
            </div>

            {/* Exposed Warm Filament Bulb Core */}
            <div
              className={`w-8 h-3.5 -mt-1 mx-auto rounded-b-full transition-all duration-350 ${
                lampOn
                  ? 'bg-gradient-to-b from-amber-100 via-amber-300 to-emerald-200 shadow-[0_0_28px_8px_rgba(251,191,36,0.65)]'
                  : 'bg-slate-800/80 border border-white/10 shadow-none'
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
              className={`w-[2px] bg-gradient-to-b from-amber-300/80 to-emerald-300/80 transition-all duration-200 ${
                cordPulled ? 'h-16' : 'h-12 group-hover:h-14'
              }`}
            />
            <span
              className={`w-3.5 h-4 rounded-full border transition-all duration-200 flex items-center justify-center ${
                lampOn
                  ? 'bg-gradient-to-b from-amber-200 to-amber-500 border-amber-100/70 shadow-[0_0_12px_rgba(245,158,11,0.75)]'
                  : 'bg-[#0d2821] border-white/25 shadow-md'
              }`}
            />
          </button>

          {/* Volumetric Golden-Emerald Light Beam Cone */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 w-[540px] sm:w-[680px] h-[460px] transition-opacity duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              lampOn ? 'opacity-100' : 'opacity-0'
            }`}
            style={{
              clipPath: 'polygon(38% 0%, 62% 0%, 100% 100%, 0% 100%)',
              background:
                'radial-gradient(ellipse at 50% 0%, rgba(251,191,36,0.34) 0%, rgba(16,185,129,0.16) 46%, rgba(5,50,41,0) 82%)',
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
                ? 'bg-gradient-to-br from-[#10b981] via-[#0d6e58] to-[#053229] text-white border border-white/25 shadow-[0_0_28px_rgba(16,185,129,0.4)]'
                : 'bg-[#071f19] text-[#72B0AB]/50 border border-white/10'
            }`}
          >
            A
          </div>
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-[10px] font-mono uppercase tracking-widest text-[#BCDDDC]">
              <Sparkles className="w-3 h-3 text-amber-300" />
              <span>Archemist Studio OS v2</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
              Welcome Back to Archemist Studio OS
            </h1>
            <p className="text-xs text-[#BCDDDC]/75">
              Sign in to access your role-secured architectural workspace
            </p>
          </div>
        </div>

        {/* Frosted Specular Glass Login Card */}
        <div
          className={`rounded-3xl p-6 sm:p-7 space-y-5 backdrop-blur-2xl transition-all duration-500 ${
            lampOn
              ? 'border border-amber-200/25 bg-gradient-to-b from-white/12 via-white/[0.06] to-white/[0.03] shadow-[inset_0_1px_1px_rgba(255,255,255,0.28),0_25px_55px_-12px_rgba(0,0,0,0.75),0_0_40px_-10px_rgba(245,158,11,0.18)]'
              : 'border border-white/10 bg-white/[0.03] shadow-2xl'
          }`}
        >
          {errorMsg && (
            <div className="p-3 bg-rose-500/15 border border-rose-400/40 text-rose-200 rounded-xl text-xs font-medium backdrop-blur-md">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#BCDDDC] block mb-1.5">
                Studio Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#72B0AB] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="name@archemist.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl text-xs font-medium text-white placeholder:text-[#BCDDDC]/40 bg-black/35 border border-white/12 shadow-[inset_0_2px_6px_rgba(0,0,0,0.55)] focus:outline-none focus:border-[#10b981]/60 focus:ring-2 focus:ring-[#10b981]/25 transition-all"
                />
              </div>
            </div>

            <div>
              <label className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#BCDDDC] block mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#72B0AB] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 pr-10 py-2.5 rounded-xl text-xs font-medium text-white placeholder:text-[#BCDDDC]/40 bg-black/35 border border-white/12 shadow-[inset_0_2px_6px_rgba(0,0,0,0.55)] focus:outline-none focus:border-[#10b981]/60 focus:ring-2 focus:ring-[#10b981]/25 transition-all"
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
                  ? 'bg-gradient-to-r from-[#10b981] via-[#0d9488] to-[#053229] hover:brightness-110 text-white border border-white/25 shadow-[0_8px_24px_-4px_rgba(16,185,129,0.5)]'
                  : 'bg-[#0a2b23] text-[#E1D4C2]/80 border border-white/10'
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
          <span className="text-[#BCDDDC]/55">Archemist Studio OS &bull; Role-Secured</span>
          <button
            type="button"
            onClick={handleToggleLamp}
            className="text-amber-300/80 hover:text-amber-200 underline underline-offset-4 cursor-pointer"
          >
            {lampOn ? 'Dim Studio Lamp' : 'Illuminate Studio Lamp'}
          </button>
        </div>
      </div>
    </div>
  );
}
