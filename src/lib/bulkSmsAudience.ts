import type {
  BulkSmsCustomerPeriod,
  Business,
  Customer,
  Invoice,
  Payment,
  PrintJob,
  Quotation,
} from '../types/ggap';
import { getInvoicePrintJobGate } from './invoiceJobGate';
import { getInvoiceCollectibleBalance } from './writtenOffDebt';

export const BULK_SMS_CUSTOMER_PERIODS: {
  key: BulkSmsCustomerPeriod;
  label: string;
  shortLabel: string;
}[] = [
  { key: 'all', label: 'All Customers', shortLabel: 'All' },
  { key: 'day', label: 'Today (Day)', shortLabel: 'Day' },
  { key: 'week', label: 'This Week', shortLabel: 'Week' },
  { key: 'last_week', label: 'Last Week', shortLabel: 'Last Week' },
  { key: 'month', label: 'This Month', shortLabel: 'Month' },
  { key: 'quarter', label: 'This Quarter', shortLabel: 'Quarter' },
];

export function normalizeSmsPhoneKey(raw: string): string {
  const cleaned = String(raw || '').replace(/[^\d+]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('+')) return cleaned.slice(1);
  if (cleaned.startsWith('00')) return cleaned.slice(2);
  if (cleaned.startsWith('0') && cleaned.length === 10) {
    return `233${cleaned.slice(1)}`;
  }
  return cleaned;
}

