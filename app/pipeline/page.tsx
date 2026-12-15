'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth, getDepartmentHome } from '@/context/AuthContext';
import { AppBootSkeleton } from '@/components/AppLoadingSkeleton';

export default function DeprecatedPipelinePage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace('/login');
    } else {
      const target = getDepartmentHome(user.department) || '/dashboard';
      router.replace(target);
    }
  }, [user, loading, router]);

  return <AppBootSkeleton variant={loading || user ? 'workspace' : 'login'} />;
}