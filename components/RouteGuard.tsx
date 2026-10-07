'use client';

import React, { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { isRouteAllowed, DEPARTMENT_HOME_ROUTES } from '@/lib/rolePermissions';

export default function RouteGuard({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;

    if (!user && pathname !== '/login') {
      router.replace('/login');
      return;
    }

    if (user && pathname === '/login') {
      const targetHome = DEPARTMENT_HOME_ROUTES[user.department] || '/pipeline';
      router.replace(targetHome);
      return;
    }

    if (user) {
      if (pathname === '/' && user.department !== 'ceo') {
        const targetHome = DEPARTMENT_HOME_ROUTES[user.department];
        router.replace(targetHome);
        return;
      }

      const allowed = isRouteAllowed(pathname, user.department);
      if (!allowed) {
        const fallbackRoute = DEPARTMENT_HOME_ROUTES[user.department] || '/pipeline';
        router.replace(fallbackRoute);
      }
    }
  }, [user, loading, pathname, router]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F7F6F2] flex items-center justify-center">
        <div className="w-6 h-6 border-2 border-zinc-900 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!user && pathname !== '/login') {
    return null;
  }

  if (user && pathname !== '/login') {
    if (pathname === '/' && user.department !== 'ceo') {
      return null;
    }
    if (!isRouteAllowed(pathname, user.department)) {
      return null;
    }
  }

  return <>{children}</>;
}