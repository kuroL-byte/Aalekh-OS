'use client';

import { useEffect, useRef } from 'react';
import { studioToast } from '@/lib/toast';
import { sendWebNotification } from '@/lib/webNotifications';
import { normalizeMeetingTimeHHMM, ProjectMeetingItem } from '@/lib/projectMilestones';
import type { ProjectExtendedDetails } from '@/app/api/project-details/route';
import type { DailyTask } from '@/app/api/tasks/daily/route';
import { getStudioTodayDateStr } from '@/lib/leaveWorkflow';

interface ReminderCandidate {
  id: string;
  title: string;
  date: string;
  startTime?: string | null;
  reminderMinutes?: number | null;
}

/**
 * Fires in-app toast & browser notification alerts when an upcoming timed
 * meeting or task enters its configured reminder window (e.g., 15m/30m before start).
 */
export function useCalendarReminders(userId?: string | null) {
  const firedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!userId || typeof window === 'undefined') return;

    const checkReminders = async () => {
      try {
        const todayStr = getStudioTodayDateStr();
        const [detRes, tasksRes] = await Promise.all([
          fetch('/api/project-details', { cache: 'no-store' }).then((r) => r.json()).catch(() => null),
          fetch(`/api/tasks/daily?userId=${encodeURIComponent(userId)}&date=${todayStr}`, { cache: 'no-store' })
            .then((r) => r.json())
            .catch(() => null),
        ]);

        const candidates: ReminderCandidate[] = [];

        if (detRes?.success && detRes.allDetails) {
          Object.values(detRes.allDetails as Record<string, ProjectExtendedDetails>).forEach((det) => {
            (det?.scheduled_meetings || []).forEach((m: ProjectMeetingItem) => {
              if (m?.meeting_date === todayStr && (m?.meeting_time || m?.start_at)) {
                const isMine =
                  !m?.attendee_ids?.length ||
                  m.attendee_ids.includes(userId) ||
                  m.created_by_id === userId;
                if (isMine) {
                  candidates.push({
                    id: `mtg-${m.id}`,
                    title: `Meeting: ${m.title}`,
                    date: m.meeting_date,
                    startTime: m.meeting_time || m.start_at,
                    reminderMinutes:
                      typeof m.reminder_minutes === 'number' ? m.reminder_minutes : 15,
                  });
                }
              }
            });
          });
        }

        if (tasksRes?.success && Array.isArray(tasksRes.tasks)) {
          (tasksRes.tasks as DailyTask[]).forEach((t) => {
            if (!t.is_completed && t.start_time && typeof t.reminder_minutes === 'number') {
              candidates.push({
                id: `task-${t.id}`,
                title: `Task: ${t.title}`,
                date: t.task_date,
                startTime: t.start_time,
                reminderMinutes: t.reminder_minutes,
              });
            }
          });
        }

        const now = new Date();
        const ist = new Date(now.getTime() + 330 * 60 * 1000);
        const nowMin = ist.getUTCHours() * 60 + ist.getUTCMinutes();

        candidates.forEach((c) => {
          const hhmm = normalizeMeetingTimeHHMM(c.startTime);
          if (!hhmm || c.reminderMinutes === null || c.reminderMinutes === undefined) return;
          const [h, m] = hhmm.split(':').map(Number);
          const startMin = h * 60 + m;
          const diff = startMin - nowMin;
          const key = `${c.id}:${c.date}:${hhmm}`;
          if (diff >= 0 && diff <= c.reminderMinutes && !firedRef.current.has(key)) {
            firedRef.current.add(key);
            const msg =
              diff === 0
                ? 'Starting now'
                : `Starts in ${diff} min (${hhmm} IST)`;
            studioToast.info(`Reminder: ${c.title}`, msg);
            void sendWebNotification({
              title: `Reminder: ${c.title}`,
              body: msg,
              url: '/calendar',
              tag: key,
              dedupeKey: key,
            });
          }
        });
      } catch {
        // non-blocking reminder poll
      }
    };

    void checkReminders();
    const id = window.setInterval(checkReminders, 60_000);
    return () => window.clearInterval(id);
  }, [userId]);
}
