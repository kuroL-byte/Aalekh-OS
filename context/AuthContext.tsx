'use client';

import React, { createContext, useContext, useEffect, useState, useRef } from 'react';
import { createClient } from '@/lib/supabaseClient';
import { logUserAuthEvent, sendBeaconAuthEvent } from '@/lib/authLogger';

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  department: 'super_admin' | 'ceo' | 'hr' | 'architecture' | 'site_engineering' | 'procurement' | string;
  designation?: string;
  role_title?: string;
}

interface AuthContextType {
  user: UserProfile | null;
  loading: boolean;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<void>;
  getDepartmentHome: (dept?: string) => string;
}

export const TAB_SESSION_MARKER = 'archemist_tab_active';

// Maps department strings to their dedicated landing pages
export function getDepartmentHome(dept?: string): string {
  const d = (dept || '').toLowerCase().trim();
  switch (d) {
    case 'super_admin':
    case 'superadmin':
    case 'ceo':
      return '/dashboard';
    case 'it':
    case 'software':
    case 'tech':
      return '/it';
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
  const userRef = useRef<UserProfile | null>(null);
  const loggedAuthSessionsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const normalizeDept = (dept?: string): string => {
    const raw = (dept || '').toLowerCase().trim();
    if (['super_admin', 'superadmin'].includes(raw)) return 'super_admin';
    if (['ceo', 'executive'].includes(raw)) return 'ceo';
    if (['it', 'software', 'software_development', 'tech'].includes(raw)) return 'it';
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
        const profile: UserProfile = {
          id: data.id,
          email: data.email || userEmail,
          full_name: data.full_name || userEmail.split('@')[0],
          department: resolvedDept,
          designation: data.designation,
          role_title: data.role_title,
        };
        setUser(profile);
        userRef.current = profile;
      } else {
        const fallback: UserProfile = {
          id: userId,
          email: userEmail,
          full_name: userEmail.split('@')[0],
          department: resolvedDept,
        };
        setUser(fallback);
        userRef.current = fallback;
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
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user) {
          // Check Tab Session Marker:
          // If the user closed the tab previously and opened a new tab, sessionStorage is empty.
          // In that case, kill lingering cookie session, record TAB_CLOSED in attendance, and force login.
          const isTabActive = typeof window !== 'undefined' && sessionStorage.getItem(TAB_SESSION_MARKER);
          if (!isTabActive) {
            try {
              await fetch('/api/auth/log-event', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  user_id: session.user.id,
                  email: session.user.email || '',
                  full_name: session.user.user_metadata?.full_name || session.user.email,
                  event_type: 'TAB_CLOSED',
                }),
              });
              await supabase.auth.signOut();
            } catch (e) {
              console.warn('Auto-logout tab cleanup notice:', e);
            }

            if (typeof window !== 'undefined') {
              sessionStorage.clear();
            }
            setUser(null);
            setLoading(false);
            if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
              window.location.href = '/login';
            }
            return;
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
      } catch (err) {
        console.error('initAuth error:', err);
        setUser(null);
        setLoading(false);
      }
    };

    initAuth();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (session?.user) {
        const isTabActive = typeof window !== 'undefined' && sessionStorage.getItem(TAB_SESSION_MARKER);

        // When user explicitly signs in via /login, mark tab as active
        if (event === 'SIGNED_IN') {
          if (typeof window !== 'undefined') {
            sessionStorage.setItem(TAB_SESSION_MARKER, 'true');
          }
        } else if (!isTabActive) {
          // Not an explicit SIGNED_IN and tab marker is missing: initAuth will handle cleanup
          return;
        }

        // Trigger atomic check-in on SIGNED_IN or session initialization if tab is active (once per session)
        if (event === 'SIGNED_IN' || (event === 'INITIAL_SESSION' && isTabActive)) {
          const sessionKey = `archemist_logged_session_${session.user.id}`;
          const isAlreadyLogged =
            loggedAuthSessionsRef.current.has(sessionKey) ||
            (typeof window !== 'undefined' && Boolean(sessionStorage.getItem(sessionKey)));
          if (!isAlreadyLogged) {
            loggedAuthSessionsRef.current.add(sessionKey);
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

    // AUTO-LOGOUT & AUTO-CLOCK-OUT ON TAB CLOSE / WINDOW UNLOAD
    const handleTabClose = () => {
      const currentUser = userRef.current;
      if (currentUser && currentUser.id) {
        sendBeaconAuthEvent(currentUser.id, currentUser.email, currentUser.full_name, 'TAB_CLOSED');
      }
    };

    window.addEventListener('beforeunload', handleTabClose);
    window.addEventListener('pagehide', handleTabClose);

    return () => {
      subscription.unsubscribe();
      window.removeEventListener('beforeunload', handleTabClose);
      window.removeEventListener('pagehide', handleTabClose);
    };
  }, []);

  const signOut = async () => {
    try {
      // Record audit LOGOUT event before session teardown
      if (user) {
        await logUserAuthEvent(user.id, user.email, user.full_name, 'LOGOUT');
      }
      await supabase.auth.signOut();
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
