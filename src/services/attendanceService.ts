const USE_MOCK_ATTENDANCE = true;

export type AttendanceStatus =
  | 'PRESENT'
  | 'ABSENT'
  | 'HALF_DAY'
  | 'PAID_LEAVE'
  | 'WEEKLY_OFF'
  | 'HOLIDAY';

export interface DailyAttendanceRecordDTO {
  date: string; // YYYY-MM-DD
  dayLabel: string;
  status: AttendanceStatus;
  checkIn?: string | null;
  checkOut?: string | null;
  workHours?: string | null;
  otHours?: number | null;
  shift?: string | null;
  location?: string | null;
  remarks?: string | null;
}

export interface AttendanceSummaryDTO {
  calendarDays: number | null;
  presentDays: number | null;
  paidLeaves: number | null;
  weeklyOffs: number | null;
  holidays: number | null;
  otHours: number | null;
  payableDays: number | null;
}

export interface DailyAttendanceResponseDTO {
  mode: 'daily';
  date: string;
  mobileLinked: boolean;
  maskedMobile: string | null;
  record: DailyAttendanceRecordDTO | null;
  isMockData: boolean;
  lastSyncedAt: string;
  message?: string;
}

export interface ThirtyDayAttendanceResponseDTO {
  mode: '30day';
  startDate: string;
  endDate: string;
  mobileLinked: boolean;
  maskedMobile: string | null;
  summary: AttendanceSummaryDTO | null;
  records: DailyAttendanceRecordDTO[];
  isMockData: boolean;
  lastSyncedAt: string;
  message?: string;
}

/**
 * Normalizes a phone/mobile string by stripping spaces, hyphens, parentheses,
 * and leading +91 or 12-digit 91 prefix into a clean 10-digit string.
 */
export function normalizeMobileNumber(raw?: string | null): string | null {
  if (!raw) return null;
  let digits = String(raw).replace(/[\s\-().+]/g, '');
  if (!/^\d+$/.test(digits)) return null;
  if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  return /^\d{10}$/.test(digits) ? digits : null;
}

export function maskMobileNumber(mobile: string): string {
  const clean = mobile.trim();
  if (clean.length <= 4) return clean;
  return `${'*'.repeat(clean.length - 4)}${clean.slice(-4)}`;
}

export function getLocalTodayYYYYMMDD(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shiftCalendarDate(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + deltaDays);
  const yr = dt.getFullYear();
  const mo = String(dt.getMonth() + 1).padStart(2, '0');
  const dy = String(dt.getDate()).padStart(2, '0');
  return `${yr}-${mo}-${dy}`;
}

function parseCalendarDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function diffCalendarDays(laterStr: string, earlierStr: string): number {
  const a = parseCalendarDate(laterStr).getTime();
  const b = parseCalendarDate(earlierStr).getTime();
  return Math.round((a - b) / (1000 * 60 * 60 * 24));
}

