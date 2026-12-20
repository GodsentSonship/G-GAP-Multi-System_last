import type { BlacklistReasonType, Customer, Invoice } from '../types/ggap';

export interface BlacklistUnpaidInvoice {
  id: string;
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  subject?: string;
  total: number;
  paidAmount: number;
  balanceOwed: number;
  status: string;
}

export interface BlacklistMatch {
  customer: Customer;
  matchedBy: Array<'account' | 'phone' | 'email' | 'name'>;
  matchSummary: string;
  reasonType: BlacklistReasonType;
  reason: string;
  blacklistedAt?: string;
  blacklistedBy?: string;
  isUnpaidJob: boolean;
  unpaidInvoices: BlacklistUnpaidInvoice[];
  totalOwed: number;
}

export const BLACKLIST_REASON_LABELS: Record<BlacklistReasonType, string> = {
  unpaid_job: 'Unpaid Job / Outstanding Debt',
  misconduct: 'Staff Abuse / Misconduct',
  fraud_chargeback: 'Fraud / Fake Payment / Chargeback',
  other: 'Other Policy Violation',
};

const GENERIC_NAMES = new Set([
  'walk in',
  'walk in customer',
  'walkin',
  'walkin customer',
  'walk-in',
  'walk-in customer',
  'cash customer',
  'prospective customer',
  'customer',
  'client',
]);

export function normalizePhoneDigits(phone?: string | null): string {
  return String(phone || '').replace(/[^\d]/g, '');
}

export function normalizePhoneKey(phone?: string | null): string {
  const digits = normalizePhoneDigits(phone);
  if (!digits) return '';
  if (digits.length >= 9) {
    return digits.slice(-9);
  }
  return digits.length >= 7 ? digits : '';
}

export function normalizeEmailKey(email?: string | null): string {
  const cleaned = String(email || '').trim().toLowerCase();
  if (!cleaned || !cleaned.includes('@')) return '';
  return cleaned;
}

export function normalizePersonName(name?: string | null): string {
  const cleaned = String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || GENERIC_NAMES.has(cleaned)) return '';
  return cleaned;
}

function namesMatch(candidateName: string, recordName: string): boolean {
  const a = normalizePersonName(candidateName);
  const b = normalizePersonName(recordName);
  if (!a || !b || a.length < 3 || b.length < 3) return false;
  if (a === b) return true;
  // Detect reordered full names (e.g. "Mensah Kwame" vs "Kwame Mensah") when 2+ significant words exist
  const aTokens = a.split(' ').filter((t) => t.length >= 2);
  const bTokens = b.split(' ').filter((t) => t.length >= 2);
  if (aTokens.length >= 2 && aTokens.length === bTokens.length) {
    const aSorted = [...aTokens].sort().join(' ');
    const bSorted = [...bTokens].sort().join(' ');
    if (aSorted === bSorted) return true;
  }
  return false;
}

