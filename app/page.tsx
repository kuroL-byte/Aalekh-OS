'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth, getDepartmentHome } from '@/context/AuthContext';
import { Loader2 } from 'lucide-react';

export default function RootPage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;

    if (!user) {
      router.replace('/login');
    } else {
      const targetHome = getDepartmentHome(user.department) || '/dashboard';
      router.replace(targetHome);
    }
  }, [user, loading, router]);

  return (
    <div className="min-h-screen bg-[#FAF8F5] flex flex-col items-center justify-center p-4">
      <div className="flex flex-col items-center gap-4 animate-in fade-in duration-300">
        <div className="w-12 h-12 rounded-2xl bg-[#053229] flex items-center justify-center text-[#72B0AB] font-black text-xl shadow-md">
          A
        </div>
        <div className="flex items-center gap-2 text-xs font-mono font-medium text-[#355E58]">
          <Loader2 className="w-4 h-4 animate-spin text-[#053229]" />
          <span>Routing to your workspace...</span>
        </div>
      </div>
    </div>
  );
}