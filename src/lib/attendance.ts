import type { AttendanceRecord } from '../types/ggap';

const MONTH_NAME_TO_INDEX: Record<string, string> = {
  january: '01',
  jan: '01',
  february: '02',
  feb: '02',
  march: '03',
  mar: '03',
  april: '04',
  apr: '04',
  may: '05',
  june: '06',
  jun: '06',
  july: '07',
  jul: '07',
  august: '08',
  aug: '08',
  september: '09',
  sep: '09',
  sept: '09',
  october: '10',
  oct: '10',
  november: '11',
  nov: '11',
  december: '12',
  dec: '12',
};

export function resolvePeriodYearMonth(monthLabel?: string, fallbackRunDate?: string): string {
  const raw = String(monthLabel || '').trim();
  if (raw) {
    // e.g. "2026-12" or "2026/12"
    const isoMatch = raw.match(/\b(20\d{2})[-/](0?[1-9]|1[0-2])\b/);
    if (isoMatch) {
      return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}`;
    }
    // e.g. "12/2026"
    const slashMatch = raw.match(/\b(0?[1-9]|1[0-2])[-/](20\d{2})\b/);
    if (slashMatch) {
      return `${slashMatch[2]}-${slashMatch[1].padStart(2, '0')}`;
    }
    // e.g. "December 2026" or "Dec 2026"
    const lower = raw.toLowerCase();
    const yearMatch = lower.match(/\b(20\d{2})\b/);
    const words = lower.split(/[^a-z]+/).filter(Boolean);
    const monthToken = words.find((w) => MONTH_NAME_TO_INDEX[w]);
    if (monthToken) {
      const yr = yearMatch?.[1] || (fallbackRunDate || '').slice(0, 4) || String(new Date().getFullYear());
      return `${yr}-${MONTH_NAME_TO_INDEX[monthToken]}`;
    }
  }
  const fb = String(fallbackRunDate || '').trim();
  if (/^\d{4}-\d{2}/.test(fb)) {
    return fb.slice(0, 7);
  }
  return new Date().toISOString().slice(0, 7);
}

export interface PeriodAttendanceSummary {
  periodYYYYMM: string;
  daysWorked: number;
  daysLate: number;
  daysAbsent: number;
  hasRecords: boolean;
}

export function computeEmployeeAttendanceForPeriod(
  records: AttendanceRecord[] | undefined,
  businessId: string,
  employeeId: string,
  monthLabel?: string,
  fallbackRunDate?: string
): PeriodAttendanceSummary {
  const periodYYYYMM = resolvePeriodYearMonth(monthLabel, fallbackRunDate);
  const matching = (records || []).filter(
    (r) =>
      r.businessId === businessId &&
      r.employeeId === employeeId &&
      typeof r.date === 'string' &&
      r.date.startsWith(periodYYYYMM)
  );

  const dayMap = new Map<string, AttendanceRecord['status']>();
  for (const r of matching) {
    const day = r.date.slice(0, 10);
    const prev = dayMap.get(day);
    if (!prev) {
      dayMap.set(day, r.status);
    } else if (prev === 'absent' || prev === 'on_leave') {
      if (r.status === 'present' || r.status === 'late') {
        dayMap.set(day, r.status);
      }
    } else if (prev === 'present' && r.status === 'late') {
      dayMap.set(day, 'late');
    }
  }

  let daysWorked = 0;
  let daysLate = 0;
  let daysAbsent = 0;
  for (const status of dayMap.values()) {
    if (status === 'present') {
      daysWorked += 1;
    } else if (status === 'late') {
      daysWorked += 1;
      daysLate += 1;
    } else if (status === 'absent') {
      daysAbsent += 1;
    }
  }

  return {
    periodYYYYMM,
    daysWorked,
    daysLate,
    daysAbsent,
    hasRecords: dayMap.size > 0,
  };
}