export function getCustomerUnpaidInvoices(
  invoices: Invoice[],
  businessId: string,
  customerId: string
): BlacklistUnpaidInvoice[] {
  return (invoices || [])
    .filter(
      (inv) =>
        inv.businessId === businessId &&
        inv.customerId === customerId &&
        inv.status !== 'draft' &&
        inv.status !== 'written_off' &&
        Number(inv.total || 0) - Number(inv.creditApplied || 0) - Number(inv.paidAmount || 0) > 0.01
    )
    .map((inv) => {
      const total = Math.round(Number(inv.total || 0) * 100) / 100;
      const creditApplied = Math.round(Number(inv.creditApplied || 0) * 100) / 100;
      const paidAmount = Math.round(Number(inv.paidAmount || 0) * 100) / 100;
      const balanceOwed = Math.max(0, Math.round((total - creditApplied - paidAmount) * 100) / 100);
      return {
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        issueDate: inv.issueDate,
        dueDate: inv.dueDate,
        subject: inv.subject,
        total,
        paidAmount,
        balanceOwed,
        status: inv.status,
      };
    })
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

export function findBlacklistedCustomerMatch(params: {
  businessId: string;
  customers: Customer[];
  invoices: Invoice[];
  customerId?: string | null;
  name?: string | null;
  phone?: string | null;
  email?: string | null;
  excludeCustomerId?: string | null;
}): BlacklistMatch | null {
  const {
    businessId,
    customers,
    invoices,
    customerId,
    name,
    phone,
    email,
    excludeCustomerId,
  } = params;
  if (!businessId) return null;

  const targetId = String(customerId || '').trim();
  const targetPhoneKey = normalizePhoneKey(phone);
  const targetPhoneDigits = normalizePhoneDigits(phone);
  const targetEmailKey = normalizeEmailKey(email);
  const targetNameRaw = String(name || '').trim();

  const matches: BlacklistMatch[] = [];

  for (const c of customers || []) {
    if (c.businessId !== businessId || !c.isBlacklisted) continue;
    if (excludeCustomerId && c.id === excludeCustomerId) continue;

    const matchedBy: Array<'account' | 'phone' | 'email' | 'name'> = [];

    if (targetId && targetId !== 'walk-in' && targetId !== 'new-inline' && c.id === targetId) {
      matchedBy.push('account');
    }

    const cPhoneKey = normalizePhoneKey(c.phone);
    const cPhoneDigits = normalizePhoneDigits(c.phone);
    if (
      (targetPhoneKey && cPhoneKey && targetPhoneKey === cPhoneKey) ||
      (targetPhoneDigits.length >= 7 && cPhoneDigits.length >= 7 && targetPhoneDigits === cPhoneDigits)
    ) {
      matchedBy.push('phone');
    }

    const cEmailKey = normalizeEmailKey(c.email);
    if (targetEmailKey && cEmailKey && targetEmailKey === cEmailKey) {
      matchedBy.push('email');
    }

    if (targetNameRaw && namesMatch(targetNameRaw, c.name)) {
      matchedBy.push('name');
    }

    if (matchedBy.length === 0) continue;

    const unpaidInvoices = getCustomerUnpaidInvoices(invoices, businessId, c.id);
    const invoicesSum =
      Math.round(unpaidInvoices.reduce((s, inv) => s + inv.balanceOwed, 0) * 100) / 100;
    const customerBalance = Math.max(0, Math.round(Number(c.balance || 0) * 100) / 100);
    const totalOwed = Math.max(invoicesSum, customerBalance);

    const reasonType: BlacklistReasonType = c.blacklistReasonType || 'other';
    const isUnpaidJob =
      reasonType === 'unpaid_job' || unpaidInvoices.length > 0 || totalOwed > 0.01;

    const fieldNames = matchedBy.map((m) => {
      if (m === 'account') return 'selected customer profile';
      if (m === 'phone') return 'telephone number';
      if (m === 'email') return 'email address';
      return 'customer name';
    });

    const matchSummary =
      matchedBy.length === 1 && matchedBy[0] === 'account'
        ? `Customer "${c.name}" is currently blacklisted.`
        : `Cross-check matched blacklisted customer "${c.name}" by ${fieldNames.join(' & ')}.`;

    matches.push({
      customer: c,
      matchedBy,
      matchSummary,
      reasonType,
      reason: String(c.blacklistReason || '').trim() || BLACKLIST_REASON_LABELS[reasonType],
      blacklistedAt: c.blacklistedAt,
      blacklistedBy: c.blacklistedBy,
      isUnpaidJob,
      unpaidInvoices,
      totalOwed,
    });
  }

  if (matches.length === 0) return null;

  // Prefer matches with stronger identity signals (account / phone / email) or unpaid debt
  matches.sort((a, b) => {
    const score = (m: BlacklistMatch) =>
      (m.matchedBy.includes('account') ? 8 : 0) +
      (m.matchedBy.includes('phone') ? 4 : 0) +
      (m.matchedBy.includes('email') ? 3 : 0) +
      (m.matchedBy.includes('name') ? 1 : 0);
    return score(b) - score(a);
  });

  return matches[0];
}