function getDayLabel(dateStr: string): string {
  return parseCalendarDate(dateStr).toLocaleDateString('en-US', { weekday: 'short' });
}

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Request aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      cleanup();
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      cleanup();
      reject(new DOMException('Request aborted', 'AbortError'));
    };
    const cleanup = () => {
      signal?.removeEventListener('abort', onAbort);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function buildMockRecordForDate(dateStr: string, todayStr: string): DailyAttendanceRecordDTO | null {
  const deltaFromToday = diffCalendarDays(todayStr, dateStr);
  // Future dates or dates older than 90 days return null
  if (deltaFromToday < 0 || deltaFromToday > 90) {
    return null;
  }

  const dt = parseCalendarDate(dateStr);
  const dayOfWeek = dt.getDay(); // 0 = Sun
  const dayLabel = getDayLabel(dateStr);

  // Today: active shift with checkIn set and checkOut/workHours null
  if (deltaFromToday === 0) {
    return {
      date: dateStr,
      dayLabel,
      status: 'PRESENT',
      checkIn: '09:32 AM',
      checkOut: null,
      workHours: null,
      otHours: null,
      shift: 'General (09:30 - 18:30)',
      location: 'Head Office',
      remarks: null,
    };
  }

  // Sunday: Weekly Off with all detail fields null (verifies hiding entire metrics grid)
  if (dayOfWeek === 0) {
    return {
      date: dateStr,
      dayLabel,
      status: 'WEEKLY_OFF',
      checkIn: null,
      checkOut: null,
      workHours: null,
      otHours: null,
      shift: null,
      location: null,
      remarks: null,
    };
  }

  const dayNum = dt.getDate();

  // Deterministic holiday
  if (dayNum === 15) {
    return {
      date: dateStr,
      dayLabel,
      status: 'HOLIDAY',
      checkIn: null,
      checkOut: null,
      workHours: null,
      otHours: null,
      shift: null,
      location: null,
      remarks: 'Gazetted Public Holiday',
    };
  }

  // Deterministic paid leave
  if (dayNum === 11) {
    return {
      date: dateStr,
      dayLabel,
      status: 'PAID_LEAVE',
      checkIn: null,
      checkOut: null,
      workHours: null,
      otHours: null,
      shift: 'General (09:30 - 18:30)',
      location: null,
      remarks: 'Approved Paid Leave',
    };
  }

  // Deterministic half day
  if (dayNum === 19) {
    return {
      date: dateStr,
      dayLabel,
      status: 'HALF_DAY',
      checkIn: '09:40 AM',
      checkOut: '02:05 PM',
      workHours: '04h 25m',
      otHours: null,
      shift: 'General (09:30 - 18:30)',
      location: 'Head Office',
      remarks: 'Half-day approved',
    };
  }

  // Deterministic absent
  if (dayNum === 23) {
    return {
      date: dateStr,
      dayLabel,
      status: 'ABSENT',
      checkIn: null,
      checkOut: null,
      workHours: null,
      otHours: null,
      shift: 'General (09:30 - 18:30)',
      location: null,
      remarks: 'No punch recorded',
    };
  }

  // Regular Present day (with occasional OT hours)
  const hasOt = dayNum % 6 === 0;
  return {
    date: dateStr,
    dayLabel,
    status: 'PRESENT',
    checkIn: '09:28 AM',
    checkOut: hasOt ? '08:35 PM' : '06:34 PM',
    workHours: hasOt ? '11h 07m' : '09h 06m',
    otHours: hasOt ? 2 : null,
    shift: 'General (09:30 - 18:30)',
    location: 'Head Office',
    remarks: null,
  };
}

export async function fetchDailyAttendance(params: {
  rawMobile?: string | null;
  date: string;
  signal?: AbortSignal;
}): Promise<DailyAttendanceResponseDTO> {
  const normalized = normalizeMobileNumber(params.rawMobile);
  if (!normalized) {
    return {
      mode: 'daily',
      date: params.date,
      mobileLinked: false,
      maskedMobile: null,
      record: null,
      isMockData: USE_MOCK_ATTENDANCE,
      lastSyncedAt: new Date().toISOString(),
      message:
        'No mobile number is linked to your profile. Contact admin to update your contact number.',
    };
  }

  if (USE_MOCK_ATTENDANCE) {
    // TODO: Replace mock branch with direct fetch() to external API using mobileNumber & date
    await sleepWithAbort(200, params.signal);
    const todayStr = getLocalTodayYYYYMMDD();
    const record = buildMockRecordForDate(params.date, todayStr);

    return {
      mode: 'daily',
      date: params.date,
      mobileLinked: true,
      maskedMobile: maskMobileNumber(normalized),
      record,
      isMockData: true,
      lastSyncedAt: new Date().toISOString(),
    };
  }

  // TODO: Replace mock branch with direct fetch() to external API using mobileNumber & date
  throw new Error('External attendance API is not configured.');
}

export async function fetch30DayAttendance(params: {
  rawMobile?: string | null;
  endDate: string;
  signal?: AbortSignal;
}): Promise<ThirtyDayAttendanceResponseDTO> {
  const startDate = shiftCalendarDate(params.endDate, -29);
  const normalized = normalizeMobileNumber(params.rawMobile);

  if (!normalized) {
    return {
      mode: '30day',
      startDate,
      endDate: params.endDate,
      mobileLinked: false,
      maskedMobile: null,
      summary: null,
      records: [],
      isMockData: USE_MOCK_ATTENDANCE,
      lastSyncedAt: new Date().toISOString(),
      message:
        'No mobile number is linked to your profile. Contact admin to update your contact number.',
    };
  }

  if (USE_MOCK_ATTENDANCE) {
    // TODO: Replace mock branch with direct fetch() to external API using mobileNumber & date
    await sleepWithAbort(200, params.signal);
    const todayStr = getLocalTodayYYYYMMDD();
    const ageOfEndDate = diffCalendarDays(todayStr, params.endDate);

    if (ageOfEndDate > 90) {
      return {
        mode: '30day',
        startDate,
        endDate: params.endDate,
        mobileLinked: true,
        maskedMobile: maskMobileNumber(normalized),
        summary: null,
        records: [],
        isMockData: true,
        lastSyncedAt: new Date().toISOString(),
      };
    }

    const records: DailyAttendanceRecordDTO[] = [];
    for (let offset = 0; offset < 30; offset++) {
      const dateStr = shiftCalendarDate(params.endDate, -offset);
      const rec = buildMockRecordForDate(dateStr, todayStr);
      if (rec) {
        records.push(rec);
      }
    }

    if (records.length === 0) {
      return {
        mode: '30day',
        startDate,
        endDate: params.endDate,
        mobileLinked: true,
        maskedMobile: maskMobileNumber(normalized),
        summary: null,
        records: [],
        isMockData: true,
        lastSyncedAt: new Date().toISOString(),
      };
    }

    let presentDays = 0;
    let paidLeaves = 0;
    let weeklyOffs = 0;
    let holidays = 0;
    let otHours = 0;
    let halfDays = 0;

    for (const r of records) {
      if (r.status === 'PRESENT') presentDays += 1;
      else if (r.status === 'HALF_DAY') halfDays += 0.5;
      else if (r.status === 'PAID_LEAVE') paidLeaves += 1;
      else if (r.status === 'WEEKLY_OFF') weeklyOffs += 1;
      else if (r.status === 'HOLIDAY') holidays += 1;

      if (typeof r.otHours === 'number' && Number.isFinite(r.otHours)) {
        otHours += r.otHours;
      }
    }

    const totalPresent = presentDays + halfDays;
    const payableDays = totalPresent + paidLeaves + weeklyOffs + holidays;

    return {
      mode: '30day',
      startDate,
      endDate: params.endDate,
      mobileLinked: true,
      maskedMobile: maskMobileNumber(normalized),
      summary: {
        calendarDays: records.length,
        presentDays: totalPresent,
        paidLeaves,
        weeklyOffs,
        holidays,
        otHours,
        payableDays,
      },
      records,
      isMockData: true,
      lastSyncedAt: new Date().toISOString(),
    };
  }

  // TODO: Replace mock branch with direct fetch() to external API using mobileNumber & date
  throw new Error('External attendance API is not configured.');
}
