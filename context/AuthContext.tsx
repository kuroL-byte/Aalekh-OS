'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { createClient } from '@/lib/supabaseClient';
import { logUserAuthEvent } from '@/lib/authLogger';

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  department: 'super_admin' | 'ceo' | 'hr' | 'architecture' | 'site_engineering' | 'procurement' | string;
  designation?: string;
  role_title?: string;
  can_approve_budget?: boolean;
  can_advance_stage?: boolean;
  can_release_gfc?: boolean;
  can_log_blocker?: boolean;
}

interface AuthContextType {
  user: UserProfile | null;
  loading: boolean;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<void>;
  getDepartmentHome: (dept?: string) => string;
}

// Maps department strings to their dedicated landing pages
export function getDepartmentHome(dept?: string): string {
  const d = (dept || '').toLowerCase().trim();
  switch (d) {
    case 'super_admin':
    case 'superadmin':
    case 'ceo':
      return '/dashboard';
    case 'admin':
    case 'office_admin':
      return '/admin';
    case 'finance':
    case 'accounts':
      return '/finance';
    case 'hr':
      return '/hr';
    case 'architecture':
    case 'arch':
    case 'design':
      return '/architecture';
    case 'site_engineering':
    case 'civil':
    case 'site':
      return '/site';
    case 'procurement':
    case 'procure':
      return '/procurement';
    default:
      return '/login';
  }
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  signOut: async () => {},
  refreshUser: async () => {},
  getDepartmentHome: () => '/login',
});

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const supabase = createClient();

  const normalizeDept = (dept?: string): string => {
    const raw = (dept || '').toLowerCase().trim();
    if (['super_admin', 'superadmin'].includes(raw)) return 'super_admin';
    if (['ceo', 'executive'].includes(raw)) return 'ceo';
    if (['admin', 'office_admin'].includes(raw)) return 'admin';
    if (['finance', 'accounts'].includes(raw)) return 'finance';
    if (['hr', 'human_resources'].includes(raw)) return 'hr';
    if (['civil', 'site'].includes(raw)) return 'site_engineering';
    if (['arch', 'design'].includes(raw)) return 'architecture';
    if (['procure'].includes(raw)) return 'procurement';
    return raw || 'architecture';
  };

  const fetchProfile = async (userId: string, userEmail: string, metaDept?: string) => {
    try {
      const { data, error } = await supabase
        .from('user_profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      const rawDept = userEmail.toLowerCase().trim() === 'superadmin@archemist.com'
        ? 'super_admin'
        : (data?.department || metaDept);
      const resolvedDept = normalizeDept(rawDept);

      if (data && !error) {
        setUser({
          id: data.id,
          email: data.email || userEmail,
          full_name: data.full_name || userEmail.split('@')[0],
          department: resolvedDept,
          designation: data.designation,
          role_title: data.role_title,
          can_approve_budget: Boolean(data.can_approve_budget),
          can_advance_stage: Boolean(data.can_advance_stage),
          can_release_gfc: Boolean(data.can_release_gfc),
          can_log_blocker: Boolean(data.can_log_blocker),
        });
      } else {
        setUser({
          id: userId,
          email: userEmail,
          full_name: userEmail.split('@')[0],
          department: resolvedDept,
        });
      }
    } catch (e) {
      console.error('Profile fetch failed:', e);
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const initAuth = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user) {
        await fetchProfile(
          session.user.id,
          session.user.email || '',
          session.user.user_metadata?.department
        );
      } else {
        setUser(null);
        setLoading(false);
      }
    };

    initAuth();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (session?.user) {
        // Log SIGNED_IN event if not already tracked in the current browser session
        if (event === 'SIGNED_IN') {
          const sessionKey = `archemist_logged_session_${session.user.id}`;
          const isAlreadyLogged = typeof window !== 'undefined' && sessionStorage.getItem(sessionKey);
          if (!isAlreadyLogged) {
            if (typeof window !== 'undefined') {
              sessionStorage.setItem(sessionKey, session.access_token);
            }
            const { data: profile } = await supabase
              .from('user_profiles')
              .select('full_name')
              .eq('id', session.user.id)
              .maybeSingle();

            await logUserAuthEvent(
              session.user.id,
              session.user.email || '',
              profile?.full_name || session.user.user_metadata?.full_name,
              'LOGIN'
            );
          }
        }

        await fetchProfile(
          session.user.id,
          session.user.email || '',
          session.user.user_metadata?.department
        );
      } else {
        setUser(null);
        setLoading(false);
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  const signOut = async () => {
    try {
      // Record audit LOGOUT event before session teardown
      if (user) {
        await logUserAuthEvent(user.id, user.email, user.full_name, 'LOGOUT');
      }
      await supabase.auth.signOut({ scope: 'local' });
    } catch (err) {
      console.error('Sign-out error:', err);
    } finally {
      if (typeof window !== 'undefined') {
        localStorage.clear();
        sessionStorage.clear();
        window.location.href = '/login';
      }
    }
  };

  const refreshUser = async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (session?.user) {
      await fetchProfile(
        session.user.id,
        session.user.email || '',
        session.user.user_metadata?.department
      );
    }
  };

  return (
    <AuthContext.Provider value={{ user, loading, signOut, refreshUser, getDepartmentHome }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);