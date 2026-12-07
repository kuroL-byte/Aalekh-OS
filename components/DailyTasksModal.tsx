'use client';

import React, { useState } from 'react';
import { DailyTask } from '@/app/api/tasks/daily/route';
import DailyTasksWorkspace from '@/components/DailyTasksWorkspace';

interface DailyTasksModalProps {
  isOpen: boolean;
  onClose: () => void;
  tasks?: DailyTask[];
  userName: string;
  department: string;
  userId: string;
  onTasksUpdated?: () => void;
}

export default function DailyTasksModal({
  isOpen,
  onClose,
  userName,
  department,
  userId,
  onTasksUpdated,
}: DailyTasksModalProps) {
  const [isFullscreen, setIsFullscreen] = useState(true);

  if (!isOpen) return null;

  return (
    <div
      className={`fixed inset-0 z-[120] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center animate-in fade-in duration-150 ${
        isFullscreen ? 'p-0' : 'p-3 sm:p-5'
      }`}
    >
      <DailyTasksWorkspace
        variant="modal"
        isOpen={isOpen}
        onClose={onClose}
        userName={userName}
        department={department}
        userId={userId}
        onTasksUpdated={onTasksUpdated}
        isFullscreen={isFullscreen}
        onToggleFullscreen={() => setIsFullscreen((prev) => !prev)}
      />
    </div>
  );
}
