'use client';

import React, { Suspense, useMemo } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { isExecutiveRole } from '@/lib/projectAccess';
import StudioTeamCalendar from '@/components/StudioTeamCalendar';
import EmployeePersonalCalendar from '@/components/EmployeePersonalCalendar';

function CalendarPageInner() {
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const router = useRouter();
  const modeParam = useMemo(() => searchParams.get('mode'), [searchParams]);

  const isLeadershipOrHr =
    isExecutiveRole(user?.department, user?.role_title, user?.designation, user?.email, user?.full_name) ||
    (user?.department || '').toLowerCase().trim() === 'hr';

  const activeScope: 'my_schedule' | 'all_studio' =
    modeParam === 'personal'
      ? 'my_schedule'
      : modeParam === 'studio'
      ? 'all_studio'
      : isLeadershipOrHr
      ? 'all_studio'
      : 'my_schedule';

  const handleScopeChange = (next: 'my_schedule' | 'all_studio') => {
    if (next === 'my_schedule') {
      router.replace('/calendar?mode=personal');
    } else {
      router.replace('/calendar?mode=studio');
    }
  };

  if (activeScope === 'my_schedule') {
    return (
      <div className="w-full min-h-[calc(100dvh-3.75rem)] px-3 sm:px-5 py-3">
        <EmployeePersonalCalendar
          controlledScope="my_schedule"
          onScopeChange={handleScopeChange}
          onOpenDailyTasks={() => router.push('/tasks')}
        />
      </div>
    );
  }

  return (
    <StudioTeamCalendar
      controlledScope="all_studio"
      onScopeChange={handleScopeChange}
    />
  );
}

export default function StudioCalendarPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[calc(100dvh-4rem)] flex items-center justify-center text-xs font-mono text-slate-500">
          Loading Fullscreen Calendar...
        </div>
      }
    >
      <CalendarPageInner />
    </Suspense>
  );
}
