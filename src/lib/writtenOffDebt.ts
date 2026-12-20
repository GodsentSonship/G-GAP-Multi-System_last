import type { Customer, Invoice } from '../types/ggap';
import { normalizePhoneDigits, normalizePhoneKey } from './blacklist';

export interface WrittenOffDebtMatchItem {
  invoice: Invoice;
  writtenOffAmount: number;
  matchedBy: Array<'customer' | 'phone'>;
  customerPhone: string;
}

export interface WrittenOffDebtMatchSummary {
  matches: WrittenOffDebtMatchItem[];
  totalWrittenOff: number;
  matchedCustomerIds: string[];
  matchedPhones: string[];
}

/**
 * Returns remaining collectible amount (bill payable) on an invoice.
 * Draft and formally written-off invoices have 0 collectible balance.
 * Any customer account credit applied to the invoice is deducted before bill payable.
 */
export function getInvoiceCollectibleBalance(
  inv: Pick<Invoice, 'status' | 'total' | 'paidAmount' | 'creditApplied'>
): number {
  if (!inv || inv.status === 'draft' || inv.status === 'written_off') return 0;
  return Math.max(
    0,
    Math.round(
      (Number(inv.total || 0) - Number(inv.creditApplied || 0) - Number(inv.paidAmount || 0)) * 100
    ) / 100
  );
}

/**
 * Returns net bill payable on an invoice after deducting applied customer credit
 * (before deducting cash/MoMo/bank payments received).
 */
export function getInvoiceNetPayable(
  inv: Pick<Invoice, 'total' | 'creditApplied'>
): number {
  if (!inv) return 0;
  return Math.max(
    0,
    Math.round((Number(inv.total || 0) - Number(inv.creditApplied || 0)) * 100) / 100
  );
}

/**
 * Original written-off debt amount before any subsequent recovery payments.
 */
export function getInvoiceWrittenOffOriginalAmount(
  inv: Pick<Invoice, 'total' | 'paidAmount' | 'creditApplied' | 'writtenOffAmount'>
): number {
  if (!inv) return 0;
  if (Number.isFinite(Number(inv.writtenOffAmount)) && Number(inv.writtenOffAmount) > 0) {
    return Math.round(Number(inv.writtenOffAmount) * 100) / 100;
  }
  return Math.max(
    0,
    Math.round(
      (Number(inv.total || 0) - Number(inv.creditApplied || 0) - Number(inv.paidAmount || 0)) * 100
    ) / 100
  );
}

/**
 * Remaining unrecovered amount on a written-off invoice.
 */
export function getInvoiceWrittenOffAmount(
  inv: Pick<
    Invoice,
    'status' | 'total' | 'paidAmount' | 'creditApplied' | 'writtenOffAmount' | 'recoveredAmount'
  >
): number {
  if (!inv || inv.status !== 'written_off') return 0;
  const original = getInvoiceWrittenOffOriginalAmount(inv);
  const recovered = Math.max(0, Number(inv.recoveredAmount || 0));
  return Math.max(0, Math.round((original - recovered) * 100) / 100);
}

function phonesMatch(a?: string | null, b?: string | null): boolean {
  const keyA = normalizePhoneKey(a);
  const keyB = normalizePhoneKey(b);
  if (keyA && keyB && keyA === keyB) return true;
  const digA = normalizePhoneDigits(a);
  const digB = normalizePhoneDigits(b);
  return digA.length >= 7 && digB.length >= 7 && digA === digB;
}

/**
 * Finds all written-off invoices in the active business belonging to the same customer
 * OR any customer/written-off invoice sharing the same normalized telephone number.
 */
export function findWrittenOffDebtMatches(params: {
  businessId: string;
  customers: Customer[];
  invoices: Invoice[];
  customerId?: string | null;
  phone?: string | null;
}): WrittenOffDebtMatchSummary | null {
  const { businessId, customers, invoices, customerId, phone } = params;
  if (!businessId) return null;

  const targetId = String(customerId || '').trim();
  const hasRealCustomerId = Boolean(targetId && targetId !== 'walk-in' && targetId !== 'new-inline');
  const selectedCust = hasRealCustomerId ? customers.find((c) => c.id === targetId) : undefined;

  // Candidate target phone numbers (from explicit input, e.g. new inline customer, or selected customer record)
  const targetPhones = [phone, selectedCust?.phone].filter((p): p is string => Boolean(String(p || '').trim()));
  const hasTargetPhone = targetPhones.some((p) => normalizePhoneKey(p) || normalizePhoneDigits(p).length >= 7);

  if (!hasRealCustomerId && !hasTargetPhone) return null;

  const customerById = new Map<string, Customer>();
  for (const c of customers || []) {
    if (c.businessId === businessId) customerById.set(c.id, c);
  }

  const matches: WrittenOffDebtMatchItem[] = [];
  const matchedPhonesSet = new Set<string>();
  const matchedCustIdsSet = new Set<string>();

  for (const inv of invoices || []) {
    if (inv.businessId !== businessId || inv.status !== 'written_off') continue;
    const invCust = inv.customerId ? customerById.get(inv.customerId) : undefined;
    const invPhoneCandidates = [inv.writtenOffCustomerPhone, invCust?.phone].filter((p): p is string =>
      Boolean(String(p || '').trim())
    );

    const matchedBy: Array<'customer' | 'phone'> = [];
    if (hasRealCustomerId && inv.customerId === targetId) {
      matchedBy.push('customer');
      matchedCustIdsSet.add(inv.customerId);
    }

    if (hasTargetPhone && invPhoneCandidates.some((ip) => targetPhones.some((tp) => phonesMatch(ip, tp)))) {
      matchedBy.push('phone');
      const displayPhone = inv.writtenOffCustomerPhone || invCust?.phone || '';
      if (displayPhone) matchedPhonesSet.add(displayPhone);
    }

    if (matchedBy.length === 0) continue;

    const writtenOffAmount = getInvoiceWrittenOffAmount(inv);
    matches.push({
      invoice: inv,
      writtenOffAmount,
      matchedBy,
      customerPhone: inv.writtenOffCustomerPhone || invCust?.phone || '',
    });
  }

  if (matches.length === 0) return null;

  matches.sort((a, b) =>
    String(b.invoice.writtenOffAt || b.invoice.issueDate || '').localeCompare(
      String(a.invoice.writtenOffAt || a.invoice.issueDate || '')
    )
  );

  const totalWrittenOff = Math.round(matches.reduce((s, m) => s + m.writtenOffAmount, 0) * 100) / 100;

  return {
    matches,
    totalWrittenOff,
    matchedCustomerIds: Array.from(matchedCustIdsSet),
    matchedPhones: Array.from(matchedPhonesSet),
  };
}
