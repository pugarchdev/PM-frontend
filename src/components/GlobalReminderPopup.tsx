import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bell, Clock, Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiFetch } from '../lib/api.ts';
import { getSocket } from '../lib/socket.ts';
import { queryClient } from '../lib/queryClient.ts';

export interface DueReminder {
  id: string;
  title: string;
  description?: string | null;
  remindAt?: string | null;
  reminderDate?: string | null;
}

export const GlobalReminderPopup: React.FC = () => {
  const { currentUser } = useAuth();
  const userId = currentUser?.id;

  const [socketReminders, setSocketReminders] = useState<DueReminder[]>([]);
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [dismissingId, setDismissingId] = useState<string | null>(null);

  const { data: polledReminders = [] } = useQuery<DueReminder[]>({
    queryKey: ['due-reminders', userId],
    queryFn: async () => {
      const res = await apiFetch('/api/calendar/reminders/due');
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data) ? data : [];
    },
    enabled: Boolean(userId),
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    if (!userId) return;
    const socket = getSocket(userId);

    const handleReminderDue = (reminder: DueReminder) => {
      if (!reminder?.id) return;
      setDismissedIds((prev) => prev.filter((id) => id !== reminder.id));
      setSocketReminders((prev) => {
        if (prev.some((r) => r.id === reminder.id)) return prev;
        return [...prev, reminder];
      });
      queryClient.invalidateQueries({ queryKey: ['due-reminders', userId] });
    };

    const handleReminderDismissed = (payload: { id?: string }) => {
      const id = payload?.id;
      if (!id) return;
      setSocketReminders((prev) => prev.filter((r) => r.id !== id));
      setDismissedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
      queryClient.invalidateQueries({ queryKey: ['due-reminders', userId] });
    };

    socket.on('reminder:due', handleReminderDue);
    socket.on('reminder:dismissed', handleReminderDismissed);

    return () => {
      socket.off('reminder:due', handleReminderDue);
      socket.off('reminder:dismissed', handleReminderDismissed);
    };
  }, [userId]);

  const activeQueue = useMemo(() => {
    const map = new Map<string, DueReminder>();
    for (const r of polledReminders) {
      if (r?.id && !dismissedIds.includes(r.id)) {
        map.set(r.id, r);
      }
    }
    for (const r of socketReminders) {
      if (r?.id && !dismissedIds.includes(r.id) && !map.has(r.id)) {
        map.set(r.id, r);
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      const aTime = new Date(a.remindAt || a.reminderDate || 0).getTime();
      const bTime = new Date(b.remindAt || b.reminderDate || 0).getTime();
      return aTime - bTime;
    });
  }, [polledReminders, socketReminders, dismissedIds]);

  if (!userId || activeQueue.length === 0) {
    return null;
  }

  const currentReminder = activeQueue[0];
  const displayTime = currentReminder.remindAt || currentReminder.reminderDate;
  const formattedTime = displayTime
    ? new Date(displayTime).toLocaleString('en-US', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })
    : '';

  const handleDismiss = async () => {
    if (dismissingId === currentReminder.id) return;
    const idToDismiss = currentReminder.id;
    setDismissingId(idToDismiss);

    // Optimistic removal
    setDismissedIds((prev) => (prev.includes(idToDismiss) ? prev : [...prev, idToDismiss]));
    setSocketReminders((prev) => prev.filter((r) => r.id !== idToDismiss));

    try {
      await apiFetch(`/api/calendar/reminders/${idToDismiss}/dismiss`, {
        method: 'PATCH',
      });
      queryClient.invalidateQueries({ queryKey: ['due-reminders', userId] });
      queryClient.invalidateQueries({ queryKey: ['calendar-events', userId] });
    } catch (err) {
      console.error('Failed to dismiss reminder:', err);
    } finally {
      setDismissingId(null);
    }
  };

  return (
    <div
      role="alertdialog"
      aria-live="assertive"
      aria-label="Personal Reminder Alert"
      className="fixed top-4 right-4 left-4 sm:left-auto sm:top-6 sm:right-6 z-[100] sm:w-full sm:max-w-sm animate-in slide-in-from-top-3 fade-in duration-200"
    >
      <div className="bg-[#FBF9F4] border-2 border-[#C85A32]/40 rounded-2xl shadow-2xl overflow-hidden">
        <div className="px-4 py-3 bg-[#FFF8F3] border-b border-[#EAE3D5] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-xl bg-[#C85A32] text-white flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4" />
            </span>
            <span className="font-serif font-bold text-sm text-[#231E1B]">Reminder</span>
          </div>
          {activeQueue.length > 1 && (
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#F6EADB] text-[#993F1C]">
              1 of {activeQueue.length}
            </span>
          )}
        </div>

        <div className="p-4 space-y-2.5 bg-white">
          <h4 className="font-serif font-bold text-base text-[#231E1B] leading-snug">
            {currentReminder.title}
          </h4>

          {currentReminder.description && (
            <p className="text-xs text-[#5A524A] leading-relaxed whitespace-pre-wrap">
              {currentReminder.description}
            </p>
          )}

          {formattedTime && (
            <div className="flex items-center gap-1.5 text-xs font-medium text-[#70675D] pt-0.5">
              <Clock className="w-3.5 h-3.5 text-[#C85A32]" />
              <span>{formattedTime}</span>
            </div>
          )}

          <div className="pt-2 flex justify-end">
            <button
              type="button"
              onClick={handleDismiss}
              disabled={dismissingId === currentReminder.id}
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#C85A32] hover:bg-[#A63C1E] active:scale-95 text-white text-xs font-semibold shadow-xs cursor-pointer min-h-[42px] flex items-center justify-center gap-1.5 disabled:opacity-60"
            >
              {dismissingId === currentReminder.id && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Dismiss</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
