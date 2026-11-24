'use client';

import React, { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth, getDepartmentHome } from '@/context/AuthContext';
import { isRouteAllowed } from '@/lib/rolePermissions';
import { isExecutiveRole } from '@/lib/projectAccess';
import { studioToast } from '@/lib/toast';
import PresenceGuardModal from '@/components/PresenceGuardModal';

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

    const targetHome = getDepartmentHome(user?.department) || '/dashboard';

    if (user && pathname === '/login') {
      router.replace(targetHome);
      return;
    }

    if (user) {
      if (pathname === '/' || pathname === '/pipeline') {
        router.replace(targetHome);
        return;
      }

      const isExec = isExecutiveRole(user.department, user.role_title, user.designation, user.email, user.full_name);
      const allowed = isExec || isRouteAllowed(pathname, user.department as any, user);
      if (!allowed) {
        studioToast.error(
          'Access Restricted',
          pathname.startsWith('/finance')
            ? 'Finance Dashboard is restricted to Executive Leadership and the Finance Department.'
            : 'CEO Master Dashboard is restricted exclusively to Executive Leadership.'
        );
        router.replace(targetHome);
      }
    }
  }, [user, loading, pathname, router]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex flex-col items-center justify-center gap-3">
        <div className="w-10 h-10 rounded-2xl bg-[#053229] flex items-center justify-center text-[#72B0AB] font-bold text-lg shadow-sm">
          A
        </div>
        <div className="w-5 h-5 border-2 border-[#053229] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!user && pathname !== '/login') {
    return null;
  }

  if (user && (pathname === '/login' || pathname === '/' || pathname === '/pipeline')) {
    return null;
  }

  const isExec = user
    ? isExecutiveRole(user.department, user.role_title, user.designation, user.email, user.full_name)
    : false;
  if (user && !isExec && !isRouteAllowed(pathname, user.department as any, user)) {
    return null;
  }

  return (
    <>
      <PresenceGuardModal />
      {children}
    </>
  );
}