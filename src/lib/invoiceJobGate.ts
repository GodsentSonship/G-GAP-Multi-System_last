import type { Invoice, PrintJob, PrintJobStatus } from '../types/ggap';
import { getInvoiceCollectibleBalance } from './writtenOffDebt';

export const PRINT_JOB_STATUS_LABELS: Record<PrintJobStatus, string> = {
  new: 'New',
  designing: 'Designing',
  printing: 'Printing',
  finishing: 'Finishing',
  ready: 'Ready for pickup',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normCode(value?: string | null): string {
  return String(value || '').trim().toLowerCase();
}

/**
 * Returns true if a print job is linked to the given invoice via:
 * 1) Explicit `job.invoiceId === inv.id`
 * 2) Explicit `job.invoiceNumber === inv.invoiceNumber`
 * 3) `inv.jobReference === job.jobNumber`
 * 4) Legacy note pattern `Linked to <invoiceNumber>` created before structured links existed
 */
export function isPrintJobLinkedToInvoice(
  job: Pick<PrintJob, 'businessId' | 'invoiceId' | 'invoiceNumber' | 'jobNumber' | 'notes'>,
  inv: Pick<Invoice, 'id' | 'businessId' | 'invoiceNumber' | 'jobReference'>
): boolean {
  if (!job || !inv || job.businessId !== inv.businessId) return false;
  if (job.invoiceId && inv.id && job.invoiceId === inv.id) return true;

  const invNum = normCode(inv.invoiceNumber);
  if (invNum && normCode(job.invoiceNumber) === invNum) return true;

  const jobNum = normCode(job.jobNumber);
  if (jobNum && normCode(inv.jobReference) === jobNum) return true;

  if (invNum && job.notes) {
    const pattern = new RegExp(`linked\\s+to\\s+${escapeRegExp(invNum)}(?:\\b|$)`, 'i');
    if (pattern.test(job.notes)) return true;
  }
  return false;
}

/** Find all print jobs belonging to the same business that are linked to an invoice. */
export function findLinkedPrintJobs(
  inv: Pick<Invoice, 'id' | 'businessId' | 'invoiceNumber' | 'jobReference'>,
  printJobs: PrintJob[] = []
): PrintJob[] {
  if (!inv || !Array.isArray(printJobs) || printJobs.length === 0) return [];
  return printJobs.filter((job) => isPrintJobLinkedToInvoice(job, inv));
}

/** Find the invoice linked to a given print job (if any). */
export function findLinkedInvoiceForJob(
  job: Pick<PrintJob, 'businessId' | 'invoiceId' | 'invoiceNumber' | 'jobNumber' | 'notes'>,
  invoices: Invoice[] = []
): Invoice | null {
  if (!job || !Array.isArray(invoices) || invoices.length === 0) return null;
  return invoices.find((inv) => isPrintJobLinkedToInvoice(job, inv)) || null;
}

export interface InvoiceJobGateResult {
  linkedJobs: PrintJob[];
  pendingJobs: PrintJob[];
  deliveredJobs: PrintJob[];
  cancelledJobs: PrintJob[];
  /** True when the invoice has at least one linked print job that is NOT delivered or cancelled. */
  hasUndeliveredJob: boolean;
  /** True when the invoice is allowed to appear in Debtors and receive debt recovery SMS. */
  eligibleForDebtors: boolean;
  /** Plain-language explanation when held back from Debtors. */
  reason: string | null;
}

/**
 * Determines whether an invoice is eligible to appear in Debtors and receive debt recovery SMS.
 * Rule: Any invoice with a linked print job that is NOT completely done and delivered (`delivered`)
 * is excluded from Debtors and blocked from debt recovery SMS until delivered.
 * Opening balance migrations and standalone invoices without linked print jobs remain eligible.
 */
export function getInvoicePrintJobGate(
  inv: Pick<Invoice, 'id' | 'businessId' | 'invoiceNumber' | 'jobReference' | 'isOpeningBalance'>,
  printJobs: PrintJob[] = []
): InvoiceJobGateResult {
  const linkedJobs = findLinkedPrintJobs(inv, printJobs);
  if (linkedJobs.length === 0 || inv.isOpeningBalance) {
    return {
      linkedJobs,
      pendingJobs: [],
      deliveredJobs: [],
      cancelledJobs: [],
      hasUndeliveredJob: false,
      eligibleForDebtors: true,
      reason: null,
    };
  }

  const pendingJobs = linkedJobs.filter(
    (j) => j.status !== 'delivered' && j.status !== 'cancelled'
  );
  const deliveredJobs = linkedJobs.filter((j) => j.status === 'delivered');
  const cancelledJobs = linkedJobs.filter((j) => j.status === 'cancelled');

  if (pendingJobs.length > 0) {
    const first = pendingJobs[0];
    const stLabel = PRINT_JOB_STATUS_LABELS[first.status] || first.status;
    return {
      linkedJobs,
      pendingJobs,
      deliveredJobs,
      cancelledJobs,
      hasUndeliveredJob: true,
      eligibleForDebtors: false,
      reason:
        pendingJobs.length === 1
          ? `Job ${first.jobNumber} is ${stLabel} — not yet completed and delivered.`
          : `${pendingJobs.length} linked jobs (incl. ${first.jobNumber} · ${stLabel}) are not yet delivered.`,
    };
  }

  // If every linked job was cancelled and none were delivered, do not treat as collectible debtor debt
  if (deliveredJobs.length === 0 && cancelledJobs.length > 0) {
    const first = cancelledJobs[0];
    return {
      linkedJobs,
      pendingJobs,
      deliveredJobs,
      cancelledJobs,
      hasUndeliveredJob: false,
      eligibleForDebtors: false,
      reason: `Linked job ${first.jobNumber} was cancelled (not delivered).`,
    };
  }

  return {
    linkedJobs,
    pendingJobs,
    deliveredJobs,
    cancelledJobs,
    hasUndeliveredJob: false,
    eligibleForDebtors: true,
    reason: null,
  };
}

/**
 * Collectible balance for Debtors lists, aging totals, and debt recovery SMS.
 * Returns 0 when an invoice's linked print job is not yet completely done and delivered.
 */
export function getDebtorCollectibleBalance(
  inv: Pick<
    Invoice,
    'id' | 'businessId' | 'invoiceNumber' | 'jobReference' | 'isOpeningBalance' | 'status' | 'total' | 'paidAmount' | 'creditApplied'
  >,
  printJobs: PrintJob[] = []
): number {
  const raw = getInvoiceCollectibleBalance(inv);
  if (raw <= 0.01) return 0;
  return getInvoicePrintJobGate(inv, printJobs).eligibleForDebtors ? raw : 0;
}

export interface PendingPrintJobReminderItem {
  job: PrintJob;
  invoice: Invoice | null;
  invoiceBalance: number;
  isHeldFromDebtors: boolean;
  isOverdue: boolean;
}

/**
 * Collects all unfinished/undelivered print jobs across allowed business IDs,
 * prioritized so invoice-linked jobs held from Debtors and overdue jobs appear first.
 */
export function collectPendingPrintJobReminders(params: {
  allowedBizIds?: Set<string>;
  invoices: Invoice[];
  printJobs: PrintJob[];
  todayIso?: string;
}): PendingPrintJobReminderItem[] {
  const { allowedBizIds, invoices = [], printJobs = [] } = params;
  const today = params.todayIso || new Date().toISOString().slice(0, 10);

  const items: PendingPrintJobReminderItem[] = [];
  for (const job of printJobs) {
    if (allowedBizIds && !allowedBizIds.has(job.businessId)) continue;
    if (job.status === 'delivered' || job.status === 'cancelled') continue;
    const invoice = findLinkedInvoiceForJob(job, invoices);
    const invoiceBalance = invoice ? getInvoiceCollectibleBalance(invoice) : 0;
    const isHeldFromDebtors = Boolean(invoice && invoiceBalance > 0.01);
    const isOverdue = Boolean(job.dueDate && String(job.dueDate).slice(0, 10) < today);
    items.push({ job, invoice, invoiceBalance, isHeldFromDebtors, isOverdue });
  }

  items.sort((a, b) => {
    if (a.isHeldFromDebtors !== b.isHeldFromDebtors) return a.isHeldFromDebtors ? -1 : 1;
    if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
    const dueA = String(a.job.dueDate || '9999-12-31');
    const dueB = String(b.job.dueDate || '9999-12-31');
    if (dueA !== dueB) return dueA.localeCompare(dueB);
    return String(a.job.createdAt || '').localeCompare(String(b.job.createdAt || ''));
  });

  return items;
}
