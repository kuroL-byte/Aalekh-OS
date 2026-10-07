'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabaseClient';
import { Shield, Lock, Mail, ArrowRight, AlertCircle, Loader2 } from 'lucide-react';

export default function LoginPage() {
  const router = useRouter();
  const supabase = createClient();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMessage(null);

    try {
      // 1. Authenticate with Supabase Auth
      const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (authError || !authData.user) {
        throw new Error(authError?.message || 'Invalid email or password credentials.');
      }

     // 2. Fetch User Profile by Auth ID OR Email fallback
      let { data: profile, error: profileError } = await supabase
        .from('user_profiles')
        .select('*')
        .or(`id.eq.${authData.user.id},email.eq.${authData.user.email}`)
        .maybeSingle();

      // If profile was pre-created by HR, link it to the actual Auth UUID
      if (profile && profile.id !== authData.user.id) {
        await supabase
          .from('user_profiles')
          .update({ id: authData.user.id })
          .eq('email', authData.user.email);
        profile.id = authData.user.id;
      }

      if (!profile) {
        await supabase.auth.signOut();
        throw new Error('Account authenticated, but no active employee profile was found. Please contact HR.');
      }

      if (!profile.is_active) {
        await supabase.auth.signOut();
        throw new Error('This account has been deactivated. Please contact HR.');
      }

      // 3. Dynamic Department Routing Matrix
      switch (profile.department) {
        case 'ceo':
          router.push('/');
          break;
        case 'hr':
          router.push('/hr');
          break;
        case 'architecture':
          router.push('/architecture');
          break;
        case 'design':
          router.push('/design');
          break;
        case 'site_engineering':
          router.push('/site');
          break;
        case 'procurement':
          router.push('/pipeline');
          break;
        default:
          router.push('/pipeline');
          break;
      }
    } catch (err: unknown) {
      if (err instanceof Error) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage('An unexpected authentication error occurred.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#121214] text-gray-100 flex flex-col justify-center items-center p-4">
      <div className="w-full max-w-md bg-[#1B1B1E] border border-gray-800 rounded-2xl p-8 shadow-2xl space-y-6">
        
        {/* Brand / Logo */}
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-2xl text-emerald-400">
            <Shield className="w-8 h-8" />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-white uppercase">Archemist Ops OS</h1>
          <p className="text-xs text-gray-400">Sign in to your designated departmental workspace</p>
        </div>

        {/* Error Alert */}
        {errorMessage && (
          <div className="p-3 bg-red-900/30 border border-red-700/50 rounded-xl text-red-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Login Form */}
        <form onSubmit={handleLogin} className="space-y-4">
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider">
              Company Email
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@archemist.com"
                className="w-full pl-9 pr-4 py-2.5 bg-gray-900 border border-gray-800 rounded-xl text-xs text-white placeholder-gray-600 focus:outline-none focus:border-emerald-500 transition-colors"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider">
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-9 pr-4 py-2.5 bg-gray-900 border border-gray-800 rounded-xl text-xs text-white placeholder-gray-600 focus:outline-none focus:border-emerald-500 transition-colors"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full mt-2 py-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all shadow-lg disabled:opacity-50"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" /> Verifying Credentials...
              </>
            ) : (
              <>
                Sign In to Workspace <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>

        <div className="text-center pt-2 border-t border-gray-800">
          <p className="text-[11px] text-gray-500">
            Access credentials managed by Human Resources & IT Administration.
          </p>
        </div>

      </div>
    </div>
  );
}