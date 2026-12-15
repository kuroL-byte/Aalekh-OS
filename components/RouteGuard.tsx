'use client';

import React, { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth, getDepartmentHome } from '@/context/AuthContext';
import { isRouteAllowed, type Department } from '@/lib/rolePermissions';
import { isExecutiveRole } from '@/lib/projectAccess';
import { FEATURE_FLAGS } from '@/lib/featureFlags';
import { studioToast } from '@/lib/toast';
import PresenceGuardModal from '@/components/PresenceGuardModal';
import { AppBootSkeleton } from '@/components/AppLoadingSkeleton';

function getHiddenViewRedirect(
  pathname: string,
  targetHome: string,
  isExec: boolean
): string | null {
  if (
    !FEATURE_FLAGS.ENABLE_EXECUTIVE_DASHBOARD &&
    (pathname === '/executive' || pathname.startsWith('/executive/'))
  ) {
    return targetHome;
  }
  if (!FEATURE_FLAGS.ENABLE_SCRUM_MASTER_VIEW && pathname.startsWith('/projects/')) {
    const projectId = pathname.slice('/projects/'.length).split('/')[0];
    if (isExec && projectId) {
      return `/dashboard?project=${encodeURIComponent(decodeURIComponent(projectId))}`;
    }
    return targetHome;
  }
  return null;
}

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
      const hiddenRedirect = getHiddenViewRedirect(pathname, targetHome, isExec);
      if (hiddenRedirect) {
        router.replace(hiddenRedirect);
        return;
      }

      const allowed = isExec || isRouteAllowed(pathname, user.department as Department, user);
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
      <AppBootSkeleton variant={pathname === '/login' ? 'login' : 'workspace'} />
    );
  }

  if (!user && pathname !== '/login') {
    return <AppBootSkeleton variant="login" />;
  }

  if (user && (pathname === '/login' || pathname === '/' || pathname === '/pipeline')) {
    return <AppBootSkeleton variant="workspace" />;
  }

  const isExec = user
    ? isExecutiveRole(user.department, user.role_title, user.designation, user.email, user.full_name)
    : false;
  if (user && getHiddenViewRedirect(pathname, getDepartmentHome(user.department) || '/dashboard', isExec)) {
    return <AppBootSkeleton variant="workspace" />;
  }
  if (user && !isExec && !isRouteAllowed(pathname, user.department as Department, user)) {
    return <AppBootSkeleton variant="workspace" />;
  }

  return (
    <>
      <PresenceGuardModal />
      {children}
    </>
  );
}