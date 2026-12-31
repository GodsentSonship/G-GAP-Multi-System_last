import type {
  Business,
  Customer,
  DebtorAgeingBucket,
  DebtorArrangementStatus,
  DebtorClassificationProfile,
  DebtorCommunicationLog,
  DebtorCustomerPartyType,
  DebtorFollowUpStatus,
  DebtorGroupConfig,
  DebtorGroupKey,
  DebtorReminderSettings,
  Invoice,
  MoneyAccount,
  Payment,
  PrintJob,
  SystemDebtorGroupKey,
} from '../types/ggap.ts';
import { getInvoicePrintJobGate } from './invoiceJobGate.ts';
import { getInvoiceCollectibleBalance } from './writtenOffDebt.ts';

const round2 = (n: number) => Math.round((Number.isFinite(Number(n)) ? Number(n) : 0) * 100) / 100;

export const DEBTOR_MESSAGE_VARIABLES = [
  '[Customer Name]',
  '[Organisation Name]',
  '[Amount]',
  '[Original Amount]',
  '[Amount Paid]',
  '[Outstanding Balance]',
  '[Installment Amount]',
  '[Due Date]',
  '[Promised Payment Date]',
  '[Date]',
  '[Invoice Number]',
  '[Business Name]',
  '[Business Phone Number]',
  '[Payment Instructions]',
] as const;

export const DEBTOR_AGEING_BUCKETS: Array<{
  key: DebtorAgeingBucket;
  label: string;
  shortLabel: string;
}> = [
  { key: 'current_0_30', label: 'Current (0–30 Days)', shortLabel: '0–30d' },
  { key: 'd31_60', label: '31–60 Days', shortLabel: '31–60d' },
  { key: 'd61_90', label: '61–90 Days', shortLabel: '61–90d' },
  { key: 'd91_120', label: '91–120 Days', shortLabel: '91–120d' },
  { key: 'over_120', label: 'Above 120 Days', shortLabel: '120+d' },
];

export const DEBTOR_FOLLOW_UP_LABELS: Record<DebtorFollowUpStatus, string> = {
  pending_reminder: 'Pending Reminder',
  reminder_sent: 'Reminder Sent',
  awaiting_payment: 'Awaiting Payment',
  payment_promised: 'Payment Promised',
  partially_paid: 'Partially Paid',
  payment_received: 'Payment Received',
  follow_up_required: 'Follow-up Required',
  escalated: 'Escalated to Management',
  resolved: 'Resolved',
};

export const DEBTOR_ARRANGEMENT_LABELS: Record<DebtorArrangementStatus, string> = {
  none: 'Standard Credit',
  promised: 'Promised to Pay',
  installment: 'Installment Agreement',
  escalated: 'Escalated',
};

export const DEFAULT_DEBTOR_REMINDER_SETTINGS = (businessId: string): DebtorReminderSettings => ({
  businessId,
  duplicateCooldownHours: 24,
  longOutstandingDays: 60,
  criticalMissedPromisesThreshold: 2,
  autoRemindersEnabled: false,
  updatedAt: new Date().toISOString(),
});

