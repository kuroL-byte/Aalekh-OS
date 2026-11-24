'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Compass, Clock } from 'lucide-react';

export default function ArchitectureDashboard() {
  const router = useRouter();

  // Redirect cleanly to Architecture Command without firing eager unpaginated queries
  useEffect(() => {
    router.replace('/architecture');
  }, [router]);

  return (
    <div className="min-h-screen bg-[#F7F6F2] flex items-center justify-center p-6">
      <div className="bg-white border border-zinc-200 rounded-2xl p-6 shadow-xs flex items-center gap-4">
        <div className="p-3 bg-zinc-900 text-white rounded-xl shadow-md">
          <Compass className="w-7 h-7 text-emerald-400" />
        </div>
        <div>
          <h1 className="text-lg font-bold text-zinc-950 tracking-tight">Architecture Command</h1>
          <p className="text-xs text-zinc-500 flex items-center gap-1.5 mt-0.5">
            <Clock className="w-3.5 h-3.5 animate-spin" /> Opening Studio Architecture workspace...
          </p>
        </div>
      </div>
    </div>
  );
}
