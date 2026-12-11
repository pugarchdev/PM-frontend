import { apiFetch } from '../lib/api.ts';

export const USE_MOCK_ATTENDANCE = false;

export interface AttendanceEmployeeOption {
  id: string;
  name: string;
  role: string;
  department?: string | null;
  hasPhone: boolean;
}

export interface AttendanceMetaResponse {
  canViewOthers: boolean;
  selfHasPhone: boolean;
  employees?: AttendanceEmployeeOption[];
}

export interface AttendanceRecordDTO {
  id: number | string;
  date: string; // YYYY-MM-DD
  entryTime: string | null;
  exitTime: string | null;
  duration: string | number | null;
  lateMinutes: number;
  inOutStatus: string | null;
  location: string | null;
  userName: string;
}

export interface AttendanceSummaryDTO {
  totalRecords: number;
  presentDays: number;
  lateDays: number;
  leaveDays: number;
  totalHours: number;
}

export interface AttendancePaginationDTO {
  currentPage: number;
  perPage: number;
  total: number;
  lastPage: number;
}

export interface AttendanceFetchResponseDTO {
  targetUser: {
    id: string;
    name: string;
    role: string;
    department?: string | null;
  };
  dateRange: {
    from_date: string;
    to_date: string;
  };
  summary: AttendanceSummaryDTO;
  records: AttendanceRecordDTO[];
  pagination: AttendancePaginationDTO;
}

export function getLocalTodayYYYYMMDD(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getMonthStartYYYYMMDD(dateStr: string): string {
  const [y, m] = dateStr.split('-').map(Number);
  return `${y}-${String(m || 1).padStart(2, '0')}-01`;
}

export function shiftCalendarDate(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + deltaDays);
  const yr = dt.getFullYear();
  const mo = String(dt.getMonth() + 1).padStart(2, '0');
  const dy = String(dt.getDate()).padStart(2, '0');
  return `${yr}-${mo}-${dy}`;
}

export async function fetchAttendanceMeta(signal?: AbortSignal): Promise<AttendanceMetaResponse> {
  const res = await apiFetch('/api/attendance/meta', { signal });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to load attendance metadata.');
  }
  return data as AttendanceMetaResponse;
}

export async function fetchAttendanceRecords(
  params: {
    mode: 'self' | 'employee';
    targetUserId?: string;
    from_date: string;
    to_date: string;
    status?: string;
    per_page?: number;
    page?: number;
  },
  signal?: AbortSignal
): Promise<AttendanceFetchResponseDTO> {
  const res = await apiFetch('/api/attendance/fetch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode: params.mode,
      targetUserId: params.mode === 'employee' ? params.targetUserId : undefined,
      from_date: params.from_date,
      to_date: params.to_date,
      status: params.status || 'all',
      per_page: params.per_page ?? 50,
      page: params.page ?? 1,
    }),
    signal,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to load attendance records.');
  }
  return data as AttendanceFetchResponseDTO;
}
