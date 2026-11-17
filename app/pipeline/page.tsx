'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth, getDepartmentHome } from '@/context/AuthContext';
import { Loader2 } from 'lucide-react';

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

  return (
    <div className="min-h-screen bg-[#FAF8F5] flex flex-col items-center justify-center p-4">
      <div className="flex flex-col items-center gap-3">
        <div className="w-10 h-10 rounded-2xl bg-[#053229] flex items-center justify-center text-[#72B0AB] font-bold text-lg shadow-sm">
          A
        </div>
        <div className="flex items-center gap-2 text-xs font-mono text-[#355E58]">
          <Loader2 className="w-4 h-4 animate-spin text-[#053229]" />
          <span>Redirecting to active workspace...</span>
        </div>
      </div>
    </div>
  );
}