export function getDefaultDebtorGroups(businessId: string, businessName?: string): DebtorGroupConfig[] {
  const brand = (businessName || "G'GAP Printing Press").trim();
  const now = '2026-12-01T09:00:00.000Z';
  const defs: Array<{
    key: SystemDebtorGroupKey;
    name: string;
    description: string;
    messageTemplate: string;
    sortOrder: number;
    minDaysOverdue?: number;
  }> = [
    {
      key: 'friendly',
      name: 'Friendly / Regular Debtors',
      description: 'Customers who regularly purchase on credit and usually pay as promised.',
      messageTemplate: `Dear [Customer Name], we hope you are doing well. This is a gentle reminder of your outstanding balance of GH₵[Amount] with ${brand}. Kindly make payment at your convenience. Thank you for your continued support.`,
      sortOrder: 1,
    },
    {
      key: 'promised',
      name: 'Promised-to-Pay Debtors',
      description: 'Customers who have promised to pay on a particular date.',
      messageTemplate: `Dear [Customer Name], we are following up on your outstanding balance of GH₵[Amount] with ${brand}. We kindly remind you of your promised payment date of [Date]. We appreciate your cooperation.`,
      sortOrder: 2,
    },
    {
      key: 'overdue',
      name: 'Overdue Debtors',
      description: 'Customers whose payment deadlines have passed.',
      messageTemplate: `Dear [Customer Name], our records indicate that your payment of GH₵[Amount] to ${brand} is overdue. Kindly arrange payment as soon as possible. Thank you for your attention.`,
      sortOrder: 3,
      minDaysOverdue: 1,
    },
    {
      key: 'long_outstanding',
      name: 'Long-Outstanding Debtors',
      description: 'Customers who have owed the business for a long time without settling their balances.',
      messageTemplate: `Dear [Customer Name], we wish to bring to your attention that your outstanding debt of GH₵[Amount] with ${brand} has remained unpaid for some time. We kindly request that you settle the amount promptly or contact us to agree on a payment arrangement.`,
      sortOrder: 4,
      minDaysOverdue: 61,
    },
    {
      key: 'critical',
      name: 'Critical / High-Risk Debtors',
      description: 'Customers who repeatedly ignore reminders or fail to honour payment arrangements.',
      messageTemplate: `Dear [Customer Name], despite previous reminders, your outstanding balance of GH₵[Amount] with ${brand} remains unsettled. We request that you contact management immediately to resolve this matter and confirm your payment arrangements.`,
      sortOrder: 5,
    },
    {
      key: 'installment',
      name: 'Installment / Part-Payment Debtors',
      description: 'Customers who have agreed to pay in installments.',
      messageTemplate: `Dear [Customer Name], this is a reminder of your agreed installment payment of GH₵[Installment Amount] due on [Due Date] towards your outstanding balance with ${brand}. Thank you for honouring your payment arrangement.`,
      sortOrder: 6,
    },
    {
      key: 'corporate',
      name: 'Corporate / Institutional Debtors',
      description: 'Schools, churches, companies and organisations owing the business.',
      messageTemplate: `Dear [Organisation Name], ${brand} wishes to kindly remind you of your outstanding invoice balance of GH₵[Amount]. We would appreciate your assistance in facilitating payment at your earliest convenience. Thank you for your valued partnership.`,
      sortOrder: 7,
    },
  ];

  return defs.map((d) => ({
    id: `dg-${businessId}-${d.key}`,
    businessId,
    key: d.key,
    name: d.name,
    description: d.description,
    messageTemplate: d.messageTemplate,
    isSystem: true,
    sortOrder: d.sortOrder,
    active: true,
    minDaysOverdue: d.minDaysOverdue,
    updatedAt: now,
  }));
}

export function resolveDebtorGroupsForBusiness(
  business: Pick<Business, 'id' | 'name'>,
  storedGroups: DebtorGroupConfig[] = []
): DebtorGroupConfig[] {
  const defaults = getDefaultDebtorGroups(business.id, business.name);
  const bizStored = storedGroups.filter((g) => g.businessId === business.id);
  const byKey = new Map<string, DebtorGroupConfig>();
  for (const d of defaults) byKey.set(d.key, d);
  for (const s of bizStored) byKey.set(s.key, s);
  return Array.from(byKey.values()).sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
}

export function getAgeingBucket(daysPastDue: number): DebtorAgeingBucket {
  if (daysPastDue > 120) return 'over_120';
  if (daysPastDue > 90) return 'd91_120';
  if (daysPastDue > 60) return 'd61_90';
  if (daysPastDue > 30) return 'd31_60';
  return 'current_0_30';
}

export function getAgeingBucketLabel(bucket: DebtorAgeingBucket): string {
  return DEBTOR_AGEING_BUCKETS.find((b) => b.key === bucket)?.label || 'Current (0–30 Days)';
}

