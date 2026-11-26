import React, { useState, useMemo, useRef } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiFetch } from '../lib/api.ts';
import { useCalendarEventsQuery, queryKeys } from '../lib/queries.ts';
import { queryClient } from '../lib/queryClient.ts';
import { Calendar, Plus, X, Edit2, Trash2, Check, ArrowLeft, Loader2 } from 'lucide-react';

interface CalendarEvent {
  id: string;
  title: string;
  start: string;
  end?: string;
  allDay: boolean;
  color: string;
  extendedProps: {
    type: 'task' | 'milestone' | 'approval' | 'risk' | 'issue' | 'reminder' | 'holiday' | 'org_event';
    projectId?: string;
    projectName?: string;
    taskId?: string;
    milestoneId?: string;
    approvalId?: string;
    riskId?: string;
    issueId?: string;
    reminderId?: string;
    [key: string]: any;
  };
}

interface ReminderFormData {
  title: string;
  description: string;
  reminderDate: string;
  reminderTime: string;
}

interface OrgEventFormData {
  id?: string;
  title: string;
  eventType: 'HOLIDAY' | 'COMPANY_EVENT' | 'NON_WORKING';
  startDate: string;
  endDate: string;
  description: string;
}

function toLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function toUtcDateKey(iso: string | Date): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

