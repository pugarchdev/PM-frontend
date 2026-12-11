import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  PhoneOff,
  RefreshCw,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  AttendanceFetchResponseDTO,
  AttendanceMetaResponse,
  AttendanceRecordDTO,
  fetchAttendanceMeta,
  fetchAttendanceRecords,
  getLocalTodayYYYYMMDD,
  getMonthStartYYYYMMDD,
  shiftCalendarDate,
} from '../services/attendanceService.ts';
import { SoftSelect } from './SoftSelect.tsx';

interface AttendanceTabPanelProps {
  rawMobile?: string | null;
}

type DatePreset = 'TODAY' | '7D' | 'MONTH' | 'CUSTOM';

function formatDisplayDate(dateStr: string): { dateText: string; weekday: string } {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  if (Number.isNaN(dt.getTime())) return { dateText: dateStr, weekday: '' };
  return {
    dateText: dt.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }),
    weekday: dt.toLocaleDateString('en-US', { weekday: 'short' }),
  };
}

function formatTotalHours(hours: number): string {
  if (!Number.isFinite(hours) || hours <= 0) return '0 hr';
  const rounded = Math.round(hours * 10) / 10;
  return `${rounded} hr`;
}

function formatDuration(duration?: string | number | null): string {
  if (duration === null || duration === undefined || duration === '') return '—';
  if (typeof duration === 'number') {
    if (!Number.isFinite(duration) || duration <= 0) return '0 min';
    const hrs = Math.floor(duration);
    const mins = Math.round((duration - hrs) * 60);
    if (hrs > 0 && mins > 0) return `${hrs} hr ${mins} min`;
    if (hrs > 0) return `${hrs} hr`;
    return `${mins} min`;
  }
  const str = String(duration).trim();
  const match = str.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (match) {
    const hrs = parseInt(match[1], 10);
    const mins = parseInt(match[2], 10);
    if (hrs > 0 && mins > 0) return `${hrs} hr ${mins} min`;
    if (hrs > 0) return `${hrs} hr`;
    return `${mins} min`;
  }
  return str;
}

function getInOutStatusBadge(status: string | null): {
  label: string;
  classes: string;
  showDot?: boolean;
} {
  const normalized = (status || '').trim().toLowerCase();
  if (normalized === 'inside') {
    return {
      label: 'Inside',
      classes: 'bg-success-soft text-success border-success/30',
      showDot: true,
    };
  }
  if (normalized === 'outside' || normalized === 'checked out' || normalized === 'checked_out') {
    return {
      label: status || 'Outside',
      classes: 'bg-surface-subtle text-muted border-line',
    };
  }
  if (normalized.includes('leave')) {
    return {
      label: status || 'Leave',
      classes: "bg-indigo-500/15 text-indigo-600 [[data-theme='dark']_&]:text-indigo-300 border-indigo-500/30",
    };
  }
  if (normalized === 'absent') {
    return {
      label: 'Absent',
      classes: 'bg-danger-soft text-danger border-danger/30',
    };
  }
  return {
    label: status || '—',
    classes: 'bg-surface-subtle text-muted border-line',
  };
}

