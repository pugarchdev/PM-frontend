import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  PhoneOff,
  RefreshCw,
} from 'lucide-react';
import {
  AttendanceStatus,
  AttendanceSummaryDTO,
  DailyAttendanceRecordDTO,
  DailyAttendanceResponseDTO,
  ThirtyDayAttendanceResponseDTO,
  fetch30DayAttendance,
  fetchDailyAttendance,
  getLocalTodayYYYYMMDD,
  shiftCalendarDate,
} from '../services/attendanceService.ts';

interface AttendanceTabPanelProps {
  rawMobile?: string | null;
}

type AttendanceMode = 'daily' | '30day';
type StatusFilter = 'ALL' | 'PRESENT' | 'HALF_DAY' | 'PAID_LEAVE' | 'ABSENT' | 'OFF_HOLIDAY';

function formatFullDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  if (Number.isNaN(dt.getTime())) return dateStr;
  return dt.toLocaleDateString('en-GB', {
    weekday: 'long',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatShortDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  if (Number.isNaN(dt.getTime())) return dateStr;
  return dt.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function getAttendanceStatusBadge(status: AttendanceStatus): {
  label: string;
  classes: string;
} {
  switch (status) {
    case 'PRESENT':
      return {
        label: 'Present',
        classes: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      };
    case 'HALF_DAY':
      return {
        label: 'Half Day',
        classes: 'bg-amber-50 text-amber-700 border-amber-200',
      };
    case 'PAID_LEAVE':
      return {
        label: 'Paid Leave',
        classes: 'bg-accent-soft text-accent border-line',
      };
    case 'ABSENT':
      return {
        label: 'Absent',
        classes: 'bg-red-50 text-red-700 border-red-200',
      };
    case 'WEEKLY_OFF':
      return {
        label: 'Weekly Off',
        classes: 'bg-slate-100 text-slate-600 border-slate-200',
      };
    case 'HOLIDAY':
      return {
        label: 'Holiday',
        classes: 'bg-slate-100 text-slate-700 border-slate-200',
      };
  }
}

function hasAnySummaryValue(summary?: AttendanceSummaryDTO | null): boolean {
  if (!summary) return false;
  return Object.values(summary).some((v) => v !== null && v !== undefined);
}

export const AttendanceTabPanel: React.FC<AttendanceTabPanelProps> = ({ rawMobile }) => {
  const today = getLocalTodayYYYYMMDD();
  const [mode, setMode] = useState<AttendanceMode>('daily');

  // Per-day state
  const [selectedDate, setSelectedDate] = useState<string>(today);
  const [dailyData, setDailyData] = useState<DailyAttendanceResponseDTO | null>(null);
  const [dailyLoading, setDailyLoading] = useState<boolean>(true);
  const [dailyError, setDailyError] = useState<string | null>(null);
  const [dailyReloadKey, setDailyReloadKey] = useState<number>(0);

  // 30-day state
  const [endDate, setEndDate] = useState<string>(today);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [thirtyDayData, setThirtyDayData] = useState<ThirtyDayAttendanceResponseDTO | null>(null);
  const [thirtyDayLoading, setThirtyDayLoading] = useState<boolean>(false);
  const [thirtyDayError, setThirtyDayError] = useState<string | null>(null);
  const [thirtyDayReloadKey, setThirtyDayReloadKey] = useState<number>(0);

  // Load Per-Day with AbortController
  useEffect(() => {
    if (mode !== 'daily') return;
    const controller = new AbortController();
    setDailyLoading(true);
    setDailyError(null);

    fetchDailyAttendance({
      rawMobile,
      date: selectedDate,
      signal: controller.signal,
    })
      .then((res) => {
        if (!controller.signal.aborted) {
          setDailyData(res);
          setDailyLoading(false);
        }
      })
      .catch((err: any) => {
        if (err?.name === 'AbortError' || controller.signal.aborted) return;
        setDailyError(err?.message || 'Failed to load daily attendance.');
        setDailyLoading(false);
      });

    return () => controller.abort();
  }, [mode, rawMobile, selectedDate, dailyReloadKey]);

  // Load 30-Day with AbortController
  useEffect(() => {
    if (mode !== '30day') return;
    const controller = new AbortController();
    setThirtyDayLoading(true);
    setThirtyDayError(null);

    fetch30DayAttendance({
      rawMobile,
      endDate,
      signal: controller.signal,
    })
      .then((res) => {
        if (!controller.signal.aborted) {
          setThirtyDayData(res);
          setThirtyDayLoading(false);
        }
      })
      .catch((err: any) => {
        if (err?.name === 'AbortError' || controller.signal.aborted) return;
        setThirtyDayError(err?.message || 'Failed to load 30-day attendance.');
        setThirtyDayLoading(false);
      });

    return () => controller.abort();
  }, [mode, rawMobile, endDate, thirtyDayReloadKey]);

  const activeMeta = mode === 'daily' ? dailyData : thirtyDayData;

  const filteredRecords = useMemo(() => {
    const recs = thirtyDayData?.records || [];
    if (statusFilter === 'ALL') return recs;
    if (statusFilter === 'OFF_HOLIDAY') {
      return recs.filter((r) => r.status === 'WEEKLY_OFF' || r.status === 'HOLIDAY');
    }
    return recs.filter((r) => r.status === statusFilter);
  }, [thirtyDayData, statusFilter]);

  const showCheckInCol = useMemo(
    () => filteredRecords.some((r) => r.checkIn !== null && r.checkIn !== undefined && r.checkIn !== ''),
    [filteredRecords]
  );
  const showCheckOutCol = useMemo(
    () => filteredRecords.some((r) => r.checkOut !== null && r.checkOut !== undefined && r.checkOut !== ''),
    [filteredRecords]
  );
  const showWorkHoursCol = useMemo(
    () => filteredRecords.some((r) => r.workHours !== null && r.workHours !== undefined && r.workHours !== ''),
    [filteredRecords]
  );
  const showOtCol = useMemo(
    () => filteredRecords.some((r) => r.otHours !== null && r.otHours !== undefined),
    [filteredRecords]
  );

  const handleOpenDayFromLog = (rec: DailyAttendanceRecordDTO) => {
    setSelectedDate(rec.date);
    setMode('daily');
  };

  return (
    <div className="space-y-4">
      {/* Top Unified Control Bar */}
      <div className="crest-surface p-4 rounded-xl flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        {/* Segmented Mode Switcher */}
        <div className="inline-flex items-center p-1 rounded-xl bg-surface-subtle border border-line w-full sm:w-fit">
          <button
            type="button"
            onClick={() => setMode('daily')}
            className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
              mode === 'daily'
                ? 'bg-accent-soft text-ink border border-[#A8245B]/50'
                : 'text-muted hover:text-ink border border-transparent'
            }`}
          >
            <Calendar className="w-3.5 h-3.5 text-accent" />
            <span>Per Day</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('30day')}
            className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
              mode === '30day'
                ? 'bg-accent-soft text-ink border border-[#A8245B]/50'
                : 'text-muted hover:text-ink border border-transparent'
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5 text-accent" />
            <span>Last 30 Days</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2.5">
          {activeMeta?.mobileLinked && activeMeta.maskedMobile && (
            <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-surface-subtle border border-line text-muted tabular-nums">
              Mobile: {activeMeta.maskedMobile}
            </span>
          )}
          {activeMeta?.isMockData && (
            <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
              Sample Data &bull; Pending Attendance API
            </span>
          )}

          {mode === 'daily' && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedDate((d) => shiftCalendarDate(d, -1))}
                className="p-2 rounded-lg bg-surface-subtle hover:bg-surface-hover text-ink border border-line cursor-pointer"
                aria-label="Previous day"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => {
                  if (e.target.value) setSelectedDate(e.target.value);
                }}
                aria-label="Select attendance date"
                className="px-3 py-1.5 rounded-lg bg-surface-subtle border border-line text-xs sm:text-sm font-medium text-ink focus:outline-hidden focus:border-brand"
              />
              <button
                type="button"
                onClick={() => setSelectedDate((d) => shiftCalendarDate(d, 1))}
                className="p-2 rounded-lg bg-surface-subtle hover:bg-surface-hover text-ink border border-line cursor-pointer"
                aria-label="Next day"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={selectedDate === today}
                onClick={() => setSelectedDate(today)}
                className="crest-btn-primary px-3 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                Today
              </button>
            </div>
          )}
        </div>
      </div>

      {/* MODE 1: PER DAY VIEW */}
      {mode === 'daily' && (
        <div className="space-y-4">

          {/* Content */}
          {dailyLoading ? (
            <div className="space-y-3 animate-pulse">
              <div className="h-24 rounded-xl bg-surface border border-line" />
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="h-20 rounded-xl bg-surface border border-line" />
                ))}
              </div>
            </div>
          ) : dailyError ? (
            <div className="p-6 rounded-xl bg-surface border border-line text-center space-y-3">
              <AlertCircle className="w-8 h-8 text-red-600 mx-auto" />
              <p className="text-sm font-medium text-ink">{dailyError}</p>
              <button
                type="button"
                onClick={() => setDailyReloadKey((k) => k + 1)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-brand text-white hover:bg-brand-hover cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Retry
              </button>
            </div>
          ) : dailyData && !dailyData.mobileLinked ? (
            <div className="p-6 rounded-xl bg-surface border border-line flex items-start gap-3">
              <PhoneOff className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-ink">Mobile Number Not Linked</p>
                <p className="text-xs sm:text-sm text-muted">
                  {dailyData.message ||
                    'No mobile number is linked to your profile. Contact admin to update your contact number.'}
                </p>
              </div>
            </div>
          ) : !dailyData?.record ? (
            <div className="p-8 rounded-xl bg-surface border border-line text-center space-y-2">
              <Calendar className="w-8 h-8 text-muted mx-auto" />
              <p className="text-sm font-semibold text-ink">
                No attendance record available for {formatFullDate(selectedDate)}.
              </p>
              <p className="text-xs text-muted">
                Select another date or switch to Last 30 Days to review recent history.
              </p>
            </div>
          ) : (
            (() => {
              const rec = dailyData.record;
              const badge = getAttendanceStatusBadge(rec.status);
              const detailCards = [
                rec.checkIn ? { label: 'Check-In', value: rec.checkIn, icon: Clock } : null,
                rec.checkOut ? { label: 'Check-Out', value: rec.checkOut, icon: Clock } : null,
                rec.workHours ? { label: 'Working Hours', value: rec.workHours, icon: Clock } : null,
                rec.otHours !== null && rec.otHours !== undefined
                  ? { label: 'OT Hours', value: `${rec.otHours} hrs`, icon: Clock }
                  : null,
                rec.shift ? { label: 'Shift', value: rec.shift, icon: Calendar } : null,
                rec.location ? { label: 'Location', value: rec.location, icon: MapPin } : null,
              ].filter((c): c is NonNullable<typeof c> => c !== null);

              return (
                <div className="crest-surface rounded-xl p-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  {/* Left: Status Hero + Check-in / Check-out Timeline */}
                  <div className="lg:col-span-5 space-y-4 lg:border-r lg:border-line lg:pr-6">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-base sm:text-lg font-bold text-ink">
                          {formatFullDate(rec.date)}
                        </h3>
                        <p className="text-xs text-muted mt-0.5">Read-only attendance record</p>
                      </div>
                      <span
                        className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold border shrink-0 ${badge.classes}`}
                      >
                        {badge.label}
                      </span>
                    </div>

                    {(rec.checkIn || rec.checkOut) && (
                      <div className="p-3.5 rounded-xl bg-surface-subtle border border-line space-y-3">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                          Shift Timeline
                        </div>
                        <div className="space-y-2.5 pl-3 border-l border-line">
                          {rec.checkIn && (
                            <div className="relative pl-3">
                              <span className="absolute -left-[16.5px] top-1.5 w-2 h-2 rounded-full bg-emerald-400" />
                              <div className="text-[11px] text-muted">Check-In</div>
                              <div className="text-sm font-bold text-ink tabular-nums">{rec.checkIn}</div>
                            </div>
                          )}
                          {rec.checkOut && (
                            <div className="relative pl-3">
                              <span className="absolute -left-[16.5px] top-1.5 w-2 h-2 rounded-full bg-[#D49446]" />
                              <div className="text-[11px] text-muted">Check-Out</div>
                              <div className="text-sm font-bold text-ink tabular-nums">{rec.checkOut}</div>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {rec.remarks && (
                      <div className="p-3 rounded-xl bg-surface-subtle/70 border border-line text-xs text-muted">
                        <strong className="text-ink">Remarks:</strong> {rec.remarks}
                      </div>
                    )}
                  </div>

                  {/* Right: Conditional Metrics Grid */}
                  <div className="lg:col-span-7">
                    {detailCards.length > 0 ? (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        {detailCards.map((card) => {
                          const Icon = card.icon;
                          return (
                            <div
                              key={card.label}
                              className="p-3.5 rounded-xl bg-surface-subtle border border-line space-y-1"
                            >
                              <div className="text-[11px] font-semibold uppercase tracking-wide text-muted flex items-center gap-1.5">
                                <Icon className="w-3.5 h-3.5 text-accent shrink-0" />
                                <span>{card.label}</span>
                              </div>
                              <div className="text-sm sm:text-base font-bold text-ink tabular-nums">
                                {card.value}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="p-6 rounded-xl bg-surface-subtle/50 border border-line text-center text-xs text-muted">
                        No additional time metrics recorded for this date.
                      </div>
                    )}
                  </div>
                </div>
              );
            })()
          )}
        </div>
      )}

      {/* MODE 2: LAST 30 DAYS VIEW */}
      {mode === '30day' && (
        <div className="space-y-4">
          {/* Toolbar */}
          <div className="p-3.5 sm:p-4 rounded-xl bg-surface border border-line flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 flex-wrap">
              {thirtyDayData && (
                <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-semibold bg-surface-subtle border border-line text-ink tabular-nums">
                  {formatShortDate(thirtyDayData.startDate)} &ndash;{' '}
                  {formatShortDate(thirtyDayData.endDate)}
                </span>
              )}

              <div className="flex items-center gap-2">
                <label
                  htmlFor="attendance-end-date"
                  className="text-xs font-semibold text-ink whitespace-nowrap"
                >
                  Ending On:
                </label>
                <input
                  id="attendance-end-date"
                  type="date"
                  max={today}
                  value={endDate}
                  onChange={(e) => {
                    if (e.target.value) setEndDate(e.target.value);
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-surface-subtle border border-line text-xs sm:text-sm font-medium text-ink focus:outline-hidden focus:border-accent min-h-[36px]"
                />
              </div>

              <button
                type="button"
                disabled={endDate === today}
                onClick={() => setEndDate(today)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-surface-subtle hover:bg-surface-hover text-ink border border-line disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer min-h-[36px]"
              >
                Last 30 Days
              </button>
            </div>

            {thirtyDayData && thirtyDayData.records.length > 0 && (
              <div className="flex items-center gap-2">
                <label
                  htmlFor="attendance-status-filter"
                  className="text-xs font-semibold text-ink whitespace-nowrap"
                >
                  Status:
                </label>
                <select
                  id="attendance-status-filter"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                  className="px-3 py-1.5 rounded-lg bg-surface-subtle border border-line text-xs sm:text-sm font-medium text-ink focus:outline-hidden focus:border-accent min-h-[36px] flex-1 sm:flex-none"
                >
                  <option value="ALL">All</option>
                  <option value="PRESENT">Present</option>
                  <option value="HALF_DAY">Half Day</option>
                  <option value="PAID_LEAVE">Paid Leave</option>
                  <option value="ABSENT">Absent</option>
                  <option value="OFF_HOLIDAY">Off &amp; Holiday</option>
                </select>
              </div>
            )}
          </div>

          {thirtyDayLoading ? (
            <div className="space-y-3 animate-pulse">
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
                {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                  <div key={n} className="h-16 rounded-xl bg-surface border border-line" />
                ))}
              </div>
              <div className="h-48 rounded-xl bg-surface border border-line" />
            </div>
          ) : thirtyDayError ? (
            <div className="p-6 rounded-xl bg-surface border border-line text-center space-y-3">
              <AlertCircle className="w-8 h-8 text-red-600 mx-auto" />
              <p className="text-sm font-medium text-ink">{thirtyDayError}</p>
              <button
                type="button"
                onClick={() => setThirtyDayReloadKey((k) => k + 1)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-brand text-white hover:bg-brand-hover cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Retry
              </button>
            </div>
          ) : thirtyDayData && !thirtyDayData.mobileLinked ? (
            <div className="p-6 rounded-xl bg-surface border border-line flex items-start gap-3">
              <PhoneOff className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-ink">Mobile Number Not Linked</p>
                <p className="text-xs sm:text-sm text-muted">
                  {thirtyDayData.message ||
                    'No mobile number is linked to your profile. Contact admin to update your contact number.'}
                </p>
              </div>
            </div>
          ) : !hasAnySummaryValue(thirtyDayData?.summary) &&
            (thirtyDayData?.records.length || 0) === 0 ? (
            <div className="p-8 rounded-xl bg-surface border border-line text-center space-y-2">
              <CalendarDays className="w-8 h-8 text-muted mx-auto" />
              <p className="text-sm font-semibold text-ink">
                No attendance records available for this 30-day period.
              </p>
            </div>
          ) : (
            <>
              {/* Conditional 7-Metric Reconciliation Strip */}
              {hasAnySummaryValue(thirtyDayData?.summary) && thirtyDayData?.summary && (
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
                  {[
                    { label: 'Calendar Days', val: thirtyDayData.summary.calendarDays },
                    { label: 'Present Days', val: thirtyDayData.summary.presentDays },
                    { label: 'Paid Leaves', val: thirtyDayData.summary.paidLeaves },
                    { label: 'Weekly Offs', val: thirtyDayData.summary.weeklyOffs },
                    { label: 'Holidays', val: thirtyDayData.summary.holidays },
                    {
                      label: 'OT Hours',
                      val:
                        thirtyDayData.summary.otHours !== null
                          ? `${thirtyDayData.summary.otHours} hrs`
                          : null,
                    },
                    { label: 'Payable Days', val: thirtyDayData.summary.payableDays },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="crest-surface p-3 rounded-xl space-y-1"
                    >
                      <div className="text-[10px] font-bold uppercase tracking-wider text-muted">
                        {item.label}
                      </div>
                      <div className="text-base font-bold text-ink tabular-nums">
                        {item.val !== null && item.val !== undefined ? item.val : '—'}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Conditional 30-Day Log */}
              {thirtyDayData && thirtyDayData.records.length > 0 && (
                filteredRecords.length === 0 ? (
                  <div className="crest-surface p-6 rounded-xl text-center text-xs sm:text-sm text-muted">
                    No days match the selected status filter.
                  </div>
                ) : (
                  <>
                    {/* Desktop Table (md+) */}
                    <div className="hidden md:block crest-surface rounded-xl overflow-hidden">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="crest-table-header">
                            <th className="py-3 px-4">Date</th>
                            <th className="py-3 px-4">Day</th>
                            <th className="py-3 px-4">Status</th>
                            {showCheckInCol && <th className="py-3 px-4">Check-In</th>}
                            {showCheckOutCol && <th className="py-3 px-4">Check-Out</th>}
                            {showWorkHoursCol && <th className="py-3 px-4">Work Hours</th>}
                            {showOtCol && <th className="py-3 px-4 text-right">OT</th>}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line text-sm">
                          {filteredRecords.map((rec) => {
                            const badge = getAttendanceStatusBadge(rec.status);
                            return (
                              <tr
                                key={rec.date}
                                onClick={() => handleOpenDayFromLog(rec)}
                                className="hover:bg-surface-hover/60 transition-colors cursor-pointer"
                                title="Click to view day details"
                              >
                                <td className="py-3 px-4 font-semibold text-ink tabular-nums">
                                  {formatShortDate(rec.date)}
                                </td>
                                <td className="py-3 px-4 text-muted">{rec.dayLabel}</td>
                                <td className="py-3 px-4">
                                  <span
                                    className={`inline-flex items-center px-2.5 py-0.5 rounded-lg text-xs font-semibold border ${badge.classes}`}
                                  >
                                    {badge.label}
                                  </span>
                                </td>
                                {showCheckInCol && (
                                  <td className="py-3 px-4 text-ink tabular-nums">
                                    {rec.checkIn || '—'}
                                  </td>
                                )}
                                {showCheckOutCol && (
                                  <td className="py-3 px-4 text-ink tabular-nums">
                                    {rec.checkOut || '—'}
                                  </td>
                                )}
                                {showWorkHoursCol && (
                                  <td className="py-3 px-4 text-ink tabular-nums">
                                    {rec.workHours || '—'}
                                  </td>
                                )}
                                {showOtCol && (
                                  <td className="py-3 px-4 text-right text-ink tabular-nums">
                                    {rec.otHours !== null && rec.otHours !== undefined
                                      ? `${rec.otHours} hrs`
                                      : '—'}
                                  </td>
                                )}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile Stacked Cards (< md) */}
                    <div className="md:hidden space-y-2.5">
                      {filteredRecords.map((rec) => {
                        const badge = getAttendanceStatusBadge(rec.status);
                        const hasMetrics =
                          Boolean(rec.checkIn) ||
                          Boolean(rec.checkOut) ||
                          Boolean(rec.workHours) ||
                          (rec.otHours !== null && rec.otHours !== undefined);

                        return (
                          <button
                            key={rec.date}
                            type="button"
                            onClick={() => handleOpenDayFromLog(rec)}
                            className="w-full text-left p-3.5 rounded-xl bg-surface border border-line hover:bg-surface-hover/50 transition-colors space-y-2 cursor-pointer"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="text-xs font-bold text-ink tabular-nums">
                                {formatShortDate(rec.date)}{' '}
                                <span className="font-medium text-muted">({rec.dayLabel})</span>
                              </div>
                              <span
                                className={`inline-flex items-center px-2.5 py-0.5 rounded-lg text-[11px] font-semibold border shrink-0 ${badge.classes}`}
                              >
                                {badge.label}
                              </span>
                            </div>

                            {hasMetrics && (
                              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted pt-1 border-t border-line tabular-nums">
                                {rec.checkIn && (
                                  <span>
                                    In: <strong className="text-ink">{rec.checkIn}</strong>
                                  </span>
                                )}
                                {rec.checkOut && (
                                  <span>
                                    Out: <strong className="text-ink">{rec.checkOut}</strong>
                                  </span>
                                )}
                                {rec.workHours && (
                                  <span>
                                    Hours: <strong className="text-ink">{rec.workHours}</strong>
                                  </span>
                                )}
                                {rec.otHours !== null && rec.otHours !== undefined && (
                                  <span>
                                    OT: <strong className="text-ink">{rec.otHours} hrs</strong>
                                  </span>
                                )}
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </>
                )
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};
