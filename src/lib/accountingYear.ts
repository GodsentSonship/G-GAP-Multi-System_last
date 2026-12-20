import type { BusinessSmsSettings } from '../types/ggap';

export const DEFAULT_NEW_YEAR_STAFF_SMS_TEMPLATE =
  'Warm greetings {name}! Thank you for your dedication and hard work throughout a successful {prevYear} at {business}. Wishing you and your loved ones good health, joy, and even greater success in {newYear}!';

export const DEFAULT_NEW_YEAR_CUSTOMER_SMS_TEMPLATE =
  'Dear {name}, thank you sincerely for your patronage and trust in {business} throughout {prevYear}. We wish you and your family a prosperous, joyful, and better {newYear} ahead! We look forward to serving you.';

export const ACCOUNTING_MONTH_OPTIONS = [
  { value: 1, label: 'January' },
  { value: 2, label: 'February' },
  { value: 3, label: 'March' },
  { value: 4, label: 'April' },
  { value: 5, label: 'May' },
  { value: 6, label: 'June' },
  { value: 7, label: 'July' },
  { value: 8, label: 'August' },
  { value: 9, label: 'September' },
  { value: 10, label: 'October' },
  { value: 11, label: 'November' },
  { value: 12, label: 'December' },
] as const;

export function getDaysInMonth(year: number, month1To12: number): number {
  return new Date(Date.UTC(year, month1To12, 0)).getUTCDate();
}

export function normalizeAccountingMonth(value: unknown): number {
  const n = Math.trunc(Number(value));
  if (!Number.isFinite(n) || n < 1 || n > 12) return 1;
  return n;
}

export function normalizeAccountingDay(value: unknown, month = 1, year = 2026): number {
  const n = Math.trunc(Number(value));
  const maxDay = getDaysInMonth(year, normalizeAccountingMonth(month));
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(n, maxDay);
}

export function normalizeGreetingWindowDays(value: unknown): number {
  const n = Math.trunc(Number(value));
  if (!Number.isFinite(n) || n < 1) return 14;
  return Math.min(n, 45);
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatDateIso(year: number, month: number, day: number): string {
  const safeDay = Math.min(day, getDaysInMonth(year, month));
  return `${year}-${pad2(month)}-${pad2(safeDay)}`;
}

function formatHumanDate(year: number, month: number, day: number): string {
  const safeDay = Math.min(day, getDaysInMonth(year, month));
  const label = ACCOUNTING_MONTH_OPTIONS[month - 1]?.label || 'January';
  return `${label} ${safeDay}, ${year}`;
}

export function parseIsoDateParts(isoDate: string): { year: number; month: number; day: number } {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(isoDate || '').trim());
  if (!m) {
    const now = new Date();
    return {
      year: now.getUTCFullYear(),
      month: now.getUTCMonth() + 1,
      day: now.getUTCDate(),
    };
  }
  return {
    year: Number(m[1]),
    month: Number(m[2]),
    day: Number(m[3]),
  };
}

export function getShiftedIsoDate(offsetMinutes = 0, referenceDate = new Date()): string {
  const safeOffset = Number.isFinite(offsetMinutes)
    ? Math.max(-720, Math.min(840, Math.trunc(offsetMinutes)))
    : 0;
  const shifted = new Date(referenceDate.getTime() + safeOffset * 60_000);
  return shifted.toISOString().slice(0, 10);
}

export interface AccountingPeriodState {
  today: string;
  startMonth: number;
  startDay: number;
  periodKey: string;
  periodStartDate: string;
  periodDisplayLabel: string;
  nextPeriodStartDate: string;
  nextPeriodDisplayLabel: string;
  daysSincePeriodStart: number;
  daysUntilNextPeriod: number;
  greetingWindowDays: number;
  isWithinGreetingWindow: boolean;
  isCalendarNewYear: boolean;
  prevYearLabel: string;
  newYearLabel: string;
  staffTemplate: string;
  customerTemplate: string;
}