export const AttendanceTabPanel: React.FC<AttendanceTabPanelProps> = () => {
  const today = getLocalTodayYYYYMMDD();

  const [meta, setMeta] = useState<AttendanceMetaResponse | null>(null);
  const [metaLoading, setMetaLoading] = useState(true);
  const [metaError, setMetaError] = useState<string | null>(null);

  const [mode, setMode] = useState<'self' | 'employee'>('self');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>('');

  const [datePreset, setDatePreset] = useState<DatePreset>('TODAY');
  const [fromDate, setFromDate] = useState<string>(today);
  const [toDate, setToDate] = useState<string>(today);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [page, setPage] = useState<number>(1);
  const [reloadKey, setReloadKey] = useState<number>(0);

  const [data, setData] = useState<AttendanceFetchResponseDTO | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Load attendance metadata (RBAC + employee directory if HR/CTO/CEO)
  useEffect(() => {
    const controller = new AbortController();
    setMetaLoading(true);
    setMetaError(null);
    fetchAttendanceMeta(controller.signal)
      .then((res) => {
        setMeta(res);
        if (res.canViewOthers && res.employees && res.employees.length > 0) {
          const firstWithPhone = res.employees.find((e) => e.hasPhone) || res.employees[0];
          setSelectedEmployeeId((prev) => prev || firstWithPhone.id);
        }
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setMetaError(err?.message || 'Failed to initialize attendance.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setMetaLoading(false);
      });
    return () => controller.abort();
  }, []);

  // Fetch attendance records when filters/mode/page change
  useEffect(() => {
    if (metaLoading) return;
    if (mode === 'employee' && !selectedEmployeeId) return;

    const selectedEmp = meta?.employees?.find((e) => e.id === selectedEmployeeId);
    if (mode === 'self' && meta && !meta.selfHasPhone) {
      setData(null);
      setError(null);
      setLoading(false);
      return;
    }
    if (mode === 'employee' && selectedEmp && !selectedEmp.hasPhone) {
      setData(null);
      setError(`No valid 10-digit mobile number is linked for ${selectedEmp.name}.`);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);

    fetchAttendanceRecords(
      {
        mode,
        targetUserId: mode === 'employee' ? selectedEmployeeId : undefined,
        from_date: fromDate,
        to_date: toDate,
        status: statusFilter,
        per_page: 50,
        page,
      },
      controller.signal
    )
      .then((res) => {
        setData(res);
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setError(err?.message || 'Failed to fetch attendance records.');
        setData(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [metaLoading, meta, mode, selectedEmployeeId, fromDate, toDate, statusFilter, page, reloadKey]);

  const applyPreset = (preset: 'TODAY' | '7D' | 'MONTH') => {
    setDatePreset(preset);
    setPage(1);
    if (preset === 'TODAY') {
      setFromDate(today);
      setToDate(today);
    } else if (preset === '7D') {
      setFromDate(shiftCalendarDate(today, -6));
      setToDate(today);
    } else if (preset === 'MONTH') {
      setFromDate(getMonthStartYYYYMMDD(today));
      setToDate(today);
    }
  };

  const employeeOptions = useMemo(() => {
    return (meta?.employees || []).map((emp) => ({
      value: emp.id,
      label: emp.hasPhone
        ? `${emp.name}${emp.role ? ` (${emp.role})` : ''}`
        : `${emp.name} (No Phone)`,
    }));
  }, [meta?.employees]);

  const summary = data?.summary;
  const records = data?.records || [];
  const pagination = data?.pagination || { currentPage: page, perPage: 50, total: 0, lastPage: 1 };

  return (
    <div className="space-y-4">
      {/* Header & Mode Switcher */}
      <div className="crest-surface rounded-2xl border border-line bg-surface p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-ink flex items-center gap-2">
              <Clock className="w-4 h-4 text-accent" />
              Attendance Register
            </h3>
            <p className="text-xs text-muted mt-0.5">
              {data?.targetUser
                ? `Showing attendance for ${data.targetUser.name}${data.targetUser.role ? ` (${data.targetUser.role})` : ''}`
                : 'Daily check-in, check-out, duration, and punctuality records'}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {meta?.canViewOthers && (
              <div className="inline-flex items-center p-1 rounded-xl bg-surface-subtle border border-line">
                <button
                  type="button"
                  onClick={() => {
                    setMode('self');
                    setPage(1);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                    mode === 'self'
                      ? 'bg-brand text-[var(--theme-on-brand)] shadow-xs'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  My Attendance
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('employee');
                    setPage(1);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                    mode === 'employee'
                      ? 'bg-brand text-[var(--theme-on-brand)] shadow-xs'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  Employee Attendance
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setReloadKey((k) => k + 1)}
              disabled={loading}
              className="h-9 px-3 rounded-xl bg-surface-subtle hover:bg-surface-hover border border-line text-xs font-semibold text-ink inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* Filters Row */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-line">
          {meta?.canViewOthers && mode === 'employee' && (
            <div className="w-full sm:w-64 shrink-0">
              <SoftSelect
                value={selectedEmployeeId}
                onChange={(val) => {
                  setSelectedEmployeeId(val);
                  setPage(1);
                }}
                aria-label="Select employee"
                className="w-full [&>button]:h-9 [&>button]:min-h-[36px] [&>button]:rounded-xl [&>button]:text-xs"
                options={employeeOptions}
                placeholder="Select Employee..."
              />
            </div>
          )}

          {/* Quick Date Presets */}
          <div className="flex items-center gap-1 bg-surface-subtle p-1 rounded-xl border border-line shrink-0">
            {(
              [
                { id: 'TODAY', label: 'Today' },
                { id: '7D', label: 'Last 7d' },
                { id: 'MONTH', label: 'This Month' },
              ] as const
            ).map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  datePreset === preset.id
                    ? 'bg-brand text-[var(--theme-on-brand)]'
                    : 'text-muted hover:text-ink'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          {/* Date Range */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <div className="flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-muted shrink-0" />
              <input
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setDatePreset('CUSTOM');
                  setFromDate(e.target.value);
                  setPage(1);
                }}
                aria-label="From date"
                className="h-9 px-2.5 rounded-xl border border-line bg-surface-subtle text-xs text-ink focus:outline-hidden focus:border-brand"
              />
            </div>
            <span className="text-xs text-muted">to</span>
            <input
              type="date"
              value={toDate}
              min={fromDate}
              onChange={(e) => {
                setDatePreset('CUSTOM');
                setToDate(e.target.value);
                setPage(1);
              }}
              aria-label="To date"
              className="h-9 px-2.5 rounded-xl border border-line bg-surface-subtle text-xs text-ink focus:outline-hidden focus:border-brand"
            />
          </div>

          {/* Status Filter */}
          <div className="shrink-0">
            <SoftSelect
              value={statusFilter}
              onChange={(val) => {
                setStatusFilter(val);
                setPage(1);
              }}
              aria-label="Filter by status"
              className="[&>button]:h-9 [&>button]:min-h-[36px] [&>button]:rounded-xl [&>button]:text-xs"
              options={[
                { value: 'all', label: 'All Status' },
                { value: 'present', label: 'Present' },
                { value: 'late', label: 'Late' },
                { value: 'leave', label: 'Leave' },
                { value: 'absent', label: 'Absent' },
              ]}
            />
          </div>
        </div>
      </div>

      {/* Self Phone Missing State */}
      {!metaLoading && mode === 'self' && meta && !meta.selfHasPhone && (
        <div className="crest-surface rounded-2xl border border-line bg-surface p-8 text-center space-y-2">
          <PhoneOff className="w-8 h-8 text-muted mx-auto opacity-75" />
          <p className="text-sm font-semibold text-ink">No mobile number linked to your profile</p>
          <p className="text-xs text-muted max-w-md mx-auto">
            Your 10-digit mobile number is required to sync attendance records. Please contact HR or an administrator to update your contact number.
          </p>
        </div>
      )}

      {/* Error State */}
      {(metaError || error) && (
        <div className="rounded-2xl border border-danger/30 bg-danger-soft p-4 flex items-center gap-2.5 text-xs text-danger font-medium">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{metaError || error}</span>
        </div>
      )}

      {/* 4 KPI Cards */}
      {(summary || loading) && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="crest-surface p-4 rounded-2xl border border-line bg-surface">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">Present Days</div>
            <div className="text-2xl font-bold text-ink mt-1 tabular-nums">
              {loading ? '—' : summary?.presentDays ?? 0}
            </div>
          </div>
          <div className="crest-surface p-4 rounded-2xl border border-line bg-surface">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">Late Days</div>
            <div
              className={`text-2xl font-bold mt-1 tabular-nums ${
                !loading && (summary?.lateDays ?? 0) > 0 ? 'text-warning' : 'text-ink'
              }`}
            >
              {loading ? '—' : summary?.lateDays ?? 0}
            </div>
          </div>
          <div className="crest-surface p-4 rounded-2xl border border-line bg-surface">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">Leave Days</div>
            <div className="text-2xl font-bold text-ink mt-1 tabular-nums">
              {loading ? '—' : summary?.leaveDays ?? 0}
            </div>
          </div>
          <div className="crest-surface p-4 rounded-2xl border border-line bg-surface">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">Total Hours</div>
            <div className="text-2xl font-bold text-ink mt-1 tabular-nums">
              {loading ? '—' : formatTotalHours(summary?.totalHours ?? 0)}
            </div>
          </div>
        </div>
      )}

      {/* Attendance Table */}
      {!error && !(mode === 'self' && meta && !meta.selfHasPhone) && (
        <div className="crest-surface rounded-2xl border border-line bg-surface overflow-hidden">
          {loading || metaLoading ? (
            <div className="p-6 space-y-2.5">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-11 rounded-xl bg-surface-subtle animate-pulse" />
              ))}
            </div>
          ) : records.length === 0 ? (
            <div className="p-10 text-center space-y-1.5">
              <Clock className="w-7 h-7 text-muted mx-auto opacity-70" />
              <p className="text-sm font-semibold text-ink">No attendance records found</p>
              <p className="text-xs text-muted">
                No records matched the selected date range and status filter.
              </p>
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-line bg-surface-subtle/75 text-[11px] font-semibold uppercase tracking-wider text-muted">
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-3">Location</th>
                      <th className="py-3 px-3">Entry Time</th>
                      <th className="py-3 px-3">Exit Time</th>
                      <th className="py-3 px-3">Duration</th>
                      <th className="py-3 px-3">Late</th>
                      <th className="py-3 px-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line text-xs">
                    {records.map((rec: AttendanceRecordDTO) => {
                      const { dateText, weekday } = formatDisplayDate(rec.date);
                      const statusBadge = getInOutStatusBadge(rec.inOutStatus);
                      const isInside = (rec.inOutStatus || '').trim().toLowerCase() === 'inside';

                      return (
                        <tr key={rec.id} className="hover:bg-surface-hover/50 transition-colors">
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <div className="font-semibold text-ink tabular-nums">{dateText}</div>
                            {weekday && <div className="text-[11px] text-muted">{weekday}</div>}
                          </td>
                          <td className="py-3.5 px-3 text-ink">
                            {rec.location ? (
                              <span className="inline-flex items-center gap-1.5">
                                <MapPin className="w-3.5 h-3.5 text-accent shrink-0" />
                                <span>{rec.location}</span>
                              </span>
                            ) : (
                              <span className="text-muted">—</span>
                            )}
                          </td>
                          <td className="py-3.5 px-3 tabular-nums font-medium text-ink">
                            {rec.entryTime || <span className="text-muted">—</span>}
                          </td>
                          <td className="py-3.5 px-3 tabular-nums">
                            {rec.exitTime ? (
                              <span className="font-medium text-ink">{rec.exitTime}</span>
                            ) : isInside ? (
                              <span className="text-muted italic">Still Inside</span>
                            ) : (
                              <span className="text-muted">—</span>
                            )}
                          </td>
                          <td className="py-3.5 px-3 tabular-nums text-ink">
                            {rec.duration !== null && rec.duration !== undefined && rec.duration !== ''
                              ? formatDuration(rec.duration)
                              : <span className="text-muted">—</span>}
                          </td>
                          <td className="py-3.5 px-3 whitespace-nowrap">
                            {rec.lateMinutes > 0 ? (
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-warning-soft text-warning border border-warning/30 tabular-nums">
                                {rec.lateMinutes} min late
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-success-soft text-success border border-success/30">
                                On Time
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${statusBadge.classes}`}
                            >
                              {statusBadge.showDot && (
                                <span className="w-1.5 h-1.5 rounded-full bg-success animate-pulse" />
                              )}
                              <span>{statusBadge.label}</span>
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards */}
              <div className="md:hidden divide-y divide-line">
                {records.map((rec: AttendanceRecordDTO) => {
                  const { dateText, weekday } = formatDisplayDate(rec.date);
                  const statusBadge = getInOutStatusBadge(rec.inOutStatus);
                  const isInside = (rec.inOutStatus || '').trim().toLowerCase() === 'inside';

                  return (
                    <div key={rec.id} className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-semibold text-ink tabular-nums">
                            {dateText} <span className="text-xs font-normal text-muted">({weekday})</span>
                          </div>
                          {rec.location && (
                            <div className="text-xs text-muted flex items-center gap-1 mt-0.5">
                              <MapPin className="w-3 h-3 text-accent" />
                              <span>{rec.location}</span>
                            </div>
                          )}
                        </div>
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${statusBadge.classes}`}
                        >
                          {statusBadge.showDot && <span className="w-1.5 h-1.5 rounded-full bg-success" />}
                          <span>{statusBadge.label}</span>
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-xs pt-1">
                        <div>
                          <span className="block text-[10px] text-muted uppercase">Entry</span>
                          <span className="font-semibold text-ink tabular-nums">{rec.entryTime || '—'}</span>
                        </div>
                        <div>
                          <span className="block text-[10px] text-muted uppercase">Exit</span>
                          <span className="font-semibold text-ink tabular-nums">
                            {rec.exitTime || (isInside ? 'Still Inside' : '—')}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[10px] text-muted uppercase">Duration</span>
                          <span className="font-semibold text-ink tabular-nums">
                            {formatDuration(rec.duration)}
                          </span>
                        </div>
                      </div>

                      <div className="pt-1">
                        {rec.lateMinutes > 0 ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-warning-soft text-warning border border-warning/30">
                            {rec.lateMinutes} min late
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-success-soft text-success border border-success/30">
                            On Time
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Pagination */}
              {pagination.lastPage > 1 && (
                <div className="px-4 py-3 border-t border-line bg-surface-subtle/50 flex items-center justify-between gap-2 text-xs">
                  <span className="text-muted tabular-nums">
                    Page <strong className="text-ink">{pagination.currentPage}</strong> of{' '}
                    <strong className="text-ink">{pagination.lastPage}</strong> ({pagination.total} records)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={pagination.currentPage <= 1 || loading}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="px-3 py-1.5 rounded-lg bg-surface border border-line text-ink font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed hover:bg-surface-hover"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      Prev
                    </button>
                    <button
                      type="button"
                      disabled={pagination.currentPage >= pagination.lastPage || loading}
                      onClick={() => setPage((p) => p + 1)}
                      className="px-3 py-1.5 rounded-lg bg-surface border border-line text-ink font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed hover:bg-surface-hover"
                    >
                      Next
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};