const ORG_KEYWORDS_RE =
  /\b(school|academy|college|university|institute|foundation|church|chapel|parish|ministry|ministries|diocese|mosque|ltd|limited|llc|plc|inc|company|enterprise|enterprises|group|hospital|clinic|pharmacy|hotel|bank|ngo|association|assembly|council|authority|commission|union|society|cooperative|org|organisation|organization|trust|centre|center)\b/i;

export function inferCustomerPartyType(
  customer?: Pick<Customer, 'partyType' | 'customerType' | 'name'> | null,
  profile?: Pick<DebtorClassificationProfile, 'customerPartyType'> | null,
  fallbackName?: string
): DebtorCustomerPartyType {
  if (profile?.customerPartyType === 'organization' || profile?.customerPartyType === 'individual') {
    return profile.customerPartyType;
  }
  if (customer?.partyType === 'organization') return 'organization';
  if (customer?.partyType === 'individual') return 'individual';
  const typeText = String(customer?.customerType || '').toLowerCase();
  if (/corp|instit|org|company|school|church|gov|enterprise/.test(typeText)) {
    return 'organization';
  }
  const name = String(customer?.name || fallbackName || '');
  if (ORG_KEYWORDS_RE.test(name)) return 'organization';
  return 'individual';
}

export interface ComputedDebtorRecord {
  customerId: string;
  customerName: string;
  phone: string;
  email: string;
  customerTypeLabel: string;
  partyType: DebtorCustomerPartyType;
  /** Primary debtor classification group key */
  groupKey: DebtorGroupKey;
  groupName: string;
  autoClassified: boolean;
  classificationReason: string;
  /** Separate arrangement status (does not erase customer type or group) */
  arrangementStatus: DebtorArrangementStatus;
  followUpStatus: DebtorFollowUpStatus;
  outstandingBalance: number;
  originalInvoiceAmount: number;
  amountPaid: number;
  lastPaymentDate: string;
  paymentDueDate: string;
  daysOutstanding: number;
  ageingBucket: DebtorAgeingBucket;
  ageingLabel: string;
  agreedInstallmentAmount: number | null;
  nextInstallmentDueDate: string;
  promisedPaymentDate: string;
  missedPromisesCount: number;
  ignoredRemindersCount: number;
  lastReminderDate: string;
  lastReminderStatus: string;
  reminderCount: number;
  notes: string;
  escalatedAt: string;
  escalatedBy: string;
  invoiceIds: string[];
  invoiceNumbers: string[];
  openInvoiceCount: number;
  latestInvoiceNumber: string;
  latestInvoiceId: string;
  assignedTemplate: string;
  isWrittenOffOnly: boolean;
}

function daysBetweenIso(earlierIso: string, laterIso: string): number {
  const a = new Date(`${earlierIso.slice(0, 10)}T00:00:00Z`).getTime();
  const b = new Date(`${laterIso.slice(0, 10)}T00:00:00Z`).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.max(0, Math.floor((b - a) / 86400000));
}

