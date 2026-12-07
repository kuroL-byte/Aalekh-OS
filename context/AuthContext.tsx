'use client';

import React, { createContext, useContext, useEffect, useState, useRef, useMemo } from 'react';
import { createClient } from '@/lib/supabaseClient';
import { getOrCreateTabId, logUserAuthEvent, sendBeaconAuthEvent } from '@/lib/authLogger';

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  department: 'super_admin' | 'ceo' | 'hr' | 'architecture' | 'site_engineering' | 'procurement' | string;
  designation?: string;
  role_title?: string;
  onboarding_completed?: boolean;
}

interface AuthContextType {
  user: UserProfile | null;
  loading: boolean;
  onlineUserIds: string[];
  signOut: (options?: { skipLogoutLog?: boolean } | unknown) => Promise<void>;
  refreshUser: () => Promise<void>;
  markOnboardingCompleted: () => void;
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
  onlineUserIds: [],
  signOut: async () => {},
  refreshUser: async () => {},
  markOnboardingCompleted: () => {},
  getDepartmentHome: () => '/login',
});

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [onlineUserIds, setOnlineUserIds] = useState<string[]>([]);
  const supabase = useMemo(() => createClient(), []);
  const userRef = useRef<UserProfile | null>(null);
  const loggedAuthSessionsRef = useRef<Set<string>>(new Set());
  const unloadSentAtRef = useRef<number>(0);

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
        .select('id, email, full_name, department, designation, role_title, onboarding_completed')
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
          onboarding_completed: Boolean(data.onboarding_completed),
        };
        setUser(profile);
        userRef.current = profile;
        return profile;
      } else {
        const fallback: UserProfile = {
          id: userId,
          email: userEmail,
          full_name: userEmail.split('@')[0],
          department: resolvedDept,
          onboarding_completed: true,
        };
        setUser(fallback);
        userRef.current = fallback;
        return fallback;
      }
    } catch (e) {
      console.error('Profile fetch failed:', e);
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const initAuth = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user) {
          const tabId = getOrCreateTabId();
          if (typeof window !== 'undefined') {
            sessionStorage.setItem(TAB_SESSION_MARKER, 'true');
            sessionStorage.setItem(
              `archemist_logged_session_${session.user.id}`,
              session.access_token || 'active'
            );
          }

          const profile = await fetchProfile(
            session.user.id,
            session.user.email || '',
            session.user.user_metadata?.department
          );

          // Multi-tab safe resume: ensures this tab has an active ONLINE session & today's check-in exists
          // without falsely signing out or closing other open tabs.
          const onLoginPage =
            typeof window !== 'undefined' && window.location.pathname.startsWith('/login');
          if (!onLoginPage) {
            void logUserAuthEvent(
              session.user.id,
              session.user.email || '',
              profile?.full_name || session.user.user_metadata?.full_name || session.user.email,
              'SESSION_RESUME',
              { tab_id: tabId }
            );
          }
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

    void initAuth();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (session?.user) {
        const tabId = getOrCreateTabId();
        if (typeof window !== 'undefined') {
          sessionStorage.setItem(TAB_SESSION_MARKER, 'true');
        }

        const onLoginPage =
          typeof window !== 'undefined' && window.location.pathname.startsWith('/login');

        const profile = await fetchProfile(
          session.user.id,
          session.user.email || '',
          session.user.user_metadata?.department
        );

        if (!onLoginPage && event === 'SIGNED_IN') {
          const sessionKey = `archemist_logged_session_${session.user.id}`;
          const isAlreadyLogged =
            loggedAuthSessionsRef.current.has(sessionKey) ||
            (typeof window !== 'undefined' && Boolean(sessionStorage.getItem(sessionKey)));
          if (!isAlreadyLogged) {
            loggedAuthSessionsRef.current.add(sessionKey);
            if (typeof window !== 'undefined') {
              sessionStorage.setItem(sessionKey, session.access_token || 'active');
            }
            await logUserAuthEvent(
              session.user.id,
              session.user.email || '',
              profile?.full_name || session.user.user_metadata?.full_name,
              'LOGIN',
              { tab_id: tabId }
            );
          }
        }
      } else {
        setUser(null);
        setLoading(false);
      }
    });

    // Tab-scoped close event (does NOT close other open tabs of the same user)
    const handleTabClose = () => {
      if (typeof window !== 'undefined' && window.location.pathname.startsWith('/login')) {
        return;
      }
      const nowMs = Date.now();
      if (nowMs - unloadSentAtRef.current < 1500) {
        return;
      }
      unloadSentAtRef.current = nowMs;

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
  }, [supabase]);

  // 30-second client heartbeat + Global Supabase Realtime Presence channel
  useEffect(() => {
    if (!user?.id) {
      return;
    }

    const tabId = getOrCreateTabId() || `tab_${Date.now()}`;
    const sendHeartbeat = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void logUserAuthEvent(user.id, user.email, user.full_name, 'HEARTBEAT', { tab_id: tabId });
    };

    // Initial heartbeat & visibility re-sync
    sendHeartbeat();
    const hbInterval = window.setInterval(sendHeartbeat, 30_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        sendHeartbeat();
      }
    };
    document.addEventListener('visibilitychange', onVisible);

    // Supabase Realtime Presence for instant <1s online headcount & status across all pages
    const presenceChannel = supabase.channel('studio:online-presence', {
      config: { presence: { key: user.id } },
    });

    const syncPresence = () => {
      const state = presenceChannel.presenceState() as Record<string, Array<{ user_id?: string }>>;
      const ids = new Set<string>();
      Object.entries(state).forEach(([key, entries]) => {
        if (key) ids.add(key);
        (entries || []).forEach((item) => {
          if (item?.user_id) ids.add(String(item.user_id));
        });
      });
      const list = Array.from(ids);
      setOnlineUserIds(list);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('archemist_presence_sync', { detail: { onlineUserIds: list } }));
      }
    };

    presenceChannel
      .on('presence', { event: 'sync' }, syncPresence)
      .on('presence', { event: 'join' }, syncPresence)
      .on('presence', { event: 'leave' }, syncPresence)
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await presenceChannel.track({
            user_id: user.id,
            tab_id: tabId,
            full_name: user.full_name,
            department: user.department,
            online_at: new Date().toISOString(),
          });
        }
      });

    return () => {
      window.clearInterval(hbInterval);
      document.removeEventListener('visibilitychange', onVisible);
      void presenceChannel.untrack().catch(() => {});
      supabase.removeChannel(presenceChannel);
    };
  }, [user?.id, user?.email, user?.full_name, user?.department, supabase]);

  const signOut = async (options?: { skipLogoutLog?: boolean } | unknown) => {
    try {
      unloadSentAtRef.current = Date.now();
      const skipLogoutLog = Boolean(
        options &&
          typeof options === 'object' &&
          'skipLogoutLog' in options &&
          (options as { skipLogoutLog?: boolean }).skipLogoutLog
      );
      if (user && !skipLogoutLog) {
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

  const markOnboardingCompleted = () => {
    setUser((prev) => {
      if (!prev) return prev;
      const updated: UserProfile = { ...prev, onboarding_completed: true };
      userRef.current = updated;
      return updated;
    });
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        onlineUserIds: user?.id ? onlineUserIds : [],
        signOut,
        refreshUser,
        markOnboardingCompleted,
        getDepartmentHome,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
