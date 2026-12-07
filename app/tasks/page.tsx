'use client';

import React from 'react';
import { useAuth } from '@/context/AuthContext';
import DailyTasksWorkspace from '@/components/DailyTasksWorkspace';

export default function FullscreenTasksPage() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-[calc(100dvh-4rem)] flex items-center justify-center text-xs font-mono text-slate-500 dark:text-slate-400">
        Loading Tasks Workspace...
      </div>
    );
  }

  return (
    <DailyTasksWorkspace
      variant="page"
      isOpen={true}
      userName={user?.full_name || 'Studio Member'}
      department={user?.department || 'studio'}
      roleTitle={user?.role_title}
      designation={user?.designation}
      email={user?.email}
      userId={user?.id || ''}
    />
  );
}
