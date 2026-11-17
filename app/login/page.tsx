'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabaseClient';
import { studioToast } from '@/lib/toast';
import { getDepartmentHome, TAB_SESSION_MARKER } from '@/context/AuthContext';
import { logUserAuthEvent } from '@/lib/authLogger';
import { Loader2, Eye, EyeOff } from 'lucide-react';

export default function LoginPage() {
  const router = useRouter();
  const supabase = createClient();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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

        const resolvedDept = (profile?.department || data.user.user_metadata?.department || '').toLowerCase().trim();
        const targetRoute = getDepartmentHome(resolvedDept);

        // Mark active tab session in sessionStorage so AuthContext does not double-log and recognizes the active tab
        if (typeof window !== 'undefined') {
          sessionStorage.setItem(`archemist_logged_session_${data.user.id}`, data.session?.access_token || 'active');
          sessionStorage.setItem(TAB_SESSION_MARKER, 'true');
        }

        // Record audit LOGIN event
        await logUserAuthEvent(
          data.user.id,
          data.user.email || email.trim(),
          profile?.full_name || data.user.user_metadata?.full_name || (data.user.email || email).split('@')[0],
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
    <div className="min-h-screen bg-[#FAF8F5] text-[#053229] flex flex-col justify-center items-center p-4 font-sans selection:bg-[#A78D78] selection:text-white">
      <div className="w-full max-w-sm space-y-6">
        
        {/* Studio Brand Header */}
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-[#053229] text-[#72B0AB] font-black text-xl flex items-center justify-center mx-auto shadow-md">
            A
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[#053229]">
            Archemist Studio OS
          </h1>
          <p className="text-xs text-[#355E58]">
            Sign in to access your workspace
          </p>
        </div>

        {/* Clean Login Card */}
        <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-6 md:p-7 shadow-xs space-y-5">
          {errorMsg && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-medium">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="text-xs font-semibold text-[#053229] block mb-1.5">
                Email
              </label>
              <input
                type="email"
                required
                autoComplete="email"
                placeholder="name@archemist.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-white border border-[#A78D78]/30 rounded-xl text-xs font-medium text-[#053229] placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-[#053229] focus:border-[#053229] transition-all"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-[#053229] block mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-3.5 pr-10 py-2.5 bg-white border border-[#A78D78]/30 rounded-xl text-xs font-medium text-[#053229] placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-[#053229] focus:border-[#053229] transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-[#053229] cursor-pointer"
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all shadow-xs cursor-pointer disabled:opacity-50 mt-2"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#72B0AB]" />
              ) : (
                <span>Sign In</span>
              )}
            </button>
          </form>
        </div>

        <p className="text-center text-[11px] text-[#A78D78] font-mono">
          Archemist Studio OS • Role-Secured Access
        </p>
      </div>
    </div>
  );
}