function formatUtcYmd(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
    d.getUTCDate()
  ).padStart(2, '0')}`;
}

function sliceYmd(val?: string | null): string {
  const s = String(val || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  return '';
}

export function getCustomerPeriodBounds(
  period: BulkSmsCustomerPeriod,
  timezoneOffsetMinutes = 0,
  now = new Date()
): { from: string; to: string } | null {
  if (period === 'all') return null;
  const safeOffset = Number.isFinite(timezoneOffsetMinutes) ? Math.trunc(timezoneOffsetMinutes) : 0;
  const localWall = new Date(now.getTime() - safeOffset * 60000);
  const y = localWall.getUTCFullYear();
  const m = localWall.getUTCMonth();
  const day = localWall.getUTCDate();

  if (period === 'day') {
    const today = formatUtcYmd(new Date(Date.UTC(y, m, day)));
    return { from: today, to: today };
  }

  if (period === 'week' || period === 'last_week') {
    const base = new Date(Date.UTC(y, m, day));
    const dayOfWeek = (base.getUTCDay() + 6) % 7; // Monday = 0, Sunday = 6
    const weekOffset = period === 'last_week' ? -7 : 0;
    const start = new Date(Date.UTC(y, m, day - dayOfWeek + weekOffset));
    const end = new Date(Date.UTC(y, m, day - dayOfWeek + 6 + weekOffset));
    return { from: formatUtcYmd(start), to: formatUtcYmd(end) };
  }

  if (period === 'month') {
    const start = new Date(Date.UTC(y, m, 1));
    const end = new Date(Date.UTC(y, m + 1, 0));
    return { from: formatUtcYmd(start), to: formatUtcYmd(end) };
  }

  // 'quarter'
  const qStartMonth = Math.floor(m / 3) * 3;
  const start = new Date(Date.UTC(y, qStartMonth, 1));
  const end = new Date(Date.UTC(y, qStartMonth + 3, 0));
  return { from: formatUtcYmd(start), to: formatUtcYmd(end) };
}

export interface CustomerActivitySummary {
  dates: string[];
  latestDate: string;
}

export function buildCustomerActivityMap(params: {
  allowedBizIds: Set<string>;
  customers: Customer[];
  invoices?: Invoice[];
  payments?: Payment[];
  printJobs?: PrintJob[];
  quotations?: Quotation[];
}): Map<string, CustomerActivitySummary> {
  const { allowedBizIds, customers, invoices = [], payments = [], printJobs = [], quotations = [] } = params;

  const custById = new Map<string, Customer>();
  const custByBizName = new Map<string, string>();
  const dateSetByCustId = new Map<string, Set<string>>();

  for (const c of customers) {
    if (!allowedBizIds.has(c.businessId)) continue;
    custById.set(c.id, c);
    const normName = String(c.name || '').trim().toLowerCase();
    if (normName) {
      custByBizName.set(`${c.businessId}::${normName}`, c.id);
    }
  }

  const recordDate = (businessId: string, customerId?: string, customerName?: string, rawDate?: string) => {
    if (!allowedBizIds.has(businessId)) return;
    const d = sliceYmd(rawDate);
    if (!d) return;
    let resolvedId = customerId && custById.has(customerId) ? customerId : '';
    if (!resolvedId && customerName) {
      resolvedId = custByBizName.get(`${businessId}::${String(customerName).trim().toLowerCase()}`) || '';
    }
    if (!resolvedId) return;
    let set = dateSetByCustId.get(resolvedId);
    if (!set) {
      set = new Set<string>();
      dateSetByCustId.set(resolvedId, set);
    }
    set.add(d);
  };

  for (const inv of invoices) {
    if (inv.status === 'draft' || inv.status === 'written_off' || inv.isOpeningBalance) continue;
    recordDate(inv.businessId, inv.customerId, inv.customerName, inv.issueDate || inv.createdAt);
  }

  for (const pay of payments) {
    recordDate(pay.businessId, pay.customerId, pay.customerName, pay.paymentDate || pay.createdAt);
  }

  for (const job of printJobs) {
    if (job.status === 'cancelled') continue;
    recordDate(
      job.businessId,
      job.customerId || undefined,
      job.customerName,
      job.createdAt || job.stageUpdatedAt || job.dueDate
    );
  }

  for (const q of quotations) {
    recordDate(q.businessId, q.customerId, q.customerName, q.quoteDate);
  }

  const result = new Map<string, CustomerActivitySummary>();
  for (const [custId, set] of dateSetByCustId.entries()) {
    const dates = Array.from(set).sort();
    result.set(custId, {
      dates,
      latestDate: dates[dates.length - 1] || '',
    });
  }
  return result;
}

export function customerWorkedInPeriod(
  summary: CustomerActivitySummary | undefined,
  period: BulkSmsCustomerPeriod,
  timezoneOffsetMinutes = 0,
  now = new Date()
): boolean {
  if (period === 'all') return true;
  if (!summary || summary.dates.length === 0) return false;
  const bounds = getCustomerPeriodBounds(period, timezoneOffsetMinutes, now);
  if (!bounds) return true;
  return summary.dates.some((d) => d >= bounds.from && d <= bounds.to);
}

export interface BulkSmsDebtorEntry {
  key: string;
  businessId: string;
  businessName: string;
  currency: string;
  customerId: string;
  name: string;
  rawPhone: string;
  normPhone: string;
  totalOwed: number;
  unpaidCount: number;
  isBlacklisted: boolean;
}

export function collectBulkSmsDebtors(params: {
  allowedBizIds: Set<string>;
  businesses: Business[];
  customers: Customer[];
  invoices: Invoice[];
  printJobs?: PrintJob[];
}): BulkSmsDebtorEntry[] {
  const { allowedBizIds, businesses, customers, invoices, printJobs = [] } = params;
  const bizMap = new Map(businesses.map((b) => [b.id, b]));
  const grouped = new Map<
    string,
    {
      businessId: string;
      customerId: string;
      customerName: string;
      totalOwed: number;
      unpaidCount: number;
    }
  >();

  for (const inv of invoices) {
    if (!allowedBizIds.has(inv.businessId)) continue;
    if (inv.status === 'draft' || inv.status === 'written_off') continue;
    if (!getInvoicePrintJobGate(inv, printJobs).eligibleForDebtors) continue;
    const due = getInvoiceCollectibleBalance(inv);
    if (due <= 0.01) continue;
    const normName = String(inv.customerName || '').trim().toLowerCase();
    const groupKey = `${inv.businessId}::${inv.customerId || `name:${normName}`}`;
    const existing = grouped.get(groupKey);
    if (!existing) {
      grouped.set(groupKey, {
        businessId: inv.businessId,
        customerId: inv.customerId || '',
        customerName: String(inv.customerName || 'Customer').trim(),
        totalOwed: due,
        unpaidCount: 1,
      });
    } else {
      existing.totalOwed = Math.round((existing.totalOwed + due) * 100) / 100;
      existing.unpaidCount += 1;
    }
  }

  const out: BulkSmsDebtorEntry[] = [];
  for (const entry of grouped.values()) {
    const normName = entry.customerName.trim().toLowerCase();
    const cust =
      customers.find((c) => c.id === entry.customerId && c.businessId === entry.businessId) ||
      (normName
        ? customers.find(
            (c) =>
              c.businessId === entry.businessId &&
              String(c.name || '').trim().toLowerCase() === normName
          )
        : undefined);
    const rawPhone = String(cust?.phone || '').trim();
    const biz = bizMap.get(entry.businessId);
    const idPart = cust?.id || entry.customerId || `name_${encodeURIComponent(normName || 'unknown')}`;
    out.push({
      key: `debtors:${entry.businessId}:${idPart}`,
      businessId: entry.businessId,
      businessName: biz?.name || '',
      currency: biz?.currency || 'GHS',
      customerId: cust?.id || entry.customerId,
      name: String(cust?.name || entry.customerName || 'Customer').trim(),
      rawPhone,
      normPhone: normalizeSmsPhoneKey(rawPhone),
      totalOwed: entry.totalOwed,
      unpaidCount: entry.unpaidCount,
      isBlacklisted: Boolean(cust?.isBlacklisted),
    });
  }

  out.sort((a, b) => b.totalOwed - a.totalOwed);
  return out;
}