export function computeAccountingPeriodState(
  smsSettings?: Partial<BusinessSmsSettings> | null,
  referenceIsoDate?: string
): AccountingPeriodState {
  const offsetMinutes = Number.isFinite(Number(smsSettings?.dailyDebtorSmsTimezoneOffsetMinutes))
    ? Math.trunc(Number(smsSettings?.dailyDebtorSmsTimezoneOffsetMinutes))
    : 0;
  const today = referenceIsoDate && /^\d{4}-\d{2}-\d{2}$/.test(referenceIsoDate)
    ? referenceIsoDate
    : getShiftedIsoDate(offsetMinutes);

  const startMonth = normalizeAccountingMonth(smsSettings?.accountingYearStartMonth ?? 1);
  const rawStartDay = Math.trunc(Number(smsSettings?.accountingYearStartDay ?? 1));
  const clampedStartDay = Number.isFinite(rawStartDay) && rawStartDay >= 1 ? Math.min(rawStartDay, 31) : 1;
  const greetingWindowDays = normalizeGreetingWindowDays(smsSettings?.newYearGreetingWindowDays ?? 14);

  const { year: todayYear } = parseIsoDateParts(today);
  const thisYearStartIso = formatDateIso(todayYear, startMonth, clampedStartDay);
  const periodYear = today >= thisYearStartIso ? todayYear : todayYear - 1;
  const nextYear = periodYear + 1;

  const periodStartDate = formatDateIso(periodYear, startMonth, clampedStartDay);
  const nextPeriodStartDate = formatDateIso(nextYear, startMonth, clampedStartDay);

  const todayMs = Date.parse(`${today}T00:00:00Z`);
  const startMs = Date.parse(`${periodStartDate}T00:00:00Z`);
  const nextMs = Date.parse(`${nextPeriodStartDate}T00:00:00Z`);

  const daysSincePeriodStart = Math.max(0, Math.floor((todayMs - startMs) / 86_400_000));
  const daysUntilNextPeriod = Math.max(0, Math.ceil((nextMs - todayMs) / 86_400_000));

  const isCalendarNewYear = startMonth === 1 && clampedStartDay === 1;
  const prevYearLabel = isCalendarNewYear ? String(periodYear - 1) : `${periodYear - 1}/${periodYear}`;
  const newYearLabel = isCalendarNewYear ? String(periodYear) : `${periodYear}/${nextYear}`;

  const staffTemplate =
    (smsSettings?.newYearStaffSmsTemplate || '').trim() || DEFAULT_NEW_YEAR_STAFF_SMS_TEMPLATE;
  const customerTemplate =
    (smsSettings?.newYearCustomerSmsTemplate || '').trim() || DEFAULT_NEW_YEAR_CUSTOMER_SMS_TEMPLATE;

  return {
    today,
    startMonth,
    startDay: Math.min(clampedStartDay, getDaysInMonth(periodYear, startMonth)),
    periodKey: periodStartDate,
    periodStartDate,
    periodDisplayLabel: formatHumanDate(periodYear, startMonth, clampedStartDay),
    nextPeriodStartDate,
    nextPeriodDisplayLabel: formatHumanDate(nextYear, startMonth, clampedStartDay),
    daysSincePeriodStart,
    daysUntilNextPeriod,
    greetingWindowDays,
    isWithinGreetingWindow: daysSincePeriodStart >= 0 && daysSincePeriodStart < greetingWindowDays,
    isCalendarNewYear,
    prevYearLabel,
    newYearLabel,
    staffTemplate,
    customerTemplate,
  };
}

export function renderNewYearTemplate(
  template: string,
  vars: {
    name: string;
    business: string;
    prevYear: string;
    newYear: string;
    periodStart: string;
  }
): string {
  const safeName = vars.name.trim() || 'Valued Friend';
  return String(template || '')
    .replace(/\{name\}/gi, safeName)
    .replace(/\{business\}/gi, vars.business.trim() || "G'GAP")
    .replace(/\{prevYear\}/gi, vars.prevYear)
    .replace(/\{newYear\}/gi, vars.newYear)
    .replace(/\{periodStart\}/gi, vars.periodStart)
    .trim();
}