function getLocalTodayString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getDefaultReminderTime(): string {
  const next = new Date(Date.now() + 60 * 60 * 1000);
  const hh = String(next.getHours()).padStart(2, '0');
  const mm = String(next.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

interface CalendarViewProps {
  onSelectProject: (projectId: string, initialTab?: string) => void;
  onBack?: () => void;
}

export const CalendarView: React.FC<CalendarViewProps> = ({ onSelectProject, onBack }) => {
  const { currentUser, canManageOrgCalendar } = useAuth();
  const [view, setView] = useState<'month' | 'week' | 'day'>('month');
  const [currentDate, setCurrentDate] = useState(new Date());
  const [showReminderModal, setShowReminderModal] = useState(false);
  const [showOrgEventModal, setShowOrgEventModal] = useState(false);
  const [orgEventForm, setOrgEventForm] = useState<OrgEventFormData>(() => ({
    title: '',
    eventType: 'HOLIDAY',
    startDate: getLocalTodayString(),
    endDate: getLocalTodayString(),
    description: '',
  }));
  const [orgEventError, setOrgEventError] = useState<string | null>(null);
  const [submittingOrgEvent, setSubmittingOrgEvent] = useState(false);
  const [deletingOrgEvent, setDeletingOrgEvent] = useState(false);
  const [readOnlyOrgEvent, setReadOnlyOrgEvent] = useState<CalendarEvent | null>(null);
  const [reminderForm, setReminderForm] = useState<ReminderFormData>(() => ({
    title: '',
    description: '',
    reminderDate: getLocalTodayString(),
    reminderTime: getDefaultReminderTime(),
  }));
  const [reminderFormError, setReminderFormError] = useState<string | null>(null);

  const { startIso, endIso } = useMemo(() => {
    const start = new Date(currentDate);
    const end = new Date(currentDate);

    if (view === 'month') {
      start.setDate(1);
      start.setHours(0, 0, 0, 0);
      end.setMonth(end.getMonth() + 1);
      end.setDate(0);
      end.setHours(23, 59, 59, 999);
    } else if (view === 'week') {
      const day = start.getDay();
      const diff = start.getDate() - day + (day === 0 ? -6 : 1); // Monday start
      start.setDate(diff);
      start.setHours(0, 0, 0, 0);
      end.setDate(start.getDate() + 6);
      end.setHours(23, 59, 59, 999);
    } else { // day view
      start.setHours(0, 0, 0, 0);
      end.setHours(23, 59, 59, 999);
    }

    return { startIso: start.toISOString(), endIso: end.toISOString() };
  }, [currentDate, view]);

  const {
    data: rawEvents = [],
    isLoading: loading,
    error: calendarError,
    refetch: fetchEvents,
  } = useCalendarEventsQuery(currentUser?.id, startIso, endIso);

  const events = (rawEvents || []) as CalendarEvent[];
  const [mutationError, setMutationError] = useState<string | null>(null);
  const error = mutationError || (calendarError ? (calendarError as Error).message : null);

  const handleEventClick = (event: CalendarEvent) => {
    const { extendedProps } = event;
    
    switch (extendedProps.type) {
      case 'task':
        if (extendedProps.projectId && extendedProps.taskId) {
          onSelectProject(extendedProps.projectId, 'tasks');
        }
        break;
      case 'milestone':
        if (extendedProps.projectId) {
          onSelectProject(extendedProps.projectId, 'milestones');
        }
        break;
      case 'approval':
        if (extendedProps.projectId) {
          onSelectProject(extendedProps.projectId, 'approvals');
        }
        break;
      case 'risk':
        if (extendedProps.projectId) {
          onSelectProject(extendedProps.projectId, 'risks');
        }
        break;
      case 'issue':
        if (extendedProps.projectId) {
          onSelectProject(extendedProps.projectId, 'issues');
        }
        break;
      case 'reminder':
        // Reminders are handled in modal
        break;
      case 'holiday':
      case 'org_event' as any: {
        const startKey = toUtcDateKey(event.start);
        const endKey = event.end ? toUtcDateKey(event.end) : startKey;
        if (canManageOrgCalendar) {
          setOrgEventForm({
            id: extendedProps.rawId || extendedProps.orgEventId || event.id.replace(/^holiday-/, ''),
            title: event.title,
            eventType: (extendedProps.eventType as any) || 'HOLIDAY',
            startDate: startKey,
            endDate: endKey,
            description: extendedProps.description || '',
          });
          setOrgEventError(null);
          setShowOrgEventModal(true);
        } else {
          setReadOnlyOrgEvent(event);
        }
        break;
      }
    }
  };

  const openCreateOrgEventModal = () => {
    const today = getLocalTodayString();
    setOrgEventForm({
      title: '',
      eventType: 'HOLIDAY',
      startDate: today,
      endDate: today,
      description: '',
    });
    setOrgEventError(null);
    setShowOrgEventModal(true);
  };

  const handleSaveOrgEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgEventForm.title.trim() || !orgEventForm.startDate || !orgEventForm.endDate) {
      setOrgEventError('Title, start date, and end date are required.');
      return;
    }
    if (orgEventForm.endDate < orgEventForm.startDate) {
      setOrgEventError('End date cannot be earlier than start date.');
      return;
    }
    if (submittingOrgEvent) return;

    setSubmittingOrgEvent(true);
    setOrgEventError(null);
    try {
      const isEdit = Boolean(orgEventForm.id);
      const url = isEdit
        ? `/api/calendar/company-events/${orgEventForm.id}`
        : '/api/calendar/company-events';
      const res = await apiFetch(url, {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: orgEventForm.title.trim(),
          eventType: orgEventForm.eventType,
          startDate: orgEventForm.startDate,
          endDate: orgEventForm.endDate,
          description: orgEventForm.description.trim() || null,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to save organization event');
      }

      setShowOrgEventModal(false);
      queryClient.invalidateQueries({ queryKey: ['calendar-events', currentUser?.id] });
    } catch (err: any) {
      setOrgEventError(err.message || 'Failed to save organization event');
    } finally {
      setSubmittingOrgEvent(false);
    }
  };

  const handleDeleteOrgEvent = async () => {
    if (!orgEventForm.id || deletingOrgEvent) return;
    if (!confirm(`Delete "${orgEventForm.title}" from the organization calendar?`)) return;

    setDeletingOrgEvent(true);
    setOrgEventError(null);
    try {
      const res = await apiFetch(`/api/calendar/company-events/${orgEventForm.id}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to delete organization event');
      }

      setShowOrgEventModal(false);
      queryClient.invalidateQueries({ queryKey: ['calendar-events', currentUser?.id] });
    } catch (err: any) {
      setOrgEventError(err.message || 'Failed to delete organization event');
    } finally {
      setDeletingOrgEvent(false);
    }
  };

  const [submittingReminder, setSubmittingReminder] = useState(false);
  const submittingReminderRef = useRef(false);

  const handleCreateReminder = async () => {
    if (!reminderForm.title.trim() || !reminderForm.reminderDate || !reminderForm.reminderTime) {
      setReminderFormError('Title, reminder date, and reminder time are required.');
      return;
    }

    const dateObj = new Date(`${reminderForm.reminderDate}T${reminderForm.reminderTime}`);
    if (isNaN(dateObj.getTime()) || dateObj.getTime() <= Date.now()) {
      setReminderFormError('Reminder date and time must be in the future');
      return;
    }
    setReminderFormError(null);

    if (submittingReminderRef.current || submittingReminder) return;
    submittingReminderRef.current = true;
    setSubmittingReminder(true);
    try {
      const isoUtc = dateObj.toISOString();
      const res = await apiFetch('/api/calendar/reminders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: reminderForm.title.trim(),
          description: reminderForm.description,
          remindAt: isoUtc,
          reminderDate: isoUtc,
        }),
      });
      
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to create reminder');
      }
      
      setShowReminderModal(false);
      setReminderForm({
        title: '',
        description: '',
        reminderDate: getLocalTodayString(),
        reminderTime: getDefaultReminderTime(),
      });
      setReminderFormError(null);
      queryClient.invalidateQueries({ queryKey: queryKeys.calendarToday(currentUser?.id) });
      queryClient.invalidateQueries({ queryKey: ['calendar-events', currentUser?.id] });
    } catch (err: any) {
      setReminderFormError(err.message || 'Error creating reminder');
    } finally {
      submittingReminderRef.current = false;
      setSubmittingReminder(false);
    }
  };

  const handleDeleteReminder = async (reminderId: string) => {
    if (!confirm('Are you sure you want to delete this reminder?')) return;
    
    try {
      const res = await apiFetch(`/api/calendar/reminders/${reminderId}`, {
        method: 'DELETE',
      });
      
      if (!res.ok) throw new Error('Failed to delete reminder');
      
      queryClient.invalidateQueries({ queryKey: queryKeys.calendarToday(currentUser?.id) });
      queryClient.invalidateQueries({ queryKey: ['calendar-events', currentUser?.id] });
    } catch (err: any) {
      setMutationError(err.message || 'Error deleting reminder');
    }
  };

  const handleCompleteReminder = async (reminderId: string) => {
    try {
      const res = await apiFetch(`/api/calendar/reminders/${reminderId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isCompleted: true }),
      });
      
      if (!res.ok) throw new Error('Failed to complete reminder');
      
      queryClient.invalidateQueries({ queryKey: queryKeys.calendarToday(currentUser?.id) });
      queryClient.invalidateQueries({ queryKey: ['calendar-events', currentUser?.id] });
    } catch (err: any) {
      setMutationError(err.message || 'Error completing reminder');
    }
  };

  const navigateDate = (direction: 'prev' | 'next' | 'today') => {
    const newDate = new Date(currentDate);
    
    if (direction === 'today') {
      setCurrentDate(new Date());
    } else if (direction === 'prev') {
      if (view === 'month') {
        newDate.setMonth(newDate.getMonth() - 1);
      } else if (view === 'week') {
        newDate.setDate(newDate.getDate() - 7);
      } else {
        newDate.setDate(newDate.getDate() - 1);
      }
      setCurrentDate(newDate);
    } else if (direction === 'next') {
      if (view === 'month') {
        newDate.setMonth(newDate.getMonth() + 1);
      } else if (view === 'week') {
        newDate.setDate(newDate.getDate() + 7);
      } else {
        newDate.setDate(newDate.getDate() + 1);
      }
      setCurrentDate(newDate);
    }
  };

  const getDateRangeText = () => {
    const start = new Date(currentDate);
    const end = new Date(currentDate);
    
    if (view === 'month') {
      return start.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    } else if (view === 'week') {
      const day = start.getDay();
      const diff = start.getDate() - day + (day === 0 ? -6 : 1);
      start.setDate(diff);
      end.setDate(start.getDate() + 6);
      
      if (start.getMonth() === end.getMonth()) {
        return `${start.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })} - ${end.toLocaleDateString('en-US', { day: 'numeric', year: 'numeric' })}`;
      } else {
        return `${start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} - ${end.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;
      }
    } else {
      return start.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
    }
  };

  const getDayCellBgClass = (dayEvents: CalendarEvent[], isToday: boolean) => {
    const orgEvents = dayEvents.filter(
      (e) => e.extendedProps.type === 'holiday' || e.extendedProps.type === ('org_event' as any)
    );
    if (orgEvents.length > 0) {
      const holiday = orgEvents.find(
        (e) => !e.extendedProps.eventType || e.extendedProps.eventType === 'HOLIDAY'
      );
      if (holiday) return 'bg-red-100/70';
      const nonWorking = orgEvents.find(
        (e) => e.extendedProps.eventType === 'NON_WORKING' || e.extendedProps.eventType === 'NON_WORKING_DAY'
      );
      if (nonWorking) return 'bg-amber-100/70';
      const companyEvent = orgEvents.find((e) => e.extendedProps.eventType === 'COMPANY_EVENT');
      if (companyEvent) return 'bg-blue-100/70';
      return 'bg-red-100/70';
    }
    return isToday ? 'bg-[#FBECE6]' : 'bg-white';
  };

  const getEventTypeColor = (type: string, eventType?: string) => {
    if (type === 'holiday' || type === 'org_event') {
      if (eventType === 'COMPANY_EVENT') return 'bg-blue-100 text-blue-800 border-blue-200';
      if (eventType === 'NON_WORKING' || eventType === 'NON_WORKING_DAY') {
        return 'bg-amber-100 text-amber-800 border-amber-200';
      }
      return 'bg-red-100 text-red-800 border-red-200';
    }
    switch (type) {
      case 'task': return 'bg-sky-100 text-sky-800 border-sky-200';
      case 'reminder': return 'bg-purple-100 text-purple-800 border-purple-200';
      default: return 'bg-gray-100 text-gray-800 border-gray-200';
    }
  };

  const getEventTypeLabel = (type: string, eventType?: string) => {
    if (type === 'holiday' || type === 'org_event') {
      if (eventType === 'COMPANY_EVENT') return 'Company Event';
      if (eventType === 'NON_WORKING' || eventType === 'NON_WORKING_DAY') return 'Non-Working Day';
      return 'Holiday';
    }
    switch (type) {
      case 'task': return 'Task';
      case 'reminder': return 'Reminder';
      default: return 'Event';
    }
  };

  const eventMatchesDayKey = (event: CalendarEvent, cellDay: Date): boolean => {
    const cellKey = toLocalDateKey(cellDay);
    const type = event.extendedProps.type;
    if (type === 'holiday' || type === ('org_event' as any)) {
      const startKey = toUtcDateKey(event.start);
      const endKey = event.end ? toUtcDateKey(event.end) : startKey;
      return cellKey >= startKey && cellKey <= endKey;
    }
    if (type === 'task') {
      return cellKey === toUtcDateKey(event.start);
    }
    if (type === 'reminder') {
      const rd = new Date(event.extendedProps.remindAt || event.start);
      return cellKey === toLocalDateKey(rd);
    }
    return cellKey === toLocalDateKey(new Date(event.start));
  };

  // Simple calendar grid for month view
  const renderMonthView = () => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const daysInMonth = lastDay.getDate();
    
    // Get day of week for first day (0 = Sunday, 1 = Monday, etc.)
    let firstDayOfWeek = firstDay.getDay();
    // Adjust to start on Monday
    if (firstDayOfWeek === 0) firstDayOfWeek = 6;
    else firstDayOfWeek -= 1;
    
    const weeks = [];
    let day = 1;
    
    for (let week = 0; week < 6; week++) {
      const days = [];
      
      for (let weekDay = 0; weekDay < 7; weekDay++) {
        if (week === 0 && weekDay < firstDayOfWeek) {
          // Empty days before first day of month
          const prevMonthDay = new Date(year, month, 0 - (firstDayOfWeek - weekDay - 1));
          days.push(
            <div key={`empty-${weekDay}`} className="h-20 sm:h-32 p-1 border border-[#E8E2D5] bg-[#FAF7F2]">
              <div className="text-[10px] sm:text-xs text-[#A8A195] text-right">
                {prevMonthDay.getDate()}
              </div>
            </div>
          );
        } else if (day > daysInMonth) {
          // Empty days after last day of month
          const nextMonthDay = new Date(year, month + 1, day - daysInMonth);
          days.push(
            <div key={`empty-end-${weekDay}`} className="h-20 sm:h-32 p-1 border border-[#E8E2D5] bg-[#FAF7F2]">
              <div className="text-[10px] sm:text-xs text-[#A8A195] text-right">
                {nextMonthDay.getDate()}
              </div>
            </div>
          );
          day++;
        } else {
          const currentDay = new Date(year, month, day);
          const dayEvents = events.filter(event => eventMatchesDayKey(event, currentDay));
          
          const isToday = currentDay.toDateString() === new Date().toDateString();
          
          days.push(
            <div 
              key={day} 
              className={`h-20 sm:h-32 p-1 sm:p-1.5 border border-[#E8E2D5] transition-colors ${getDayCellBgClass(dayEvents, isToday)}`}
            >
              <div className="flex justify-between items-center mb-0.5 sm:mb-1">
                <span className={`text-[9px] sm:text-xs font-semibold ${isToday ? 'text-[#C85A32]' : 'text-[#70675D]'}`}>
                  {currentDay.toLocaleDateString('en-US', { weekday: 'narrow' })}
                </span>
                <span className={`text-xs sm:text-sm font-bold ${isToday ? 'text-[#C85A32]' : 'text-[#231E1B]'}`}>
                  {day}
                </span>
              </div>
              
              <div className="space-y-0.5 sm:space-y-1 overflow-y-auto max-h-12 sm:max-h-24 no-scrollbar">
                {dayEvents.slice(0, 3).map((event) => (
                  <div
                    key={event.id}
                    onClick={() => handleEventClick(event)}
                    className={`text-[10px] sm:text-xs p-1 sm:p-1.5 rounded-md sm:rounded-lg border cursor-pointer transition-transform active:scale-95 hover:opacity-90 ${
                      getEventTypeColor(event.extendedProps.type, event.extendedProps.eventType)
                    }`}
                  >
                    <div className="font-semibold truncate leading-tight">{event.title}</div>
                    <div className="text-[9px] sm:text-[10px] opacity-75 truncate hidden sm:block">
                      {getEventTypeLabel(event.extendedProps.type, event.extendedProps.eventType)}
                      {event.extendedProps.projectName && ` • ${event.extendedProps.projectName}`}
                    </div>
                  </div>
                ))}
                {dayEvents.length > 3 && (
                  <div className="text-[9px] sm:text-xs font-medium text-[#70675D] px-0.5">
                    +{dayEvents.length - 3} more
                  </div>
                )}
              </div>
            </div>
          );
          day++;
        }
      }
      
      weeks.push(
        <div key={week} className="grid grid-cols-7 gap-0">
          {days}
        </div>
      );
      
      if (day > daysInMonth) break;
    }
    
    return weeks;
  };

  const renderWeekView = () => {
    const start = new Date(currentDate);
    const day = start.getDay();
    const diff = start.getDate() - day + (day === 0 ? -6 : 1);
    start.setDate(diff);
    
    const days = [];
    
    for (let i = 0; i < 7; i++) {
      const currentDay = new Date(start);
      currentDay.setDate(start.getDate() + i);
      
      const dayEvents = events.filter(event => eventMatchesDayKey(event, currentDay));
      
      const isToday = currentDay.toDateString() === new Date().toDateString();
      
      days.push(
        <div key={i} className={`min-w-[140px] sm:min-w-0 flex-1 border border-[#E8E2D5] transition-colors ${getDayCellBgClass(dayEvents, false)}`}>
          <div className={`p-2.5 sm:p-3 border-b border-[#E8E2D5] ${isToday ? 'bg-[#FBECE6]' : 'bg-[#FAF7F2]'}`}>
            <div className="text-[10px] sm:text-xs font-semibold text-[#70675D]">
              {currentDay.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase()}
            </div>
            <div className={`text-base sm:text-lg font-bold ${isToday ? 'text-[#C85A32]' : 'text-[#231E1B]'}`}>
              {currentDay.getDate()}
            </div>
            <div className="text-[10px] sm:text-xs text-[#70675D]">
              {currentDay.toLocaleDateString('en-US', { month: 'short' })}
            </div>
          </div>
          
          <div className="p-2 space-y-2 overflow-y-auto" style={{ height: 'min(calc(100dvh - 320px), 500px)', minHeight: '200px' }}>
            {dayEvents.length === 0 ? (
              <div className="text-center py-6 text-xs text-[#A8A195]">
                No events
              </div>
            ) : (
              dayEvents.map(event => (
                <div
                  key={event.id}
                  onClick={() => handleEventClick(event)}
                  className={`p-2 sm:p-3 rounded-xl border cursor-pointer transition-transform active:scale-95 hover:opacity-90 ${
                    getEventTypeColor(event.extendedProps.type, event.extendedProps.eventType)
                  }`}
                >
                  <div className="font-semibold text-xs sm:text-sm mb-0.5 leading-tight">{event.title}</div>
                  <div className="text-[10px] sm:text-xs opacity-75 mb-1.5">
                    {event.extendedProps.type === 'reminder'
                      ? new Date(event.extendedProps.remindAt || event.start).toLocaleString('en-US', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                          hour: 'numeric',
                          minute: '2-digit',
                        })
                      : getEventTypeLabel(event.extendedProps.type, event.extendedProps.eventType)}
                    {event.extendedProps.projectName && ` • ${event.extendedProps.projectName}`}
                  </div>
                  {event.extendedProps.type === 'reminder' && (
                    <div className="flex gap-1 pt-1">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCompleteReminder(event.extendedProps.reminderId);
                        }}
                        className="text-[10px] px-2 py-1 rounded-lg bg-white border border-green-200 text-green-700 hover:bg-green-50 font-medium active:scale-95"
                      >
                        <Check className="w-3 h-3 inline mr-0.5" />
                        Done
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteReminder(event.extendedProps.reminderId);
                        }}
                        className="text-[10px] px-2 py-1 rounded-lg bg-white border border-red-200 text-red-700 hover:bg-red-50 font-medium active:scale-95"
                      >
                        <Trash2 className="w-3 h-3 inline mr-0.5" />
                        Delete
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      );
    }
    
    return (
      <div className="flex border border-[#E8E2D5] rounded-2xl overflow-x-auto no-scrollbar">
        {days}
      </div>
    );
  };

  const renderDayView = () => {
    const currentDay = new Date(currentDate);
    const dayEvents = events.filter(event => eventMatchesDayKey(event, currentDay));
    const orgEvents = dayEvents.filter(
      e => e.extendedProps.type === 'holiday' || e.extendedProps.type === ('org_event' as any)
    );
    const timedEvents = dayEvents.filter(
      e => e.extendedProps.type !== 'holiday' && e.extendedProps.type !== ('org_event' as any)
    );

    const isToday = currentDay.toDateString() === new Date().toDateString();
    const hours = Array.from({ length: 24 }, (_, i) => i);

    return (
      <div className="border border-[#E8E2D5] rounded-2xl overflow-hidden bg-white">
        <div className={`p-4 border-b border-[#E8E2D5] ${isToday ? 'bg-[#FBECE6]' : 'bg-[#FAF7F2]'}`}>
          <div className="text-xs font-semibold text-[#70675D]">
            {currentDay.toLocaleDateString('en-US', { weekday: 'long' }).toUpperCase()}
          </div>
          <div className="text-xl sm:text-2xl font-bold font-serif text-[#231E1B]">
            {currentDay.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
          </div>
        </div>

        {/* Dedicated All-Day / Organization Events Banner */}
        {orgEvents.length > 0 && (
          <div className="p-3 sm:p-4 bg-[#FAF7F2]/80 border-b border-[#E8E2D5] space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#70675D]">
              All-Day / Organization Events
            </div>
            <div className="flex flex-wrap gap-2">
              {orgEvents.map((event) => (
                <button
                  key={event.id}
                  type="button"
                  onClick={() => handleEventClick(event)}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-semibold text-left cursor-pointer transition-transform active:scale-95 hover:opacity-90 ${
                    getEventTypeColor(event.extendedProps.type, event.extendedProps.eventType)
                  }`}
                >
                  <span>{event.title}</span>
                  <span className="ml-1.5 text-[10px] opacity-80">
                    ({getEventTypeLabel(event.extendedProps.type, event.extendedProps.eventType)})
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="divide-y divide-[#E8E2D5] overflow-y-auto" style={{ maxHeight: 'calc(100dvh - 280px)' }}>
          {hours.map(hour => {
            const hourEvents = timedEvents.filter(event => {
              if (event.extendedProps.type === 'task') {
                const createdTimestamp = event.extendedProps.createdAt || event.extendedProps.taskCreatedAt;
                const slotDate = new Date(createdTimestamp || event.start);
                return slotDate.getHours() === hour;
              }
              const reminderDate = new Date(event.extendedProps.remindAt || event.start);
              return reminderDate.getHours() === hour;
            });

            return (
              <div key={hour} className="flex min-h-14 sm:min-h-16">
                <div className="w-14 sm:w-16 p-2 sm:p-3 border-r border-[#E8E2D5] bg-[#FAF7F2] text-xs sm:text-sm font-medium text-[#70675D] shrink-0 text-center sm:text-left">
                  {hour === 0 ? '12 AM' : hour < 12 ? `${hour} AM` : hour === 12 ? '12 PM' : `${hour - 12} PM`}
                </div>
                <div className="flex-1 p-2 sm:p-3 space-y-1.5">
                  {hourEvents.map(event => {
                    const isTask = event.extendedProps.type === 'task';
                    const isReminder = event.extendedProps.type === 'reminder';
                    const taskTimeSource = event.extendedProps.createdAt || event.extendedProps.taskCreatedAt;
                    const taskTimeLabel = taskTimeSource
                      ? `Added ${new Date(taskTimeSource).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`
                      : 'Task';
                    const reminderTimeLabel = new Date(event.extendedProps.remindAt || event.start).toLocaleTimeString(
                      'en-US',
                      { hour: 'numeric', minute: '2-digit' }
                    );

                    return (
                      <div
                        key={event.id}
                        onClick={() => handleEventClick(event)}
                        className={`p-2.5 sm:p-3 rounded-xl border cursor-pointer transition-transform active:scale-95 hover:opacity-90 ${
                          getEventTypeColor(event.extendedProps.type, event.extendedProps.eventType)
                        }`}
                      >
                        <div className="font-semibold text-xs sm:text-sm mb-0.5">{event.title}</div>
                        <div className="text-[10px] sm:text-xs opacity-75">
                          {isReminder
                            ? reminderTimeLabel
                            : isTask
                              ? taskTimeLabel
                              : getEventTypeLabel(event.extendedProps.type, event.extendedProps.eventType)}
                          {event.extendedProps.projectName && ` • ${event.extendedProps.projectName}`}
                        </div>
                        {isReminder && (
                          <div className="flex gap-1 mt-2">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleCompleteReminder(event.extendedProps.reminderId);
                              }}
                              className="text-[10px] sm:text-xs px-2.5 py-1 rounded-lg bg-white border border-green-200 text-green-700 hover:bg-green-50 font-medium active:scale-95"
                            >
                              <Check className="w-3 h-3 inline mr-1" />
                              Done
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteReminder(event.extendedProps.reminderId);
                              }}
                              className="text-[10px] sm:text-xs px-2.5 py-1 rounded-lg bg-white border border-red-200 text-red-700 hover:bg-red-50 font-medium active:scale-95"
                            >
                              <Trash2 className="w-3 h-3 inline mr-1" />
                              Delete
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  if (loading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="p-4 rounded-2xl bg-white/70 border border-[#EAE3D5] animate-pulse space-y-2.5"
          >
            <div className="h-4 w-1/3 bg-[#E8E2D5] rounded-md" />
            <div className="h-3 w-3/4 bg-[#E8E2D5] rounded-md" />
            <div className="h-3 w-1/2 bg-[#E8E2D5] rounded-md" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-24">
      {/* Header — back + title + add on same row */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            onClick={() => {
              if (onBack) {
                onBack();
              } else {
                window.history.back();
              }
            }}
            className="p-2 rounded-xl border border-[#E8E2D5] hover:bg-[#FAF7F2] active:scale-95 text-[#70675D] hover:text-[#231E1B] transition-colors cursor-pointer min-h-[36px] min-w-[36px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center shrink-0"
            title="Back"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="font-display text-xl sm:text-2xl lg:text-3xl font-bold text-[#231E1B]">
              Calendar
            </h1>
            <p className="text-xs lg:text-sm text-[#70675D]">
              Project schedules, deadlines, and reminders
            </p>
          </div>
        </div>
        
        <div className="flex items-center gap-2 shrink-0">
          {canManageOrgCalendar && (
            <button
              onClick={openCreateOrgEventModal}
              className="shrink-0 px-3 py-2 sm:px-4 lg:py-2 rounded-xl border border-[#C85A32] bg-white hover:bg-[#FAF7F2] active:scale-95 text-[#C85A32] text-xs lg:text-sm font-semibold flex items-center justify-center gap-1.5 shadow-2xs transition-all cursor-pointer min-h-[36px] sm:min-h-[44px]"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">Add Holiday / Event</span>
              <span className="sm:hidden">Holiday</span>
            </button>
          )}
          <button
            onClick={() => setShowReminderModal(true)}
            className="shrink-0 px-3.5 py-2 sm:px-4 lg:py-2 rounded-xl bg-[#C85A32] hover:bg-[#A63C1E] active:scale-95 text-white text-xs lg:text-sm font-semibold flex items-center justify-center gap-1.5 shadow-xs transition-all cursor-pointer min-h-[36px] sm:min-h-[44px]"
          >
            <Plus className="w-4 h-4" />
            <span>Add Reminder</span>
          </button>
        </div>
      </div>

      {/* Calendar Controls */}
      <div className="bg-white border border-[#E8E2D5] rounded-2xl p-3.5 sm:p-4 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center justify-between sm:justify-start gap-1.5 sm:gap-2">
            <div className="flex items-center gap-1">
              <button
                onClick={() => navigateDate('prev')}
                className="px-3 py-2.5 rounded-xl border border-[#E8E2D5] hover:bg-[#FAF7F2] active:scale-95 text-xs font-semibold text-[#231E1B] cursor-pointer min-h-[44px] flex items-center justify-center"
              >
                ← Prev
              </button>
              
              <button
                onClick={() => navigateDate('today')}
                className="px-3 py-2.5 rounded-xl border border-[#E8E2D5] hover:bg-[#FAF7F2] active:scale-95 text-xs font-semibold text-[#231E1B] cursor-pointer min-h-[44px] flex items-center justify-center"
              >
                Today
              </button>
              
              <button
                onClick={() => navigateDate('next')}
                className="px-3 py-2.5 rounded-xl border border-[#E8E2D5] hover:bg-[#FAF7F2] active:scale-95 text-xs font-semibold text-[#231E1B] cursor-pointer min-h-[44px] flex items-center justify-center"
              >
                Next →
              </button>
            </div>
            
            <div className="text-sm sm:text-base font-bold font-serif text-[#231E1B] sm:ml-3 truncate">
              {getDateRangeText()}
            </div>
          </div>
          
          <div className="flex items-center gap-1 bg-[#FAF7F2] p-1 rounded-xl border border-[#E8E2D5]">
            {(['month', 'week', 'day'] as const).map((v) => (
              <button
                key={v}
                onClick={() => setView(v)}
                className={`flex-1 sm:flex-none px-3.5 py-2 rounded-lg text-xs font-semibold capitalize cursor-pointer transition-all active:scale-95 text-center min-h-[44px] flex items-center justify-center ${
                  view === v
                    ? 'bg-[#C85A32] text-white shadow-2xs'
                    : 'text-[#70675D] hover:text-[#231E1B]'
                }`}
              >
                {v}
              </button>
            ))}
          </div>
        </div>

        {/* Error state */}
        {error && (
          <div className="p-3.5 rounded-xl bg-[#FEE2E2] border border-[#FECACA] text-[#991B1B] text-xs flex items-center justify-between">
            <span>{error}</span>
            <button
              onClick={() => fetchEvents()}
              className="px-3 py-1 rounded-lg bg-white border border-[#F87171] text-xs font-semibold"
            >
              Retry
            </button>
          </div>
        )}

        {/* Legend */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar -mx-1 px-1 py-0.5">
          {[
            { label: 'My Tasks', dotClass: 'bg-sky-200' },
            { label: 'My Reminders', dotClass: 'bg-purple-200' },
            { label: 'Holidays', dotClass: 'bg-red-200' },
            { label: 'Company Events', dotClass: 'bg-blue-200' },
            { label: 'Non-Working Days', dotClass: 'bg-amber-200' },
          ].map((item) => (
            <div key={item.label} className="flex items-center gap-1.5 shrink-0 bg-[#FAF7F2] px-2 py-1 rounded-lg border border-[#EDE7DC]">
              <div className={`w-2.5 h-2.5 rounded-full ${item.dotClass}`} />
              <span className="text-[11px] font-medium text-[#70675D]">{item.label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Calendar View */}
      <div className="bg-white border border-[#E8E2D5] rounded-2xl overflow-hidden shadow-2xs">
        {view === 'month' && (
          <>
            {/* Weekday headers */}
            <div className="grid grid-cols-7 gap-0 border-b border-[#E8E2D5]">
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => (
                <div key={day} className="py-2 text-center text-[10px] sm:text-xs font-bold text-[#70675D] bg-[#FAF7F2]">
                  {day}
                </div>
              ))}
            </div>
            
            {/* Month grid */}
            <div className="divide-y divide-[#E8E2D5]">
              {renderMonthView()}
            </div>
          </>
        )}
        
        {view === 'week' && renderWeekView()}
        {view === 'day' && renderDayView()}
      </div>

      {/* Event Type Summary */}
      <div className="bg-white border border-[#E8E2D5] rounded-2xl p-4">
        <h3 className="font-serif text-base sm:text-lg font-bold text-[#231E1B] mb-3">Event Summary</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
          {[
            {
              label: 'My Tasks',
              count: events.filter((e) => e.extendedProps.type === 'task').length,
              dotClass: 'bg-sky-200',
            },
            {
              label: 'My Reminders',
              count: events.filter((e) => e.extendedProps.type === 'reminder').length,
              dotClass: 'bg-purple-200',
            },
            {
              label: 'Holidays & Org Events',
              count: events.filter(
                (e) => e.extendedProps.type === 'holiday' || e.extendedProps.type === ('org_event' as any)
              ).length,
              dotClass: 'bg-red-200',
            },
          ].map((item) => (
            <div key={item.label} className="p-3 rounded-xl border border-[#E8E2D5] bg-[#FAF7F2]/60">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-semibold text-[#70675D]">{item.label}</span>
                <div className={`w-2.5 h-2.5 rounded-full ${item.dotClass}`} />
              </div>
              <div className="text-xl sm:text-2xl font-bold font-serif text-[#231E1B]">{item.count}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Reminder Modal / Bottom Sheet */}
      {showReminderModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl border-t sm:border border-[#EAE3D5] space-y-4 max-h-[92vh] overflow-y-auto animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200">
            <div className="w-12 h-1.5 bg-[#DDD6C8] rounded-full mx-auto sm:hidden" />
            
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-base sm:text-lg font-bold text-[#231E1B]">Add Personal Reminder</h3>
              <button
                onClick={() => setShowReminderModal(false)}
                className="p-1.5 rounded-xl hover:bg-[#FAF7F2] active:scale-95 text-[#70675D] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <div className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#70675D] mb-1">
                  Title *
                </label>
                <input
                  type="text"
                  value={reminderForm.title}
                  onChange={(e) => setReminderForm({ ...reminderForm, title: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8E2D5] text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#C85A32] focus:border-transparent min-h-[44px]"
                  placeholder="e.g., Follow up with team"
                />
              </div>
              
              <div>
                <label className="block text-xs font-semibold text-[#70675D] mb-1">
                  Description
                </label>
                <textarea
                  value={reminderForm.description}
                  onChange={(e) => setReminderForm({ ...reminderForm, description: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8E2D5] text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#C85A32] focus:border-transparent"
                  placeholder="Optional details..."
                  rows={3}
                />
              </div>
              
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#70675D] mb-1">
                    Reminder Date *
                  </label>
                  <input
                    type="date"
                    required
                    min={getLocalTodayString()}
                    value={reminderForm.reminderDate}
                    onChange={(e) => {
                      setReminderForm({ ...reminderForm, reminderDate: e.target.value });
                      setReminderFormError(null);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8E2D5] text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#C85A32] focus:border-transparent min-h-[44px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#70675D] mb-1">
                    Reminder Time *
                  </label>
                  <input
                    type="time"
                    required
                    value={reminderForm.reminderTime}
                    onChange={(e) => {
                      setReminderForm({ ...reminderForm, reminderTime: e.target.value });
                      setReminderFormError(null);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8E2D5] text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#C85A32] focus:border-transparent min-h-[44px]"
                  />
                </div>
              </div>

              {reminderFormError && (
                <div className="p-2.5 rounded-xl bg-[#FDF2F2] border border-[#F8D7D7] text-xs text-[#991B1B]">
                  {reminderFormError}
                </div>
              )}
            </div>
            
            <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowReminderModal(false)}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-[#E8E2D5] hover:bg-[#FAF7F2] active:scale-95 text-xs font-semibold text-[#70675D] cursor-pointer min-h-[44px]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCreateReminder}
                disabled={!reminderForm.title.trim() || !reminderForm.reminderDate || !reminderForm.reminderTime || submittingReminder}
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#C85A32] hover:bg-[#A63C1E] active:scale-95 text-white text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer min-h-[44px] shadow-xs"
              >
                {submittingReminder ? 'Adding...' : 'Add Reminder'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CEO & HR Organization Holiday / Event Modal */}
      {showOrgEventModal && canManageOrgCalendar && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl border-t sm:border border-[#EAE3D5] space-y-4 max-h-[92vh] overflow-y-auto animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200">
            <div className="w-12 h-1.5 bg-[#DDD6C8] rounded-full mx-auto sm:hidden" />

            <div className="flex items-center justify-between">
              <h3 className="font-serif text-base sm:text-lg font-bold text-[#231E1B]">
                {orgEventForm.id ? 'Edit Holiday / Org Event' : 'Add Holiday / Org Event'}
              </h3>
              <button
                type="button"
                onClick={() => setShowOrgEventModal(false)}
                className="p-1.5 rounded-xl hover:bg-[#FAF7F2] active:scale-95 text-[#70675D] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {orgEventError && (
              <div className="p-2.5 rounded-xl bg-[#FDF2F2] border border-[#F8D7D7] text-xs text-[#991B1B]">
                {orgEventError}
              </div>
            )}

            <form onSubmit={handleSaveOrgEvent} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#70675D] mb-1">
                  Title <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={orgEventForm.title}
                  onChange={(e) => setOrgEventForm({ ...orgEventForm, title: e.target.value })}
                  placeholder="e.g., Diwali Holiday or Annual All-Hands"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8E2D5] text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#C85A32] focus:border-transparent min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#70675D] mb-1">
                  Type <span className="text-red-500">*</span>
                </label>
                <select
                  value={orgEventForm.eventType}
                  onChange={(e) =>
                    setOrgEventForm({ ...orgEventForm, eventType: e.target.value as OrgEventFormData['eventType'] })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8E2D5] bg-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#C85A32] focus:border-transparent min-h-[44px]"
                >
                  <option value="HOLIDAY">Holiday</option>
                  <option value="COMPANY_EVENT">Company Event</option>
                  <option value="NON_WORKING">Non-Working Day</option>
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#70675D] mb-1">
                    Start Date <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={orgEventForm.startDate}
                    onChange={(e) => {
                      const nextStart = e.target.value;
                      setOrgEventForm((prev) => ({
                        ...prev,
                        startDate: nextStart,
                        endDate: prev.endDate && prev.endDate < nextStart ? nextStart : prev.endDate,
                      }));
                      setOrgEventError(null);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8E2D5] text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#C85A32] focus:border-transparent min-h-[44px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#70675D] mb-1">
                    End Date <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    min={orgEventForm.startDate || undefined}
                    value={orgEventForm.endDate}
                    onChange={(e) => {
                      setOrgEventForm({ ...orgEventForm, endDate: e.target.value });
                      setOrgEventError(null);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8E2D5] text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#C85A32] focus:border-transparent min-h-[44px]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#70675D] mb-1">Description</label>
                <textarea
                  maxLength={500}
                  rows={3}
                  value={orgEventForm.description}
                  onChange={(e) => setOrgEventForm({ ...orgEventForm, description: e.target.value })}
                  placeholder="Optional details or notes for the organization..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8E2D5] text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#C85A32] focus:border-transparent"
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2 pt-2">
                <div>
                  {orgEventForm.id && (
                    <button
                      type="button"
                      onClick={handleDeleteOrgEvent}
                      disabled={deletingOrgEvent || submittingOrgEvent}
                      className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-[#FECACA] bg-[#FDF2F2] hover:bg-[#FEE2E2] text-xs font-semibold text-[#991B1B] cursor-pointer min-h-[44px] flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      {deletingOrgEvent ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                      <span>Delete</span>
                    </button>
                  )}
                </div>

                <div className="flex flex-col-reverse sm:flex-row gap-2">
                  <button
                    type="button"
                    onClick={() => setShowOrgEventModal(false)}
                    className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-[#E8E2D5] hover:bg-[#FAF7F2] active:scale-95 text-xs font-semibold text-[#70675D] cursor-pointer min-h-[44px]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submittingOrgEvent || deletingOrgEvent}
                    className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#C85A32] hover:bg-[#A63C1E] active:scale-95 text-white text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer min-h-[44px] shadow-xs flex items-center justify-center gap-1.5"
                  >
                    {submittingOrgEvent && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{orgEventForm.id ? 'Save Changes' : 'Save Event'}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Read-Only Organization Event Modal (Non-CEO/HR Users) */}
      {readOnlyOrgEvent && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200"
          onClick={() => setReadOnlyOrgEvent(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl border-t sm:border border-[#EAE3D5] space-y-4 animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-1.5 bg-[#DDD6C8] rounded-full mx-auto sm:hidden" />

            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1.5">
                <span
                  className={`inline-block text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${
                    getEventTypeColor(readOnlyOrgEvent.extendedProps.type, readOnlyOrgEvent.extendedProps.eventType)
                  }`}
                >
                  {getEventTypeLabel(readOnlyOrgEvent.extendedProps.type, readOnlyOrgEvent.extendedProps.eventType)}
                </span>
                <h3 className="font-serif text-lg font-bold text-[#231E1B]">{readOnlyOrgEvent.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setReadOnlyOrgEvent(null)}
                className="p-1.5 rounded-xl hover:bg-[#FAF7F2] text-[#70675D] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-[#FAF7F2] border border-[#E8E2D5] text-xs text-[#5A524A] space-y-1">
              <div className="font-semibold text-[#231E1B]">Schedule</div>
              <div>
                {toUtcDateKey(readOnlyOrgEvent.start)}
                {readOnlyOrgEvent.end && toUtcDateKey(readOnlyOrgEvent.end) !== toUtcDateKey(readOnlyOrgEvent.start)
                  ? ` to ${toUtcDateKey(readOnlyOrgEvent.end)}`
                  : ''}
              </div>
            </div>

            {readOnlyOrgEvent.extendedProps.description && (
              <p className="text-xs text-[#5A524A] leading-relaxed whitespace-pre-wrap">
                {readOnlyOrgEvent.extendedProps.description}
              </p>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setReadOnlyOrgEvent(null)}
                className="px-4 py-2 rounded-xl bg-[#F5F1E8] hover:bg-[#EAE4D6] text-xs font-semibold text-[#231E1B] cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};