function formatAmountPlain(val: number): string {
  return round2(val).toLocaleString('en-GH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatPaymentInstructions(
  biz?: Pick<Business, 'name' | 'phone' | 'paymentSettings'>,
  moneyAccounts?: MoneyAccount[]
): string {
  if (!biz) return '';
  const parts: string[] = [];
  const ps = biz.paymentSettings;
  if (ps?.momoMerchantNumber) {
    parts.push(`${ps.momoMerchantNetwork || 'MoMo'}: ${ps.momoMerchantNumber} (${ps.momoAccountName || biz.name})`);
  }
  if (ps?.bankAccountNumber) {
    parts.push(`${ps.bankName || 'Bank'}: ${ps.bankAccountNumber} (${biz.name})`);
  }
  if (parts.length === 0 && Array.isArray(moneyAccounts)) {
    const active = moneyAccounts.filter((a) => a.status !== 'inactive' && a.accountNumber);
    const momoAcc = active.find((a) => a.kind === 'momo');
    if (momoAcc) parts.push(`${momoAcc.provider || 'MoMo'}: ${momoAcc.accountNumber} (${momoAcc.name || biz.name})`);
    const bankAcc = active.find((a) => a.kind === 'bank');
    if (bankAcc) parts.push(`${bankAcc.provider || 'Bank'}: ${bankAcc.accountNumber} (${bankAcc.name || biz.name})`);
  }
  if (parts.length === 0 && biz.phone) parts.push(`Call/MoMo ${biz.phone}`);
  return parts.join(' | ');
}

export function renderDebtorMessageTemplate(
  template: string,
  record: ComputedDebtorRecord,
  business?: Pick<Business, 'name' | 'phone' | 'paymentSettings'>,
  moneyAccounts?: MoneyAccount[]
): string {
  const bizName = String(business?.name || "G'GAP Printing Press").trim();
  const bizPhone = String(business?.phone || '').trim();
  const payInstructions = formatPaymentInstructions(business, moneyAccounts);
  const dueDateDisplay =
    record.groupKey === 'installment' && record.nextInstallmentDueDate
      ? record.nextInstallmentDueDate
      : record.paymentDueDate || '';
  const promisedDisplay = record.promisedPaymentDate || dueDateDisplay;
  const installmentDisplay =
    record.agreedInstallmentAmount && record.agreedInstallmentAmount > 0
      ? formatAmountPlain(record.agreedInstallmentAmount)
      : '';

  const replacements: Record<string, string> = {
    '[Customer Name]': record.customerName,
    '[Organisation Name]': record.customerName,
    '[Amount]': formatAmountPlain(record.outstandingBalance),
    '[Original Amount]': formatAmountPlain(record.originalInvoiceAmount),
    '[Amount Paid]': formatAmountPlain(record.amountPaid),
    '[Outstanding Balance]': formatAmountPlain(record.outstandingBalance),
    '[Installment Amount]': installmentDisplay || formatAmountPlain(record.outstandingBalance),
    '[Due Date]': dueDateDisplay,
    '[Promised Payment Date]': promisedDisplay,
    '[Date]': promisedDisplay,
    '[Invoice Number]': record.invoiceNumbers.slice(0, 6).join(', '),
    '[Business Name]': bizName,
    '[Business Phone Number]': bizPhone,
    '[Payment Instructions]': payInstructions,
  };

  let out = String(template || '');
  for (const [token, value] of Object.entries(replacements)) {
    if (value) {
      out = out.split(token).join(value);
    }
  }
  return out;
}

/**
 * Returns any bracketed placeholder tokens left unresolved in a message.
 * Prevents sending any message containing an unfilled `[Placeholder]`.
 */
export function findUnresolvedPlaceholders(message: string): string[] {
  const known = new Set<string>(DEBTOR_MESSAGE_VARIABLES);
  const found = new Set<string>();
  const matches = String(message || '').match(/\[[A-Za-z0-9 _/-]{2,40}\]/g) || [];
  for (const m of matches) {
    if (known.has(m)) found.add(m);
  }
  return Array.from(found);
}

export function buildDebtorRecordsForBusiness(params: {
  business: Business;
  customers: Customer[];
  invoices: Invoice[];
  payments: Payment[];
  printJobs: PrintJob[];
  groups: DebtorGroupConfig[];
  profiles: DebtorClassificationProfile[];
  commLogs: DebtorCommunicationLog[];
  settings?: DebtorReminderSettings;
  todayIso?: string;
}): ComputedDebtorRecord[] {
  const { business, customers, invoices, payments, printJobs, profiles, commLogs } = params;
  const todayIso = (params.todayIso || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const settings = params.settings || DEFAULT_DEBTOR_REMINDER_SETTINGS(business.id);
  const groups = resolveDebtorGroupsForBusiness(business, params.groups);
  const groupByKey = new Map(groups.map((g) => [g.key, g]));

  const bizCustomers = customers.filter((c) => c.businessId === business.id);
  const custById = new Map(bizCustomers.map((c) => [c.id, c]));
  const custByName = new Map(bizCustomers.map((c) => [c.name.trim().toLowerCase(), c]));
  const profileByCustId = new Map(
    profiles.filter((p) => p.businessId === business.id).map((p) => [p.customerId, p])
  );
  const bizPrintJobs = printJobs.filter((j) => j.businessId === business.id);

  // Only eligible (delivered or standalone) unpaid invoices enter Debtors
  const openInvoices = invoices.filter((inv) => {
    if (inv.businessId !== business.id) return false;
    if (getInvoiceCollectibleBalance(inv) <= 0.01) return false;
    return getInvoicePrintJobGate(inv, bizPrintJobs).eligibleForDebtors;
  });

  // Group open invoices by existing customerId (fallback normalized name for walk-in records)
  const grouped = new Map<
    string,
    {
      customerId: string;
      customer?: Customer;
      customerName: string;
      invoices: Invoice[];
    }
  >();

  for (const inv of openInvoices) {
    const cust =
      (inv.customerId && custById.get(inv.customerId)) ||
      custByName.get(String(inv.customerName || '').trim().toLowerCase());
    const key = cust?.id || inv.customerId || `name:${String(inv.customerName || 'customer').trim().toLowerCase()}`;
    const existing = grouped.get(key);
    if (!existing) {
      grouped.set(key, {
        customerId: cust?.id || inv.customerId || key,
        customer: cust,
        customerName: cust?.name || inv.customerName || 'Customer',
        invoices: [inv],
      });
    } else {
      existing.invoices.push(inv);
    }
  }

  // Also include customers who have an existing classification profile or comm log (for resolved/history tracking)
  // only when they have a zero balance and explicit history so management can view resolved/recovered records if needed.
  const results: ComputedDebtorRecord[] = [];
  const bizPayments = payments.filter((p) => p.businessId === business.id);
  const bizLogs = commLogs.filter((l) => l.businessId === business.id);

  for (const entry of grouped.values()) {
    const cust = entry.customer;
    const profile = profileByCustId.get(entry.customerId) || null;
    const partyType = inferCustomerPartyType(cust, profile, entry.customerName);
    const invIds = new Set(entry.invoices.map((i) => i.id));
    const sortedInvs = [...entry.invoices].sort((a, b) =>
      `${a.dueDate || a.issueDate}|${a.invoiceNumber}`.localeCompare(`${b.dueDate || b.issueDate}|${b.invoiceNumber}`)
    );
    const oldestDue = sortedInvs[0]?.dueDate || sortedInvs[0]?.issueDate || todayIso;
    const latestInv = [...entry.invoices].sort((a, b) =>
      `${b.issueDate || ''}|${b.invoiceNumber}`.localeCompare(`${a.issueDate || ''}|${a.invoiceNumber}`)
    )[0];

    const originalInvoiceAmount = round2(entry.invoices.reduce((s, i) => s + Number(i.total || 0), 0));
    const amountPaid = round2(
      entry.invoices.reduce((s, i) => s + Number(i.paidAmount || 0) + Number(i.creditApplied || 0), 0)
    );
    const outstandingBalance = round2(entry.invoices.reduce((s, i) => s + getInvoiceCollectibleBalance(i), 0));
    const daysOutstanding = daysBetweenIso(oldestDue, todayIso);
    const ageingBucket = getAgeingBucket(daysOutstanding);

    // Last payment date across all invoices of this customer (or matching payments)
    const custPayments = bizPayments
      .filter((p) => (p.invoiceId && invIds.has(p.invoiceId)) || (cust && p.customerName?.trim().toLowerCase() === cust.name.trim().toLowerCase()))
      .sort((a, b) => String(b.paymentDate || '').localeCompare(String(a.paymentDate || '')));
    const lastPaymentDate = custPayments[0]?.paymentDate?.slice(0, 10) || '';

    // Communication logs for this customer
    const custLogs = bizLogs
      .filter((l) => l.customerId === entry.customerId)
      .sort((a, b) => String(b.sentAt || '').localeCompare(String(a.sentAt || '')));
    const sentLogs = custLogs.filter((l) => l.status === 'sent');
    const lastReminder = sentLogs[0] || custLogs[0];
    const lastReminderDate = lastReminder?.sentAt || '';
    const lastReminderStatus = lastReminder?.status || '';

    // Separate arrangement status
    const hasActiveInstallment =
      profile?.arrangementStatus === 'installment' ||
      Boolean(profile?.agreedInstallmentAmount && profile.agreedInstallmentAmount > 0);
    const hasActivePromise =
      profile?.arrangementStatus === 'promised' || Boolean(profile?.promisedPaymentDate);
    const arrangementStatus: DebtorArrangementStatus =
      profile?.arrangementStatus ||
      (hasActiveInstallment ? 'installment' : hasActivePromise ? 'promised' : 'none');

    const missedPromises = Math.max(0, Number(profile?.missedPromisesCount || 0));
    const ignoredReminders = Math.max(0, Number(profile?.ignoredRemindersCount || 0));
    const promisePassed = Boolean(
      profile?.promisedPaymentDate && profile.promisedPaymentDate.slice(0, 10) < todayIso
    );

    // Automatic classification — NEVER classifies as critical based on debt age alone!
    let autoGroupKey: DebtorGroupKey = 'friendly';
    let classificationReason = 'Regular credit customer within normal terms.';

    if (
      arrangementStatus === 'escalated' ||
      missedPromises >= settings.criticalMissedPromisesThreshold ||
      ignoredReminders >= 3
    ) {
      autoGroupKey = 'critical';
      classificationReason =
        arrangementStatus === 'escalated'
          ? 'Escalated to management for review.'
          : missedPromises >= settings.criticalMissedPromisesThreshold
            ? `${missedPromises} missed payment promise(s) — flagged for management review.`
            : `${ignoredReminders} ignored reminder(s) — flagged for management review.`;
    } else if (hasActiveInstallment) {
      autoGroupKey = 'installment';
      classificationReason = 'Active installment / part-payment agreement recorded.';
    } else if (hasActivePromise && !promisePassed) {
      autoGroupKey = 'promised';
      classificationReason = `Active promise to pay on ${profile?.promisedPaymentDate}.`;
    } else if (partyType === 'organization' && daysOutstanding <= settings.longOutstandingDays) {
      autoGroupKey = 'corporate';
      classificationReason = 'Corporate / institutional organisation account.';
    } else if (daysOutstanding > settings.longOutstandingDays) {
      autoGroupKey = 'long_outstanding';
      classificationReason = `${daysOutstanding} days past due (above ${settings.longOutstandingDays}-day threshold).`;
    } else if (daysOutstanding > 0) {
      autoGroupKey = 'overdue';
      classificationReason = `${daysOutstanding} day(s) past payment due date.`;
    } else if (partyType === 'organization') {
      autoGroupKey = 'corporate';
      classificationReason = 'Corporate / institutional organisation account.';
    }

    const useManual = Boolean(profile?.manualGroupKey && groupByKey.has(profile.manualGroupKey));
    const groupKey = useManual ? profile!.manualGroupKey! : autoGroupKey;
    const group = groupByKey.get(groupKey) || groups[0];
    if (useManual) {
      classificationReason = `Manually assigned to ${group.name} by ${profile?.updatedBy || 'administrator'}.`;
    }

    // Follow-up status — NEVER marked resolved while balance > 0.01!
    let followUpStatus: DebtorFollowUpStatus = profile?.followUpStatus || 'pending_reminder';
    if (outstandingBalance > 0.01 && followUpStatus === 'resolved') {
      followUpStatus = 'follow_up_required';
    }
    if (!profile?.followUpStatus) {
      if (arrangementStatus === 'escalated') followUpStatus = 'escalated';
      else if (hasActivePromise && !promisePassed) followUpStatus = 'payment_promised';
      else if (amountPaid > 0.01) followUpStatus = 'partially_paid';
      else if (sentLogs.length > 0 && daysOutstanding > 0) followUpStatus = 'awaiting_payment';
      else if (sentLogs.length > 0) followUpStatus = 'reminder_sent';
      else followUpStatus = 'pending_reminder';
    }

    results.push({
      customerId: entry.customerId,
      customerName: entry.customerName,
      phone: String(cust?.phone || '').trim(),
      email: String(cust?.email || '').trim(),
      customerTypeLabel:
        partyType === 'organization'
          ? cust?.customerType || 'Corporate / Institutional'
          : cust?.customerType || 'Individual',
      partyType,
      groupKey: group.key,
      groupName: group.name,
      autoClassified: !useManual,
      classificationReason,
      arrangementStatus,
      followUpStatus,
      outstandingBalance,
      originalInvoiceAmount,
      amountPaid,
      lastPaymentDate,
      paymentDueDate: oldestDue,
      daysOutstanding,
      ageingBucket,
      ageingLabel: getAgeingBucketLabel(ageingBucket),
      agreedInstallmentAmount:
        profile?.agreedInstallmentAmount && profile.agreedInstallmentAmount > 0
          ? round2(profile.agreedInstallmentAmount)
          : null,
      nextInstallmentDueDate: profile?.nextInstallmentDueDate || '',
      promisedPaymentDate: profile?.promisedPaymentDate || '',
      missedPromisesCount: missedPromises,
      ignoredRemindersCount: ignoredReminders,
      lastReminderDate,
      lastReminderStatus,
      reminderCount: sentLogs.length,
      notes: profile?.notes || '',
      escalatedAt: profile?.escalatedAt || '',
      escalatedBy: profile?.escalatedBy || '',
      invoiceIds: sortedInvs.map((i) => i.id),
      invoiceNumbers: sortedInvs.map((i) => i.invoiceNumber),
      openInvoiceCount: sortedInvs.length,
      latestInvoiceNumber: latestInv?.invoiceNumber || sortedInvs[sortedInvs.length - 1]?.invoiceNumber || '',
      latestInvoiceId: latestInv?.id || sortedInvs[sortedInvs.length - 1]?.id || '',
      assignedTemplate: group.messageTemplate,
      isWrittenOffOnly: false,
    });
  }

  return results.sort((a, b) => b.daysOutstanding - a.daysOutstanding || b.outstandingBalance - a.outstandingBalance);
}

export type DebtorReportPeriod = 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'annual' | 'all';

export function resolveDebtorReportRange(period: DebtorReportPeriod, fromParam?: string, toParam?: string) {
  const now = new Date();
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const today = iso(now);
  if (fromParam || toParam) {
    return {
      from: fromParam || '1900-01-01',
      to: toParam || today,
      label: `${fromParam || 'Start'} to ${toParam || today}`,
    };
  }
  if (period === 'daily') return { from: today, to: today, label: `Today (${today})` };
  if (period === 'weekly') {
    const d = new Date(now);
    const day = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() - (day - 1));
    return { from: iso(d), to: today, label: `This Week (${iso(d)} – ${today})` };
  }
  if (period === 'monthly') {
    const from = `${today.slice(0, 7)}-01`;
    return { from, to: today, label: `This Month (${from} – ${today})` };
  }
  if (period === 'quarterly') {
    const m = now.getUTCMonth();
    const qStart = Math.floor(m / 3) * 3;
    const from = iso(new Date(Date.UTC(now.getUTCFullYear(), qStart, 1)));
    return { from, to: today, label: `This Quarter (${from} – ${today})` };
  }
  if (period === 'annual') {
    const from = `${today.slice(0, 4)}-01-01`;
    return { from, to: today, label: `This Year (${from} – ${today})` };
  }
  return { from: '1900-01-01', to: '2999-12-31', label: 'All Time' };
}
